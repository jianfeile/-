/* Portails : l'espace de l'apprenant (pensé d'abord pour le téléphone) et celui du responsable formation d'une
   entreprise cliente. Ils lisent et écrivent les mêmes tables que le back-office : une signature, un paiement,
   une évaluation ou une demande faits ici apparaissent aussitôt dans le dossier, la facturation et le CRM. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;
  var PA = 'espace-apprenant', PE = 'espace-entreprise';

  var RANK = { en_formation: 0, inscrit: 1, admis: 2, dossier_incomplet: 3, preinscrit: 4, termine: 5, abandon: 6, annule: 7 };
  var LIVE = { preinscrit: 1, dossier_incomplet: 1, admis: 1, inscrit: 1, en_formation: 1 };
  var COMPANY_DOCS = { convention: 'Conventions', convocation: 'Convocations', certificat_realisation: 'Certificats de réalisation' };
  var METHODS = { smartphone: 'sur téléphone', tablette: 'sur tablette', visio: 'en classe virtuelle', manuel: 'saisie par le formateur' };
  var PAY_LABELS = { 'Mobile money': 'paiement mobile', 'Carte bancaire en ligne': 'carte bancaire', 'Prélèvement SEPA': 'prélèvement', Virement: 'virement' };
  var NEEDS = [['supports', 'Supports adaptés (grands caractères, lecteur d’écran)'], ['temps', 'Temps majoré aux évaluations'], ['locaux', 'Accès aux locaux pour une personne à mobilité réduite'], ['audio', 'Sous-titrage ou interprète en langue des signes'], ['pauses', 'Pauses aménagées']];
  var REQ_STAGES = { nouveau: ['Reçue', 'info'], qualifie: ['En cours d’étude', 'accent'], proposition: ['Proposition envoyée', 'warn'], negociation: ['En cours de finalisation', 'warn'] };

  /* ---------- Petits utilitaires d'affichage ---------- */
  function ty(s) { return String(s == null ? '' : s).replace(/'/g, '’'); } // apostrophe typographique
  function lc(s) { s = ty(s); return /^[A-ZÀ-Ý]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1); } // minuscule initiale, sauf sigle (« CV à jour »)
  function cap(s) { s = String(s); return s.charAt(0).toUpperCase() + s.slice(1); }
  function hm(t) { var p = String(t).split(':'); return +p[0] + ' h' + (p[1] && p[1] !== '00' ? ' ' + p[1] : ''); }
  function span(x) { return hm(x.start) + ' – ' + hm(x.end); }
  function rel(iso) { return ty(F.rel(iso)); }
  function conv(n, from, to) { return from === to ? n : to === 'EUR' ? n / TR.XOF_PER_EUR : n * TR.XOF_PER_EUR; }
  function km(n, cur) { return cur === 'XOF' ? { value: F.kmoney(n, cur).replace(/\s*F\sCFA$/, ''), unit: 'F CFA' } : { value: F.kmoney(n, cur) }; }
  function place(x, s) {
    var r = TR.get('rooms', x.roomId), site = TR.get('sites', s.siteId);
    if (!r) return '—';
    if (r.virtual) return r.name;
    if (r.external) return 'Lieu extérieur, précisé sur la convocation';
    return r.name + ' · ' + site.label;
  }
  function lbl(t) { return h`<span class="po-lbl">${t}</span>`; } // libellé de colonne repris dans la cellule quand le tableau passe en fiches (téléphone)
  function duration(s, p) { return s.daysTotal === p.durationDays ? p.durationDays + ' jours, ' + F.hours(p.durationHours) : F.plural(s.daysTotal, 'journée') + ' de formation'; } // la session fait foi pour l'apprenant
  function stLabel(e) { return e.status === 'admis' && !e.companyId ? 'Admis, contrat à signer' : R.label('enrol', e.status); } // un particulier signe un contrat, pas une convention
  function funders(e) { return e.funding.map(function (f) { return ty(f.label); }).join(' et '); }
  var ICO = { home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10', briefcase: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18', team: 'M3 20c0-3 2.5-5 6-5s6 2 6 5M9 11a4 4 0 100-8 4 4 0 000 8zM16 4a4 4 0 010 7M17.5 15c2.2.5 3.5 2.3 3.5 5' };
  function ico(n) { return ICO[n] ? TR.raw('<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ICO[n] + '"/></svg>') : ui.icon(n); }

  /* =====================================================================================
     Sélecteurs propres aux portails (exposés sous TR.sel.portails) : chaque table n'est parcourue qu'une fois.
     ===================================================================================== */
  var P = {};

  /* Assiduité de plusieurs inscriptions en une passe — mêmes définitions que S.hours (heures) et S.attendanceStats (présence). */
  P.attendance = function (enrolments) {
    var T = D.today(), out = {}, sessions = {}, planned = {}, hours = {};
    enrolments.forEach(function (e) { out[e.id] = { done: 0, planned: 0, rate: null, present: 0, retard: 0, excuse: 0, absent: 0, total: 0, presence: null }; sessions[e.sessionId] = 1; });
    TR.all('seances').forEach(function (x) { if (!sessions[x.sessionId] || x.date > T) return; hours[x.id] = x.hours; planned[x.sessionId] = (planned[x.sessionId] || 0) + x.hours; });
    TR.all('attendance').forEach(function (a) {
      var o = out[a.enrolmentId];
      if (!o) return;
      o[a.status]++; o.total++;
      if ((a.status === 'present' || a.status === 'retard') && hours[a.seanceId]) o.done += hours[a.seanceId];
    });
    enrolments.forEach(function (e) { var o = out[e.id]; o.planned = planned[e.sessionId] || 0; o.rate = o.planned ? o.done / o.planned : null; o.presence = o.total ? (o.present + o.retard) / o.total : null; });
    return out;
  };

  /* Tout ce que voit un apprenant : inscriptions, séances, émargements, documents, questionnaires, factures, liste « à faire ». */
  P.learner = function (personId, enrolId) {
    var person = TR.get('people', personId), T = D.today(), fd = S.focusDay();
    var enrols = TR.where('enrolments', function (e) { return e.personId === personId; }).sort(function (a, b) {
      return (RANK[a.status] - RANK[b.status]) || (TR.get('sessions', a.sessionId).start < TR.get('sessions', b.sessionId).start ? 1 : -1);
    });
    var c = { person: person, enrols: enrols, e: null, todo: [] };
    if (!person || !enrols.length) return c;
    var e = (c.e = enrols.filter(function (x) { return x.id === enrolId; })[0] || enrols[0]);
    var s = (c.s = TR.get('sessions', e.sessionId)), mine = {}, sess = {}, answered = {};
    c.p = TR.get('programmes', e.programmeId);
    c.site = TR.get('sites', s.siteId);
    enrols.forEach(function (x) { mine[x.id] = x; if (x.status === 'en_formation' || x.status === 'termine') sess[x.sessionId] = x; });
    c.seances = S.seancesOf(s.id);
    c.att = {};
    TR.all('attendance').forEach(function (a) { if (a.enrolmentId === e.id) c.att[a.seanceId] = a; });
    c.docs = TR.where('documents', function (d) { return !!mine[d.enrolmentId]; });
    c.certs = TR.where('certificates', function (x) { return !!mine[x.enrolmentId]; });
    c.invoices = TR.where('invoices', function (i) { return i.payerType === 'personnel' && i.status !== 'annulee' && i.lines.some(function (l) { return !!mine[l.enrolmentId]; }); });
    TR.all('evalResponses').forEach(function (r) { if (mine[r.enrolmentId]) answered[r.formId] = r; });
    c.forms = TR.where('evalForms', function (f) { return !!sess[f.sessionId]; }).map(function (f) {
      return { form: f, enrol: sess[f.sessionId], response: answered[f.id] || null, open: f.status === 'envoye' && !answered[f.id] };
    });
    // Émargement : séances du jour (ou de la prochaine journée de formation) dont la feuille n'est pas clôturée.
    var roster = e.status === 'en_formation' || e.status === 'inscrit';
    c.today = c.seances.filter(function (x) { return (x.date === fd || x.date === T) && !x.closed; });
    c.signable = roster ? c.today.filter(function (x) { return !c.att[x.id]; })[0] || null : null;
    c.signed = c.today.filter(function (x) { return c.att[x.id] && c.att[x.id].signedAt; });
    var next = c.seances.filter(function (x) { return x.date >= T; });
    c.nextDay = next.length ? next.filter(function (x) { return x.date === next[0].date; }) : [];
    // À faire : uniquement ce qui dépend de l'apprenant.
    var todo = c.todo;
    c.docs.forEach(function (d) {
      if (d.status === 'a_signer' && !d.companyId) todo.push({ kind: 'doc', rank: 1, tone: 'warn', icon: 'sign', title: 'Signer votre ' + lc(R.docTypes[d.type]), sub: S.name('programmes', mine[d.enrolmentId].programmeId) + ' · reçu le ' + F.date(d.sentAt || d.createdAt), label: 'Signer', action: 'doc.sign', data: { id: d.id } });
    });
    enrols.forEach(function (x) {
      if (!LIVE[x.status]) return;
      R.dossier(x, TR.get('programmes', x.programmeId)).missing.forEach(function (pc) {
        if (pc.who !== 'Apprenant') return;
        todo.push({ kind: 'piece', rank: 2, tone: 'warn', icon: pc.id === 'reglement' ? 'documents' : pc.id === 'positionnement' ? 'edit' : 'upload', title: pc.id === 'reglement' ? 'Accepter le règlement intérieur' : pc.id === 'positionnement' ? 'Passer le test de positionnement' : 'Fournir : ' + lc(pc.label), sub: 'Pièce de votre dossier d’inscription', label: pc.id === 'reglement' ? 'Lire' : pc.id === 'positionnement' ? 'Commencer' : 'Déposer', action: 'po.piece', data: { id: x.id, piece: pc.id } });
      });
    });
    c.forms.forEach(function (x) {
      if (x.open) todo.push({ kind: 'eval', rank: 3, tone: 'accent', icon: 'star', title: 'Répondre au questionnaire « ' + x.form.title + ' »', sub: S.name('programmes', x.enrol.programmeId) + ' · avant le ' + F.date(x.form.dueAt), label: 'Répondre', action: 'po.eval.open', data: { id: x.form.id } });
    });
    c.invoices.forEach(function (i) {
      if ((i.status !== 'emise' && i.status !== 'partielle') || S.due(i) <= 0.005) return;
      var late = S.invoiceState(i) === 'en_retard';
      todo.push({ kind: 'invoice', rank: late ? 0 : 4, tone: late ? 'bad' : 'info', icon: 'wallet', title: 'Régler la facture ' + i.id, sub: F.money(S.due(i), i.currency, { cents: true }) + (late ? ' · échue depuis le ' : ' · à régler avant le ') + F.date(i.dueDate), label: 'Régler', action: 'po.pay', data: { id: i.id } });
    });
    c.todo = TR.sortBy(todo, function (t) { return t.rank; });
    return c;
  };

  /* Situation de chaque inscription vue de l'apprenant (sert à composer la liste « Voir le portail de… »). */
  function learnerFeatures() {
    var T = D.today(), fd = S.focusDay(), open = {}, nOpen = {}, got = {}, sign = {}, due = {}, formsOpen = {}, answered = {}, cert = {}, out = {};
    TR.all('seances').forEach(function (x) { if ((x.date === fd || x.date === T) && !x.closed) { open[x.id] = 1; nOpen[x.sessionId] = (nOpen[x.sessionId] || 0) + 1; } });
    TR.all('attendance').forEach(function (a) { if (open[a.seanceId]) got[a.enrolmentId] = (got[a.enrolmentId] || 0) + 1; });
    TR.all('documents').forEach(function (d) { if (d.status === 'a_signer' && !d.companyId) sign[d.enrolmentId] = 1; });
    TR.all('invoices').forEach(function (i) { if (i.payerType === 'personnel' && (i.status === 'emise' || i.status === 'partielle') && S.due(i) > 0.005) due[i.lines[0].enrolmentId] = { cur: i.currency, late: S.invoiceState(i) === 'en_retard' }; });
    TR.all('evalForms').forEach(function (f) { if (f.status === 'envoye') (formsOpen[f.sessionId] = formsOpen[f.sessionId] || []).push(f.id); });
    TR.all('evalResponses').forEach(function (r) { answered[r.formId + '|' + r.enrolmentId] = 1; });
    TR.all('certificates').forEach(function (x) { cert[x.enrolmentId] = 1; });
    TR.all('enrolments').forEach(function (e) {
      var s = TR.get('sessions', e.sessionId), live = !!LIVE[e.status] && s.status !== 'terminee' && s.status !== 'annulee';
      out[e.id] = {
        e: e, s: s, live: live,
        signable: (e.status === 'en_formation' || e.status === 'inscrit') && (nOpen[e.sessionId] || 0) > (got[e.id] || 0),
        contrat: live && !!sign[e.id], due: due[e.id] || null,
        evalOpen: (e.status === 'en_formation' || e.status === 'termine') && (formsOpen[e.sessionId] || []).some(function (id) { return !answered[id + '|' + e.id]; }),
        missing: live && R.dossier(e, TR.get('programmes', e.programmeId)).missing.some(function (pc) { return pc.who === 'Apprenant'; }),
        access: live && !!e.accessibility,
        cpf: live && e.funding.length > 1 && e.funding.some(function (f) { return f.type === 'cpf'; }),
        done: e.status === 'termine' && !!cert[e.id] && D.diff(T, s.end) <= 60
      };
    });
    return out;
  }
  function hints(f) {
    var l = [];
    if (f.signable) l.push('séance à émarger');
    if (f.contrat) l.push('contrat à signer');
    if (f.due) l.push(f.due.cur === 'XOF' ? 'facture en francs CFA à régler' : f.due.late ? 'facture échue' : 'facture à régler');
    if (f.evalOpen) l.push('questionnaire à remplir');
    if (f.missing) l.push('pièces à fournir');
    if (f.access) l.push('aménagement enregistré');
    if (f.done) l.push('certificat disponible');
    if (f.cpf && !l.length) l.push('CPF et reste à charge');
    if (f.live && f.s.distance && !l.length) l.push('formation à distance');
    return l.slice(0, 2).join(', ') || stLabel(f.e).toLowerCase();
  }
  /* Une douzaine d'apprenants en cours ou à venir, choisis une fois par jeu de données pour que chaque situation
     ait son exemple (plus un ou deux parcours tout juste terminés, pour montrer certificat et évaluation). */
  var picked = { key: null, ids: [] };
  P.learnerChoices = function () {
    var ft = learnerFeatures(), cur = TR.db.ctx.apprenantId, key = TR.db.meta.seededOn, list = TR.all('enrolments');
    if (picked.key !== key || picked.ids.some(function (id) { return !TR.get('people', id); })) {
      var ids = [], seen = {};
      var take = function (fn, n) {
        for (var i = 0, k = 0; i < list.length && k < (n || 1); i++) {
          var f = ft[list[i].id];
          if (!seen[f.e.personId] && fn(f)) { seen[f.e.personId] = 1; ids.push(f.e.personId); k++; }
        }
      };
      if (TR.get('people', cur)) { seen[cur] = 1; ids.push(cur); }
      take(function (f) { return f.live && f.signable && f.evalOpen; });
      take(function (f) { return f.live && f.signable && f.s.currency === 'XOF'; });
      take(function (f) { return f.contrat; });
      take(function (f) { return f.live && f.due && f.due.cur === 'EUR' && !f.due.late; });
      take(function (f) { return f.live && f.due && f.due.cur === 'EUR' && f.due.late; });
      take(function (f) { return f.live && f.due && f.due.cur === 'XOF'; });
      take(function (f) { return f.missing; });
      take(function (f) { return f.access; });
      take(function (f) { return f.cpf && !f.due; });
      take(function (f) { return f.live && f.s.distance && f.e.status === 'en_formation'; });
      take(function (f) { return f.live && f.e.status === 'inscrit'; });
      take(function (f) { return f.live && f.e.status === 'en_formation'; }, 12 - ids.length);
      take(function (f) { return f.done && f.evalOpen; });
      take(function (f) { return f.done && !f.evalOpen; });
      picked = { key: key, ids: ids };
    }
    var want = {}, best = {};
    picked.ids.concat(picked.ids.indexOf(cur) === -1 ? [cur] : []).forEach(function (id) { want[id] = 1; });
    list.forEach(function (e) { if (want[e.personId] && (!best[e.personId] || RANK[e.status] < RANK[best[e.personId].status])) best[e.personId] = e; });
    return Object.keys(want).map(function (id) {
      var p = TR.get('people', id), e = best[id];
      return p && e ? { id: id, name: p.name, programme: S.name('programmes', e.programmeId), hint: hints(ft[e.id]), done: !ft[e.id].live } : null;
    }).filter(Boolean);
  };

  /* Tout ce que voit le responsable formation d'une entreprise : inscriptions, assiduité, documents, factures, alertes. */
  P.company = function (companyId) {
    var comp = TR.get('companies', companyId), T = D.today(), c = { company: comp };
    if (!comp) return c;
    var cur = (c.cur = comp.siteId === 'ABJ' ? 'XOF' : 'EUR'), byId = {}, sessIds = {}, trained = {}, satSum = 0;
    c.enrols = TR.where('enrolments', function (e) { return e.companyId === companyId; }).sort(function (a, b) {
      return (RANK[a.status] - RANK[b.status]) || (TR.get('sessions', a.sessionId).start < TR.get('sessions', b.sessionId).start ? 1 : -1);
    });
    c.enrols.forEach(function (e) { byId[e.id] = e; sessIds[e.sessionId] = 1; });
    c.att = P.attendance(c.enrols);
    c.contact = TR.get('people', (comp.contactIds || [])[0]) || null;
    c.owner = TR.get('staff', comp.ownerId) || null;
    c.docs = TR.where('documents', function (d) { return d.companyId === companyId && !!byId[d.enrolmentId] && !!COMPANY_DOCS[d.type]; });
    c.toSign = c.docs.filter(function (d) { return d.status === 'a_signer'; });
    c.certs = {};
    TR.all('certificates').forEach(function (x) { if (byId[x.enrolmentId]) c.certs[x.enrolmentId] = x; });
    var k = (c.kpi = { now: 0, soon: 0, trained: 0, hours: 0, planned: 0, pres: 0, rows: 0, rate: null, sat: null, satN: 0, invoiced: 0, paid: 0, due: 0, overdue: 0, overdueN: 0 });
    // Factures : celles dont l'entreprise est le payeur ; la part des financeurs tiers est suivie par inscription.
    c.invoices = []; c.third = {};
    TR.all('invoices').forEach(function (i) {
      if (i.companyId !== companyId || i.status === 'annulee') return;
      if (i.payerType !== 'entreprise') {
        i.lines.forEach(function (l) { var t = c.third[l.enrolmentId] || (c.third[l.enrolmentId] = { invoiced: 0, planned: 0 }); t[i.status === 'prevue' ? 'planned' : 'invoiced'] += l.amount; });
        return;
      }
      c.invoices.push(i);
      if (i.status === 'prevue') return;
      k.invoiced += conv(i.total, i.currency, cur); k.paid += conv(i.paid || 0, i.currency, cur); k.due += conv(S.due(i), i.currency, cur);
      if (S.invoiceState(i) === 'en_retard') { k.overdue += conv(S.due(i), i.currency, cur); k.overdueN++; }
    });
    c.enrols.forEach(function (e) {
      var s = TR.get('sessions', e.sessionId), a = c.att[e.id];
      if (e.status === 'en_formation') k.now++;
      if (e.status === 'inscrit' || e.status === 'admis') k.soon++;
      if ((e.status === 'en_formation' || e.status === 'termine') && s.start <= T && s.end >= D.add(T, -365)) trained[e.personId] = 1;
      k.hours += a.done; k.planned += a.planned; k.pres += a.present + a.retard; k.rows += a.total;
    });
    k.trained = Object.keys(trained).length;
    k.rate = k.rows ? k.pres / k.rows : null;
    TR.all('evalResponses').forEach(function (r) { if (byId[r.enrolmentId]) { satSum += r.avg; k.satN++; } });
    k.sat = k.satN ? satSum / k.satN : null;
    // Prochaines séances des sessions concernées, et absences récentes des collaborateurs en formation.
    var nextBy = {}, dateOf = {}, since = D.add(T, -30), abs = {};
    TR.all('seances').forEach(function (x) {
      if (!sessIds[x.sessionId]) return;
      dateOf[x.id] = x.date;
      if (x.date >= T && (!nextBy[x.sessionId] || x.date + x.slot < nextBy[x.sessionId].date + nextBy[x.sessionId].slot)) nextBy[x.sessionId] = x;
    });
    TR.all('attendance').forEach(function (a) {
      var e = byId[a.enrolmentId];
      if (e && a.status === 'absent' && e.status === 'en_formation' && dateOf[a.seanceId] >= since) (abs[e.id] = abs[e.id] || []).push(dateOf[a.seanceId]);
    });
    var groups = {};
    c.enrols.forEach(function (e) {
      var s = TR.get('sessions', e.sessionId);
      if ((e.status !== 'en_formation' && e.status !== 'inscrit' && e.status !== 'admis') || s.end < T || s.status === 'terminee' || s.status === 'annulee') return;
      (groups[s.id] = groups[s.id] || { s: s, p: TR.get('programmes', s.programmeId), list: [], next: nextBy[s.id] || null }).list.push(e);
    });
    c.sessions = TR.sortBy(Object.keys(groups).map(function (id) { return groups[id]; }), function (g) { return g.next ? g.next.date : g.s.start > T ? g.s.start : '9999'; });
    // Points d'attention
    var alerts = (c.alerts = []);
    if (c.toSign.length) alerts.push({ tone: 'warn', icon: 'sign', title: F.plural(c.toSign.length, 'convention à signer', 'conventions à signer'), sub: 'Pour ' + TR.uniq(c.toSign.map(function (d) { return S.name('people', d.personId); })).slice(0, 3).join(', ') + (c.toSign.length > 3 ? '…' : ''), tab: 'documents', k: 'doc', val: 'a_signer' });
    if (k.overdueN) alerts.push({ tone: 'bad', icon: 'wallet', title: F.plural(k.overdueN, 'facture échue', 'factures échues'), sub: F.money(k.overdue, cur) + ' restent à régler', tab: 'factures', k: 'inv', val: 'a_regler' });
    Object.keys(abs).forEach(function (id) {
      var e = byId[id], dates = TR.uniq(abs[id]).sort();
      alerts.push({ tone: 'warn', icon: 'presences', title: S.name('people', e.personId) + ' : ' + F.plural(abs[id].length, 'demi-journée d’absence', 'demi-journées d’absence') + ' non justifiée' + (abs[id].length > 1 ? 's' : ''), sub: S.name('programmes', e.programmeId) + ' · ' + dates.map(function (d) { return F.date(d, 'court'); }).join(', '), emp: e.id });
    });
    c.enrols.forEach(function (e) {
      var s = TR.get('sessions', e.sessionId);
      if (R.pendingStatuses.indexOf(e.status) === -1 || s.end < T) return;
      var miss = R.dossier(e, TR.get('programmes', e.programmeId)).missing.filter(function (pc) { return pc.id !== 'convention'; });
      if (miss.length) alerts.push({ tone: 'info', icon: 'inscriptions', title: 'Dossier à compléter : ' + S.name('people', e.personId), sub: 'Il manque : ' + miss.map(function (pc) { return lc(pc.label); }).join(', '), emp: e.id });
    });
    return c;
  };
  P.companies = function () {
    var has = {};
    TR.all('enrolments').forEach(function (e) { if (e.companyId) has[e.companyId] = 1; });
    return TR.sortBy(TR.where('companies', function (x) { return !!has[x.id]; }), function (x) { return TR.norm(x.name); });
  };
  if (!S.portails) S.portails = P;

  /* =====================================================================================
     Opérations propres aux portails (exposées sous TR.ops.portail)
     ===================================================================================== */
  var OP = {
    /* Coordonnées modifiées par l'apprenant. Renvoie la liste des champs changés, ou null. */
    profile: function (personId, f) {
      var p = TR.get('people', personId), labels = { email: 'e-mail', phone: 'téléphone', city: 'ville', jobTitle: 'fonction' }, patch = {}, changed = [];
      for (var k in labels) if (f[k] != null && String(f[k]).trim() !== (p[k] || '')) { patch[k] = String(f[k]).trim(); changed.push(labels[k]); }
      if (!changed.length) return null;
      TR.update('people', personId, patch);
      O.log('CRM', 'Coordonnées mises à jour depuis le portail apprenant', { personId: personId }, { detail: changed.join(', ') });
      return changed;
    },
    consent: function (personId, value) {
      TR.update('people', personId, { consent: !!value });
      O.log('CRM', value ? 'Consentement aux communications accordé' : 'Consentement aux communications retiré', { personId: personId }, { detail: 'Depuis le portail apprenant' });
    },
    /* Paiement en ligne d'une facture par son destinataire : solde le reste dû et envoie le reçu. */
    pay: function (invoiceId, method) {
      var i = TR.get('invoices', invoiceId), amount = i ? S.due(i) : 0;
      if (amount <= 0) return i;
      O.invoice.pay(invoiceId, amount, method);
      var p = TR.get('people', i.personId);
      if (p) O.mail(p.email, 'Reçu de paiement — facture ' + i.id, 'Bonjour ' + p.firstName + ',\n\nNous avons bien reçu votre règlement de ' + F.money(amount, i.currency, { cents: true }) + ' pour la facture ' + i.id + '. Ce message tient lieu de reçu.\n\nBien cordialement,\nL’équipe ' + TR.db.settings.tenantName, { personId: p.id, invoiceId: i.id });
      return i;
    },
    /* Demande du responsable formation : places sur une session, ou programme sur mesure. Renvoie l'opportunité créée. */
    request: function (companyId, f) {
      var comp = TR.get('companies', companyId), who = TR.get('people', f.contactId) || TR.get('people', (comp.contactIds || [])[0]);
      var intra = f.kind === 'mesure', session = intra ? null : TR.get('sessions', f.sessionId);
      var prog = intra ? TR.find('programmes', function (p) { return p.intra; }) : TR.get('programmes', session.programmeId);
      var opp = O.lead.create({
        firstName: who ? who.firstName : 'Responsable', lastName: who ? who.lastName : 'formation', email: who ? who.email : 'formation@' + TR.norm(comp.name).replace(/[^a-z0-9]+/g, '-') + '.example', phone: who ? who.phone : '', jobTitle: who ? who.jobTitle : 'Responsable formation',
        companyName: comp.name, programmeId: prog.id, sessionId: session ? session.id : null, seats: f.seats, message: f.message, siteId: comp.siteId, source: 'Portail entreprise'
      });
      if (intra) O.opp.update(opp.id, { type: 'Intra', amount: opp.amount / opp.seats }); // un parcours sur mesure se chiffre au forfait, pas à la place
      return opp;
    }
  };
  if (!O.portail) O.portail = OP;

  /* =====================================================================================
     Gabarit commun
     ===================================================================================== */
  function demo(input, options) {
    return h`<label class="po-demo" title="Outil de démonstration : changer de compte"><span>Voir le portail de…</span><select class="select select--sm" data-input="${input}">${options}</select></label>`;
  }
  function shell(o) { // o : { page, kind, label, selector, tabs: [{ id, label, short, icon, count }], tab, body }
    var s = TR.db.settings;
    return h`<div class="po po--${o.kind}" id="po">
      <header class="po-top"><div class="po-brand"><span class="po-brand__mark" aria-hidden="true">${s.tenantShort}</span><div class="po-brand__txt"><strong>${s.tenantName}</strong><span>${o.label} · ${s.productName}</span></div></div>${o.selector}</header>
      <nav class="po-nav" aria-label="${o.label}">${o.tabs.map(function (t) {
        return h`<button type="button" class="${t.id === o.tab ? 'is-active' : ''}" ${t.id === o.tab ? TR.raw('aria-current="page"') : ''} data-action="po.tab" data-page="${o.page}" data-tab="${t.id}">${ico(t.icon)}<span class="po-nav__full">${t.label}</span><span class="po-nav__short">${t.short || t.label}</span>${t.count ? h`<span class="po-nav__count">${t.count}</span>` : ''}</button>`;
      })}</nav>
      <div class="po-body">${o.body}</div></div>`;
  }
  function head(title, sub, actions) { return h`<header class="po-head"><div><h1>${title}</h1>${sub ? h`<p>${sub}</p>` : ''}</div>${actions ? h`<div class="po-head__actions">${actions}</div>` : ''}</header>`; }
  /* Ligne d'une liste : pictogramme, texte, puis état et actions (qui passent dessous sur un téléphone). */
  function item(o) {
    return h`<div class="po-item"><span class="po-item__ico${o.tone ? ' po-item__ico--' + o.tone : ''}">${ico(o.icon || 'documents')}</span><div class="po-item__main"><div class="po-item__title">${o.title}</div>${o.sub ? h`<div class="po-item__sub">${o.sub}</div>` : ''}</div><div class="po-item__side">${o.side || ''}</div></div>`;
  }
  function copyBtn(text, label, done) { return ui.btn(label, 'po.copy', { text: text, done: done }, { sm: true, icon: 'copy' }); }
  TR.on('po.copy', function (d) { ui.copy(d.text, d.done); });
  /* Remonte au début du portail (juste sous la barre du haut) quand on change d'onglet depuis le bas d'une page. */
  function toTop() {
    var el = document.getElementById('po'), bar = document.getElementById('topbar');
    if (!el) return;
    var off = (bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0) + 12, top = el.getBoundingClientRect().top;
    if (top < off) window.scrollTo(0, (window.pageYOffset || 0) + top - off);
  }
  TR.on('po.tab', function (d) {
    var v = TR.vs(d.page);
    v.tab = d.tab;
    if (d.k) v[d.k] = d.val || '';
    if (d.page === PA) v.evalId = null;
    toTop();
  });

  /* =====================================================================================
     Portail apprenant
     ===================================================================================== */
  var L_TABS = [
    { id: 'accueil', label: 'Accueil', icon: 'home' },
    { id: 'parcours', label: 'Mon parcours', short: 'Parcours', icon: 'sessions' },
    { id: 'documents', label: 'Mes documents', short: 'Documents', icon: 'documents' },
    { id: 'evaluations', label: 'Mes évaluations', short: 'Évaluations', icon: 'star' },
    { id: 'financement', label: 'Mon financement', short: 'Financement', icon: 'wallet' },
    { id: 'profil', label: 'Mon profil', short: 'Profil', icon: 'user' }
  ];
  function learnerSelect() {
    var list = P.learnerChoices(), cur = TR.db.ctx.apprenantId;
    function opt(x) { return h`<option value="${x.id}" ${x.id === cur ? TR.raw('selected') : ''}>${x.name} — ${x.programme} · ${x.hint}</option>`; }
    var live = list.filter(function (x) { return !x.done; }), done = list.filter(function (x) { return x.done; });
    return demo('po.learner', h`<optgroup label="Parcours en cours ou à venir">${live.map(opt)}</optgroup>${done.length ? h`<optgroup label="Parcours terminé">${done.map(opt)}</optgroup>` : ''}`);
  }
  TR.onInput('po.learner', function (value) {
    var v = TR.vs(PA);
    v.tab = 'accueil'; v.enrolId = null; v.evalId = null; v.allNext = ''; v.allPast = '';
    O.ctx.set({ apprenantId: value });
  });
  TR.onInput('po.enrol', function (value) { var v = TR.vs(PA); v.enrolId = value; v.evalId = null; });

  /* ---------- Accueil ---------- */
  function leadLine(c) {
    var e = c.e, s = c.s, n = c.todo.length;
    if (e.status === 'en_formation') return n ? 'Votre formation est en cours. ' + (n > 1 ? n + ' actions vous attendent' : 'Une action vous attend') + ' ci-dessous.' : 'Votre formation est en cours et votre dossier est à jour.';
    if (e.status === 'inscrit') return 'Votre inscription est confirmée : la formation commence le ' + F.date(s.start, 'long') + '.';
    if (e.status === 'admis') return c.todo.some(function (t) { return t.kind === 'doc'; }) ? 'Votre place est réservée. Il vous reste à signer votre contrat de formation.' : 'Votre place est réservée. La convention est en cours de signature par votre employeur.';
    if (LIVE[e.status]) return 'Votre dossier d’inscription est en cours de constitution. ' + (n ? (n > 1 ? n + ' actions restent' : 'Une action reste') + ' à faire de votre côté.' : 'Il ne manque plus rien de votre côté.');
    if (e.status === 'termine') return 'Vous avez terminé votre parcours le ' + F.date(s.end, 'long') + (e.result === 'ajourne' ? '.' : '. Félicitations !');
    if (e.status === 'abandon') return 'Votre parcours a été interrompu. Votre gestionnaire de formation reste à votre écoute.';
    return 'Cette inscription a été annulée.';
  }
  function hero(c) {
    var e = c.e, s = c.s, p = c.p, T = D.today(), hrs = S.hours(e), started = s.start <= T && (e.status === 'en_formation' || e.status === 'termine' || e.status === 'abandon');
    return h`<section class="po-hero"><div class="po-hero__date">${cap(F.date(T, 'long'))}</div><h1>Bonjour ${c.person.firstName},</h1><p class="po-hero__lead">${leadLine(c)}</p>
      <div class="po-hero__prog"><div><strong>${p.title}</strong><span>${s.label} · ${s.distance ? 'À distance' : c.site.name} · ${F.range(s.start, s.end)}</span></div>${ui.pill(stLabel(e), R.meta('enrol', e.status).tone)}</div>
      ${started ? h`<div class="po-hero__stats">
        <div class="po-stat"><div class="po-stat__v">${s.daysDone}<small> / ${s.daysTotal}</small></div><div class="po-stat__l">journées de formation réalisées</div></div>
        <div class="po-stat"><div class="po-stat__v">${F.hours(hrs.done)}<small> / ${F.hours(hrs.planned)}</small></div><div class="po-stat__l">réalisées sur les heures prévues à ce jour</div></div>
        <div class="po-stat"><div class="po-stat__v">${F.pct(hrs.rate)}</div><div class="po-stat__l">d’assiduité, d’après vos émargements</div></div></div>
        ${ui.progress(s.daysDone, s.daysTotal, 'thread')}` : h`<div class="po-hero__stats"><div class="po-stat"><div class="po-stat__v">${s.daysTotal}<small> jours</small></div><div class="po-stat__l">${s.daysTotal === p.durationDays ? 'soit ' + F.hours(p.durationHours) + ' de formation' : 'de formation au total'}</div></div><div class="po-stat"><div class="po-stat__v">${s.start > T ? D.diff(s.start, T) : 0}<small> j</small></div><div class="po-stat__l">avant la première journée</div></div><div class="po-stat"><div class="po-stat__v">${s.modality}</div><div class="po-stat__l">${s.distance ? 'en classe virtuelle' : 'campus de ' + c.site.name}</div></div></div>`}
    </section>`;
  }
  function nextCard(c) {
    var e = c.e, s = c.s, T = D.today(), day = c.nextDay, sc = c.signable, roster = e.status === 'en_formation' || e.status === 'inscrit', body, hint;
    if (sc) hint = h`Feuille d’émargement ouverte pour la séance du <strong>${F.date(sc.date, 'long')}, ${span(sc)}</strong>.`;
    else if (c.signed.length) hint = 'Présence signée : ' + c.signed.map(function (x) { return 'séance de ' + hm(x.start) + ' à ' + F.time(c.att[x.id].signedAt); }).join(', ') + '.';
    else if (!roster) hint = 'La signature de présence est ouverte aux apprenants inscrits, le jour de la séance.';
    else if (c.today.length) hint = 'Votre émargement pour cette séance a déjà été enregistré par votre formateur.';
    else hint = 'Le bouton s’active le jour de la séance, dès l’ouverture de la feuille d’émargement.';
    if (!day.length) {
      body = h`<div class="po-ok po-ok--neutral">${ico('calendar')}<div><strong>${s.end < T ? 'Aucune séance à venir' : 'Calendrier en cours de publication'}</strong><span>${s.end < T ? 'Votre formation s’est achevée le ' + F.date(s.end, 'long') + '.' : s.start > T ? 'La première journée est fixée au ' + F.date(s.start, 'long') + ' ; le détail des séances vous sera communiqué avec la convocation.' : 'Les prochaines dates apparaîtront ici dès leur planification.'}</span></div></div>`;
    } else {
      var d0 = day[0].date, dt = D.toDate(d0), groups = [];
      day.forEach(function (x) { // une seule ligne quand matin et après-midi partagent salle, formateur et module
        var g = groups.filter(function (y) { return y.x.title === x.title && y.x.roomId === x.roomId && y.x.trainerId === x.trainerId; })[0];
        if (g) g.times.push(span(x)); else groups.push({ x: x, times: [span(x)] });
      });
      body = h`<div class="po-next"><div class="po-date${d0 === T ? ' is-today' : ''}"><span>${TR.cal.JOURS[D.dow(d0) - 1]}</span><b>${dt.getDate()}</b><span>${TR.cal.MOIS[dt.getMonth()]}</span></div><div class="po-next__main"><div class="po-next__when">${cap(F.date(d0, 'long'))}</div><div class="small muted">${cap(rel(d0))} · ${day.length > 1 ? 'journée entière' : span(day[0])}</div></div></div>
        <ul class="po-slots">${groups.map(function (g) {
          var r = TR.get('rooms', g.x.roomId);
          return h`<li><span class="po-slots__time num">${g.times.join(' et ')}</span><strong>${g.x.title}</strong><span>${ico(r && r.virtual ? 'video' : 'pin')}${place(g.x, s)}</span><span>${ico('user')}${S.name('trainers', g.x.trainerId)}</span></li>`;
        })}</ul>`;
    }
    return ui.card({ title: day.length && day[0].date === T ? 'Séance du jour' : 'Prochaine séance', cls: 'po-nextcard', body: h`${body}<div class="po-sign">${ui.btn('Signer ma présence', sc ? 'po.sign' : null, sc ? { id: sc.id, enrol: e.id } : null, { tone: 'primary', icon: 'sign', block: true, disabled: !sc })}<p class="small muted">${hint}</p></div>` });
  }
  function todoCard(c) {
    return ui.card({
      title: 'À faire', sub: c.todo.length ? F.plural(c.todo.length, 'action') : null, flush: true,
      body: c.todo.length ? h`<div class="po-list">${c.todo.map(function (t) { return item({ icon: t.icon, tone: t.tone, title: t.title, sub: t.sub, side: ui.btn(t.label, t.action, t.data, { sm: true, tone: t.rank <= 1 ? 'primary' : null }) }); })}</div>`
        : h`<div class="po-ok">${ico('check')}<div><strong>Vous êtes à jour</strong><span>Aucun document à signer, aucune pièce à fournir, aucun questionnaire ni facture en attente.</span></div></div>`
    });
  }
  function contactCard(c) {
    var m = TR.get('staff', c.s.managerId);
    if (!m) return '';
    return ui.card({ title: 'Votre contact', body: h`<div class="po-contact">${ui.who(m.name, m.title + ' · campus de ' + S.name('sites', m.siteId))}<div class="mono po-contact__mail">${m.email}</div><div>${copyBtn(m.email, 'Copier l’adresse', 'Adresse copiée')}</div></div>` });
  }
  function lHome(c) {
    var e = c.e, s = c.s, p = c.p;
    return h`<div class="stack">${hero(c)}<div class="grid grid--main"><div class="stack">${(!c.nextDay.length && s.end < D.today() && resultCard(c)) || nextCard(c)}${todoCard(c)}</div><div class="stack">
      ${ui.card({ title: 'Ma formation', body: ui.dl([['Programme', p.title], ['Session', s.label + ' (' + s.id + ')'], ['Dates', F.range(s.start, s.end)], ['Durée', duration(s, p)], ['Modalité', s.modality], ['Lieu', s.distance ? 'Classe virtuelle' : c.site.label + ', ' + c.site.city], ['Financement', funders(e)]]), foot: h`${ui.btn('Voir mon parcours', 'po.tab', { page: PA, tab: 'parcours' }, { sm: true, tone: 'ghost', icon: 'arrow' })}` })}
      ${contactCard(c)}</div></div></div>`;
  }

  /* Signature de présence : bloc de signature dans une fenêtre, puis émargement horodaté. */
  var pad = null;
  TR.on('po.sign', function (d) {
    var sc = TR.get('seances', d.id), e = TR.get('enrolments', d.enrol);
    if (!sc || !e || sc.closed) return ui.toast('La feuille d’émargement de cette séance est clôturée', { tone: 'bad' });
    var s = TR.get('sessions', sc.sessionId);
    ui.modal({
      title: 'Signer ma présence',
      body: h`<form data-submit="po.sign.confirm" data-id="${sc.id}" data-enrol="${e.id}" class="stack">
        <div class="po-recap"><strong>${sc.title}</strong><span>${cap(F.date(sc.date, 'long'))} · ${span(sc)}</span><span>${place(sc, s)} · ${S.name('trainers', sc.trainerId)}</span></div>
        <div class="field"><span class="field__label">Votre signature — tracez-la au doigt ou à la souris</span><canvas class="sigpad" id="po-sigpad"></canvas></div>
        <p class="small muted">En signant, vous attestez votre présence à cette séance. La signature est horodatée et jointe à la feuille d’émargement.</p>
        <div class="row po-actions">${ui.btn('Effacer', 'po.sign.clear')}${ui.btn('Valider ma signature', null, null, { tone: 'primary', icon: 'check', submit: true })}</div></form>`,
      onMount: function (el) { pad = ui.sigpad(el.querySelector('#po-sigpad')); }
    });
  });
  TR.on('po.sign.clear', function () { if (pad) pad.clear(); });
  TR.onSubmit('po.sign.confirm', function (v, d) {
    if (!pad || pad.isEmpty()) return ui.toast('Tracez votre signature dans le cadre avant de valider', { tone: 'bad' });
    var sig = pad.data();
    pad = null;
    ui.closeModal();
    var a = O.attendance.sign(d.id, d.enrol, 'smartphone', sig);
    ui.toast(a.status === 'retard' ? 'Présence enregistrée, avec retard' : 'Présence enregistrée', { tone: 'good', text: 'Signée à ' + F.time(a.signedAt) + ' : votre formateur la voit sur la feuille d’émargement.' });
  });

  /* ---------- Mon parcours ---------- */
  function slotState(x, c) {
    var a = c.att[x.id], T = D.today();
    if (a) return ui.status('attendance', a.status);
    if (c.today.indexOf(x) !== -1) return ui.pill('Émargement ouvert', 'accent');
    if (x.date >= T) return ui.pill('À venir', 'neutral', true);
    return ui.pill('Non émargé', 'neutral', true);
  }
  function dayRow(list, c) {
    var T = D.today(), d0 = list[0].date, dt = D.toDate(d0);
    return h`<li class="po-tl__day${d0 === T ? ' is-today' : d0 < T ? ' is-past' : ''}"><div class="po-tl__date"><b>${dt.getDate()}</b><span>${TR.cal.MOIS[dt.getMonth()]}</span></div>
      <div class="po-tl__main"><div class="po-tl__title">${TR.uniq(list.map(function (x) { return x.title; })).join(' · ')}</div><div class="po-tl__sub">${cap(F.date(d0, 'long'))} · ${place(list[0], c.s)} · ${S.name('trainers', list[0].trainerId)}</div>
      <div class="po-tl__slots">${list.map(function (x) { return h`<span><span class="num">${span(x)}</span>${slotState(x, c)}</span>`; })}</div></div></li>`;
  }
  function timeline(c, v) {
    var T = D.today(), s = c.s, by = TR.groupBy(c.seances, function (x) { return x.date; }), days = Object.keys(by).sort();
    var next = days.filter(function (d) { return d >= T; }), past = days.filter(function (d) { return d < T; }).reverse();
    var moreNext = Math.max(0, s.daysTotal - s.daysDone - next.length), morePast = Math.max(0, s.daysDone - past.length);
    function block(title, list, key, empty, more) {
      var all = !!v[key], shown = all ? list : list.slice(0, 4);
      return ui.card({
        title: title, sub: list.length ? F.plural(list.length, 'journée') : null, flush: true,
        body: h`${list.length ? h`<ol class="po-tl">${shown.map(function (d) { return dayRow(by[d], c); })}</ol>` : h`<div class="empty">${empty}</div>`}${more ? h`<p class="po-tl__more">${more}</p>` : ''}`,
        foot: list.length > 4 ? ui.btn(all ? 'Réduire la liste' : 'Afficher les ' + list.length + ' journées', 'vs', { page: PA, key: key, value: all ? '' : '1' }, { sm: true, tone: 'ghost' }) : null
      });
    }
    return h`${!next.length && s.end < T ? '' : block('Prochaines séances', next, 'allNext', 'Les prochaines dates apparaîtront ici dès leur planification.', moreNext ? F.plural(moreNext, 'autre journée sera planifiée', 'autres journées seront planifiées') + ' d’ici la fin du parcours, le ' + F.date(s.end, 'long') + '.' : '')}
      ${block('Séances passées', past, 'allPast', 'Aucune séance passée pour l’instant.', morePast ? F.plural(morePast, 'journée plus ancienne a également été réalisée', 'journées plus anciennes ont également été réalisées') + ' depuis le ' + F.date(s.start) + '.' : '')}`;
  }
  function modulesCard(c) {
    var p = c.p, s = c.s, per = Math.max(1, s.daysTotal / p.modules.length), cur = Math.min(p.modules.length - 1, Math.floor(s.daysDone / per));
    var over = s.status === 'terminee' || s.daysDone >= s.daysTotal, started = s.status === 'en_cours' || s.daysDone > 0;
    return ui.card({ title: 'Modules du programme', sub: F.plural(p.modules.length, 'module'), body: h`<ol class="po-mods">${p.modules.map(function (m, i) {
      var st = over || i < cur ? 'done' : i === cur && started ? 'current' : '';
      return h`<li class="${st ? 'is-' + st : ''}"><span class="po-mods__n">${st === 'done' ? ico('check') : i + 1}</span><span class="po-mods__t">${m}</span>${st === 'current' ? ui.pill('En cours', 'info') : st === 'done' ? h`<span class="small muted">Terminé</span>` : ''}</li>`;
    })}</ol>` });
  }
  function lmsCard(c) {
    var p = c.p, person = c.person;
    return ui.card({ title: 'Plateforme pédagogique', body: h`<div class="po-lms"><div class="po-lms__ref"><span class="small muted">Votre cours</span><span class="mono">${p.lmsCourse}</span><span class="small muted">groupe ${c.s.id}</span></div>
      <p class="small muted">${person.moodle ? 'Connexion unique avec votre compte de l’école : un seul mot de passe pour le portail, les supports et la classe virtuelle.' : 'Votre accès sera ouvert automatiquement dès la validation de votre inscription.'}</p>
      <div>${ui.btn('Ouvrir mon cours', 'po.lms', { id: c.e.id }, { icon: 'arrow', tone: person.moodle ? 'primary' : null })}</div></div>` });
  }
  TR.on('po.lms', function (d) {
    var e = TR.get('enrolments', d.id), p = TR.get('programmes', e.programmeId), person = TR.get('people', e.personId);
    var login = TR.norm(person.firstName).replace(/[^a-z]/g, '') + '.' + TR.norm(person.lastName).replace(/[^a-z]/g, '') + '@apprenants.institut-demo.example';
    var ref = 'Cours ' + p.lmsCourse + ' · groupe ' + e.sessionId + ' · ' + login;
    ui.modal({
      title: 'Connexion unique à la plateforme pédagogique',
      body: h`<div class="stack">${ui.steps([{ label: 'Portail apprenant', sub: 'Vous êtes identifié', state: 'done' }, { label: 'Compte de l’école', sub: person.m365 ? 'Compte actif' : 'En attente d’activation', state: person.m365 ? 'done' : 'current' }, { label: 'Cours ' + p.lmsCourse, sub: person.moodle ? 'Inscrit au groupe ' + e.sessionId : 'Inscription à venir', state: person.moodle && person.m365 ? 'current' : '' }])}
        ${ui.callout(h`<strong>Lien simulé.</strong> En conditions réelles, ce bouton ouvre directement votre cours, sans nouvelle saisie de mot de passe. La démonstration ne sort pas du navigateur : voici ce que le portail transmet à la plateforme pédagogique.`, 'thread', 'link')}
        ${ui.dl([['Cours', h`<span class="mono">${p.lmsCourse}</span>`], ['Groupe', h`<span class="mono">${e.sessionId}</span>`], ['Identifiant', h`<span class="mono">${login}</span>`], ['Rôle', 'Apprenant'], ['Sections du cours', p.modules.length + ' modules, de « ' + p.modules[0] + ' » à « ' + p.modules[p.modules.length - 1] + ' »']])}</div>`,
      foot: h`${copyBtn(ref, 'Copier la référence du cours', 'Référence copiée')}${ui.btn('Fermer', 'modal.close')}`
    });
  });
  function resultCard(c) {
    var e = c.e, cert = c.certs.filter(function (x) { return x.enrolmentId === e.id; })[0], real = c.docs.filter(function (d) { return d.enrolmentId === e.id && d.type === 'certificat_realisation'; })[0];
    if (e.status !== 'termine' && !e.result && !cert) return '';
    var certifying = c.p.family === 'Diplômant' || c.p.family === 'Certifiant';
    var text = e.result === 'valide' ? 'Certification validée par le jury' + (e.mention && e.mention !== 'Sans mention' ? ', mention ' + e.mention : '') + '.' : e.result === 'ajourne' ? 'Le jury a prononcé un ajournement. Votre gestionnaire de formation vous précise les modalités de rattrapage.' : certifying ? 'Parcours terminé. Les résultats seront publiés ici après la délibération du jury.' : 'Formation suivie jusqu’à son terme : objectifs atteints.';
    return ui.card({ title: 'Résultat et certificat', cls: e.result === 'ajourne' ? '' : 'card--thread', body: h`<div class="stack stack--sm"><div class="row row--wrap">${e.result ? ui.pill(e.result === 'valide' ? 'Validé' : 'Ajourné', e.result === 'valide' ? 'good' : 'warn') : ui.pill('Terminé', 'neutral')}<span>${text}</span></div>
      ${cert ? h`<div class="po-cert">${ico('certifications')}<div class="grow"><strong>${cert.title}</strong><span class="small muted">Délivré le ${F.date(cert.issuedAt)} · code de vérification <span class="mono">${cert.code}</span></span></div></div>` : ''}
      <div class="row row--wrap">${cert ? ui.btn(cert.type === 'diplome' ? 'Voir mon diplôme' : cert.type === 'certificat' ? 'Voir mon certificat' : 'Voir mon attestation', 'cert.open', { id: cert.id }, { tone: 'primary', icon: 'eye' }) : ''}${real ? ui.btn('Certificat de réalisation', 'doc.open', { id: real.id }, { icon: 'documents' }) : ''}</div></div>` });
  }
  function lPath(c, v) {
    return h`<div class="stack">${head('Mon parcours', c.p.title + ' — ' + c.s.label + ', ' + F.range(c.s.start, c.s.end))}
      <div class="grid grid--main"><div class="stack">${resultCard(c)}${timeline(c, v)}</div><div class="stack">${lmsCard(c)}${modulesCard(c)}</div></div></div>`;
  }

  /* ---------- Mes documents ---------- */
  var DOC_FEM = { convention: 1, convocation: 1, attestation_fin: 1, feuille_emargement: 1, facture: 1 };
  var DOC_ICONS = { convention: 'sign', contrat: 'sign', convocation: 'mail', certificat_realisation: 'check', attestation_fin: 'certifications' };
  function lDocs(c) {
    var e = c.e, multi = c.enrols.length > 1, dz = R.dossier(e, c.p);
    var docs = c.docs.slice().sort(function (a, b) { return ((a.status === 'a_signer' ? 0 : 1) - (b.status === 'a_signer' ? 0 : 1)) || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0); });
    var toSign = c.docs.filter(function (d) { return d.enrolmentId === e.id && d.status === 'a_signer' && !d.companyId; })[0];
    return h`<div class="stack">${head('Mes documents', 'Tous les documents de votre dossier, classés automatiquement. Les originaux signés sont conservés par l’école.')}
      ${ui.card({ title: 'Documents de formation', sub: F.plural(docs.length, 'document'), flush: true, body: docs.length ? h`<div class="po-list">${docs.map(function (d) {
        var mine = !d.companyId, wait = d.status === 'a_signer' && !mine, fe = DOC_FEM[d.type] ? 'e' : ''; // accord : une convention signée, un contrat signé
        return item({
          icon: DOC_ICONS[d.type], tone: d.status === 'a_signer' ? 'warn' : d.status === 'signe' ? 'good' : null, title: ty(R.docTypes[d.type] || d.type),
          sub: (multi ? TR.get('programmes', TR.get('enrolments', d.enrolmentId).programmeId).title + ' · ' : '') + (d.status === 'signe' ? 'signé' + fe + ' le ' + F.date(d.signedAt) + (mine ? '' : ' par votre employeur') : wait ? 'en attente de la signature de votre employeur' : d.status === 'a_signer' ? 'reçu' + fe + ' le ' + F.date(d.sentAt || d.createdAt) + ', à signer en ligne' : 'reçu' + fe + ' le ' + F.date(d.sentAt || d.createdAt)),
          side: h`${ui.status('doc', d.status)}${d.status === 'a_signer' && mine ? ui.btn('Signer', 'doc.sign', { id: d.id }, { sm: true, tone: 'primary', icon: 'sign' }) : ''}${ui.btn('Ouvrir', 'doc.open', { id: d.id }, { sm: true })}`
        });
      })}</div>` : ui.empty('Aucun document pour l’instant', 'Votre contrat ou votre convention, puis votre convocation, apparaîtront ici.') })}
      ${c.certs.length ? ui.card({ title: 'Diplômes et attestations', flush: true, body: h`<div class="po-list">${c.certs.map(function (x) { return item({ icon: 'certifications', tone: 'thread', title: x.title, sub: h`délivré le ${F.date(x.issuedAt)} · code <span class="mono">${x.code}</span>`, side: ui.btn('Ouvrir', 'cert.open', { id: x.id }, { sm: true }) }); })}</div>` }) : ''}
      ${ui.card({ title: 'Pièces de mon dossier', sub: dz.done + ' sur ' + dz.total + ' reçues', flush: true, body: h`<div class="po-list">${dz.required.map(function (pc) {
        var ok = !!e.pieces[pc.id], mine = pc.who === 'Apprenant', can = !ok && LIVE[e.status];
        return item({
          icon: ok ? 'check' : 'upload', tone: ok ? 'good' : mine ? 'warn' : null, title: ty(pc.label), sub: pc.who === 'Apprenant' ? 'À fournir par vos soins' : pc.who === 'Financeur' ? 'Transmis par votre financeur' : 'Signature du contrat ou de la convention',
          side: h`${ok ? ui.pill('Reçue', 'good') : mine ? ui.pill('À fournir', 'warn') : ui.pill('En attente', 'neutral')}${can && mine ? ui.btn(pc.id === 'reglement' ? 'Lire' : pc.id === 'positionnement' ? 'Commencer' : 'Déposer', 'po.piece', { id: e.id, piece: pc.id }, { sm: true }) : ''}${can && pc.id === 'convention' && toSign ? ui.btn('Signer', 'doc.sign', { id: toSign.id }, { sm: true, tone: 'primary' }) : ''}`
        });
      })}</div>` })}</div>`;
  }
  /* Pièces du dossier : dépôt d'un fichier, acceptation du règlement intérieur ou test de positionnement. */
  TR.on('po.piece', function (d) {
    var e = TR.get('enrolments', d.id), pc = R.pieces.filter(function (x) { return x.id === d.piece; })[0], p = TR.get('programmes', e.programmeId), person = TR.get('people', e.personId), body;
    if (pc.id === 'reglement') {
      body = h`<div class="po-rules"><p><strong>Assiduité.</strong> La présence à chaque séance est obligatoire et attestée par émargement ; toute absence est signalée au financeur.</p><p><strong>Horaires.</strong> Les séances commencent à l’heure indiquée sur la convocation ; un retard de plus de quinze minutes est mentionné sur la feuille d’émargement.</p><p><strong>Supports.</strong> Les supports remis sont réservés à votre usage personnel et ne peuvent être diffusés.</p><p><strong>Vie collective.</strong> Chacun veille au respect des personnes, des locaux et du matériel, sur site comme en classe virtuelle.</p><p><strong>Santé et sécurité.</strong> Les consignes affichées sur chaque campus s’appliquent à tous les participants.</p></div>
        ${ui.check('agree', 'J’ai lu le règlement intérieur et je l’accepte.', false)}`;
    } else if (pc.id === 'positionnement') {
      body = h`<p class="muted">Trois questions pour permettre à vos formateurs d’adapter le contenu de « ${p.title} » à votre situation.</p>
        ${ui.field('Votre niveau actuel sur les thèmes du programme', ui.select('level', ['Je découvre le sujet', 'J’ai des bases à consolider', 'Je pratique régulièrement', 'Je maîtrise et souhaite me perfectionner'], 'J’ai des bases à consolider'))}
        ${ui.field('Votre expérience dans la fonction', ui.select('years', ['Moins de 2 ans', 'De 2 à 5 ans', 'De 5 à 10 ans', 'Plus de 10 ans'], 'De 2 à 5 ans'))}
        ${ui.field('Ce que vous attendez en priorité de la formation', ui.textarea('goal', '', { required: true, placeholder: 'Par exemple : une situation de travail que vous souhaitez mieux maîtriser' }))}`;
    } else {
      body = h`<p class="muted">Formats acceptés : PDF, JPEG ou PNG, 10 Mo au maximum. Le document est classé dans votre dossier et contrôlé par votre gestionnaire de formation.</p>
        <div class="field"><label for="po-file">${ty(pc.label)}</label><input class="input" id="po-file" type="file" name="file" accept=".pdf,.jpg,.jpeg,.png"><span class="field__hint">Pour la démonstration, vous pouvez valider sans choisir de fichier : un document d’exemple au nom de ${person.name} est alors déposé.</span></div>`;
    }
    ui.modal({
      title: pc.id === 'reglement' ? 'Règlement intérieur' : pc.id === 'positionnement' ? 'Test de positionnement' : 'Déposer une pièce',
      body: h`<form data-submit="po.piece.confirm" data-id="${e.id}" data-piece="${pc.id}" class="stack">${body}<div class="row po-actions">${ui.btn('Annuler', 'modal.close')}${ui.btn(pc.id === 'reglement' ? 'Accepter le règlement' : pc.id === 'positionnement' ? 'Envoyer mes réponses' : 'Déposer le document', null, null, { tone: 'primary', icon: pc.id === 'reglement' || pc.id === 'positionnement' ? 'check' : 'upload', submit: true })}</div></form>`
    });
  });
  TR.onSubmit('po.piece.confirm', function (v, d) {
    var e = TR.get('enrolments', d.id), pc = R.pieces.filter(function (x) { return x.id === d.piece; })[0];
    if (pc.id === 'reglement' && !v.agree) return ui.toast('Cochez la case pour accepter le règlement intérieur', { tone: 'bad' });
    if (pc.id === 'positionnement' && !String(v.goal || '').trim()) return ui.toast('Indiquez ce que vous attendez de la formation', { tone: 'bad' });
    ui.closeModal();
    O.enrol.setPiece(e.id, pc.id, true);
    if (pc.id === 'positionnement') O.log('Pédagogie', 'Positionnement déclaré : ' + String(v.level).toLowerCase(), { personId: e.personId, enrolmentId: e.id, sessionId: e.sessionId }, { detail: v.years + ' d’expérience — « ' + String(v.goal).trim() + ' »' });
    ui.toast(pc.id === 'reglement' ? 'Règlement intérieur accepté' : pc.id === 'positionnement' ? 'Test de positionnement enregistré' : 'Document déposé', { tone: 'good', text: 'Votre dossier est mis à jour : votre gestionnaire de formation en est informé.' });
  });

  /* ---------- Mes évaluations ---------- */
  function evalForm(x) {
    var f = x.form, nums = [];
    for (var n = 0; n <= 10; n++) nums.push(n);
    return h`<div class="stack"><div>${ui.btn('Retour aux évaluations', 'po.eval.back', null, { sm: true, icon: 'back', tone: 'ghost' })}</div>
      ${ui.card({ title: f.title, sub: S.name('programmes', x.enrol.programmeId), cls: 'po-narrow', body: h`<form data-submit="po.eval" data-id="${f.id}" data-enrol="${x.enrol.id}" class="stack">
        <p class="muted">Cinq critères à noter de 1 (insuffisant) à 5 (excellent), puis une question de recommandation. Deux minutes suffisent ; vos réponses sont lues par l’équipe pédagogique et le service qualité.</p>
        ${R.evalQuestions.map(function (q) { return h`<fieldset class="po-rate"><legend>${ty(q.label)}</legend><div class="po-rate__opts">${[1, 2, 3, 4, 5].map(function (k) { return h`<label><input type="radio" name="q_${q.id}" value="${k}"><span>${k}</span></label>`; })}</div></fieldset>`; })}
        <fieldset class="po-rate po-rate--nps"><legend>Recommanderiez-vous cette formation à un collègue ?</legend><div class="po-rate__opts">${nums.map(function (k) { return h`<label><input type="radio" name="nps" value="${k}"><span>${k}</span></label>`; })}</div><div class="po-rate__ends"><span>0 : pas du tout</span><span>10 : sans hésiter</span></div></fieldset>
        ${ui.field('Un commentaire ? (facultatif)', ui.textarea('comment', '', { placeholder: 'Ce qui vous a été le plus utile, ce qui peut être amélioré…' }))}
        <div class="row po-actions">${ui.btn('Envoyer mon évaluation', null, null, { tone: 'primary', icon: 'send', submit: true })}</div></form>` })}</div>`;
  }
  function lEvals(c, v) {
    var cur = v.evalId ? c.forms.filter(function (x) { return x.form.id === v.evalId && x.open; })[0] : null;
    if (cur) return evalForm(cur);
    var todo = c.forms.filter(function (x) { return x.open; }), rest = TR.sortBy(c.forms.filter(function (x) { return !x.open; }), function (x) { return x.form.sentAt; }, true);
    return h`<div class="stack">${head('Mes évaluations', 'Votre avis sert à améliorer les formations : chaque réponse est lue, et une note défavorable ouvre automatiquement un suivi par le service qualité.')}
      ${ui.card({ title: 'À remplir', sub: todo.length ? F.plural(todo.length, 'questionnaire') : null, flush: true, body: todo.length ? h`<div class="po-list">${todo.map(function (x) {
        return item({ icon: 'star', tone: 'accent', title: x.form.title, sub: S.name('programmes', x.enrol.programmeId) + ' · à remplir avant le ' + F.date(x.form.dueAt), side: ui.btn('Répondre', 'po.eval.open', { id: x.form.id }, { sm: true, tone: 'primary' }) });
      })}</div>` : h`<div class="po-ok">${ico('check')}<div><strong>Aucun questionnaire en attente</strong><span>Vous serez prévenu par e-mail à l’ouverture de la prochaine évaluation.</span></div></div>` })}
      ${rest.length ? ui.card({ title: 'Historique', flush: true, body: h`<div class="po-list">${rest.map(function (x) {
        var r = x.response, f = x.form;
        return item({
          icon: r ? 'check' : 'clock', tone: r ? 'good' : null, title: f.title,
          sub: S.name('programmes', x.enrol.programmeId) + ' · ' + (r ? 'répondu le ' + F.date(r.at) : f.status === 'planifie' ? 'envoi prévu le ' + F.date(f.sentAt) : 'clos le ' + F.date(f.dueAt)),
          side: r ? h`${ui.stars(r.avg)}<span class="small muted nowrap">${F.dec(r.avg)} sur 5</span>${ui.pill('Répondu', 'good')}` : f.status === 'planifie' ? ui.pill('À venir', 'neutral') : ui.pill('Clos sans réponse', 'neutral')
        });
      })}</div>` }) : ''}</div>`;
  }
  TR.on('po.eval.open', function (d) { var v = TR.vs(PA); v.tab = 'evaluations'; v.evalId = d.id; toTop(); });
  TR.on('po.eval.back', function () { TR.vs(PA).evalId = null; });
  TR.onSubmit('po.eval', function (v, d) {
    var scores = {}, missing = [];
    R.evalQuestions.forEach(function (q) { if (v['q_' + q.id] == null) missing.push(lc(q.label)); else scores[q.id] = +v['q_' + q.id]; });
    if (missing.length) return ui.toast(missing.length > 1 ? 'Il manque ' + missing.length + ' notes' : 'Il manque une note', { tone: 'bad', text: 'Critère' + (missing.length > 1 ? 's' : '') + ' à noter : ' + missing.join(', ') + '.' });
    if (v.nps == null) return ui.toast('Répondez à la question de recommandation (de 0 à 10)', { tone: 'bad' });
    if (TR.find('evalResponses', function (r) { return r.formId === d.id && r.enrolmentId === d.enrol; })) return;
    var r = O.evaluation.submit(d.id, d.enrol, scores, +v.nps, String(v.comment || '').trim());
    TR.vs(PA).evalId = null;
    ui.toast('Merci, votre évaluation est enregistrée', { tone: 'good', text: 'Moyenne de vos notes : ' + F.dec(r.avg) + ' sur 5.' });
  });

  /* ---------- Mon financement ---------- */
  function lFunding(c) {
    var e = c.e, cur = e.currency, own = 0, vat = (TR.get('entities', c.s.entityId) || {}).vatRate || 0;
    var list = TR.sortBy(c.invoices.filter(function (i) { return i.lines.some(function (l) { return l.enrolmentId === e.id; }); }), function (i) { return i.issueDate; });
    var left = TR.sum(list, function (i) { return i.status === 'prevue' ? i.total : S.due(i); });
    e.funding.forEach(function (f) { if (f.type === 'personnel') own += f.amount; });
    return h`<div class="stack">${head('Mon financement', c.p.title + ' — ' + c.s.label)}
      <div class="grid grid--2">${ui.card({ title: 'Plan de financement', sub: F.money(e.price, cur) + (vat ? ' hors taxes' : ''), body: h`<div class="po-fund"><div class="po-fund__bar" role="img" aria-label="Répartition du financement">${e.funding.map(function (f, i) { return h`<span class="po-fund__seg po-fund__seg--${f.type === 'personnel' ? 'own' : i % 3}" style="width:${(e.price ? (f.amount / e.price) * 100 : 0).toFixed(1)}%"></span>`; })}</div>
        <ul class="po-fund__list">${e.funding.map(function (f, i) {
          return h`<li><i class="po-fund__seg--${f.type === 'personnel' ? 'own' : i % 3}"></i><div class="grow"><strong>${f.type === 'personnel' ? 'Vous-même' : ty(f.label)}</strong><span class="small muted">${ty(R.meta('funding', f.type).label)}${f.type === 'personnel' ? '' : ' · facturé directement au financeur'}</span></div><div class="right"><span class="num strong">${F.money(f.amount, cur)}</span><span class="small muted">${F.pct(e.price ? f.amount / e.price : 0)}</span></div></li>`;
        })}</ul></div>` })}
      ${ui.card({ title: 'Reste à votre charge', body: own ? h`<div class="po-due"><div class="po-due__v num">${F.money(left, cur, { cents: cur !== 'XOF' && left % 1 !== 0 })}</div><p class="muted">${left > 0.005 ? 'restent à régler sur ' + F.money(TR.sum(list, function (i) { return i.total; }), cur) + ' facturés ou à facturer à votre nom' + (vat ? ', TVA de ' + F.pct(vat) + ' comprise.' : '.') : 'Tout est réglé : merci.'}</p><p class="small muted">Paiement en ligne par ${cur === 'XOF' ? 'paiement mobile ou carte bancaire' : 'carte bancaire'}, ou par virement en rappelant le numéro de la facture.</p></div>` : h`<div class="po-ok">${ico('check')}<div><strong>Rien à régler</strong><span>Votre formation est intégralement prise en charge par ${funders(e)}. Aucune facture n’est émise à votre nom.</span></div></div>` })}</div>
      ${own || list.length ? ui.card({ title: 'Mes factures', sub: list.length ? F.plural(list.length, 'échéance') : null, flush: true, body: list.length ? h`<div class="po-list">${list.map(function (i) {
        var st = S.invoiceState(i), due = S.due(i), planned = i.status === 'prevue', payable = (i.status === 'emise' || i.status === 'partielle') && due > 0.005, last = i.payments.length ? i.payments[i.payments.length - 1] : null;
        return item({
          icon: 'facturation', tone: st === 'en_retard' ? 'bad' : st === 'payee' ? 'good' : planned ? null : 'info',
          title: h`${planned ? 'Échéance prévue' : h`Facture <span class="mono">${i.id}</span>`} · <span class="num">${F.money(i.total, i.currency, { cents: i.currency !== 'XOF' })}</span>`,
          sub: ty(i.stepLabel) + ' · ' + (planned ? 'sera émise le ' + F.date(i.issueDate) : st === 'payee' ? 'réglée le ' + F.date(last ? last.date : i.issueDate) + (last ? ' par ' + (PAY_LABELS[last.method] || last.method.toLowerCase()) : '') : 'émise le ' + F.date(i.issueDate) + ', à régler avant le ' + F.date(i.dueDate) + (i.paid ? ' · reste ' + F.money(due, i.currency, { cents: i.currency !== 'XOF' }) : '')),
          side: h`${ui.status('invoice', st)}${payable ? ui.btn('Régler', 'po.pay', { id: i.id }, { sm: true, tone: 'primary', icon: 'wallet' }) : ''}${ui.btn('Consulter', 'invoice.open', { id: i.id }, { sm: true })}`
        });
      })}</div>` : ui.empty('Aucune facture pour l’instant', 'Votre échéancier sera établi à la validation de votre inscription.') }) : ''}</div>`;
  }
  function payOption(value, label, sub, checked) { return h`<label class="po-pay__opt"><input type="radio" name="method" value="${value}" ${checked ? TR.raw('checked') : ''}><span><strong>${label}</strong><small>${sub}</small></span></label>`; }
  TR.on('po.pay', function (d) {
    var i = TR.get('invoices', d.id);
    if (!i || S.due(i) <= 0.005) return;
    var xof = i.currency === 'XOF', p = TR.get('people', i.personId), due = F.money(S.due(i), i.currency, { cents: !xof });
    ui.modal({
      title: 'Régler la facture ' + i.id,
      body: h`<form data-submit="po.pay.confirm" data-id="${i.id}" class="stack">
        <div class="po-recap po-recap--amount"><span>Montant à régler</span><strong class="num">${due}</strong><span>${ty(i.stepLabel)} · échéance du ${F.date(i.dueDate)}</span></div>
        <fieldset class="po-pay"><legend class="field__label">Moyen de paiement</legend>
          ${xof ? payOption('Mobile money', 'Paiement mobile', 'Demande de validation envoyée sur votre téléphone' + (p && p.phone ? ' au ' + p.phone : ''), true) : ''}
          ${payOption('Carte bancaire en ligne', 'Carte bancaire', 'Sur la page sécurisée du prestataire de paiement', !xof)}</fieldset>
        ${ui.callout(h`<strong>Paiement simulé.</strong> Aucune coordonnée bancaire n’est demandée et aucun débit n’a lieu : la confirmation enregistre le règlement comme le ferait le prestataire de paiement.`, 'thread')}
        <div class="row po-actions">${ui.btn('Annuler', 'modal.close')}${ui.btn('Confirmer le paiement de ' + due, null, null, { tone: 'primary', icon: 'lock', submit: true })}</div></form>`
    });
  });
  TR.onSubmit('po.pay.confirm', function (v, d) {
    var i = TR.get('invoices', d.id), amount = i ? S.due(i) : 0;
    if (amount <= 0.005) return ui.closeModal();
    ui.closeModal();
    OP.pay(i.id, v.method || 'Carte bancaire en ligne');
    ui.toast('Paiement enregistré', { tone: 'good', text: F.money(amount, i.currency, { cents: i.currency !== 'XOF' }) + ' par ' + (PAY_LABELS[v.method] || 'carte bancaire') + ' : la facture ' + i.id + ' est soldée, un reçu vous est envoyé par e-mail.' });
  });

  /* ---------- Mon profil ---------- */
  function lProfile(c) {
    var p = c.person, e = c.e, ref = TR.find('staff', function (x) { return x.role === 'Qualité'; });
    return h`<div class="stack">${head('Mon profil', 'Vos coordonnées servent aux convocations, aux documents et aux échanges avec l’école.')}
      <div class="grid grid--2"><div class="stack">
      ${ui.card({ title: 'Mes coordonnées', body: h`<form data-submit="po.profile" class="stack"><div class="po-id">${ui.who(p.name, p.companyId ? S.name('companies', p.companyId) : 'Inscription à titre individuel', 'lg')}</div>
        <div class="form-grid">${ui.field('E-mail', ui.input('email', p.email, { type: 'email', required: true }))}${ui.field('Téléphone portable', ui.input('phone', p.phone, { type: 'tel' }), 'Sert aux rappels de séance et à la signature en ligne')}${ui.field('Ville', ui.input('city', p.city))}${ui.field('Fonction', ui.input('jobTitle', p.jobTitle))}</div>
        <div class="row po-actions">${ui.btn('Enregistrer', null, null, { tone: 'primary', submit: true })}</div></form>` })}
      ${ui.card({ title: 'Mes accès', sub: 'ouverts automatiquement à l’inscription', body: ui.dl([['Compte de l’école', p.m365 ? ui.pill('Actif', 'good') : ui.pill('Créé à la validation de l’inscription', 'neutral')], ['Plateforme pédagogique', p.moodle ? ui.pill('Inscrit au cours ' + c.p.lmsCourse, 'good') : ui.pill('En attente', 'neutral')], ['Portail apprenant', ui.pill('Ouvert', 'good')]]) })}</div><div class="stack">
      ${ui.card({ title: 'Accessibilité et aménagements', body: h`<div class="stack">${e.accessibility ? ui.callout(h`<strong>Demande enregistrée.</strong> ${e.accessibility}`, 'good', 'check') : h`<p class="muted">Situation de handicap, trouble de l’apprentissage, contrainte de santé : dites-nous ce qui vous aiderait à suivre « ${c.p.title} » dans de bonnes conditions.</p>`}
        <form data-submit="po.access" data-id="${e.id}" class="stack stack--sm">${NEEDS.map(function (n) { return ui.check('need_' + n[0], n[1], false); })}
          ${ui.field('Précisions utiles', ui.textarea('detail', '', { placeholder: 'Ce que nous devons savoir pour préparer votre accueil' }))}
          <div class="row row--wrap po-actions">${e.accessibility ? ui.btn('Retirer ma demande', 'po.access.clear', { id: e.id }, { tone: 'danger' }) : ''}${ui.btn(e.accessibility ? 'Mettre à jour ma demande' : 'Envoyer ma demande', null, null, { tone: 'primary', submit: true })}</div></form>
        ${ref ? h`<p class="small muted">Votre référente handicap : ${ref.name}, <span class="mono">${ref.email}</span>. Votre demande reste confidentielle et n’est partagée qu’avec l’équipe pédagogique.</p>` : ''}</div>` })}
      ${ui.card({ title: 'Consentement', body: h`<label class="check"><input type="checkbox" data-input="po.consent" ${p.consent ? TR.raw('checked') : ''}><span>J’accepte de recevoir les actualités de l’école : nouvelles formations, conférences et événements du réseau des anciens.</span></label><p class="small muted" style="margin-top:8px">Les messages liés à votre formation (convocations, documents, factures) vous sont toujours envoyés. Vous pouvez modifier ce choix à tout moment ; vos données ne sont jamais transmises à des tiers.</p>` })}</div></div></div>`;
  }
  TR.onSubmit('po.profile', function (v) {
    if (!String(v.email || '').trim()) return ui.toast('L’adresse e-mail est obligatoire', { tone: 'bad' });
    var changed = OP.profile(TR.db.ctx.apprenantId, v);
    ui.toast(changed ? 'Coordonnées enregistrées' : 'Aucune modification à enregistrer', changed ? { tone: 'good', text: 'Mise à jour : ' + changed.join(', ') + '. Votre fiche est à jour pour toute l’école.' } : null);
  });
  TR.onSubmit('po.access', function (v, d) {
    var needs = NEEDS.filter(function (n) { return v['need_' + n[0]]; }).map(function (n) { return n[1].charAt(0).toLowerCase() + n[1].slice(1); }), detail = String(v.detail || '').trim();
    if (!needs.length && !detail) return ui.toast('Cochez au moins un aménagement ou précisez votre besoin', { tone: 'bad' });
    O.enrol.setAccessibility(d.id, 'Aménagement demandé : ' + (needs.length ? needs.join(', ') : detail) + (needs.length && detail ? ' — ' + detail : ''));
    ui.toast('Demande d’aménagement enregistrée', { tone: 'good', text: 'Votre référente handicap et votre gestionnaire de formation en sont informés.' });
  });
  TR.on('po.access.clear', function (d) {
    ui.confirm({ title: 'Retirer votre demande d’aménagement ?', text: 'L’équipe pédagogique ne tiendra plus compte de cet aménagement pour les prochaines séances.', okLabel: 'Retirer la demande', danger: true, onOk: function () { O.enrol.setAccessibility(d.id, null); ui.toast('Demande d’aménagement retirée'); } });
  });
  TR.onInput('po.consent', function (value) {
    OP.consent(TR.db.ctx.apprenantId, value);
    ui.toast(value ? 'Vous recevrez les actualités de l’école' : 'Vous ne recevrez plus les actualités de l’école', { tone: 'good' });
  });

  TR.route(PA, {
    title: 'Portail apprenant', space: 'apprenant',
    render: function () {
      var v = TR.vs(PA, { tab: 'accueil', enrolId: null, evalId: null, allNext: '', allPast: '' });
      var c = P.learner(TR.db.ctx.apprenantId, v.enrolId), n = { documents: 0, evaluations: 0, financement: 0 };
      c.todo.forEach(function (t) { n[t.kind === 'eval' ? 'evaluations' : t.kind === 'invoice' ? 'financement' : 'documents']++; });
      var tabs = L_TABS.map(function (t) { return { id: t.id, label: t.label, short: t.short, icon: t.icon, count: n[t.id] }; });
      if (!c.e) return shell({ page: PA, kind: 'apprenant', label: 'Portail apprenant', selector: learnerSelect(), tabs: [tabs[0]], tab: 'accueil', body: ui.card({ body: ui.empty('Aucune formation à afficher', 'Ce compte n’a pas encore d’inscription. Choisissez un autre apprenant dans la liste « Voir le portail de… ».') }) });
      var chooser = c.enrols.length > 1 ? h`<label class="po-enrol"><span>Formation affichée</span><select class="select" data-input="po.enrol">${c.enrols.map(function (x) { var s = TR.get('sessions', x.sessionId); return h`<option value="${x.id}" ${x.id === c.e.id ? TR.raw('selected') : ''}>${S.name('programmes', x.programmeId)} — ${s.label} · ${stLabel(x).toLowerCase()}</option>`; })}</select></label>` : '';
      var body = v.tab === 'parcours' ? lPath(c, v) : v.tab === 'documents' ? lDocs(c) : v.tab === 'evaluations' ? lEvals(c, v) : v.tab === 'financement' ? lFunding(c) : v.tab === 'profil' ? lProfile(c) : lHome(c);
      return shell({ page: PA, kind: 'apprenant', label: 'Portail apprenant', selector: learnerSelect(), tabs: tabs, tab: v.tab, body: h`${chooser}${body}` });
    }
  });

  /* =====================================================================================
     Portail entreprise
     ===================================================================================== */
  function companySelect() {
    var cur = TR.db.ctx.entrepriseId;
    return demo('po.company', P.companies().map(function (x) { return h`<option value="${x.id}" ${x.id === cur ? TR.raw('selected') : ''}>${ty(x.name)} — ${x.city.split(' — ')[0]}</option>`; }));
  }
  TR.onInput('po.company', function (value) {
    var v = TR.vs(PE);
    v.tab = 'synthese'; v.q = ''; v.st = ''; v.doc = ''; v.inv = ''; v.sent = null;
    O.ctx.set({ entrepriseId: value });
  });
  function result(e, cert) {
    if (e.result === 'valide') return h`${ui.pill('Validé', 'good')}${e.mention && e.mention !== 'Sans mention' ? h`<div class="small muted nowrap">mention ${e.mention}</div>` : ''}`;
    if (e.result === 'ajourne') return ui.pill('Ajourné', 'warn');
    if (cert) return ui.pill('Attestation délivrée', 'good');
    return h`<span class="faint">—</span>`;
  }

  /* ---------- Synthèse ---------- */
  function eSummary(c) {
    var k = c.kpi, cur = c.cur, comp = c.company, T = D.today(), inv = km(k.invoiced, cur), due = km(k.due, cur);
    var byProg = TR.groupBy(c.enrols.filter(function (e) { return e.status !== 'annule'; }), function (e) { return e.programmeId; });
    return h`<div class="stack">${head(ty(comp.name), (c.contact ? 'Bonjour ' + c.contact.firstName + ', voici' : 'Voici') + ' où en est la formation de vos collaborateurs au ' + F.date(T, 'long') + '.', ui.btn('Nouvelle demande', 'po.tab', { page: PE, tab: 'demande' }, { tone: 'primary', icon: 'plus' }))}
      <div class="po-kpis">${ui.kpis([
        { label: 'En formation actuellement', value: k.now, sub: k.soon ? F.plural(k.soon, 'inscription à venir', 'inscriptions à venir') : 'aucune inscription à venir' },
        { label: 'Formés sur 12 mois', value: k.trained, sub: k.trained > 1 ? 'collaborateurs distincts' : 'collaborateur' },
        { label: 'Heures suivies', value: F.num(k.hours), unit: 'h', sub: 'sur ' + F.hours(k.planned) + ' prévues à ce jour' },
        { label: 'Assiduité', value: F.pct(k.rate), sub: 'émargement par demi-journée', tone: k.rate != null && k.rate < 0.85 ? 'warn' : null },
        { label: 'Satisfaction de vos collaborateurs', value: k.sat ? F.dec(k.sat) : '—', unit: k.sat ? '/ 5' : null, sub: F.plural(k.satN, 'évaluation reçue', 'évaluations reçues'), tone: k.sat ? (k.sat >= 4 ? 'good' : 'warn') : null },
        { label: 'Facturé à votre entreprise', value: inv.value, unit: inv.unit, sub: F.kmoney(k.paid, cur) + ' déjà réglés' },
        { label: 'Reste à régler', value: due.value, unit: due.unit, sub: k.overdueN ? F.kmoney(k.overdue, cur) + ' échus (' + F.plural(k.overdueN, 'facture') + ')' : 'aucun retard de paiement', tone: k.overdueN ? 'bad' : null }
      ])}</div>
      <div class="grid grid--main po-flip"><div class="stack">
        ${ui.card({ title: 'Prochaines sessions de vos collaborateurs', sub: c.sessions.length ? F.plural(c.sessions.length, 'session') : null, flush: true, body: c.sessions.length ? h`<div class="po-list">${c.sessions.slice(0, 8).map(function (g) {
          var names = g.list.map(function (e) { return S.name('people', e.personId); });
          return item({
            icon: g.s.distance ? 'video' : 'calendar', tone: g.s.status === 'en_cours' ? 'info' : null, title: g.p.title,
            sub: h`${g.s.label} · ${g.s.distance ? 'À distance' : S.name('sites', g.s.siteId)} · ${F.range(g.s.start, g.s.end)}<br>${names.slice(0, 3).join(', ')}${names.length > 3 ? ' et ' + (names.length - 3) + ' autres' : ''}`,
            side: h`<span class="small muted nowrap">${g.next ? 'Prochaine séance ' + (D.diff(g.next.date, T) < 60 ? rel(g.next.date) : 'le ' + F.date(g.next.date)) : 'Début le ' + F.date(g.s.start)}</span>${ui.pill(F.plural(g.list.length, 'collaborateur'), g.s.status === 'en_cours' ? 'info' : 'neutral', true)}`
          });
        })}</div>` : ui.empty('Aucune session à venir', 'Demandez des places sur une prochaine session depuis l’onglet « Nouvelle demande ».') })}
        ${ui.card({ title: 'Collaborateurs par formation', body: ui.bars(TR.sortBy(Object.keys(byProg).map(function (id) { return { label: S.name('programmes', id), value: byProg[id].length, display: byProg[id].length }; }), function (r) { return -r.value; })) })}
      </div><div class="stack">
        ${ui.card({ title: 'Points d’attention', cls: 'po-first', sub: c.alerts.length ? F.plural(c.alerts.length, 'point') : null, flush: true, body: c.alerts.length ? h`<div class="po-list">${c.alerts.slice(0, 8).map(function (a) {
          return item({ icon: a.icon, tone: a.tone, title: a.title, sub: a.sub, side: a.emp ? ui.btn('Voir', 'po.emp', { id: a.emp }, { sm: true }) : ui.btn('Traiter', 'po.tab', { page: PE, tab: a.tab, k: a.k, val: a.val }, { sm: true, tone: 'primary' }) });
        })}</div>` : h`<div class="po-ok">${ico('check')}<div><strong>Rien à signaler</strong><span>Aucune convention en attente, aucune absence récente, aucune facture échue.</span></div></div>` })}
        ${c.owner ? ui.card({ title: 'Votre interlocuteur', body: h`<div class="po-contact">${ui.who(c.owner.name, c.owner.title)}<div class="mono po-contact__mail">${c.owner.email}</div><div>${copyBtn(c.owner.email, 'Copier l’adresse', 'Adresse copiée')}</div>${comp.frameworkAgreement ? h`<p class="small muted">Accord-cadre en vigueur : remise de 10 % sur les formations du catalogue.</p>` : ''}</div>` }) : ''}
      </div></div></div>`;
  }

  /* ---------- Collaborateurs ---------- */
  var ST_GROUPS = { cours: { en_formation: 1 }, venir: { preinscrit: 1, dossier_incomplet: 1, admis: 1, inscrit: 1 }, fini: { termine: 1, abandon: 1, annule: 1 } };
  function eStaff(c, v) {
    var n = { cours: 0, venir: 0, fini: 0 };
    c.enrols.forEach(function (e) { for (var g in ST_GROUPS) if (ST_GROUPS[g][e.status]) n[g]++; });
    var rows = c.enrols.filter(function (e) { return (!v.st || ST_GROUPS[v.st][e.status]) && (!v.q || TR.match(S.name('people', e.personId) + ' ' + S.name('programmes', e.programmeId) + ' ' + e.sessionId, v.q)); });
    return h`<div class="stack">${head('Collaborateurs', 'Chaque inscription financée par ' + ty(c.company.name) + ', avec l’assiduité relevée à l’émargement. Cliquez sur une ligne pour le détail séance par séance.')}
      <div><div class="filters">${ui.search(PE, 'q', v.q, 'Rechercher un collaborateur, une formation…')}${ui.seg(PE, 'st', [{ id: '', label: 'Tous (' + c.enrols.length + ')' }, { id: 'cours', label: 'En formation (' + n.cours + ')' }, { id: 'venir', label: 'À venir (' + n.venir + ')' }, { id: 'fini', label: 'Terminés (' + n.fini + ')' }], v.st)}</div>
      ${ui.card({ flush: true, body: ui.table({
        rows: rows, rowAction: function (e) { return { action: 'po.emp', data: { id: e.id } }; }, empty: ui.empty('Aucun collaborateur ne correspond', 'Modifiez la recherche ou le filtre.'),
        cols: [
          { label: 'Collaborateur', cls: 'po-full', cell: function (e) { var p = TR.get('people', e.personId); return ui.who(p.name, p.jobTitle); } },
          { label: 'Formation', cls: 'po-full', cell: function (e) { return h`<div class="strong">${S.name('programmes', e.programmeId)}</div><div class="sub">${TR.get('sessions', e.sessionId).label}</div>`; } },
          { label: 'Dates', cls: 'nowrap', cell: function (e) { var s = TR.get('sessions', e.sessionId); return h`${lbl('Dates')}${F.range(s.start, s.end)}`; } },
          { label: 'État', cell: function (e) { return ui.status('enrol', e.status); } },
          { label: 'Assiduité', cell: function (e) { var a = c.att[e.id]; return h`${lbl('Assiduité')}${a.total ? ui.meter(a.present + a.retard, a.total, F.pct(a.presence), a.presence < 0.8 ? 'bad' : a.presence < 0.9 ? 'warn' : 'good') : h`<span class="faint">—</span>`}`; } },
          { label: 'Résultat', cell: function (e) { return h`${lbl('Résultat')}${result(e, c.certs[e.id])}`; } }
        ]
      }) })}</div></div>`;
  }
  TR.on('po.emp', function (d) {
    var e = TR.get('enrolments', d.id);
    if (!e || e.companyId !== TR.db.ctx.entrepriseId) return;
    var person = TR.get('people', e.personId), s = TR.get('sessions', e.sessionId), p = TR.get('programmes', e.programmeId), T = D.today(), hrs = S.hours(e), st = S.attendanceStats({ enrolmentId: e.id }), att = {};
    TR.all('attendance').forEach(function (a) { if (a.enrolmentId === e.id) att[a.seanceId] = a; });
    var all = S.seancesOf(s.id), past = all.filter(function (x) { return x.date <= T || att[x.id]; }), next = all.filter(function (x) { return x.date > T && !att[x.id]; })[0];
    var docs = TR.where('documents', function (x) { return x.enrolmentId === e.id && !!COMPANY_DOCS[x.type]; }), cert = TR.find('certificates', function (x) { return x.enrolmentId === e.id; });
    var miss = R.dossier(e, p).missing;
    ui.modal({
      title: person.name, size: 'lg',
      body: h`<div class="stack"><div class="row row--wrap row--between">${ui.who(person.name, person.jobTitle + ' · ' + person.email, 'lg')}${ui.status('enrol', e.status)}</div>
        ${ui.dl([['Formation', p.title], ['Session', s.label + ' (' + s.id + ') · ' + F.range(s.start, s.end)], ['Lieu', s.distance ? 'À distance, en classe virtuelle' : TR.get('sites', s.siteId).label], ['Financement', e.funding.map(function (f) { return ty(f.label) + ' ' + F.money(f.amount, e.currency); }).join(' + ')],
          ['Heures réalisées', hrs.planned ? F.hours(hrs.done) + ' sur ' + F.hours(hrs.planned) + ' prévues à ce jour' : 'La formation n’a pas commencé'], ['Assiduité', st.total ? F.pct(st.rate) + ' — ' + F.plural(st.present, 'présence') + ', ' + F.plural(st.retard, 'retard') + ', ' + F.plural(st.excuse, 'absence justifiée', 'absences justifiées') + ', ' + F.plural(st.absent, 'absence non justifiée', 'absences non justifiées') : null],
          next ? ['Prochaine séance', cap(F.date(next.date, 'long')) + ', ' + span(next)] : null, LIVE[e.status] && miss.length ? ['Pièces attendues', miss.map(function (x) { return ty(x.label); }).join(', ')] : null, e.result || cert ? ['Résultat', result(e, cert)] : null])}
        <div><h3 class="po-h3">Émargement séance par séance</h3>${past.length ? h`<div class="po-scroll">${ui.table({ rows: past.slice().reverse(), compact: true, cols: [
          { label: 'Date', cls: 'nowrap strong', cell: function (x) { return F.date(x.date); } }, { label: 'Horaire', cls: 'nowrap', cell: function (x) { return span(x); } }, { label: 'Séance', cls: 'po-full', cell: function (x) { return x.title; } },
          { label: 'État', cell: function (x) { var a = att[x.id]; return a ? ui.status('attendance', a.status) : x.closed ? ui.pill('Non émargé', 'neutral', true) : ui.pill('Émargement ouvert', 'accent'); } },
          { label: 'Signature', cell: function (x) { var a = att[x.id]; return a && a.signedAt ? h`<span class="small">${F.time(a.signedAt)} ${METHODS[a.method] || ''}</span>` : h`<span class="faint">—</span>`; } }] })}</div>` : h`<p class="muted small">Aucune séance n’a encore eu lieu.</p>`}</div>
        <div><h3 class="po-h3">Documents</h3>${docs.length || cert ? h`<div class="po-list po-list--flat">${docs.map(function (x) {
          return item({ icon: DOC_ICONS[x.type], tone: x.status === 'a_signer' ? 'warn' : null, title: ty(R.docTypes[x.type]), sub: x.status === 'signe' ? 'signée le ' + F.date(x.signedAt) + (x.signedBy && !/^Représentant/.test(x.signedBy) ? ' par ' + x.signedBy : ' par votre entreprise') : 'du ' + F.date(x.createdAt), side: h`${ui.status('doc', x.status)}${x.status === 'a_signer' ? ui.btn('Signer', 'doc.sign', { id: x.id }, { sm: true, tone: 'primary' }) : ''}${ui.btn('Ouvrir', 'doc.open', { id: x.id }, { sm: true })}` });
        })}${cert ? item({ icon: 'certifications', tone: 'thread', title: cert.title, sub: h`délivré le ${F.date(cert.issuedAt)} · code <span class="mono">${cert.code}</span>`, side: ui.btn('Ouvrir', 'cert.open', { id: cert.id }, { sm: true }) }) : ''}</div>` : h`<p class="muted small">Aucun document émis pour l’instant.</p>`}</div></div>`,
      foot: ui.btn('Fermer', 'modal.close')
    });
  });

  /* ---------- Documents ---------- */
  function eDocs(c, v) {
    var n = { a_signer: c.toSign.length };
    c.docs.forEach(function (d) { n[d.type] = (n[d.type] || 0) + 1; });
    var rows = c.docs.filter(function (d) { return !v.doc || (v.doc === 'a_signer' ? d.status === 'a_signer' : d.type === v.doc); }).sort(function (a, b) { return ((a.status === 'a_signer' ? 0 : 1) - (b.status === 'a_signer' ? 0 : 1)) || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0); });
    return h`<div class="stack">${head('Documents', 'Conventions, convocations et certificats de réalisation de vos collaborateurs. Une convention signée ici valide aussitôt l’inscription.')}
      ${c.toSign.length ? ui.callout(h`<strong>${F.plural(c.toSign.length, 'convention attend', 'conventions attendent')} votre signature.</strong> La place de chaque collaborateur est réservée ; la signature confirme l’inscription et déclenche la convocation.`, 'warn', 'sign') : ''}
      <div><div class="filters">${ui.seg(PE, 'doc', [{ id: '', label: 'Tous (' + c.docs.length + ')' }, { id: 'a_signer', label: 'À signer (' + n.a_signer + ')' }].concat(Object.keys(COMPANY_DOCS).map(function (t) { return { id: t, label: COMPANY_DOCS[t] + ' (' + (n[t] || 0) + ')' }; })), v.doc)}</div>
      ${ui.card({ flush: true, body: ui.table({
        rows: rows, max: 60, empty: ui.empty(v.doc === 'a_signer' ? 'Aucune convention à signer' : 'Aucun document', v.doc === 'a_signer' ? 'Toutes vos conventions sont signées.' : 'Les documents apparaîtront ici dès la première inscription.'),
        cols: [
          { label: 'Document', cls: 'po-full', cell: function (d) { return h`<div class="strong">${ty(R.docTypes[d.type])}</div><div class="sub mono">${d.id}</div>`; } },
          { label: 'Collaborateur', cell: function (d) { return h`${lbl('Collaborateur')}${S.name('people', d.personId)}`; } },
          { label: 'Formation', cell: function (d) { var e = TR.get('enrolments', d.enrolmentId); return h`${lbl('Formation')}${S.name('programmes', e.programmeId)}<div class="sub">${S.name('sessions', d.sessionId)}</div>`; } },
          { label: 'Date', cls: 'nowrap', cell: function (d) { return h`${lbl('Date')}${F.date(d.signedAt || d.sentAt || d.createdAt)}`; } },
          { label: 'État', cell: function (d) { return ui.status('doc', d.status); } },
          { label: '', cls: 'tight po-full', cell: function (d) { return h`<div class="row row--sm">${d.status === 'a_signer' ? ui.btn('Signer', 'doc.sign', { id: d.id }, { sm: true, tone: 'primary', icon: 'sign' }) : ''}${ui.btn('Ouvrir', 'doc.open', { id: d.id }, { sm: true })}</div>`; } }
        ]
      }) })}</div></div>`;
  }

  /* ---------- Factures ---------- */
  function eInvoices(c, v) {
    var cur = c.cur, k = c.kpi, rank = { en_retard: 0, partielle: 1, emise: 2, prevue: 3, payee: 4 }, n = { a_regler: 0, payee: 0, prevue: 0 };
    function bucket(i) { var st = S.invoiceState(i); return st === 'payee' ? 'payee' : st === 'prevue' ? 'prevue' : 'a_regler'; }
    c.invoices.forEach(function (i) { n[bucket(i)]++; });
    var rows = c.invoices.filter(function (i) { return !v.inv || bucket(i) === v.inv; }).sort(function (a, b) {
      var ra = rank[S.invoiceState(a)], rb = rank[S.invoiceState(b)];
      return (ra - rb) || (ra === 4 ? (a.issueDate < b.issueDate ? 1 : -1) : (a.dueDate < b.dueDate ? -1 : 1));
    });
    var shared = c.enrols.filter(function (e) { return e.status !== 'annule' && e.funding.some(function (f) { return f.type !== 'entreprise'; }); });
    var tot = { own: 0, third: 0, inv: 0 };
    shared.forEach(function (e) { e.funding.forEach(function (f) { tot[f.type === 'entreprise' ? 'own' : 'third'] += f.amount; }); tot.inv += (c.third[e.id] || {}).invoiced || 0; });
    return h`<div class="stack">${head('Factures', 'Les factures adressées à ' + ty(c.company.name) + '. La part prise en charge par un financeur lui est facturée directement, sans avance de votre part.')}
      ${ui.kpis([{ label: 'Facturé', value: km(k.invoiced, cur).value, unit: km(k.invoiced, cur).unit, sub: F.plural(n.a_regler + n.payee, 'facture émise', 'factures émises') }, { label: 'Réglé', value: km(k.paid, cur).value, unit: km(k.paid, cur).unit, sub: k.invoiced ? F.pct(k.paid / k.invoiced) + ' du montant facturé' : 'aucune facture émise', tone: 'good' }, { label: 'Reste à régler', value: km(k.due, cur).value, unit: km(k.due, cur).unit, sub: n.a_regler ? F.plural(n.a_regler, 'facture en attente', 'factures en attente') : 'tout est réglé' }, { label: 'Échu', value: km(k.overdue, cur).value, unit: km(k.overdue, cur).unit, sub: k.overdueN ? F.plural(k.overdueN, 'facture') : 'aucune facture en retard', tone: k.overdueN ? 'bad' : null }])}
      <div><div class="filters">${ui.seg(PE, 'inv', [{ id: '', label: 'Toutes (' + c.invoices.length + ')' }, { id: 'a_regler', label: 'À régler (' + n.a_regler + ')' }, { id: 'payee', label: 'Réglées (' + n.payee + ')' }, { id: 'prevue', label: 'Échéances à venir (' + n.prevue + ')' }], v.inv)}</div>
      ${ui.card({ flush: true, body: ui.table({
        rows: rows, max: 60, rowAction: function (i) { return { action: 'invoice.open', data: { id: i.id } }; }, empty: ui.empty('Aucune facture dans cette vue', 'Changez de filtre pour voir les autres échéances.'),
        cols: [
          { label: 'Facture', cls: 'po-full', cell: function (i) { return h`<div class="mono strong">${i.id}</div><div class="sub">${ty(i.stepLabel)}</div>`; } },
          { label: 'Formation', cls: 'po-full', cell: function (i) { return h`${S.name('programmes', i.programmeId)}<div class="sub">${S.name('sessions', i.sessionId)} · ${F.plural(i.lines.length, 'collaborateur')}</div>`; } },
          { label: 'Émission', cls: 'nowrap', cell: function (i) { return h`${lbl('Émission')}${F.date(i.issueDate)}`; } },
          { label: 'Échéance', cls: 'nowrap', cell: function (i) { var st = S.invoiceState(i); return h`${lbl('Échéance')}${F.date(i.dueDate)}${st === 'en_retard' ? h`<div class="sub po-late">${D.diff(D.today(), i.dueDate)} j de retard</div>` : ''}`; } },
          { label: 'Montant', cls: 'right', cell: function (i) { return h`${lbl('Montant')}${ui.money(i.total, i.currency)}`; } },
          { label: 'Reste dû', cls: 'right', cell: function (i) { return h`${lbl('Reste dû')}${i.status === 'prevue' ? h`<span class="faint">—</span>` : ui.money(S.due(i), i.currency)}`; } },
          { label: 'État', cell: function (i) { return ui.status('invoice', S.invoiceState(i)); } },
          { label: '', cls: 'tight', cell: function (i) { return ui.btn('Ouvrir', 'invoice.open', { id: i.id }, { sm: true }); } }
        ]
      }) })}</div>
      ${shared.length ? ui.card({ title: 'Part prise en charge par un financeur', sub: cur === 'XOF' ? 'par inscription, montants hors taxes' : 'par inscription', flush: true, body: ui.table({
        rows: shared, max: 60, rowAction: function (e) { return { action: 'po.emp', data: { id: e.id } }; },
        cols: [
          { label: 'Collaborateur', cls: 'po-full', cell: function (e) { return h`<div class="strong">${S.name('people', e.personId)}</div><div class="sub">${S.name('programmes', e.programmeId)}</div>`; } },
          { label: 'Prix', cls: 'right', cell: function (e) { return h`${lbl('Prix')}${ui.money(e.price, e.currency)}`; } },
          { label: 'Votre part', cls: 'right', cell: function (e) { return h`${lbl('Votre part')}${ui.money(TR.sum(e.funding, function (f) { return f.type === 'entreprise' ? f.amount : 0; }), e.currency)}`; } },
          { label: 'Financeur', cls: 'po-full', cell: function (e) { return h`${lbl('Financeur')}${e.funding.filter(function (f) { return f.type !== 'entreprise'; }).map(function (f) { return h`${ty(f.label)} ${ui.pill(R.meta('funding', f.type).short, 'thread', true)} `; })}`; } },
          { label: 'Part du financeur', cls: 'right', cell: function (e) { var t = TR.sum(e.funding, function (f) { return f.type !== 'entreprise' ? f.amount : 0; }); return h`${lbl('Part du financeur')}${ui.money(t, e.currency)} <span class="small muted">(${F.pct(e.price ? t / e.price : 0)})</span>`; } },
          { label: 'Déjà facturé au financeur', cls: 'right', cell: function (e) { return h`${lbl('Déjà facturé au financeur')}${ui.money((c.third[e.id] || {}).invoiced || 0, e.currency)}`; } }
        ],
        foot: h`<tr><td class="po-full">Total</td><td></td><td class="right">${lbl('Votre part')}${ui.money(tot.own, cur)}</td><td></td><td class="right">${lbl('Part des financeurs')}${ui.money(tot.third, cur)}</td><td class="right">${lbl('Déjà facturé')}${ui.money(tot.inv, cur)}</td></tr>`
      }) }) : ''}</div>`;
  }

  /* ---------- Nouvelle demande ---------- */
  function openSessions(comp) {
    var T = D.today(), abj = comp.siteId === 'ABJ';
    return TR.sortBy(TR.where('sessions', function (s) { return s.start > T && s.status !== 'annulee' && !s.intraCompanyId && (s.siteId === 'ABJ') === abj; }), function (s) { return s.start; });
  }
  function eRequest(c, v) {
    var comp = c.company, T = D.today(), sent = v.sent ? TR.get('opportunities', v.sent) : null, sessions = openSessions(comp), quotes = {}, periods = [];
    var contacts = (comp.contactIds || []).map(function (id) { return TR.get('people', id); }).filter(Boolean);
    for (var q = 1; q <= 4; q++) { var m = D.toDate(D.addMonths(D.monthStart(T), q * 3)); periods.push(['1er', '2e', '3e', '4e'][Math.floor(m.getMonth() / 3)] + ' trimestre ' + m.getFullYear()); }
    TR.all('quotes').forEach(function (x) { quotes[x.opportunityId] = x; });
    var opps = TR.sortBy(TR.where('opportunities', function (o) { return o.companyId === comp.id && R.oppOpenStages.indexOf(o.stage) !== -1; }), function (o) { return o.createdAt + o.id; }, true);
    var mesure = v.kind === 'mesure', form;
    if (sent) {
      var ss = sent.sessionId ? TR.get('sessions', sent.sessionId) : null;
      form = ui.card({ cls: 'card--accent', body: h`<div class="stack"><div class="po-ok">${ico('check')}<div><strong>Votre demande est enregistrée</strong><span>Référence <span class="mono po-ref">${sent.id}</span> · ${sent.ownerId ? S.name('staff', sent.ownerId) + ' vous recontacte sous deux jours ouvrés.' : 'un conseiller vous recontacte sous deux jours ouvrés.'}</span></div></div>
        ${ui.dl([['Formation', S.name('programmes', sent.programmeId)], ['Session', ss ? ss.label + ' · ' + S.name('sites', ss.siteId) + ' · ' + F.range(ss.start, ss.end) : 'Dates à convenir avec votre conseiller'], [ss ? 'Places demandées' : 'Participants', sent.seats], ['Montant estimatif', F.money(sent.amount, sent.currency) + (ss ? '' : ' (forfait, à préciser dans la proposition)')], sent.message ? ['Votre message', sent.message] : null])}
        <p class="small muted">Un accusé de réception vient de vous être envoyé. Vous suivez l’avancement de la demande dans la liste ci-dessous.</p>
        <div class="row row--wrap">${ui.btn('Faire une autre demande', 'po.req.again', null, { tone: 'primary', icon: 'plus' })}${copyBtn(sent.id, 'Copier la référence', 'Référence copiée')}</div></div>` });
    } else {
      form = ui.card({ title: mesure ? 'Un programme sur mesure pour vos équipes' : 'Des places sur une session à venir', body: h`<form data-submit="po.req" data-kind="${v.kind}" class="stack"><div class="form-grid">
        ${mesure ? h`${ui.field('Thème ou enjeu', ui.input('theme', '', { required: true, placeholder: 'Par exemple : faire grandir nos managers de proximité' }), null, 'span-2')}
          ${ui.field('Nombre de participants', ui.input('seats', 12, { type: 'number', min: 1, required: true }))}${ui.field('Période souhaitée', ui.select('period', periods, periods[0]))}
          ${ui.field('Lieu', ui.select('where', ['Dans vos locaux', 'Sur notre campus de ' + S.name('sites', comp.siteId), 'À distance, en classe virtuelle'], 'Dans vos locaux'), null, 'span-2')}`
          : h`${ui.field('Session', sessions.length ? ui.select('sessionId', sessions.map(function (s) { var i = S.sessionInfo(s); return { id: s.id, label: i.programme.title + ' — ' + S.name('sites', s.siteId) + ', ' + F.range(s.start, s.end) + ' (' + F.plural(i.free, 'place libre', 'places libres') + ', ' + F.money(s.price, s.currency) + ')' }; }), sessions[0].id) : h`<div class="callout callout--warn">Aucune session inter-entreprises n’est ouverte pour l’instant : demandez un programme sur mesure.</div>`, 'Sessions inter-entreprises ouvertes à l’inscription, prix par personne', 'span-2')}
          ${ui.field('Nombre de places', ui.input('seats', 2, { type: 'number', min: 1, required: true }))}${ui.field('Collaborateurs pressentis', ui.input('names', '', { placeholder: 'Facultatif : noms séparés par des virgules' }))}`}
        ${ui.field('Demandeur', contacts.length ? ui.select('contactId', contacts.map(function (p) { return { id: p.id, label: p.name + ' — ' + p.jobTitle }; }), contacts[0].id) : h`<span class="muted">Responsable formation de ${ty(comp.name)}</span>`, null, 'span-2')}
        ${ui.field('Précisions pour votre conseiller', ui.textarea('message', '', { placeholder: mesure ? 'Contexte, population concernée, résultats attendus…' : 'Contraintes de dates, financement envisagé, besoins particuliers…' }), null, 'span-2')}</div>
        <div class="row po-actions">${ui.btn('Envoyer la demande', null, null, { tone: 'primary', icon: 'send', submit: true, disabled: !mesure && !sessions.length })}</div></form>` });
    }
    return h`<div class="stack">${head('Nouvelle demande', 'Votre demande arrive directement chez votre conseiller, avec l’historique de ' + ty(comp.name) + ' : vous n’avez rien à ressaisir.')}
      <div class="grid grid--main"><div class="stack">${sent ? '' : h`<div>${ui.seg(PE, 'kind', [{ id: 'session', label: 'Places sur une session' }, { id: 'mesure', label: 'Programme sur mesure' }], v.kind)}</div>`}${form}</div>
      <div class="stack">${ui.card({ title: 'Vos demandes en cours', sub: opps.length ? String(opps.length) : null, flush: true, body: opps.length ? h`<div class="po-list">${opps.map(function (o) {
        var st = REQ_STAGES[o.stage], qt = quotes[o.id];
        return item({ icon: o.type === 'Intra' ? 'briefcase' : 'team', tone: o.id === v.sent ? 'accent' : null, title: S.name('programmes', o.programmeId), sub: h`<span class="mono">${o.id}</span> · ${F.date(o.createdAt)} · ${F.plural(o.seats, o.type === 'Intra' ? 'participant' : 'place')}`, side: h`${ui.pill(st[0], st[1])}${qt ? ui.btn('Voir le devis', 'quote.open', { id: qt.id }, { sm: true }) : ''}` });
      })}</div>` : ui.empty('Aucune demande en cours', 'Vos demandes apparaîtront ici avec leur avancement.') })}</div></div></div>`;
  }
  TR.onSubmit('po.req', function (v, d) {
    var comp = TR.get('companies', TR.db.ctx.entrepriseId), seats = Math.round(+v.seats || 0), mesure = d.kind === 'mesure', parts = [];
    if (seats < 1) return ui.toast('Indiquez un nombre de ' + (mesure ? 'participants' : 'places') + ' supérieur à zéro', { tone: 'bad' });
    if (mesure) {
      if (!String(v.theme || '').trim()) return ui.toast('Indiquez le thème ou l’enjeu du programme', { tone: 'bad' });
      parts = ['Thème : ' + String(v.theme).trim(), F.plural(seats, 'participant'), v.period, v.where];
    } else {
      var s = TR.get('sessions', v.sessionId), free = s ? S.sessionInfo(s).free : 0;
      if (!s) return ui.toast('Choisissez une session', { tone: 'bad' });
      if (seats > free) return ui.toast('Il ne reste que ' + F.plural(free, 'place') + ' sur cette session', { tone: 'bad', text: 'Réduisez le nombre de places, ou demandez un programme sur mesure pour un groupe complet.' });
      if (String(v.names || '').trim()) parts.push('Collaborateurs pressentis : ' + String(v.names).trim());
    }
    if (String(v.message || '').trim()) parts.push(String(v.message).trim());
    var opp = OP.request(comp.id, { kind: mesure ? 'mesure' : 'session', sessionId: v.sessionId, seats: seats, contactId: v.contactId, message: parts.join(' · ') });
    TR.vs(PE).sent = opp.id;
    ui.toast('Demande transmise à votre conseiller', { tone: 'good', text: 'Référence ' + opp.id + '.' });
  });
  TR.on('po.req.again', function () { TR.vs(PE).sent = null; });

  var E_TABS = [
    { id: 'synthese', label: 'Synthèse', icon: 'chart' },
    { id: 'collaborateurs', label: 'Collaborateurs', short: 'Équipe', icon: 'team' },
    { id: 'documents', label: 'Documents', icon: 'documents' },
    { id: 'factures', label: 'Factures', icon: 'facturation' },
    { id: 'demande', label: 'Nouvelle demande', short: 'Demande', icon: 'plus' }
  ];
  TR.route(PE, {
    title: 'Portail entreprise', space: 'entreprise',
    render: function () {
      var v = TR.vs(PE, { tab: 'synthese', q: '', st: '', doc: '', inv: '', kind: 'session', sent: null });
      var c = P.company(TR.db.ctx.entrepriseId);
      if (!c.company) return shell({ page: PE, kind: 'entreprise', label: 'Portail entreprise', selector: companySelect(), tabs: [E_TABS[0]], tab: 'synthese', body: ui.card({ body: ui.empty('Aucune entreprise à afficher', 'Choisissez une entreprise dans la liste « Voir le portail de… ».') }) });
      var n = { documents: c.toSign.length, factures: c.kpi.overdueN };
      var body = v.tab === 'collaborateurs' ? eStaff(c, v) : v.tab === 'documents' ? eDocs(c, v) : v.tab === 'factures' ? eInvoices(c, v) : v.tab === 'demande' ? eRequest(c, v) : eSummary(c);
      return shell({ page: PE, kind: 'entreprise', label: 'Portail entreprise', selector: companySelect(), tabs: E_TABS.map(function (t) { return { id: t.id, label: t.label, short: t.short, icon: t.icon, count: n[t.id] }; }), tab: v.tab, body: body });
    }
  });
})();
