/* Trame — opérations métier et moteur d'automatisation.
   Toute écriture passe par TR.ops : une opération met à jour les données, inscrit un événement au fil du dossier
   et, si besoin, déclenche les règles d'automatisation (TR.auto.emit). C'est ce moteur qui remplace les flux
   dispersés entre les anciens outils : désactiver une règle dans l'écran « Automatisations » suspend réellement la chaîne. */
(function () {
  'use strict';
  var TR = window.TR, D = TR.d, F = TR.fmt, R = TR.rules;
  var O = (TR.ops = {});
  var tick = 0;

  function stamp() { // horodatage à la seconde, ordonné même pour deux événements simultanés
    var d = new Date(), p = function (n) { return n < 10 ? '0' + n : '' + n; };
    tick = (tick + 1) % 1000;
    return D.toIso(d) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.' + ('00' + tick).slice(-3);
  }
  O.stamp = stamp;

  var ACTORS = { direction: 'S-01', conseiller: 'S-03', gestionnaire: 'S-08', finance: 'S-12', qualite: 'S-14' };
  O.actor = function () {
    var c = TR.db.ctx;
    if (c.space === 'apprenant') return TR.sel.name('people', c.apprenantId);
    if (c.space === 'formateur') return TR.sel.name('trainers', c.formateurId);
    if (c.space === 'entreprise') return TR.sel.name('companies', c.entrepriseId);
    if (c.space === 'site') return 'Visiteur du site';
    var s = TR.get('staff', ACTORS[c.role] || 'S-01');
    return s ? s.name : 'Équipe';
  };
  O.actorId = function () { return ACTORS[TR.db.ctx.role] || 'S-01'; };

  /* Inscrit un événement au fil. refs : { personId, companyId, enrolmentId, sessionId, opportunityId, invoiceId } */
  O.log = function (system, text, refs, x) {
    var e = { id: TR.nextId('EVT-', 5), at: stamp(), system: system, text: text, actor: x && x.auto ? null : O.actor() };
    for (var k in refs || {}) e[k] = refs[k];
    for (var j in x || {}) e[j] = x[j];
    return TR.insert('events', e);
  };
  /* Trace d'un e-mail (consultable dans l'écran Documents, onglet « E-mails envoyés »). */
  O.mail = function (to, subject, body, refs) {
    var m = { id: TR.nextId('MSG-', 5), at: stamp(), to: to, subject: subject, body: body || '' };
    for (var k in refs || {}) m[k] = refs[k];
    return TR.insert('outbox', m);
  };

  /* =====================================================================================
     Moteur d'automatisation
     ===================================================================================== */
  var A = (TR.auto = { handlers: {}, guards: {}, quiet: 0 });
  A.guards['eval.submitted'] = function (ctx) { return ctx.avg < 3; };
  /* Déclenche les règles actives abonnées à un événement. ctx porte le sujet (libellé) et les objets concernés. */
  A.emit = function (trigger, ctx) {
    var done = [];
    TR.all('automations').forEach(function (rule) {
      if (rule.trigger !== trigger || !rule.enabled) return;
      if (A.guards[trigger] && !A.guards[trigger](ctx)) return;
      var steps = rule.actions.map(function (a) {
        var st = { label: a.label, system: a.system, status: 'ok', detail: '' };
        try {
          var r = A.handlers[a.op] ? A.handlers[a.op](ctx, a) : '';
          if (r === false) st.status = 'ignoré'; else st.detail = r || '';
        } catch (err) { st.status = 'erreur'; st.detail = String(err && err.message ? err.message : err); }
        return st;
      });
      var run = TR.insert('automationRuns', { id: TR.nextId('RUN-', 5), ruleId: rule.id, at: stamp(), subject: ctx.subject || '', steps: steps, durationMs: 400 + steps.length * 310, live: true });
      rule.runs = (rule.runs || 0) + 1; rule.lastRun = run.at;
      done.push(run);
      if (!A.quiet && TR.ui) TR.ui.toast('Automatisation : ' + rule.name, { steps: steps.filter(function (s) { return s.status === 'ok'; }).map(function (s) { return s.label + (s.detail ? ' — ' + s.detail : ''); }), link: ['automatisations', null, 'Voir le journal'] });
    });
    TR.touch();
    return done;
  };
  function H(op, fn) { A.handlers[op] = fn; }

  /* =====================================================================================
     CRM
     ===================================================================================== */
  O.person = {
    /* Retrouve un contact par e-mail ou le crée. Renvoie { person, created }. */
    upsert: function (f) {
      var email = TR.norm(f.email || ''), p = email ? TR.find('people', function (x) { return TR.norm(x.email) === email; }) : null;
      if (p) return { person: p, created: false };
      var name = (f.firstName || '').trim() + ' ' + (f.lastName || '').trim();
      p = TR.insert('people', {
        id: TR.nextId('P-', 4), firstName: (f.firstName || '').trim(), lastName: (f.lastName || '').trim(), name: name.trim() || f.email, email: f.email || '', phone: f.phone || '',
        city: f.city || '', country: f.siteId === 'ABJ' ? "Côte d’Ivoire" : 'France', jobTitle: f.jobTitle || '', companyId: f.companyId || null, kinds: f.kinds || ['prospect'],
        createdAt: D.today(), source: f.source || 'Appel entrant', siteId: f.siteId || 'PAR', m365: null, moodle: false, consent: f.consent !== false
      });
      return { person: p, created: true };
    }
  };
  O.company = {
    upsert: function (name, siteId) {
      var c = TR.find('companies', function (x) { return TR.norm(x.name) === TR.norm(name); });
      if (c) return c;
      return TR.insert('companies', { id: TR.nextId('C-', 3), name: name.trim(), sector: 'À qualifier', size: 'À qualifier', city: '', country: siteId === 'ABJ' ? "Côte d’Ivoire" : 'France', siteId: siteId || 'PAR', opco: null, frameworkAgreement: false, ownerId: null, type: 'prospect', createdAt: D.today(), employees: null, contactIds: [] });
    }
  };

  O.lead = {
    /* Formulaire du site web ou saisie manuelle. f : { firstName, lastName, email, phone, companyName, programmeId, sessionId, seats, message, siteId, source } */
    create: function (f) {
      var prog = TR.get('programmes', f.programmeId), siteId = f.siteId || 'PAR';
      var session = f.sessionId ? TR.get('sessions', f.sessionId) : TR.sortBy(TR.where('sessions', function (s) { return s.programmeId === f.programmeId && s.start > D.today() && !s.intraCompanyId && (s.siteId === siteId); }), function (s) { return s.start; })[0]
        || TR.sortBy(TR.where('sessions', function (s) { return s.programmeId === f.programmeId && s.start > D.today() && !s.intraCompanyId; }), function (s) { return s.start; })[0];
      if (session) siteId = session.siteId;
      var company = f.companyName ? O.company.upsert(f.companyName, siteId) : null;
      var up = O.person.upsert({ firstName: f.firstName, lastName: f.lastName, email: f.email, phone: f.phone, jobTitle: f.jobTitle, companyId: company ? company.id : null, siteId: siteId, source: f.source || 'Site web', consent: f.consent });
      var person = up.person, seats = Math.max(1, +f.seats || 1);
      if (company && company.contactIds.indexOf(person.id) === -1) company.contactIds.push(person.id);
      var cur = session ? session.currency : siteId === 'ABJ' ? 'XOF' : 'EUR';
      var unit = session ? session.price : cur === 'XOF' ? prog.priceXOF || F.fromEur(prog.priceEUR * 0.7, 'XOF') : prog.priceEUR;
      var opp = TR.insert('opportunities', {
        id: TR.nextId('OPP-', 4), title: prog.title + (company ? ' — ' + company.name : ''), personId: person.id, companyId: company ? company.id : null, programmeId: prog.id, sessionId: session ? session.id : null, siteId: siteId,
        ownerId: null, stage: 'nouveau', amount: prog.family === 'Sur mesure' ? unit : unit * seats, currency: cur, seats: seats, source: f.source || 'Site web', createdAt: D.today(), closeDate: D.add(D.today(), 30),
        type: company ? 'B2B' : 'B2C', nextStep: 'Premier appel de qualification', nextStepDate: D.addWorkdays(D.today(), 2), lostReason: null, message: f.message || ''
      });
      O.log('CRM', 'Demande reçue : ' + prog.title, { personId: person.id, companyId: opp.companyId, opportunityId: opp.id }, { detail: (f.source || 'Site web') + (f.message ? ' — « ' + f.message + ' »' : '') });
      A.emit('lead.created', { subject: person.name + ' · ' + prog.title, person: person, personCreated: up.created, opportunity: opp, programme: prog });
      return opp;
    }
  };
  H('crm.dedupe', function (c) { return c.personCreated ? 'nouveau contact créé' : 'contact existant retrouvé, pas de doublon'; });
  H('crm.assign', function (c) {
    var advisers = TR.where('staff', function (s) { return s.role === 'Conseiller formation' && s.siteId === c.opportunity.siteId; });
    if (!advisers.length) advisers = TR.where('staff', function (s) { return s.role === 'Conseiller formation'; });
    var load = function (s) { return TR.count('opportunities', function (o) { return o.ownerId === s.id && R.oppOpenStages.indexOf(o.stage) !== -1; }); };
    var owner = TR.sortBy(advisers, load)[0];
    c.opportunity.ownerId = owner.id;
    return 'attribuée à ' + owner.name;
  });
  H('mail.send', function (c) {
    O.mail(c.person.email, 'Votre demande concernant « ' + c.programme.title + ' »', 'Bonjour ' + c.person.firstName + ',\n\nNous avons bien reçu votre demande. Vous trouverez ci-joint la brochure du programme. Un conseiller vous rappellera sous deux jours ouvrés.\n\nBien cordialement,\nL’équipe ' + TR.db.settings.tenantName, { personId: c.person.id });
    return 'envoyé à ' + c.person.email;
  });
  H('task.create', function (c) {
    var t = { id: TR.nextId('TSK-', 4), done: false };
    if (c.opportunity) { t.title = 'Rappeler ' + c.person.name + ' — ' + c.programme.title; t.dueDate = D.addWorkdays(D.today(), 2); t.ownerId = c.opportunity.ownerId || 'S-03'; t.kind = 'Commercial'; t.refType = 'opportunities'; t.refId = c.opportunity.id; t.siteId = c.opportunity.siteId; }
    else if (c.invoice) { if (c.invoice.reminders < 3) return false; t.title = 'Appeler le payeur — facture ' + c.invoice.id; t.dueDate = D.addWorkdays(D.today(), 1); t.ownerId = 'S-12'; t.kind = 'Finance'; t.refType = 'invoices'; t.refId = c.invoice.id; t.siteId = c.invoice.siteId; }
    else if (c.session) { t.title = 'Relancer les opportunités ouvertes — ' + TR.sel.sessionLabel(c.session); t.dueDate = D.addWorkdays(D.today(), 1); t.ownerId = 'S-03'; t.kind = 'Commercial'; t.refType = 'sessions'; t.refId = c.session.id; t.siteId = c.session.siteId; }
    else return false;
    TR.insert('tasks', t);
    return 'échéance ' + F.date(t.dueDate, 'court');
  });

  O.opp = {
    move: function (id, stage, x) {
      var o = TR.get('opportunities', id);
      if (!o || o.stage === stage) return o;
      var from = o.stage;
      TR.update('opportunities', id, { stage: stage, lostReason: stage === 'perdu' ? (x && x.lostReason) || 'Sans réponse' : null, closeDate: stage === 'gagne' || stage === 'perdu' ? D.today() : o.closeDate });
      O.log('CRM', 'Opportunité passée de « ' + R.label('opp', from) + ' » à « ' + R.label('opp', stage) + ' »', { personId: o.personId, companyId: o.companyId, opportunityId: o.id }, { detail: stage === 'perdu' ? o.lostReason : null });
      if (stage === 'proposition' && !TR.find('quotes', function (q) { return q.opportunityId === id; })) O.opp.quote(id);
      if (stage === 'perdu' || stage === 'gagne') TR.where('tasks', function (t) { return t.refType === 'opportunities' && t.refId === id && !t.done; }).forEach(function (t) { t.done = true; });
      return o;
    },
    update: function (id, patch) { return TR.update('opportunities', id, patch); },
    quote: function (id) {
      var o = TR.get('opportunities', id), T = D.today();
      var q = TR.insert('quotes', { id: TR.nextId('DEV-' + D.year(T) + '-', 4), opportunityId: id, date: T, validUntil: D.add(T, 30), amount: o.amount, currency: o.currency, seats: o.seats, status: 'envoye' });
      var p = TR.get('people', o.personId);
      O.mail(p.email, 'Votre devis ' + q.id, 'Bonjour ' + p.firstName + ',\n\nVeuillez trouver votre devis ' + q.id + ' d’un montant de ' + F.money(q.amount, q.currency) + ', valable jusqu’au ' + F.date(q.validUntil) + '.', { personId: p.id, opportunityId: id });
      O.log('CRM', 'Devis ' + q.id + ' généré et envoyé', { personId: o.personId, companyId: o.companyId, opportunityId: id }, { detail: F.money(q.amount, q.currency) });
      return q;
    },
    /* Gagne l'opportunité et ouvre les dossiers d'inscription. participants : [{ firstName, lastName, email }] (B2B) ;
       sans liste, le contact de l'opportunité est inscrit. Renvoie les inscriptions créées. */
    win: function (id, participants) {
      var o = TR.get('opportunities', id), created = [];
      if (!o.sessionId) return created;
      var s = TR.get('sessions', o.sessionId), unit = Math.round(o.amount / Math.max(1, o.seats));
      var list = participants && participants.length ? participants : [null];
      list.forEach(function (pt) {
        var person = pt ? O.person.upsert({ firstName: pt.firstName, lastName: pt.lastName, email: pt.email, companyId: o.companyId, siteId: s.siteId, source: o.source, kinds: ['apprenant'] }).person : TR.get('people', o.personId);
        var comp = o.companyId ? TR.get('companies', o.companyId) : null;
        var funding = comp ? [{ type: 'entreprise', label: comp.name, companyId: comp.id, amount: unit }] : [{ type: 'personnel', label: person.name, companyId: null, amount: unit }];
        created.push(O.enrol.create({ personId: person.id, sessionId: s.id, companyId: o.companyId, opportunityId: o.id, price: unit, funding: funding }));
      });
      O.opp.move(id, 'gagne');
      TR.where('quotes', function (q) { return q.opportunityId === id; }).forEach(function (q) { q.status = 'accepte'; });
      if (o.companyId) TR.update('companies', o.companyId, { type: 'client' });
      return created;
    }
  };

  /* =====================================================================================
     Inscriptions, dossiers, documents
     ===================================================================================== */
  O.enrol = {
    create: function (f) {
      var s = TR.get('sessions', f.sessionId), p = TR.get('programmes', s.programmeId), person = TR.get('people', f.personId);
      var price = f.price != null ? f.price : s.price;
      var e = TR.insert('enrolments', {
        id: TR.nextId('INS-', 5), personId: f.personId, sessionId: s.id, programmeId: p.id, siteId: s.siteId, companyId: f.companyId || null, opportunityId: f.opportunityId || null,
        status: 'preinscrit', createdAt: D.today(), validatedAt: null, price: price, currency: s.currency,
        funding: f.funding || [{ type: 'personnel', label: person.name, companyId: null, amount: price }], pieces: {}, result: null, mention: null, accessibility: f.accessibility || null
      });
      if (person.kinds.indexOf('apprenant') === -1) person.kinds.push('apprenant');
      O.log('Scolarité', 'Pré-inscription à ' + p.title + ' (' + s.id + ')', { personId: person.id, companyId: e.companyId, enrolmentId: e.id, sessionId: s.id, opportunityId: e.opportunityId });
      TR.insert('tasks', { id: TR.nextId('TSK-', 4), title: 'Compléter le dossier — ' + person.name, dueDate: D.addWorkdays(D.today(), 3), ownerId: s.managerId, done: false, kind: 'Scolarité', refType: 'enrolments', refId: e.id, siteId: s.siteId });
      return e;
    },
    setPiece: function (id, pieceId, value) {
      var e = TR.get('enrolments', id);
      e.pieces[pieceId] = !!value;
      if (e.status === 'preinscrit' && value) e.status = 'dossier_incomplet';
      var piece = R.pieces.filter(function (x) { return x.id === pieceId; })[0];
      O.log('Scolarité', (value ? 'Pièce reçue : ' : 'Pièce retirée : ') + piece.label, { personId: e.personId, enrolmentId: e.id, sessionId: e.sessionId });
      return e;
    },
    setFunding: function (id, funding) {
      var e = TR.update('enrolments', id, { funding: funding });
      O.log('Scolarité', 'Plan de financement mis à jour', { personId: e.personId, enrolmentId: e.id, sessionId: e.sessionId }, { detail: funding.map(function (f) { return R.meta('funding', f.type).short + ' ' + F.money(f.amount, e.currency); }).join(' + ') });
      return e;
    },
    /* Pièces réunies : génère la convention (entreprise) ou le contrat (particulier) et l'envoie pour signature.
       Renvoie { ok, reason, doc }. */
    admit: function (id) {
      var e = TR.get('enrolments', id), s = TR.get('sessions', e.sessionId), p = TR.get('programmes', e.programmeId);
      var missing = R.dossier(e, p).missing.filter(function (x) { return x.id !== 'convention'; });
      if (missing.length) return { ok: false, reason: 'Pièces manquantes : ' + missing.map(function (x) { return x.label; }).join(', ') };
      if (!R.holdsSeat(e) && TR.sel.seats(s.id) >= s.capacity) return { ok: false, reason: 'La session est complète (' + s.capacity + ' places). Proposez une autre session ou augmentez la capacité.' };
      var doc = O.doc.generate(e.companyId ? 'convention' : 'contrat', e.id, 'a_signer');
      TR.update('enrolments', id, { status: 'admis' });
      var person = TR.get('people', e.personId);
      O.mail(person.email, R.docTypes[doc.type] + ' à signer — ' + p.title, 'Bonjour ' + person.firstName + ',\n\nVotre ' + R.docTypes[doc.type].toLowerCase() + ' est prêt. Vous pouvez le signer en ligne depuis votre espace.', { personId: person.id, enrolmentId: e.id });
      O.log('Scolarité', R.docTypes[doc.type] + ' généré et envoyé pour signature', { personId: e.personId, companyId: e.companyId, enrolmentId: e.id, sessionId: s.id });
      return { ok: true, doc: doc };
    },
    validate: function (id, x) {
      var e = TR.get('enrolments', id), s = TR.get('sessions', e.sessionId), p = TR.get('programmes', e.programmeId), person = TR.get('people', e.personId);
      if (e.validatedAt) return e;
      TR.update('enrolments', id, { status: s.status === 'en_cours' ? 'en_formation' : 'inscrit', validatedAt: D.today() });
      TR.where('tasks', function (t) { return t.refType === 'enrolments' && t.refId === id && !t.done; }).forEach(function (t) { t.done = true; });
      if (s.status === 'planifiee' && TR.sel.seats(s.id) >= s.minSize) { s.status = 'confirmee'; O.log('Scolarité', 'Session confirmée : seuil d’ouverture atteint', { sessionId: s.id }, { auto: true }); }
      O.log('Scolarité', 'Inscription validée', { personId: e.personId, companyId: e.companyId, enrolmentId: e.id, sessionId: s.id }, { auto: !!(x && x.auto) });
      A.emit('enrolment.validated', { subject: person.name + ' · ' + p.title, enrolment: e, person: person, session: s, programme: p });
      return e;
    },
    cancel: function (id, reason) {
      var e = TR.get('enrolments', id), was = e.status;
      TR.update('enrolments', id, { status: was === 'en_formation' ? 'abandon' : 'annule' });
      var n = 0;
      TR.where('invoices', function (i) { return i.status === 'prevue' && i.lines.length === 1 && i.lines[0].enrolmentId === id; }).forEach(function (i) { TR.remove('invoices', i.id); n++; });
      O.log('Scolarité', was === 'en_formation' ? 'Abandon en cours de formation' : 'Inscription annulée', { personId: e.personId, companyId: e.companyId, enrolmentId: e.id, sessionId: e.sessionId }, { detail: (reason || '') + (n ? ' — ' + F.plural(n, 'échéance annulée', 'échéances annulées') : '') });
      return e;
    },
    setResult: function (id, result, mention) {
      var e = TR.update('enrolments', id, { result: result, mention: result === 'valide' ? mention || 'Sans mention' : null });
      O.log('Pédagogie', result === 'valide' ? 'Certification validée par le jury' : 'Ajourné par le jury', { personId: e.personId, enrolmentId: e.id, sessionId: e.sessionId }, { detail: e.mention });
      if (result === 'valide' && !TR.find('certificates', function (c) { return c.enrolmentId === id; })) O.cert.issue(id);
      return e;
    },
    setAccessibility: function (id, text) {
      var e = TR.update('enrolments', id, { accessibility: text || null });
      O.log('Scolarité', text ? 'Aménagement enregistré : ' + text : 'Aménagement retiré', { personId: e.personId, enrolmentId: e.id, sessionId: e.sessionId });
      return e;
    }
  };
  H('doc.archive', function (c) { return 'classé dans ' + c.doc.storage; });
  H('enrol.check', function (c) {
    var d = R.dossier(c.enrolment, c.programme);
    c.complete = d.complete;
    return d.complete ? 'dossier complet (' + d.total + ' pièces)' : 'il manque : ' + d.missing.map(function (x) { return x.label; }).join(', ');
  });
  H('enrol.validate', function (c) {
    if (!c.complete || c.enrolment.validatedAt) return false;
    A.quiet++; try { O.enrol.validate(c.enrolment.id, { auto: true }); } finally { A.quiet--; }
    return 'statut « ' + R.label('enrol', c.enrolment.status) + ' »';
  });
  H('teams.notify', function (c) {
    if (c.session) { var m = TR.get('staff', c.session.managerId); return 'message envoyé à ' + (c.avg != null ? 'Laure Fontaine et ' : '') + (m ? m.name : 'l’équipe'); }
    return 'message envoyé au canal de l’équipe';
  });
  H('m365.account', function (c) {
    if (c.person.m365) return 'compte déjà actif';
    c.person.m365 = 'actif';
    return TR.norm(c.person.firstName).replace(/[^a-z]/g, '') + '.' + TR.norm(c.person.lastName).replace(/[^a-z]/g, '') + '@apprenants.institut-demo.example';
  });
  H('lms.enrol', function (c) { c.person.moodle = true; return 'cours ' + c.programme.lmsCourse + ', groupe ' + c.session.id; });
  H('doc.folder', function (c) { return 'Dossiers/' + c.session.id + '/' + c.person.lastName.toUpperCase() + ' ' + c.person.firstName; });
  H('doc.convocation', function (c) {
    if (D.diff(c.session.start, D.today()) > 21) return 'programmée à J-21 (' + F.date(D.add(c.session.start, -21), 'court') + ')';
    O.doc.generate('convocation', c.enrolment.id, 'envoye');
    O.mail(c.person.email, 'Convocation — ' + c.programme.title, 'Bonjour ' + c.person.firstName + ',\n\nVous êtes attendu le ' + F.date(c.session.start, 'long') + ' à 9 h. Programme, plan d’accès et règlement intérieur sont joints.', { personId: c.person.id, enrolmentId: c.enrolment.id });
    return 'envoyée à ' + c.person.email;
  });
  H('invoice.schedule', function (c) {
    var made = O.invoice.schedule(c.enrolment.id);
    var issued = made.filter(function (i) { return i.status !== 'prevue'; }).length;
    return F.plural(made.length, 'échéance') + (issued ? ', dont ' + issued + ' facturée' + (issued > 1 ? 's' : '') + ' aujourd’hui' : '');
  });

  O.doc = {
    generate: function (type, enrolmentId, status) {
      var e = TR.get('enrolments', enrolmentId), s = TR.get('sessions', e.sessionId), p = TR.get('programmes', e.programmeId), person = TR.get('people', e.personId), T = D.today();
      return TR.insert('documents', {
        id: TR.nextId('DOC-', 5), type: type, title: R.docTypes[type] + ' — ' + p.title, status: status || 'genere', createdAt: T, sentAt: status && status !== 'genere' ? T : null, signedAt: null, signedBy: null, signature: null,
        enrolmentId: e.id, sessionId: s.id, personId: e.personId, companyId: e.companyId, storage: 'Dossiers/' + s.id + '/' + person.lastName.toUpperCase() + ' ' + person.firstName
      });
    },
    /* Signature électronique. x : { name, signature (image encodée, facultative) } */
    sign: function (docId, x) {
      var d = TR.get('documents', docId);
      if (!d || d.status === 'signe') return d;
      TR.update('documents', docId, { status: 'signe', signedAt: stamp().slice(0, 16), signedBy: x.name, signature: x.signature || null });
      var e = TR.get('enrolments', d.enrolmentId);
      O.log('Scolarité', R.docTypes[d.type] + ' signé électroniquement', { personId: d.personId, companyId: d.companyId, enrolmentId: d.enrolmentId, sessionId: d.sessionId }, { detail: x.name + ', horodatage et preuve de signature archivés', actor: x.name });
      if (e && (d.type === 'convention' || d.type === 'contrat')) {
        e.pieces.convention = true;
        A.emit('document.signed', { subject: R.docTypes[d.type] + ' · ' + TR.sel.name('people', d.personId), doc: d, enrolment: e, session: TR.get('sessions', e.sessionId), programme: TR.get('programmes', e.programmeId), person: TR.get('people', e.personId) });
      }
      return d;
    },
    send: function (docId) {
      var d = TR.update('documents', docId, { status: 'envoye', sentAt: D.today() }), p = TR.get('people', d.personId);
      O.mail(p.email, d.title, 'Bonjour ' + p.firstName + ',\n\nVeuillez trouver ci-joint : ' + d.title + '.', { personId: p.id, enrolmentId: d.enrolmentId });
      O.log('Scolarité', R.docTypes[d.type] + ' envoyé', { personId: d.personId, enrolmentId: d.enrolmentId, sessionId: d.sessionId });
      return d;
    }
  };

  /* =====================================================================================
     Séances, émargement, fin de session
     ===================================================================================== */
  O.attendance = {
    /* status : present | retard | excuse | absent ; method : smartphone | tablette | visio | manuel */
    set: function (seanceId, enrolmentId, status, method) {
      var id = seanceId + ':' + enrolmentId, a = TR.get('attendance', id), signed = status === 'present' || status === 'retard';
      var patch = { status: status, signedAt: signed ? stamp().slice(0, 16) : null, method: signed ? method || 'manuel' : null };
      if (a) TR.update('attendance', id, patch);
      else { patch.id = id; patch.seanceId = seanceId; patch.enrolmentId = enrolmentId; a = TR.insert('attendance', patch); }
      return a;
    },
    /* L'apprenant signe depuis son téléphone : présent, ou en retard au-delà de 15 minutes après le début. */
    sign: function (seanceId, enrolmentId, method, signature) {
      var sc = TR.get('seances', seanceId), now = new Date(), start = sc.start.split(':');
      var late = sc.date === D.today() && now.getHours() * 60 + now.getMinutes() > +start[0] * 60 + +start[1] + 15 && now.getHours() * 60 + now.getMinutes() < +sc.end.split(':')[0] * 60 + +sc.end.split(':')[1];
      var a = O.attendance.set(seanceId, enrolmentId, late ? 'retard' : 'present', method || 'smartphone');
      if (signature) a.signature = signature;
      var e = TR.get('enrolments', enrolmentId);
      O.log('Scolarité', 'Émargement signé : ' + sc.title, { personId: e.personId, enrolmentId: e.id, sessionId: sc.sessionId }, { detail: (late ? 'retard, ' : '') + (method || 'smartphone'), actor: TR.sel.name('people', e.personId) });
      return a;
    }
  };
  O.seance = {
    /* Clôture la feuille : les non-signataires sont marqués absents, la feuille est verrouillée. */
    close: function (seanceId) {
      var sc = TR.get('seances', seanceId), s = TR.get('sessions', sc.sessionId), roster = TR.sel.roster(sc), have = TR.sel.attendanceOf(seanceId), absent = [];
      roster.forEach(function (e) { if (!have[e.id]) { O.attendance.set(seanceId, e.id, 'absent'); absent.push(e); } else if (have[e.id].status === 'absent') absent.push(e); });
      TR.update('seances', seanceId, { closed: true });
      if (s.status === 'confirmee' || s.status === 'planifiee') { s.status = 'en_cours'; TR.where('enrolments', function (e) { return e.sessionId === s.id && e.status === 'inscrit'; }).forEach(function (e) { e.status = 'en_formation'; }); }
      O.log('Scolarité', 'Feuille d’émargement clôturée : ' + sc.title, { sessionId: s.id }, { detail: (roster.length - absent.length) + ' présents sur ' + roster.length });
      A.emit('seance.closed', { subject: TR.sel.sessionLabel(s) + ' · ' + F.date(sc.date, 'court') + ' ' + R.slots[sc.slot].label.toLowerCase(), seance: sc, session: s, absent: absent, roster: roster });
      var later = TR.find('seances', function (x) { return x.sessionId === s.id && !x.closed; });
      if (!later && sc.date >= s.end) O.session.complete(s.id);
      return sc;
    },
    reopen: function (seanceId) { return TR.update('seances', seanceId, { closed: false }); },
    /* Déplace une séance (planning). patch : { date, slot, roomId, trainerId } */
    move: function (seanceId, patch) {
      var sc = TR.get('seances', seanceId), before = F.date(sc.date, 'court') + ' ' + R.slots[sc.slot].label.toLowerCase() + ', ' + TR.sel.roomLabel(sc.roomId), tBefore = sc.trainerId;
      if (patch.slot && patch.slot !== sc.slot) { patch.start = R.slots[patch.slot].start; patch.end = R.slots[patch.slot].end; }
      TR.update('seances', seanceId, patch);
      var tName = function (tid) { var t = TR.get('trainers', tid); return t ? t.name : tid; };
      O.log('Scolarité', 'Séance replanifiée : ' + sc.title, { sessionId: sc.sessionId, seanceId: sc.id, trainerId: sc.trainerId }, { detail: before + ' → ' + F.date(sc.date, 'court') + ' ' + R.slots[sc.slot].label.toLowerCase() + ', ' + TR.sel.roomLabel(sc.roomId) + (sc.trainerId !== tBefore ? ' ; intervenant : ' + tName(tBefore) + ' → ' + tName(sc.trainerId) : '') + ' — agendas Outlook et convocations mis à jour' });
      return sc;
    }
  };
  H('attendance.lock', function () { return 'feuille horodatée et scellée'; });
  H('attendance.alert', function (c) {
    if (!c.absent.length) return 'aucune absence';
    c.absent.forEach(function (e) { var p = TR.get('people', e.personId); O.mail(p.email, 'Absence constatée — ' + c.seance.title, 'Bonjour ' + p.firstName + ',\n\nVous avez été noté absent à la séance du ' + F.date(c.seance.date, 'long') + '. Merci de transmettre un justificatif.', { personId: p.id, enrolmentId: e.id }); });
    return F.plural(c.absent.length, 'absence signalée', 'absences signalées');
  });
  H('hours.update', function (c) { return F.hours(c.seance.hours * (c.roster.length - c.absent.length)) + ' ajoutées aux heures réalisées'; });

  O.session = {
    complete: function (id) {
      var s = TR.get('sessions', id);
      if (s.status === 'terminee') return s;
      TR.update('sessions', id, { status: 'terminee', daysDone: s.daysTotal });
      var done = TR.where('enrolments', function (e) { return e.sessionId === id && (e.status === 'en_formation' || e.status === 'inscrit'); });
      done.forEach(function (e) { e.status = 'termine'; var p = TR.get('people', e.personId); if (p.kinds.indexOf('alumni') === -1) p.kinds.push('alumni'); });
      O.log('Scolarité', 'Session terminée', { sessionId: id }, { detail: F.plural(done.length, 'participant') });
      A.emit('session.completed', { subject: TR.sel.sessionLabel(s), session: s, programme: TR.get('programmes', s.programmeId), enrolments: done });
      return s;
    },
    confirm: function (id) { var s = TR.update('sessions', id, { status: 'confirmee' }); O.log('Scolarité', 'Session confirmée', { sessionId: id }); return s; },
    cancel: function (id, reason) {
      var s = TR.update('sessions', id, { status: 'annulee' });
      TR.where('enrolments', function (e) { return e.sessionId === id && e.status !== 'annule'; }).forEach(function (e) { A.quiet++; try { O.enrol.cancel(e.id, 'Session annulée'); } finally { A.quiet--; } });
      TR.where('seances', function (x) { return x.sessionId === id && x.date >= D.today(); }).forEach(function (x) { TR.remove('seances', x.id); });
      var inv = 0, tk = 0, enr = {};
      TR.where('enrolments', function (e) { return e.sessionId === id; }).forEach(function (e) { enr[e.id] = 1; });
      TR.where('invoices', function (i) { return i.sessionId === id && i.status === 'prevue'; }).forEach(function (i) { TR.remove('invoices', i.id); inv++; });
      TR.where('tasks', function (t) { return !t.done && ((t.refType === 'sessions' && t.refId === id) || (t.refType === 'enrolments' && enr[t.refId])); }).forEach(function (t) { TR.update('tasks', t.id, { done: true }); tk++; });
      O.log('Scolarité', 'Session annulée', { sessionId: id }, { detail: [reason, inv ? F.plural(inv, 'échéance prévue retirée', 'échéances prévues retirées') : '', tk ? F.plural(tk, 'tâche close', 'tâches closes') : ''].filter(Boolean).join(' — ') });
      return s;
    },
    /* Planifie une session : calcule les journées (jours ouvrés, hors fériés) et crée les séances. */
    create: function (f) {
      var p = TR.get('programmes', f.programmeId), site = TR.get('sites', f.siteId), start = R.nextOpen(f.start), days = [], d = start;
      if (p.durationDays <= 5 || !p.rhythm) { for (var k = 0; k < p.durationDays; k++) { days.push(d); d = R.nextOpen(D.add(d, 1)); } }
      else for (var b = 0; days.length < p.durationDays && b < 80; b++) { var bs = D.add(D.monday(D.add(start, b * p.rhythm.gap)), D.dow(start) - 1); for (var i = 0; i < p.rhythm.len && days.length < p.durationDays; i++) { var dd = D.add(bs, i); if (dd >= start && !R.isOff(dd)) days.push(dd); } }
      var yy = String(D.year(start)).slice(2), cur = site.entityId === 'CI' ? 'XOF' : 'EUR', distance = p.modality === 'À distance' || f.distance;
      var trainers = f.trainerIds && f.trainerIds.length ? f.trainerIds.map(function (id) { return TR.get('trainers', id); }).filter(Boolean) : TR.where('trainers', function (t) { return t.expertise.some(function (e) { return p.domains.indexOf(e) !== -1; }) && (distance ? t.remote : t.siteIds.indexOf(site.id) !== -1); }).slice(0, p.durationDays > 5 ? 3 : 1);
      if (f.leadTrainerId && TR.get('trainers', f.leadTrainerId)) trainers = [TR.get('trainers', f.leadTrainerId)].concat(trainers.filter(function (t) { return t.id !== f.leadTrainerId; }));
      if (!trainers.length) trainers = TR.all('trainers').slice(0, 1);
      // Numérotation : premier numéro libre de l'année (les sessions issues de la reprise de données occupent déjà une partie de la série).
      var pre = 'SES-' + yy + '-', top = 0;
      TR.all('sessions').forEach(function (x) { if (x.id.indexOf(pre) === 0) top = Math.max(top, +x.id.slice(pre.length) || 0); });
      TR.db.meta.seq[pre] = Math.max(TR.db.meta.seq[pre] || 0, top);
      var cap = +f.capacity || 14;
      var s = TR.insert('sessions', {
        id: TR.nextId(pre, 3), programmeId: p.id, siteId: site.id, entityId: site.entityId, currency: cur, label: f.label || 'Session ' + TR.cal.FR.MOIS_LONG[D.toDate(start).getMonth()],
        start: days[0], end: days[days.length - 1], capacity: cap, minSize: +f.minSize > 0 ? Math.min(+f.minSize, cap) : Math.max(4, Math.round(cap * 0.4)), price: +f.price || (cur === 'XOF' ? p.priceXOF || F.fromEur(p.priceEUR * 0.7, 'XOF') : p.priceEUR),
        modality: distance ? 'À distance' : p.modality, distance: !!distance, intraCompanyId: f.intraCompanyId || null, managerId: f.managerId && TR.get('staff', f.managerId) ? f.managerId : (TR.find('staff', function (x) { return x.role === 'Gestionnaire de formation' && x.siteId === site.id; }) || {}).id || 'S-08',
        trainerIds: trainers.map(function (t) { return t.id; }), leadTrainerId: trainers[0].id, status: 'planifiee', daysTotal: days.length, daysDone: 0
      });
      var rooms = TR.sortBy(TR.where('rooms', function (r) { return r.siteId === site.id && r.capacity >= s.capacity; }), function (r) { return r.capacity; }), n = 0;
      days.forEach(function (day, di) {
        if (day > D.add(D.today(), 120)) return;
        ['AM', 'PM'].forEach(function (slot) {
          var busy = {}; TR.all('seances').forEach(function (x) { if (x.date === day && x.slot === slot) busy[x.roomId] = 1; });
          var room = distance ? 'VISIO' : (rooms.filter(function (r) { return !busy[r.id]; })[0] || rooms[0] || { id: 'EXT' }).id;
          n++;
          TR.insert('seances', { id: s.id + '-S' + (n < 10 ? '0' + n : n), sessionId: s.id, date: day, slot: slot, start: R.slots[slot].start, end: R.slots[slot].end, hours: R.slots[slot].hours, title: p.modules[Math.min(p.modules.length - 1, Math.floor(di / Math.max(1, days.length / p.modules.length)))], trainerId: trainers[di % trainers.length].id, roomId: room, mode: distance ? 'distanciel' : 'presentiel', closed: false });
        });
      });
      O.log('Scolarité', 'Session planifiée : ' + p.title + ' (' + s.id + ')', { sessionId: s.id }, { detail: F.range(s.start, s.end) + ', ' + site.name + ', ' + n + ' séances créées, publiée sur le site web' });
      return s;
    }
  };
  H('eval.send', function (c) {
    if (TR.find('evalForms', function (f) { return f.sessionId === c.session.id && f.kind === 'chaud' && f.title === 'Évaluation à chaud'; })) return 'déjà envoyée';
    var T = D.today();
    c.form = TR.insert('evalForms', { id: TR.nextId('EV-', 4), sessionId: c.session.id, kind: 'chaud', title: 'Évaluation à chaud', sentAt: T, dueAt: D.add(T, 14), status: 'envoye' });
    return 'envoyée à ' + F.plural(c.enrolments.length, 'participant');
  });
  H('doc.certificates', function (c) {
    var certifying = c.programme.family === 'Diplômant' || c.programme.family === 'Certifiant', n = 0;
    c.enrolments.forEach(function (e) {
      O.doc.generate('certificat_realisation', e.id, 'envoye'); O.doc.generate('attestation_fin', e.id, 'envoye'); n++;
      if (!certifying) O.cert.issue(e.id, true);
    });
    return n + ' certificats de réalisation' + (certifying ? ' ; diplômes après délibération du jury' : ' et attestations de compétences');
  });
  H('eval.plan', function (c) {
    var at = D.add(c.session.end, 90);
    TR.insert('evalForms', { id: TR.nextId('EV-', 4), sessionId: c.session.id, kind: 'froid', title: 'Évaluation à froid (3 mois)', sentAt: at, dueAt: D.add(at, 14), status: 'planifie' });
    return 'envoi prévu le ' + F.date(at);
  });
  H('invoice.balance', function (c) {
    var n = 0;
    TR.where('invoices', function (i) { return i.sessionId === c.session.id && i.status === 'prevue' && i.issueDate <= D.add(c.session.end, 1); }).forEach(function (i) { A.quiet++; try { O.invoice.issue(i.id); } finally { A.quiet--; } n++; });
    return n ? F.plural(n, 'facture émise', 'factures émises') : 'aucun solde à émettre';
  });

  /* =====================================================================================
     Évaluations, qualité, certifications
     ===================================================================================== */
  O.evaluation = {
    submit: function (formId, enrolmentId, scores, nps, comment) {
      var f = TR.get('evalForms', formId), tot = 0, e = TR.get('enrolments', enrolmentId);
      R.evalQuestions.forEach(function (q) { tot += +scores[q.id] || 0; });
      var avg = Math.round((tot / R.evalQuestions.length) * 100) / 100;
      var r = TR.insert('evalResponses', { id: TR.nextId('ER-', 5), formId: formId, sessionId: f.sessionId, enrolmentId: enrolmentId, at: D.today(), scores: scores, avg: avg, nps: +nps, comment: comment || '' });
      O.log('Qualité', 'Évaluation reçue : ' + F.dec(avg) + ' sur 5', { personId: e.personId, enrolmentId: e.id, sessionId: f.sessionId }, { detail: comment || null, actor: TR.sel.name('people', e.personId) });
      A.emit('eval.submitted', { subject: TR.sel.name('people', e.personId) + ' · ' + F.dec(avg) + ' sur 5', response: r, avg: avg, enrolment: e, session: TR.get('sessions', f.sessionId) });
      return r;
    }
  };
  H('quality.complaint', function (c) {
    var x = O.complaint.create({ sessionId: c.session.id, origin: 'Apprenant', subject: 'Évaluation défavorable (' + F.dec(c.avg) + ' sur 5)' + (c.response.comment ? ' : ' + c.response.comment : ''), severity: c.avg < 2 ? 'Majeure' : 'Mineure', indicator: 31 }, true);
    return 'réclamation ' + x.id + ' ouverte';
  });
  O.complaint = {
    create: function (f, auto) {
      var c = TR.insert('complaints', { id: TR.nextId('REC-', 3), date: D.today(), sessionId: f.sessionId || null, origin: f.origin || 'Apprenant', subject: f.subject, severity: f.severity || 'Mineure', status: 'ouverte', ownerId: 'S-14', indicator: +f.indicator || 31, closedAt: null });
      O.log('Qualité', 'Réclamation enregistrée : ' + f.subject, { sessionId: c.sessionId }, { auto: !!auto });
      return c;
    },
    setStatus: function (id, status) { var c = TR.update('complaints', id, { status: status, closedAt: status === 'close' ? D.today() : null }); O.log('Qualité', 'Réclamation ' + id + ' : ' + (status === 'close' ? 'clôturée' : status === 'en_cours' ? 'prise en charge' : 'rouverte'), { sessionId: c.sessionId }); return c; }
  };
  O.action = {
    create: function (f) { var a = TR.insert('actions', { id: TR.nextId('ACT-', 3), title: f.title, origin: f.origin || 'Réclamation', indicator: +f.indicator || 32, dueDate: f.dueDate || D.add(D.today(), 30), status: 'a_faire', ownerId: 'S-14' }); O.log('Qualité', 'Action d’amélioration créée : ' + f.title, {}); return a; },
    setStatus: function (id, status) { return TR.update('actions', id, { status: status }); }
  };
  O.cert = {
    issue: function (enrolmentId, auto) {
      var e = TR.get('enrolments', enrolmentId), p = TR.get('programmes', e.programmeId), certifying = p.family === 'Diplômant' || p.family === 'Certifiant';
      var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', code = 'TR-';
      for (var i = 0; i < 8; i++) code += a.charAt(Math.floor(Math.random() * a.length)) + (i === 3 ? '-' : '');
      var c = TR.insert('certificates', {
        id: TR.nextId('CERT-', 4), enrolmentId: e.id, personId: e.personId, sessionId: e.sessionId, programmeId: p.id, type: p.family === 'Diplômant' ? 'diplome' : certifying ? 'certificat' : 'attestation',
        title: (p.family === 'Diplômant' ? 'Diplôme' : certifying ? 'Certificat' : 'Attestation de compétences') + ' — ' + p.title, issuedAt: D.today(), code: code, status: 'emis', badge: true
      });
      O.log('Scolarité', c.title + ' délivré', { personId: e.personId, enrolmentId: e.id, sessionId: e.sessionId }, { detail: 'Code de vérification ' + code, auto: !!auto });
      return c;
    }
  };

  /* =====================================================================================
     Finance
     ===================================================================================== */
  O.invoice = {
    /* Crée l'échéancier d'une inscription (une ligne par part de financement et par échéance).
       Les échéances déjà dues sont facturées immédiatement. */
    schedule: function (enrolmentId) {
      var e = TR.get('enrolments', enrolmentId), s = TR.get('sessions', e.sessionId), p = TR.get('programmes', e.programmeId), person = TR.get('people', e.personId);
      var ent = TR.get('entities', s.entityId), T = D.today(), made = [];
      if (TR.find('invoices', function (i) { return i.lines.some(function (l) { return l.enrolmentId === enrolmentId; }); })) return made;
      e.funding.forEach(function (f) {
        R.schedule(f.type, s, p, e.validatedAt || T).forEach(function (step) {
          var amt = Math.round(f.amount * step.pct * 100) / 100, vat = Math.round(amt * ent.vatRate * 100) / 100, date = step.date < T ? T : step.date;
          var inv = TR.insert('invoices', {
            id: TR.nextId('ECH-', 5), entityId: ent.id, siteId: s.siteId, sessionId: s.id, programmeId: p.id, payerType: f.type, payerLabel: f.label, companyId: f.companyId || null, personId: e.personId,
            issueDate: date, dueDate: D.add(date, R.paymentTerms(f.type)), currency: ent.currency, stepLabel: step.label, lines: [{ enrolmentId: e.id, personId: e.personId, label: p.title + ' — ' + person.name + ' · ' + step.label, amount: amt }],
            subtotal: amt, vatRate: ent.vatRate, vat: vat, total: amt + vat, status: 'prevue', paid: 0, payments: [], reminders: 0, eInvoice: null
          });
          if (step.date <= T) { A.quiet++; try { inv = O.invoice.issue(inv.id); } finally { A.quiet--; } }
          made.push(inv);
        });
      });
      return made;
    },
    /* Une échéance prévue devient une facture numérotée (numérotation continue par entité et par année). */
    issue: function (id) {
      var i = TR.get('invoices', id);
      if (!i || i.status !== 'prevue') return i;
      var ent = TR.get('entities', i.entityId), T = D.today(), copy = {};
      for (var k in i) copy[k] = i[k];
      copy.id = TR.nextId(ent.invoicePrefix + '-' + D.year(T) + '-', 4);
      copy.status = 'emise'; copy.issueDate = T; copy.dueDate = D.add(T, R.paymentTerms(i.payerType));
      copy.eInvoice = (i.payerType === 'entreprise' || i.payerType === 'opco') && ent.id === 'FR' ? 'transmise' : null;
      TR.remove('invoices', id); TR.insert('invoices', copy);
      O.log('Finance', 'Facture ' + copy.id + ' émise à ' + copy.payerLabel, { personId: copy.personId, companyId: copy.companyId, enrolmentId: copy.lines[0].enrolmentId, sessionId: copy.sessionId, invoiceId: copy.id }, { detail: F.money(copy.total, copy.currency) + (copy.eInvoice ? ', transmise à la plateforme de facturation électronique' : '') });
      return copy;
    },
    pay: function (id, amount, method, date) {
      var i = TR.get('invoices', id), amt = Math.min(+amount || 0, TR.sel.due(i));
      if (amt <= 0) return i;
      i.payments.push({ date: date || D.today(), amount: amt, method: method || 'Virement' });
      i.paid = Math.round(((i.paid || 0) + amt) * 100) / 100;
      i.status = i.paid >= i.total - 0.005 ? 'payee' : 'partielle';
      TR.touch();
      O.log('Finance', 'Paiement reçu sur ' + i.id, { personId: i.personId, companyId: i.companyId, enrolmentId: i.lines[0].enrolmentId, sessionId: i.sessionId, invoiceId: i.id }, { detail: F.money(amt, i.currency) + ', ' + (method || 'Virement') + (i.status === 'payee' ? ' — facture soldée et lettrée' : ' — reste ' + F.money(TR.sel.due(i), i.currency)) });
      return i;
    },
    remind: function (id) {
      var i = TR.get('invoices', id);
      A.emit('invoice.overdue', { subject: i.id + ' · ' + i.payerLabel, invoice: i });
      return i;
    },
    /* Passe en revue toutes les factures en retard et envoie la relance due. Renvoie le nombre de relances. */
    remindAll: function () {
      var T = D.today(), n = 0;
      A.quiet++;
      try {
        TR.all('invoices').slice().forEach(function (i) {
          if (!TR.sel.inScope(i) || TR.sel.invoiceState(i) !== 'en_retard' || i.reminders >= 3) return;
          var late = D.diff(T, i.dueDate), due = late > 30 ? 3 : late > 15 ? 2 : late > 7 ? 1 : 0;
          if (i.reminders < due) { A.emit('invoice.overdue', { subject: i.id + ' · ' + i.payerLabel, invoice: i }); n++; }
        });
      } finally { A.quiet--; }
      return n;
    },
    cancel: function (id) { var i = TR.update('invoices', id, { status: 'annulee' }); O.log('Finance', 'Facture ' + id + ' annulée par avoir', { invoiceId: id, sessionId: i.sessionId, companyId: i.companyId, personId: i.personId }); return i; }
  };
  H('mail.reminder', function (c) {
    var i = c.invoice;
    i.reminders = (i.reminders || 0) + 1;
    var to = i.companyId ? (TR.get('people', (TR.get('companies', i.companyId).contactIds || [])[0]) || {}).email : (TR.get('people', i.personId) || {}).email;
    O.mail(to || 'comptabilite@payeur.example', 'Relance n° ' + i.reminders + ' — facture ' + i.id, 'Bonjour,\n\nSauf erreur de notre part, la facture ' + i.id + ' d’un montant de ' + F.money(TR.sel.due(i), i.currency) + ', échue le ' + F.date(i.dueDate) + ', reste impayée. Vous pouvez la régler en ligne depuis le lien de paiement.', { invoiceId: i.id, companyId: i.companyId, personId: i.personId });
    O.log('Finance', 'Relance n° ' + i.reminders + ' envoyée pour ' + i.id, { invoiceId: i.id, companyId: i.companyId, personId: i.personId, sessionId: i.sessionId, enrolmentId: i.lines[0].enrolmentId }, { auto: true });
    return 'relance n° ' + i.reminders + ' envoyée';
  });

  /* =====================================================================================
     Divers
     ===================================================================================== */
  O.task = {
    create: function (f) { return TR.insert('tasks', { id: TR.nextId('TSK-', 4), title: f.title, dueDate: f.dueDate || D.today(), ownerId: f.ownerId || O.actorId(), done: false, kind: f.kind || 'Commercial', refType: f.refType || null, refId: f.refId || null, siteId: f.siteId || null }); },
    toggle: function (id) { var t = TR.get('tasks', id); return TR.update('tasks', id, { done: !t.done }); }
  };
  O.trainer = {
    signContract: function (id) { var t = TR.get('trainers', id); t.docs.contrat = 'signé'; TR.touch(); O.log('Scolarité', 'Contrat de prestation signé : ' + t.name, {}); return t; },
    renewAttestation: function (id) { var t = TR.get('trainers', id); t.docs.attestationSociale = D.add(D.today(), 180); TR.touch(); O.log('Qualité', 'Attestation de vigilance renouvelée : ' + t.name, {}); return t; },
    setUnavailable: function (id, date, value) { var t = TR.get('trainers', id), i = t.unavailable.indexOf(date); if (value && i === -1) t.unavailable.push(date); if (!value && i !== -1) t.unavailable.splice(i, 1); TR.touch(); return t; }
  };
  O.rule = { toggle: function (id) { var r = TR.get('automations', id); TR.update('automations', id, { enabled: !r.enabled }); O.log('Automatisation', 'Règle « ' + r.name + ' » ' + (r.enabled ? 'activée' : 'désactivée'), {}); return r; } };
  O.settings = { set: function (patch) { for (var k in patch) TR.db.settings[k] = patch[k]; TR.touch(); } };
  O.ctx = { set: function (patch) { for (var k in patch) TR.db.ctx[k] = patch[k]; TR.touch(); } };

  /* À l'ouverture : contrôle des sessions sous le seuil à J-21 (une seule fois par session). */
  O.dailyChecks = function () {
    A.quiet++;
    try {
      TR.all('sessions').forEach(function (s) {
        var i = TR.sel.sessionInfo(s);
        if (i.atRisk && !s.riskNotified) { s.riskNotified = true; A.emit('session.atRisk', { subject: TR.sel.sessionLabel(s), session: s }); }
      });
    } finally { A.quiet--; }
  };
})();
