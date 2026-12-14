'use strict';
(() => {
  const root = document.getElementById('root');
  const PART = { matin: 'Matin', 'après-midi': 'Après-midi' };

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }

  async function api(path, opts = {}) {
    const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
    if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    const r = await fetch(path, init);
    let data = null;
    try { data = await r.json(); } catch { /* pas de JSON */ }
    if (!r.ok) { const e = new Error((data && data.error) || 'Erreur ' + r.status); e.status = r.status; throw e; }
    return data;
  }

  function login() {
    const err = h('p', { class: 'err', role: 'alert' });
    const input = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', required: true });
    const form = h('form', { class: 'card narrow', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try { await api('/api/admin/login', { method: 'POST', body: { token: input.value } }); start(); } catch (x) { err.textContent = x.message; }
    } },
    h('h1', {}, 'Trame · Émargement'), h('p', { class: 'muted' }, 'Administration — saisissez le mot de passe (ADMIN_TOKEN).'),
    h('label', {}, 'Mot de passe', input), h('button', { class: 'btn primary', type: 'submit' }, 'Se connecter'), err);
    root.replaceChildren(form);
    input.focus();
  }

  function fmtDate(d) {
    return new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d + 'T12:00:00Z'));
  }

  function slotsFromForm(f) {
    const slots = [];
    const start = new Date(f.date.value + 'T12:00:00Z');
    const n = Number(f.days.value);
    let d = new Date(start);
    let count = 0;
    while (count < n && count < 60) {
      const dow = d.getUTCDay();
      if (f.weekdays.checked ? (dow !== 0 && dow !== 6) : true) {
        const ds = d.toISOString().slice(0, 10);
        if (f.am.checked) slots.push({ date: ds, part: 'matin', start: f.amStart.value, end: f.amEnd.value });
        if (f.pm.checked) slots.push({ date: ds, part: 'après-midi', start: f.pmStart.value, end: f.pmEnd.value });
        count++;
      }
      d = new Date(d.getTime() + 86400000);
    }
    return slots;
  }

  function createForm(onDone) {
    const msg = h('p', { role: 'alert' });
    const f = {
      title: h('input', { required: true, maxLength: 120, placeholder: 'Ex. : Management d’équipe — promotion A' }),
      site: h('select', {}, ['Paris', 'Lyon', 'Abidjan'].map((s) => h('option', { value: s }, s))),
      trainer: h('input', { required: true, maxLength: 100, placeholder: 'Nom du formateur' }),
      learners: h('textarea', { required: true, placeholder: 'Un·e apprenant·e par ligne' }),
      date: h('input', { type: 'date', required: true, value: new Date().toISOString().slice(0, 10) }),
      days: h('input', { type: 'number', min: 1, max: 60, value: 3 }),
      weekdays: h('input', { type: 'checkbox', checked: true }),
      am: h('input', { type: 'checkbox', checked: true }), pm: h('input', { type: 'checkbox', checked: true }),
      amStart: h('input', { type: 'time', value: '09:00' }), amEnd: h('input', { type: 'time', value: '12:30' }),
      pmStart: h('input', { type: 'time', value: '14:00' }), pmEnd: h('input', { type: 'time', value: '17:30' }),
    };
    return h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault(); msg.textContent = ''; msg.className = '';
      try {
        const slots = slotsFromForm(f);
        const learners = f.learners.value.split('\n').map((s) => s.trim()).filter(Boolean);
        await api('/api/admin/sessions', { method: 'POST', body: { title: f.title.value, site: f.site.value, trainerName: f.trainer.value, learners, slots } });
        onDone();
      } catch (x) { msg.className = 'err'; msg.textContent = x.message; }
    } },
    h('h2', {}, 'Nouvelle session'),
    h('div', { class: 'grid2' }, h('label', {}, 'Intitulé', f.title), h('label', {}, 'Site', f.site), h('label', {}, 'Formateur·rice', f.trainer)),
    h('label', {}, 'Apprenants', f.learners, h('span', { class: 'hint' }, 'Un nom par ligne. Le fuseau horaire est déduit du site (Abidjan : Africa/Abidjan ; Paris et Lyon : Europe/Paris).')),
    h('div', { class: 'grid2' }, h('label', {}, 'Premier jour', f.date), h('label', {}, 'Nombre de jours', f.days),
      h('label', {}, 'Jours ouvrés seulement', f.weekdays)),
    h('div', { class: 'grid2' },
      h('label', {}, h('span', {}, f.am, ' Matin'), h('div', { class: 'row' }, f.amStart, f.amEnd)),
      h('label', {}, h('span', {}, f.pm, ' Après-midi'), h('div', { class: 'row' }, f.pmStart, f.pmEnd))),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'Créer la session'), h('button', { class: 'btn', type: 'button', onclick: onDone }, 'Annuler')), msg);
  }

  function sessionCard(s, reload) {
    const out = h('div', { role: 'status' });
    const rows = s.completeness.map((c) => h('tr', {},
      h('td', {}, h('strong', {}, fmtDate(c.date)), ' · ', PART[c.part], h('div', { class: 'hint' }, `${c.start}–${c.end} (heure locale)`)),
      h('td', {}, h('progress', { max: c.expected, value: c.present + c.absent }), ' ', `${c.present} / ${c.expected} signé(s)`, c.absent ? h('div', { class: 'hint' }, `${c.absent} absent(s)`) : null),
      h('td', {}, c.trainerSigned ? h('span', { class: 'chip good' }, 'Formateur signé') : h('span', { class: 'chip' }, 'Formateur : non')),
      h('td', {}, c.complete ? h('span', { class: 'chip good' }, 'Complète') : (c.present + c.absent + (c.trainerSigned ? 1 : 0) ? h('span', { class: 'chip warn' }, 'En cours') : h('span', { class: 'chip' }, 'Vide'))),
      h('td', {}, h('a', { class: 'btn sm', href: `/api/admin/sessions/${s.id}/slots/${c.slotId}/sheet`, target: '_blank', rel: 'noopener' }, 'Feuille A4'))));
    return h('section', { class: 'card' },
      h('div', { class: 'row between' },
        h('div', { class: 'sessiontitle' }, h('h2', {}, s.title), h('span', { class: 'chip info' }, s.site), h('span', { class: 'muted' }, s.timezone)),
        h('span', { class: 'muted' }, `${s.learners.length} apprenant(s) · formateur : ${s.trainer.name}`)),
      h('div', { style: false }, h('table', { class: 't' }, h('thead', {}, h('tr', {}, ['Demi-journée', 'Signatures', 'Formateur', 'État', 'Export'].map((x) => h('th', {}, x)))), h('tbody', {}, rows))),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary sm', type: 'button', onclick: async () => {
          try {
            const r = await api(`/api/admin/sessions/${s.id}/trainer-link`, { method: 'POST', body: {} });
            const url = location.origin + r.path;
            const inp = h('input', { readOnly: true, value: url, 'aria-label': 'Lien formateur' });
            out.replaceChildren(h('div', { class: 'linkbox' }, h('strong', {}, 'Lien formateur (à envoyer au formateur, affiché une seule fois)'), inp,
              h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { inp.select(); navigator.clipboard && navigator.clipboard.writeText(url).catch(() => {}); } }, 'Copier'),
                h('a', { class: 'btn sm', href: url, target: '_blank', rel: 'noopener' }, 'Ouvrir')),
              h('span', { class: 'hint' }, 'Ce lien donne accès à cette seule session. Seule son empreinte SHA-256 est conservée côté serveur.')));
          } catch (x) { out.replaceChildren(h('span', { class: 'err' }, x.message)); }
        } }, 'Générer un lien formateur'),
        h('button', { class: 'btn sm', type: 'button', id: 'links-' + s.id, onclick: async () => {
          try {
            const r = await api(`/api/admin/sessions/${s.id}/trainer-links`);
            const fmt = (iso) => new Date(iso).toLocaleString('fr-FR');
            out.replaceChildren(h('div', { class: 'linkbox' }, h('strong', {}, 'Liens formateur émis'),
              r.links.length ? r.links.map((l) => h('div', { class: 'row between' },
                h('span', {}, `…${l.id.slice(0, 6)} · créé le ${fmt(l.createdAt)} · `, l.revokedAt ? `révoqué le ${fmt(l.revokedAt)}` : (l.active ? `valable jusqu’au ${fmt(l.expiresAt)}` : 'expiré')),
                l.active ? h('button', { class: 'btn sm', type: 'button', 'data-revoke': l.id, onclick: async () => {
                  if (!confirm('Révoquer ce lien ? Le formateur ne pourra plus synchroniser avec celui-ci.')) return;
                  try { await api(`/api/admin/sessions/${s.id}/trainer-links/${l.id}/revoke`, { method: 'POST', body: {} }); reload(); } catch (x) { out.replaceChildren(h('span', { class: 'err' }, x.message)); }
                } }, 'Révoquer') : null)) : h('span', { class: 'hint' }, 'Aucun lien émis.'),
              h('span', { class: 'hint' }, 'Un lien expire 7 jours après la dernière demi-journée. La révocation est inscrite au journal chaîné.')));
          } catch (x) { out.replaceChildren(h('span', { class: 'err' }, x.message)); }
        } }, 'Liens émis'),
        h('a', { class: 'btn sm', href: `/api/admin/sessions/${s.id}/export.csv` }, 'Export CSV'),
        h('button', { class: 'btn sm ghost', type: 'button', onclick: reload }, 'Actualiser')),
      out);
  }

  async function dashboard(showForm) {
    const wrap = h('div', { class: 'wrap' });
    const verifyOut = h('span', { role: 'status' });
    const top = h('header', { class: 'top' }, h('span', { class: 'brand' }, 'Trame · Émargement'), h('span', {}, 'Administration'), h('span', { class: 'sp' }),
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        try { const v = await api('/api/verify'); verifyOut.className = v.ok ? 'ok' : 'err'; verifyOut.textContent = v.ok ? `Chaîne intacte (${v.count} enreg.)` : `Chaîne rompue${v.brokenAt ? ' à seq ' + v.brokenAt : ''} : ${v.reason || ''}`; } catch (x) { verifyOut.textContent = x.message; }
      } }, 'Vérifier la chaîne'),
      verifyOut,
      h('a', { class: 'btn', href: '/api/export/events?since=0', target: '_blank', rel: 'noopener' }, 'Export JSON'),
      h('button', { class: 'btn', type: 'button', onclick: async () => { await api('/api/admin/logout', { method: 'POST', body: {} }); login(); } }, 'Déconnexion'));
    root.replaceChildren(top, wrap);
    try { const me = await api('/api/admin/me'); if (me.readOnly) wrap.append(h('p', { class: 'err', role: 'alert' }, 'ATTENTION — mode lecture seule : ' + me.readOnly)); } catch { /* traité plus bas */ }
    if (showForm) { wrap.append(createForm(() => dashboard(false))); return; }
    let data;
    try { data = await api('/api/admin/sessions'); } catch (x) { if (x.status === 401) return login(); wrap.append(h('p', { class: 'err' }, x.message)); return; }
    wrap.append(h('div', { class: 'row between' }, h('h1', {}, 'Sessions'), h('button', { class: 'btn primary', type: 'button', id: 'new', onclick: () => dashboard(true) }, 'Nouvelle session')));
    if (!data.sessions.length) wrap.append(h('div', { class: 'card' }, h('p', {}, 'Aucune session pour le moment. Créez-en une, ou lancez '), h('code', {}, 'node tools/seed.js'), h('span', {}, '.')));
    for (const s of data.sessions.slice().reverse()) wrap.append(sessionCard(s, () => dashboard(false)));
  }

  async function start() {
    try { await api('/api/admin/me'); dashboard(false); } catch { login(); }
  }
  start();
})();
