/* Inscriptions et dossier d'inscription.
   La liste est un entonnoir : chaque statut est un filtre, du premier dossier ouvert au parcours terminé.
   Le dossier réunit ce qui vivait dans le classeur partagé, le suivi des pièces, l'outil de scolarité et
   les relances par e-mail : pièces, admission, financement, documents, validation, assiduité, accessibilité.
   Chaque geste laisse une trace dans le fil du dossier. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  /* ---------- Repères communs ---------- */
  function ty(s) { return String(s == null ? '' : s).replace(/'/g, '’'); } // certains libellés du socle gardent l'apostrophe droite
  function has(page) { return !!TR.routes[page]; }
  function lnk(page, id, label) { return has(page) ? ui.link(page, id, label) : label; }
  function num(v) { var x = parseFloat(String(v == null ? '' : v).replace(/[\s  ]/g, '').replace(',', '.')); return isNaN(x) ? NaN : x; }
  function r2(x) { return Math.round(x * 100) / 100; }
  function sel(cond) { return cond ? TR.raw('selected') : ''; }
  function isPending(e) { return R.pendingStatuses.indexOf(e.status) !== -1; }
  function isOpen(e) { return isPending(e) || e.status === 'admis'; } // dossier encore modifiable : pas validé, pas clos
  function selective(p) { return p.family === 'Diplômant' || p.family === 'Certifiant' || p.family === 'VAE'; }
  function certifying(p) { return p.family === 'Diplômant' || p.family === 'Certifiant'; }
  function refs(e) { return { personId: e.personId, companyId: e.companyId, enrolmentId: e.id, sessionId: e.sessionId }; }
  function short(type) { return R.meta('funding', type).short; }
  function day(iso) { return TR.cal.JOURS[D.dow(iso) - 1] + ' ' + F.date(iso, 'court'); }
  function starts(iso) {
    var n = D.diff(iso, D.today());
    return n === 0 ? 'démarre aujourd’hui' : n === 1 ? 'démarre demain' : n > 1 && n < 60 ? 'démarre dans ' + n + ' j' : n < 0 ? 'a démarré le ' + F.date(iso) : 'démarre le ' + F.date(iso);
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function brk(s) { return TR.raw(TR.esc(s).replace(/([\/@])/g, '$1<wbr>')); } // adresses et chemins : coupure après « / » ou « @ »
  function soonOpen(e, s, T) { return isOpen(e) && s.start >= T && D.diff(s.start, T) <= 21; }
  var FEM = { convention: 1, convocation: 1, attestation_fin: 1, feuille_emargement: 1, facture: 1 };
  function fem(type) { return FEM[type] ? 'e' : ''; }
  function docName(type) { return ty(R.docTypes[type] || type); }
  function kindOf(e) {
    return e.companyId
      ? { type: 'convention', name: 'convention de formation', the: 'la convention', The: 'La convention', e: 'e', piece: 'Convention de formation signée' }
      : { type: 'contrat', name: 'contrat de formation professionnelle', the: 'le contrat', The: 'Le contrat', e: '', piece: 'Contrat de formation signé' };
  }
  function account(person) { // même règle de nommage que la création automatique du compte
    return TR.norm(person.firstName).replace(/[^a-z]/g, '') + '.' + TR.norm(person.lastName).replace(/[^a-z]/g, '') + '@apprenants.institut-demo.example';
  }
  function referent() { return TR.find('staff', function (x) { return x.role === 'Qualité'; }) || TR.all('staff')[0]; }
  function rule(trigger) { return TR.find('automations', function (a) { return a.trigger === trigger; }); }

  /* Part d'une inscription dans les factures : une facture d'entreprise peut regrouper plusieurs apprenants,
     on ne retient donc que la ligne du dossier et sa quote-part des règlements. */
  if (!S.enrolmentInvoices) S.enrolmentInvoices = function (enrolmentId) {
    var o = { rows: [], planned: 0, invoiced: 0, paid: 0, due: 0, late: 0, issued: 0 };
    TR.all('invoices').forEach(function (i) {
      var hit = false, amt = 0;
      for (var k = 0; k < i.lines.length; k++) if (i.lines[k].enrolmentId === enrolmentId) { hit = true; amt += i.lines[k].amount; }
      if (!hit) return;
      var ratio = i.subtotal ? amt / i.subtotal : 1, share = r2(i.total * ratio), paid = r2((i.paid || 0) * ratio), state = S.invoiceState(i);
      o.rows.push({ invoice: i, amount: amt, share: share, paid: paid, state: state, grouped: i.lines.length > 1 });
      if (i.status === 'annulee') return;
      if (i.status === 'prevue') { o.planned += share; return; }
      o.issued++; o.invoiced += share; o.paid += paid; o.due += share - paid;
      if (state === 'en_retard') o.late += share - paid;
    });
    o.rows = TR.sortBy(o.rows, function (r) { return r.invoice.issueDate + r.invoice.id; });
    return o;
  };

  /* =====================================================================================
     Liste des inscriptions
     ===================================================================================== */
  var EXIT = { abandon: 1, annule: 1 }, RANK = {};
  R.enrolStatuses.forEach(function (st, i) { RANK[st.id] = i; });
  var SORTS = [{ id: 'urgence', label: 'Tri : démarrage le plus proche' }, { id: 'recent', label: 'Tri : dossiers les plus récents' }, { id: 'dossier', label: 'Tri : dossiers les moins complets' }];
  function listVs() { return TR.vs('inscriptions', { status: '', programme: '', session: '', funding: '', q: '', soon: '', sort: 'urgence', limit: 50, limitKey: '' }); }

  function funnel(v, by, total, amount, cur) {
    var all = h`<button type="button" class="ins-funnel__step ins-funnel__step--all${v.status ? '' : ' is-active'}" aria-pressed="${!v.status}" data-action="vs" data-page="inscriptions" data-key="status" data-value=""><span class="ins-funnel__label">Tous les dossiers</span><span class="ins-funnel__n">${F.num(total)}</span><span class="ins-funnel__sub">${F.kmoney(amount, cur)}</span></button>`;
    return h`<div class="ins-funnel" role="group" aria-label="Filtrer par statut">${all}${R.enrolStatuses.map(function (st) {
      var b = by[st.id], on = v.status === st.id;
      return h`<button type="button" class="ins-funnel__step ins-funnel__step--${st.tone}${on ? ' is-active' : ''}${EXIT[st.id] ? ' ins-funnel__step--exit' : ''}" aria-pressed="${on}" data-action="vs" data-page="inscriptions" data-key="status" data-value="${on ? '' : st.id}"><span class="ins-funnel__label">${st.label}</span><span class="ins-funnel__n">${F.num(b.n)}</span><span class="ins-funnel__sub">${b.n ? F.kmoney(b.amount, cur) : '—'}</span></button>`;
    })}</div>`;
  }

  TR.on('ins.more', function (d) { var v = listVs(); v.limit = (v.limitKey === d.sig ? v.limit : 50) + 50; v.limitKey = d.sig; });
  TR.on('ins.reset', function () { var v = listVs(); v.status = ''; v.programme = ''; v.session = ''; v.funding = ''; v.q = ''; v.soon = ''; });

  TR.route('inscriptions', {
    title: 'Inscriptions', space: 'bo',
    nav: { group: 'Scolarité', label: 'Inscriptions', icon: 'inscriptions', order: 40, badge: function () { var n = TR.count('enrolments', function (e) { return S.inScope(e) && isPending(e); }); return n ? { n: n, warn: true } : null; } },
    render: function () {
      var v = listVs(), T = D.today(), cur = S.cur(), urgent = 0, total = 0, amount = 0, by = {};
      var sess = v.session ? TR.get('sessions', v.session) : null;
      if (sess && ((v.programme && sess.programmeId !== v.programme) || !S.inScope(sess))) sess = null;
      R.enrolStatuses.forEach(function (st) { by[st.id] = { n: 0, amount: 0 }; });
      /* Une seule passe : périmètre, filtres hors statut, compteurs de l'entonnoir. */
      var base = [];
      TR.all('enrolments').forEach(function (e) {
        if (!S.inScope(e)) return;
        var s = TR.get('sessions', e.sessionId), soon = soonOpen(e, s, T);
        if (soon) urgent++;
        if (v.programme && e.programmeId !== v.programme) return;
        if (sess && e.sessionId !== sess.id) return;
        if (v.funding && !e.funding.some(function (f) { return f.type === v.funding; })) return;
        if (v.soon && !soon) return;
        var person = TR.get('people', e.personId);
        if (v.q && !TR.match(person.name + ' ' + person.email + ' ' + (e.companyId ? S.name('companies', e.companyId) : 'particulier') + ' ' + e.id, v.q)) return;
        var p = TR.get('programmes', e.programmeId), a = S.conv(e.price, e.currency);
        by[e.status].n++; by[e.status].amount += a; total++; amount += a;
        base.push({ e: e, s: s, p: p, person: person, d: R.dossier(e, p), soon: soon });
      });
      var rows = v.status ? base.filter(function (r) { return r.e.status === v.status; }) : base;
      rows.forEach(function (r) {
        if (v.sort === 'recent') { r.k1 = -D.diff(r.e.createdAt, '2000-01-01'); r.k2 = 0; }
        else if (v.sort === 'dossier') { r.k1 = r.d.done / r.d.total; r.k2 = D.diff(r.s.start, T); }
        else { r.k1 = r.s.start >= T ? D.diff(r.s.start, T) : 100000 + D.diff(T, r.s.start); r.k2 = RANK[r.e.status]; }
      });
      rows.sort(function (a, b) { return a.k1 - b.k1 || a.k2 - b.k2 || (a.e.id < b.e.id ? -1 : 1); });
      var sig = [v.status, v.programme, v.session, v.funding, v.q, v.soon, v.sort, S.siteId()].join('|'), limit = v.limitKey === sig ? v.limit : 50;
      var filtered = v.status || v.programme || sess || v.funding || v.q || v.soon;
      var progs = TR.all('programmes').map(function (p) { return { id: p.id, label: p.title }; });
      var sessions = TR.sortBy(TR.where('sessions', function (s) { return S.inScope(s) && (!v.programme || s.programmeId === v.programme); }), function (s) { return s.start; }, true)
        .map(function (s) { return { id: s.id, label: (v.programme ? '' : S.name('programmes', s.programmeId) + ' — ') + TR.get('sites', s.siteId).name + ' · ' + F.date(s.start) + ' · ' + s.id }; });
      return h`${ui.pageHead({
        eyebrow: 'Scolarité', title: 'Inscriptions',
        sub: 'Chaque opportunité gagnée ouvre un dossier ici, sans ressaisie. Pièces, admission, financement, convention : le dossier avance étape par étape, et la signature électronique valide l’inscription.',
        actions: ui.btn('Nouvelle inscription', 'ins.new', null, { tone: 'primary', icon: 'plus' })
      })}
      <div class="stack">
        ${urgent && !v.soon ? h`<div class="callout callout--warn ins-next">${ui.icon('alert')}<div class="grow"><strong>${F.plural(urgent, 'dossier à finaliser', 'dossiers à finaliser')} à moins de 21 jours du démarrage.</strong> Pièces manquantes ou ${urgent > 1 ? 'conventions non signées' : 'convention non signée'} : ce sont les dossiers à traiter en premier.</div>${ui.btn('Afficher ces dossiers', 'vs', { page: 'inscriptions', key: 'soon', value: '1' }, { sm: true })}</div>` : ''}
        ${funnel(v, by, total, amount, cur)}
        <div><div class="filters ins-filters">${ui.search('inscriptions', 'q', v.q, 'Apprenant, entreprise ou numéro de dossier…')}${ui.filter('inscriptions', 'programme', progs, v.programme, 'Tous les programmes')}${ui.filter('inscriptions', 'session', sessions, sess ? sess.id : '', 'Toutes les sessions')}${ui.filter('inscriptions', 'funding', R.fundingTypes.map(function (f) { return { id: f.id, label: f.short }; }), v.funding, 'Tous les financements')}</div>
          <div class="filters ins-filters ins-filters--2"><button type="button" class="ins-toggle${v.soon ? ' is-active' : ''}" aria-pressed="${!!v.soon}" data-action="vs" data-page="inscriptions" data-key="soon" data-value="${v.soon ? '' : '1'}">${ui.icon('clock')}À finaliser sous 21 jours${urgent ? h`<span class="count">${urgent}</span>` : ''}</button>
          ${ui.filter('inscriptions', 'sort', SORTS, v.sort)}${filtered ? ui.btn('Réinitialiser', 'ins.reset', null, { tone: 'ghost', sm: true, icon: 'refresh' }) : ''}<span class="grow"></span><span class="small muted ins-count">${F.plural(rows.length, 'dossier')} · ${F.money(TR.sum(rows, function (r) { return S.conv(r.e.price, r.e.currency); }), cur)}</span></div>
        ${ui.card({ flush: true, body: h`${ui.table({
          rows: rows.slice(0, limit), max: limit, rowAction: function (r) { return { page: 'dossier', id: r.e.id }; },
          empty: h`<div class="empty"><strong>Aucun dossier ne correspond</strong>Élargissez la recherche ou changez de statut dans l’entonnoir.<div style="margin-top:12px">${ui.btn('Réinitialiser les filtres', 'ins.reset', null, { sm: true, icon: 'refresh' })}</div></div>`,
          cols: [
            { label: 'Apprenant', cell: function (r) { return ui.who(r.person.name, r.e.companyId ? S.name('companies', r.e.companyId) : 'Particulier'); } },
            { label: 'Programme et session', cell: function (r) { return h`<div class="strong">${r.p.title}</div><div class="sub">${TR.get('sites', r.s.siteId).name} · ${r.s.label} · <span class="mono">${r.s.id}</span></div>`; } },
            { label: 'Démarrage', cell: function (r) { return h`<span class="nowrap num">${F.date(r.s.start)}</span><div class="sub nowrap${r.soon ? ' ins-late' : ''}">${r.s.start >= T ? ty(F.rel(r.s.start)) : r.s.end < T ? 'session terminée' : 'session en cours'}</div>`; } },
            { label: 'Financeurs', cell: function (r) { return h`<div class="ins-chips">${r.e.funding.map(function (f) { return ui.chip(short(f.type)); })}</div>`; } },
            { label: 'Prix', cls: 'right', cell: function (r) { return ui.money(r.e.price, r.e.currency); } },
            { label: 'Dossier', cell: function (r) { return h`<div class="ins-meter">${ui.meter(r.d.done, r.d.total, r.d.done + ' / ' + r.d.total, r.d.complete ? 'good' : r.soon ? 'bad' : 'warn')}</div>`; } },
            { label: 'État', cell: function (r) { return h`${ui.status('enrol', r.e.status)}${r.e.waitlist && isPending(r.e) ? h`<div style="margin-top:3px">${ui.pill('Liste d’attente', 'warn', true)}</div>` : ''}`; } }
          ]
        })}${rows.length > limit ? h`<div class="table-count ins-pager"><span>${F.num(limit)} dossiers affichés sur ${F.num(rows.length)}</span>${ui.btn('Afficher les 50 suivants', 'ins.more', { sig: sig }, { sm: true })}</div>` : rows.length ? h`<div class="table-count">${F.plural(rows.length, 'dossier affiché', 'dossiers affichés')}${filtered ? ' pour cette sélection' : ''}</div>` : ''}` })}</div>
      </div>`;
    }
  });

  /* =====================================================================================
     Nouvelle inscription (fenêtre) : la fenêtre vit hors de l'écran, ses zones sont donc repeintes ici
     ===================================================================================== */
  var N = null; // brouillon en cours de saisie
  function upcoming(programmeId) {
    var T = D.today();
    return TR.sortBy(TR.where('sessions', function (s) { return S.inScope(s) && s.start >= T && (s.status === 'planifiee' || s.status === 'confirmee') && !s.intraCompanyId && (!programmeId || s.programmeId === programmeId); }), function (s) { return s.start + s.id; });
  }
  function paint(id, html) { var el = document.getElementById(id); if (el) el.innerHTML = html.toString(); }
  /* Personne et entreprise telles que saisies à cet instant. */
  function newCtx() {
    if (N.mode === 'existing') {
      var p = N.personId ? TR.get('people', N.personId) : null;
      return { person: p, company: p && p.companyId ? TR.get('companies', p.companyId) : null };
    }
    var name = (N.firstName + ' ' + N.lastName).trim(), c = N.company.trim();
    return { person: { name: name || 'L’apprenant' }, company: c ? TR.find('companies', function (x) { return TR.norm(x.name) === TR.norm(c); }) || { id: null, name: c, opco: null, frameworkAgreement: false } : null };
  }
  function basePrice(s, company) { // un accord-cadre ouvre droit à 10 % de remise, comme sur les devis
    if (!company || !company.frameworkAgreement) return s.price;
    var u = s.currency === 'XOF' ? 1000 : 10;
    return Math.round((s.price * 0.9) / u) * u;
  }
  function presets(s, p, company) {
    var eur = s.currency === 'EUR', l = [];
    if (company) {
      l.push({ id: 'entreprise', label: 'Entreprise — prise en charge totale' });
      l.push(eur ? { id: 'opco', label: 'OPCO et entreprise — ' + (company.opco || 'OPCO à préciser') } : { id: 'fdfp', label: 'FDFP et entreprise' });
    }
    if (eur && p.cpf) l.push({ id: 'cpf', label: 'CPF et reste à charge de l’apprenant' });
    if (eur && p.durationDays > 5) l.push({ id: 'transitions_pro', label: 'Transitions Pro — projet de transition professionnelle' });
    l.push({ id: 'personnel', label: 'Financement personnel' });
    return l;
  }
  /* Plan de financement proposé selon le type de payeur ; il se modifie ensuite dans le dossier. */
  function plan(preset, price, s, person, company) {
    var u = s.currency === 'XOF' ? 1000 : 50, half = Math.round(price / 2 / u) * u, cid = company ? company.id : null;
    if (preset === 'entreprise') return [{ type: 'entreprise', label: company.name, companyId: cid, amount: price }];
    if (preset === 'opco') return [{ type: 'opco', label: company.opco || 'OPCO', companyId: cid, amount: half }, { type: 'entreprise', label: company.name, companyId: cid, amount: price - half }];
    if (preset === 'fdfp') return [{ type: 'fdfp', label: 'FDFP', companyId: cid, amount: half }, { type: 'entreprise', label: company.name, companyId: cid, amount: price - half }];
    if (preset === 'transitions_pro') return [{ type: 'transitions_pro', label: 'Transitions Pro', companyId: null, amount: price }];
    if (preset === 'cpf') {
      var cpf = Math.min(price, 5000), l = [{ type: 'cpf', label: 'CPF — Caisse des Dépôts', companyId: null, amount: cpf }];
      if (price - cpf > 0) l.push({ type: 'personnel', label: person.name, companyId: null, amount: price - cpf });
      return l;
    }
    return [{ type: 'personnel', label: person.name, companyId: null, amount: price }];
  }
  var COMPANY_PAYS = { entreprise: 1, opco: 1, fdfp: 1 };

  function nin(key, o) {
    return h`<input class="input" name="${key}" id="ins-new-${key}" type="${o.type || 'text'}" value="${N[key]}" ${o.required ? TR.raw('required') : ''} ${o.placeholder ? TR.raw('placeholder="' + TR.esc(o.placeholder) + '"') : ''} data-input="ins.new.field" data-key="${key}" autocomplete="off">`;
  }
  function newResults() {
    var q = N.q.trim(), l, title;
    if (q.length >= 2) {
      l = TR.sortBy(TR.where('people', function (p) { return TR.match(p.name + ' ' + p.email + ' ' + (p.companyId ? S.name('companies', p.companyId) : ''), q); }), function (p) { return p.lastName + p.firstName; });
      title = F.plural(l.length, 'personne trouvée', 'personnes trouvées');
    } else {
      l = TR.sortBy(TR.where('people', function (p) { return p.kinds.indexOf('prospect') !== -1; }), function (p) { return p.createdAt + p.id; }, true);
      title = 'Derniers prospects enregistrés';
    }
    if (!l.length) return h`<div class="empty"><strong>Aucune personne ne correspond à « ${q} »</strong>Passez sur « Nouvelle personne » : la fiche sera créée en même temps que le dossier.</div>`;
    var KIND = { prospect: 'Prospect', contact: 'Contact d’entreprise', apprenant: 'Apprenant', alumni: 'Ancien participant' };
    return h`<div class="ins-results__title">${title}</div><div class="list">${l.slice(0, 6).map(function (p) {
      var k = p.kinds[p.kinds.length - 1];
      return h`<button type="button" class="list__item ins-result" data-action="ins.new.pick" data-id="${p.id}">${ui.avatar(p.name)}<span class="list__main"><span class="list__title">${p.name}</span><span class="list__sub">${p.jobTitle || 'Fonction non renseignée'} · ${p.companyId ? S.name('companies', p.companyId) : 'particulier'} · ${p.email}</span></span>${ui.pill(KIND[k] || k, k === 'apprenant' ? 'info' : k === 'alumni' ? 'thread' : 'neutral', true)}</button>`;
    })}</div>${l.length > 6 ? h`<div class="ins-results__more">${F.plural(l.length - 6, 'autre résultat', 'autres résultats')} : précisez la recherche.</div>` : ''}`;
  }
  function newPerson() {
    var seg = h`<div class="seg" role="group" aria-label="Apprenant">${[['existing', 'Personne existante'], ['new', 'Nouvelle personne']].map(function (m) {
      return h`<button type="button" class="${N.mode === m[0] ? 'is-active' : ''}" aria-pressed="${N.mode === m[0]}" data-action="ins.new.mode" data-mode="${m[0]}">${m[1]}</button>`;
    })}</div>`;
    if (N.mode === 'new') return h`${seg}<div class="form-grid">
      ${ui.field('Prénom', nin('firstName', { required: true }))}${ui.field('Nom', nin('lastName', { required: true }))}
      ${ui.field('E-mail', nin('email', { required: true, type: 'email' }), 'Sert à retrouver un contact existant : pas de doublon.')}${ui.field('Entreprise', nin('company', { placeholder: 'Laisser vide pour un particulier' }), 'Créée dans les comptes si elle n’existe pas encore.')}</div>`;
    var p = N.personId ? TR.get('people', N.personId) : null;
    if (!p) return h`${seg}<div class="field"><label for="ins-new-q">Rechercher parmi les ${F.num(TR.count('people'))} personnes de la base</label><input class="input" type="search" id="ins-new-q" placeholder="Nom, e-mail ou entreprise…" value="${N.q}" data-input="ins.new.q" autocomplete="off"></div><div id="ins-new-results" class="ins-results">${newResults()}</div>`;
    var prior = TR.where('enrolments', function (e) { return e.personId === p.id; });
    return h`${seg}<div class="ins-picked">${ui.who(p.name, (p.jobTitle || 'Fonction non renseignée') + ' · ' + (p.companyId ? S.name('companies', p.companyId) : 'particulier'))}<span class="mono ins-picked__mail">${p.email}</span>${ui.btn('Changer', 'ins.new.unpick', null, { sm: true })}</div>
      ${prior.length ? h`<p class="small muted">Déjà ${F.plural(prior.length, 'dossier')} : ${TR.join(prior.slice(0, 3).map(function (e) { return h`${S.name('programmes', e.programmeId)} (${R.label('enrol', e.status).toLowerCase()})`; }), ', ')}${prior.length > 3 ? '…' : ''}.</p>` : ''}`;
  }
  function newSessionSelect() {
    var list = upcoming(N.programmeId);
    if (!N.sessionId || !list.some(function (s) { return s.id === N.sessionId; })) N.sessionId = list.length ? list[0].id : null;
    if (!list.length) return h`<div class="callout callout--warn">${ui.icon('alert')}<div>Aucune session à venir sur ce périmètre. Planifiez-en une depuis le catalogue.</div></div>`;
    return h`<select class="select" name="sessionId" id="ins-new-sessionId" data-input="ins.new.session" required>${list.map(function (s) {
      var i = S.sessionInfo(s);
      return h`<option value="${s.id}" ${sel(s.id === N.sessionId)}>${N.programmeId ? '' : S.name('programmes', s.programmeId) + ' — '}${TR.get('sites', s.siteId).name} · ${F.range(s.start, s.end)} · ${i.free ? F.plural(i.free, 'place restante', 'places restantes') : 'complète'}</option>`;
    })}</select>`;
  }
  function newSessionInfo() {
    var s = N.sessionId ? TR.get('sessions', N.sessionId) : null;
    if (!s) return '';
    var i = S.sessionInfo(s), full = i.free <= 0, wl = TR.count('enrolments', function (e) { return e.sessionId === s.id && e.waitlist && isPending(e); });
    return h`<div class="ins-sess"><div class="ins-sess__main"><div class="strong">${S.sessionLabel(s)}</div><div class="small muted"><span class="mono">${s.id}</span> · ${TR.get('sites', s.siteId).label} · ${F.range(s.start, s.end)} · ${s.modality} · ${starts(s.start)}</div></div>
      <div class="ins-sess__fill">${ui.meter(i.seats, s.capacity, i.seats + ' / ' + s.capacity, full ? 'bad' : i.fill >= 0.85 ? 'warn' : null)}<div class="small ${full ? 'ins-late' : 'muted'}">${full ? 'Session complète' : F.plural(i.free, 'place restante', 'places restantes')}${i.pending ? ' · ' + F.plural(i.pending, 'dossier en cours', 'dossiers en cours') : ''}</div></div></div>
      ${full ? h`<div class="callout callout--warn">${ui.icon('alert')}<div><strong>Cette session est complète.</strong> Le dossier ne peut être ouvert qu’en liste d’attente : l’admission attendra qu’une place se libère${wl ? ' (' + F.plural(wl, 'dossier déjà en attente', 'dossiers déjà en attente') + ')' : ''}.<label class="check" style="margin-top:8px"><input type="checkbox" name="waitlist" id="ins-new-waitlist" data-input="ins.new.waitlist" ${N.waitlist ? TR.raw('checked') : ''}><span>Inscrire en liste d’attente</span></label></div></div>` : ''}`;
  }
  function newPlan() {
    var s = N.sessionId ? TR.get('sessions', N.sessionId) : null;
    if (!s) return '';
    var c = newCtx(), price = N.price != null ? num(N.price) : basePrice(s, c.company);
    if (!(price > 0)) return h`<div class="callout callout--warn">${ui.icon('alert')}<div>Indiquez un prix supérieur à zéro.</div></div>`;
    var lines = plan(N.preset, price, s, c.person || { name: 'L’apprenant' }, c.company), b2b = COMPANY_PAYS[lines[0].type] || (lines[1] && COMPANY_PAYS[lines[1].type]);
    return h`<div class="ins-plan">${lines.map(function (f) { return h`<div class="ins-plan__line">${ui.chip(short(f.type))}<span class="grow">${f.label}</span><span class="num muted">${F.pct(f.amount / price)}</span><span class="num strong ins-plan__amt">${F.money(f.amount, s.currency)}</span></div>`; })}</div>
      <p class="small muted">${b2b ? 'Une convention de formation sera établie avec ' + c.company.name + '.' : 'Un contrat de formation professionnelle sera établi avec l’apprenant.'} Le plan reste modifiable dans le dossier jusqu’à la validation.</p>`;
  }
  function newFunding() {
    var s = N.sessionId ? TR.get('sessions', N.sessionId) : null;
    if (!s) return h`<p class="small muted">Le financement se propose une fois la session choisie.</p>`;
    var p = TR.get('programmes', s.programmeId), c = newCtx(), opts = presets(s, p, c.company), def = basePrice(s, c.company), ent = TR.get('entities', s.entityId);
    if (!opts.some(function (o) { return o.id === N.preset; })) N.preset = opts[0].id;
    return h`<div class="form-grid">${ui.field('Financement prévu', h`<select class="select" name="preset" id="ins-new-preset" data-input="ins.new.preset">${opts.map(function (o) { return h`<option value="${o.id}" ${sel(o.id === N.preset)}>${o.label}</option>`; })}</select>`, c.company ? null : 'Les prises en charge par l’entreprise se proposent dès qu’une entreprise est rattachée.')}
      ${ui.field('Prix convenu (' + (s.currency === 'XOF' ? 'F CFA' : '€') + (ent.vatRate ? ' hors taxes' : '') + ')', h`<input class="input num" name="price" id="ins-new-price" inputmode="decimal" value="${N.price != null ? N.price : def}" data-input="ins.new.price" autocomplete="off" required>`, c.company && c.company.frameworkAgreement ? 'Accord-cadre ' + c.company.name + ' : remise de 10 % sur le tarif de ' + F.money(s.price, s.currency) + '.' : 'Tarif public de la session : ' + F.money(s.price, s.currency) + '.')}</div>
      <div id="ins-new-plan">${newPlan()}</div>`;
  }
  function openNew() {
    var v = listVs(), list = upcoming(), preS = v.session && list.some(function (s) { return s.id === v.session; }) ? v.session : null;
    N = { mode: 'existing', q: '', personId: null, firstName: '', lastName: '', email: '', company: '', programmeId: !preS && v.programme && list.some(function (s) { return s.programmeId === v.programme; }) ? v.programme : '', sessionId: preS, preset: '', price: null, waitlist: false };
    var progs = TR.all('programmes').filter(function (p) { return list.some(function (s) { return s.programmeId === p.id; }); });
    ui.modal({
      title: 'Nouvelle inscription', size: 'lg',
      body: h`<form data-submit="ins.new.create" class="stack ins-new">
        <section><h4 class="ins-new__h"><span>1</span>Apprenant</h4><div id="ins-new-person" class="stack stack--sm">${newPerson()}</div></section>
        <section><h4 class="ins-new__h"><span>2</span>Session</h4><div class="stack stack--sm"><div class="form-grid">${ui.field('Programme', h`<select class="select" id="ins-new-programme" data-input="ins.new.programme"><option value="">Tous les programmes</option>${progs.map(function (p) { return h`<option value="${p.id}" ${sel(p.id === N.programmeId)}>${p.title}</option>`; })}</select>`)}${ui.field('Session à venir', h`<div id="ins-new-sessel">${newSessionSelect()}</div>`)}</div><div id="ins-new-sessinfo" class="stack stack--sm">${newSessionInfo()}</div></div></section>
        <section><h4 class="ins-new__h"><span>3</span>Financement</h4><div id="ins-new-funding" class="stack stack--sm">${newFunding()}</div></section>
        <div class="row ins-actions">${ui.btn('Annuler', 'modal.close')}${ui.btn('Ouvrir le dossier', null, null, { tone: 'primary', icon: 'check', submit: true })}</div></form>`
    });
  }
  function repaintPerson() { paint('ins-new-person', newPerson()); paint('ins-new-funding', newFunding()); }
  TR.on('ins.new', openNew);
  TR.on('ins.new.mode', function (d) { if (!N || N.mode === d.mode) return; N.mode = d.mode; repaintPerson(); var f = document.getElementById(N.mode === 'new' ? 'ins-new-firstName' : 'ins-new-q'); if (f) f.focus(); });
  TR.on('ins.new.pick', function (d) { if (!N) return; N.personId = d.id; repaintPerson(); });
  TR.on('ins.new.unpick', function () { if (!N) return; N.personId = null; repaintPerson(); var f = document.getElementById('ins-new-q'); if (f) f.focus(); });
  TR.onInput('ins.new.q', function (value) { if (!N) return; N.q = value; paint('ins-new-results', newResults()); });
  TR.onInput('ins.new.field', function (value, d) { if (!N) return; N[d.key] = value; if (d.key === 'company') paint('ins-new-funding', newFunding()); else if (d.key !== 'email') paint('ins-new-plan', newPlan()); });
  TR.onInput('ins.new.programme', function (value) { if (!N) return; N.programmeId = value; N.sessionId = null; N.price = null; N.waitlist = false; paint('ins-new-sessel', newSessionSelect()); paint('ins-new-sessinfo', newSessionInfo()); paint('ins-new-funding', newFunding()); });
  TR.onInput('ins.new.session', function (value) { if (!N) return; N.sessionId = value; N.price = null; N.waitlist = false; paint('ins-new-sessinfo', newSessionInfo()); paint('ins-new-funding', newFunding()); });
  TR.onInput('ins.new.preset', function (value) { if (!N) return; N.preset = value; paint('ins-new-plan', newPlan()); });
  TR.onInput('ins.new.price', function (value) { if (!N) return; N.price = value; paint('ins-new-plan', newPlan()); });
  TR.onInput('ins.new.waitlist', function (value) { if (N) N.waitlist = !!value; });
  TR.onSubmit('ins.new.create', function (v) {
    if (!N) return;
    var s = v.sessionId ? TR.get('sessions', v.sessionId) : null;
    if (!s) return ui.toast('Choisissez une session à venir', { tone: 'bad' });
    var p = TR.get('programmes', s.programmeId), info = S.sessionInfo(s), full = info.free <= 0, price = num(v.price);
    if (N.mode === 'existing' && !N.personId) return ui.toast('Choisissez l’apprenant', { tone: 'bad', text: 'Recherchez une personne existante ou passez sur « Nouvelle personne ».' });
    if (!(price > 0)) return ui.toast('Indiquez un prix supérieur à zéro', { tone: 'bad' });
    if (full && !v.waitlist) return ui.toast('Session complète', { tone: 'bad', text: 'Cochez « Inscrire en liste d’attente » ou choisissez une autre session.' });
    var known = N.mode === 'existing' ? TR.get('people', N.personId) : TR.find('people', function (x) { return TR.norm(x.email) === TR.norm(v.email); });
    var dup = known ? TR.find('enrolments', function (e) { return e.personId === known.id && e.sessionId === s.id && e.status !== 'annule' && e.status !== 'abandon'; }) : null;
    if (dup) return ui.toast(known.name + ' a déjà un dossier sur cette session', { tone: 'bad', link: ['dossier', dup.id, 'Ouvrir le dossier ' + dup.id] });
    /* Écritures : entreprise et personne si besoin, puis le dossier. */
    var person = known, created = false, company = null;
    if (N.mode === 'new') {
      company = String(v.company || '').trim() ? O.company.upsert(String(v.company).trim(), s.siteId) : null;
      if (!person) { var up = O.person.upsert({ firstName: v.firstName, lastName: v.lastName, email: String(v.email).trim(), companyId: company ? company.id : null, siteId: s.siteId, source: 'Appel entrant', kinds: ['apprenant'] }); person = up.person; created = up.created; }
      if (!company && person.companyId) company = TR.get('companies', person.companyId);
    } else company = person.companyId ? TR.get('companies', person.companyId) : null;
    var opts = presets(s, p, company), preset = opts.some(function (o) { return o.id === v.preset; }) ? v.preset : opts[0].id;
    var funding = plan(preset, price, s, person, company), b2b = funding.some(function (f) { return COMPANY_PAYS[f.type]; });
    var e = O.enrol.create({ personId: person.id, sessionId: s.id, companyId: b2b ? company.id : null, price: price, funding: funding });
    if (full) { TR.update('enrolments', e.id, { waitlist: true }); O.log('Scolarité', 'Dossier placé en liste d’attente : session complète', refs(e), { detail: info.seats + ' places occupées sur ' + s.capacity }); }
    ui.closeModal(); N = null;
    ui.toast(full ? 'Dossier ouvert en liste d’attente' : 'Dossier ouvert en pré-inscription', { tone: 'good', text: person.name + ' · ' + p.title + (N === null && created ? ' — fiche contact créée.' : N === null && known && v.email ? ' — contact existant retrouvé, pas de doublon.' : '') });
    TR.go('dossier', e.id);
  });

  /* =====================================================================================
     Le dossier
     ===================================================================================== */
  function model(id) {
    var e = TR.get('enrolments', id);
    if (!e) return null;
    var s = TR.get('sessions', e.sessionId), p = TR.get('programmes', e.programmeId);
    var m = { e: e, s: s, p: p, T: D.today(), person: TR.get('people', e.personId), company: e.companyId ? TR.get('companies', e.companyId) : null, site: TR.get('sites', s.siteId), kind: kindOf(e) };
    m.d = R.dossier(e, p);
    m.core = m.d.missing.filter(function (x) { return x.id !== 'convention'; }); // pièces manquantes hors convention
    m.docs = TR.sortBy(TR.where('documents', function (x) { return x.enrolmentId === id; }), function (x) { return x.createdAt + x.id; });
    var cts = m.docs.filter(function (x) { return x.type === 'convention' || x.type === 'contrat'; });
    m.contract = cts.filter(function (x) { return x.status === 'signe'; })[0] || cts[cts.length - 1] || null;
    m.fin = S.enrolmentInvoices(id);
    m.info = S.sessionInfo(s);
    m.pending = isPending(e); m.open = isOpen(e); m.closed = !!EXIT[e.status]; m.validated = !!e.validatedAt;
    m.selective = selective(p); m.certifying = certifying(p);
    m.full = !R.holdsSeat(e) && m.info.seats >= s.capacity;
    m.hours = S.hours(e);
    m.cert = TR.find('certificates', function (c) { return c.enrolmentId === id; }) || null;
    m.canAdmit = m.pending && !m.core.length && !m.full;
    m.fundOpen = m.open && !m.fin.rows.length; // dès qu'un échéancier existe, le plan ne se modifie plus ici
    m.canValidate = e.status === 'admis' && !m.validated && m.d.complete;
    if (e.waitlist && m.pending) {
      var q = TR.sortBy(TR.where('enrolments', function (x) { return x.sessionId === s.id && x.waitlist && isPending(x); }), function (x) { return x.createdAt + x.id; });
      m.rank = q.indexOf(e) + 1;
    }
    m.blockers = blockers(m);
    return m;
  }
  /* Tout ce qui sépare encore le dossier de la validation, dans l'ordre où cela se lève. */
  function blockers(m) {
    var e = m.e, out = [];
    if (!m.open) return out;
    m.core.forEach(function (pc) { out.push({ text: 'Pièce manquante : ' + ty(pc.label), sub: 'attendue de : ' + pc.who.toLowerCase() }); });
    if (m.full) out.push({ text: 'Session complète', sub: m.info.seats + ' places occupées sur ' + m.s.capacity + (m.rank ? ' · liste d’attente, rang ' + m.rank : '') });
    if (m.pending) out.push(m.selective ? { text: 'Décision d’admission à prononcer', sub: m.core.length ? 'après réception des pièces' : 'les pièces sont réunies' } : { text: cap(m.kind.name) + ' à envoyer pour signature', sub: 'automatique dès que les pièces sont réunies' });
    if (!e.pieces.convention) out.push({ text: cap(m.kind.name) + ' à signer', sub: e.status === 'admis' && m.contract ? 'envoyé' + m.kind.e + ' pour signature le ' + F.date(m.contract.sentAt || m.contract.createdAt) : 'généré' + m.kind.e + ' à l’admission' });
    return out;
  }

  function steps(m) {
    var e = m.e, s = m.s, st = e.status, admitted = st === 'admis' || m.validated, total = m.d.total - 1, got = total - m.core.length;
    var done = [true, !m.core.length || m.validated, admitted, !!e.pieces.convention || m.validated, m.validated, st === 'termine', st === 'termine'];
    var cur = m.closed ? -1 : done.indexOf(false);
    var subs = [
      F.date(e.createdAt),
      done[1] ? 'Pièces réunies' : got + ' pièces sur ' + total,
      admitted ? (m.selective ? 'Prononcée' + (e.admission && e.admission.at ? ' le ' + F.date(e.admission.at, 'court') : '') : 'Automatique') : m.selective ? 'Décision à prononcer' : 'Automatique à réception',
      done[3] ? (m.contract && m.contract.signedAt ? 'Signature électronique, ' + F.date(m.contract.signedAt, 'court') : 'Exemplaire signé reçu') : st === 'admis' && m.contract ? 'Envoyé' + m.kind.e + ' le ' + F.date(m.contract.sentAt || m.contract.createdAt, 'court') : 'Après l’admission',
      m.validated ? F.date(e.validatedAt) : 'Validation du dossier',
      st === 'en_formation' ? F.pct(m.info.progress) + ' du parcours' : st === 'termine' ? F.range(s.start, s.end) : st === 'abandon' ? 'Abandon' : cap(starts(s.start)),
      st === 'termine' ? (e.result === 'valide' ? 'Validé' + (e.mention && e.mention !== 'Sans mention' ? ', mention ' + e.mention : '') : e.result === 'ajourne' ? 'Ajourné par le jury' : 'Attestation délivrée') : 'Fin prévue le ' + F.date(s.end)
    ];
    return ['Préinscription', 'Dossier complet', 'Admission', e.companyId ? 'Convention signée' : 'Contrat signé', 'Inscrit', 'En formation', 'Terminé'].map(function (label, i) {
      return { label: label, sub: subs[i], state: done[i] ? 'done' : i === cur ? 'current' : '' };
    });
  }

  /* La prochaine étape, dite en une phrase, avec le geste qui la fait avancer. */
  function nextStep(m) {
    var e = m.e, s = m.s, k = m.kind, id = e.id;
    if (e.status === 'annule') return { tone: 'bad', icon: 'x', title: 'Inscription annulée.', text: (e.cancelReason ? e.cancelReason + '. ' : '') + 'La place est libérée et les échéances non émises ont été supprimées.' };
    if (e.status === 'abandon') return { tone: 'bad', icon: 'x', title: 'Abandon en cours de formation.', text: (e.cancelReason ? e.cancelReason + '. ' : '') + 'Seules les heures réalisées restent facturables au titre de la formation.' };
    if (m.pending && m.core.length) return { tone: 'warn', icon: 'alert', title: F.plural(m.core.length, 'pièce manquante', 'pièces manquantes') + '.', text: m.core.map(function (x) { return ty(x.label); }).join(', ') + '. ' + (m.selective ? 'La décision d’admission pourra être prononcée dès réception.' : k.The + ' partira en signature dès réception.'), btn: ui.btn('Relancer', 'ins.remind', { id: id }, { sm: true, icon: 'mail' }) };
    if (m.pending && m.full) return { tone: 'warn', icon: 'alert', title: 'Session complète.', text: m.info.seats + ' places occupées sur ' + s.capacity + (m.rank ? ' : dossier en liste d’attente, rang ' + m.rank : '') + '. L’admission sera possible dès qu’une place se libère.' };
    if (m.pending && m.selective) return { tone: '', icon: 'user', title: 'Pièces réunies.', text: 'Il reste à prononcer la décision d’admission, avec la note de positionnement ou d’entretien.' };
    if (m.pending) return { tone: '', icon: 'send', title: 'Pièces réunies.', text: k.The + ' peut partir en signature.', btn: ui.btn('Envoyer ' + k.the + ' pour signature', 'ins.admit', { id: id }, { sm: true, tone: 'primary', icon: 'send' }) };
    if (m.canValidate) return { tone: 'good', icon: 'check', title: 'Dossier complet.', text: 'Toutes les pièces sont réunies et ' + k.the + ' est signé' + k.e + ' : l’inscription peut être validée.', btn: ui.btn('Valider l’inscription', 'ins.validate', { id: id }, { sm: true, tone: 'primary', icon: 'check' }) };
    if (e.status === 'admis' && e.pieces.convention) return { tone: 'warn', icon: 'alert', title: F.plural(m.core.length, 'pièce à compléter', 'pièces à compléter') + ' avant la validation.', text: m.core.map(function (x) { return ty(x.label); }).join(', ') + '.' };
    if (e.status === 'admis') return { tone: 'thread', icon: 'sign', title: k.The + ' attend sa signature.', text: (m.contract ? 'Envoyé' + k.e + ' le ' + F.date(m.contract.sentAt || m.contract.createdAt) + '. ' : '') + 'La signature électronique valide l’inscription et lance la suite sans intervention.', btn: m.contract && m.contract.status === 'a_signer' ? ui.btn('Signer électroniquement', 'doc.sign', { id: m.contract.id }, { sm: true, tone: 'primary', icon: 'sign' }) : '' };
    if (e.status === 'inscrit') {
      var conv = m.docs.filter(function (x) { return x.type === 'convocation'; })[0];
      return { tone: 'good', icon: 'check', title: 'Inscription validée le ' + F.date(e.validatedAt) + '.', text: cap(starts(s.start)) + ' · ' + (conv ? 'convocation ' + (conv.status === 'genere' ? 'générée, à envoyer' : 'envoyée le ' + F.date(conv.sentAt || conv.createdAt)) : D.diff(s.start, m.T) > 21 ? 'convocation programmée le ' + F.date(D.add(s.start, -21)) : 'convocation à générer') + '.' };
    }
    if (e.status === 'en_formation') return { tone: '', icon: 'clock', title: 'En formation.', text: m.hours.planned ? F.hours(m.hours.done) + ' réalisées sur ' + F.hours(m.hours.planned) + ' prévues à ce jour, soit ' + F.pct(m.hours.rate) + ' d’assiduité.' : 'Première séance à venir.' };
    return { tone: 'good', icon: 'certifications', title: 'Parcours terminé.', text: e.result === 'valide' ? 'Certification validée par le jury' + (e.mention && e.mention !== 'Sans mention' ? ', mention ' + e.mention : '') + '.' : e.result === 'ajourne' ? 'Ajourné par le jury : une nouvelle délibération peut être enregistrée.' : m.certifying ? 'Délibération du jury à enregistrer.' : 'Certificat de réalisation et attestation délivrés.' };
  }
  function nextBanner(m) {
    var n = nextStep(m);
    return h`<div class="callout${n.tone ? ' callout--' + n.tone : ''} ins-next">${ui.icon(n.icon)}<div class="grow"><strong>${n.title}</strong> ${n.text}</div>${n.btn || ''}</div>`;
  }

  /* ---------- Pièces ---------- */
  function piecesCard(m) {
    var e = m.e, k = m.kind;
    var rows = m.d.required.map(function (pc) {
      var ok = !!e.pieces[pc.id], conv = pc.id === 'convention', can = m.open && (!conv || e.status === 'admis');
      var hint = !conv ? 'Attendue de : ' + pc.who.toLowerCase()
        : ok ? (m.contract && m.contract.signedAt ? 'Signature électronique du ' + F.dateTime(m.contract.signedAt) + (m.contract.signedBy ? ', ' + m.contract.signedBy : '') : 'Exemplaire signé reçu hors signature électronique')
        : e.status === 'admis' ? 'Se coche seule à la signature électronique ; cochez-la si l’exemplaire signé revient sur papier ou par e-mail' : m.open ? 'Généré' + k.e + ' et envoyé' + k.e + ' pour signature à l’admission' : 'Non signé' + k.e;
      return h`<label class="list__item check ins-piece${ok ? ' is-ok' : ''}${can ? '' : ' is-locked'}"><input type="checkbox" id="ins-pc-${pc.id}" data-input="ins.piece" data-id="${e.id}" data-piece="${pc.id}" ${ok ? TR.raw('checked') : ''} ${can ? '' : TR.raw('disabled')}><span class="list__main"><span class="list__title">${conv ? k.piece : ty(pc.label)}</span><span class="list__sub">${hint}</span></span>${ok ? ui.pill(conv ? 'Signé' + k.e : 'Reçue', 'good') : ui.pill(conv ? 'À signer' : 'Manquante', m.open ? 'warn' : 'neutral')}</label>`;
    });
    var foot = m.open
      ? (m.blockers.length ? h`<div class="ins-block"><div class="ins-block__t">${ui.icon('lock')}Ce qui sépare encore ce dossier de la validation</div><ol>${m.blockers.map(function (b) { return h`<li><strong>${b.text}</strong><span>${b.sub}</span></li>`; })}</ol></div>`
        : h`<div class="ins-block ins-block--ok"><div class="ins-block__t">${ui.icon('check')}Plus rien ne bloque : l’inscription peut être validée.</div></div>`)
      : m.validated && !m.closed ? h`<div class="ins-block ins-block--ok"><div class="ins-block__t">${ui.icon('lock')}Dossier validé le ${F.date(e.validatedAt)} : les pièces sont verrouillées et archivées avec le dossier.</div></div>` : '';
    return ui.card({
      title: 'Pièces du dossier', sub: m.d.complete ? 'dossier complet' : F.plural(m.d.missing.length, 'pièce manquante', 'pièces manquantes'), flush: true,
      actions: m.open && m.core.length ? ui.btn('Relancer', 'ins.remind', { id: e.id }, { sm: true, icon: 'mail' }) : '',
      body: h`<div class="ins-pad">${ui.meter(m.d.done, m.d.total, m.d.done + ' / ' + m.d.total + ' pièces', m.d.complete ? 'good' : m.open ? 'warn' : null)}</div><div class="list ins-pieces">${rows}</div>${foot}`
    });
  }
  /* Admission d'un dossier dont les pièces sont réunies : la convention part en signature. */
  function admit(m, o) {
    if (!m.pending) return false;
    if (m.core.length) { ui.toast('Admission impossible', { tone: 'bad', text: 'Pièces manquantes : ' + m.core.map(function (x) { return ty(x.label); }).join(', ') + '.' }); return false; }
    if (m.full) { ui.toast(o.auto ? 'Pièces réunies, mais la session est complète' : 'Admission impossible : session complète', { tone: 'bad', text: m.info.seats + ' places occupées sur ' + m.s.capacity + '. Le dossier reste en attente d’une place.' }); return false; }
    if (o.log) O.log('Scolarité', o.log, refs(m.e), o.x);
    var r = O.enrol.admit(m.e.id);
    if (!r.ok) { ui.toast('Admission impossible', { tone: 'bad', text: r.reason }); return false; }
    if (m.e.waitlist) TR.update('enrolments', m.e.id, { waitlist: false });
    ui.toast(o.title, { tone: 'good', text: cap(m.kind.name) + ' généré' + m.kind.e + ' et envoyé' + m.kind.e + ' pour signature à ' + (m.company ? m.company.name : m.person.name) + '.' });
    return true;
  }
  TR.onInput('ins.piece', function (value, d) {
    var m = model(d.id);
    if (!m || !m.open) return;
    if (d.piece === 'convention') {
      if (m.e.status !== 'admis') return;
      O.enrol.setPiece(d.id, 'convention', value);
      if (value) ui.toast(cap(m.kind.name) + ' signé' + m.kind.e + ' reçu' + m.kind.e, { tone: 'good', text: 'Le dossier est complet : vous pouvez valider l’inscription.' });
      return;
    }
    O.enrol.setPiece(d.id, d.piece, value);
    m = model(d.id);
    if (!value || !m.pending || m.core.length) return;
    if (m.selective) ui.toast('Pièces réunies', { tone: 'good', text: 'La décision d’admission peut être prononcée.' });
    else admit(m, { auto: true, log: 'Admission automatique : pièces réunies, programme sans sélection', x: { auto: true }, title: 'Dossier complet : admission automatique' });
  });
  TR.on('ins.remind', function (d) {
    var m = model(d.id);
    if (!m || !m.core.length) return;
    var mine = m.core.filter(function (x) { return x.who !== 'Financeur'; }), fin = m.core.filter(function (x) { return x.who === 'Financeur'; }), to = [];
    var contact = m.company ? TR.get('people', (m.company.contactIds || [])[0]) : null;
    if (mine.length || !contact) { O.mail(m.person.email, 'Votre dossier d’inscription — ' + m.p.title, 'Bonjour ' + m.person.firstName + ',\n\nPour finaliser votre inscription, il nous manque : ' + (mine.length ? mine : m.core).map(function (x) { return ty(x.label).toLowerCase(); }).join(', ') + '.\nVous pouvez les déposer depuis votre espace apprenant.\n\nBien cordialement,\n' + O.actor(), { personId: m.person.id, enrolmentId: m.e.id }); to.push(m.person.name); }
    if (fin.length && contact) { O.mail(contact.email, 'Accord de financement attendu — ' + m.person.name, 'Bonjour ' + contact.firstName + ',\n\nNous attendons l’accord de financement pour l’inscription de ' + m.person.name + ' à « ' + m.p.title + ' » (' + m.s.id + ').\n\nBien cordialement,\n' + O.actor(), { personId: contact.id, companyId: m.company.id, enrolmentId: m.e.id }); to.push(contact.name); }
    O.log('Scolarité', 'Relance envoyée : ' + F.plural(m.core.length, 'pièce attendue', 'pièces attendues'), refs(m.e), { detail: m.core.map(function (x) { return ty(x.label); }).join(', ') });
    ui.toast('Relance envoyée', { tone: 'good', text: 'À ' + to.join(' et ') + ' : ' + m.core.map(function (x) { return ty(x.label).toLowerCase(); }).join(', ') + '.' });
  });

  /* ---------- Admission ---------- */
  var MODES = ['Entretien de motivation', 'Étude du dossier', 'Test de positionnement', 'Comité d’admission'];
  function admissionCard(m) {
    var e = m.e, k = m.kind, a = e.admission, admitted = e.status === 'admis' || m.validated;
    if (!m.selective) {
      var state = admitted ? h`${ui.icon('check')}<span><strong>Admission acquise.</strong> ${m.contract ? h`${cap(k.name)} généré${k.e} le ${F.date(m.contract.createdAt)}.` : ''}</span>`
        : m.closed ? h`${ui.icon('x')}<span>Dossier clos avant l’admission.</span>`
        : m.canAdmit ? h`${ui.icon('send')}<span class="grow"><strong>Pièces réunies.</strong> ${k.The} peut partir en signature.</span>${ui.btn('Envoyer ' + k.the + ' pour signature', 'ins.admit', { id: e.id }, { sm: true, tone: 'primary', icon: 'send' })}`
        : m.full && !m.core.length ? h`${ui.icon('alert')}<span><strong>Session complète.</strong> L’admission attend qu’une place se libère.</span>`
        : h`${ui.icon('clock')}<span>En attente de ${F.plural(m.core.length, 'pièce')} : ${m.core.map(function (x) { return ty(x.label).toLowerCase(); }).join(', ')}.</span>`;
      return ui.card({ title: 'Admission', sub: 'automatique', body: h`<p class="muted">Programme ouvert sans sélection (prérequis : ${m.p.prerequisites.replace(/\.$/, '').toLowerCase()}). Dès que les pièces sont réunies, ${k.the} est généré${k.e} et envoyé${k.e} pour signature. Le test de positionnement sert à adapter la formation, pas à sélectionner.</p><div class="ins-state${admitted ? ' is-ok' : ''}">${state}</div>` });
    }
    var form = function (label, withReject) {
      return h`<form data-submit="ins.admission" data-id="${e.id}" class="stack stack--sm"><div class="form-grid">${ui.field('Modalité', ui.select('mode', MODES, a && a.mode ? a.mode : /entretien/i.test(m.p.prerequisites) ? MODES[0] : MODES[1]))}${withReject ? ui.field('Prérequis du programme', h`<div class="ins-ro">${m.p.prerequisites}</div>`) : h`<span></span>`}
        ${ui.field('Note de positionnement ou d’entretien', ui.textarea('note', a ? a.note : '', { required: true, placeholder: 'Parcours, motivation, adéquation aux prérequis, points de vigilance…' }), null, 'span-2')}</div>
        <div class="row row--wrap ins-actions">${withReject ? ui.btn('Ne pas retenir la candidature', 'ins.reject', { id: e.id }, { tone: 'danger' }) : ''}${ui.btn(label, null, null, { tone: 'primary', icon: 'check', submit: true, disabled: withReject && !m.canAdmit, title: withReject && !m.canAdmit ? (m.core.length ? 'Pièces manquantes' : 'Session complète') : null })}</div></form>`;
    };
    var body;
    if (m.pending) {
      body = h`${m.core.length ? ui.callout(h`La décision se prononce une fois les pièces réunies : il manque ${m.core.map(function (x) { return ty(x.label).toLowerCase(); }).join(', ')}.`, 'warn') : m.full ? ui.callout('La session est complète : l’admission attend qu’une place se libère.', 'warn') : ui.callout(h`Pièces réunies. L’admission génère ${k.the} et l’envoie pour signature à ${m.company ? m.company.name : m.person.name}.`)}${form('Prononcer l’admission', true)}`;
    } else {
      var when = a && a.at ? a.at : m.contract ? m.contract.createdAt : e.validatedAt;
      body = h`${ui.dl([
        ['Décision', a && a.decision === 'refuse' ? ui.pill('Candidature non retenue', 'bad') : admitted ? ui.pill('Admission prononcée', 'good') : ui.pill('Sans décision', 'neutral')],
        when ? ['Date', F.date(when) + (a && a.by ? ' · ' + a.by : '')] : null,
        a && a.mode ? ['Modalité', a.mode] : null,
        ['Prérequis vérifiés', m.p.prerequisites],
        a && a.note ? ['Note', a.note] : m.closed || e.status === 'termine' ? ['Note', h`<span class="faint">Aucune note enregistrée</span>`] : null
      ])}${!a && !m.closed && e.status !== 'termine' ? h`<div class="ins-sub">${form('Enregistrer la note', false)}</div>` : ''}`;
    }
    return ui.card({ title: 'Admission', sub: m.p.family === 'VAE' ? 'recevabilité et accompagnement' : 'programme sélectif', body: h`<div class="stack stack--sm">${body}</div>` });
  }
  TR.on('ins.admit', function (d) {
    var m = model(d.id);
    if (m && !m.selective) admit(m, { log: 'Admission : pièces réunies, programme sans sélection', title: 'Dossier complet : admission acquise' });
  });
  TR.onSubmit('ins.admission', function (v, d) {
    var m = model(d.id), note = String(v.note || '').trim();
    if (!m || !m.selective || !note) return;
    var rec = { decision: 'admis', mode: v.mode, note: note, by: O.actor(), at: D.today() };
    if (!m.pending) { // dossier déjà admis : on complète seulement la note
      TR.update('enrolments', d.id, { admission: rec });
      O.log('Scolarité', 'Note d’admission enregistrée', refs(m.e), { detail: v.mode + ' — ' + note });
      return ui.toast('Note enregistrée', { tone: 'good' });
    }
    if (admit(m, { log: 'Admission prononcée', x: { detail: v.mode + ' — ' + note }, title: 'Admission prononcée' })) TR.update('enrolments', d.id, { admission: rec });
  });
  TR.on('ins.reject', function (d, el) {
    var m = model(d.id), form = el.closest('form'), note = form ? String(form.elements.note.value || '').trim() : '';
    if (!m || !m.pending) return;
    if (!note) { ui.toast('Motivez la décision dans la note', { tone: 'bad', text: 'Elle sera conservée au dossier et dans le fil.' }); if (form) form.elements.note.focus(); return; }
    ui.confirm({
      title: 'Ne pas retenir cette candidature ?', danger: true, okLabel: 'Confirmer le refus',
      text: 'Le dossier de ' + m.person.name + ' sera clos avec le statut « Annulé ». La note d’entretien est conservée au dossier. Aucune échéance n’a encore été créée : il n’y a pas d’effet financier.',
      onOk: function () {
        TR.update('enrolments', d.id, { admission: { decision: 'refuse', mode: form && form.elements.mode ? form.elements.mode.value : null, note: note, by: O.actor(), at: D.today() }, cancelReason: 'Candidature non retenue', cancelledAt: D.today(), waitlist: false });
        O.enrol.cancel(d.id, 'Candidature non retenue — ' + note);
        ui.toast('Candidature non retenue', { text: 'Le dossier est clos, la décision est tracée dans le fil.' });
      }
    });
  });

  /* ---------- Financement ---------- */
  function fundTypes(m) { // les dispositifs proposés dépendent de l'entité (France ou Côte d'Ivoire) et du rattachement à une entreprise
    var eur = m.e.currency === 'EUR';
    return R.fundingTypes.filter(function (t) {
      if (COMPANY_PAYS[t.id] && !m.company) return false;
      if (t.id === 'fdfp') return !eur;
      if (t.id === 'opco' || t.id === 'cpf' || t.id === 'transitions_pro') return eur;
      return true;
    });
  }
  function payerLabel(type, m) {
    var old = m.e.funding.filter(function (f) { return f.type === type; })[0];
    if (old) return old.label;
    if (type === 'entreprise') return m.company.name;
    if (type === 'opco') return m.company.opco || 'OPCO';
    if (type === 'cpf') return 'CPF — Caisse des Dépôts';
    if (type === 'transitions_pro') return 'Transitions Pro';
    if (type === 'fdfp') return 'FDFP';
    return m.person.name;
  }
  function fundDraft(m) { var v = TR.vs('dossier'); return v.fund && v.fund.id === m.e.id && m.fundOpen ? v.fund : null; }
  function fundState(m, dr) {
    var sum = 0, valid = true, seen = {};
    dr.lines.forEach(function (l) { var a = num(l.amount); if (!(a > 0) || seen[l.type]) valid = false; else sum += a; seen[l.type] = 1; });
    var rest = r2(m.e.price - sum);
    return { sum: sum, rest: rest, balanced: Math.abs(rest) < 0.005, valid: valid, ok: valid && Math.abs(rest) < 0.005 };
  }
  var FUND_NOTES = {
    opco: 'OPCO : subrogation de paiement, facturation au service fait sur certificat de réalisation.',
    cpf: 'CPF : service fait déclaré sur Mon Compte Formation, règlement par la Caisse des Dépôts.',
    transitions_pro: 'Transitions Pro : prise en charge après accord de la commission paritaire, facturation au service fait.',
    fdfp: 'FDFP : prise en charge sur agrément du plan de formation, facturation au service fait.'
  };
  function scheduleBlock(m) {
    var e = m.e, cur = e.currency, fin = m.fin, vat = TR.get('entities', m.s.entityId).vatRate;
    if (fin.rows.length) {
      return h`<div class="ins-sub"><div class="ins-sub__head"><h4>Échéancier de facturation</h4>${ui.pill(m.validated ? 'Créé à la validation' : m.closed ? 'Arrêté à la clôture' : 'Établi à l’admission', m.closed ? 'neutral' : 'good', true)}</div>${ui.table({
        rows: fin.rows, compact: true,
        cols: [
          { label: 'Numéro', cell: function (r) { return has('facture') ? h`<a class="mono" href="${ui.href('facture', r.invoice.id)}">${r.invoice.id}</a>` : h`<button type="button" class="ins-linkbtn mono" data-action="invoice.open" data-id="${r.invoice.id}">${r.invoice.id}</button>`; } },
          { label: 'Échéance', cell: function (r) { return h`<div class="strong">${ty(r.invoice.stepLabel)}</div><div class="sub">${r.invoice.payerLabel} · ${short(r.invoice.payerType)}${r.grouped ? ' · facture groupée de ' + r.invoice.lines.length + ' apprenants' : ''}</div>`; } },
          { label: r0(fin) ? 'Émission' : 'Date', cell: function (r) { return h`<span class="nowrap num">${F.date(r.invoice.issueDate)}</span>`; } },
          { label: 'Part du dossier' + (vat ? ' HT' : ''), cls: 'right', cell: function (r) { return ui.money(r.amount, cur); } },
          { label: 'État', cell: function (r) { return ui.status('invoice', r.state); } }
        ]
      })}<p class="small muted ins-pad">Facturé ${F.money(fin.invoiced, cur)}${vat ? ' TTC' : ''} · encaissé ${F.money(fin.paid, cur)} · reste dû ${F.money(fin.due, cur)}${fin.late ? h` <span class="ins-late">dont ${F.money(fin.late, cur)} en retard</span>` : ''}${fin.planned ? ' · à émettre ' + F.money(fin.planned, cur) : ''}</p></div>`;
    }
    if (!m.open) return h`<div class="ins-sub"><div class="ins-sub__head"><h4>Échéancier de facturation</h4></div><p class="small muted ins-pad">${m.closed ? 'Dossier clos avant toute facturation : aucune échéance.' : 'Aucune échéance enregistrée pour ce dossier.'}</p></div>`;
    var rows = [];
    e.funding.forEach(function (f) { R.schedule(f.type, m.s, m.p, m.T).forEach(function (st) { rows.push({ f: f, st: st, amount: r2(f.amount * st.pct) }); }); });
    rows = TR.sortBy(rows, function (r) { return r.st.date; });
    return h`<div class="ins-sub"><div class="ins-sub__head"><h4>Échéancier de facturation</h4>${ui.pill('Prévisionnel', 'neutral', true)}</div>${ui.table({
      rows: rows, compact: true,
      cols: [
        { label: 'Échéance', cell: function (r) { return h`<div class="strong">${ty(r.st.label)}</div><div class="sub">${r.f.label} · ${short(r.f.type)}</div>`; } },
        { label: 'Date prévue', cell: function (r) { return h`<span class="nowrap num">${F.date(r.st.date < m.T ? m.T : r.st.date)}</span>`; } },
        { label: 'Part', cls: 'right', cell: function (r) { return h`<span class="num">${F.pct(r.st.pct)}</span>`; } },
        { label: 'Montant' + (vat ? ' HT' : ''), cls: 'right', cell: function (r) { return ui.money(r.amount, cur); } }
      ]
    })}<p class="small muted ins-pad">Les échéances seront créées à la validation de l’inscription ; celles déjà dues seront facturées le jour même.</p></div>`;
  }
  function r0(fin) { return fin.issued > 0; }
  function fundingCard(m) {
    var e = m.e, cur = e.currency, dr = fundDraft(m), notes = [];
    e.funding.forEach(function (f) { if (FUND_NOTES[f.type] && notes.indexOf(FUND_NOTES[f.type]) === -1) notes.push(FUND_NOTES[f.type]); });
    if (!dr) {
      return ui.card({
        title: 'Financement', sub: F.plural(e.funding.length, 'financeur'), flush: true,
        actions: m.fundOpen ? ui.btn('Modifier le plan', 'ins.funding.edit', { id: e.id }, { sm: true, icon: 'edit' }) : h`<span class="small muted ins-lock">${ui.icon('lock')}${m.closed ? 'Dossier clos' : m.validated ? 'Verrouillé à la validation' : 'Verrouillé : échéancier établi'}</span>`,
        body: h`${ui.table({
          rows: e.funding, compact: true,
          cols: [
            { label: 'Financeur', cell: function (f) { return h`<div class="strong">${f.label}</div><div class="sub">${ty(R.meta('funding', f.type).label)}</div>`; } },
            { label: 'Part', cls: 'right', cell: function (f) { return h`<span class="num">${F.pct(f.amount / e.price, f.amount / e.price < 0.1 || (f.amount / e.price * 100) % 1 ? 1 : 0)}</span>`; } },
            { label: 'Montant', cls: 'right', cell: function (f) { return ui.money(f.amount, cur); } }
          ],
          foot: h`<tr><td>Prix de la formation</td><td class="right num">100 %</td><td class="right">${ui.money(e.price, cur)}</td></tr>`
        })}${notes.length ? h`<p class="small muted ins-pad">${TR.join(notes, ' ')}</p>` : ''}${scheduleBlock(m)}`
      });
    }
    var st = fundState(m, dr), types = fundTypes(m), used = dr.lines.map(function (l) { return l.type; });
    var rows = dr.lines.map(function (l, i) {
      var a = num(l.amount), opts = types.filter(function (t) { return t.id === l.type || used.indexOf(t.id) === -1; }), fill = !st.balanced && (a > 0 ? a : 0) + st.rest > 0;
      return h`<div class="ins-fund__row"><select class="select" id="ins-fund-type-${i}" data-input="ins.funding.type" data-i="${i}" aria-label="Type de financeur, ligne ${i + 1}">${opts.map(function (t) { return h`<option value="${t.id}" ${sel(t.id === l.type)}>${t.short}</option>`; })}</select>
        <span class="ins-fund__payer" title="${payerLabel(l.type, m)}">${payerLabel(l.type, m)}</span>
        <input class="input num ins-fund__amt${a > 0 ? '' : ' is-bad'}" id="ins-fund-amt-${i}" inputmode="decimal" value="${l.amount}" data-input="ins.funding.amount" data-i="${i}" aria-label="Montant, ligne ${i + 1}" autocomplete="off">
        <span class="ins-fund__pct num">${a > 0 ? F.pct(a / e.price) : '—'}</span>
        <span class="ins-fund__tools">${fill ? ui.btn('Solder ici', 'ins.funding.fill', { i: i }, { sm: true, title: 'Ajuster cette ligne pour couvrir exactement le prix' }) : ''}<button type="button" class="icon-btn" data-action="ins.funding.remove" data-i="${i}" aria-label="Retirer ce financeur" title="Retirer ce financeur" ${dr.lines.length < 2 ? TR.raw('disabled') : ''}>${ui.icon('trash')}</button></span></div>`;
    });
    return ui.card({
      title: 'Financement', sub: 'modification du plan', cls: 'card--accent',
      body: h`<form data-submit="ins.funding.save" data-id="${e.id}" class="ins-fund"><div class="ins-fund__head"><span>Type</span><span>Payeur</span><span class="right">Montant (${cur === 'XOF' ? 'F CFA' : '€'})</span><span class="right">Part</span><span></span></div>${rows}
        <div class="ins-fund__foot"><div class="ins-fund__rest ${st.balanced ? 'is-ok' : st.rest > 0 ? 'is-warn' : 'is-bad'}" id="ins-fund-rest">${ui.icon(st.balanced ? 'check' : 'alert')}<span>${st.balanced ? 'Le plan couvre exactement le prix' : st.rest > 0 ? 'Reste à financer' : 'Dépassement'}</span><strong class="num">${st.balanced ? F.money(e.price, cur) : F.money(Math.abs(st.rest), cur)}</strong><span class="muted">${st.balanced ? '' : 'sur ' + F.money(e.price, cur)}</span></div>
        <div class="row row--wrap ins-actions">${ui.btn('Ajouter un financeur', 'ins.funding.add', null, { icon: 'plus', disabled: used.length >= types.length })}<span class="grow"></span>${ui.btn('Annuler', 'ins.funding.cancel')}${ui.btn('Enregistrer le plan', null, null, { tone: 'primary', icon: 'check', submit: true, disabled: !st.ok, title: st.ok ? null : 'Les montants doivent couvrir exactement le prix' })}</div></div></form>`
    });
  }
  function withDraft(fn) { // modifie le brouillon du plan du dossier affiché
    return function (a, b) {
      var v = TR.vs('dossier'), dr = v.fund, m = dr ? model(dr.id) : null;
      if (!dr || !m || !m.fundOpen) { v.fund = null; return; }
      fn(dr, m, a, b);
    };
  }
  TR.on('ins.funding.edit', function (d) { var m = model(d.id); if (m && m.fundOpen) TR.vs('dossier').fund = { id: d.id, lines: m.e.funding.map(function (f) { return { type: f.type, amount: String(f.amount) }; }) }; });
  TR.on('ins.funding.cancel', function () { TR.vs('dossier').fund = null; });
  TR.on('ins.funding.add', withDraft(function (dr, m) {
    var used = dr.lines.map(function (l) { return l.type; }), free = fundTypes(m).filter(function (t) { return used.indexOf(t.id) === -1; })[0], st = fundState(m, dr);
    if (free) dr.lines.push({ type: free.id, amount: st.rest > 0 ? String(st.rest) : '' });
  }));
  TR.on('ins.funding.remove', withDraft(function (dr, m, d) { if (dr.lines.length > 1) dr.lines.splice(+d.i, 1); }));
  TR.on('ins.funding.fill', withDraft(function (dr, m, d) { var l = dr.lines[+d.i], a = num(l.amount), x = r2((a > 0 ? a : 0) + fundState(m, dr).rest); if (x > 0) l.amount = String(x); }));
  TR.onInput('ins.funding.type', withDraft(function (dr, m, value, d) { if (dr.lines[+d.i]) dr.lines[+d.i].type = value; }));
  TR.onInput('ins.funding.amount', withDraft(function (dr, m, value, d) { if (dr.lines[+d.i]) dr.lines[+d.i].amount = value; }));
  TR.onSubmit('ins.funding.save', function (v, d) {
    var m = model(d.id), dr = m ? fundDraft(m) : null;
    if (!dr) return;
    var st = fundState(m, dr);
    if (!st.ok) return ui.toast('Le plan ne couvre pas exactement le prix', { tone: 'bad', text: st.valid ? (st.rest > 0 ? 'Reste à financer : ' : 'Dépassement : ') + F.money(Math.abs(st.rest), m.e.currency) + '.' : 'Chaque financeur doit porter un montant supérieur à zéro.' });
    var lines = dr.lines.map(function (l) { return { type: l.type, label: payerLabel(l.type, m), companyId: COMPANY_PAYS[l.type] ? m.e.companyId : null, amount: r2(num(l.amount)) }; });
    O.enrol.setFunding(d.id, lines);
    TR.vs('dossier').fund = null;
    ui.toast('Plan de financement enregistré', { tone: 'good', text: lines.map(function (f) { return short(f.type) + ' ' + F.money(f.amount, m.e.currency); }).join(' + ') });
  });

  /* ---------- Documents ---------- */
  function documentsCard(m) {
    var e = m.e, s = m.s, k = m.kind, have = {}, todo = [], later = [];
    m.docs.forEach(function (x) { have[x.type] = 1; });
    var active = e.status === 'inscrit' || e.status === 'en_formation';
    if (!have.convention && !have.contrat) { if (e.status === 'admis' || active) todo.push([k.type, 'Attendu' + k.e + ' depuis l’admission']); else if (m.pending) later.push([k.type, 'Généré' + k.e + ' et envoyé' + k.e + ' pour signature à l’admission']); }
    if (!have.convocation) {
      if (active && D.diff(s.start, m.T) <= 21) todo.push(['convocation', 'À envoyer : la session ' + starts(s.start)]);
      else if (active) todo.push(['convocation', 'Envoi automatique programmé le ' + F.date(D.add(s.start, -21)) + ' (21 jours avant le démarrage) ; peut être générée dès maintenant']);
      else if (m.open) later.push(['convocation', 'Envoyée 21 jours avant le démarrage, une fois l’inscription validée']);
    }
    ['certificat_realisation', 'attestation_fin'].forEach(function (t) {
      if (have[t]) return;
      if (e.status === 'termine' || (t === 'certificat_realisation' && e.status === 'abandon' && m.hours.done > 0)) todo.push([t, e.status === 'abandon' ? 'À établir pour les ' + F.hours(m.hours.done) + ' réalisées avant l’abandon' : 'À délivrer : la session est terminée']);
      else if (!m.closed) later.push([t, 'Délivré' + fem(t) + ' automatiquement à la fin de la session']);
    });
    var rows = m.docs.map(function (x) {
      return h`<div class="list__item ins-doc" data-action="doc.open" data-id="${x.id}">${ui.icon(x.status === 'signe' ? 'sign' : 'documents')}<div class="list__main"><div class="list__title">${docName(x.type)}</div><div class="list__sub"><span class="mono">${x.id}</span> · ${x.signedAt ? 'signé' + fem(x.type) + ' le ' + F.dateTime(x.signedAt) + (x.signedBy ? ' par ' + x.signedBy : '') : x.status === 'archive' ? 'exemplaire signé reçu hors signature électronique' : x.sentAt ? 'envoyé' + fem(x.type) + ' le ' + F.date(x.sentAt) : 'généré' + fem(x.type) + ' le ' + F.date(x.createdAt)}</div></div>${ui.status('doc', x.status)}<span class="ins-doc__btns">${x.status === 'a_signer' ? ui.btn('Signer', 'doc.sign', { id: x.id }, { sm: true, tone: 'primary', icon: 'sign' }) : ''}${x.status === 'genere' ? ui.btn('Envoyer', 'doc.send', { id: x.id }, { sm: true, tone: 'primary', icon: 'send' }) : ''}${ui.btn('Ouvrir', 'doc.open', { id: x.id }, { sm: true, icon: 'eye' })}</span></div>`;
    }).concat(todo.map(function (t) {
      return h`<div class="list__item ins-doc ins-doc--todo">${ui.icon('alert')}<div class="list__main"><div class="list__title">${docName(t[0])}</div><div class="list__sub">${t[1]}</div></div>${ui.pill('Manquant' + fem(t[0]), 'warn')}<span class="ins-doc__btns">${ui.btn('Générer', 'ins.doc.generate', { id: e.id, type: t[0] }, { sm: true, icon: 'plus' })}</span></div>`;
    })).concat(later.map(function (t) {
      return h`<div class="list__item ins-doc ins-doc--later">${ui.icon('clock')}<div class="list__main"><div class="list__title">${docName(t[0])}</div><div class="list__sub">${t[1]}</div></div>${ui.pill('À venir', 'neutral', true)}</div>`;
    }));
    return ui.card({
      title: 'Documents', sub: F.plural(m.docs.length, 'document') + (todo.length ? ' · ' + todo.length + ' à générer' : ''), flush: true,
      body: rows.length ? h`<div class="list">${rows}</div>` : ui.empty('Aucun document', 'Ce dossier a été clos avant l’émission du premier document.'),
      foot: m.docs.length ? h`${ui.sys('SharePoint')}<span>Classés dans <span class="mono">${brk(m.docs[0].storage)}</span></span>` : null
    });
  }
  TR.on('ins.doc.generate', function (d) {
    var m = model(d.id);
    if (!m || !R.docTypes[d.type] || m.docs.some(function (x) { return x.type === d.type; })) return;
    var contract = d.type === 'convention' || d.type === 'contrat';
    var doc = O.doc.generate(d.type, d.id, contract && !m.e.pieces.convention ? 'a_signer' : 'genere');
    O.log('Scolarité', docName(d.type) + ' généré' + fem(d.type) + (contract ? '' : ', à envoyer'), refs(m.e), { detail: doc.id + ', classé' + fem(d.type) + ' dans ' + doc.storage });
    ui.toast(docName(d.type) + ' généré' + fem(d.type), { tone: 'good', text: contract ? 'Le document attend sa signature.' : 'Relisez-le puis envoyez-le depuis la rubrique Documents.' });
  });

  /* ---------- Validation et annulation ---------- */
  function cond(ok, label, sub) { return h`<li class="${ok ? 'is-ok' : ''}">${ui.icon(ok ? 'check' : 'clock')}<span><strong>${label}</strong><small>${sub}</small></span></li>`; }
  function validationCard(m) {
    var e = m.e, s = m.s, k = m.kind, cur = e.currency, signRule = rule('document.signed');
    if (m.closed) {
      return ui.card({ title: 'Validation', body: h`<div class="stack stack--sm">${ui.callout(h`<strong>${e.status === 'abandon' ? 'Abandon en cours de formation' : 'Inscription annulée'}${e.cancelledAt ? ' le ' + F.date(e.cancelledAt) : ''}.</strong> ${e.cancelReason || 'Motif non renseigné'}.`, 'bad', 'x')}
        ${ui.dl([['Place dans la session', 'Libérée'], ['Échéances non émises', 'Supprimées'], ['Factures émises', m.fin.issued ? F.plural(m.fin.issued, 'facture') + ' · ' + F.money(m.fin.invoiced, cur) + ', dont ' + F.money(m.fin.paid, cur) + ' encaissés' : 'Aucune'], m.fin.due > 0.005 ? ['Reste dû', h`${F.money(m.fin.due, cur)} <span class="muted">— à régulariser par avoir ou à recouvrer depuis la facturation</span>`] : null])}</div>` });
    }
    if (m.validated) {
      var conv = m.docs.filter(function (x) { return x.type === 'convocation'; })[0], r = rule('enrolment.validated');
      return ui.card({
        title: 'Validation', sub: 'validée le ' + F.date(e.validatedAt),
        body: h`<div class="stack stack--sm"><ul class="ins-conds">
          ${cond(!!m.person.m365, 'Compte Microsoft 365', m.person.m365 ? account(m.person) : 'non créé')}
          ${cond(!!m.person.moodle, 'Plateforme pédagogique', m.person.moodle ? 'inscrit au cours ' + m.p.lmsCourse + ', groupe ' + s.id : 'non inscrit')}
          ${cond(!!conv, 'Convocation', conv ? (conv.status === 'genere' ? 'générée le ' : 'envoyée le ') + F.date(conv.sentAt || conv.createdAt) : D.diff(s.start, m.T) > 21 ? 'programmée le ' + F.date(D.add(s.start, -21)) : 'à générer')}
          ${cond(m.fin.rows.length > 0, 'Échéancier de facturation', m.fin.rows.length ? F.plural(m.fin.rows.length, 'échéance') + ', dont ' + m.fin.issued + ' facturée' + (m.fin.issued > 1 ? 's' : '') : 'non créé')}</ul>
          <p class="small muted">Ces quatre gestes sont enchaînés par la règle « ${r ? r.name : 'Inscription validée'} » : personne ne ressaisit l’apprenant dans un autre outil.</p>
          ${e.status === 'termine' ? '' : h`<div class="row ins-actions">${ui.btn(e.status === 'en_formation' ? 'Enregistrer un abandon' : 'Annuler l’inscription', 'ins.cancel', { id: e.id }, { tone: 'danger', icon: 'x' })}</div>`}</div>`
      });
    }
    var core = m.d.total - 1, got = core - m.core.length, admitted = e.status === 'admis';
    return ui.card({
      title: 'Validation', sub: m.canValidate ? 'prête' : 'en attente',
      body: h`<div class="stack stack--sm"><ul class="ins-conds">
        ${cond(!m.core.length, 'Pièces réunies', m.core.length ? 'il manque : ' + m.core.map(function (x) { return ty(x.label).toLowerCase(); }).join(', ') : got + ' pièces reçues')}
        ${cond(admitted, 'Admission', admitted ? (m.selective ? 'prononcée' : 'acquise, programme sans sélection') : m.selective ? 'décision à prononcer' : 'automatique à réception des pièces')}
        ${cond(!!e.pieces.convention, e.companyId ? 'Convention signée' : 'Contrat signé', e.pieces.convention ? 'exemplaire signé reçu' : admitted && m.contract ? 'envoyé' + k.e + ' pour signature le ' + F.date(m.contract.sentAt || m.contract.createdAt) : 'généré' + k.e + ' à l’admission')}
        ${cond(!m.full, 'Place dans la session', m.info.seats + ' places occupées sur ' + s.capacity + (m.full ? ' : session complète' : R.holdsSeat(e) ? ', dont celle-ci' : ''))}</ul>
        <p class="small muted">${signRule && signRule.enabled ? h`La signature électronique valide l’inscription toute seule (règle « ${signRule.name} »). Ce bouton sert quand l’exemplaire signé revient sur papier ou par e-mail : cochez alors la pièce, puis validez.` : h`La règle « ${signRule ? signRule.name : 'Convention ou contrat signé'} » est désactivée : après la signature, la validation se fait ici.`}</p>
        <div class="row row--wrap ins-actions">${ui.btn('Annuler l’inscription', 'ins.cancel', { id: e.id }, { tone: 'danger', icon: 'x' })}${ui.btn('Valider l’inscription', 'ins.validate', { id: e.id }, { tone: 'primary', icon: 'check', disabled: !m.canValidate, title: m.canValidate ? null : m.blockers.length ? m.blockers[0].text : null })}</div></div>`
    });
  }
  TR.on('ins.validate', function (d) {
    var m = model(d.id);
    if (!m || !m.canValidate) return;
    var e = m.e, s = m.s, p = m.p, r = rule('enrolment.validated'), on = r && r.enabled, near = D.diff(s.start, m.T) <= 21, n = 0, now = 0;
    e.funding.forEach(function (f) { R.schedule(f.type, s, p, m.T).forEach(function (st) { n++; if (st.date <= m.T) now++; }); });
    var facts = {
      'm365.account': m.person.m365 ? 'Compte déjà actif : rien à créer' : account(m.person),
      'lms.enrol': 'Cours ' + p.lmsCourse + ', groupe ' + s.id,
      'doc.folder': 'Dossiers/' + s.id + '/' + m.person.lastName.toUpperCase() + ' ' + m.person.firstName,
      'doc.convocation': near ? 'Envoyée aussitôt à ' + m.person.email + ' : la session ' + starts(s.start) : 'Programmée le ' + F.date(D.add(s.start, -21)) + ', 21 jours avant le démarrage',
      'invoice.schedule': m.fin.rows.length ? 'Échéancier déjà établi à l’admission : ' + F.plural(m.fin.rows.length, 'échéance') + ', rien à recréer' : F.plural(n, 'échéance') + ' pour ' + F.money(e.price, e.currency) + (now ? ', dont ' + now + ' facturée' + (now > 1 ? 's' : '') + ' aujourd’hui' : ', première émission à la date prévue')
    };
    ui.modal({
      title: 'Valider l’inscription',
      body: h`<div class="stack"><p>Vous validez l’inscription de <strong>${m.person.name}</strong> à <strong>${p.title}</strong> (${s.id}, ${starts(s.start)}). Le statut passe à « ${R.label('enrol', s.status === 'en_cours' ? 'en_formation' : 'inscrit')} » et le dossier est verrouillé.</p>
        ${on ? h`<div class="ins-auto"><div class="ins-auto__t">${ui.sys('Automatisation')}La règle « ${r.name} » enchaîne aussitôt :</div><ol>${r.actions.map(function (a) { return h`<li><span class="ins-auto__l"><strong>${a.label}</strong><small>${facts[a.op] || ''}</small></span>${ui.sys(a.system)}</li>`; })}</ol></div>` : ui.callout(h`<strong>La règle « ${r ? r.name : 'Inscription validée'} » est désactivée.</strong> Le statut changera, mais le compte, l’inscription au cours, la convocation et l’échéancier devront être créés à la main. Réactivez-la depuis l’écran Automatisations pour retrouver l’enchaînement.`, 'warn')}
        ${s.status === 'planifiee' && m.info.seats >= s.minSize ? ui.callout(h`Avec ${m.info.seats} places occupées pour un minimum de ${s.minSize}, la session atteint son seuil d’ouverture : elle sera confirmée.`, 'good', 'check') : ''}
        ${m.contract && m.contract.status === 'a_signer' ? h`<p class="small muted">${cap(m.kind.name)} ${m.contract.id} : l’exemplaire signé a été reçu hors signature électronique, le document sera classé comme archivé.</p>` : ''}</div>`,
      foot: h`${ui.btn('Annuler', 'modal.close')}${ui.btn('Valider l’inscription', 'ins.validate.confirm', { id: e.id }, { tone: 'primary', icon: 'check' })}`
    });
  });
  TR.on('ins.validate.confirm', function (d) {
    var m = model(d.id);
    ui.closeModal();
    if (!m || !m.canValidate) return;
    if (m.contract && m.contract.status === 'a_signer') { // exemplaire papier : l'enveloppe de signature électronique n'a plus lieu d'être
      TR.update('documents', m.contract.id, { status: 'archive' });
      O.log('Scolarité', cap(m.kind.name) + ' signé' + m.kind.e + ' reçu' + m.kind.e + ' hors signature électronique', refs(m.e), { detail: m.contract.id + ' classé' + m.kind.e + ' au dossier' });
    }
    O.enrol.validate(d.id);
    ui.toast('Inscription validée', { tone: 'good', text: m.person.name + ' · ' + m.p.title });
  });

  var REASONS = ['Désistement de l’apprenant', 'Report sur une autre session', 'Financement refusé', 'Demande de l’entreprise', 'Raison de santé ou familiale', 'Autre motif'];
  /* Effet financier d'une annulation, calculé avant de la confirmer. */
  function cancelEffect(m) {
    var e = m.e, s = m.s, cur = e.currency, fx = { removed: 0, removedAmt: 0, grouped: 0 };
    m.fin.rows.forEach(function (r) { if (r.invoice.status !== 'prevue') return; if (r.grouped) fx.grouped++; else { fx.removed++; fx.removedAmt += r.share; } });
    var started = e.status === 'en_formation';
    if (!e.pieces.convention) fx.clause = 'Aucun engagement signé : rien n’est dû.';
    else if (started) {
      var total = m.p.durationHours || 0, due = total ? r2((e.price * Math.min(m.hours.done, total)) / total) : 0;
      fx.clause = 'Abandon en cours de formation : seules les heures réalisées sont facturables, soit ' + F.hours(m.hours.done) + ' sur ' + F.hours(total) + ' (' + F.money(due, cur) + ').';
    } else if (D.addWorkdays(m.T, 10) > s.start) fx.clause = 'Renoncement à moins de dix jours ouvrés du démarrage : 30 % du prix reste dû à titre de dédit, soit ' + F.money(r2(e.price * 0.3), cur) + ' (non imputable sur les fonds de la formation professionnelle).';
    else fx.clause = 'Renoncement à plus de dix jours ouvrés du démarrage : aucun dédit n’est dû.';
    fx.waiting = TR.where('enrolments', function (x) { return x.sessionId === s.id && x.waitlist && isPending(x) && x.id !== e.id; });
    return fx;
  }
  TR.on('ins.cancel', function (d) {
    var m = model(d.id);
    if (!m || m.closed || m.e.status === 'termine') return;
    var e = m.e, cur = e.currency, fx = cancelEffect(m), ab = e.status === 'en_formation', seat = R.holdsSeat(e);
    ui.modal({
      title: ab ? 'Enregistrer un abandon' : 'Annuler l’inscription',
      body: h`<form data-submit="ins.cancel.save" data-id="${e.id}" class="stack"><p>${ab ? 'L’abandon' : 'L’annulation'} de <strong>${m.person.name}</strong> — ${m.p.title} (${m.s.id}) — est définitive${ab ? '' : ' : pour réinscrire la personne, il faudra ouvrir un nouveau dossier'}.</p>
        <div class="form-grid">${ui.field('Motif', ui.select('reason', REASONS, REASONS[0]))}${ui.field('Précision', ui.input('detail', '', { placeholder: 'Facultatif' }))}</div>
        <div class="ins-effect"><h4>Effet sur la facturation et la session</h4>${ui.dl([
          ['Échéances non émises', fx.removed ? F.plural(fx.removed, 'échéance supprimée', 'échéances supprimées') + ' · ' + F.money(fx.removedAmt, cur) : 'Aucune à supprimer'],
          fx.grouped ? ['Factures groupées', F.plural(fx.grouped, 'échéance commune', 'échéances communes') + ' à plusieurs apprenants : à ajuster depuis la facturation'] : null,
          ['Factures déjà émises', m.fin.issued ? F.plural(m.fin.issued, 'facture conservée', 'factures conservées') + ' · ' + F.money(m.fin.invoiced, cur) + ', dont ' + F.money(m.fin.paid, cur) + ' encaissés' : 'Aucune'],
          m.fin.issued ? ['Régularisation', 'Par avoir, depuis la facturation, selon la clause ci-dessous'] : null,
          ['Clause du contrat', fx.clause],
          ['Place', seat ? 'Libérée : ' + (m.info.seats - 1) + ' places occupées sur ' + m.s.capacity + ' après ' + (ab ? 'l’abandon' : 'l’annulation') : 'Ce dossier n’occupait pas encore de place'],
          fx.waiting.length && seat ? ['Liste d’attente', F.plural(fx.waiting.length, 'dossier pourra', 'dossiers pourront') + ' être admis sur la place libérée'] : null
        ])}</div>
        <div class="row ins-actions">${ui.btn('Conserver l’inscription', 'modal.close')}${ui.btn(ab ? 'Confirmer l’abandon' : 'Confirmer l’annulation', null, null, { tone: 'danger', icon: 'x', submit: true })}</div></form>`
    });
  });
  TR.onSubmit('ins.cancel.save', function (v, d) {
    var m = model(d.id);
    ui.closeModal();
    if (!m || m.closed || m.e.status === 'termine') return;
    var fx = cancelEffect(m), reason = v.reason + (String(v.detail || '').trim() ? ' — ' + String(v.detail).trim() : ''), ab = m.e.status === 'en_formation';
    O.enrol.cancel(d.id, reason);
    TR.update('enrolments', d.id, { cancelReason: reason, cancelledAt: D.today(), waitlist: false });
    TR.where('tasks', function (t) { return t.refType === 'enrolments' && t.refId === d.id && !t.done; }).forEach(function (t) { t.done = true; });
    ui.toast(ab ? 'Abandon enregistré' : 'Inscription annulée', { text: (fx.removed ? F.plural(fx.removed, 'échéance supprimée', 'échéances supprimées') : 'Aucune échéance à supprimer') + (R.holdsSeat(m.e) ? '' : ', place libérée') + '.', link: fx.waiting.length ? ['dossier', fx.waiting[0].id, 'Voir le premier dossier en liste d’attente'] : null });
  });

  /* ---------- Assiduité et résultats ---------- */
  var MENTIONS = ['Sans mention', 'Assez bien', 'Bien', 'Très bien'];
  function resultBlock(m) {
    var e = m.e, certRow = m.cert ? h`<div class="list__item ins-cert" data-action="cert.open" data-id="${m.cert.id}">${ui.icon('certifications')}<div class="list__main"><div class="list__title">${m.cert.title}</div><div class="list__sub">Délivré le ${F.date(m.cert.issuedAt)} · code de vérification <span class="mono">${m.cert.code}</span></div></div>${ui.btn('Ouvrir', 'cert.open', { id: m.cert.id }, { sm: true, icon: 'eye' })}</div>` : '';
    var body;
    if (!m.certifying) body = h`<p class="small muted ins-pad">${e.status === 'termine' ? 'Formation non certifiante : pas de délibération. Le certificat de réalisation et l’attestation de compétences sont délivrés à la clôture de la session.' : 'Formation non certifiante : le certificat de réalisation et l’attestation de compétences seront délivrés à la clôture de la session.'}</p>`;
    else if (e.status !== 'termine') body = h`<p class="small muted ins-pad">${m.closed ? 'Parcours interrompu : pas de présentation devant le jury.' : 'Résultat et mention se saisissent après la délibération du jury, une fois la session terminée (fin prévue le ' + F.date(m.s.end) + ').'}</p>`;
    else if (e.result === 'valide') body = h`<div class="ins-pad">${ui.callout(h`<strong>Certification validée par le jury</strong>${e.mention && e.mention !== 'Sans mention' ? h`, mention ${e.mention}` : ', sans mention'}. ${m.p.level || ''}`, 'good', 'check')}</div>`;
    else body = h`<div class="ins-pad stack stack--sm">${e.result === 'ajourne' ? ui.callout(h`<strong>Ajourné par le jury.</strong> Après rattrapage, enregistrez ici la nouvelle délibération.`, 'warn') : ''}
      <form data-submit="ins.result" data-id="${e.id}" class="ins-result-form">${ui.field('Décision du jury', ui.select('result', [{ id: 'valide', label: 'Validé' }, { id: 'ajourne', label: 'Ajourné' }], 'valide'))}${ui.field('Mention', ui.select('mention', MENTIONS, 'Bien'), 'Sans effet si ajourné')}${ui.btn('Enregistrer la délibération', null, null, { tone: 'primary', icon: 'check', submit: true })}</form></div>`;
    return h`<div class="ins-sub"><div class="ins-sub__head"><h4>Résultat${m.certifying ? ' et mention' : ''}</h4>${m.p.level ? h`<span class="small muted">${m.p.level}</span>` : ''}</div>${body}${certRow ? h`<div class="list">${certRow}</div>` : ''}</div>`;
  }
  function attendanceCard(m, v) {
    var e = m.e, s = m.s, hrs = m.hours;
    if (e.status === 'annule' || (!m.validated && !m.closed)) {
      return ui.card({ title: 'Assiduité et résultats', body: ui.empty(e.status === 'annule' ? 'Aucune séance suivie' : 'La formation n’a pas commencé', e.status === 'annule' ? 'L’inscription a été annulée avant le démarrage.' : 'L’émargement numérique alimentera cette rubrique dès la première séance (' + F.date(s.start) + ').') });
    }
    var att = {}, st = { present: 0, retard: 0, excuse: 0, absent: 0 };
    TR.all('attendance').forEach(function (a) { if (a.enrolmentId === e.id) { att[a.seanceId] = a; st[a.status]++; } });
    var all = S.seancesOf(s.id), past = all.filter(function (x) { return x.date <= m.T; }).reverse(), next = all.filter(function (x) { return x.date > m.T; })[0];
    var open = v.seances === e.id, shown = open ? past : past.slice(0, 6), total = m.p.durationHours || 0;
    var table = past.length ? h`${ui.table({
      rows: shown, compact: true, max: 400, rowAction: function (x) { return { action: 'sheet.open', data: { id: x.id } }; },
      cols: [
        { label: 'Date', cell: function (x) { return h`<span class="nowrap num">${day(x.date)}</span><div class="sub nowrap">${R.slots[x.slot].label} · ${F.hours(x.hours)}</div>`; } },
        { label: 'Séance', cell: function (x) { return h`<div class="strong">${x.title}</div><div class="sub">${S.name('trainers', x.trainerId)} · ${S.roomLabel(x.roomId)}</div>`; } },
        { label: 'Émargement', cell: function (x) { var a = att[x.id]; return a ? h`${ui.status('attendance', a.status)}${a.signedAt ? h`<div class="sub nowrap">${F.time(a.signedAt)} · ${a.method}</div>` : ''}` : ui.pill(x.closed ? 'Non émargé' : 'Feuille ouverte', 'neutral', true); } }
      ]
    })}${past.length > 6 ? h`<div class="table-count ins-pager"><span>${open ? F.plural(past.length, 'séance') : '6 dernières séances sur ' + past.length}</span>${ui.btn(open ? 'Réduire' : 'Afficher toutes les séances', 'vs', { page: 'dossier', key: 'seances', value: open ? '' : e.id }, { sm: true })}</div>` : ''}`
      : h`<p class="small muted ins-pad">${e.status === 'termine' ? 'Parcours achevé le ' + F.date(s.end) + ' : les feuilles d’émargement de plus de dix semaines sont archivées avec le dossier.' : next ? 'Première séance le ' + F.date(next.date, 'long') + '.' : 'Aucune séance au planning pour l’instant.'}</p>`;
    return ui.card({
      title: 'Assiduité et résultats', sub: hrs.planned ? F.pct(hrs.rate) + ' d’assiduité' : null, flush: true,
      body: h`<div class="ins-figs"><div><span class="ins-figs__l">Heures réalisées</span><span class="ins-figs__v num">${F.hours(hrs.done)}<small>sur ${F.hours(hrs.planned)} prévues à ce jour</small></span>${ui.progress(hrs.done, hrs.planned || 1, hrs.rate == null ? null : hrs.rate >= 0.9 ? 'good' : hrs.rate >= 0.8 ? 'warn' : 'bad')}</div>
        <div><span class="ins-figs__l">Parcours</span><span class="ins-figs__v num">${total ? F.pct(Math.min(1, hrs.done / total)) : '—'}<small>des ${F.hours(total)} du programme</small></span>${ui.progress(hrs.done, total || 1, 'thread')}</div>
        <div><span class="ins-figs__l">Émargements</span><span class="ins-figs__v num">${st.present + st.retard}<small>${F.plural(st.retard, 'retard')} · ${F.plural(st.excuse, 'absence justifiée', 'absences justifiées')}</small></span><span class="small ${st.absent ? 'ins-late' : 'muted'}">${st.absent ? F.plural(st.absent, 'absence non justifiée', 'absences non justifiées') : 'aucune absence non justifiée'}</span></div></div>
        ${table}${next && past.length ? h`<p class="small muted ins-pad">Prochaine séance : ${F.date(next.date, 'long')}, ${R.slots[next.slot].label.toLowerCase()} — ${next.title}.</p>` : ''}${resultBlock(m)}`
    });
  }
  TR.onSubmit('ins.result', function (v, d) {
    var m = model(d.id);
    if (!m || m.e.status !== 'termine' || !m.certifying || m.e.result === 'valide') return;
    var had = !!m.cert;
    O.enrol.setResult(d.id, v.result, v.mention);
    ui.toast(v.result === 'valide' ? 'Certification validée' : 'Ajournement enregistré', { tone: v.result === 'valide' ? 'good' : null, text: v.result === 'valide' ? (v.mention !== 'Sans mention' ? 'Mention ' + v.mention + '. ' : '') + (had ? '' : 'Le titre est délivré, avec son code de vérification.') : 'Une nouvelle délibération pourra être enregistrée après rattrapage.' });
  });

  /* ---------- Accessibilité ---------- */
  var ACC = ['Supports adaptés et temps majoré', 'Accès de plain-pied et place de stationnement', 'Sous-titrage en classe virtuelle', 'Pauses aménagées'];
  function accessCard(m) {
    var e = m.e, ref = referent(), locked = m.closed || e.status === 'termine';
    var task = TR.find('tasks', function (t) { return t.refType === 'enrolments' && t.refId === e.id && t.kind === 'Qualité' && !t.done; });
    var head = e.accessibility
      ? h`<div class="callout callout--thread">${ui.icon('user')}<div><strong>Aménagement demandé.</strong> ${e.accessibility.replace(/^Aménagement demandé : /, '').replace(/^./, function (c) { return c.toUpperCase(); })}.<div class="small" style="margin-top:3px">Signalé à ${ref.name}, référente handicap${task ? ' · tâche à échéance du ' + F.date(task.dueDate, 'court') : ''} · repris sur la convocation.</div></div></div>`
      : h`<p class="muted">Aucun aménagement demandé. Si l’apprenant signale une situation de handicap, enregistrez le besoin ici : ${ref.name}, référente handicap, est prévenue et l’aménagement figure sur la convocation.</p>`;
    if (locked) return ui.card({ title: 'Accessibilité', body: head });
    return ui.card({
      title: 'Accessibilité', sub: e.accessibility ? 'aménagement suivi' : null,
      body: h`<div class="stack stack--sm">${head}<form data-submit="ins.acc.save" data-id="${e.id}" class="stack stack--sm">${ui.field(e.accessibility ? 'Modifier l’aménagement' : 'Besoin exprimé et aménagement prévu', h`<textarea class="textarea ins-acc" name="text" id="ins-acc-text" required placeholder="Supports, rythme, accès aux locaux, matériel, tiers temps…">${e.accessibility ? cap(e.accessibility.replace(/^Aménagement demandé : /, '')) : ''}</textarea>`)}
        <div class="ins-chips">${ACC.map(function (t) { return h`<button type="button" class="chip ins-suggest" data-action="ins.acc.suggest" data-text="${t}">${ui.icon('plus')}${t}</button>`; })}</div>
        <div class="row row--wrap ins-actions">${e.accessibility ? ui.btn('Retirer l’aménagement', 'ins.acc.clear', { id: e.id }, { tone: 'danger' }) : ''}${ui.btn(e.accessibility ? 'Mettre à jour' : 'Enregistrer et prévenir la référente', null, null, { tone: 'primary', icon: 'check', submit: true })}</div></form></div>`
    });
  }
  TR.on('ins.acc.suggest', function (d) {
    var ta = document.getElementById('ins-acc-text');
    if (!ta || TR.norm(ta.value).indexOf(TR.norm(d.text)) !== -1) return;
    var cur = ta.value.trim();
    ta.value = cur ? cur.replace(/[.\s]+$/, '') + ', ' + d.text.charAt(0).toLowerCase() + d.text.slice(1) : d.text;
    ta.focus();
  });
  TR.onSubmit('ins.acc.save', function (v, d) {
    var m = model(d.id), text = String(v.text || '').trim().replace(/\.$/, '');
    if (!m || !text) return;
    var ref = referent(), first = !m.e.accessibility;
    O.enrol.setAccessibility(d.id, text);
    if (!TR.find('tasks', function (t) { return t.refType === 'enrolments' && t.refId === d.id && t.kind === 'Qualité' && !t.done; })) O.task.create({ title: 'Organiser l’aménagement — ' + m.person.name, dueDate: D.addWorkdays(m.T, 2), ownerId: ref.id, kind: 'Qualité', refType: 'enrolments', refId: d.id, siteId: m.e.siteId });
    O.mail(ref.email, 'Aménagement à organiser — ' + m.person.name, 'Bonjour ' + ref.name.split(' ')[0] + ',\n\n' + m.person.name + ' (' + m.p.title + ', ' + m.s.id + ', ' + starts(m.s.start) + ') a besoin de l’aménagement suivant : ' + text + '.\n\nLe besoin est enregistré au dossier ' + m.e.id + ' et figure sur la convocation.\n\n' + O.actor(), { personId: m.person.id, enrolmentId: d.id });
    ui.toast(first ? 'Aménagement enregistré' : 'Aménagement mis à jour', { tone: 'good', text: ref.name + ', référente handicap, est prévenue.' });
  });
  TR.on('ins.acc.clear', function (d) {
    var m = model(d.id);
    if (!m || !m.e.accessibility) return;
    ui.confirm({
      title: 'Retirer l’aménagement ?', danger: true, okLabel: 'Retirer',
      text: 'Le besoin ne figurera plus sur la convocation ni dans le suivi de la référente handicap. Le retrait reste tracé dans le fil du dossier.',
      onOk: function () {
        O.enrol.setAccessibility(d.id, null);
        TR.where('tasks', function (t) { return t.refType === 'enrolments' && t.refId === d.id && t.kind === 'Qualité' && !t.done; }).forEach(function (t) { t.done = true; });
        ui.toast('Aménagement retiré');
      }
    });
  });

  /* ---------- Colonne latérale : le fil, les coordonnées, les systèmes ---------- */
  function threadCard(m, v) {
    var ev = S.thread({ enrolmentId: m.e.id }), open = v.thread === m.e.id, max = 12;
    return ui.card({
      title: 'Le fil du dossier', sub: F.plural(ev.length, 'événement'), cls: 'card--thread',
      body: h`${ui.thread(ev, open ? null : { max: max })}${ev.length > max ? h`<div style="margin-top:10px">${ui.btn(open ? 'Réduire le fil' : 'Afficher tout le fil', 'vs', { page: 'dossier', key: 'thread', value: open ? '' : m.e.id }, { sm: true })}</div>` : ''}`
    });
  }
  function contactCard(m) {
    var e = m.e, s = m.s, p = m.person;
    return ui.card({ title: 'Coordonnées et liens', body: ui.dl([
      ['Apprenant', lnk('contact', p.id, p.name)],
      ['E-mail', h`<span class="ins-mail">${brk(p.email)}</span>`],
      ['Téléphone', p.phone],
      ['Fonction', p.jobTitle],
      ['Entreprise', m.company ? lnk('compte', m.company.id, m.company.name) : p.companyId ? h`${lnk('compte', p.companyId, S.name('companies', p.companyId))} <span class="muted">· finance à titre personnel</span>` : 'Particulier'],
      ['Programme', lnk('programme', m.p.id, m.p.title)],
      ['Session', h`${lnk('session', s.id, s.label)} <span class="mono muted">${s.id}</span>`],
      ['Dates', F.range(s.start, s.end)],
      ['Lieu', s.distance ? 'À distance' : ty(m.site.label) + ' · ' + s.modality.toLowerCase()],
      ['Gestionnaire', S.name('staff', s.managerId)],
      e.opportunityId ? ['Opportunité', lnk('opportunite', e.opportunityId, e.opportunityId)] : null,
      ['Dossier ouvert le', F.date(e.createdAt)]
    ]) });
  }
  function systemsCard(m) {
    var e = m.e, p = m.person, r = rule('enrolment.validated'), run = r ? TR.find('automationRuns', function (x) { return x.ruleId === r.id && x.subject.indexOf(p.name) === 0; }) : null;
    var by = m.validated ? 'créé le ' + F.date(run ? run.at : e.validatedAt) + ' par la règle « ' + (r ? r.name : 'Inscription validée') + ' »' : '';
    var store = m.docs.length ? m.docs[0].storage : 'Dossiers/' + m.s.id + '/' + p.lastName.toUpperCase() + ' ' + p.firstName;
    var einv = m.fin.rows.filter(function (x) { return x.invoice.eInvoice; }).length;
    var rows = [
      ['CRM', e.opportunityId ? h`Opportunité ${lnk('opportunite', e.opportunityId, e.opportunityId)} gagnée : dossier ouvert sans ressaisie` : 'Dossier ouvert directement par la scolarité'],
      ['Microsoft 365', p.m365 ? h`Compte <span class="mono">${brk(account(p))}</span>${by ? ', ' + by : ''}` : 'Le compte sera créé à la validation de l’inscription'],
      ['Moodle', p.moodle ? 'Inscrit au cours ' + m.p.lmsCourse + ', groupe ' + m.s.id : 'Inscription au cours ' + m.p.lmsCourse + ' à la validation'],
      ['SharePoint', m.docs.length ? h`${F.plural(m.docs.length, 'document classé', 'documents classés')} dans <span class="mono">${brk(store)}</span>` : h`Le dossier <span class="mono">${brk(store)}</span> sera ouvert au premier document`],
      ['Signature', m.contract && m.contract.signedAt ? 'Signature électronique du ' + F.dateTime(m.contract.signedAt) + ', preuve archivée' : m.contract && m.contract.status === 'a_signer' ? 'Enveloppe de signature en attente depuis le ' + F.date(m.contract.sentAt || m.contract.createdAt) : m.contract ? 'Exemplaire signé reçu hors signature électronique' : 'Aucune enveloppe pour l’instant'],
      ['Finance', m.fin.rows.length ? F.plural(m.fin.rows.length, 'échéance') + ', dont ' + m.fin.issued + ' facturée' + (m.fin.issued > 1 ? 's' : '') + (einv ? ' · ' + einv + ' transmise' + (einv > 1 ? 's' : '') + ' à la plateforme de facturation électronique' : '') : 'L’échéancier sera créé à la validation']
    ];
    return ui.card({ title: 'Systèmes touchés par ce dossier', body: h`<ul class="ins-sys">${rows.map(function (x) { return h`<li>${ui.sys(x[0])}<span>${x[1]}</span></li>`; })}</ul>` });
  }

  function kpis(m) {
    var e = m.e, cur = e.currency, fin = m.fin, hrs = m.hours;
    return [
      { label: 'Pièces du dossier', value: m.d.done, unit: '/ ' + m.d.total, sub: m.d.complete ? 'dossier complet' : 'manque : ' + m.d.missing.map(function (x) { return x.id === 'convention' ? m.kind.type + ' signé' + m.kind.e : ty(x.label).toLowerCase(); }).join(', '), tone: m.d.complete ? 'good' : m.open ? 'warn' : null },
      { label: 'Prix de la formation', value: F.money(e.price, cur), sub: e.funding.map(function (f) { return short(f.type) + ' ' + F.pct(f.amount / e.price); }).join(' · ') },
      { label: 'Facturé', value: F.money(fin.invoiced, cur), sub: fin.rows.length ? 'encaissé ' + F.money(fin.paid, cur) + (fin.late ? ' · ' + F.money(fin.late, cur) + ' en retard' : fin.planned ? ' · à émettre ' + F.money(fin.planned, cur) : '') : m.closed ? 'aucune facture' : 'échéancier créé à la validation', tone: fin.late ? 'bad' : null },
      { label: 'Assiduité', value: hrs.planned ? F.pct(hrs.rate) : '—', sub: hrs.planned ? F.hours(hrs.done) + ' réalisées sur ' + F.hours(hrs.planned) + ' prévues' : e.status === 'termine' ? 'parcours achevé le ' + F.date(m.s.end) : m.closed ? 'dossier clos' : 'la session ' + starts(m.s.start), tone: hrs.planned ? (hrs.rate >= 0.9 ? 'good' : hrs.rate >= 0.8 ? 'warn' : 'bad') : null }
    ];
  }
  /* Dossier suivant à finaliser, dans l'ordre d'urgence (boucle sur les dossiers ouverts du périmètre). */
  function nextOpen(id) {
    var T = D.today(), l = TR.where('enrolments', function (e) { return S.inScope(e) && isOpen(e); });
    l = TR.sortBy(l, function (e) { var s = TR.get('sessions', e.sessionId); return (s.start >= T ? '0' : '1') + s.start + e.id; });
    var i = -1;
    for (var k = 0; k < l.length; k++) if (l[k].id === id) i = k;
    var n = l[(i + 1) % (l.length || 1)];
    return n && n.id !== id ? n : null;
  }

  TR.route('dossier', {
    title: 'Dossier d’inscription', space: 'bo', parent: 'inscriptions',
    render: function (id) {
      var m = model(id);
      if (!m) return ui.empty('Dossier introuvable', ui.link('inscriptions', null, 'Retour aux inscriptions'));
      var v = TR.vs('dossier', { thread: '', seances: '', fund: null }), e = m.e, s = m.s, nx = nextOpen(id);
      return h`${ui.pageHead({
        crumbs: [['Inscriptions', 'inscriptions'], [e.id]], eyebrow: m.p.family + ' · ' + m.site.name + ' · ' + s.modality, title: m.person.name,
        sub: h`${m.p.title} — ${s.label} · ${F.range(s.start, s.end)} · <span class="mono">${s.id}</span>${m.company ? h` · ${m.company.name}` : ''}`,
        actions: h`${e.waitlist && m.pending ? ui.pill('Liste d’attente' + (m.rank ? ', rang ' + m.rank : ''), 'warn') : ''}${e.accessibility ? ui.pill('Aménagement', 'thread', true) : ''}${ui.status('enrol', e.status)}${nx ? ui.linkBtn('Dossier suivant', 'dossier', nx.id, { icon: 'arrow' }) : ''}`
      })}
      <div class="stack">
        ${ui.card({ body: h`${ui.steps(steps(m))}${nextBanner(m)}` })}
        ${ui.kpis(kpis(m))}
        <div class="grid grid--main ins-cols"><div class="stack">${piecesCard(m)}${admissionCard(m)}${fundingCard(m)}${documentsCard(m)}${validationCard(m)}${attendanceCard(m, v)}${accessCard(m)}</div>
        <div class="stack">${threadCard(m, v)}${contactCard(m)}${systemsCard(m)}</div></div>
      </div>`;
    }
  });
})();
