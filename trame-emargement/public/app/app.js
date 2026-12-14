'use strict';
// Trame · Émargement — application formateur (PWA). Aucune dépendance, aucun inline script.
(() => {
  const APP_VERSION = '1.0.0';
  const BATCH = 25;
  const $app = document.getElementById('app');
  const $bar = document.getElementById('statusbar');
  const $txt = document.getElementById('statustext');
  const $btn = document.getElementById('syncbtn');

  const S = {
    token: null, roster: null, deviceId: null, queue: [], done: {}, lastSync: null,
    view: 'slots', slotId: null, confirmAbsent: null, syncing: false, failCount: 0, failed: false,
    netDown: false, authError: false, pendingToken: null, persistDenied: false, persistDismissed: false, notice: null, fatal: null, loadingRoster: false, confirmWipe: false, wiped: null, rejExported: false, confirmRemoveRej: false,
  };
  const MSG_REVOKED = 'Ce lien formateur est révoqué ou expiré. Les données ont été effacées de cet appareil.';
  let db = null;
  let retryTimer = null;

  // ---------- Utilitaires ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'disabled' || k === 'hidden') el[k] = !!v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const x = [...b].map((n) => n.toString(16).padStart(2, '0')).join('');
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
  }
  const tz = () => (S.roster && S.roster.session.timezone) || 'Europe/Paris';
  function fmtTime(iso, zone) {
    return new Intl.DateTimeFormat('fr-FR', { timeZone: zone || tz(), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  }
  function fmtDate(d) {
    return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00Z'));
  }
  const partLabel = (p) => (p === 'matin' ? 'Matin' : 'Après-midi');
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const keyOf = (slotId, personId) => `${slotId}|${personId}`;

  function toast(msg) {
    const t = h('div', { class: 'toast', role: 'status' }, msg);
    document.body.append(t);
    setTimeout(() => t.remove(), 2600);
  }

  // ---------- IndexedDB ----------
  function openDb() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open('trame-emargement', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('meta', { keyPath: 'k' });
        d.createObjectStore('queue', { keyPath: 'id' });
        d.createObjectStore('done', { keyPath: 'key' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  function tx(stores, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(stores, mode);
      const out = fn(t);
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('transaction annulée'));
    });
  }
  const metaGet = async (k) => { const r = await tx('meta', 'readonly', (t) => t.objectStore('meta').get(k)); return r ? r.v : undefined; };
  const metaSet = (k, v) => tx('meta', 'readwrite', (t) => { t.objectStore('meta').put({ k, v }); });
  const allOf = (store) => tx(store, 'readonly', (t) => t.objectStore(store).getAll());

  // ---------- Réseau ----------
  async function api(path, body) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(path, {
        method: body ? 'POST' : 'GET', cache: 'no-store', signal: ctl.signal,
        headers: { Authorization: 'Bearer ' + S.token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      let data = null;
      try { data = await r.json(); } catch { /* pas de JSON */ }
      if (!r.ok) { const e = new Error((data && data.error) || 'Erreur ' + r.status); e.status = r.status; e.code = data && typeof data.code === 'string' ? data.code : null; throw e; }
      return data;
    } finally { clearTimeout(to); }
  }

  // Refus explicite de NOTRE serveur : 401 avec un corps JSON portant un code de lien. Tout autre 401
  // (portail captif, proxy…) est traité comme un serveur injoignable, sans effacement.
  const REFUSAL_CODES = ['lien_invalide', 'lien_revoque', 'lien_expire'];
  const isRefusal = (e) => !!e && e.status === 401 && REFUSAL_CODES.includes(e.code);

  async function refreshRoster() {
    const data = await api('/api/session');
    S.roster = data;
    await metaSet('roster', data);
  }

  // Bascule vers le lien ouvert pendant que des signatures étaient en attente (file vidée uniquement).
  async function switchIfPending(force) {
    if (!S.pendingToken || (S.queue.length && !force)) return false;
    S.token = S.pendingToken; S.pendingToken = null; S.roster = null; S.done = {}; S.lastSync = null; S.queue = []; S.authError = false;
    S.view = 'slots'; S.slotId = null; S.notice = null;
    await tx(['meta', 'done', 'queue'], 'readwrite', (t) => {
      const m = t.objectStore('meta');
      m.put({ k: 'token', v: S.token }); m.put({ k: 'roster', v: null }); m.put({ k: 'lastSync', v: null }); m.put({ k: 'pendingToken', v: null });
      t.objectStore('done').clear();
      if (force) t.objectStore('queue').clear();
    });
    try { await refreshRoster(); } catch { /* la suite se fait à la prochaine synchro */ }
    render();
    return true;
  }

  // Effacement complet des données de l'appareil : tous les stores IndexedDB + état mémoire + jeton.
  // L'effacement est refusé (retourne false) si la file contient quelque chose dans IndexedDB : le contrôle se fait
  // DANS la transaction, donc une signature en cours d'enregistrement ne peut pas être effacée par erreur.
  async function wipeDevice(message) {
    clearTimeout(retryTimer);
    const done = await new Promise((resolve, reject) => {
      let wiped = false;
      const t = db.transaction(['meta', 'queue', 'done'], 'readwrite');
      const c = t.objectStore('queue').count();
      c.onsuccess = () => {
        if (c.result) return;
        t.objectStore('meta').clear(); t.objectStore('queue').clear(); t.objectStore('done').clear();
        wiped = true;
      };
      t.oncomplete = () => resolve(wiped);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('transaction annulée'));
    });
    if (!done) {
      S.queue = (await allOf('queue')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      S.confirmWipe = false; render();
      return false;
    }
    S.token = null; S.pendingToken = null; S.roster = null; S.queue = []; S.done = {}; S.lastSync = null; S.deviceId = null;
    S.view = 'slots'; S.slotId = null; S.confirmAbsent = null; S.confirmWipe = false;
    S.authError = false; S.failCount = 0; S.failed = false; S.netDown = false; S.notice = null; S.fatal = null; S.loadingRoster = false;
    S.wiped = message;
    render();
    return true;
  }

  // Export local de la file (JSON) : dernier recours si le serveur refuse le lien.
  function exportQueue(items) {
    const list = Array.isArray(items) ? items : S.queue;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), deviceId: S.deviceId, events: list.map((q) => q.event) }, null, 1)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `signatures-en-attente-${Date.now()}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // Signatures refusées par le serveur (erreur de validation) : export, puis retrait explicite de cet appareil.
  // Seules les entrées marquées « rejected » sont supprimées ; la vérification se fait dans la transaction.
  async function removeRejected() {
    await tx('queue', 'readwrite', (t) => {
      const st = t.objectStore('queue');
      const c = st.getAll();
      c.onsuccess = () => { for (const q of c.result) if (q.rejected) st.delete(q.id); };
    });
    S.queue = S.queue.filter((q) => !q.rejected);
    S.confirmRemoveRej = false; S.rejExported = false;
    if (S.pendingToken && !S.queue.length) { await switchIfPending(); return; }
    render();
  }
  const pending = () => S.queue.filter((q) => !q.rejected);
  const rejected = () => S.queue.filter((q) => q.rejected);

  function scheduleRetry() {
    clearTimeout(retryTimer);
    const delay = Math.min(300000, 2000 * 2 ** Math.min(S.failCount, 8)) + Math.random() * 500;
    retryTimer = setTimeout(() => sync(), delay);
  }

  async function sync(manual) {
    if (S.syncing || !S.token) return;
    if (!navigator.onLine && !manual) { renderStatus(); return; }
    S.syncing = true;
    renderStatus();
    try {
      let guard = 0;
      while (pending().length && guard++ < 200) {
        const batch = pending().slice(0, BATCH);
        const res = await api('/api/sync', { events: batch.map((q) => q.event) });
        const ack = new Set([...(res.accepted || []), ...(res.known || [])]);
        const bad = new Map((res.rejected || []).filter((x) => x.id).map((x) => [x.id, x.reason]));
        const acked = batch.filter((q) => ack.has(q.event.id));
        // Suppression de la file uniquement après accusé de réception du serveur.
        await tx(['queue', 'done'], 'readwrite', (t) => {
          for (const q of acked) {
            t.objectStore('done').put({ key: keyOf(q.event.slotId, q.event.personId), status: q.event.status, signedAt: q.event.signedAt });
            t.objectStore('queue').delete(q.id);
          }
          for (const q of batch) if (bad.has(q.event.id) && !ack.has(q.event.id)) t.objectStore('queue').put({ ...q, rejected: bad.get(q.event.id) });
        });
        for (const q of acked) S.done[keyOf(q.event.slotId, q.event.personId)] = { status: q.event.status, signedAt: q.event.signedAt };
        S.queue = S.queue.filter((q) => !ack.has(q.event.id)).map((q) => (bad.has(q.event.id) ? { ...q, rejected: bad.get(q.event.id) } : q));
        if (!acked.length) break; // rien d'accepté : inutile de boucler
        render();
      }
      if (!(await switchIfPending())) await refreshRoster();
      S.authError = false;
      S.lastSync = Date.now();
      await metaSet('lastSync', S.lastSync);
      S.failCount = 0; S.failed = false; S.netDown = false; S.notice = null;
      clearTimeout(retryTimer);
    } catch (e) {
      if (isRefusal(e)) {
        // File vide : plus rien à protéger, on efface tout. Sinon on garde l'écran, on signale le problème et on propose l'export local.
        // (pas pendant qu'une signature est en cours de saisie : elle irait dans la file juste après.)
        if (!S.queue.length && !document.body.classList.contains('padopen') && (await wipeDevice(MSG_REVOKED))) return;
        S.authError = true;
      }
      S.failCount += 1; S.failed = true; S.netDown = !(e && e.status);
      scheduleRetry();
    } finally {
      S.syncing = false;
      render();
    }
  }

  function renderStatus() {
    const n = pending().length;
    const r = rejected().length;
    const online = navigator.onLine;
    const extra = r ? ` · ${r} refusée(s) par le serveur` : '';
    let cls; let text;
    if (S.authError) { cls = 'error'; text = `Lien formateur refusé par le serveur — ${plural(n, 'signature', 'signatures')} conservée(s) sur cet appareil`; }
    else if (!online || S.netDown) { cls = 'offline'; text = `Hors connexion — ${plural(n, 'signature', 'signatures')} en attente`; }
    else if (S.syncing) { cls = 'pending'; text = 'Synchronisation en cours…'; }
    else if (S.failed) { cls = 'error'; text = `Serveur injoignable — ${plural(n, 'signature', 'signatures')} en attente (nouvel essai automatique)`; }
    else if (n) { cls = 'pending'; text = `${plural(n, 'signature', 'signatures')} en attente de synchronisation`; }
    else if (S.lastSync) { cls = 'synced'; text = `Tout est synchronisé · dernière synchro ${fmtTime(new Date(S.lastSync).toISOString())}`; }
    else { cls = 'pending'; text = 'Connecté — première synchronisation à venir'; }
    $bar.className = 'statusbar ' + cls;
    $txt.textContent = text + extra;
    $btn.disabled = S.syncing;
  }

  // ---------- États dérivés ----------
  function stateMap() {
    const m = {};
    if (S.roster) for (const [k, v] of Object.entries(S.roster.states)) m[k] = { ...v, pending: false };
    for (const [k, v] of Object.entries(S.done)) m[k] = { ...v, pending: false };
    for (const q of S.queue) m[keyOf(q.event.slotId, q.event.personId)] = { status: q.event.status, signedAt: q.event.signedAt, pending: true };
    return m;
  }

  // ---------- Écrans ----------
  function header(title, sub, back) {
    return h('header', { class: 'hdr' },
      back ? h('button', { class: 'back', type: 'button', onclick: back }, '‹ Demi-journées') : h('div', { class: 'brand' }, 'Trame · Émargement'),
      h('h1', {}, title), sub);
  }
  function progressBar(done, total) {
    const bar = h('div', { class: 'bar' }, h('i'));
    bar.firstChild.style.width = total ? Math.round((done / total) * 100) + '%' : '0%';
    return bar;
  }

  function banners() {
    const out = [];
    if (S.persistDenied && !S.persistDismissed) {
      out.push(h('div', { class: 'notice', role: 'alert' },
        h('strong', {}, 'Stockage non garanti'),
        h('span', {}, 'Conservation durable non garantie par ce navigateur : ne videz pas les données du site et synchronisez dès que possible. Sur iPhone, ajoutez l’application à l’écran d’accueil.'),
        h('button', { class: 'btn sm', type: 'button', onclick: () => { S.persistDismissed = true; render(); } }, 'Compris')));
    }
    if (S.authError) {
      out.push(h('div', { class: 'notice err', role: 'alert' },
        h('strong', {}, 'Lien formateur refusé par le serveur'),
        h('span', {}, `Il est inconnu, révoqué ou expiré. Vos ${plural(pending().length, 'signature', 'signatures')} en attente restent sur cet appareil : exportez-les, puis demandez un nouveau lien à l’organisme.`),
        h('button', { class: 'btn sm', type: 'button', id: 'exportq', onclick: exportQueue }, 'Exporter les signatures en attente'),
        S.pendingToken ? h('button', { class: 'btn sm', type: 'button', id: 'switchnow', onclick: async () => { exportQueue(); await switchIfPending(true); } }, 'Exporter puis passer à la nouvelle session') : null));
    }
    const rej = rejected();
    if (rej.length) {
      const reasons = [...new Set(rej.map((q) => String(q.rejected)))].join(' ; ');
      out.push(h('div', { class: 'notice err', id: 'rejbanner', role: 'alert' },
        h('strong', {}, `${plural(rej.length, 'signature', 'signatures')} refusée(s) par le serveur`),
        h('span', {}, `Motif : ${reasons}. Ces signatures ne seront jamais acceptées : exportez-les, puis retirez-les de cet appareil.`),
        h('button', { class: 'btn sm', type: 'button', id: 'exportrej', onclick: () => { exportQueue(rej); S.rejExported = true; render(); } }, 'Exporter les signatures refusées'),
        S.rejExported && !S.confirmRemoveRej ? h('button', { class: 'btn sm ghost', type: 'button', id: 'removerej', onclick: () => { S.confirmRemoveRej = true; render(); } }, 'Retirer de cet appareil') : null,
        S.rejExported && S.confirmRemoveRej ? h('span', { id: 'removerejconfirm', role: 'alertdialog' },
          h('span', {}, `Retirer définitivement ${plural(rej.length, 'signature refusée', 'signatures refusées')} de cet appareil ? Les signatures en attente ne sont pas touchées.`),
          h('button', { class: 'btn sm', type: 'button', id: 'removerejyes', onclick: removeRejected }, 'Oui, retirer'),
          h('button', { class: 'btn sm ghost', type: 'button', id: 'removerejno', onclick: () => { S.confirmRemoveRej = false; render(); } }, 'Annuler')) : null));
    }
    if (S.notice) out.push(h('div', { class: 'notice' }, S.notice));
    return out;
  }

  function viewMessage(title, msg, isErr) {
    return [h('header', { class: 'hdr' }, h('div', { class: 'brand' }, 'Trame · Émargement'), h('h1', {}, title)),
      h('div', { class: 'content' }, h('div', { class: isErr ? 'notice err' : 'notice' }, msg))];
  }

  function wipeBlock() {
    if (S.confirmWipe) {
      return h('div', { class: 'notice', id: 'wipeconfirm', role: 'alertdialog' },
        h('span', {}, 'La liste des participants et l’état des présences seront effacés de cet appareil. Les signatures déjà synchronisées restent sur le serveur.'),
        h('button', { class: 'btn sm', type: 'button', id: 'wipeyes', onclick: async () => { await wipeDevice('Données effacées de cet appareil. Rouvrez le lien formateur pour reprendre.'); } }, 'Oui, effacer'),
        h('button', { class: 'btn sm ghost', type: 'button', id: 'wipeno', onclick: () => { S.confirmWipe = false; render(); } }, 'Annuler'));
    }
    const n = pending().length;
    const nr = rejected().length;
    const blocked = n > 0 || nr > 0 || S.syncing;
    const why = n > 0 ? `${plural(n, 'signature', 'signatures')} en attente : synchronisez d’abord`
      : nr > 0 ? `${plural(nr, 'signature', 'signatures')} refusée(s) par le serveur : exportez-les puis retirez-les de cet appareil`
      : S.syncing ? 'Synchronisation en cours : patientez' : null;
    return h('div', { class: 'wipe' },
      h('button', { class: 'btn ghost', type: 'button', id: 'wipebtn', disabled: blocked, onclick: () => { S.confirmWipe = true; render(); } }, 'Effacer les données de cet appareil'),
      why ? h('p', { class: 'hint', id: 'wipewhy' }, why) : null);
  }

  function viewSlots() {
    const r = S.roster;
    const st = stateMap();
    const sub = h('div', { class: 'sub' }, h('span', { class: 'chip thread' }, r.session.site), h('span', {}, r.org));
    const items = r.slots.map((slot) => {
      const resolved = r.learners.filter((l) => st[keyOf(slot.id, l.id)]).length;
      const trainerDone = !!st[keyOf(slot.id, r.trainer.id)];
      const complete = resolved === r.learners.length && trainerDone;
      return h('button', { class: 'slotbtn', type: 'button', 'data-slot': slot.id, onclick: () => { S.slotId = slot.id; S.view = 'list'; S.confirmAbsent = null; render(); window.scrollTo(0, 0); } },
        h('div', { class: 'main' }, h('strong', {}, `${fmtDate(slot.date)} · ${partLabel(slot.part)}`), h('span', {}, `${slot.start} – ${slot.end} (heure locale, ${r.session.site})`)),
        complete ? h('span', { class: 'chip good' }, 'Clôturée') : h('span', { class: 'chip' }, `${resolved} / ${r.learners.length}`));
    });
    return [header(r.session.title, sub), h('div', { class: 'content' }, ...banners(), h('p', { class: 'hint' }, 'Choisissez la demi-journée à émarger.'), ...items, wipeBlock())];
  }

  function viewList() {
    const r = S.roster;
    const slot = r.slots.find((s) => s.id === S.slotId);
    if (!slot) { S.view = 'slots'; return viewSlots(); }
    const st = stateMap();
    const resolved = r.learners.filter((l) => st[keyOf(slot.id, l.id)]).length;
    const allResolved = resolved === r.learners.length;
    const trainerState = st[keyOf(slot.id, r.trainer.id)];
    const rows = r.learners.map((l) => {
      const s = st[keyOf(slot.id, l.id)];
      if (S.confirmAbsent === l.id && !s) {
        return h('div', { class: 'lrow' }, h('div', { class: 'confirm' }, h('span', {}, `Marquer « ${l.name} » absent·e ?`),
          h('button', { class: 'btn sm', type: 'button', 'data-act': 'absent-yes', onclick: () => addEvent(slot, l, 'apprenant', 'absent', null) }, 'Oui, absent·e'),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { S.confirmAbsent = null; render(); } }, 'Annuler')));
      }
      const cls = 'lbtn' + (s ? (s.status === 'absent' ? ' absent' : ' signed') : '');
      const label = !s ? 'À signer' : s.status === 'absent' ? 'Absent·e — toucher pour corriger (arrivé·e, signature)' : `Signé à ${fmtTime(s.signedAt)}`;
      return h('div', { class: 'lrow' },
        h('button', { class: cls, type: 'button', 'data-person': l.id, onclick: () => { if (s && s.status === 'absent') openPad(slot, l, 'apprenant', { correction: true }); else if (s) toast('Déjà signé pour cette demi-journée.'); else openPad(slot, l, 'apprenant'); } },
          h('div', { class: 'nm' }, h('strong', {}, l.name), h('span', {}, label + (s && s.pending ? ' · en attente d’envoi' : ''))),
          !s ? h('span', { class: 'chip info' }, 'Signer') : h('span', { class: 'chip ' + (s.status === 'absent' ? 'bad' : 'good') }, s.status === 'absent' ? 'Absent·e' : 'Signé')),
        !s ? h('button', { class: 'absbtn', type: 'button', 'data-act': 'absent', 'aria-label': `Marquer ${l.name} absent·e`, onclick: () => { S.confirmAbsent = l.id; render(); } }, 'Absent·e') : null);
    });
    const locked = !allResolved && !trainerState;
    const trow = h('div', { class: 'lrow' },
      h('button', { class: 'lbtn trainer' + (trainerState ? ' signed' : '') + (locked ? ' locked' : ''), type: 'button', 'data-person': r.trainer.id, 'aria-disabled': locked ? 'true' : null,
        onclick: () => { if (trainerState) toast('Déjà signé.'); else if (locked) toast('Faites d’abord signer ou marquer absents tous les apprenants.'); else openPad(slot, r.trainer, 'formateur'); } },
        h('div', { class: 'nm' }, h('strong', {}, `${r.trainer.name} · formateur·rice`),
          h('span', {}, trainerState ? `Signé à ${fmtTime(trainerState.signedAt)}${trainerState.pending ? ' · en attente d’envoi' : ''}` : locked ? 'Signe en dernier, pour clôturer' : 'À signer pour clôturer la demi-journée')),
        trainerState ? h('span', { class: 'chip good' }, 'Signé') : h('span', { class: 'chip thread' }, 'Clôture')));
    const sub = h('div', { class: 'sub' }, h('span', {}, `${fmtDate(slot.date)} · ${partLabel(slot.part)} · ${slot.start} – ${slot.end}`));
    const closed = allResolved && trainerState;
    return [header(r.session.title, sub, () => { S.view = 'slots'; S.confirmAbsent = null; render(); }),
      h('div', { class: 'content' }, ...banners(),
        h('div', { class: 'progress' }, h('span', {}, `${resolved} / ${r.learners.length} apprenants traités`), progressBar(resolved, r.learners.length)),
        closed ? h('div', { class: 'closed' }, 'Demi-journée clôturée. Merci !') : null,
        h('div', { class: 'rows' }, ...rows),
        h('div', { class: 'sep' }, 'Formateur·rice'), trow)];
  }

  function render() {
    if (document.body.classList.contains('padopen')) { renderStatus(); return; } // ne pas perturber la signature en cours
    let nodes;
    if (S.wiped) nodes = viewMessage('Appareil effacé', S.wiped, false);
    else if (S.fatal) nodes = viewMessage('Lien invalide', S.fatal, true);
    else if (!S.token) nodes = viewMessage('Lien formateur requis', 'Ouvrez le lien d’accès envoyé par l’organisme (il contient un jeton personnel).', false);
    else if (!S.roster) nodes = viewMessage('Première connexion', S.loadingRoster ? 'Chargement de la session…' : 'Une connexion est nécessaire lors de la première visite pour télécharger la liste des apprenants. Reconnectez-vous puis rechargez la page.', false);
    else nodes = S.view === 'list' ? viewList() : viewSlots();
    // Le re-rendu reconstruit le DOM : on garde le focus clavier sur le même élément (ligne, bouton) s'il y était.
    const ae = document.activeElement;
    const sel = ae && $app.contains(ae) ? (ae.getAttribute('data-person') ? `[data-person="${CSS.escape(ae.getAttribute('data-person'))}"]` : ae.id ? `#${CSS.escape(ae.id)}` : ae.getAttribute('data-slot') ? `[data-slot="${CSS.escape(ae.getAttribute('data-slot'))}"]` : null) : null;
    $app.replaceChildren(...nodes);
    if (sel) { const t = $app.querySelector(sel); if (t) t.focus(); }
    renderStatus();
  }

  // ---------- Événements de signature ----------
  async function addEvent(slot, person, role, status, signature, correction) {
    const event = {
      id: uuid(), sessionId: S.roster.session.id, slotId: slot.id, personId: person.id, role, status, signature,
      signedAt: new Date().toISOString(), deviceId: S.deviceId, appVersion: APP_VERSION,
    };
    if (correction) event.correction = true;
    if (!navigator.onLine || S.netDown) event.offline = true;
    const item = { id: event.id, event, createdAt: event.signedAt };
    await tx('queue', 'readwrite', (t) => { t.objectStore('queue').put(item); }); // durable avant toute confirmation
    S.queue.push(item);
    S.confirmAbsent = null;
    render();
    sync();
  }

  // ---------- Pavé de signature ----------
  const INK = '#101a33';
  function strokeShape(ctx, pts) {
    ctx.beginPath();
    if (pts.length === 1) { ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill(); return; }
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2);
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    ctx.stroke();
  }
  function exportPng(strokes) {
    const pts = strokes.flat();
    const minx = Math.min(...pts.map((p) => p.x)); const maxx = Math.max(...pts.map((p) => p.x));
    const miny = Math.min(...pts.map((p) => p.y)); const maxy = Math.max(...pts.map((p) => p.y));
    const bw = Math.max(maxx - minx, 1); const bh = Math.max(maxy - miny, 1);
    let scale = Math.min(320 / bw, 140 / bh, 1);
    const pad = 6;
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('canvas');
      c.width = Math.ceil(bw * scale) + pad * 2; c.height = Math.ceil(bh * scale) + pad * 2;
      const ctx = c.getContext('2d');
      ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
      for (const s of strokes) strokeShape(ctx, s.map((p) => ({ x: (p.x - minx) * scale + pad, y: (p.y - miny) * scale + pad })));
      const url = c.toDataURL('image/png');
      if (url.length <= 28000) return url;
      scale *= 0.7;
    }
    throw new Error('signature trop volumineuse');
  }

  function openPad(slot, person, role, opts = {}) {
    const opener = document.activeElement;
    const strokes = [];
    let cur = null; let curId = null; let ink = 0;
    const canvas = h('canvas', { 'aria-label': 'Zone de signature' });
    const err = h('p', { class: 'perr', role: 'alert' });
    const ok = h('button', { class: 'btn primary', type: 'button', id: 'padok', disabled: true }, 'Valider');
    const clear = h('button', { class: 'btn', type: 'button', id: 'padclear' }, 'Effacer');
    const cancel = h('button', { class: 'btn ghost', type: 'button', id: 'padcancel' }, 'Annuler');
    const legal = opts.correction ? `Correction : ${person.name} était noté·e absent·e et signe sa présence le ${fmtDate(slot.date)} (${partLabel(slot.part).toLowerCase()}). L’absence initiale reste au journal.` : role === 'formateur'
      ? 'En signant, je clôture la demi-journée et atteste de la présence des apprenants indiqués.'
      : `En signant, je confirme ma présence le ${fmtDate(slot.date)} (${partLabel(slot.part).toLowerCase()}).`;
    const ov = h('div', { class: 'pad', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Signature de ' + person.name, tabindex: '-1' },
      h('div', { class: 'ph' }, h('h2', {}, person.name), h('p', {}, legal)),
      h('div', { class: 'box' }, canvas), err,
      h('div', { class: 'pb' }, cancel, clear, ok));
    document.body.append(ov);
    document.body.classList.add('padopen');
    ov.focus();
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const f = [cancel, clear, ok].filter((b) => !b.disabled);
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
    ov.addEventListener('keydown', onKey);
    function restoreFocus() {
      const sel = opener && opener.getAttribute && opener.getAttribute('data-person');
      const t = sel ? document.querySelector(`[data-person="${CSS.escape(sel)}"]`) : null;
      if (t) t.focus();
    }
    const ctx = canvas.getContext('2d');

    function setup() {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth; const hh = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = INK;
      for (const s of strokes) strokeShape(ctx, s);
    }
    setup();
    window.addEventListener('resize', setup);
    const pt = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    function segment(pts) {
      const n = pts.length;
      ctx.beginPath();
      if (n === 1) { ctx.arc(pts[0].x, pts[0].y, 1.5, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill(); return; }
      if (n === 2) { ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y); } else {
        const a = pts[n - 3]; const b = pts[n - 2]; const c = pts[n - 1];
        ctx.moveTo((a.x + b.x) / 2, (a.y + b.y) / 2);
        ctx.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2);
      }
      ctx.stroke();
    }
    function addPoint(p) {
      const last = cur[cur.length - 1];
      if (last) ink += Math.hypot(p.x - last.x, p.y - last.y);
      cur.push(p); segment(cur);
    }
    canvas.addEventListener('pointerdown', (e) => {
      if (cur || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignoré */ }
      curId = e.pointerId; cur = []; strokes.push(cur); addPoint(pt(e));
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!cur || e.pointerId !== curId) return;
      e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      for (const ce of (evs.length ? evs : [e])) addPoint(pt(ce));
    });
    const end = (e) => {
      if (!cur || e.pointerId !== curId) return;
      cur = null; curId = null;
      ok.disabled = ink < 25;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    function close() {
      window.removeEventListener('resize', setup);
      ov.remove();
      document.body.classList.remove('padopen');
      render();
      restoreFocus();
    }
    clear.addEventListener('click', () => { strokes.length = 0; cur = null; ink = 0; ok.disabled = true; err.textContent = ''; setup(); });
    cancel.addEventListener('click', close);
    ok.addEventListener('click', async () => {
      if (ink < 25) return;
      ok.disabled = true;
      try {
        const png = exportPng(strokes);
        document.body.classList.remove('padopen');
        await addEvent(slot, person, role, 'présent', png, opts.correction);
        ov.remove();
        window.removeEventListener('resize', setup);
        restoreFocus();
        toast('Signature enregistrée.');
      } catch (e) {
        document.body.classList.add('padopen');
        err.textContent = 'Enregistrement impossible sur cet appareil : ' + (e && e.message ? e.message : 'erreur inconnue') + '. Réessayez.';
        ok.disabled = false;
      }
    });
  }

  // ---------- Démarrage ----------
  async function initPersist() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        const ok = (await navigator.storage.persisted()) || (await navigator.storage.persist());
        S.persistDenied = !ok;
      } else S.persistDenied = true;
    } catch { S.persistDenied = true; }
    render();
  }

  async function init() {
    $btn.addEventListener('click', () => { S.failCount = 0; sync(true); });
    window.addEventListener('online', () => { S.failCount = 0; sync(); renderStatus(); });
    window.addEventListener('offline', renderStatus);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
    setInterval(() => { if (navigator.onLine) sync(); }, 30000);

    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {});

    try { db = await openDb(); } catch {
      S.fatal = 'Le stockage local (IndexedDB) est indisponible dans ce navigateur : l’application ne peut pas fonctionner hors connexion.';
      render(); return;
    }
    S.token = (await metaGet('token')) || null;
    S.roster = (await metaGet('roster')) || null;
    S.lastSync = (await metaGet('lastSync')) || null;
    S.queue = (await allOf('queue')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    S.done = Object.fromEntries((await allOf('done')).map((d) => [d.key, { status: d.status, signedAt: d.signedAt }]));
    S.deviceId = await metaGet('deviceId');
    if (!S.deviceId) { S.deviceId = uuid(); await metaSet('deviceId', S.deviceId); }

    S.pendingToken = (await metaGet('pendingToken')) || null;
    const m = location.hash.match(/^#([0-9a-f]{32})$/);
    if (m) {
      if (S.token && S.token !== m[1] && S.queue.length) {
        // Signatures en attente : on garde le nouveau lien et on bascule automatiquement après l'envoi de la file.
        S.pendingToken = m[1]; await metaSet('pendingToken', m[1]);
      } else if (S.token !== m[1]) { S.pendingToken = m[1]; await switchIfPending(); }
      history.replaceState(null, '', location.pathname);
    }
    if (S.pendingToken && !S.queue.length) await switchIfPending();
    if (S.pendingToken) S.notice = 'Des signatures de la session actuelle sont encore en attente : elles sont envoyées d’abord, puis l’application passera automatiquement à la session du nouveau lien.';
    S.loadingRoster = !S.roster && !!S.token && navigator.onLine;
    render();
    initPersist();
    if (S.token) {
      if (!S.roster && navigator.onLine) {
        try { await refreshRoster(); } catch (e) { if (isRefusal(e) && !S.queue.length && (await wipeDevice(MSG_REVOKED))) return; }
        S.loadingRoster = false; render();
      }
      sync();
    }
  }

  init();
})();
