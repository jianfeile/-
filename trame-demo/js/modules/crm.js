/* CRM : opportunités (tableau en colonnes et liste), fiche opportunité, comptes, contacts, formulaire du site web.
   Remplace le CRM existant et le formulaire relié par des flux : une demande du site devient une opportunité,
   une opportunité gagnée devient un dossier d'inscription, sans ressaisie. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  function upcoming(programmeId) {
    return TR.sortBy(TR.where('sessions', function (s) { return (!programmeId || s.programmeId === programmeId) && s.start > D.today() && s.status !== 'annulee' && !s.intraCompanyId; }), function (s) { return s.start; });
  }
  function sessionOption(s) { var i = S.sessionInfo(s); return { id: s.id, label: TR.get('sites', s.siteId).name + ' · ' + F.range(s.start, s.end) + ' · ' + i.free + ' places libres' }; }
  function late(o) { return o.nextStepDate && o.nextStepDate < D.today(); }

  /* ---------- Opportunités ---------- */
  function oppCard(o) {
    return h`<div class="kanban__card" draggable="true" data-drag="opp" data-id="${o.id}" data-action="nav" data-page="opportunite">
      <div class="kanban__title">${o.title}</div><div class="small muted" style="margin-top:2px">${S.name('people', o.personId)}${o.seats > 1 ? ' · ' + o.seats + ' places' : ''}</div>
      <div class="kanban__meta"><span class="num strong" style="color:var(--text)">${F.money(o.amount, o.currency)}</span>${o.nextStepDate && R.oppOpenStages.indexOf(o.stage) !== -1 ? h`<span class="${late(o) ? 'kanban__late' : ''}">${F.rel(o.nextStepDate)}</span>` : h`<span>${F.date(o.closeDate, 'court')}</span>`}${o.ownerId ? ui.avatar(S.name('staff', o.ownerId), 'sm') : ui.pill('Non attribuée', 'warn', true)}</div></div>`;
  }
  function newLeadModal() {
    var progs = TR.all('programmes').filter(function (p) { return !p.intra; });
    ui.modal({
      title: 'Nouvelle demande', size: 'lg',
      body: h`<form data-submit="lead.create" class="stack"><div class="form-grid">
        ${ui.field('Prénom', ui.input('firstName', '', { required: true }))}${ui.field('Nom', ui.input('lastName', '', { required: true }))}
        ${ui.field('E-mail', ui.input('email', '', { required: true, type: 'email' }), 'Sert à retrouver un contact existant')}${ui.field('Téléphone', ui.input('phone', ''))}
        ${ui.field('Entreprise', ui.input('companyName', '', { placeholder: 'Laisser vide pour un particulier' }))}${ui.field('Nombre de places', ui.input('seats', 1, { type: 'number', min: 1 }))}
        ${ui.field('Programme', ui.select('programmeId', progs.map(function (p) { return { id: p.id, label: p.title }; }), 'LEAD'))}${ui.field('Origine', ui.select('source', R.oppSources, 'Appel entrant'))}
        ${ui.field('Site', ui.select('siteId', TR.all('sites').map(function (s) { return { id: s.id, label: s.name }; }), S.siteId() === 'all' ? 'PAR' : S.siteId()))}${ui.field('Message', ui.input('message', ''))}</div>
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Créer l’opportunité', null, null, { tone: 'primary', submit: true })}</div></form>`
    });
  }
  TR.on('lead.new', newLeadModal);
  TR.onSubmit('lead.create', function (v) {
    var opp = O.lead.create(v);
    ui.closeModal();
    if (TR.db.ctx.space === 'site') { TR.vs('site-web').sent = opp.id; return; }
    TR.go('opportunite', opp.id);
  });

  /* Gagner : choix de la session et des participants, puis ouverture des dossiers. */
  function winModal(o) {
    var sessions = upcoming(o.programmeId), b2b = !!o.companyId, rows = [];
    for (var i = 0; i < (b2b ? Math.min(o.seats, 12) : 0); i++) rows.push(h`<div class="form-grid" style="grid-template-columns:1fr 1fr 1.4fr">${ui.input('firstName', '', { placeholder: 'Prénom' })}${ui.input('lastName', '', { placeholder: 'Nom' })}${ui.input('email', '', { placeholder: 'E-mail', type: 'email' })}</div>`);
    ui.modal({
      title: 'Opportunité gagnée : ouvrir ' + (o.seats > 1 ? 'les dossiers' : 'le dossier'), size: 'lg',
      body: h`<form data-submit="opp.win" data-id="${o.id}" class="stack">
        ${ui.field('Session', sessions.length ? ui.select('sessionId', sessions.map(sessionOption), o.sessionId) : h`<div class="callout callout--warn">Aucune session à venir pour ce programme. Planifiez-en une depuis le catalogue.</div>`)}
        ${b2b ? h`<div class="field"><span class="field__label">Participants (${o.seats})${o.seats > 12 ? ' — les 12 premiers, les autres se saisissent depuis le portail entreprise' : ''}</span><div class="stack stack--sm" id="win-rows">${rows}</div><div>${ui.btn('Pré-remplir avec des noms d’exemple', 'opp.win.fill', null, { sm: true })}</div></div>` : ui.callout(h`Le dossier de <strong>${S.name('people', o.personId)}</strong> sera ouvert en pré-inscription. Les pièces et la convention se gèrent ensuite dans le dossier.`)}
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Gagner et ouvrir', null, null, { tone: 'primary', icon: 'check', submit: true, disabled: !sessions.length })}</div></form>`
    });
  }
  var SAMPLE = [['Maëlle', 'Tessier'], ['Rodrigue', 'Besnard'], ['Oumou', 'Sylla'], ['Quentin', 'Lefort'], ['Sarah', 'Chabert'], ['Yann', 'Guillou'], ['Fanta', 'Kanté'], ['Louis', 'Marais'], ['Emma', 'Roche'], ['Idriss', 'Camara'], ['Jeanne', 'Pichon'], ['Abel', 'Tanguy']];
  TR.on('opp.win.fill', function () {
    Array.prototype.forEach.call(document.querySelectorAll('#win-rows .form-grid'), function (row, i) {
      var n = SAMPLE[i % SAMPLE.length], f = row.querySelectorAll('input');
      f[0].value = n[0]; f[1].value = n[1]; f[2].value = TR.norm(n[0]) + '.' + TR.norm(n[1]) + '@participants.example';
    });
  });
  TR.onSubmit('opp.win', function (v, data) {
    var o = TR.get('opportunities', data.id), parts = [];
    if (v.sessionId) o.sessionId = v.sessionId;
    var fn = [].concat(v.firstName || []), ln = [].concat(v.lastName || []), em = [].concat(v.email || []);
    fn.forEach(function (x, i) { if (x && ln[i]) parts.push({ firstName: x, lastName: ln[i], email: em[i] || TR.norm(x) + '.' + TR.norm(ln[i]) + '@participants.example' }); });
    if (o.companyId && !parts.length) return ui.toast('Indiquez au moins un participant', { tone: 'bad' });
    var made = O.opp.win(o.id, parts);
    ui.closeModal();
    ui.toast('Opportunité gagnée', { tone: 'good', text: F.plural(made.length, 'dossier ouvert', 'dossiers ouverts') + ' en pré-inscription.', link: ['dossier', made[0].id, 'Ouvrir le dossier'] });
    TR.go('opportunite', o.id);
  });
  function loseModal(o) {
    ui.modal({ title: 'Opportunité perdue', body: h`<form data-submit="opp.lose" data-id="${o.id}" class="stack">${ui.field('Motif', ui.select('lostReason', R.lostReasons, 'Budget reporté'))}<div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Enregistrer', null, null, { tone: 'primary', submit: true })}</div></form>` });
  }
  TR.onSubmit('opp.lose', function (v, data) { O.opp.move(data.id, 'perdu', { lostReason: v.lostReason }); ui.closeModal(); });
  function moveTo(id, stage) {
    var o = TR.get('opportunities', id);
    if (!o || o.stage === stage) return;
    if (stage === 'gagne') return winModal(o);
    if (stage === 'perdu') return loseModal(o);
    var hadQuote = !!TR.find('quotes', function (q) { return q.opportunityId === id; });
    O.opp.move(id, stage);
    if (stage === 'proposition' && !hadQuote) ui.toast('Devis généré et envoyé', { tone: 'good', text: 'Le devis reprend la session, le nombre de places et le tarif de l’opportunité.' });
  }
  TR.on('opp.move', function (d) { moveTo(d.dragId || d.id, d.stage); });
  TR.on('opp.quote', function (d) { var q = O.opp.quote(d.id); TR.docs.openQuote(q.id); });
  TR.on('opp.assign', function (d) { O.opp.update(d.id, { ownerId: O.actorId() }); ui.toast('Opportunité attribuée à ' + O.actor()); });

  TR.route('pipeline', {
    title: 'Opportunités', space: 'bo', nav: { group: 'Développement', label: 'Opportunités', icon: 'pipeline', order: 10, badge: function () { var n = TR.count('opportunities', function (o) { return S.inScope(o) && o.stage === 'nouveau'; }); return n ? { n: n, warn: true } : null; } },
    render: function () {
      var v = TR.vs('pipeline', { view: 'colonnes', owner: '', type: '', q: '' }), p = S.pipeline(), cur = S.cur(), T = D.today();
      function keep(o) { return (!v.owner || o.ownerId === v.owner) && (!v.type || o.type === v.type) && (!v.q || TR.match(o.title + ' ' + S.name('people', o.personId) + ' ' + o.id, v.q)); }
      var open = [], toChase = 0;
      R.oppOpenStages.forEach(function (st) { p.by[st].list.forEach(function (o) { if (keep(o)) { open.push(o); if (late(o)) toChase++; } }); });
      var cols = R.oppStages.map(function (st) {
        var list = p.by[st.id].list.filter(keep);
        if (st.id === 'gagne' || st.id === 'perdu') list = list.filter(function (o) { return D.diff(T, o.closeDate) <= 30; });
        list = TR.sortBy(list, function (o) { return st.id === 'gagne' || st.id === 'perdu' ? o.closeDate : o.nextStepDate || '9'; }, st.id === 'gagne' || st.id === 'perdu');
        return h`<div class="kanban__col" data-drop="opp.move" data-stage="${st.id}"><div class="kanban__head"><h4>${st.label}</h4><span class="kanban__sum">${list.length} · ${F.kmoney(S.total(list, function (o) { return o.amount; }), cur)}</span></div>${list.slice(0, 14).map(oppCard)}${list.length > 14 ? h`<div class="small muted center">${list.length - 14} autres, visibles dans la liste</div>` : ''}${!list.length ? h`<div class="small faint center" style="padding:14px 0">Déposez une carte ici</div>` : ''}</div>`;
      });
      var all = TR.sortBy(TR.where('opportunities', function (o) { return S.inScope(o) && keep(o); }), function (o) { return o.createdAt; }, true);
      return h`${ui.pageHead({
        eyebrow: 'Développement', title: 'Opportunités', sub: 'Chaque demande du site, chaque appel et chaque recommandation arrive ici. Glissez une carte pour la faire avancer : le devis, puis le dossier d’inscription, se créent tout seuls.',
        actions: h`${ui.linkBtn('Voir le site web', 'site-web', null, { icon: 'globe' })}${ui.btn('Nouvelle demande', 'lead.new', null, { tone: 'primary', icon: 'plus' })}`
      })}
      <div class="stack">${ui.kpis([
        { label: 'Opportunités ouvertes', value: open.length, sub: F.kmoney(S.total(open, function (o) { return o.amount; }), cur) + ' au total' },
        { label: 'Pipeline pondéré', value: F.kmoney(p.weighted, cur), sub: 'selon la probabilité de chaque étape' },
        { label: 'Taux de transformation', value: F.pct(p.winRate), sub: 'gagnées / clôturées sur 90 jours' },
        { label: 'À relancer', value: toChase, sub: 'prochaine action dépassée', tone: toChase ? 'warn' : 'good' }
      ])}
      <div class="filters">${ui.seg('pipeline', 'view', [{ id: 'colonnes', label: 'Colonnes' }, { id: 'liste', label: 'Liste' }], v.view)}${ui.search('pipeline', 'q', v.q, 'Rechercher une opportunité…')}${ui.filter('pipeline', 'owner', TR.where('staff', function (s) { return s.role === 'Conseiller formation'; }).map(function (s) { return { id: s.id, label: s.name }; }), v.owner, 'Tous les conseillers')}${ui.filter('pipeline', 'type', ['B2B', 'B2C', 'Intra'], v.type, 'Tous les types')}</div>
      ${v.view === 'colonnes' ? h`<div class="kanban">${cols}</div>` : ui.card({ flush: true, body: ui.table({
        rows: all, rowAction: function (o) { return { page: 'opportunite', id: o.id }; },
        cols: [
          { label: 'Opportunité', cell: function (o) { return h`<div class="strong">${o.title}</div><div class="sub">${o.id} · ${S.name('people', o.personId)}</div>`; } },
          { label: 'Étape', cell: function (o) { return ui.status('opp', o.stage); } },
          { label: 'Montant', cls: 'right', cell: function (o) { return ui.money(o.amount, o.currency); } },
          { label: 'Places', cls: 'right', cell: function (o) { return o.seats; } },
          { label: 'Origine', cell: function (o) { return o.source; } },
          { label: 'Conseiller', cell: function (o) { return o.ownerId ? S.name('staff', o.ownerId) : ui.pill('Non attribuée', 'warn', true); } },
          { label: 'Prochaine action', cell: function (o) { return o.nextStep ? h`<span class="${late(o) ? 'kanban__late' : ''}">${F.rel(o.nextStepDate)}</span>` : h`<span class="faint">—</span>`; } }
        ]
      }) })}</div>`;
    }
  });

  TR.route('opportunite', {
    title: 'Opportunité', space: 'bo', parent: 'pipeline',
    render: function (id) {
      var o = TR.get('opportunities', id);
      if (!o) return ui.empty('Opportunité introuvable', ui.link('pipeline', null, 'Retour aux opportunités'));
      var person = TR.get('people', o.personId), comp = o.companyId ? TR.get('companies', o.companyId) : null, s = o.sessionId ? TR.get('sessions', o.sessionId) : null, open = R.oppOpenStages.indexOf(o.stage) !== -1;
      var idx = R.oppOpenStages.indexOf(o.stage), next = idx !== -1 && idx < 3 ? R.oppOpenStages[idx + 1] : null;
      var quotes = TR.where('quotes', function (q) { return q.opportunityId === id; }), enrols = TR.where('enrolments', function (e) { return e.opportunityId === id; }), tasks = TR.where('tasks', function (t) { return t.refType === 'opportunities' && t.refId === id; });
      var steps = R.oppOpenStages.concat(['gagne']).map(function (st, i) { return { label: R.label('opp', st), state: o.stage === 'gagne' || (idx !== -1 && i < idx) ? 'done' : st === o.stage ? 'current' : '' }; });
      return h`${ui.pageHead({
        crumbs: [['Opportunités', 'pipeline'], [o.id]], eyebrow: o.type + ' · ' + o.source, title: o.title,
        actions: open ? h`${!o.ownerId ? ui.btn('Me l’attribuer', 'opp.assign', { id: o.id }) : ''}${ui.btn('Perdue', 'opp.move', { id: o.id, stage: 'perdu' }, { tone: 'danger' })}${next ? ui.btn('Passer à « ' + R.label('opp', next) + ' »', 'opp.move', { id: o.id, stage: next }) : ''}${ui.btn('Gagner', 'opp.move', { id: o.id, stage: 'gagne' }, { tone: 'primary', icon: 'check' })}` : ui.status('opp', o.stage)
      })}
      <div class="stack">${o.stage === 'perdu' ? ui.callout(h`Opportunité perdue le ${F.date(o.closeDate)} : ${o.lostReason}.`, 'bad') : ui.card({ body: ui.steps(steps) })}
      <div class="grid grid--main"><div class="stack">
        ${ui.card({ title: 'Détail', body: ui.dl([
          ['Contact', ui.link('contact', person.id, person.name)], comp ? ['Entreprise', ui.link('compte', comp.id, comp.name)] : null,
          ['Programme', ui.link('programme', o.programmeId, S.name('programmes', o.programmeId))], ['Session visée', s ? ui.link('session', s.id, s.id + ' · ' + F.range(s.start, s.end) + ' · ' + TR.get('sites', s.siteId).name) : 'À définir'],
          ['Places', o.seats], ['Montant', F.money(o.amount, o.currency)], ['Conseiller', o.ownerId ? S.name('staff', o.ownerId) : 'Non attribuée'],
          ['Créée le', F.date(o.createdAt)], open ? ['Prochaine action', h`${o.nextStep} · <span class="${late(o) ? 'kanban__late' : ''}">${F.rel(o.nextStepDate)}</span>`] : ['Clôturée le', F.date(o.closeDate)], o.message ? ['Message', o.message] : null
        ]) })}
        ${ui.card({ title: 'Devis', flush: true, actions: open ? ui.btn('Générer un devis', 'opp.quote', { id: o.id }, { sm: true, icon: 'plus' }) : '', body: quotes.length ? h`<div class="list">${quotes.map(function (q) { return h`<div class="list__item" data-action="quote.open" data-id="${q.id}"><div class="list__main"><div class="list__title mono">${q.id}</div><div class="list__sub">${F.date(q.date)} · valable jusqu’au ${F.date(q.validUntil)}</div></div>${ui.money(q.amount, q.currency)}${ui.pill(q.status === 'accepte' ? 'Accepté' : q.status === 'refuse' ? 'Refusé' : 'Envoyé', q.status === 'accepte' ? 'good' : q.status === 'refuse' ? 'bad' : 'info')}</div>`; })}</div>` : ui.empty('Pas encore de devis', 'Il est généré automatiquement au passage à l’étape « Proposition envoyée ».') })}
        ${enrols.length ? ui.card({ title: 'Dossiers d’inscription', flush: true, body: h`<div class="list">${enrols.map(function (e) { return h`<div class="list__item" data-action="nav" data-page="dossier" data-id="${e.id}"><div class="list__main"><div class="list__title">${S.name('people', e.personId)}</div><div class="list__sub">${e.id} · ${e.sessionId}</div></div>${ui.status('enrol', e.status)}</div>`; })}</div>` }) : ''}
      </div><div class="stack">
        ${tasks.length ? ui.card({ title: 'Tâches', flush: true, body: h`<div class="list">${tasks.map(function (t) { return h`<label class="list__item check"><input type="checkbox" data-input="task.toggle" data-id="${t.id}" ${t.done ? TR.raw('checked') : ''}><span class="list__main"><span class="list__title" style="display:block;white-space:normal;${t.done ? 'text-decoration:line-through;color:var(--text-3)' : ''}">${t.title}</span><span class="list__sub" style="display:block">${t.done ? 'Fait' : F.rel(t.dueDate)} · ${S.name('staff', t.ownerId)}</span></span></label>`; })}</div>` }) : ''}
        ${ui.card({ title: 'Le fil', cls: 'card--thread', body: ui.thread(S.thread({ opportunityId: id }), { max: 14 }) })}
      </div></div></div>`;
    }
  });
  TR.onInput('task.toggle', function (value, d) { O.task.toggle(d.id); });

  /* ---------- Comptes et contacts ---------- */
  function companyStats(c) {
    var enrols = TR.where('enrolments', function (e) { return e.companyId === c.id && e.status !== 'annule'; }), inv = TR.where('invoices', function (i) { return i.companyId === c.id && i.status !== 'prevue' && i.status !== 'annulee'; });
    return { enrols: enrols, active: enrols.filter(function (e) { return e.status === 'en_formation' || e.status === 'inscrit'; }).length, invoiced: TR.sum(inv, function (i) { return i.total; }), due: TR.sum(inv, function (i) { return S.due(i); }), cur: c.siteId === 'ABJ' ? 'XOF' : 'EUR', invoices: inv };
  }
  TR.route('comptes', {
    title: 'Comptes', space: 'bo', nav: { group: 'Développement', label: 'Comptes et contacts', icon: 'comptes', order: 11 },
    render: function () {
      var v = TR.vs('comptes', { tab: 'entreprises', q: '', type: '', kind: '' });
      var comps = TR.sortBy(TR.where('companies', function (c) { return S.inScope(c) && (!v.type || c.type === v.type) && TR.match(c.name + ' ' + c.sector + ' ' + c.city, v.q); }), function (c) { return c.name; });
      var people = TR.sortBy(TR.where('people', function (p) { return S.inScope(p) && (!v.kind || p.kinds.indexOf(v.kind) !== -1) && TR.match(p.name + ' ' + p.email + ' ' + (p.companyId ? S.name('companies', p.companyId) : ''), v.q); }), function (p) { return p.lastName; });
      return h`${ui.pageHead({ eyebrow: 'Développement', title: 'Comptes et contacts', sub: 'Une seule fiche par entreprise et par personne, partagée par le commercial, la scolarité et la finance. Prospect, apprenant, ancien participant : c’est la même personne.' })}
      ${ui.tabs('comptes', 'tab', [{ id: 'entreprises', label: 'Entreprises', count: TR.count('companies', S.inScope) }, { id: 'personnes', label: 'Personnes', count: TR.count('people', S.inScope) }], v.tab)}
      <div class="filters">${ui.search('comptes', 'q', v.q)}${v.tab === 'entreprises' ? ui.filter('comptes', 'type', [{ id: 'client', label: 'Clients' }, { id: 'prospect', label: 'Prospects' }], v.type, 'Clients et prospects') : ui.filter('comptes', 'kind', [{ id: 'prospect', label: 'Prospects' }, { id: 'contact', label: 'Contacts d’entreprise' }, { id: 'apprenant', label: 'Apprenants' }, { id: 'alumni', label: 'Anciens participants' }], v.kind, 'Tous les profils')}</div>
      ${ui.card({ flush: true, body: v.tab === 'entreprises' ? ui.table({
        rows: comps, rowAction: function (c) { return { page: 'compte', id: c.id }; },
        cols: [
          { label: 'Entreprise', cell: function (c) { return h`<div class="strong">${c.name}</div><div class="sub">${c.sector} · ${c.city}</div>`; } },
          { label: 'Statut', cell: function (c) { return h`${ui.pill(c.type === 'client' ? 'Client' : 'Prospect', c.type === 'client' ? 'good' : 'neutral')} ${c.frameworkAgreement ? ui.pill('Accord-cadre', 'thread', true) : ''}`; } },
          { label: 'Apprenants en cours', cls: 'right', cell: function (c) { return companyStats(c).active; } },
          { label: 'Facturé', cls: 'right', cell: function (c) { var st = companyStats(c); return ui.money(st.invoiced, st.cur); } },
          { label: 'Financeur', cell: function (c) { return c.opco || (c.siteId === 'ABJ' ? 'FDFP' : '—'); } },
          { label: 'Conseiller', cell: function (c) { return c.ownerId ? S.name('staff', c.ownerId) : '—'; } }
        ]
      }) : ui.table({
        rows: people, rowAction: function (p) { return { page: 'contact', id: p.id }; },
        cols: [
          { label: 'Personne', cell: function (p) { return ui.who(p.name, p.jobTitle); } },
          { label: 'Entreprise', cell: function (p) { return p.companyId ? S.name('companies', p.companyId) : h`<span class="faint">Particulier</span>`; } },
          { label: 'Profil', cell: function (p) { return p.kinds.map(function (k) { return ui.pill({ prospect: 'Prospect', contact: 'Contact', apprenant: 'Apprenant', alumni: 'Ancien participant' }[k] || k, k === 'apprenant' ? 'info' : k === 'alumni' ? 'thread' : 'neutral', true); }); } },
          { label: 'E-mail', cell: function (p) { return h`<span class="mono">${p.email}</span>`; } },
          { label: 'Site', cls: 'tight', cell: function (p) { return TR.get('sites', p.siteId).name; } }
        ]
      }) })}`;
    }
  });
  TR.route('compte', {
    title: 'Compte', space: 'bo', parent: 'comptes',
    render: function (id) {
      var c = TR.get('companies', id);
      if (!c) return ui.empty('Compte introuvable', ui.link('comptes', null, 'Retour aux comptes'));
      var st = companyStats(c), opps = TR.sortBy(TR.where('opportunities', function (o) { return o.companyId === id; }), function (o) { return o.createdAt; }, true);
      return h`${ui.pageHead({ crumbs: [['Comptes', 'comptes'], [c.name]], eyebrow: c.sector + ' · ' + c.size, title: c.name, actions: h`${ui.pill(c.type === 'client' ? 'Client' : 'Prospect', c.type === 'client' ? 'good' : 'neutral')}${c.frameworkAgreement ? ui.pill('Accord-cadre : remise de 10 %', 'thread', true) : ''}` })}
      <div class="stack">${ui.kpis([
        { label: 'Apprenants en cours', value: st.active, sub: F.plural(st.enrols.length, 'inscription') + ' au total' },
        { label: 'Facturé', value: F.kmoney(st.invoiced, st.cur) }, { label: 'Reste dû', value: F.kmoney(st.due, st.cur), tone: st.due > 0 ? 'warn' : 'good' },
        { label: 'Opportunités ouvertes', value: opps.filter(function (o) { return R.oppOpenStages.indexOf(o.stage) !== -1; }).length }
      ])}
      <div class="grid grid--main"><div class="stack">
        ${ui.card({ title: 'Apprenants', flush: true, body: ui.table({ rows: TR.sortBy(st.enrols, function (e) { return e.createdAt; }, true), compact: true, max: 30, rowAction: function (e) { return { page: 'dossier', id: e.id }; }, empty: ui.empty('Aucun apprenant', 'Les inscriptions financées par cette entreprise apparaîtront ici.'), cols: [
          { label: 'Apprenant', cell: function (e) { return S.name('people', e.personId); } }, { label: 'Formation', cell: function (e) { return h`${S.name('programmes', e.programmeId)}<div class="sub">${e.sessionId}</div>`; } }, { label: 'État', cell: function (e) { return ui.status('enrol', e.status); } }, { label: 'Prix', cls: 'right', cell: function (e) { return ui.money(e.price, e.currency); } }] }) })}
        ${ui.card({ title: 'Factures', flush: true, body: ui.table({ rows: TR.sortBy(st.invoices, function (i) { return i.issueDate; }, true), compact: true, max: 12, rowAction: function (i) { return { action: 'invoice.open', data: { id: i.id } }; }, empty: ui.empty('Aucune facture'), cols: [
          { label: 'Numéro', cell: function (i) { return h`<span class="mono">${i.id}</span>`; } }, { label: 'Émise le', cell: function (i) { return F.date(i.issueDate); } }, { label: 'Montant', cls: 'right', cell: function (i) { return ui.money(i.total, i.currency); } }, { label: 'État', cell: function (i) { return ui.status('invoice', S.invoiceState(i)); } }] }) })}
      </div><div class="stack">
        ${ui.card({ title: 'Fiche', body: ui.dl([['Ville', c.city + ', ' + c.country], ['Effectif', c.employees ? F.num(c.employees) + ' salariés' : null], ['Financeur', c.opco || (c.siteId === 'ABJ' ? 'FDFP' : null)], ['Conseiller', c.ownerId ? S.name('staff', c.ownerId) : null], ['Client depuis', F.date(c.createdAt)]]) })}
        ${ui.card({ title: 'Contacts', flush: true, body: h`<div class="list">${(c.contactIds || []).map(function (pid) { var p = TR.get('people', pid); return p ? h`<div class="list__item" data-action="nav" data-page="contact" data-id="${p.id}">${ui.avatar(p.name)}<div class="list__main"><div class="list__title">${p.name}</div><div class="list__sub">${p.jobTitle} · ${p.email}</div></div></div>` : ''; })}</div>` })}
        ${ui.card({ title: 'Opportunités', flush: true, body: opps.length ? h`<div class="list">${opps.slice(0, 8).map(function (o) { return h`<div class="list__item" data-action="nav" data-page="opportunite" data-id="${o.id}"><div class="list__main"><div class="list__title">${S.name('programmes', o.programmeId)}</div><div class="list__sub">${F.date(o.createdAt)} · ${F.money(o.amount, o.currency)}</div></div>${ui.status('opp', o.stage)}</div>`; })}</div>` : ui.empty('Aucune opportunité') })}
        ${ui.card({ title: 'Le fil', cls: 'card--thread', body: ui.thread(S.thread({ companyId: id }), { max: 12 }) })}
      </div></div></div>`;
    }
  });
  TR.route('contact', {
    title: 'Contact', space: 'bo', parent: 'comptes',
    render: function (id) {
      var p = TR.get('people', id);
      if (!p) return ui.empty('Contact introuvable', ui.link('comptes', null, 'Retour aux contacts'));
      var enrols = TR.where('enrolments', function (e) { return e.personId === id; }), opps = TR.where('opportunities', function (o) { return o.personId === id; }), certs = TR.where('certificates', function (c) { return c.personId === id; });
      return h`${ui.pageHead({ crumbs: [['Comptes et contacts', 'comptes'], [p.name]], eyebrow: p.jobTitle + (p.companyId ? ' · ' + S.name('companies', p.companyId) : ''), title: p.name, actions: p.kinds.map(function (k) { return ui.pill({ prospect: 'Prospect', contact: 'Contact d’entreprise', apprenant: 'Apprenant', alumni: 'Ancien participant' }[k] || k, k === 'apprenant' ? 'info' : k === 'alumni' ? 'thread' : 'neutral', true); }) })}
      <div class="grid grid--side"><div class="stack">
        ${ui.card({ title: 'Coordonnées', body: ui.dl([['E-mail', h`<span class="mono">${p.email}</span>`], ['Téléphone', p.phone], ['Ville', p.city + ', ' + p.country], p.companyId ? ['Entreprise', ui.link('compte', p.companyId, S.name('companies', p.companyId))] : ['Entreprise', 'Particulier'], ['Origine', p.source], ['Créé le', F.date(p.createdAt)], ['Consentement', p.consent ? 'Communications acceptées' : 'Refusé']]) })}
        ${ui.card({ title: 'Comptes et accès', sub: 'créés automatiquement', body: ui.dl([['Microsoft 365', p.m365 ? ui.pill('Compte actif', 'good') : ui.pill('Pas de compte', 'neutral')], ['Moodle', p.moodle ? ui.pill('Inscrit aux cours', 'good') : ui.pill('Non inscrit', 'neutral')], ['Portail', enrols.length ? ui.pill('Accès ouvert', 'good') : ui.pill('Pas d’accès', 'neutral')]]) })}
        ${certs.length ? ui.card({ title: 'Diplômes et attestations', flush: true, body: h`<div class="list">${certs.map(function (c) { return h`<div class="list__item" data-action="cert.open" data-id="${c.id}">${ui.icon('certifications')}<div class="list__main"><div class="list__title">${c.title}</div><div class="list__sub">${F.date(c.issuedAt)} · <span class="mono">${c.code}</span></div></div></div>`; })}</div>` }) : ''}
      </div><div class="stack">
        ${ui.card({ title: 'Parcours de formation', flush: true, body: enrols.length ? h`<div class="list">${enrols.map(function (e) { var s = TR.get('sessions', e.sessionId); return h`<div class="list__item" data-action="nav" data-page="dossier" data-id="${e.id}"><div class="list__main"><div class="list__title">${S.name('programmes', e.programmeId)}</div><div class="list__sub">${e.id} · ${s.id} · ${F.range(s.start, s.end)}</div></div>${ui.status('enrol', e.status)}</div>`; })}</div>` : ui.empty('Pas encore d’inscription') })}
        ${opps.length ? ui.card({ title: 'Opportunités', flush: true, body: h`<div class="list">${opps.map(function (o) { return h`<div class="list__item" data-action="nav" data-page="opportunite" data-id="${o.id}"><div class="list__main"><div class="list__title">${o.title}</div><div class="list__sub">${F.date(o.createdAt)} · ${F.money(o.amount, o.currency)}</div></div>${ui.status('opp', o.stage)}</div>`; })}</div>` }) : ''}
        ${ui.card({ title: 'Le fil', sub: 'tout ce qui concerne cette personne, tous services confondus', cls: 'card--thread', body: ui.thread(S.thread({ personId: id }), { max: 30 }) })}
      </div></div>`;
    }
  });

  /* ---------- Site web public : la porte d'entrée des demandes ---------- */
  TR.on('site.pick', function (d) { var v = TR.vs('site-web'); v.programmeId = d.id; v.sent = null; var el = document.getElementById('site-form'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  TR.on('site.again', function () { TR.vs('site-web').sent = null; });
  TR.on('site.toCrm', function (d) { TR.db.ctx.space = 'bo'; TR.go('opportunite', d.id); });
  TR.route('site-web', {
    title: 'Site web', space: 'site', nav: { label: 'Formations et contact', icon: 'globe', order: 1 },
    render: function () {
      var v = TR.vs('site-web', { programmeId: 'LEAD', sent: null }), s = TR.db.settings;
      var progs = TR.all('programmes').filter(function (p) { return !p.intra; });
      var cards = progs.slice(0, 9).map(function (p) {
        var next = upcoming(p.id)[0];
        return h`<div class="card"><div class="card__body"><div class="row row--between row--top"><div>${ui.pill(p.family, p.family === 'Diplômant' ? 'accent' : p.family === 'Certifiant' ? 'info' : 'neutral', true)}</div>${p.cpf ? ui.chip('Éligible CPF') : ''}</div><h3 style="margin-top:10px">${p.title}</h3><p class="small muted" style="margin-top:6px">${p.durationDays} jours · ${p.modality}${p.level ? ' · ' + p.level : ''}</p><p class="small" style="margin-top:8px">${next ? h`Prochaine session : <strong>${F.date(next.start)}</strong>, ${TR.get('sites', next.siteId).name}` : 'Dates sur demande'}</p><div class="row row--between" style="margin-top:12px"><span class="strong num">${F.money(p.priceEUR, 'EUR')}</span>${ui.btn('Demander la brochure', 'site.pick', { id: p.id }, { sm: true })}</div></div></div>`;
      });
      var sent = v.sent ? TR.get('opportunities', v.sent) : null;
      return h`<div class="stack stack--lg"><div class="hero"><h1>Faites grandir vos dirigeants et vos managers</h1><p>${s.tenantName} — executive MBA, cycles certifiants et formations courtes à Paris, Lyon et Abidjan, en présentiel et à distance.</p></div>
      <div class="grid grid--3">${cards}</div>
      <div id="site-form">${sent ? ui.card({ cls: 'card--accent', body: h`<div class="stack"><h2>Merci, votre demande est enregistrée.</h2><p>Un accusé de réception vient de vous être envoyé avec la brochure. Un conseiller vous rappelle sous deux jours ouvrés.</p>${ui.callout(h`<strong>Côté équipe, au même instant :</strong> la demande est une opportunité <span class="mono">${sent.id}</span> dans le CRM, ${sent.ownerId ? h`attribuée à ${S.name('staff', sent.ownerId)}` : 'en attente d’attribution'}, avec une tâche de rappel. Aucune ressaisie, aucun flux externe.`, 'thread', 'thread')}<div class="row">${ui.btn('Voir la demande dans le CRM', 'site.toCrm', { id: sent.id }, { tone: 'primary', icon: 'arrow' })}${ui.btn('Envoyer une autre demande', 'site.again')}</div></div>` }) : ui.card({ title: 'Recevoir la brochure et être rappelé', body: h`<form data-submit="lead.create" class="stack"><input type="hidden" name="source" value="Site web"><div class="form-grid">
        ${ui.field('Prénom', ui.input('firstName', '', { required: true }))}${ui.field('Nom', ui.input('lastName', '', { required: true }))}
        ${ui.field('E-mail professionnel', ui.input('email', '', { required: true, type: 'email' }))}${ui.field('Téléphone', ui.input('phone', ''))}
        ${ui.field('Entreprise', ui.input('companyName', '', { placeholder: 'Facultatif' }))}${ui.field('Nombre de participants', ui.input('seats', 1, { type: 'number', min: 1 }))}
        ${ui.field('Formation', ui.select('programmeId', progs.map(function (p) { return { id: p.id, label: p.title }; }), v.programmeId))}${ui.field('Site souhaité', ui.select('siteId', TR.all('sites').map(function (x) { return { id: x.id, label: x.name }; }), 'PAR'))}
        ${ui.field('Votre projet', ui.textarea('message', '', { placeholder: 'Quelques mots sur votre besoin' }), null, 'span-2')}</div>
        ${ui.check('consent', 'J’accepte d’être recontacté au sujet de ma demande. Mes données ne sont pas transmises à des tiers.', true)}
        <div>${ui.btn('Envoyer ma demande', null, null, { tone: 'primary', icon: 'send', submit: true })}</div></form>` })}</div></div>`;
    }
  });
})();
