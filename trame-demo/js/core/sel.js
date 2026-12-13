/* Trame — sélecteurs : toutes les lectures calculées (indicateurs, conflits, fil du dossier, conformité).
   Les écrans n'agrègent jamais eux-mêmes : ils passent par TR.sel pour que le même chiffre soit identique partout. */
(function () {
  'use strict';
  var TR = window.TR, D = TR.d, F = TR.fmt, R = TR.rules;
  var S = (TR.sel = {});

  /* ---------- Périmètre (site sélectionné dans la barre du haut) et devise d'affichage ---------- */
  S.siteId = function () { return (TR.db.ctx && TR.db.ctx.siteId) || 'all'; };
  S.inScope = function (o) { var s = S.siteId(); return s === 'all' || !o || o.siteId == null || o.siteId === s; };
  S.cur = function () { return S.siteId() === 'ABJ' ? 'XOF' : 'EUR'; };
  /* Convertit un montant vers la devise d'affichage (parité fixe euro / franc CFA). */
  S.conv = function (amount, from) {
    var to = S.cur();
    if (from === to) return amount;
    return to === 'EUR' ? amount / TR.XOF_PER_EUR : amount * TR.XOF_PER_EUR;
  };
  S.total = function (rows, amountFn) { return TR.sum(rows, function (r) { return S.conv(amountFn(r), r.currency); }); };

  /* ---------- Noms ---------- */
  S.name = function (table, id) { var o = TR.get(table, id); return o ? o.name || o.title || o.label || id : '—'; };
  S.person = function (id) { return TR.get('people', id); };
  S.programmeOf = function (o) { return TR.get('programmes', o.programmeId); };
  S.sessionLabel = function (s) { var p = TR.get('programmes', s.programmeId); return (p ? p.title : s.programmeId) + ' — ' + s.label; };
  S.roomLabel = function (id) { var r = TR.get('rooms', id); return r ? r.name : '—'; };

  /* ---------- Jour de référence ----------
     Le jour ouvert le plus proche qui porte des séances : la démo reste vivante un dimanche ou un jour férié. */
  S.focusDay = function () {
    var T = D.today(), days = {};
    TR.all('seances').forEach(function (x) { if (x.date >= T && S.inScope(TR.get('sessions', x.sessionId))) days[x.date] = 1; });
    var list = Object.keys(days).sort();
    return list.length ? list[0] : T;
  };

  /* ---------- Sessions ---------- */
  S.enrolmentsOf = function (sessionId) { return TR.where('enrolments', function (e) { return e.sessionId === sessionId; }); };
  S.seats = function (sessionId) { return TR.count('enrolments', function (e) { return e.sessionId === sessionId && R.holdsSeat(e); }); };
  S.sessionInfo = function (s) {
    var list = S.enrolmentsOf(s.id), seats = 0, pending = 0, revenue = 0;
    list.forEach(function (e) {
      if (R.holdsSeat(e)) { seats++; revenue += e.price; }
      else if (R.pendingStatuses.indexOf(e.status) !== -1) pending++;
    });
    var p = TR.get('programmes', s.programmeId);
    return {
      session: s, programme: p, site: TR.get('sites', s.siteId), enrolments: list, seats: seats, pending: pending, free: Math.max(0, s.capacity - seats),
      fill: s.capacity ? seats / s.capacity : 0, revenue: revenue, daysToStart: D.diff(s.start, D.today()),
      atRisk: (s.status === 'planifiee' || s.status === 'confirmee') && seats < s.minSize && D.diff(s.start, D.today()) <= 21,
      progress: s.daysTotal ? s.daysDone / s.daysTotal : 0
    };
  };
  S.seancesOf = function (sessionId) { return TR.sortBy(TR.where('seances', function (x) { return x.sessionId === sessionId; }), function (x) { return x.date + x.slot; }); };
  S.seancesOn = function (date) { return TR.sortBy(TR.where('seances', function (x) { return x.date === date && S.inScope(TR.get('sessions', x.sessionId)); }), function (x) { return x.slot + x.sessionId; }); };
  S.roster = function (seance) { // apprenants attendus à une séance
    return TR.where('enrolments', function (e) { return e.sessionId === seance.sessionId && (e.status === 'en_formation' || e.status === 'inscrit' || e.status === 'termine'); });
  };

  /* ---------- Conflits de planning (salle ou formateur réservé deux fois sur le même créneau) ---------- */
  S.conflicts = function (from, to) {
    var by = {}, out = [];
    TR.all('seances').forEach(function (x) {
      if (x.date < from || x.date > to) return;
      var k = x.date + '|' + x.slot;
      if (x.roomId !== 'VISIO' && x.roomId !== 'EXT') (by['salle|' + k + '|' + x.roomId] = by['salle|' + k + '|' + x.roomId] || []).push(x);
      (by['formateur|' + k + '|' + x.trainerId] = by['formateur|' + k + '|' + x.trainerId] || []).push(x);
    });
    Object.keys(by).sort().forEach(function (k) {
      var l = by[k], sessions = TR.uniq(l.map(function (x) { return x.sessionId; }));
      if (sessions.length < 2) return;
      var p = k.split('|');
      out.push({ kind: p[0], date: p[1], slot: p[2], resourceId: p[3], seances: l, label: p[0] === 'salle' ? S.roomLabel(p[3]) : S.name('trainers', p[3]) });
    });
    return out.filter(function (c) { return c.seances.some(function (x) { return S.inScope(TR.get('sessions', x.sessionId)); }); });
  };
  S.conflictIds = function (from, to) { var m = {}; S.conflicts(from, to).forEach(function (c) { c.seances.forEach(function (x) { m[x.id] = c.kind; }); }); return m; };

  /* ---------- Assiduité ---------- */
  S.attendanceOf = function (seanceId) { var m = {}; TR.all('attendance').forEach(function (a) { if (a.seanceId === seanceId) m[a.enrolmentId] = a; }); return m; };
  function attStats(rows) {
    var st = { total: rows.length, present: 0, retard: 0, excuse: 0, absent: 0 };
    rows.forEach(function (a) { st[a.status]++; });
    st.rate = st.total ? (st.present + st.retard) / st.total : null;
    return st;
  }
  S.attendanceStats = function (filter) { // filter : { sessionId } | { enrolmentId } | {}
    var seanceSession = null;
    if (filter && filter.sessionId) { seanceSession = {}; TR.all('seances').forEach(function (x) { if (x.sessionId === filter.sessionId) seanceSession[x.id] = 1; }); }
    return attStats(TR.where('attendance', function (a) {
      if (filter && filter.enrolmentId) return a.enrolmentId === filter.enrolmentId;
      if (seanceSession) return !!seanceSession[a.seanceId];
      return true;
    }));
  };
  S.hours = function (enrolment) { // heures réalisées (émargées) et prévues à ce jour pour une inscription
    var done = 0, planned = 0, T = D.today();
    var att = {};
    TR.all('attendance').forEach(function (a) { if (a.enrolmentId === enrolment.id) att[a.seanceId] = a; });
    TR.all('seances').forEach(function (x) {
      if (x.sessionId !== enrolment.sessionId || x.date > T) return;
      planned += x.hours;
      var a = att[x.id];
      if (a && (a.status === 'present' || a.status === 'retard')) done += x.hours;
    });
    return { done: done, planned: planned, rate: planned ? done / planned : null };
  };

  /* ---------- Satisfaction ---------- */
  S.satisfaction = function (filter) { // { sessionId } | { programmeId } | { trainerId } | {} — périmètre site appliqué sans filtre
    var rows = TR.where('evalResponses', function (r) {
      var s = TR.get('sessions', r.sessionId);
      if (!s) return false;
      if (filter && filter.sessionId) return r.sessionId === filter.sessionId;
      if (filter && filter.programmeId) return s.programmeId === filter.programmeId && S.inScope(s);
      if (filter && filter.trainerId) return s.trainerIds.indexOf(filter.trainerId) !== -1 && S.inScope(s);
      return S.inScope(s);
    });
    var prom = 0, det = 0;
    rows.forEach(function (r) { if (r.nps >= 9) prom++; else if (r.nps <= 6) det++; });
    return { n: rows.length, avg: TR.avg(rows, function (r) { return r.avg; }), nps: rows.length ? Math.round(((prom - det) / rows.length) * 100) : null, rows: rows };
  };
  S.responseRate = function (formId) {
    var f = TR.get('evalForms', formId), n = TR.count('evalResponses', function (r) { return r.formId === formId; });
    var expected = TR.count('enrolments', function (e) { return e.sessionId === f.sessionId && (e.status === 'termine' || e.status === 'en_formation'); });
    return { n: n, expected: expected, rate: expected ? n / expected : null };
  };

  /* ---------- Finance ---------- */
  S.invoiceState = function (inv) { return R.invoiceState(inv, D.today()); };
  S.due = function (inv) { return Math.max(0, inv.total - (inv.paid || 0)); };
  S.finance = function () {
    var T = D.today(), y = String(D.year(T)), o = { invoiced: 0, paid: 0, outstanding: 0, overdue: 0, overdueCount: 0, planned: 0, plannedNext30: 0, yearInvoiced: 0 };
    TR.all('invoices').forEach(function (i) {
      if (!S.inScope(i) || i.status === 'annulee') return;
      var total = S.conv(i.total, i.currency), paid = S.conv(i.paid || 0, i.currency);
      if (i.status === 'prevue') { o.planned += total; if (i.issueDate <= D.add(T, 30)) o.plannedNext30 += total; return; }
      o.invoiced += total; o.paid += paid; o.outstanding += total - paid;
      if (i.issueDate.slice(0, 4) === y) o.yearInvoiced += total;
      if (S.invoiceState(i) === 'en_retard') { o.overdue += total - paid; o.overdueCount++; }
    });
    return o;
  };
  S.aging = function () { // balance âgée des créances
    var T = D.today(), b = [{ id: 'non_echu', label: 'Non échu', amount: 0, n: 0 }, { id: 'j30', label: '1 à 30 jours', amount: 0, n: 0 }, { id: 'j60', label: '31 à 60 jours', amount: 0, n: 0 }, { id: 'j90', label: 'Plus de 60 jours', amount: 0, n: 0 }];
    TR.all('invoices').forEach(function (i) {
      if (!S.inScope(i) || i.status === 'prevue' || i.status === 'annulee') return;
      var due = S.due(i);
      if (due <= 0.005) return;
      var late = D.diff(T, i.dueDate), k = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : 3;
      b[k].amount += S.conv(due, i.currency); b[k].n++;
    });
    return b;
  };
  S.monthly = function (monthsBack, monthsAhead) { // facturé, encaissé et prévu par mois
    var T = D.today(), out = [], idx = {};
    for (var m = -monthsBack; m <= monthsAhead; m++) {
      var iso = D.addMonths(D.monthStart(T), m), key = iso.slice(0, 7);
      idx[key] = { key: key, label: TR.cal.MOIS[+key.slice(5) - 1], invoiced: 0, paid: 0, planned: 0, future: m > 0, current: m === 0 };
      out.push(idx[key]);
    }
    TR.all('invoices').forEach(function (i) {
      if (!S.inScope(i) || i.status === 'annulee') return;
      var b = idx[i.issueDate.slice(0, 7)];
      if (b) { if (i.status === 'prevue') b.planned += S.conv(i.total, i.currency); else b.invoiced += S.conv(i.total, i.currency); }
      (i.payments || []).forEach(function (p) { var pb = idx[p.date.slice(0, 7)]; if (pb) pb.paid += S.conv(p.amount, i.currency); });
    });
    return out;
  };

  /* ---------- Pipeline commercial ---------- */
  S.pipeline = function () {
    var by = {}, weighted = 0, open = 0, openAmount = 0;
    R.oppStages.forEach(function (st) { by[st.id] = { stage: st, list: [], amount: 0 }; });
    TR.all('opportunities').forEach(function (o) {
      if (!S.inScope(o)) return;
      var b = by[o.stage], amt = S.conv(o.amount, o.currency);
      b.list.push(o); b.amount += amt;
      if (R.oppOpenStages.indexOf(o.stage) !== -1) { weighted += amt * b.stage.prob; open++; openAmount += amt; }
    });
    var T = D.today(), won90 = 0, lost90 = 0;
    by.gagne.list.forEach(function (o) { if (D.diff(T, o.closeDate) <= 90) won90++; });
    by.perdu.list.forEach(function (o) { if (D.diff(T, o.closeDate) <= 90) lost90++; });
    return { by: by, weighted: weighted, open: open, openAmount: openAmount, winRate: won90 + lost90 ? won90 / (won90 + lost90) : null };
  };

  /* ---------- Tâches et alertes du jour ---------- */
  S.tasks = function (o) {
    return TR.sortBy(TR.where('tasks', function (t) { return !t.done && S.inScope(t) && (!o || !o.ownerId || t.ownerId === o.ownerId); }), function (t) { return t.dueDate; });
  };
  S.alerts = function () {
    var T = D.today(), out = [];
    S.conflicts(T, D.add(T, 21)).forEach(function (c) {
      out.push({ tone: 'bad', system: 'Scolarité', text: (c.kind === 'salle' ? 'Salle réservée deux fois : ' : 'Formateur planifié deux fois : ') + c.label, detail: F.date(c.date, 'long') + ', ' + R.slots[c.slot].label.toLowerCase(), page: 'planning' });
    });
    TR.all('sessions').forEach(function (s) {
      if (!S.inScope(s)) return;
      var i = S.sessionInfo(s);
      if (i.atRisk) out.push({ tone: 'warn', system: 'CRM', text: 'Seuil d’ouverture non atteint : ' + S.sessionLabel(s), detail: i.seats + ' inscrits pour un minimum de ' + s.minSize + ', démarrage ' + F.rel(s.start), page: 'session', id: s.id });
    });
    var incomplete = TR.where('enrolments', function (e) { var s = TR.get('sessions', e.sessionId); return S.inScope(e) && R.pendingStatuses.indexOf(e.status) !== -1 && s && D.diff(s.start, T) <= 21 && s.start >= T; });
    if (incomplete.length) out.push({ tone: 'warn', system: 'Scolarité', text: F.plural(incomplete.length, 'dossier incomplet', 'dossiers incomplets') + ' à moins de 21 jours du démarrage', detail: 'Pièces manquantes ou convention non signée', page: 'inscriptions' });
    var fin = S.finance();
    if (fin.overdueCount) out.push({ tone: 'bad', system: 'Finance', text: F.plural(fin.overdueCount, 'facture en retard', 'factures en retard') + ' de paiement', detail: F.money(fin.overdue, S.cur()) + ' à recouvrer', page: 'facturation' });
    var expiring = TR.where('trainers', function (t) { return t.docs.attestationSociale && D.diff(t.docs.attestationSociale, T) <= 30 && (S.siteId() === 'all' || t.siteIds.indexOf(S.siteId()) !== -1); });
    if (expiring.length) out.push({ tone: 'warn', system: 'Qualité', text: F.plural(expiring.length, 'attestation de vigilance', 'attestations de vigilance') + ' de prestataire à renouveler', detail: 'Échue ou à échéance sous 30 jours', page: 'formateurs' });
    var open = TR.count('complaints', function (c) { return c.status !== 'close'; });
    if (open) out.push({ tone: 'warn', system: 'Qualité', text: F.plural(open, 'réclamation ouverte', 'réclamations ouvertes'), detail: 'À traiter dans le délai cible de 5 jours ouvrés', page: 'qualite' });
    return out;
  };

  /* ---------- Le fil : chronologie unifiée d'un dossier ----------
     filter : { personId } | { enrolmentId } | { companyId } | { sessionId } | { opportunityId } | {} (toute l'activité récente)
     Chaque événement : { at, system, text, detail, auto, live, link } — trié du plus récent au plus ancien. */
  S.thread = function (filter, o) {
    filter = filter || {};
    var ev = [], T = D.today(), now = D.now();
    var enrols = TR.where('enrolments', function (e) {
      if (filter.enrolmentId) return e.id === filter.enrolmentId;
      if (filter.personId) return e.personId === filter.personId;
      if (filter.companyId) return e.companyId === filter.companyId;
      if (filter.sessionId) return e.sessionId === filter.sessionId;
      if (filter.opportunityId) return e.opportunityId === filter.opportunityId;
      return false;
    });
    var enrolIds = {}, personIds = {}, multi = !!(filter.companyId || filter.sessionId);
    enrols.forEach(function (e) { enrolIds[e.id] = e; personIds[e.personId] = 1; });
    if (filter.personId) personIds[filter.personId] = 1;
    function who(e) { return multi ? S.name('people', e.personId) + ' : ' : ''; }
    function push(at, system, text, x) { if (!at || at > now) return; var e = { at: at, system: system, text: text }; for (var k in x || {}) e[k] = x[k]; ev.push(e); }

    // CRM : contact et opportunités
    if (filter.personId) { var p = TR.get('people', filter.personId); if (p) push(p.createdAt, 'CRM', 'Contact créé', { detail: 'Origine : ' + p.source }); }
    var oppIds = {};
    TR.all('opportunities').forEach(function (op) {
      var hit = filter.opportunityId ? op.id === filter.opportunityId : filter.companyId ? op.companyId === filter.companyId : filter.personId ? op.personId === filter.personId : false;
      if (!hit) enrols.forEach(function (e) { if (e.opportunityId === op.id) hit = true; });
      if (!hit) return;
      oppIds[op.id] = 1;
      push(op.createdAt, 'CRM', 'Opportunité ouverte : ' + op.title, { detail: op.source + ', ' + F.plural(op.seats, 'place'), link: ['opportunite', op.id, op.id] });
      if (op.stage === 'gagne') push(op.closeDate, 'CRM', 'Opportunité gagnée', { detail: F.money(op.amount, op.currency) });
      if (op.stage === 'perdu') push(op.closeDate, 'CRM', 'Opportunité perdue', { detail: op.lostReason });
    });
    TR.all('quotes').forEach(function (q) { if (oppIds[q.opportunityId]) push(q.date, 'CRM', 'Devis ' + q.id + ' envoyé', { detail: F.money(q.amount, q.currency) }); });

    // Scolarité : inscription, documents, comptes, assiduité, résultats
    enrols.forEach(function (e) {
      var s = TR.get('sessions', e.sessionId), pr = TR.get('programmes', e.programmeId);
      push(e.createdAt, 'Scolarité', who(e) + 'Pré-inscription à ' + pr.title, { detail: s.id + ', ' + R.meta('funding', e.funding[0].type).short + (e.funding.length > 1 ? ' + ' + R.meta('funding', e.funding[1].type).short : ''), link: multi ? ['dossier', e.id, 'Dossier'] : null });
      if (e.validatedAt) {
        push(e.validatedAt + 'T23:00', 'Scolarité', who(e) + 'Inscription validée', { detail: 'Dossier complet' });
        push(e.validatedAt + 'T23:01', 'Automatisation', who(e) + 'Compte Microsoft 365 créé, inscription au cours ' + pr.lmsCourse + ' sur Moodle, dossier documentaire ouvert', { auto: true });
      }
      if (e.status === 'abandon') push(TR.d.add(s.start, 20), 'Scolarité', who(e) + 'Abandon en cours de formation', {});
      if (!multi) {
        var h = S.hours(e);
        if (h.planned) push(T, 'Scolarité', 'Assiduité à ce jour : ' + F.hours(h.done) + ' réalisées sur ' + F.hours(h.planned) + ' prévues', { detail: F.pct(h.rate) });
        TR.all('attendance').forEach(function (a) {
          if (a.enrolmentId !== e.id || a.status !== 'absent') return;
          var sc = TR.get('seances', a.seanceId);
          if (sc) push(sc.date + 'T' + sc.end, 'Scolarité', 'Absence non justifiée à la séance « ' + sc.title + ' »', { detail: 'Financeur et apprenant informés', auto: true });
        });
      }
      if (e.result) push(TR.d.add(s.end, 15), 'Pédagogie', who(e) + (e.result === 'valide' ? 'Certification validée par le jury' + (e.mention && e.mention !== 'Sans mention' ? ', mention ' + e.mention : '') : 'Ajourné par le jury'), {});
    });
    TR.all('documents').forEach(function (d) {
      if (!enrolIds[d.enrolmentId]) return;
      var e = enrolIds[d.enrolmentId], label = R.docTypes[d.type];
      if (d.signedAt) push(d.signedAt, 'Scolarité', who(e) + label + ' signé électroniquement', { detail: d.signedBy, link: ['document', d.id, 'Voir'] });
      else if (d.status === 'a_signer') push(d.createdAt + 'T10:00', 'Scolarité', who(e) + label + ' envoyé pour signature', { link: ['document', d.id, 'Voir'] });
      else push(d.createdAt + 'T08:00', d.type === 'convocation' ? 'Automatisation' : 'Scolarité', who(e) + label + ' généré et envoyé', { auto: d.type !== 'convention' && d.type !== 'contrat', link: multi ? null : ['document', d.id, 'Voir'] });
    });
    TR.all('evalResponses').forEach(function (r) { if (enrolIds[r.enrolmentId]) push(r.at + 'T12:00', 'Qualité', who(enrolIds[r.enrolmentId]) + 'Évaluation reçue : ' + F.dec(r.avg) + ' sur 5', { detail: r.comment || null }); });
    TR.all('certificates').forEach(function (c) { if (enrolIds[c.enrolmentId]) push(c.issuedAt + 'T09:00', 'Scolarité', who(enrolIds[c.enrolmentId]) + c.title + ' délivré', { detail: 'Code de vérification ' + c.code }); });

    // Finance
    TR.all('invoices').forEach(function (i) {
      var hit = filter.sessionId ? i.sessionId === filter.sessionId : filter.companyId ? i.companyId === filter.companyId : i.lines.some(function (l) { return enrolIds[l.enrolmentId]; });
      if (!hit || i.status === 'prevue') return;
      push(i.issueDate + 'T09:00', 'Finance', 'Facture ' + i.id + ' émise à ' + i.payerLabel, { detail: F.money(i.total, i.currency), link: ['facture', i.id, 'Voir'] });
      (i.payments || []).forEach(function (pm) { push(pm.date + 'T14:00', 'Finance', 'Paiement reçu sur ' + i.id, { detail: F.money(pm.amount, i.currency) + ', ' + pm.method }); });
      if (i.reminders && S.invoiceState(i) === 'en_retard') push(D.add(i.dueDate, 7) + 'T07:30', 'Automatisation', 'Relance de paiement envoyée pour ' + i.id, { auto: true, detail: 'Relance n° ' + i.reminders });
    });

    // Événements saisis en direct pendant la démonstration
    TR.all('events').forEach(function (x) {
      var hit = !filter.personId && !filter.enrolmentId && !filter.companyId && !filter.sessionId && !filter.opportunityId;
      if (filter.enrolmentId && x.enrolmentId === filter.enrolmentId) hit = true;
      if (filter.personId && (x.personId === filter.personId || (x.enrolmentId && enrolIds[x.enrolmentId]))) hit = true;
      if (filter.companyId && (x.companyId === filter.companyId || (x.enrolmentId && enrolIds[x.enrolmentId]))) hit = true;
      if (filter.sessionId && x.sessionId === filter.sessionId) hit = true;
      if (filter.opportunityId && x.opportunityId === filter.opportunityId) hit = true;
      if (hit) ev.push({ at: x.at, system: x.system, text: x.text, detail: x.detail, auto: x.auto, live: true, actor: x.actor });
    });
    ev = TR.sortBy(ev, function (e) { return e.at.length === 10 ? e.at + 'T00:00' : e.at; }, true);
    return o && o.max ? ev.slice(0, o.max) : ev;
  };

  /* Activité récente de la plateforme : saisies en direct et exécutions d'automatisations, du plus récent au plus ancien. */
  S.recent = function (max) {
    var ev = TR.all('events').map(function (x) { return { at: x.at, system: x.system, text: x.text, detail: x.detail, auto: x.auto, live: true, actor: x.actor }; });
    TR.all('automationRuns').forEach(function (r) { if (!r.live) ev.push({ at: r.at, system: 'Automatisation', text: S.name('automations', r.ruleId), detail: r.subject, auto: true }); });
    return TR.sortBy(ev, function (e) { return e.at; }, true).slice(0, max || 10);
  };

  /* ---------- Conformité Qualiopi : état calculé à partir des données, indicateur par indicateur ----------
     Renvoie [{ n, criterion, label, scope, status: 'conforme' | 'a_surveiller' | 'ecart' | 'na', metric, evidence }] */
  S.qualiopi = function () {
    var progs = TR.all('programmes'), enrols = TR.all('enrolments'), T = D.today();
    var active = enrols.filter(function (e) { return R.holdsSeat(e); });
    function pctOf(list, fn) { return list.length ? list.filter(fn).length / list.length : 1; }
    function grade(x, ok, warn) { return x >= ok ? 'conforme' : x >= warn ? 'a_surveiller' : 'ecart'; }
    var sat = S.satisfaction({}), forms = TR.all('evalForms').filter(function (f) { return f.status === 'clos'; });
    var rr = TR.avg(forms.filter(function (f) { return f.kind === 'chaud'; }), function (f) { return S.responseRate(f.id).rate || 0; }) || 0;
    var att = S.attendanceStats({}), trainers = TR.all('trainers');
    var certProgs = progs.filter(function (p) { return p.family === 'Diplômant' || p.family === 'Certifiant'; });
    var finished = enrols.filter(function (e) { return e.status === 'termine' && e.result; });
    var pass = pctOf(finished, function (e) { return e.result === 'valide'; });
    var complaints = TR.all('complaints'), actions = TR.all('actions');
    var openLate = complaints.filter(function (c) { return c.status !== 'close' && D.diff(T, c.date) > 7; }).length;
    var subs = trainers.filter(function (t) { return t.status === 'Prestataire'; });
    var subsOk = pctOf(subs, function (t) { return t.docs.attestationSociale && t.docs.attestationSociale >= T; });
    var small = 0, checked = 0;
    TR.all('seances').forEach(function (x) { if (x.date < T || x.date > D.add(T, 30)) return; var r = TR.get('rooms', x.roomId); if (!r || r.virtual || r.external) return; checked++; if (r.capacity < S.seats(x.sessionId)) small++; });
    var conv = TR.all('documents').filter(function (d) { return d.type === 'convocation'; }).length;
    var acc = enrols.filter(function (e) { return e.accessibility; });
    var E = {
      1: [pctOf(progs, function (p) { return p.objectives.length && p.prerequisites && p.audience && p.priceEUR; }), 1, 0.9, 'fiches programme complètes (objectifs, prérequis, public, durée, tarif)'],
      2: [sat.n ? 1 : 0, 1, 0.5, F.num(sat.n) + ' évaluations consolidées, satisfaction moyenne ' + (sat.avg ? F.dec(sat.avg) + ' sur 5' : '—')],
      3: [finished.length ? 1 : 0.5, 1, 0.5, 'taux de réussite aux certifications : ' + F.pct(pass) + ' sur ' + finished.length + ' candidats'],
      4: [pctOf(active, function (e) { return e.pieces.positionnement; }), 0.95, 0.85, 'dossiers avec analyse du besoin et positionnement'],
      5: [pctOf(progs, function (p) { return p.objectives.length >= 2; }), 1, 0.9, 'programmes avec objectifs opérationnels évaluables'],
      6: [pctOf(progs, function (p) { return p.modules.length >= 2 && p.modality; }), 1, 0.9, 'programmes avec contenus et modalités décrits'],
      7: [pctOf(certProgs, function (p) { return !!p.level; }), 1, 0.9, 'parcours certifiants rattachés à un référentiel'],
      8: [pctOf(active, function (e) { return e.pieces.positionnement; }), 0.95, 0.85, 'tests de positionnement réalisés à l’entrée'],
      9: [conv ? 1 : 0, 1, 0.5, F.num(conv) + ' convocations envoyées avec programme, horaires et règlement intérieur'],
      10: [acc.length ? 1 : 0.9, 1, 0.8, F.num(acc.length) + ' parcours adaptés suivis (aménagements enregistrés au dossier)'],
      11: [pctOf(enrols.filter(function (e) { return e.status === 'termine'; }), function (e) { return TR.find('certificates', function (c) { return c.enrolmentId === e.id; }) || e.result === 'ajourne'; }), 0.98, 0.9, 'fins de parcours avec évaluation des acquis et attestation'],
      12: [att.rate || 0, 0.9, 0.82, 'taux d’assiduité ' + F.pct(att.rate) + ', absences signalées automatiquement'],
      16: [pctOf(certProgs, function (p) { return !!p.level; }), 1, 0.9, 'modalités de présentation à la certification communiquées'],
      17: [checked ? 1 - small / checked : 1, 0.98, 0.9, small ? F.plural(small, 'séance planifiée', 'séances planifiées') + ' dans une salle trop petite sur les 30 prochains jours' : 'toutes les salles planifiées correspondent aux effectifs'],
      18: [pctOf(trainers, function (t) { return t.docs.contrat === 'signé'; }), 0.95, 0.8, 'intervenants avec contrat signé et planning partagé'],
      19: [pctOf(progs, function (p) { return !!p.lmsCourse; }), 1, 0.9, 'programmes reliés à un espace de cours Moodle'],
      21: [pctOf(trainers, function (t) { return t.docs.cv && t.docs.diplomes; }), 0.95, 0.85, 'intervenants avec CV et justificatifs de qualification'],
      22: [0.9, 1, 0.8, 'plan de développement des compétences : à documenter pour l’année en cours'],
      23: [1, 1, 0.5, 'veille réglementaire tenue (dernière note : réforme de la facturation électronique)'],
      24: [1, 1, 0.5, 'veille métiers et compétences tenue par les responsables de programme'],
      25: [1, 1, 0.5, 'veille pédagogique et technologique tenue'],
      26: [acc.length ? 1 : 0.9, 1, 0.8, 'référente handicap désignée, ' + F.plural(acc.length, 'demande d’aménagement', 'demandes d’aménagement') + ' suivie' + (acc.length > 1 ? 's' : '')],
      27: [subsOk, 0.95, 0.8, 'prestataires avec attestation de vigilance valide'],
      30: [rr, 0.7, 0.5, 'taux de réponse aux évaluations à chaud : ' + F.pct(rr)],
      31: [openLate ? (openLate > 2 ? 0.4 : 0.7) : 1, 1, 0.6, F.plural(complaints.length, 'réclamation enregistrée', 'réclamations enregistrées') + ', ' + openLate + ' ouverte' + (openLate > 1 ? 's' : '') + ' depuis plus de 7 jours'],
      32: [pctOf(actions, function (a) { return a.status !== 'a_faire' || a.dueDate >= T; }), 0.95, 0.7, F.plural(actions.length, 'action d’amélioration', 'actions d’amélioration') + ', dont ' + actions.filter(function (a) { return a.status === 'termine'; }).length + ' terminées']
    };
    var out = [];
    R.qualiopi.forEach(function (c) {
      c.indicators.forEach(function (i) {
        var e = E[i.n], na = i.scope === 'alternance' || i.scope === 'cfa';
        out.push({
          n: i.n, criterion: c.n, criterionTitle: c.title, label: i.label, scope: i.scope,
          status: na ? 'na' : e ? grade(e[0], e[1], e[2]) : 'a_surveiller',
          metric: na || !e ? null : e[0], evidence: na ? 'Non applicable : pas d’apprentissage ni d’alternance dans le périmètre' : e ? e[3] : 'Preuves à rattacher',
          complaints: complaints.filter(function (x) { return x.indicator === i.n; }).length, actions: actions.filter(function (x) { return x.indicator === i.n && x.status !== 'termine'; }).length
        });
      });
    });
    return out;
  };
  S.qualiopiScore = function () {
    var q = S.qualiopi().filter(function (i) { return i.status !== 'na'; });
    return { total: q.length, conforme: q.filter(function (i) { return i.status === 'conforme'; }).length, surveiller: q.filter(function (i) { return i.status === 'a_surveiller'; }).length, ecart: q.filter(function (i) { return i.status === 'ecart'; }).length };
  };

  /* ---------- Recherche globale ---------- */
  S.search = function (q) {
    if (!q || q.length < 2) return [];
    var out = [];
    function scan(table, group, page, textFn, subFn, max) {
      var n = 0, rows = TR.all(table);
      for (var i = 0; i < rows.length && n < (max || 5); i++) if (TR.match(textFn(rows[i]), q)) { out.push({ group: group, page: page, id: rows[i].id, label: textFn(rows[i]).split(' | ')[0], sub: subFn(rows[i]) }); n++; }
    }
    scan('people', 'Personnes', 'contact', function (p) { return p.name + ' | ' + p.email; }, function (p) { return p.jobTitle + (p.companyId ? ', ' + S.name('companies', p.companyId) : ''); }, 6);
    scan('companies', 'Entreprises', 'compte', function (c) { return c.name; }, function (c) { return c.sector + ', ' + c.city; });
    scan('sessions', 'Sessions', 'session', function (s) { return S.sessionLabel(s) + ' | ' + s.id; }, function (s) { return s.id + ', ' + F.range(s.start, s.end); });
    scan('programmes', 'Programmes', 'programme', function (p) { return p.title + ' | ' + p.id; }, function (p) { return p.family + ', ' + p.domain; }, 4);
    scan('invoices', 'Factures', 'facture', function (i) { return i.id + ' | ' + i.payerLabel; }, function (i) { return i.payerLabel + ', ' + F.money(i.total, i.currency); }, 4);
    scan('trainers', 'Formateurs', 'formateur', function (t) { return t.name; }, function (t) { return t.expertise.join(', '); }, 4);
    return out;
  };
})();
