/* Documents : bibliothèque de tous les documents générés, piste d'audit des signatures, journal des e-mails
   et catalogue des modèles. Remplace les partages de fichiers et les envois depuis les boîtes personnelles :
   chaque document naît du dossier, se classe tout seul et reste tracé jusqu'à sa signature. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;
  var PG = 'documents', SIGNABLE = { convention: 1, contrat: 1 }, OLD = 3, PAGE = 50, MAIL_DAYS = 90;

  function typo(s) { return String(s == null ? '' : s).replace(/'/g, '’'); } // certains libellés et noms du socle gardent l'apostrophe droite
  function has(page) { return !!TR.routes[page]; }
  function lnk(page, id, label) { return has(page) ? ui.link(page, id, label) : label; } // un écran voisin peut ne pas être chargé
  function nm(table, id) { return typo(S.name(table, id)); }
  function typeLabel(t) { return typo(R.docTypes[t] || t); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function sessionOf(d) { return TR.get('sessions', d.sessionId); }
  function inScope(d) { return S.inScope(sessionOf(d)); }
  function firstSent(d) { return d.firstSentAt || d.sentAt; }
  function awaiting(d) { return !!SIGNABLE[d.type] && !d.signedAt && !!d.sentAt && d.status !== 'genere' && d.status !== 'archive'; }
  function waitDays(d) { return D.diff(D.today(), d.sentAt); }
  function hash(str, seed) { var x = (seed == null ? 2166136261 : seed) >>> 0; for (var i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619) >>> 0; } return x; }
  function latest(table, fn, key) { var best = null; TR.all(table).forEach(function (x) { if (fn(x) && (!best || key(x) > key(best))) best = x; }); return best; }

  /* Destinataire : le signataire de l'entreprise pour une convention, l'apprenant pour tout le reste. */
  function recipient(d) {
    var p = TR.get('people', d.personId), c = d.companyId ? TR.get('companies', d.companyId) : null;
    if (d.type === 'convention' && c) {
      var s = TR.get('people', (c.contactIds || [])[0]);
      return { name: typo(c.name), sub: 'pour ' + (p ? typo(p.name) : '—'), signer: s || p, person: p, company: c };
    }
    return { name: p ? typo(p.name) : '—', sub: c ? typo(c.name) : 'Particulier', signer: p, person: p, company: c };
  }

  /* Empreinte d'intégrité : déterministe, calculée sur l'identifiant et l'horodatage de chaque étape. */
  function fingerprint(d) {
    var src = [d.id, d.type, d.enrolmentId, d.createdAt, firstSent(d) || '', (d.reminders || []).map(function (r) { return r.at; }).join(','), d.signedAt || '', d.signedBy || ''].join('|'), out = [], x = 0;
    for (var i = 0; i < 8; i++) { x = hash(src + '#' + i, 2166136261 ^ (x + i * 40503)); out.push(('0000000' + x.toString(16)).slice(-8)); }
    return out.join(' ');
  }

  /* ---------- Sélecteurs (ajoutés au socle s'ils n'y sont pas) ---------- */
  function docStats() {
    var T = D.today(), month = T.slice(0, 7), from = D.add(T, -90), o = { total: 0, waiting: 0, waitingOld: 0, generated: 0, signedMonth: 0, signedConv: 0, signedContrat: 0, delayN: 0, sameDay: 0, delay: null }, sum = 0;
    TR.all('documents').forEach(function (d) {
      if (!inScope(d)) return;
      o.total++;
      if (d.status === 'genere') o.generated++;
      if (awaiting(d)) { o.waiting++; if (waitDays(d) > OLD) o.waitingOld++; }
      if (!d.signedAt) return;
      var day = d.signedAt.slice(0, 10);
      if (day.slice(0, 7) === month) { o.signedMonth++; if (d.type === 'convention') o.signedConv++; else o.signedContrat++; }
      if (day >= from && firstSent(d)) { var n = Math.max(0, D.diff(day, firstSent(d))); sum += n; o.delayN++; if (!n) o.sameDay++; }
    });
    if (o.delayN) o.delay = sum / o.delayN;
    return o;
  }
  if (!S.docStats) S.docStats = docStats;

  function mailCat(m) { return m.invoiceId || /facture/i.test(m.subject) ? 'Finance' : m.opportunityId || /devis|demande/i.test(m.subject) ? 'CRM' : 'Scolarité'; }
  function mailScope(m) {
    var o = (m.sessionId && TR.get('sessions', m.sessionId)) || (m.enrolmentId && TR.get('enrolments', m.enrolmentId)) || (m.invoiceId && TR.get('invoices', m.invoiceId)) || (m.personId && TR.get('people', m.personId));
    return S.inScope(o || null);
  }
  function sendTime(d, day) { // heure reconstituée du premier envoi, alignée sur celle que montre le fil du dossier
    if (!SIGNABLE[d.type]) return '08:00';
    var t = '10:00';
    if (d.signedAt && d.signedAt.slice(0, 10) === day && d.signedAt.slice(11, 16) <= t) t = pad(Math.max(0, +d.signedAt.slice(11, 13) - 1)) + ':' + d.signedAt.slice(14, 16);
    return t;
  }
  /* Objet, texte et destinataire d'un envoi : le signataire de l'entreprise pour une convention (apprenant en copie), l'apprenant sinon. */
  function mailOf(d, again) {
    var r = recipient(d), p = r.person || {}, to = r.signer || p, s = sessionOf(d), pr = s ? TR.get('programmes', s.programmeId) : null;
    var label = R.docTypes[d.type] || d.type, low = label.toLowerCase(), title = pr ? pr.title : '', fem = d.type === 'convention', third = !!to.id && to.id !== p.id, hello = 'Bonjour ' + (to.firstName || '') + ',\n\n', subject, body;
    if (SIGNABLE[d.type]) {
      subject = (again ? 'Relance — ' : '') + label + ' à signer — ' + title;
      body = again
        ? hello + 'Sauf erreur de notre part, ' + (third ? (fem ? 'la ' : 'le ') + low + ' de ' + p.name : 'votre ' + low) + ' pour la formation « ' + title + ' » attend toujours votre signature. ' + (fem ? 'Elle vous a été adressée' : 'Il vous a été adressé') + ' le ' + F.date(firstSent(d), 'long') + '.\n\nVous pouvez ' + (fem ? 'la' : 'le') + ' signer en ligne en quelques instants depuis votre espace : votre signature confirme l’inscription.'
        : hello + (third ? (fem ? 'La ' : 'Le ') + low + ' de ' + p.name : 'Votre ' + low) + ' est ' + (fem ? 'prête' : 'prêt') + '. Vous pouvez ' + (fem ? 'la' : 'le') + ' signer en ligne depuis votre espace.';
    } else if (d.type === 'convocation') {
      subject = 'Convocation — ' + title;
      body = hello + 'Vous êtes attendu le ' + F.date(s ? s.start : null, 'long') + ' à ' + F.clock('09:00') + '. Programme, plan d’accès et règlement intérieur sont joints.';
    } else { subject = d.title; body = hello + 'Veuillez trouver ci-joint : ' + d.title + '.'; }
    return { to: to.email || '', cc: third ? p.email || '' : '', subject: subject, body: body };
  }
  /* E-mail du premier envoi d'un document antérieur à la démonstration, reconstitué à partir du document. */
  function historic(d, day) {
    var m = mailOf(d, false);
    return { id: 'ENV-' + d.id.replace(/^DOC-/, ''), at: day + 'T' + sendTime(d, day), to: m.to, cc: m.cc, subject: m.subject, body: m.body, personId: d.personId, enrolmentId: d.enrolmentId, sessionId: d.sessionId, companyId: d.companyId, docId: d.id, live: false, cat: 'Scolarité' };
  }
  /* Journal des e-mails : ceux tracés par les opérations (TR.db.outbox) et le premier envoi des documents déjà partis.
     o : { days (90 par défaut, 0 = tout l'historique), enrolmentId } — du plus récent au plus ancien, périmètre appliqué. */
  function mailLog(o) {
    o = o || {};
    var from = o.days === 0 ? '' : D.add(D.today(), -(o.days || MAIL_DAYS)), out = [], byEnrol = {}, order = [], sent = {};
    TR.all('documents').forEach(function (d) {
      if (o.enrolmentId && d.enrolmentId !== o.enrolmentId) return;
      if (!byEnrol[d.enrolmentId]) { byEnrol[d.enrolmentId] = []; order.push(d.enrolmentId); }
      byEnrol[d.enrolmentId].push(d);
    });
    TR.all('outbox').forEach(function (m) {
      if (o.enrolmentId && m.enrolmentId !== o.enrolmentId) return;
      var doc = null, subject = String(m.subject || '');
      (byEnrol[m.enrolmentId] || []).forEach(function (d) { if (m.docId ? m.docId === d.id : subject === d.title || subject.indexOf(R.docTypes[d.type]) === 0) doc = d; });
      if (doc) sent[doc.id + '|' + m.at.slice(0, 10)] = 1;
      if (m.at.slice(0, 10) < from || !mailScope(m)) return;
      out.push({ id: m.id, at: m.at, to: m.to || '', cc: m.cc || '', subject: subject, body: m.body || '', personId: m.personId, enrolmentId: m.enrolmentId, sessionId: m.sessionId || (doc && doc.sessionId), companyId: m.companyId, invoiceId: m.invoiceId, opportunityId: m.opportunityId, docId: doc ? doc.id : null, live: true, cat: mailCat(m) });
    });
    order.forEach(function (k) {
      byEnrol[k].forEach(function (d) {
        var day = firstSent(d);
        if (!day || day < from || sent[d.id + '|' + day] || !inScope(d)) return; // déjà tracé par l'opération : pas de doublon
        out.push(historic(d, day));
      });
    });
    return TR.sortBy(out, function (m) { return m.at; }, true);
  }
  if (!S.mailLog) S.mailLog = mailLog;

  /* ---------- Opérations ---------- */
  function convocationIndex() { var have = {}; TR.all('documents').forEach(function (d) { if (d.type === 'convocation') have[d.enrolmentId] = 1; }); return have; }
  function convocable(e) { return !!e.validatedAt && (e.status === 'inscrit' || e.status === 'en_formation'); }
  var OD = {
    /* Envoi ou relance. Passe par O.doc.send (e-mail tracé, événement au fil), puis rétablit ce que cette opération écrase :
       un document à signer doit rester « À signer » pour les portails, la date du premier envoi sert au délai de signature,
       et une convention s'adresse au signataire de l'entreprise, pas à l'apprenant. */
    send: function (id) {
      var d = TR.get('documents', id);
      if (!d || d.signedAt) return d;
      var before = d.sentAt, first = d.firstSentAt || before, patch = {}, mail = mailOf(d, !!before && !!SIGNABLE[d.type]);
      O.doc.send(id);
      var box = TR.all('outbox'), m = box[box.length - 1]; // l'e-mail que l'opération vient de tracer : bon destinataire, objet explicite, lien vers le document
      if (m && m.enrolmentId === d.enrolmentId && m.subject === d.title) TR.update('outbox', m.id, { to: mail.to, cc: mail.cc, subject: mail.subject, body: mail.body, docId: d.id, sessionId: d.sessionId, companyId: d.companyId });
      if (SIGNABLE[d.type]) patch.status = 'a_signer';
      if (before) { patch.firstSentAt = first; patch.reminders = (d.reminders || []).concat([{ at: O.stamp().slice(0, 16), by: O.actor() }]); }
      TR.update('documents', id, patch);
      return d;
    },
    /* Relance les documents envoyés depuis plus de trois jours et toujours sans signature. Renvoie le nombre de relances. */
    remindAll: function (ids) {
      var n = 0;
      ids.forEach(function (id) { var d = TR.get('documents', id); if (d && awaiting(d) && waitDays(d) > OLD) { OD.send(id); n++; } });
      return n;
    },
    sendAll: function (ids) {
      var n = 0;
      ids.forEach(function (id) { var d = TR.get('documents', id); if (d && d.status === 'genere') { OD.send(id); n++; } });
      return n;
    },
    /* Convocations manquantes d'une session : une par inscription validée qui n'en a pas. Renvoie les documents créés. */
    convocations: function (sessionId, sendNow) {
      var s = TR.get('sessions', sessionId), made = [];
      if (!s) return made;
      var have = convocationIndex();
      S.enrolmentsOf(s.id).forEach(function (e) {
        if (!convocable(e) || have[e.id]) return;
        var person = TR.get('people', e.personId);
        var doc = O.doc.generate('convocation', e.id, sendNow ? 'envoye' : 'genere'), mail = mailOf(doc, false);
        made.push(doc);
        if (sendNow) O.mail(mail.to, mail.subject, mail.body, { personId: person.id, enrolmentId: e.id, sessionId: s.id, docId: doc.id });
      });
      if (made.length) O.log('Scolarité', sendNow ? F.plural(made.length, 'convocation générée et envoyée', 'convocations générées et envoyées') : F.plural(made.length, 'convocation générée', 'convocations générées') + ', à relire avant envoi', { sessionId: s.id }, { detail: 'Génération groupée depuis la bibliothèque de documents' });
      return made;
    }
  };
  if (!O.documents) O.documents = OD;

  /* ---------- Bibliothèque : filtres, tri, actions groupées ---------- */
  function state() { return TR.vs(PG, { tab: 'documents', type: '', status: '', session: '', q: '', sort: 'createdAt', dir: 'desc', limit: PAGE, mq: '', mcat: '' }); }
  function scoped() { return TR.where('documents', inScope); }
  function filtered(v, all) {
    return all.filter(function (d) {
      if (v.type && d.type !== v.type) return false;
      if (v.status && d.status !== v.status) return false;
      if (v.session && d.sessionId !== v.session) return false;
      if (!v.q) return true;
      var r = recipient(d);
      return TR.match(d.title + ' ' + d.id + ' ' + r.name + ' ' + r.sub, v.q);
    });
  }
  function sorted(v, rows) {
    var k = v.sort, sign = v.dir === 'asc' ? 1 : -1;
    return rows.slice().sort(function (a, b) {
      var x = a[k] || '', y = b[k] || '';
      if (!x !== !y) return x ? -1 : 1; // sans date : toujours en fin de liste
      if (x === y) return (a.id < b.id ? -1 : 1) * sign;
      return (x < y ? -1 : 1) * sign;
    });
  }
  function toRemind(rows) { return rows.filter(function (d) { return awaiting(d) && waitDays(d) > OLD; }); }
  function sortHead(v, key, label) {
    var on = v.sort === key;
    return h`<button type="button" class="dc-sort${on ? ' is-active' : ''}" data-action="dc.sort" data-key="${key}" title="Trier par cette date">${label}<span class="dc-sort__dir" aria-hidden="true">${on ? (v.dir === 'asc' ? '↑' : '↓') : '↕'}</span></button>`;
  }
  function waitNote(d) {
    if (!awaiting(d)) return '';
    var n = D.diff(D.today(), firstSent(d)), again = (d.reminders || []).length;
    return h`<div class="dc-wait${waitDays(d) > OLD ? ' dc-wait--old' : ''}">${n ? 'depuis ' + F.plural(n, 'jour') : 'envoyé aujourd’hui'}${again ? ' · ' + F.plural(again, 'relance') : ''}</div>`;
  }

  function docsTab(v, all) {
    var rows = sorted(v, filtered(v, all)), shown = rows.slice(0, v.limit), remind = toRemind(rows), drafts = rows.filter(function (d) { return d.status === 'genere'; }), waiting = rows.filter(awaiting).length;
    var types = {}, statuses = {}, sessions = {}, active = !!(v.type || v.status || v.session || v.q);
    all.forEach(function (d) { types[d.type] = 1; statuses[d.status] = 1; sessions[d.sessionId] = 1; });
    var sessionOptions = TR.sortBy(Object.keys(sessions).map(function (id) { return TR.get('sessions', id); }).filter(Boolean), function (s) { return s.start; }, true).map(function (s) { return { id: s.id, label: s.id + ' · ' + nm('programmes', s.programmeId) + ' · ' + nm('sites', s.siteId) }; });
    var empty = h`${ui.empty('Aucun document ne correspond', active ? 'Élargissez la recherche ou retirez un filtre.' : 'Les documents apparaissent ici dès qu’un dossier est admis.')}${active ? h`<div class="center" style="padding-bottom:20px">${ui.btn('Réinitialiser les filtres', 'dc.reset', null, { sm: true, icon: 'refresh' })}</div>` : ''}`;
    return h`<div class="filters dc-filters">${ui.search(PG, 'q', v.q, 'Personne, entreprise, titre…')}
        ${ui.filter(PG, 'type', Object.keys(R.docTypes).filter(function (t) { return types[t] || t === v.type; }).map(function (t) { return { id: t, label: typeLabel(t) }; }), v.type, 'Tous les types')}
        ${ui.filter(PG, 'status', R.docStatuses.filter(function (st) { return statuses[st.id] || st.id === v.status; }), v.status, 'Tous les états')}
        ${ui.filter(PG, 'session', sessionOptions, v.session, 'Toutes les sessions')}
        ${active ? ui.btn('Réinitialiser', 'dc.reset', null, { tone: 'ghost', sm: true }) : ''}</div>
      ${ui.card({ flush: true, cls: 'dc-library', body: h`<div class="dc-bar"><div class="dc-bar__info"><strong class="num">${F.num(rows.length)}</strong> ${rows.length > 1 ? 'documents' : 'document'}${active ? ' pour ces filtres' : ''}${waiting ? h` · <span class="num">${waiting}</span> en attente de signature${remind.length ? h`, dont <strong class="num">${remind.length}</strong> depuis plus de ${OLD} jours` : ''}` : ' · aucune signature en attente'}</div>
          <div class="dc-bar__actions">${drafts.length ? ui.btn(drafts.length > 1 ? 'Envoyer les ' + drafts.length + ' documents générés' : 'Envoyer le document généré', 'dc.sendAll', null, { sm: true, icon: 'send' }) : ''}${ui.btn(h`Relancer les signatures en attente<span class="dc-count">${remind.length}</span>`, 'dc.remindAll', null, { sm: true, icon: 'mail' })}${ui.btn('Générer les convocations', 'dc.convoc', null, { sm: true, tone: 'primary', icon: 'plus' })}</div></div>
        ${ui.table({
          rows: shown, max: v.limit, empty: empty, rowAction: function (d) { return { page: 'document', id: d.id }; },
          cols: [
            { label: 'Document', cell: function (d) { var s = sessionOf(d); return h`<div class="strong">${typeLabel(d.type)}</div><div class="sub">${s ? nm('programmes', s.programmeId) : ''} · <span class="mono">${d.id}</span></div>`; } },
            { label: 'Destinataire', cell: function (d) { var r = recipient(d); return h`<div class="strong">${r.name}</div><div class="sub">${r.sub}</div>`; } },
            { label: 'Session', cell: function (d) { var s = sessionOf(d); return s ? h`<span class="mono">${lnk('session', s.id, s.id)}</span><div class="sub nowrap">${nm('sites', s.siteId)} · ${F.date(s.start, 'court')}</div>` : '—'; } },
            { label: sortHead(v, 'createdAt', 'Créé le'), cls: 'nowrap num', cell: function (d) { return F.date(d.createdAt); } },
            { label: sortHead(v, 'sentAt', 'Envoyé le'), cls: 'nowrap num', cell: function (d) { return d.sentAt ? F.date(d.sentAt) : h`<span class="faint">à envoyer</span>`; } },
            { label: sortHead(v, 'signedAt', 'Signé le'), cls: 'nowrap num', cell: function (d) { return d.signedAt ? h`${F.date(d.signedAt)}<div class="sub">${typo(d.signedBy)}</div>` : h`<span class="faint">${SIGNABLE[d.type] ? 'en attente' : '—'}</span>`; } },
            { label: 'État', cls: 'tight', cell: function (d) { return h`${ui.status('doc', d.status)}${waitNote(d)}`; } }
          ]
        })}
        ${rows.length > shown.length ? h`<div class="dc-more"><span>${F.num(shown.length)} documents affichés sur ${F.num(rows.length)}</span>${ui.btn('Afficher les ' + Math.min(PAGE, rows.length - shown.length) + ' suivants', 'dc.more', null, { sm: true })}</div>` : ''}` })}`;
  }
  TR.on('dc.sort', function (x) { var v = state(); if (v.sort === x.key) v.dir = v.dir === 'asc' ? 'desc' : 'asc'; else { v.sort = x.key; v.dir = 'desc'; } });
  TR.on('dc.more', function () { state().limit += PAGE; });
  TR.on('dc.reset', function (x) { var v = state(); if (x.mails) { v.mq = v.mcat = ''; return; } v.type = v.status = v.session = v.q = ''; v.limit = PAGE; });
  TR.on('dc.show', function (x) {
    var v = state();
    v.tab = x.tab || 'documents'; v.limit = PAGE;
    if (x.status != null) { v.status = x.status; v.type = v.session = v.q = ''; }
    if (x.sort) { v.sort = x.sort; v.dir = 'desc'; }
  });

  TR.on('dc.remindAll', function () {
    var ids = toRemind(filtered(state(), scoped())).map(function (d) { return d.id; }), n = ids.length;
    if (!n) return ui.toast('Aucune relance à envoyer', { text: 'Aucun document de cette liste n’attend une signature depuis plus de ' + OLD + ' jours.' });
    ui.confirm({
      title: n > 1 ? 'Relancer ' + n + ' signatures en attente ?' : 'Relancer la signature en attente ?',
      text: (n > 1 ? n + ' documents envoyés depuis plus de ' + OLD + ' jours n’ont pas encore été signés. Un e-mail de relance part pour chacun' : 'Un document envoyé depuis plus de ' + OLD + ' jours n’a pas encore été signé. Un e-mail de relance part aussitôt') + ' ; chaque envoi est inscrit dans la piste d’audit du document et au fil du dossier.',
      okLabel: n > 1 ? 'Envoyer les ' + n + ' relances' : 'Envoyer la relance',
      onOk: function () { var done = OD.remindAll(ids); ui.toast(F.plural(done, 'relance envoyée', 'relances envoyées'), { tone: 'good', text: 'Les documents restent à signer ; les e-mails sont consultables dans l’onglet « E-mails envoyés ».' }); }
    });
  });
  TR.on('dc.sendAll', function () {
    var ids = filtered(state(), scoped()).filter(function (d) { return d.status === 'genere'; }).map(function (d) { return d.id; }), n = ids.length;
    if (!n) return ui.toast('Aucun document à envoyer');
    ui.confirm({
      title: n > 1 ? 'Envoyer ' + n + ' documents générés ?' : 'Envoyer le document généré ?',
      text: (n > 1 ? 'Chaque document part par e-mail à son destinataire' : 'Le document part par e-mail à son destinataire') + ' et passe à l’état « Envoyé ». L’envoi est tracé au fil du dossier.',
      okLabel: n > 1 ? 'Envoyer les ' + n + ' documents' : 'Envoyer le document',
      onOk: function () { var done = OD.sendAll(ids); ui.toast(F.plural(done, 'document envoyé', 'documents envoyés'), { tone: 'good' }); }
    });
  });
  TR.on('dc.send', function (x) {
    var d = TR.get('documents', x.id);
    if (!d || d.signedAt) return;
    var again = !!d.sentAt, sign = awaiting(d), to = mailOf(d).to;
    OD.send(d.id);
    ui.toast(again ? (sign ? 'Relance envoyée' : 'Document renvoyé') : 'Document envoyé', { tone: 'good', text: 'E-mail adressé à ' + (to || 'son destinataire') + ', tracé dans la piste d’audit et au fil du dossier.' });
  });

  /* Convocations : choix d'une session à venir, une ligne par session avec ce qui manque. */
  function ruleFor(ops) { return TR.where('automations', function (a) { return a.actions.some(function (x) { return ops.indexOf(x.op) !== -1; }); }); }
  function convocModal() {
    var T = D.today(), have = convocationIndex(), v = state(), rule = ruleFor(['doc.convocation'])[0];
    var list = TR.sortBy(TR.where('sessions', function (s) { return S.inScope(s) && s.start >= T && s.status !== 'annulee' && s.status !== 'terminee'; }), function (s) { return s.start + s.id; }).map(function (s) {
      var valid = S.enrolmentsOf(s.id).filter(convocable);
      return { s: s, valid: valid.length, missing: valid.filter(function (e) { return !have[e.id]; }).length };
    });
    var todo = list.filter(function (x) { return x.missing; }), ok = list.length - todo.length, pick = (todo.filter(function (x) { return x.s.id === v.session; })[0] || todo[0] || {}).s;
    var note = rule ? ui.callout(h`Règle « ${typo(rule.name)} » ${rule.enabled ? 'active : la convocation part d’elle-même vingt et un jours avant le démarrage. Cette action anticipe l’envoi pour les inscriptions déjà validées.' : 'désactivée : les convocations ne partent plus seules, elles se génèrent ici.'}`, rule.enabled ? 'thread' : 'warn', 'automatisations') : '';
    if (!todo.length) return ui.modal({ title: 'Générer les convocations', body: h`<div class="stack">${note}${ui.empty('Toutes les convocations sont à jour', list.length ? 'Aucune inscription validée des ' + F.plural(list.length, 'session') + ' à venir n’attend sa convocation.' : 'Aucune session à venir sur ce périmètre.')}</div>`, foot: ui.btn('Fermer', 'modal.close') });
    ui.modal({
      title: 'Générer les convocations', size: 'lg',
      body: h`<form data-submit="dc.convoc.run" class="stack">${note}
        <div class="field"><span class="field__label">Session à venir</span><div class="dc-picks">${todo.map(function (x) {
          var s = x.s;
          return h`<label class="dc-pick"><input type="radio" name="sessionId" value="${s.id}" ${pick && pick.id === s.id ? TR.raw('checked') : ''} required><span class="dc-pick__main"><span class="dc-pick__title">${nm('programmes', s.programmeId)}</span><span class="dc-pick__sub"><span class="mono">${s.id}</span> · ${nm('sites', s.siteId)} · démarre le ${F.date(s.start)} · J-${D.diff(s.start, T)}</span></span><span class="dc-pick__count num">${x.valid - x.missing} / ${x.valid} convoqués</span>${ui.pill(x.missing + ' à générer', 'warn', true)}</label>`;
        })}</div>${ok ? h`<span class="field__hint">${F.plural(ok, 'autre session à venir est à jour', 'autres sessions à venir sont à jour')} : rien à générer.</span>` : ''}</div>
        ${ui.check('send', 'Envoyer aussitôt par e-mail aux participants. Sans cela, les convocations restent à l’état « Généré », à relire avant envoi.', true)}
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Générer les convocations', null, null, { tone: 'primary', icon: 'check', submit: true })}</div></form>`
    });
  }
  TR.on('dc.convoc', convocModal);
  TR.onSubmit('dc.convoc.run', function (f) {
    if (!f.sessionId) return ui.toast('Choisissez une session', { tone: 'bad' });
    var made = OD.convocations(f.sessionId, !!f.send), v = state();
    ui.closeModal();
    if (!made.length) return ui.toast('Aucune convocation à générer pour cette session');
    v.tab = 'documents'; v.type = 'convocation'; v.session = f.sessionId; v.status = ''; v.q = ''; v.sort = 'createdAt'; v.dir = 'desc'; v.limit = PAGE;
    ui.toast(f.send ? F.plural(made.length, 'convocation générée et envoyée', 'convocations générées et envoyées') : F.plural(made.length, 'convocation générée', 'convocations générées'), { tone: 'good', text: f.send ? 'Chaque convocation est classée dans le dossier du participant et l’e-mail est tracé.' : 'Elles sont classées dans le dossier de chaque participant et restent à envoyer.' });
  });

  /* ---------- E-mails envoyés ---------- */
  var SENDERS = { 'Scolarité': ['Scolarité', 'scolarite'], CRM: ['Conseil en formation', 'conseil'], Finance: ['Comptabilité clients', 'comptabilite'] };
  function senderDomain() { var s = TR.all('staff')[0]; return s && s.email ? s.email.split('@')[1] : 'ecole.example'; }
  function mailPerson(m) {
    var p = m.personId ? TR.get('people', m.personId) : null;
    if (p && TR.norm(p.email) === TR.norm(m.to)) return p;
    return TR.find('people', function (x) { return x.email && TR.norm(x.email) === TR.norm(m.to); }) || null;
  }
  function mailsTab(v, log) {
    var rows = log.filter(function (m) { return (!v.mcat || m.cat === v.mcat) && (!v.mq || TR.match(m.to + ' ' + m.subject + ' ' + m.body + ' ' + (m.personId ? S.name('people', m.personId) : ''), v.mq)); });
    var T = D.today(), today = rows.filter(function (m) { return m.at.slice(0, 10) === T; }).length, active = !!(v.mq || v.mcat), cats = {};
    log.forEach(function (m) { cats[m.cat] = 1; });
    var domains = [{ id: 'Scolarité', label: 'Scolarité' }, { id: 'CRM', label: 'Commercial' }, { id: 'Finance', label: 'Finance' }].filter(function (c) { return cats[c.id] || c.id === v.mcat; }); // seuls les domaines qui ont écrit
    return h`<div class="filters dc-filters">${ui.search(PG, 'mq', v.mq, 'Destinataire, objet, contenu…')}${domains.length > 1 || v.mcat ? ui.filter(PG, 'mcat', domains, v.mcat, 'Tous les domaines') : ''}${active ? ui.btn('Réinitialiser', 'dc.reset', { mails: 1 }, { tone: 'ghost', sm: true }) : ''}</div>
      ${ui.card({ flush: true, body: h`<div class="dc-bar"><div class="dc-bar__info"><strong class="num">${F.num(rows.length)}</strong> ${rows.length > 1 ? 'e-mails' : 'e-mail'} sur ${MAIL_DAYS} jours${active ? ' pour ces filtres' : ''} · <span class="num">${today}</span> aujourd’hui. Tous partent de la plateforme et restent attachés au dossier : plus rien ne dort dans une boîte personnelle.</div></div>
        ${ui.table({
          rows: rows, max: 60, rowAction: function (m) { return { action: 'dc.mail', data: { id: m.id } }; },
          empty: ui.empty(active ? 'Aucun e-mail ne correspond' : 'Aucun e-mail sur cette période', active ? 'Modifiez la recherche ou le domaine.' : 'Les envois apparaîtront ici dès le premier document envoyé.'),
          cols: [
            { label: 'Envoyé le', cls: 'nowrap num', cell: function (m) { return F.dateTime(m.at); } },
            { label: 'Destinataire', cell: function (m) { var p = mailPerson(m); return h`<div class="strong">${p ? typo(p.name) : 'Destinataire externe'}</div><div class="sub mono dc-addr">${m.to || '—'}</div>`; } },
            { label: 'Objet', cell: function (m) { var lines = String(m.body).split('\n').filter(Boolean); return h`<div class="strong">${typo(m.subject)}</div><div class="sub dc-clip">${typo(lines[1] || lines[0] || '')}</div>`; } },
            { label: 'Pièce jointe', cls: 'nowrap', cell: function (m) { var d = m.docId ? TR.get('documents', m.docId) : null; return d ? h`<span class="dc-att" title="${typo(d.title)}">${ui.icon('documents')}<span class="mono">${d.id}</span></span>` : h`<span class="faint">—</span>`; } },
            { label: 'Domaine', cls: 'tight', cell: function (m) { return ui.sys(m.cat); } }
          ]
        })}` })}`;
  }
  /* Le message tel que le lit son destinataire. */
  function mailModal(m) {
    var p = mailPerson(m), doc = m.docId ? TR.get('documents', m.docId) : null, from = SENDERS[m.cat] || SENDERS['Scolarité'], tenant = typo(TR.db.settings.tenantName);
    var pars = typo(m.body).split(/\n{2,}/).map(function (par) { return h`<p>${TR.join(par.split('\n'), TR.raw('<br>'))}</p>`; });
    var refs = [m.enrolmentId ? h`dossier <span class="mono">${lnk('dossier', m.enrolmentId, m.enrolmentId)}</span>` : null, p ? h`fiche de ${lnk('contact', p.id, typo(p.name))}` : null, m.invoiceId ? h`facture <span class="mono">${m.invoiceId}</span>` : null, m.opportunityId ? h`opportunité <span class="mono">${lnk('opportunite', m.opportunityId, m.opportunityId)}</span>` : null].filter(Boolean);
    ui.modal({
      title: 'E-mail envoyé', size: 'lg',
      body: h`<div class="dc-mail"><div class="dc-mail__head">${ui.avatar(tenant, 'lg')}<div class="grow"><div class="strong">${tenant} · ${from[0]}</div><div class="small muted mono">${from[1]}@${senderDomain()}</div><div class="small" style="margin-top:4px"><span class="muted">À :</span> ${p ? h`<strong>${typo(p.name)}</strong> ` : ''}<span class="mono">${m.to || '—'}</span></div>${m.cc ? h`<div class="small"><span class="muted">Copie :</span> <span class="mono">${m.cc}</span></div>` : ''}</div><div class="small muted nowrap num">${F.dateTime(m.at)}</div></div>
          <h3 class="dc-mail__subject">${typo(m.subject)}</h3><div class="dc-mail__body">${pars}<p class="muted">${tenant}<br>${from[0]}</p></div>
          ${doc ? h`<div class="dc-mail__att">${ui.icon('documents')}<span class="grow"><span class="strong">${typo(doc.title)}</span><span class="small muted" style="display:block">Pièce jointe · <span class="mono">${doc.id}</span></span></span>${ui.status('doc', doc.status)}</div>` : ''}</div>
        ${refs.length ? h`<div style="margin-top:12px">${ui.callout(h`Envoi rattaché : ${TR.join(refs, ', ')}.`, 'thread', 'thread')}</div>` : ''}`,
      foot: h`${doc ? ui.linkBtn('Ouvrir le document', 'document', doc.id, { icon: 'documents' }) : ''}${ui.btn('Fermer', 'modal.close')}`
    });
  }
  TR.on('dc.mail', function (x) { var m = mailLog({ days: 0 }).filter(function (y) { return y.id === x.id; })[0]; if (m) mailModal(m); });

  /* ---------- Modèles ---------- */
  var MODELS = {
    devis: { phase: 'Avant la formation', use: 'Proposition chiffrée adressée au prospect : formation, session, nombre de places, prix et durée de validité.', when: 'Généré et envoyé dès qu’une opportunité passe à l’étape « ' + R.label('opp', 'proposition') + ' » ; un nouveau devis s’émet à tout moment depuis la fiche opportunité.', fields: ['Contact', 'Entreprise', 'Programme', 'Session et dates', 'Nombre de places', 'Prix unitaire', 'Total et TVA', 'Date de validité'] },
    convention: { phase: 'Avant la formation', sign: true, use: 'Contrat conclu avec l’entreprise qui finance la formation de son salarié, en application des articles L. 6353-1 et suivants du Code du travail.', when: 'Générée à l’admission du dossier lorsqu’une entreprise finance, puis envoyée aussitôt pour signature électronique. La signature déclenche la suite.', ops: ['doc.archive'], fields: ['Organisme et déclaration d’activité', 'Entreprise', 'Apprenant et fonction', 'Programme et objectifs', 'Session, dates et lieu', 'Durée', 'Prix', 'Échéancier par financeur', 'Signataires'] },
    contrat: { phase: 'Avant la formation', sign: true, use: 'Contrat conclu avec la personne qui finance elle-même sa formation (articles L. 6353-3 à L. 6353-7) : délai de rétractation et acompte plafonné à 30 %.', when: 'Généré à l’admission du dossier lorsqu’aucune entreprise ne finance, puis envoyé aussitôt pour signature électronique. La signature déclenche la suite.', ops: ['doc.archive'], fields: ['Organisme et déclaration d’activité', 'Stagiaire', 'Programme et objectifs', 'Session, dates et lieu', 'Durée', 'Prix', 'Échéancier', 'Délai de rétractation', 'Signataires'] },
    convocation: { phase: 'Avant la formation', use: 'Confirme la participation et donne les informations pratiques : première journée, horaires, lieu, contact, accessibilité et pièces jointes.', when: 'Envoyée vingt et un jours avant le démarrage à chaque inscription validée ; l’envoi peut être anticipé depuis l’onglet « Documents ».', ops: ['doc.convocation'], fields: ['Apprenant', 'Programme', 'Première journée et horaires', 'Lieu et salle', 'Dates et durée', 'Gestionnaire de formation', 'Aménagements'] },
    programme: { phase: 'Avant la formation', use: 'Fiche détaillée du programme : objectifs, public, prérequis, contenu, modalités d’évaluation et accessibilité. Jointe au devis et à la convocation.', when: 'Mis à jour à chaque modification de la fiche du catalogue : le devis, la convocation et le site web reprennent toujours la même version.', fields: ['Intitulé et niveau', 'Public et prérequis', 'Objectifs', 'Modules', 'Durée et modalité', 'Tarif de l’entité', 'Prochaines sessions'] },
    reglement: { phase: 'Avant la formation', use: 'Règles applicables aux stagiaires (articles L. 6352-3 et R. 6352-1 et suivants du Code du travail). Son acceptation est une pièce du dossier d’inscription.', when: 'Joint à la convocation ; l’acceptation en ligne par l’apprenant est tracée parmi les pièces du dossier.', fields: ['Organisme', 'Apprenant', 'Acceptation au dossier'] },
    feuille_emargement: { phase: 'Pendant la formation', sign: true, use: 'Preuve de présence par demi-journée, signée sur téléphone, sur tablette ou en classe virtuelle ; exigée par les financeurs.', when: 'Ouverte pour chaque séance planifiée, puis scellée à la clôture de la séance.', ops: ['attendance.lock'], fields: ['Formation et session', 'Séance et créneau', 'Lieu', 'Formateur', 'Apprenants attendus', 'Signatures horodatées', 'Mode de signature'] },
    certificat_realisation: { phase: 'Après la formation', use: 'Atteste que l’action a été réalisée et précise la durée effectivement suivie ; pièce justificative attendue par les OPCO et pour le CPF.', when: 'Généré et envoyé à la fin de la session pour chaque participant.', ops: ['doc.certificates'], fields: ['Organisme et représentant légal', 'Apprenant', 'Entreprise', 'Action et dates', 'Durée prévue', 'Durée suivie (émargements)'] },
    attestation_fin: { phase: 'Après la formation', use: 'Remise à l’apprenant en fin de parcours : objectifs, durée de l’action et résultat de l’évaluation des acquis.', when: 'Générée et envoyée à la fin de la session, en même temps que le certificat de réalisation.', ops: ['doc.certificates'], fields: ['Apprenant', 'Programme et objectifs', 'Dates et durée', 'Résultat de l’évaluation', 'Mention'] },
    facture: { phase: 'Facturation', use: 'Une facture par échéance et par financeur (entreprise, OPCO, CPF, particulier), en euros ou en francs CFA selon l’entité.', when: 'L’échéancier se crée à la validation de l’inscription ; chaque échéance devient une facture numérotée à sa date et les soldes partent en fin de session.', ops: ['invoice.schedule', 'invoice.balance'], fields: ['Entité émettrice', 'Payeur et financement', 'Session', 'Échéance', 'Lignes par apprenant', 'TVA ou exonération', 'Règlements reçus', 'Reste à payer'] },
    diplome: { phase: 'Après la formation', use: 'Diplôme, certificat ou attestation de compétences, avec un code de vérification consultable en ligne sans compte.', when: 'Délivré après la délibération du jury pour les parcours diplômants et certifiants ; dès la fin de la session pour les formations courtes.', ops: ['doc.certificates'], fields: ['Apprenant', 'Programme et niveau', 'Session', 'Mention', 'Code de vérification', 'Date de délivrance'] },
    releve: { phase: 'Après la formation', use: 'Notes par module, moyenne générale, décision du jury et mention pour les parcours diplômants et certifiants.', when: 'Établi après la délibération du jury, à partir des résultats arrêtés par le responsable pédagogique.', fields: ['Apprenant', 'Programme et niveau', 'Modules', 'Notes sur 20', 'Moyenne', 'Décision du jury', 'Mention'] }
  };
  function sessionScope(id) { return S.inScope(TR.get('sessions', id)); }
  function modelCounts() {
    var n = {}, by = {};
    TR.all('documents').forEach(function (d) { if (inScope(d)) by[d.type] = (by[d.type] || 0) + 1; });
    Object.keys(by).forEach(function (t) { n[t] = F.plural(by[t], 'document émis', 'documents émis'); });
    n.devis = F.plural(TR.count('quotes', function (q) { return S.inScope(TR.get('opportunities', q.opportunityId)); }), 'devis émis', 'devis émis');
    n.facture = F.plural(TR.count('invoices', function (i) { return S.inScope(i) && i.status !== 'prevue' && i.status !== 'annulee'; }), 'facture émise', 'factures émises');
    n.feuille_emargement = F.plural(TR.count('seances', function (x) { return x.closed && sessionScope(x.sessionId); }), 'feuille scellée', 'feuilles scellées');
    n.diplome = F.plural(TR.count('certificates', function (c) { return sessionScope(c.sessionId); }), 'titre délivré', 'titres délivrés');
    n.releve = F.plural(TR.count('enrolments', function (e) { return S.inScope(e) && !!e.result; }), 'résultat de jury', 'résultats de jury');
    n.programme = F.plural(TR.all('programmes').length, 'fiche programme', 'fiches programme');
    n.reglement = 'Version en vigueur';
    return n;
  }
  function modelsTab() {
    var counts = modelCounts(), auto = has('automatisations');
    return h`<div class="grid grid--3 dc-models">${Object.keys(R.docTypes).map(function (t) {
      var m = MODELS[t] || { phase: 'Scolarité', use: typeLabel(t), when: 'À la demande.', fields: [] }, rules = m.ops ? ruleFor(m.ops) : [];
      return ui.card({
        cls: 'dc-model', title: typeLabel(t), actions: m.sign ? ui.pill('Signature électronique', 'thread', true) : '',
        body: h`<div class="dc-model__phase">${m.phase}</div><p class="dc-model__use">${m.use}</p>
          <div class="dc-model__k">Génération</div><p class="small">${m.when}</p>
          ${rules.map(function (r) { return h`<div class="dc-model__rule">${ui.icon('automatisations')}<span class="grow">Règle « ${auto ? ui.link('automatisations', null, typo(r.name)) : typo(r.name)} »</span>${ui.pill(r.enabled ? 'Active' : 'Désactivée', r.enabled ? 'good' : 'warn')}</div>`; })}
          <div class="dc-model__k">Champs de fusion</div><div class="dc-model__fields">${m.fields.map(function (f) { return ui.chip(f); })}</div>`,
        foot: h`<span class="grow num">${counts[t] || 'Aucun document émis'}</span>${ui.btn('Aperçu', 'dc.model', { type: t }, { sm: true, icon: 'eye' })}`
      });
    })}</div>`;
  }

  /* Corps propres au module pour les trois modèles que le socle ne détaille pas ; l'en-tête et le pied restent ceux du socle. */
  function shell(doc, inner) {
    var token = 'dc-corps-du-modele', d = {};
    for (var k in doc) d[k] = doc[k];
    d.title = token;
    var out = TR.docs.body(d).toString(), mark = '<p>' + token + '</p>';
    return TR.raw(out.indexOf(mark) === -1 ? '<article class="doc">' + inner + '</article>' : out.replace(mark, function () { return inner.toString(); }));
  }
  function programmeBody(p, s) {
    var ent = TR.get('entities', s.entityId) || {}, cur = ent.currency || 'EUR', price = cur === 'XOF' ? p.priceXOF || s.price : p.priceEUR, T = D.today();
    var next = TR.sortBy(TR.where('sessions', function (x) { return x.programmeId === p.id && x.start >= T && x.status !== 'annulee' && !x.intraCompanyId; }), function (x) { return x.start; }).slice(0, 4);
    return h`<h2>${p.title}</h2><p class="muted">${[p.family, p.domain, p.level].filter(Boolean).join(' · ')}</p>
      <table style="margin-top:12px"><tbody><tr><th>Public</th><td>${p.audience}</td></tr><tr><th>Prérequis</th><td>${p.prerequisites}</td></tr><tr><th>Durée</th><td>${p.durationDays} jours, soit ${F.hours(p.durationHours)}${p.months ? ' réparties sur ' + p.months + ' mois' : ''}</td></tr><tr><th>Modalité</th><td>${p.modality}</td></tr><tr><th>Tarif</th><td>${F.money(price, cur)}${ent.vatRate ? ' hors taxes' : ' net de taxe'}${p.cpf ? ' · éligible au CPF' : ''}</td></tr></tbody></table>
      <h3>Objectifs opérationnels</h3><ul>${p.objectives.map(function (o) { return h`<li>${o}</li>`; })}</ul>
      <h3>Contenu</h3><ol>${p.modules.map(function (m) { return h`<li>${m}</li>`; })}</ol>
      <h3>Suivi et évaluation</h3><p>L’assiduité est attestée par émargement numérique à chaque demi-journée. Les acquis sont évalués ${p.family === 'Formation courte' ? 'par mises en situation et questionnaire final' : 'par contrôle continu, études de cas et soutenance devant un jury'}. Un certificat de réalisation est remis à l’issue de l’action.</p>
      <h3>Accessibilité</h3><p>Les locaux et les classes virtuelles sont accessibles aux personnes en situation de handicap. Tout besoin d’aménagement est étudié avec la référente handicap avant l’entrée en formation.</p>
      ${next.length ? h`<h3>Prochaines sessions</h3><table><thead><tr><th>Session</th><th>Dates</th><th>Lieu</th><th class="right">Places libres</th></tr></thead><tbody>${next.map(function (x) { return h`<tr><td>${x.id}</td><td>${F.range(x.start, x.end)}</td><td>${x.distance ? 'À distance' : nm('sites', x.siteId)}</td><td class="right">${S.sessionInfo(x).free}</td></tr>`; })}</tbody></table>` : ''}`;
  }
  function reglementBody(e, person, s) {
    var ent = TR.get('entities', s.entityId) || {};
    return h`<p>Établi en application des articles L. 6352-3, L. 6352-4 et R. 6352-1 à R. 6352-15 du Code du travail, le présent règlement s’applique à toute personne inscrite à une action de formation organisée par <strong>${ent.name || typo(TR.db.settings.tenantName)}</strong>, pendant toute la durée de celle-ci.</p>
      <h3>Article 1 — Assiduité et émargement</h3><p>Les stagiaires suivent l’ensemble des séances prévues au programme. La présence est attestée par un émargement numérique à chaque demi-journée. Toute absence est signalée au gestionnaire de formation et justifiée dans les quarante-huit heures ; l’employeur et le financeur en sont informés.</p>
      <h3>Article 2 — Horaires et accès</h3><p>Les horaires figurent sur la convocation. L’accès aux locaux est réservé aux stagiaires, aux intervenants et au personnel pendant les heures de formation. Les classes virtuelles obéissent aux mêmes règles de ponctualité et de participation.</p>
      <h3>Article 3 — Santé et sécurité</h3><p>Chacun veille à sa sécurité et à celle des autres en respectant les consignes en vigueur sur le site, notamment les consignes d’incendie affichées dans les locaux. Tout accident est déclaré immédiatement au responsable du site. Il est interdit de fumer et de vapoter dans les locaux et d’y introduire des boissons alcoolisées.</p>
      <h3>Article 4 — Comportement et ressources</h3><p>Les stagiaires adoptent un comportement respectueux de chacun. Les supports remis et les ressources de la plateforme pédagogique sont réservés à un usage personnel ; leur diffusion est soumise à l’accord de l’organisme.</p>
      <h3>Article 5 — Sanctions et droits de la défense</h3><p>Tout manquement peut donner lieu à un avertissement écrit ou à une exclusion temporaire ou définitive. Aucune sanction n’est prononcée sans que le stagiaire ait été informé des griefs retenus contre lui, convoqué à un entretien et mis en mesure de s’expliquer, assisté de la personne de son choix. L’employeur et le financeur sont informés de la sanction prise.</p>
      <h3>Article 6 — Représentation des stagiaires</h3><p>Pour les formations d’une durée supérieure à cinq cents heures, un délégué titulaire et un délégué suppléant sont élus au scrutin uninominal à deux tours, au plus tôt vingt heures et au plus tard quarante heures après le début de la formation.</p>
      <h3>Article 7 — Réclamations</h3><p>Toute réclamation peut être adressée au gestionnaire de formation ou à la responsable qualité ; elle est enregistrée, traitée dans un délai cible de cinq jours ouvrés et donne lieu à une réponse écrite.</p>
      <div class="doc__sign"><div class="doc__signbox"><strong>Le stagiaire</strong><br>${typo(person.name)}<br>${e.pieces && e.pieces.reglement ? h`<span class="mono">Règlement accepté en ligne, pièce enregistrée au dossier ${e.id}</span>` : h`<span class="faint">Acceptation en attente</span>`}</div><div></div></div>`;
  }
  /* Le jeu de données porte la décision du jury et la mention, pas les notes : elles sont déduites de la mention, de façon stable pour un même dossier. */
  function releveBody(e, p, person, s) {
    var mean = e.result === 'valide' ? ({ 'Très bien': 17, 'Bien': 15, 'Assez bien': 13 }[e.mention] || 11) : e.result === 'ajourne' ? 8.5 : 12.5, rnd = TR.prng(hash(e.id));
    var offs = p.modules.map(function () { return (rnd() - 0.5) * 3; }), shift = TR.avg(offs) || 0;
    var rows = p.modules.map(function (m, i) { return { module: m, note: Math.round((mean + offs[i] - shift) * 2) / 2 }; }), avg = TR.avg(rows, function (r) { return r.note; }) || 0;
    return h`<p><strong>${typo(person.name)}</strong> — ${p.title}${p.level ? h` (${p.level})` : ''}<br>Session ${s.id}, du ${F.date(s.start)} au ${F.date(s.end)}</p>
      <table style="margin-top:12px"><thead><tr><th>Module</th><th class="right">Note sur 20</th><th>Résultat</th></tr></thead><tbody>${rows.map(function (r) { return h`<tr><td>${r.module}</td><td class="right">${F.dec(r.note)}</td><td>${r.note >= 10 ? 'Validé' : 'À rattraper'}</td></tr>`; })}
      <tr><td class="right"><strong>Moyenne générale</strong></td><td class="right"><strong>${F.dec(avg, 2)}</strong></td><td></td></tr></tbody></table>
      <h3>Décision du jury</h3><p>${e.result === 'valide' ? h`<strong>Admis</strong>${e.mention && e.mention !== 'Sans mention' ? ', mention ' + e.mention : ', sans mention'}` : e.result === 'ajourne' ? h`<strong>Ajourné</strong> — les modules non validés peuvent être représentés à la session suivante` : 'Parcours en cours : délibération à venir'}.</p>
      <div class="doc__sign"><div class="doc__signbox"><strong>Pour le jury</strong><br>${nm('trainers', s.leadTrainerId)}, président du jury<br><span class="mono">Établi le ${F.date(D.today())}</span></div><div></div></div>`;
  }
  /* Aperçu d'un modèle fusionné avec un dossier réel du périmètre. Renvoie { body, caption, last } ou null. */
  function preview(type) {
    var T = D.today(), e = null;
    function pick(fn) { return latest('enrolments', function (x) { return S.inScope(x) && fn(x); }, function (x) { return (x.validatedAt || x.createdAt) + x.id; }); }
    function draft(x) { return { id: 'Aperçu', type: type, title: typeLabel(type), status: 'genere', createdAt: T, sentAt: null, signedAt: null, signedBy: null, signature: null, enrolmentId: x.id, sessionId: x.sessionId, personId: x.personId, companyId: x.companyId }; }
    function about(x) { return h`Fusionné avec le dossier <span class="mono">${lnk('dossier', x.id, x.id)}</span> : ${lnk('contact', x.personId, nm('people', x.personId))}, ${nm('programmes', x.programmeId)} (<span class="mono">${lnk('session', x.sessionId, x.sessionId)}</span>).`; }
    var last = latest('documents', function (d) { return d.type === type && inScope(d); }, function (d) { return d.createdAt + d.id; });
    if (type === 'devis') {
      var q = latest('quotes', function (x) { var op = TR.get('opportunities', x.opportunityId); return op && S.inScope(op) && TR.get('programmes', op.programmeId); }, function (x) { return x.date + x.id; });
      return q ? { body: TR.docs.quote(q), caption: h`Fusionné avec l’opportunité <span class="mono">${lnk('opportunite', q.opportunityId, q.opportunityId)}</span> : ${nm('opportunities', q.opportunityId)}.` } : null;
    }
    if (type === 'facture') {
      var inv = latest('invoices', function (x) { return S.inScope(x) && x.status !== 'prevue' && x.status !== 'annulee'; }, function (x) { return x.issueDate + x.id; });
      return inv ? { body: TR.docs.invoice(inv), caption: h`Fusionné avec la facture <span class="mono">${inv.id}</span>, adressée à ${typo(inv.payerLabel)}.` } : null;
    }
    if (type === 'feuille_emargement') {
      var sc = latest('seances', function (x) { return x.closed && sessionScope(x.sessionId); }, function (x) { return x.date + x.slot + x.id; });
      return sc ? { body: TR.docs.sheet(sc), caption: h`Fusionné avec la séance du ${F.date(sc.date, 'long')} de la session <span class="mono">${lnk('session', sc.sessionId, sc.sessionId)}</span>.` } : null;
    }
    if (type === 'diplome') {
      var c = latest('certificates', function (x) { return sessionScope(x.sessionId) && x.type === 'diplome'; }, function (x) { return x.issuedAt + x.id; }) || latest('certificates', function (x) { return sessionScope(x.sessionId); }, function (x) { return x.issuedAt + x.id; });
      return c ? { body: TR.docs.certificate(c), caption: h`Fusionné avec le dossier de ${lnk('contact', c.personId, nm('people', c.personId))} : ${typo(c.title)}.` } : null;
    }
    if (type === 'convention') e = pick(function (x) { return x.companyId && x.validatedAt && R.holdsSeat(x); });
    else if (type === 'contrat') e = pick(function (x) { return !x.companyId && x.validatedAt && R.holdsSeat(x); });
    else if (type === 'convocation') e = pick(function (x) { return convocable(x) && TR.get('sessions', x.sessionId).start >= T; }) || pick(convocable);
    else if (type === 'certificat_realisation' || type === 'attestation_fin') e = pick(function (x) { return x.status === 'termine'; });
    else if (type === 'releve') e = pick(function (x) { return x.result === 'valide'; }) || pick(function (x) { return !!x.result; });
    else e = pick(function (x) { return x.validatedAt && R.holdsSeat(x); });
    if (!e) return null;
    var s = TR.get('sessions', e.sessionId), p = TR.get('programmes', e.programmeId), person = TR.get('people', e.personId), d = draft(e), body;
    if (type === 'programme') body = shell(d, programmeBody(p, s));
    else if (type === 'reglement') body = shell(d, reglementBody(e, person, s));
    else if (type === 'releve') body = shell(d, releveBody(e, p, person, s));
    else body = TR.docs.body(d);
    return { body: body, caption: about(e), last: last };
  }
  TR.on('dc.model', function (x) {
    var p = null;
    try { p = preview(x.type); } catch (err) { if (window.console) console.error(err); }
    ui.modal({
      title: 'Modèle : ' + typeLabel(x.type), size: 'lg',
      body: p ? h`<div class="stack">${ui.callout(p.caption, 'thread', 'thread')}<div class="dc-paper">${p.body}</div></div>` : ui.empty('Aperçu indisponible sur ce périmètre', 'Aucun dossier de ce site ne permet d’illustrer ce modèle. Élargissez le périmètre dans la barre du haut.'),
      foot: h`${p && p.last ? ui.linkBtn('Ouvrir le dernier document émis', 'document', p.last.id, { icon: 'documents' }) : ''}${ui.btn('Fermer', 'modal.close')}`
    });
  });

  /* ---------- Écran « Documents » ---------- */
  function kpiBtn(o, data) {
    return h`<button type="button" class="kpi kpi--link dc-kpi${o.tone ? ' kpi--' + o.tone : ''}" data-action="dc.show"${ui.data(data)}><span class="kpi__label">${o.label}</span><span class="kpi__value">${o.value}${o.unit ? h`<small>${o.unit}</small>` : ''}</span><span class="kpi__sub">${o.sub}</span></button>`;
  }
  TR.route(PG, {
    title: 'Documents', space: 'bo',
    nav: { group: 'Scolarité', label: 'Documents', icon: 'documents', order: 50, badge: function () { var st = docStats(); return st.waiting ? { n: st.waiting, warn: st.waitingOld > 0 } : null; } },
    render: function () {
      var v = state(), st = docStats(), all = scoped(), log = mailLog(), T = D.today(), m30 = D.add(T, -30), mails30 = 0, mailsToday = 0;
      log.forEach(function (m) { var day = m.at.slice(0, 10); if (day >= m30) mails30++; if (day === T) mailsToday++; });
      var quick = st.delay != null && st.delay < 0.5;
      return h`${ui.pageHead({ eyebrow: 'Scolarité', title: 'Documents', sub: 'Chaque document naît du dossier : généré sans ressaisie, envoyé, signé en ligne et classé tout seul. Les e-mails partent de la plateforme et restent attachés au dossier.' })}
      <div class="stack"><div class="kpi-grid">
        ${kpiBtn({ label: 'En attente de signature', value: F.num(st.waiting), sub: !st.waiting ? 'aucune signature en attente' : st.waitingOld ? F.plural(st.waitingOld, 'envoi') + ' de plus de ' + OLD + ' jours à relancer' : 'tous envoyés depuis ' + OLD + ' jours au plus', tone: st.waitingOld ? 'warn' : st.waiting ? null : 'good' }, { status: 'a_signer' })}
        ${kpiBtn({ label: 'Signés ce mois-ci', value: F.num(st.signedMonth), sub: F.plural(st.signedConv, 'convention') + ' · ' + F.plural(st.signedContrat, 'contrat') }, { status: 'signe', sort: 'signedAt' })}
        ${ui.kpi({ label: 'Délai moyen de signature', value: st.delay == null ? '—' : quick ? '< 1' : F.dec(st.delay), unit: st.delay == null ? null : quick || st.delay < 1.95 ? 'jour' : 'jours', sub: st.delayN ? F.plural(st.delayN, 'signature') + ' sur 90 jours' : 'aucune signature sur 90 jours', tone: st.delay != null && st.delay <= OLD ? 'good' : null })}
        ${kpiBtn({ label: 'E-mails envoyés sur 30 jours', value: F.num(mails30), sub: mailsToday ? F.plural(mailsToday, 'envoi') + ' aujourd’hui' : 'tous rattachés à un dossier' }, { tab: 'mails' })}
      </div>
      <div>${ui.tabs(PG, 'tab', [{ id: 'documents', label: 'Documents', count: F.num(all.length) }, { id: 'mails', label: 'E-mails envoyés', count: F.num(log.length) }, { id: 'modeles', label: 'Modèles', count: Object.keys(R.docTypes).length }], v.tab)}
        ${v.tab === 'mails' ? mailsTab(v, log) : v.tab === 'modeles' ? modelsTab() : docsTab(v, all)}</div></div>`;
    }
  });

  /* ---------- Fiche d'un document ---------- */
  function paper(d) {
    try { return TR.docs.body(d); }
    catch (err) { return ui.callout('L’aperçu ne peut pas être reconstitué : le dossier ou la session liés à ce document sont introuvables.', 'warn'); }
  }
  function stepsOf(d) {
    var sent = !!d.sentAt, signed = !!d.signedAt, n = sent ? D.diff(D.today(), firstSent(d)) : 0, st = [{ label: 'Généré', sub: F.date(d.createdAt), state: 'done' }];
    if (SIGNABLE[d.type]) {
      st.push({ label: 'Envoyé pour signature', sub: sent ? F.date(firstSent(d)) : 'à envoyer', state: sent ? 'done' : 'current' });
      st.push({ label: 'Signé', sub: signed ? F.dateTime(d.signedAt) : sent ? (n ? 'en attente depuis ' + F.plural(n, 'jour') : 'en attente depuis aujourd’hui') : null, state: signed ? 'done' : sent ? 'current' : '' });
      st.push({ label: 'Archivé avec sa preuve', sub: signed ? 'bibliothèque documentaire' : null, state: signed ? 'done' : '' });
    } else {
      st.push({ label: 'Envoyé', sub: sent ? F.date(firstSent(d)) : 'à envoyer', state: sent ? 'done' : 'current' });
      st.push({ label: 'Classé au dossier', sub: 'bibliothèque documentaire', state: 'done' });
    }
    return st;
  }
  /* Piste d'audit, du plus récent au plus ancien : génération, envois (un e-mail par envoi), signature, archivage. */
  function audit(d, mails) {
    var ev = [], by = {}, sign = !!SIGNABLE[d.type], sends = TR.sortBy(mails, function (m) { return m.at; });
    (d.reminders || []).forEach(function (x) { by[x.at] = x.by; });
    ev.push({ at: d.createdAt, system: 'Scolarité', auto: true, text: 'Document généré à partir du modèle « ' + typeLabel(d.type) + ' »', detail: 'données du dossier ' + d.enrolmentId });
    sends.forEach(function (m, i) { ev.push({ at: m.at, system: 'Scolarité', live: m.live, actor: by[m.at.slice(0, 16)] || null, text: i ? (sign ? 'Relance de signature envoyée' : 'Document renvoyé') : sign ? 'Envoyé pour signature électronique' : 'Envoyé par e-mail', detail: 'à ' + (m.to || 'son destinataire') + (m.cc ? ', copie à ' + m.cc : '') }); });
    if (!sends.length && firstSent(d)) ev.push({ at: firstSent(d), system: 'Scolarité', text: sign ? 'Envoyé pour signature électronique' : 'Envoyé par e-mail' });
    if (d.signedAt) {
      ev.push({ at: d.signedAt, system: 'Scolarité', text: 'Signé électroniquement par ' + typo(d.signedBy || 'le signataire'), detail: 'identité confirmée par un code à usage unique reçu par SMS' + (d.signature ? ', signature manuscrite jointe' : '') });
      ev.push({ at: d.signedAt, system: 'Automatisation', auto: true, text: 'Document signé archivé avec sa preuve de signature', detail: typo(d.storage) });
    }
    return ev.reverse();
  }
  function filingCard(d, siblings) {
    var sp = TR.get('integrations', 'sharepoint'), file = typeLabel(d.type) + ' — ' + d.id, segs = ['Bibliothèque'].concat(String(d.storage || '').split('/').filter(Boolean).map(typo));
    return ui.card({
      title: 'Classement automatique', sub: 'bibliothèque documentaire', flush: true,
      body: h`<div class="dc-filing"><div class="dc-path">${segs.map(function (seg) { return h`<span class="dc-path__seg">${seg}</span><span class="dc-path__sep" aria-hidden="true">›</span>`; })}<span class="dc-path__seg dc-path__seg--file">${ui.icon('documents')}${file}</span></div>
          <p class="small muted">Rangé sans intervention dès sa création, d’après la session et le nom de l’apprenant${sp && sp.status === 'connecte' ? h` ; emplacement synchronisé avec ${sp.name}` : ''}.</p>
          <div>${ui.btn('Copier le chemin', 'dc.copy', { text: segs.join(' / ') + ' / ' + file, label: 'Chemin copié' }, { sm: true, icon: 'copy' })}</div></div>
        ${siblings.length ? h`<div class="dc-filing__head">Dans le même dossier</div><div class="list">${siblings.map(function (x) { return h`<div class="list__item" data-action="nav" data-page="document" data-id="${x.id}">${ui.icon('documents')}<div class="list__main"><div class="list__title">${typeLabel(x.type)}</div><div class="list__sub"><span class="mono">${x.id}</span> · ${F.date(x.signedAt || x.sentAt || x.createdAt)}</div></div>${ui.status('doc', x.status)}</div>`; })}</div>` : ''}`
    });
  }
  function notFound(id) {
    return h`${ui.pageHead({ crumbs: [['Documents', PG], [id || 'Document']], eyebrow: 'Scolarité', title: 'Document introuvable' })}
      ${ui.card({ body: h`${ui.empty('Document introuvable', id ? h`Aucun document ne porte la référence <span class="mono">${id}</span>. Il a peut-être été créé avant une réinitialisation de la démonstration.` : 'Aucune référence de document n’a été indiquée.')}<div class="center" style="padding-bottom:12px">${ui.linkBtn('Retour aux documents', PG, null, { tone: 'primary', icon: 'back' })}</div>` })}`;
  }

  TR.route('document', {
    title: 'Document', space: 'bo', parent: PG,
    render: function (id) {
      var d = id ? TR.get('documents', id) : null;
      if (!d) return notFound(id);
      var T = D.today(), r = recipient(d), s = sessionOf(d), e = TR.get('enrolments', d.enrolmentId), p = r.person, pr = s ? TR.get('programmes', s.programmeId) : null, sign = !!SIGNABLE[d.type], wait = awaiting(d);
      var mails = mailLog({ enrolmentId: d.enrolmentId, days: 0 }).filter(function (m) { return m.docId === d.id; }), events = audit(d, mails), fp = fingerprint(d);
      var siblings = TR.sortBy(TR.where('documents', function (x) { return x.enrolmentId === d.enrolmentId && x.id !== d.id; }), function (x) { return x.createdAt + x.id; }), sentToday = d.sentAt === T, last = (d.reminders || []).slice(-1)[0];
      var actions = h`${ui.status('doc', d.status)}
        ${d.status === 'genere' ? ui.btn('Envoyer', sign ? 'dc.send' : 'doc.send', { id: d.id }, { tone: 'primary', icon: 'send' }) : ''}
        ${wait && !sentToday ? ui.btn('Relancer', 'dc.send', { id: d.id }, { icon: 'mail' }) : ''}
        ${wait ? ui.btn('Signer', 'doc.sign', { id: d.id }, { tone: 'primary', icon: 'sign' }) : ''}
        ${!sign && d.sentAt && !sentToday && d.status !== 'genere' ? ui.btn('Renvoyer', 'dc.send', { id: d.id }, { icon: 'mail' }) : ''}
        ${ui.btn('Copier le lien de partage', 'dc.link', { id: d.id }, { icon: 'link' })}`;
      var n = wait ? D.diff(T, firstSent(d)) : 0;
      var notice = wait ? ui.callout(h`<strong>${n ? 'En attente de signature depuis ' + F.plural(n, 'jour') : 'Envoyé aujourd’hui pour signature'}.</strong> ${r.signer ? typo(r.signer.name) : 'Le signataire'} n’a pas encore signé${last ? h` ; dernière relance le ${F.dateTime(last.at)} par ${typo(last.by)}` : ''}.${sentToday ? ' La relance sera possible à partir de demain.' : ''}`, waitDays(d) > OLD ? 'warn' : null, 'clock') : '';
      return h`${ui.pageHead({
        crumbs: [['Documents', PG], [d.id]], eyebrow: typeLabel(d.type), title: typo(d.title),
        sub: h`Pour ${r.name}${d.type === 'convention' && p ? h`, au bénéfice de ${typo(p.name)}` : ''} · session <span class="mono">${d.sessionId}</span>`, actions: actions
      })}
      <div class="stack">${ui.card({ body: ui.steps(stepsOf(d)) })}
      <div class="grid grid--main"><div class="stack">
        ${ui.card({ title: 'Aperçu', sub: 'tel qu’il est envoyé et archivé', body: h`<div class="dc-paper">${paper(d)}</div>` })}
      </div><div class="stack">
        ${ui.card({ title: sign ? 'Piste d’audit de la signature' : 'Piste d’audit', sub: F.plural(events.length, 'événement'), body: h`<div class="stack">${notice}${ui.thread(events)}
          <div class="dc-print"><div class="row row--between"><span class="field__label">Empreinte d’intégrité</span>${ui.btn('Copier', 'dc.copy', { text: fp.replace(/ /g, ''), label: 'Empreinte copiée' }, { sm: true, icon: 'copy' })}</div><div class="dc-print__value" id="dc-fingerprint" data-i18n-skip>${fp}</div><p class="small muted">Calculée sur la référence du document et l’horodatage de chaque étape : elle change à chaque envoi et à la signature, ce qui permet de vérifier que la preuve n’a pas été modifiée.</p></div></div>` })}
        ${ui.card({ title: 'Rattachement', body: ui.dl([
          ['Destinataire', h`${r.signer ? typo(r.signer.name) : r.name}${r.signer && r.signer.email ? h`<div class="small muted mono">${r.signer.email}</div>` : ''}`],
          p ? ['Apprenant', lnk('contact', p.id, typo(p.name))] : null,
          r.company ? ['Entreprise', lnk('compte', r.company.id, typo(r.company.name))] : ['Financement', 'Particulier'],
          e ? ['Dossier', h`<span class="mono">${lnk('dossier', e.id, e.id)}</span> ${ui.status('enrol', e.status)}`] : null,
          s ? ['Session', h`<span class="mono">${lnk('session', s.id, s.id)}</span> · ${F.range(s.start, s.end)}`] : null,
          pr ? ['Programme', lnk('programme', pr.id, typo(pr.title))] : null,
          s ? ['Site', nm('sites', s.siteId)] : null
        ]) })}
        ${filingCard(d, siblings)}
        ${mails.length ? ui.card({ title: 'E-mails liés', sub: 'cliquez pour lire', flush: true, body: h`<div class="list">${mails.map(function (m) { return h`<div class="list__item" data-action="dc.mail" data-id="${m.id}">${ui.icon('mail')}<div class="list__main"><div class="list__title">${typo(m.subject)}</div><div class="list__sub">${F.dateTime(m.at)} · <span class="mono">${m.to}</span></div></div></div>`; })}</div>` }) : ''}
        ${e ? ui.card({ title: 'Le fil du dossier', sub: e.id, cls: 'card--thread', actions: has('dossier') ? ui.linkBtn('Ouvrir le dossier', 'dossier', e.id, { sm: true, tone: 'ghost' }) : '', body: ui.thread(S.thread({ enrolmentId: e.id }), { max: 8 }) }) : ''}
      </div></div></div>`;
    }
  });
  TR.on('dc.copy', function (x) { ui.copy(x.text || '', x.label); });
  TR.on('dc.link', function (x) {
    var d = TR.get('documents', x.id);
    if (d) ui.copy(typo(d.title) + ' (' + d.id + ')\n' + location.href.split('#')[0] + ui.href('document', d.id), 'Lien de partage copié');
  });
})();
