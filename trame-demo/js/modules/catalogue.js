/* Catalogue et sessions : l'offre de formation, la fiche programme telle qu'elle est publiée, la liste des sessions
   et la fiche d'une session (participants, séances, documents, évaluations, finances, fil).
   Remplace les fiches produit du CRM, le tableur de suivi des sessions et les exports du logiciel de scolarité. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  var FAMILIES = ['Diplômant', 'Certifiant', 'VAE', 'Formation courte', 'Sur mesure'];
  var FAMILY_TONE = { 'Diplômant': 'accent', 'Certifiant': 'info', 'VAE': 'thread' };
  var OPEN = ['planifiee', 'confirmee'];
  var CANCEL_REASONS = ['Seuil d’ouverture non atteint', 'Indisponibilité de l’intervenant', 'Report à la demande de l’entreprise cliente', 'Indisponibilité des locaux', 'Cas de force majeure'];

  /* ---------- Petits utilitaires ---------- */
  function typo(s) { return String(s == null ? '' : s).replace(/'/g, '’'); } // certains libellés du socle gardent l'apostrophe droite
  function nm(table, id) { return typo(S.name(table, id)); }
  function when(iso) { var n = D.diff(iso, D.today()); return Math.abs(n) < 60 ? typo(F.rel(iso)) : 'le ' + F.date(iso); }
  function has(page) { return !!TR.routes[page]; }
  function xlink(page, id, label) { return has(page) ? ui.link(page, id, label) : label; } // lien seulement si l'écran voisin existe
  function curOf(siteId) { var site = TR.get('sites', siteId); return site && site.entityId === 'CI' ? 'XOF' : 'EUR'; }
  function curName(cur) { return cur === 'XOF' ? 'francs CFA' : 'euros'; }
  function convTo(amount, from, to) { return from === to ? amount : to === 'EUR' ? amount / TR.XOF_PER_EUR : amount * TR.XOF_PER_EUR; }
  function priceIn(p, cur) { return cur === 'XOF' ? p.priceXOF || F.fromEur(p.priceEUR * 0.7, 'XOF') : p.priceEUR; } // même repli que O.session.create
  function isCertifying(p) { return p.family === 'Diplômant' || p.family === 'Certifiant'; }
  function isOpen(s) { return OPEN.indexOf(s.status) !== -1; }
  function endedText(s) { return s.end > D.today() ? 'clôturée par anticipation' : 'terminée ' + when(s.end); }
  function familyPill(p) { return ui.pill(p.family, FAMILY_TONE[p.family] || 'neutral', true); }
  function duration(p) { return F.plural(p.durationDays, 'jour') + ' · ' + F.num(p.durationHours) + ' h'; }
  function dayLabel(iso) { return TR.cal.JOURS[D.dow(iso) - 1] + ' ' + F.date(iso, 'court'); }
  function clock(t) { return TR.i18n.lang === 'fr' ? t.replace(':', ' h ').replace(' h 00', ' h') : TR.fmt.clock(t); }
  function rhythm(p) {
    if (!p.rhythm) return p.durationDays > 1 ? p.durationDays + ' jours consécutifs' : 'Une journée';
    var len = p.rhythm.len === 1 ? 'Une journée' : p.rhythm.len + ' jours', gap = p.rhythm.gap;
    return len + (gap >= 28 && gap <= 31 ? ' par mois' : ' toutes les ' + Math.round(gap / 7) + ' semaines') + (p.months ? ', sur ' + p.months + ' mois' : '');
  }
  /* Journées par module : même découpage que celui qui nomme les séances au planning. */
  function moduleDays(p) {
    var n = p.modules.length, out = p.modules.map(function () { return 0; });
    for (var d = 0; d < p.durationDays; d++) out[Math.min(n - 1, Math.floor(d / Math.max(1, p.durationDays / n)))]++;
    return out;
  }
  function label(text) { return h`<span class="cat-label">${text}</span>`; }
  function satCell(sat) {
    if (!sat || !sat.n) return h`<span class="faint">—</span>`;
    return h`<span class="nowrap">${ui.stars(sat.avg)} <strong class="num">${F.dec(sat.avg)}</strong> <span class="small muted">· ${F.num(sat.n)} avis</span></span>`;
  }
  function npsText(n) { return n == null ? '—' : (n > 0 ? '+' : '') + n; }
  function fillTone(i) { return i.atRisk ? 'bad' : i.fill >= 0.85 ? 'good' : isOpen(i.session) && i.seats < i.session.minSize ? 'warn' : null; }
  /* Jauge de remplissage avec le repère du seuil d'ouverture. */
  function fillMeter(i) {
    var s = i.session, min = s.capacity ? TR.clamp((s.minSize / s.capacity) * 100, 0, 100) : 0;
    return h`<div class="meter cat-fill" title="${i.seats} inscrits · seuil d’ouverture ${s.minSize} · capacité ${s.capacity}"><span class="cat-fill__bar">${ui.progress(i.seats, s.capacity, fillTone(i))}<i class="cat-fill__min" style="left:${min.toFixed(1)}%"></i></span><span class="meter__val">${i.seats} / ${s.capacity}</span></div>`;
  }
  function sessionPill(i) { return i.atRisk ? ui.pill('Sous le seuil', 'bad') : ui.status('session', i.session.status); }
  function figure(lbl, value, sub, tone) { return h`<div class="cat-fig${tone ? ' cat-fig--' + tone : ''}">${label(lbl)}<div class="cat-fig__v">${value}</div>${sub ? h`<div class="cat-fig__s">${sub}</div>` : ''}</div>`; }

  /* =====================================================================================
     Sélecteurs propres à l'offre (ajoutés à TR.sel s'ils n'existent pas déjà)
     ===================================================================================== */
  /* Indicateurs par programme, en une passe sur les sessions et les inscriptions.
     o.scope (défaut : vrai) limite au site choisi ; o.attendance ajoute l'assiduité (une passe sur les émargements). */
  if (!S.programmeStats) S.programmeStats = function (o) {
    o = o || {};
    var T = D.today(), since = D.add(T, -365), scoped = o.scope !== false, by = {}, ses = {};
    TR.all('programmes').forEach(function (p) {
      by[p.id] = { programme: p, sessions: [], upcoming: [], open: 0, next: null, running: 0, finished: 0, sold12: 0, learners: 0, inTraining: 0, done: 0, left: 0, passed: 0, failed: 0, adapted: 0, delaySum: 0, delayN: 0, fillSum: 0, fillN: 0, attTotal: 0, attOk: 0 };
    });
    TR.all('sessions').forEach(function (s) {
      var b = by[s.programmeId];
      if (!b || s.status === 'annulee' || (scoped && !S.inScope(s))) return;
      ses[s.id] = { session: s, seats: 0, b: b };
      b.sessions.push(s);
      if (s.status === 'en_cours') b.running++;
      if (s.status === 'terminee') b.finished++;
    });
    TR.all('enrolments').forEach(function (e) {
      var x = ses[e.sessionId];
      if (!x) return;
      var b = x.b;
      if (R.holdsSeat(e)) { x.seats++; if (e.createdAt >= since) b.sold12++; b.delaySum += Math.max(0, D.diff(x.session.start, e.createdAt)); b.delayN++; }
      if (e.status === 'en_formation' || e.status === 'termine' || e.status === 'abandon') b.learners++;
      if (e.status === 'en_formation') b.inTraining++;
      if (x.session.status === 'terminee') { if (e.status === 'termine') b.done++; else if (e.status === 'abandon') b.left++; }
      if (e.result === 'valide') b.passed++; else if (e.result === 'ajourne') b.failed++;
      if (e.accessibility) b.adapted++;
    });
    Object.keys(ses).forEach(function (id) {
      var x = ses[id], s = x.session, b = x.b;
      if (s.status === 'en_cours' || s.status === 'terminee') { b.fillSum += s.capacity ? x.seats / s.capacity : 0; b.fillN++; }
      if (isOpen(s) && s.start >= T) { b.upcoming.push(s); if (x.seats < s.capacity) b.open++; }
    });
    if (o.attendance) {
      var bySeance = {};
      TR.all('seances').forEach(function (x) { if (ses[x.sessionId]) bySeance[x.id] = ses[x.sessionId].b; });
      TR.all('attendance').forEach(function (a) { var b = bySeance[a.seanceId]; if (!b) return; b.attTotal++; if (a.status === 'present' || a.status === 'retard') b.attOk++; });
    }
    Object.keys(by).forEach(function (id) {
      var b = by[id];
      b.upcoming = TR.sortBy(b.upcoming, function (s) { return s.start; });
      b.next = b.upcoming[0] || null;
      b.fillAvg = b.fillN ? b.fillSum / b.fillN : null;
      b.completion = b.done + b.left ? b.done / (b.done + b.left) : null;
      b.success = b.passed + b.failed ? b.passed / (b.passed + b.failed) : null;
      b.accessDelay = b.delayN ? b.delaySum / b.delayN : null;
      b.attendance = b.attTotal ? b.attOk / b.attTotal : null;
    });
    return by;
  };

  /* Finances d'une session, dans la devise de la session : factures (émises, encaissées, prévues) et coût des
     intervenants (séances au planning × tarif journalier, au prorata des heures sur une journée de 7 h).
     Le planning détaillé ne couvre pas toujours tout le parcours : le coût est alors projeté sur le nombre total de journées. */
  if (!S.sessionFinance) S.sessionFinance = function (s) {
    var f = { currency: s.currency, invoiced: 0, paid: 0, due: 0, overdue: 0, overdueCount: 0, planned: 0, invoices: [], byPayer: {}, trainers: [], halfDays: 0, hours: 0, cost: 0 };
    TR.all('invoices').forEach(function (i) {
      if (i.sessionId !== s.id || i.status === 'annulee') return;
      f.invoices.push(i);
      var b = f.byPayer[i.payerType] || (f.byPayer[i.payerType] = { type: i.payerType, amount: 0, n: 0 });
      b.amount += i.total; b.n++;
      if (i.status === 'prevue') { f.planned += i.total; return; }
      f.invoiced += i.total; f.paid += i.paid || 0; f.due += S.due(i);
      if (S.invoiceState(i) === 'en_retard') { f.overdue += S.due(i); f.overdueCount++; }
    });
    f.expected = f.invoiced + f.planned;
    var byTrainer = {}, days = {};
    TR.all('seances').forEach(function (x) {
      if (x.sessionId !== s.id) return;
      var t = TR.get('trainers', x.trainerId);
      if (!t) return;
      var b = byTrainer[t.id] || (byTrainer[t.id] = { trainer: t, seances: 0, hours: 0, cost: 0 }), c = convTo((t.dayRate * x.hours) / 7, t.currency, s.currency);
      b.seances++; b.hours += x.hours; b.cost += c;
      f.halfDays++; f.hours += x.hours; f.cost += c; days[x.date] = 1;
    });
    f.trainers = TR.sortBy(Object.keys(byTrainer).map(function (k) { return byTrainer[k]; }), function (b) { return b.cost; }, true);
    f.daysPlanned = Object.keys(days).length;
    f.projected = f.daysPlanned > 0 && s.daysTotal > f.daysPlanned;
    f.costProjected = f.projected ? (f.cost / f.daysPlanned) * s.daysTotal : f.cost;
    f.margin = f.expected - f.costProjected;
    f.marginRate = f.expected ? f.margin / f.expected : null;
    return f;
  };

  /* =====================================================================================
     Programmer une session : même fenêtre pour la création, le choix du programme et la duplication
     ===================================================================================== */
  var draft = null; // brouillon de la fenêtre (elle vit hors du cycle d'affichage des écrans)

  function managers(siteId) {
    var l = TR.where('staff', function (x) { return x.role === 'Gestionnaire de formation'; });
    return l.filter(function (x) { return x.siteId === siteId; }).concat(l.filter(function (x) { return x.siteId !== siteId; }));
  }
  /* Intervenants dont l'expertise couvre un domaine du programme : d'abord ceux du site (ou habitués des classes virtuelles). */
  function trainerPool(p, siteId, distance) {
    var match = TR.where('trainers', function (t) { return t.expertise.some(function (e) { return p.domains.indexOf(e) !== -1; }); });
    function here(t) { return distance ? t.remote : t.siteIds.indexOf(siteId) !== -1; }
    var pool = { here: match.filter(here), others: match.filter(function (t) { return !here(t); }) };
    if (!match.length) pool.others = TR.all('trainers').slice(0, 1);
    return pool;
  }
  function typicalCapacity(p, siteId) {
    var l = TR.sortBy(TR.where('sessions', function (s) { return s.programmeId === p.id; }), function (s) { return (s.siteId === siteId ? '1' : '0') + s.start; }, true);
    return l.length ? l[0].capacity : 14;
  }
  function newDraft(o) {
    var scope = S.siteId(), p = TR.get('programmes', o.programmeId) || TR.all('programmes')[0], siteId = o.siteId || (scope === 'all' ? 'PAR' : scope);
    return {
      programmeId: p.id, lock: !!o.lock, siteId: siteId, start: o.start || R.nextOpen(D.add(D.today(), 45)), label: '',
      capacity: o.capacity || typicalCapacity(p, siteId), price: o.price != null ? o.price : priceIn(p, curOf(siteId)), priceAuto: o.price == null,
      managerId: o.managerId || managers(siteId)[0].id, leadTrainerId: o.leadTrainerId || null, distance: !!o.distance, intraCompanyId: o.intraCompanyId || '', sourceId: o.sourceId || null
    };
  }
  function liveSelect(name, options, value) {
    return h`<select class="select" name="${name}" data-input="session.draft" data-key="${name}">${options.map(function (op) { return h`<option value="${op.id}" ${String(op.id) === String(value) ? TR.raw('selected') : ''}>${op.label}</option>`; })}</select>`;
  }
  function sessionModal(focus) {
    var d = draft, p = TR.get('programmes', d.programmeId), cur = curOf(d.siteId), remoteOnly = p.modality === 'À distance', distance = remoteOnly || d.distance;
    var pool = trainerPool(p, d.siteId, distance), all = pool.here.concat(pool.others), mgrs = managers(d.siteId), first = R.nextOpen(d.start), source = d.sourceId ? TR.get('sessions', d.sourceId) : null;
    if (!all.some(function (t) { return t.id === d.leadTrainerId; })) d.leadTrainerId = all[0].id;
    if (!mgrs.some(function (m) { return m.id === d.managerId; })) d.managerId = mgrs[0].id;
    function tOpt(t) { return h`<option value="${t.id}" ${t.id === d.leadTrainerId ? TR.raw('selected') : ''}>${t.name} — ${t.expertise.join(', ')}</option>`; }
    var companies = TR.sortBy(TR.where('companies', function (c) { return d.siteId === 'ABJ' ? c.siteId === 'ABJ' : c.siteId !== 'ABJ'; }), function (c) { return c.name; });
    ui.modal({
      title: source ? 'Dupliquer la session ' + source.id : 'Programmer une session', size: 'lg',
      body: h`<form data-submit="session.create" class="stack" novalidate>
        ${source ? ui.callout(h`Copie de <strong>${S.sessionLabel(source)}</strong> : même site, même capacité, même tarif et même équipe. Il ne reste qu’à choisir la date de début ; les participants ne sont pas repris.`) : ''}
        <div class="form-grid">
          ${d.lock ? h`<div class="field span-2"><span class="field__label">Programme</span><div class="cat-readonly"><strong>${p.title}</strong><span class="small muted">${p.family} · ${duration(p)} · ${p.modality}</span></div><input type="hidden" name="programmeId" value="${p.id}"></div>`
            : ui.field('Programme', liveSelect('programmeId', TR.all('programmes').map(function (x) { return { id: x.id, label: x.title + ' — ' + x.durationDays + ' j' }; }), p.id), p.family + ' · ' + duration(p) + ' · ' + p.modality, 'span-2')}
          ${ui.field('Site', liveSelect('siteId', TR.all('sites').map(function (x) { return { id: x.id, label: x.label }; }), d.siteId), 'Facturation en ' + curName(cur) + ' par l’entité ' + (cur === 'XOF' ? 'ivoirienne' : 'française'))}
          ${ui.field('Date de début', h`<input class="input" type="date" name="start" value="${d.start}" min="${D.today()}" required data-input="session.draft" data-key="start">`, first !== d.start ? 'Jour non ouvré : la session débutera le ' + F.date(first, 'long') : 'Premier jour : ' + F.date(first, 'long'))}
          ${ui.field('Capacité', ui.input('capacity', d.capacity, { type: 'number', min: 1, step: 1, required: true }), 'Seuil d’ouverture fixé à 40 % des places, 4 participants au minimum')}
          ${ui.field(p.intra ? 'Tarif du parcours (' + (cur === 'XOF' ? 'F CFA' : '€') + ')' : 'Tarif par participant (' + (cur === 'XOF' ? 'F CFA' : '€') + ')', ui.input('price', d.price, { type: 'number', min: 0, step: 'any', required: true }), d.priceAuto ? 'Tarif du catalogue pour ce site' : 'Tarif catalogue : ' + F.money(priceIn(p, cur), cur))}
          ${ui.field('Gestionnaire de formation', ui.select('managerId', mgrs.map(function (m) { return { id: m.id, label: m.name + ' — ' + nm('sites', m.siteId) }; }), d.managerId))}
          ${ui.field('Intervenant référent', h`<select class="select" name="leadTrainerId" required>${pool.here.length ? h`<optgroup label="${distance ? 'Habitués des classes virtuelles' : 'Interviennent sur ce site'}">${pool.here.map(tOpt)}</optgroup>` : ''}${pool.others.length ? h`<optgroup label="Autres intervenants du domaine">${pool.others.map(tOpt)}</optgroup>` : ''}</select>`, F.plural(all.length, 'intervenant qualifié', 'intervenants qualifiés') + ' : ' + p.domains.join(', '))}
          ${p.intra ? ui.field('Entreprise cliente', ui.select('intraCompanyId', companies.map(function (c) { return { id: c.id, label: typo(c.name) }; }), d.intraCompanyId, { blank: 'Choisir l’entreprise…', required: true }), 'Parcours réservé aux salariés de cette entreprise') : ''}
          ${ui.field('Intitulé', ui.input('label', d.label, { placeholder: 'Session ' + TR.cal.MOIS_LONG[D.toDate(first).getMonth()] }), 'Facultatif : à défaut, le mois de démarrage')}
          ${remoteOnly ? '' : h`<div class="field span-2"><label class="check"><input type="checkbox" name="distance" data-input="session.draft" data-key="distance" ${d.distance ? TR.raw('checked') : ''}><span>Session entièrement à distance (classes virtuelles) : aucune salle n’est réservée</span></label></div>`}
        </div>
        ${ui.callout(h`<strong>${duration(p)}</strong> · ${rhythm(p).toLowerCase()}. Les journées sont posées en jours ouvrés, hors jours fériés et fermeture de fin d’année ; les séances des quatre prochains mois sont créées au planning ${distance ? 'en classe virtuelle' : 'avec une salle adaptée à la capacité'} et la session est publiée sur le site web.`, 'thread', 'calendar')}
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Programmer la session', null, null, { tone: 'primary', icon: 'check', submit: true })}</div>
      </form>`
    });
    if (focus) { var el = document.querySelector('#modal-host [name="' + focus + '"]'); if (el) el.focus(); }
  }
  TR.on('session.new', function (d) { draft = newDraft({ programmeId: d.programme, lock: !!d.programme }); sessionModal(); });
  TR.on('session.duplicate', function (d) {
    var s = TR.get('sessions', d.id);
    if (!s) return;
    var p = TR.get('programmes', s.programmeId);
    draft = newDraft({ programmeId: s.programmeId, lock: true, siteId: s.siteId, capacity: s.capacity, price: s.price, managerId: s.managerId, leadTrainerId: s.leadTrainerId, distance: s.distance && p.modality !== 'À distance', intraCompanyId: s.intraCompanyId, sourceId: s.id, start: R.nextOpen(D.add(D.today(), 60)) });
    sessionModal();
  });
  /* Un choix qui change les valeurs proposées (programme, site, date, distance) réaffiche la fenêtre en gardant la saisie. */
  TR.onInput('session.draft', function (value, data, el) {
    var d = draft, f = el.form && el.form.elements;
    if (!d || !f) return;
    var curBefore = curOf(d.siteId);
    d.capacity = f.capacity.value; d.label = f.label.value; d.managerId = f.managerId.value; d.leadTrainerId = f.leadTrainerId.value;
    if (f.intraCompanyId) d.intraCompanyId = f.intraCompanyId.value;
    if (String(f.price.value) !== String(d.price)) { d.price = f.price.value; d.priceAuto = false; }
    if (data.key === 'start') d.start = value || d.start;
    if (data.key === 'distance') d.distance = !!value;
    if (data.key === 'programmeId') { d.programmeId = value; d.capacity = typicalCapacity(TR.get('programmes', value), d.siteId); d.leadTrainerId = null; d.intraCompanyId = ''; d.priceAuto = true; }
    if (data.key === 'siteId') { d.siteId = value; d.managerId = managers(value)[0].id; d.leadTrainerId = null; d.intraCompanyId = ''; if (curOf(value) !== curBefore) d.priceAuto = true; }
    if (d.priceAuto) d.price = priceIn(TR.get('programmes', d.programmeId), curOf(d.siteId));
    sessionModal(data.key);
  });
  /* O.session.create choisit seul le gestionnaire et les intervenants : on applique ensuite le choix fait dans la fenêtre. */
  function applyTeam(s, managerId, leadId) {
    var patch = {};
    if (TR.get('staff', managerId) && managerId !== s.managerId) patch.managerId = managerId;
    if (TR.get('trainers', leadId) && leadId !== s.leadTrainerId) {
      var old = s.leadTrainerId, inTeam = s.trainerIds.indexOf(leadId) !== -1;
      patch.leadTrainerId = leadId;
      patch.trainerIds = [leadId].concat(s.trainerIds.filter(function (x) { return x !== leadId && (inTeam || x !== old); }));
      if (!inTeam) TR.where('seances', function (x) { return x.sessionId === s.id && x.trainerId === old; }).forEach(function (x) { TR.update('seances', x.id, { trainerId: leadId }); });
    }
    if (!Object.keys(patch).length) return;
    TR.update('sessions', s.id, patch);
    O.log('Scolarité', 'Équipe de la session désignée', { sessionId: s.id }, { detail: 'Gestionnaire : ' + nm('staff', s.managerId) + ' · intervenant référent : ' + nm('trainers', s.leadTrainerId) });
  }
  /* Le jeu de données numérote ses sessions sans alimenter le compteur du magasin : on le recale avant de créer,
     sinon la nouvelle session reprendrait un numéro déjà attribué. */
  function syncSessionSeq() {
    var seq = TR.db.meta.seq;
    TR.all('sessions').forEach(function (s) { var m = /^(SES-\d+-)(\d+)$/.exec(s.id); if (m && +m[2] > (seq[m[1]] || 0)) seq[m[1]] = +m[2]; });
  }
  /* Contrôles faits ici plutôt que par le navigateur : les messages restent en français quel que soit le poste. */
  TR.onSubmit('session.create', function (v, data, form) {
    var p = TR.get('programmes', v.programmeId), T = D.today(), cap = Math.round(+v.capacity), price = +v.price;
    function refuse(msg, field) { ui.toast(msg, { tone: 'bad' }); var el = form && form.elements[field]; if (el) el.focus(); }
    if (!p || !TR.get('sites', v.siteId)) return;
    if (!v.start || v.start < T) return refuse('Choisissez une date de début à venir', 'start');
    if (!(cap >= 1)) return refuse('Indiquez une capacité d’au moins un participant', 'capacity');
    if (String(v.price).trim() === '' || !(price >= 0)) return refuse('Indiquez un tarif en ' + curName(curOf(v.siteId)), 'price');
    if (p.intra && !v.intraCompanyId) return refuse('Indiquez l’entreprise cliente du parcours sur mesure', 'intraCompanyId');
    var source = draft && draft.sourceId ? draft.sourceId : null;
    syncSessionSeq();
    var s = O.session.create({ programmeId: p.id, siteId: v.siteId, start: v.start, capacity: cap, price: price, label: (v.label || '').trim(), distance: !!v.distance, intraCompanyId: v.intraCompanyId || null });
    applyTeam(s, v.managerId, v.leadTrainerId);
    draft = null;
    ui.closeModal();
    TR.vs('session').tab = 'participants';
    var n = TR.count('seances', function (x) { return x.sessionId === s.id; });
    ui.toast(source ? 'Session dupliquée' : 'Session planifiée', { tone: 'good', text: s.id + ' · ' + F.range(s.start, s.end) + ' · ' + F.plural(s.daysTotal, 'journée') + ', ' + F.plural(n, 'séance créée', 'séances créées') + ' au planning.' });
    TR.go('session', s.id);
  });

  /* =====================================================================================
     Catalogue
     ===================================================================================== */
  function progCard(r, cur) {
    var p = r.p, st = r.st, next = st.next;
    return h`<a class="card cat-card" href="${ui.href('programme', p.id)}">
      <div class="cat-card__top">
        <div class="cat-card__tags">${familyPill(p)}${p.cpf ? ui.chip('Éligible CPF') : ''}<span class="cat-card__code mono">${p.id}</span></div>
        <h3>${p.title}</h3>
        <div class="cat-card__meta">${p.level || 'Formation non certifiante'} · ${p.domain}</div>
        <div class="cat-card__meta">${duration(p)} · ${p.modality}${p.months ? ' · sur ' + p.months + ' mois' : ''}</div>
      </div>
      <div class="cat-card__deal">
        <div>${label(r.indicative ? 'Tarif indicatif' : p.intra ? 'Tarif par parcours' : 'Tarif')}<strong class="cat-card__price num">${F.money(r.price, cur)}</strong></div>
        <div>${label('Prochaine session')}${next ? h`<strong>${F.date(next.start)}</strong> <span class="small muted">· ${TR.get('sites', next.siteId).name}</span>` : h`<span class="faint">Aucune date ouverte</span>`}</div>
      </div>
      <div class="cat-card__stats">
        <div class="cat-stat">${label('Sessions ouvertes')}<div class="cat-stat__v num">${st.open}<span class="small muted"> · ${F.plural(st.running, 'en cours', 'en cours')}</span></div></div>
        <div class="cat-stat">${label('Places vendues · 12 mois')}<div class="cat-stat__v num">${F.num(st.sold12)}</div></div>
        <div class="cat-stat">${label('Satisfaction')}<div class="cat-stat__v">${r.sat.n ? h`${ui.stars(r.sat.avg)} <span class="num">${F.dec(r.sat.avg)}</span>` : h`<span class="faint">—</span>`}</div></div>
        <div class="cat-stat">${label('Remplissage moyen')}<div class="cat-stat__v">${st.fillAvg != null ? ui.meter(st.fillAvg, 1, F.pct(st.fillAvg), st.fillAvg >= 0.85 ? 'good' : null) : h`<span class="faint">—</span>`}</div></div>
      </div></a>`;
  }
  function catalogueTable(groups, cur) {
    return h`<div class="table-wrap"><table class="table cat-table"><thead><tr><th class="cat-col">Programme</th><th>Durée</th><th>Modalité</th><th class="right">Tarif</th><th>Prochaine session</th><th class="right">Places vendues · 12 mois</th><th>Satisfaction</th><th>Remplissage moyen</th></tr></thead><tbody>${groups.map(function (g) {
      return h`<tr class="cat-group"><td colspan="8">${g.family}<span>${F.plural(g.rows.length, 'programme')}</span></td></tr>${g.rows.map(function (r) {
        var p = r.p, st = r.st, next = st.next;
        return h`<tr data-action="nav" data-page="programme" data-id="${p.id}"><td class="cat-col"><div class="strong">${p.title}</div><div class="sub">${p.level || 'Formation non certifiante'}${p.cpf ? ' · éligible CPF' : ''}</div></td>
          <td class="nowrap"><span class="num">${F.plural(p.durationDays, 'jour')}</span><div class="sub num">${F.num(p.durationHours)} h</div></td><td>${p.modality}</td>
          <td class="right">${ui.money(r.price, cur)}${r.indicative ? h`<div class="sub">indicatif</div>` : ''}</td>
          <td>${next ? h`<span class="nowrap">${F.date(next.start)}</span><div class="sub nowrap">${TR.get('sites', next.siteId).name} · ${F.plural(st.open, 'session ouverte', 'sessions ouvertes')}</div>` : h`<span class="faint">Aucune date ouverte</span>`}</td>
          <td class="right num">${F.num(st.sold12)}</td><td>${satCell(r.sat)}</td>
          <td>${st.fillAvg != null ? ui.meter(st.fillAvg, 1, F.pct(st.fillAvg), st.fillAvg >= 0.85 ? 'good' : null) : h`<span class="faint">—</span>`}</td></tr>`;
      })}`;
    })}</tbody></table></div>`;
  }
  function familySub(rows) {
    var months = rows.map(function (r) { return r.p.months; }).filter(Boolean), days = rows.map(function (r) { return r.p.durationDays; });
    function span(l, unit) { var a = Math.min.apply(null, l), b = Math.max.apply(null, l); return a === b ? a + ' ' + unit : 'de ' + a + ' à ' + b + ' ' + unit; }
    return F.plural(rows.length, 'programme') + ' · ' + (months.length === rows.length ? span(months, 'mois') : span(days, 'jours'));
  }
  TR.on('catalogue.reset', function () { var v = TR.vs('catalogue'); v.q = ''; v.family = ''; v.domain = ''; v.modality = ''; v.cpf = ''; });

  TR.route('catalogue', {
    title: 'Catalogue', space: 'bo', nav: { group: 'Scolarité', label: 'Catalogue', icon: 'catalogue', order: 10 },
    render: function () {
      var v = TR.vs('catalogue', { view: 'cartes', q: '', family: '', domain: '', modality: '', cpf: '' }), cur = S.cur(), stats = S.programmeStats({}), all = TR.all('programmes');
      var rows = all.filter(function (p) {
        return (!v.family || p.family === v.family) && (!v.domain || p.domain === v.domain) && (!v.modality || p.modality === v.modality) && (!v.cpf || (v.cpf === 'oui') === !!p.cpf)
          && TR.match(p.title + ' ' + p.id + ' ' + p.domain + ' ' + p.family + ' ' + (p.level || '') + ' ' + p.domains.join(' '), v.q);
      }).map(function (p) { return { p: p, st: stats[p.id], sat: S.satisfaction({ programmeId: p.id }), price: priceIn(p, cur), indicative: cur === 'XOF' && !p.priceXOF }; });
      var groups = FAMILIES.map(function (f) { return { family: f, rows: rows.filter(function (r) { return r.p.family === f; }) }; }).filter(function (g) { return g.rows.length; });
      var satN = TR.sum(rows, function (r) { return r.sat.n; }), fillN = TR.sum(rows, function (r) { return r.st.fillN; }), filtered = rows.length !== all.length;
      var site = S.siteId() === 'all' ? null : TR.get('sites', S.siteId());
      return h`${ui.pageHead({
        eyebrow: 'Scolarité', title: 'Catalogue',
        sub: 'L’offre de formation telle qu’elle est vendue, planifiée et publiée : une seule fiche par programme, reprise par le site web, les devis, les conventions et les convocations.',
        actions: h`${ui.linkBtn('Toutes les sessions', 'sessions', null, { icon: 'sessions' })}${ui.btn('Programmer une session', 'session.new', {}, { tone: 'primary', icon: 'plus' })}`
      })}
      <div class="stack">${ui.kpis([
        { label: 'Programmes', value: rows.length, sub: filtered ? 'sur ' + all.length + ' au catalogue' : rows.filter(function (r) { return isCertifying(r.p); }).length + ' diplômants ou certifiants · ' + rows.filter(function (r) { return r.p.cpf; }).length + ' éligibles au CPF' },
        { label: 'Sessions ouvertes aux inscriptions', value: TR.sum(rows, function (r) { return r.st.open; }), sub: F.plural(TR.sum(rows, function (r) { return r.st.running; }), 'session') + ' en cours' + (site ? ' à ' + site.name : ''), page: 'sessions' },
        { label: 'Places vendues sur 12 mois', value: F.num(TR.sum(rows, function (r) { return r.st.sold12; })), sub: 'inscriptions en place, tous financements' },
        { label: 'Satisfaction', value: satN ? F.dec(TR.sum(rows, function (r) { return (r.sat.avg || 0) * r.sat.n; }) / satN) : '—', unit: satN ? '/ 5' : null, sub: F.plural(satN, 'évaluation reçue', 'évaluations reçues'), tone: satN ? 'good' : null },
        { label: 'Remplissage moyen', value: fillN ? F.pct(TR.sum(rows, function (r) { return r.st.fillSum; }) / fillN) : '—', sub: 'sessions en cours et terminées' }
      ])}
      <div class="filters">${ui.seg('catalogue', 'view', [{ id: 'cartes', label: 'Cartes' }, { id: 'tableau', label: 'Tableau' }], v.view)}${ui.search('catalogue', 'q', v.q, 'Rechercher un programme…')}
        ${ui.filter('catalogue', 'family', FAMILIES, v.family, 'Toutes les familles')}${ui.filter('catalogue', 'domain', TR.uniq(all.map(function (p) { return p.domain; })).sort(function (a, b) { return a.localeCompare(b, 'fr'); }), v.domain, 'Tous les domaines')}
        ${ui.filter('catalogue', 'modality', TR.uniq(all.map(function (p) { return p.modality; })), v.modality, 'Toutes les modalités')}${ui.filter('catalogue', 'cpf', [{ id: 'oui', label: 'Éligibles au CPF' }, { id: 'non', label: 'Non éligibles au CPF' }], v.cpf, 'CPF : indifférent')}</div>
      ${!rows.length ? ui.card({ body: h`${ui.empty('Aucun programme ne correspond', 'Élargissez la recherche ou retirez un filtre.')}<div class="center">${ui.btn('Réinitialiser les filtres', 'catalogue.reset', null, { icon: 'refresh' })}</div>` })
        : v.view === 'tableau' ? ui.card({ flush: true, body: catalogueTable(groups, cur) })
        : groups.map(function (g) { return h`<section class="stack stack--sm"><div class="cat-family"><h2>${g.family}</h2><span>${familySub(g.rows)}</span></div><div class="cat-grid">${g.rows.map(function (r) { return progCard(r, cur); })}</div></section>`; })}
      </div>`;
    }
  });

  /* =====================================================================================
     Fiche programme
     ===================================================================================== */
  function pedagogy(p) {
    return p.modality === 'À distance' ? 'Classes virtuelles en direct et activités tutorées sur la plateforme pédagogique.'
      : p.modality === 'Mixte' ? 'Regroupements en présentiel et séquences à distance : classes virtuelles et activités sur la plateforme pédagogique.'
      : 'Formation en présentiel sur nos campus : apports, études de cas et mises en situation.';
  }
  function assessment(p) {
    return p.vae ? 'Dossier de validation et entretien avec le jury de certification.'
      : isCertifying(p) ? 'Contrôle continu, études de cas et soutenance devant un jury.'
      : 'Mises en situation et questionnaire final.';
  }
  function award(p) {
    if (p.level && p.level.indexOf('RNCP') !== -1) return p.level + ', délivré après délibération du jury' + (p.vae ? '.' : ' ; validation possible par blocs de compétences.');
    if (p.level) return p.level + ', délivré après délibération du jury.';
    return 'Attestation de compétences remise à l’issue de la formation.';
  }
  function progModules(p) {
    var days = moduleDays(p), perDay = p.durationHours / p.durationDays, blocs = !!p.level && p.level.indexOf('RNCP') !== -1 && !p.vae;
    return ui.card({
      title: blocs ? 'Modules et blocs de compétences' : 'Programme détaillé', sub: F.plural(p.modules.length, 'module') + ' · ' + F.num(p.durationHours) + ' h',
      body: h`<ol class="cat-modules">${p.modules.map(function (m, k) {
        return h`<li><span class="cat-modules__n">${k + 1}</span><span class="cat-modules__t">${m}${blocs ? h`<small>Bloc de compétences ${k + 1}</small>` : ''}</span><span class="cat-modules__d num">${days[k] ? F.plural(days[k], 'jour') + ' · ' + F.hours(days[k] * perDay) : '—'}</span></li>`;
      })}</ol>${blocs ? h`<p class="small muted" style="margin-top:10px">Chaque bloc de compétences fait l’objet d’une évaluation propre et peut être validé séparément.</p>` : ''}`
    });
  }
  function progIndicators(p, pub, sat) {
    var cert = isCertifying(p) || !!p.vae, certs = TR.count('certificates', function (c) { return c.programmeId === p.id; });
    var pending = pub.finished ? null : 'publié à l’issue de la première session';
    return ui.card({
      title: 'Indicateurs de résultats', sub: 'publiés avec la fiche',
      body: h`<div class="cat-figs">
        ${figure('Satisfaction', sat.n ? h`${F.dec(sat.avg)}<small>/ 5</small>` : '—', sat.n ? F.plural(sat.n, 'évaluation reçue', 'évaluations reçues') : 'aucune évaluation reçue', sat.n ? (sat.avg >= 4 ? 'good' : 'warn') : null)}
        ${figure('Recommandation', npsText(sat.nps), sat.n ? 'recommandation nette : promoteurs moins détracteurs, en points' : 'aucune évaluation reçue')}
        ${figure('Taux d’achèvement', F.pct(pub.completion), pub.completion != null ? pub.done + ' parcours menés à terme sur ' + (pub.done + pub.left) : pending || 'aucune sortie enregistrée')}
        ${cert ? figure('Taux de réussite', F.pct(pub.success), pub.success != null ? pub.passed + ' reçus sur ' + (pub.passed + pub.failed) + ' présentés au jury' : pending || 'jury à venir')
          : figure('Attestations', F.num(certs), 'délivrées à ce jour ; formation non certifiante')}
        ${figure('Assiduité', F.pct(pub.attendance), pub.attTotal ? F.num(pub.attTotal) + ' émargements numériques' : 'aucune séance émargée')}
        ${figure('Apprenants', F.num(pub.learners), pub.inTraining ? 'accueillis, dont ' + pub.inTraining + ' en formation aujourd’hui' : 'accueillis sur ' + F.plural(pub.sessions.length, 'session'))}
      </div>`,
      foot: h`<span>Calculés en continu sur les inscriptions, les émargements et les évaluations, tous sites confondus. Mise à jour du ${F.date(D.today())}.</span>${has('qualite') ? ui.link('qualite', null, 'Référentiel qualité', 'nowrap') : ''}`
    });
  }
  function progPricing(p, pub) {
    var fr = TR.get('entities', 'FR'), ci = TR.get('entities', 'CI'), xof = priceIn(p, 'XOF'), mix = {}, total = 0;
    pub.sessions.forEach(function (s) { mix[s.id] = s.currency; });
    var byType = {};
    TR.all('enrolments').forEach(function (e) {
      if (!mix[e.sessionId] || !R.holdsSeat(e)) return;
      e.funding.forEach(function (f) { var a = convTo(f.amount, e.currency, 'EUR'); byType[f.type] = (byType[f.type] || 0) + a; total += a; });
    });
    var bars = R.fundingTypes.filter(function (t) { return byType[t.id]; }).map(function (t) { return { label: t.short, value: byType[t.id] / total, display: F.pct(byType[t.id] / total), tone: t.id === 'entreprise' ? null : t.id === 'personnel' ? 'neutral' : 'thread' }; });
    return ui.card({
      title: 'Tarifs et financement',
      body: h`<div class="stack stack--sm">
        <div class="cat-price"><div>${label('France · Paris et Lyon')}<div class="cat-price__v num">${F.money(p.priceEUR, 'EUR')}</div><div class="small muted">${p.intra ? 'par parcours, ' : ''}net de taxe (${fr.vatNote.replace('Exonération de TVA — ', '')})</div></div>
        <div>${label(typo(ci.country) + ' · Abidjan')}<div class="cat-price__v num">${F.money(xof, 'XOF')}</div><div class="small muted">${p.priceXOF ? 'hors taxes, ' + F.money(xof * (1 + ci.vatRate), 'XOF') + ' TTC (TVA ' + F.pct(ci.vatRate) + ')' : 'tarif indicatif : programme pas encore ouvert à Abidjan'}</div></div></div>
        <hr class="divider">
        ${ui.dl([
          ['Compte personnel de formation', p.cpf ? ui.pill('Éligible au CPF', 'good') : ui.pill('Non éligible', 'neutral')],
          ['Échéancier', p.durationDays <= 5 ? 'Une facture au démarrage ; au service fait pour un OPCO, le CPF ou le FDFP.' : '30 % à l’inscription, 40 % à mi-parcours, solde un mois avant la fin ; deux échéances au service fait pour les financeurs publics ou paritaires.'],
          ['Subrogation', 'La part de l’OPCO lui est facturée directement, le reste à l’entreprise ou au participant.']
        ])}
        ${bars.length ? h`<div>${label('Financements constatés sur ce programme')}<div style="margin-top:6px">${ui.bars(bars, { max: 1 })}</div></div>` : ''}
      </div>`
    });
  }
  function progAccess(p, pub) {
    var ref = TR.find('staff', function (x) { return x.role === 'Qualité'; });
    return ui.card({
      title: 'Accessibilité',
      body: h`<p>Cette formation est ouverte aux personnes en situation de handicap. Chaque besoin d’aménagement est étudié avant l’entrée en formation avec la référente handicap : supports adaptés, temps majoré, modalités d’évaluation, accès aux locaux ou suivi à distance.</p>
        <div style="margin-top:10px">${ui.dl([
          ref ? ['Référente handicap', h`${ref.name}<div class="small muted mono">${ref.email}</div>`] : null,
          ['Parcours aménagés', pub.adapted ? F.plural(pub.adapted, 'aménagement enregistré', 'aménagements enregistrés') + ' au dossier sur ce programme' : 'Aucune demande à ce jour sur ce programme'],
          ['Convocation', 'Le contact de la référente figure sur chaque convocation.']
        ])}</div>`
    });
  }
  function progPlatform(p, pub) {
    var lms = TR.get('integrations', 'lms'), ids = {}, n = 0, groups = pub.sessions.filter(function (s) { return s.status !== 'terminee'; });
    pub.sessions.forEach(function (s) { ids[s.id] = 1; });
    TR.all('enrolments').forEach(function (e) { if (ids[e.sessionId] && (e.status === 'en_formation' || e.status === 'inscrit')) { var x = TR.get('people', e.personId); if (x && x.moodle) n++; } });
    return ui.card({
      title: 'Plateforme pédagogique', actions: lms ? ui.pill(lms.status === 'connecte' ? 'Connecté' : 'À configurer', lms.status === 'connecte' ? 'good' : 'warn') : '',
      body: h`${ui.dl([
        ['Espace de cours', h`<span class="mono">${p.lmsCourse}</span>${lms ? h`<div class="small muted">${lms.name} · ${lms.detail}</div>` : ''}`],
        ['Groupes', groups.length ? h`<div class="row row--wrap row--sm">${groups.slice(0, 6).map(function (s) { return h`<span class="chip mono">${s.id}</span>`; })}${groups.length > 6 ? h`<span class="small muted">et ${groups.length - 6} autres</span>` : ''}</div>` : 'Aucun groupe actif'],
        ['Apprenants inscrits au cours', F.num(n)],
        lms ? ['Échanges', lms.role] : null
      ])}<p class="small muted" style="margin-top:10px">Un groupe par session : l’inscription au cours suit la validation du dossier, sans ressaisie. Connecteur simulé dans cette démonstration.${has('connecteurs') ? h` ${ui.link('connecteurs', null, 'Voir les connecteurs')}` : ''}</p>`
    });
  }
  function progTeam(p, pub) {
    var ids = [], qualified = TR.count('trainers', function (t) { return t.expertise.some(function (e) { return p.domains.indexOf(e) !== -1; }); });
    TR.sortBy(pub.sessions, function (s) { return s.start; }, true).forEach(function (s) { s.trainerIds.forEach(function (t) { if (ids.indexOf(t) === -1) ids.push(t); }); });
    if (!ids.length) return '';
    return ui.card({
      title: 'Équipe pédagogique', sub: F.plural(qualified, 'intervenant qualifié', 'intervenants qualifiés'), flush: true,
      body: h`<div class="list">${ids.slice(0, 5).map(function (id) {
        var t = TR.get('trainers', id);
        return t ? h`<div class="list__item" ${has('formateur') ? TR.raw('data-action="nav" data-page="formateur" data-id="' + TR.esc(t.id) + '"') : ''}>${ui.avatar(t.name)}<div class="list__main"><div class="list__title">${t.name}</div><div class="list__sub">${t.expertise.join(', ')} · ${t.status}</div></div></div>` : '';
      })}</div>`,
      foot: ids.length > 5 ? h`<span>et ${F.plural(ids.length - 5, 'autre intervenant', 'autres intervenants')} sur les sessions de ce programme</span>` : null
    });
  }
  function progSessions(p, infos) {
    var live = TR.sortBy(infos.filter(function (i) { return i.session.status !== 'terminee' && i.session.status !== 'annulee'; }), function (i) { return i.session.start; });
    var past = TR.sortBy(infos.filter(function (i) { return i.session.status === 'terminee'; }), function (i) { return i.session.end; }, true);
    var name = { label: 'Session', cls: 'cat-col--sm', cell: function (i) { return h`<div class="strong">${i.session.label}</div><div class="sub nowrap"><span class="mono">${i.session.id}</span> · ${i.site.name}</div>`; } };
    return h`${ui.card({
      title: 'Sessions ouvertes et en cours', sub: live.length ? F.plural(live.length, 'session') : null, flush: true, actions: ui.btn('Programmer une session', 'session.new', { programme: p.id }, { sm: true, icon: 'plus' }),
      body: ui.table({
        rows: live, compact: true, rowAction: function (i) { return { page: 'session', id: i.session.id }; },
        empty: ui.empty('Aucune session ouverte sur ce périmètre', 'Programmez la prochaine session : elle sera publiée sur le site web et proposée dans les devis.'),
        cols: [name,
          { label: 'Dates', cell: function (i) { var s = i.session; return h`<span class="nowrap">${F.range(s.start, s.end)}</span><div class="sub">${isOpen(s) ? 'démarrage ' + when(s.start) : 'jour ' + s.daysDone + ' sur ' + s.daysTotal}</div>`; } },
          { label: 'Remplissage', cell: fillMeter },
          { label: 'État', cls: 'tight', cell: sessionPill },
          { label: 'Chiffre d’affaires', cls: 'right', cell: function (i) { return ui.money(i.revenue, i.session.currency); } }]
      })
    })}
    ${past.length ? ui.card({
      title: 'Sessions terminées', sub: F.plural(past.length, 'session'), flush: true,
      body: ui.table({
        rows: past, compact: true, max: 12, rowAction: function (i) { return { page: 'session', id: i.session.id }; },
        cols: [name,
          { label: 'Dates', cell: function (i) { return h`<span class="nowrap">${F.range(i.session.start, i.session.end)}</span>`; } },
          { label: 'Participants', cls: 'right', cell: function (i) { return h`<span class="num">${i.seats} / ${i.session.capacity}</span>`; } },
          { label: 'Satisfaction', cell: function (i) { return satCell(S.satisfaction({ sessionId: i.session.id })); } },
          { label: 'Chiffre d’affaires', cls: 'right', cell: function (i) { return ui.money(i.revenue, i.session.currency); } }]
      })
    }) : ''}`;
  }

  TR.route('programme', {
    title: 'Programme', space: 'bo', parent: 'catalogue',
    render: function (id) {
      var p = TR.get('programmes', id);
      if (!p) return h`${ui.pageHead({ crumbs: [['Catalogue', 'catalogue'], ['Programme introuvable']], title: 'Programme introuvable' })}${ui.card({ body: ui.empty('Ce programme n’existe pas ou n’est plus au catalogue', ui.link('catalogue', null, 'Retour au catalogue')) })}`;
      var cur = S.cur(), st = S.programmeStats({})[id], pub = S.programmeStats({ scope: false, attendance: true })[id], sat = S.satisfaction({ programmeId: id });
      var infos = st.sessions.map(S.sessionInfo), next = st.next, price = priceIn(p, cur);
      return h`${ui.pageHead({
        crumbs: [['Catalogue', 'catalogue'], [p.title]], eyebrow: p.family + ' · ' + p.domain, title: p.title,
        sub: h`${p.level || 'Formation non certifiante'} · ${p.modality} · <span class="mono">${p.id}</span>`,
        actions: h`${familyPill(p)}${p.cpf ? ui.chip('Éligible CPF') : ''}${ui.btn('Programmer une session', 'session.new', { programme: p.id }, { tone: 'primary', icon: 'plus' })}`
      })}
      <div class="stack">${ui.kpis([
        { label: 'Durée', value: p.durationDays, unit: p.durationDays > 1 ? 'jours' : 'jour', sub: F.num(p.durationHours) + ' heures · ' + rhythm(p).toLowerCase() },
        { label: p.intra ? 'Tarif par parcours' : 'Tarif par participant', value: F.money(price, cur), sub: cur === 'XOF' ? (p.priceXOF ? 'hors taxes, entité ivoirienne' : 'tarif indicatif pour Abidjan') : 'net de taxe, entité française' },
        { label: 'Prochaine session', value: next ? F.date(next.start, 'court') : '—', sub: next ? TR.get('sites', next.siteId).name + ' · ' + F.plural(st.open, 'session ouverte', 'sessions ouvertes') + ' aux inscriptions' : 'aucune date ouverte sur ce périmètre', page: next ? 'session' : null, id: next ? next.id : null },
        { label: 'Places vendues sur 12 mois', value: F.num(st.sold12), sub: st.fillAvg != null ? 'remplissage moyen ' + F.pct(st.fillAvg) : 'première session à venir' },
        { label: 'Satisfaction', value: sat.n ? F.dec(sat.avg) : '—', unit: sat.n ? '/ 5' : null, sub: sat.n ? F.plural(sat.n, 'évaluation') + ' · recommandation nette ' + npsText(sat.nps) : 'pas encore d’évaluation', tone: sat.n ? (sat.avg >= 4 ? 'good' : 'warn') : null }
      ])}
      <div class="grid grid--main cat-cols"><div class="stack">
        ${ui.card({ title: 'Objectifs', sub: 'à l’issue de la formation, le participant sait', body: h`<ul class="cat-goals">${p.objectives.map(function (o) { return h`<li>${ui.icon('check')}<span>${o}</span></li>`; })}</ul>` })}
        ${ui.card({ title: 'Public, prérequis et accès', body: ui.dl([
          ['Public visé', p.audience], ['Prérequis', p.prerequisites],
          ['Délai d’accès', pub.accessDelay != null ? Math.round(pub.accessDelay) + ' jours en moyenne entre la demande et l’entrée en formation' : 'À la prochaine session programmée'],
          ['Rythme', rhythm(p)], ['Modalité', h`${p.modality}<div class="small muted">${pedagogy(p)}</div>`]
        ]) })}
        ${progModules(p)}
        ${ui.card({ title: 'Évaluation et certification', body: ui.dl([
          ['Évaluation des acquis', assessment(p)], ['Sanction', award(p)],
          ['Suivi de l’assiduité', 'Émargement numérique par demi-journée, signé sur téléphone ou en classe virtuelle.'],
          ['Documents remis', 'Certificat de réalisation et attestation de fin de formation' + (isCertifying(p) ? ' ; diplôme ou certificat après délibération du jury.' : '.')],
          ['Satisfaction', 'Évaluation à chaud en fin de session' + (p.durationDays > 5 ? ', bilan intermédiaire' : '') + ' et évaluation à froid à trois mois.']
        ]) })}
        ${progSessions(p, infos)}
      </div><div class="stack">
        ${progIndicators(p, pub, sat)}${progPricing(p, pub)}${progAccess(p, pub)}${progPlatform(p, pub)}${progTeam(p, pub)}
      </div></div></div>`;
    }
  });

  /* =====================================================================================
     Sessions
     ===================================================================================== */
  function riskCount() {
    var T = D.today(), n = 0;
    TR.all('sessions').forEach(function (s) { if (isOpen(s) && S.inScope(s) && D.diff(s.start, T) <= 21 && S.sessionInfo(s).atRisk) n++; });
    return n;
  }

  TR.route('sessions', {
    title: 'Sessions', space: 'bo',
    nav: { group: 'Scolarité', label: 'Sessions', icon: 'sessions', order: 20, badge: function () { var n = riskCount(); return n ? { n: n, warn: true } : null; } },
    render: function () {
      var v = TR.vs('sessions', { tab: 'avenir', q: '', programme: '', site: '', status: '' }), cur = S.cur(), scoped = S.siteId() !== 'all';
      var infos = TR.where('sessions', function (s) { return S.inScope(s); }).map(function (s) { return S.sessionInfo(s); });
      function keep(i) {
        var s = i.session;
        return (!v.programme || s.programmeId === v.programme) && (scoped || !v.site || s.siteId === v.site) && (!v.status || (v.status === 'risque' ? i.atRisk : s.status === v.status))
          && TR.match(S.sessionLabel(s) + ' ' + s.id + ' ' + i.site.name + ' ' + nm('staff', s.managerId), v.q);
      }
      var TABS = { avenir: function (i) { return isOpen(i.session); }, encours: function (i) { return i.session.status === 'en_cours'; }, terminees: function (i) { return i.session.status === 'terminee'; }, toutes: function () { return true; } };
      var kept = infos.filter(keep), rows = kept.filter(TABS[v.tab] || TABS.avenir);
      rows = TR.sortBy(rows, function (i) { return v.tab === 'terminees' ? i.session.end : i.session.start; }, v.tab === 'terminees' || v.tab === 'toutes');
      var running = infos.filter(TABS.encours), upcoming = infos.filter(TABS.avenir), live = running.concat(upcoming), risk = infos.filter(function (i) { return i.atRisk; });
      var soon = TR.sortBy(upcoming, function (i) { return i.session.start; })[0];
      var progIds = TR.uniq(infos.map(function (i) { return i.session.programmeId; }));
      return h`${ui.pageHead({
        eyebrow: 'Scolarité', title: 'Sessions',
        sub: 'Chaque session réunit ses participants, ses séances, ses documents, ses évaluations et ses factures. Le remplissage et le chiffre d’affaires se lisent sans export.',
        actions: h`${has('planning') ? ui.linkBtn('Planning', 'planning', null, { icon: 'planning' }) : ''}${ui.btn('Nouvelle session', 'session.new', {}, { tone: 'primary', icon: 'plus' })}`
      })}
      <div class="stack">${ui.kpis([
        { label: 'Sessions en cours', value: running.length, sub: F.plural(TR.sum(running, function (i) { return i.seats; }), 'apprenant') + ' en formation' },
        { label: 'Sessions à venir', value: upcoming.length, sub: upcoming.filter(function (i) { return i.session.status === 'confirmee'; }).length + ' confirmées' + (soon ? ' · prochain démarrage ' + when(soon.session.start) : '') },
        { label: 'Remplissage moyen', value: live.length ? F.pct(TR.avg(live, function (i) { return i.fill; })) : '—', sub: F.plural(TR.sum(upcoming, function (i) { return i.free; }), 'place libre', 'places libres') + ' sur les sessions à venir' },
        { label: 'À risque', value: risk.length, sub: risk.length ? 'sous le seuil d’ouverture à moins de 21 jours' : 'aucune session sous le seuil à 21 jours', tone: risk.length ? 'bad' : 'good' },
        { label: 'Chiffre d’affaires sécurisé', value: F.kmoney(TR.sum(live, function (i) { return S.conv(i.revenue, i.session.currency); }), cur), sub: 'inscriptions en place, sessions en cours et à venir' }
      ])}
      <div>${ui.tabs('sessions', 'tab', [
        { id: 'avenir', label: 'À venir', count: kept.filter(TABS.avenir).length }, { id: 'encours', label: 'En cours', count: kept.filter(TABS.encours).length },
        { id: 'terminees', label: 'Terminées', count: kept.filter(TABS.terminees).length }, { id: 'toutes', label: 'Toutes', count: kept.length }
      ], TABS[v.tab] ? v.tab : 'avenir')}
      <div class="filters cat-filters">${ui.search('sessions', 'q', v.q, 'Programme, numéro, gestionnaire…')}
        ${ui.filter('sessions', 'programme', TR.all('programmes').filter(function (p) { return progIds.indexOf(p.id) !== -1; }).map(function (p) { return { id: p.id, label: p.title }; }), v.programme, 'Tous les programmes')}
        ${scoped ? '' : ui.filter('sessions', 'site', TR.all('sites').map(function (x) { return { id: x.id, label: x.name }; }), v.site, 'Tous les sites')}
        ${ui.filter('sessions', 'status', R.sessionStatuses.map(function (x) { return { id: x.id, label: x.label }; }).concat([{ id: 'risque', label: 'Sous le seuil d’ouverture' }]), v.status, 'Tous les états')}</div>
      ${ui.card({ flush: true, body: ui.table({
        rows: rows, max: 60, rowAction: function (i) { return { page: 'session', id: i.session.id }; },
        empty: ui.empty('Aucune session dans cette vue', 'Changez d’onglet ou retirez un filtre.'),
        cols: [
          { label: 'Session', cls: 'cat-col', cell: function (i) { return h`<div class="strong">${i.programme.title}</div><div class="sub"><span class="mono">${i.session.id}</span> · ${i.session.label} · ${i.session.modality}</div>`; } },
          { label: 'Site', cell: function (i) { return i.site.name; } },
          { label: 'Dates', cell: function (i) { var s = i.session; return h`<span class="nowrap">${F.range(s.start, s.end)}</span><div class="sub">${isOpen(s) ? 'démarrage ' + when(s.start) : s.status === 'en_cours' ? 'jour ' + s.daysDone + ' sur ' + s.daysTotal : s.status === 'terminee' ? endedText(s) : 'annulée'}</div>`; } },
          { label: 'Remplissage', cell: fillMeter },
          { label: 'État', cls: 'tight', cell: sessionPill },
          { label: 'Gestionnaire', cell: function (i) { return h`<span class="nowrap">${nm('staff', i.session.managerId)}</span>`; } },
          { label: 'Chiffre d’affaires', cls: 'right', cell: function (i) { return ui.money(i.revenue, i.session.currency); } }
        ],
        foot: h`<tr><td colspan="6">${F.plural(rows.length, 'session')} · total consolidé en ${curName(cur)}</td><td class="right">${ui.money(TR.sum(rows, function (i) { return S.conv(i.revenue, i.session.currency); }), cur)}</td></tr>`
      }) })}</div></div>`;
    }
  });

  /* =====================================================================================
     Fiche session : actions
     ===================================================================================== */
  TR.on('session.confirm', function (d) {
    var s = TR.get('sessions', d.id);
    if (!s || s.status !== 'planifiee') return;
    var i = S.sessionInfo(s);
    function go() { O.session.confirm(s.id); ui.toast('Session confirmée', { tone: 'good', text: 'Les participants validés peuvent être convoqués.' }); }
    if (i.seats >= s.minSize) return go();
    ui.confirm({
      title: 'Confirmer sous le seuil d’ouverture ?', okLabel: 'Confirmer la session', onOk: go,
      text: 'La session compte ' + F.plural(i.seats, 'inscrit') + ' pour un minimum de ' + s.minSize + '. Elle passera à l’état « Confirmée » et sera maintenue ; tant que le seuil n’est pas atteint, elle reste signalée dans les alertes à l’approche du démarrage.'
    });
  });

  function missingConvocations(s) {
    var have = {};
    TR.all('documents').forEach(function (d) { if (d.sessionId === s.id && d.type === 'convocation') have[d.enrolmentId] = 1; });
    return S.enrolmentsOf(s.id).filter(function (e) { return e.validatedAt && (e.status === 'inscrit' || e.status === 'en_formation') && !have[e.id]; });
  }
  TR.on('session.convocations', function (d) {
    var s = TR.get('sessions', d.id);
    if (!s) return;
    var p = TR.get('programmes', s.programmeId), list = missingConvocations(s);
    if (!list.length) return ui.toast('Toutes les convocations sont déjà parties');
    list.forEach(function (e) {
      var person = TR.get('people', e.personId);
      O.doc.generate('convocation', e.id, 'envoye');
      O.mail(person.email, 'Convocation — ' + p.title, 'Bonjour ' + person.firstName + ',\n\nVous êtes attendu le ' + F.date(s.start, 'long') + ' à ' + F.clock('09:00') + '. Programme, plan d’accès et règlement intérieur sont joints.', { personId: person.id, enrolmentId: e.id, sessionId: s.id });
    });
    O.log('Scolarité', F.plural(list.length, 'convocation générée et envoyée', 'convocations générées et envoyées'), { sessionId: s.id }, { detail: 'Envoi groupé depuis la fiche session' });
    ui.toast(F.plural(list.length, 'convocation envoyée', 'convocations envoyées'), { tone: 'good', text: 'Chaque document est classé dans le dossier du participant et l’e-mail est tracé.' });
  });

  /* Annulation : on montre exactement ce que l'opération va défaire avant de la lancer. */
  function cancelImpact(s) {
    var o = { enrols: S.enrolmentsOf(s.id).filter(function (e) { return e.status !== 'annule'; }), planned: [], issued: [], seances: 0, opps: 0 }, T = D.today();
    TR.all('invoices').forEach(function (i) { if (i.sessionId !== s.id || i.status === 'annulee') return; (i.status === 'prevue' ? o.planned : o.issued).push(i); });
    o.seances = TR.count('seances', function (x) { return x.sessionId === s.id && x.date >= T; });
    o.opps = TR.count('opportunities', function (x) { return x.sessionId === s.id && R.oppOpenStages.indexOf(x.stage) !== -1; });
    return o;
  }
  TR.on('session.cancel', function (d) {
    var s = TR.get('sessions', d.id);
    if (!s || !isOpen(s)) return;
    var x = cancelImpact(s), seat = x.enrols.filter(R.holdsSeat).length, cur = s.currency;
    ui.modal({
      title: 'Annuler la session ' + s.id,
      body: h`<form data-submit="session.cancel" data-id="${s.id}" class="stack">
        ${ui.callout(h`<strong>L’annulation est définitive.</strong> ${S.sessionLabel(s)}, ${F.range(s.start, s.end)}.`, 'bad')}
        <ul class="cat-impact">
          <li><strong>${F.plural(x.enrols.length, 'inscription')}</strong> ${x.enrols.length > 1 ? 'passent' : 'passe'} à l’état « Annulé »${x.enrols.length ? h` <span class="muted">(${seat} en place, ${x.enrols.length - seat} en cours de dossier)</span>` : ''}.</li>
          <li><strong>${F.plural(x.planned.length, 'échéance prévue', 'échéances prévues')}</strong>${x.planned.length ? h` (${F.money(TR.sum(x.planned, function (i) { return i.total; }), cur)})` : ''} ${x.planned.length > 1 ? 'sont supprimées' : 'est supprimée'} de l’échéancier de facturation.</li>
          <li><strong>${F.plural(x.issued.length, 'facture déjà émise', 'factures déjà émises')}</strong>${x.issued.length ? h` (${F.money(TR.sum(x.issued, function (i) { return i.total; }), cur)}, dont ${F.money(TR.sum(x.issued, function (i) { return i.paid || 0; }), cur)} encaissés) : à régulariser par avoir depuis la facturation` : ''}.</li>
          <li><strong>${F.plural(x.seances, 'séance à venir', 'séances à venir')}</strong> ${x.seances > 1 ? 'sont retirées' : 'est retirée'} du planning : salles et intervenants libérés.</li>
          ${x.opps ? h`<li><strong>${F.plural(x.opps, 'opportunité ouverte', 'opportunités ouvertes')}</strong> ${x.opps > 1 ? 'visent' : 'vise'} cette session : à réorienter vers une autre date.</li>` : ''}
        </ul>
        ${ui.field('Motif', ui.select('reason', CANCEL_REASONS, S.sessionInfo(s).seats < s.minSize ? CANCEL_REASONS[0] : CANCEL_REASONS[1]))}
        ${ui.field('Précision', ui.input('detail', '', { placeholder: 'Facultatif : report envisagé, interlocuteur prévenu…' }))}
        ${ui.check('notify', 'Prévenir par e-mail les ' + x.enrols.length + ' participants concernés', x.enrols.length > 0)}
        <div class="row" style="justify-content:flex-end">${ui.btn('Conserver la session', 'modal.close')}${ui.btn('Annuler la session', null, null, { tone: 'danger', submit: true })}</div>
      </form>`
    });
  });
  TR.onSubmit('session.cancel', function (v, data) {
    var s = TR.get('sessions', data.id);
    if (!s || !isOpen(s)) return ui.closeModal();
    var p = TR.get('programmes', s.programmeId), reason = v.reason + (v.detail && v.detail.trim() ? ' — ' + v.detail.trim() : ''), affected = S.enrolmentsOf(s.id).filter(function (e) { return e.status !== 'annule'; }), ids = {};
    affected.forEach(function (e) { ids[e.id] = 1; });
    O.session.cancel(s.id, reason);
    // L'opération ne retire que les échéances individuelles : les échéances groupées par entreprise suivent ici.
    var left = TR.where('invoices', function (i) { return i.sessionId === s.id && i.status === 'prevue'; });
    left.forEach(function (i) { TR.remove('invoices', i.id); });
    if (left.length) O.log('Finance', F.plural(left.length, 'échéance groupée supprimée', 'échéances groupées supprimées'), { sessionId: s.id }, { detail: 'Session annulée' });
    TR.where('tasks', function (t) { return !t.done && ((t.refType === 'enrolments' && ids[t.refId]) || (t.refType === 'sessions' && t.refId === s.id)); }).forEach(function (t) { O.task.toggle(t.id); });
    if (v.notify && affected.length) {
      affected.forEach(function (e) {
        var person = TR.get('people', e.personId);
        if (person) O.mail(person.email, 'Annulation de votre session — ' + p.title, 'Bonjour ' + person.firstName + ',\n\nNous sommes au regret de vous informer que la session prévue du ' + F.date(s.start, 'long') + ' au ' + F.date(s.end, 'long') + ' est annulée (' + v.reason.toLowerCase() + '). Votre conseiller vous contacte pour vous proposer une autre date.', { personId: person.id, enrolmentId: e.id, sessionId: s.id });
      });
      O.log('Scolarité', 'Annulation notifiée à ' + F.plural(affected.length, 'participant'), { sessionId: s.id }, { detail: 'E-mail individuel' });
    }
    ui.closeModal();
    ui.toast('Session annulée', { tone: 'bad', text: F.plural(affected.length, 'inscription annulée', 'inscriptions annulées') + ', échéancier et planning mis à jour.' });
  });

  /* Clôture : la fenêtre annonce ce que la règle « Fin de session » va réellement exécuter. */
  TR.on('session.complete', function (d) {
    var s = TR.get('sessions', d.id);
    if (!s || s.status !== 'en_cours') return;
    var T = D.today(), p = TR.get('programmes', s.programmeId), done = TR.count('enrolments', function (e) { return e.sessionId === s.id && (e.status === 'en_formation' || e.status === 'inscrit'); });
    var rule = TR.find('automations', function (a) { return a.trigger === 'session.completed'; }), seances = S.seancesOf(s.id);
    var open = seances.filter(function (x) { return !x.closed && x.date <= T; }).length, future = seances.filter(function (x) { return x.date > T; }).length;
    var balance = TR.where('invoices', function (i) { return i.sessionId === s.id && i.status === 'prevue' && i.issueDate <= D.add(s.end, 1); });
    var details = {
      'eval.send': 'à ' + F.plural(done, 'participant'),
      'doc.certificates': F.plural(done, 'certificat') + ' de réalisation et autant d’attestations de fin de formation' + (isCertifying(p) ? ' ; diplômes après délibération du jury' : ', avec l’attestation de compétences'),
      'eval.plan': 'envoi le ' + F.date(D.add(s.end, 90)),
      'invoice.balance': balance.length ? F.plural(balance.length, 'échéance', 'échéances') + ' pour ' + F.money(TR.sum(balance, function (i) { return i.total; }), s.currency) : 'aucun solde à émettre'
    };
    ui.modal({
      title: 'Clôturer la session ' + s.id,
      body: h`<div class="stack">
        <p><strong>${S.sessionLabel(s)}</strong> passe à l’état « Terminée ». ${F.plural(done, 'participant')} ${done > 1 ? 'passent' : 'passe'} à « Terminé » et ${done > 1 ? 'rejoignent' : 'rejoint'} les anciens participants.</p>
        ${s.end > T ? ui.callout(h`<strong>Clôture anticipée.</strong> La fin est prévue le ${F.date(s.end, 'long')}${future ? h` et ${F.plural(future, 'séance reste', 'séances restent')} au planning` : ''}.`, 'warn') : ''}
        ${open ? ui.callout(h`${F.plural(open, 'feuille d’émargement n’est pas clôturée', 'feuilles d’émargement ne sont pas clôturées')} : les absences de ces séances ne seront pas constatées.`, 'warn') : ''}
        ${rule && rule.enabled ? h`<div><div class="cat-label">Automatisation « ${rule.name} » : exécutée aussitôt</div><ul class="cat-impact cat-impact--auto">${rule.actions.map(function (a) { return h`<li><span class="tag-sys tag-sys--thread">${a.system}</span> ${a.label}${details[a.op] ? h` <span class="muted">— ${details[a.op]}</span>` : ''}</li>`; })}</ul></div>`
          : ui.callout(h`La règle d’automatisation « ${rule ? rule.name : 'Fin de session'} » est désactivée : ni évaluation, ni certificat, ni facture de solde ne partira automatiquement.`, 'warn')}
      </div>`,
      foot: h`${ui.btn('Annuler', 'modal.close')}${ui.btn('Clôturer la session', 'session.complete.do', { id: s.id }, { tone: 'primary', icon: 'lock' })}`
    });
  });
  TR.on('session.complete.do', function (d) {
    var s = TR.get('sessions', d.id);
    ui.closeModal();
    if (!s || s.status !== 'en_cours') return;
    var done = TR.count('enrolments', function (e) { return e.sessionId === s.id && (e.status === 'en_formation' || e.status === 'inscrit'); });
    O.session.complete(s.id);
    ui.toast('Session clôturée', { tone: 'good', text: F.plural(done, 'participant a terminé', 'participants ont terminé') + ' le parcours.' });
  });
  TR.on('session.inv.more', function (d) {
    var v = TR.vs('session'), n = v.more && v.more.id === d.id && v.more.tab === v.inv ? v.more.n : 20;
    v.more = { id: d.id, tab: v.inv, n: n + 20 };
  });

  /* =====================================================================================
     Fiche session : onglets
     ===================================================================================== */
  /* Une passe sur les émargements de la session : par inscription et par séance. */
  function attendanceIndex(seances) {
    var ids = {}, o = { byEnrol: {}, bySeance: {} };
    seances.forEach(function (x) { ids[x.id] = 1; });
    TR.all('attendance').forEach(function (a) {
      if (!ids[a.seanceId]) return;
      var ok = a.status === 'present' || a.status === 'retard';
      var e = o.byEnrol[a.enrolmentId] || (o.byEnrol[a.enrolmentId] = { total: 0, ok: 0 }), sc = o.bySeance[a.seanceId] || (o.bySeance[a.seanceId] = { total: 0, ok: 0 });
      e.total++; sc.total++; if (ok) { e.ok++; sc.ok++; }
    });
    return o;
  }
  var ROSTER_RANK = { en_formation: 0, inscrit: 1, termine: 2, admis: 3, dossier_incomplet: 4, preinscrit: 5, abandon: 6, annule: 7 };

  function sessionSheet(c) {
    var s = c.s, p = c.p, comp = s.intraCompanyId ? TR.get('companies', s.intraCompanyId) : null, others = s.trainerIds.filter(function (t) { return t !== s.leadTrainerId; });
    var first = c.seances.filter(function (x) { return x.date >= c.T; })[0] || c.seances[c.seances.length - 1];
    return ui.card({ title: 'Fiche session', body: ui.dl([
      ['Programme', ui.link('programme', p.id, p.title)],
      ['Numéro', h`<span class="mono">${s.id}</span>`],
      comp ? ['Entreprise cliente', xlink('compte', comp.id, typo(comp.name))] : null,
      ['Site', s.distance ? c.site.label + ' · à distance' : c.site.label + (first && !s.distance ? ' · ' + S.roomLabel(first.roomId) : '')],
      ['Dates', F.range(s.start, s.end)],
      ['Durée', F.plural(s.daysTotal, 'journée') + ' · ' + s.modality],
      [comp ? 'Tarif du parcours' : 'Tarif par participant', F.money(s.price, s.currency)],
      ['Gestionnaire', nm('staff', s.managerId)],
      ['Intervenant référent', xlink('formateur', s.leadTrainerId, nm('trainers', s.leadTrainerId))],
      others.length ? ['Autres intervenants', others.map(function (t) { return nm('trainers', t); }).join(', ')] : null,
      ['Plateforme pédagogique', h`<span class="mono">${p.lmsCourse}</span> · groupe <span class="mono">${s.id}</span>`]
    ]) });
  }
  function tabParticipants(c) {
    var s = c.s, p = c.p, v = c.v, att = attendanceIndex(c.seances).byEnrol, all = c.i.enrolments;
    var G = { '': function () { return true; }, places: R.holdsSeat, dossiers: function (e) { return R.pendingStatuses.indexOf(e.status) !== -1; }, sortis: function (e) { return e.status === 'abandon' || e.status === 'annule'; } };
    var rows = TR.sortBy(all.filter(G[v.roster] || G['']), function (e) { var x = TR.get('people', e.personId); return ROSTER_RANK[e.status] + TR.norm(x ? x.lastName + ' ' + x.firstName : ''); });
    var events = S.thread({ sessionId: s.id }, { max: 6 });
    return h`<div class="grid grid--main cat-cols"><div class="stack">${ui.card({
      title: 'Participants', flush: true,
      actions: ui.seg('session', 'roster', [{ id: '', label: 'Tous · ' + all.length }, { id: 'places', label: 'En place · ' + all.filter(G.places).length }, { id: 'dossiers', label: 'Dossiers en cours · ' + all.filter(G.dossiers).length }, { id: 'sortis', label: 'Sortis · ' + all.filter(G.sortis).length }], G[v.roster] ? v.roster : ''),
      body: ui.table({
        rows: rows, compact: true, max: 60, rowAction: function (e) { return has('dossier') ? { page: 'dossier', id: e.id } : null; },
        empty: ui.empty(all.length ? 'Aucun participant dans cette vue' : 'Aucun participant pour l’instant', all.length ? 'Choisissez une autre vue de la liste.' : 'Les inscriptions arrivent depuis les opportunités gagnées et le portail entreprise.'),
        cols: [
          { label: 'Participant', cell: function (e) { return h`${ui.who(nm('people', e.personId), e.companyId ? nm('companies', e.companyId) : 'Particulier', 'sm')}`; } },
          { label: 'État', cell: function (e) { return h`${ui.status('enrol', e.status)}${e.accessibility ? h` <span class="pill pill--thread pill--plain" title="${e.accessibility}">Aménagement</span>` : ''}`; } },
          { label: 'Financement', cell: function (e) { return h`<span class="row row--sm row--wrap" title="${e.funding.map(function (f) { return f.label + ' : ' + F.money(f.amount, e.currency); }).join(' · ')}">${TR.uniq(e.funding.map(function (f) { return typo(R.meta('funding', f.type).short); })).map(ui.chip)}</span>`; } },
          { label: 'Dossier', cell: function (e) { var d = R.dossier(e, p); return d.complete ? ui.pill('Complet', 'good') : h`<span title="Manque : ${d.missing.map(function (x) { return typo(x.label); }).join(', ')}">${ui.meter(d.done, d.total, d.done + ' / ' + d.total, 'warn')}</span>`; } },
          { label: 'Assiduité', cls: 'right', cell: function (e) { var a = att[e.id]; return a ? h`<span class="num">${F.pct(a.ok / a.total)}</span>` : h`<span class="faint">—</span>`; } },
          { label: 'Prix', cls: 'right', cell: function (e) { return ui.money(e.price, e.currency); } }
        ],
        foot: h`<tr><td colspan="5">${F.plural(rows.filter(R.holdsSeat).length, 'place occupée', 'places occupées')} dans cette vue</td><td class="right">${ui.money(TR.sum(rows.filter(R.holdsSeat), function (e) { return e.price; }), s.currency)}</td></tr>`
      })
    })}</div><div class="stack">${sessionSheet(c)}${ui.card({ title: 'Le fil', sub: 'derniers événements', cls: 'card--thread', actions: ui.btn('Tout le fil', 'vs', { page: 'session', key: 'tab', value: 'fil' }, { sm: true, tone: 'ghost' }), body: ui.thread(events) })}</div></div>`;
  }
  function tabSeances(c) {
    var s = c.s, T = c.T, att = attendanceIndex(c.seances).bySeance, conflicts = S.conflictIds(T, D.add(T, 120)), expected = c.i.enrolments.filter(function (e) { return e.status === 'en_formation' || e.status === 'inscrit' || e.status === 'termine'; }).length;
    var next = c.seances.filter(function (x) { return x.date >= T; }), past = c.seances.filter(function (x) { return x.date < T; }).reverse(), days = TR.uniq(c.seances.map(function (x) { return x.date; })).length;
    function cols(future) {
      return [
        { label: 'Date', cls: 'tight', cell: function (x) { return h`<span class="strong">${dayLabel(x.date)}</span><div class="sub">${R.slots[x.slot].label} · ${clock(x.start)} – ${clock(x.end)}</div>`; } },
        { label: 'Séance', cls: 'cat-col', cell: function (x) { return h`${x.title}${conflicts[x.id] ? h` ${ui.pill(conflicts[x.id] === 'salle' ? 'Conflit de salle' : 'Conflit d’intervenant', 'bad')}` : ''}`; } },
        { label: 'Intervenant', cell: function (x) { return h`<span class="nowrap">${nm('trainers', x.trainerId)}</span>`; } },
        { label: 'Salle', cell: function (x) { return S.roomLabel(x.roomId); } },
        { label: 'Mode', cls: 'tight', cell: function (x) { return ui.pill(x.mode === 'distanciel' ? 'À distance' : 'Présentiel', x.mode === 'distanciel' ? 'info' : 'neutral', true); } },
        { label: 'Émargement', cls: 'tight', cell: function (x) {
          var a = att[x.id];
          if (x.closed) return h`${ui.pill('Clôturée', 'good')} <span class="small muted num">${a ? a.ok + ' / ' + a.total : '—'}</span> ${ui.btn('Feuille', 'sheet.open', { id: x.id }, { sm: true, tone: 'ghost' })}`;
          if (x.date < T) return h`${ui.pill('À clôturer', 'warn')} <span class="small muted num">${a ? a.ok + ' / ' + expected : '0 / ' + expected}</span>`;
          if (x.date === T) return h`${ui.pill('En cours', 'info')} <span class="small muted num">${a ? a.ok : 0} / ${expected}</span>`;
          return h`<span class="small muted">${future ? when(x.date) : ''}</span>`;
        } }
      ];
    }
    function act(x) { return has('emargement') ? { page: 'emargement', id: x.id } : x.closed ? { action: 'sheet.open', data: { id: x.id } } : null; }
    return h`<div class="stack">
      ${days < s.daysTotal && s.status !== 'annulee' ? ui.callout(h`<strong>${days} journées sur ${s.daysTotal}</strong> figurent au planning détaillé. Le planning est tenu sur une fenêtre glissante : les regroupements plus lointains ou plus anciens ne sont pas listés ici.`, 'thread', 'calendar') : ''}
      ${ui.card({ title: 'Séances à venir', sub: next.length ? F.plural(next.length, 'demi-journée') : null, flush: true, actions: has('planning') ? ui.linkBtn('Planning', 'planning', null, { sm: true, tone: 'ghost' }) : '',
        body: ui.table({ rows: next, compact: true, max: 40, rowAction: act, cols: cols(true), empty: ui.empty(s.status === 'annulee' ? 'Séances retirées du planning' : 'Aucune séance à venir', s.status === 'annulee' ? 'Les salles et les intervenants ont été libérés à l’annulation.' : 'Toutes les séances planifiées ont eu lieu.') }) })}
      ${past.length ? ui.card({ title: 'Séances réalisées', sub: F.plural(past.length, 'demi-journée'), flush: true, body: ui.table({ rows: past, compact: true, max: 40, rowAction: act, cols: cols(false) }) }) : ''}
    </div>`;
  }
  function tabDocuments(c) {
    var s = c.s, docs = c.docs, by = {}, types = [], enrols = c.i.enrolments, signed = {}, conv = {}, cert = {};
    docs.forEach(function (d) {
      if (!by[d.type]) { by[d.type] = { total: 0 }; types.push(d.type); }
      by[d.type][d.status] = (by[d.type][d.status] || 0) + 1; by[d.type].total++;
      if ((d.type === 'convention' || d.type === 'contrat') && d.status === 'signe') signed[d.enrolmentId] = 1;
      if (d.type === 'convocation') conv[d.enrolmentId] = 1;
      if (d.type === 'certificat_realisation') cert[d.enrolmentId] = 1;
    });
    types = Object.keys(R.docTypes).filter(function (t) { return by[t]; });
    var seat = enrols.filter(R.holdsSeat), valid = enrols.filter(function (e) { return e.validatedAt && R.holdsSeat(e); }), done = enrols.filter(function (e) { return e.status === 'termine'; }), missing = missingConvocations(s);
    function cov(lbl, have, total, hint) { return h`<div class="cat-cov"><div class="row row--between"><span class="strong">${lbl}</span><span class="num small muted">${have} / ${total}</span></div>${ui.progress(have, total, total && have >= total ? 'good' : have ? null : 'warn')}<div class="small muted">${hint}</div></div>`; }
    var waiting = docs.filter(function (d) { return d.status === 'a_signer'; }).length, recent = TR.sortBy(docs, function (d) { return (d.signedAt || d.sentAt || d.createdAt) + d.id; }, true);
    var early = D.diff(s.start, c.T) > 21;
    return h`<div class="grid grid--main cat-cols"><div class="stack">
      ${ui.card({ title: 'Documents de la session', sub: 'par type et par état', flush: true, actions: has('documents') ? ui.linkBtn('Tous les documents', 'documents', null, { sm: true, tone: 'ghost' }) : '',
        body: types.length ? h`<div class="table-wrap"><table class="table table--compact cat-matrix"><thead><tr><th>Type</th>${R.docStatuses.map(function (st) { return h`<th class="right">${st.label}</th>`; })}<th class="right">Total</th></tr></thead><tbody>${types.map(function (t) {
          return h`<tr><td class="strong">${typo(R.docTypes[t])}</td>${R.docStatuses.map(function (st) { var n = by[t][st.id] || 0; return h`<td class="right num">${n ? (st.id === 'a_signer' ? ui.pill(n, 'warn', true) : n) : h`<span class="faint">—</span>`}</td>`; })}<td class="right num strong">${by[t].total}</td></tr>`;
        })}</tbody><tfoot><tr><td>Ensemble</td>${R.docStatuses.map(function (st) { return h`<td class="right num">${docs.filter(function (d) { return d.status === st.id; }).length}</td>`; })}<td class="right num">${docs.length}</td></tr></tfoot></table></div>`
          : ui.empty('Aucun document pour l’instant', 'Conventions, contrats et convocations apparaissent ici dès la première inscription admise.') })}
      ${recent.length ? ui.card({ title: 'Derniers documents', sub: 'cliquez pour ouvrir', flush: true, body: ui.table({
        rows: recent.slice(0, 10), compact: true, rowAction: function (d) { return { action: 'doc.open', data: { id: d.id } }; },
        cols: [
          { label: 'Document', cls: 'cat-col--sm', cell: function (d) { return h`<span class="strong">${typo(R.docTypes[d.type])}</span><div class="sub mono">${d.id}</div>`; } },
          { label: 'Participant', cell: function (d) { return nm('people', d.personId); } },
          { label: 'Date', cls: 'tight', cell: function (d) { return F.date(d.signedAt || d.sentAt || d.createdAt); } },
          { label: 'État', cls: 'tight', cell: function (d) { return ui.status('doc', d.status); } }
        ]
      }), foot: docs.length > 10 ? h`<span>${docs.length - 10} autres documents dans la bibliothèque.</span>${has('documents') ? ui.link('documents', null, 'Ouvrir les documents') : ''}` : null }) : ''}
    </div><div class="stack">
      ${ui.card({ title: 'Convocations', body: h`<div class="stack stack--sm">
        ${cov('Convocations envoyées', valid.filter(function (e) { return conv[e.id]; }).length, valid.length, 'inscriptions validées de la session')}
        ${missing.length ? h`${ui.callout(h`<strong>${F.plural(missing.length, 'convocation manquante', 'convocations manquantes')}.</strong> ${early ? h`La règle d’automatisation les envoie à J-21, soit le ${F.date(D.add(s.start, -21))} : vous pouvez anticiper l’envoi.` : 'Le démarrage approche : les participants validés doivent recevoir leur convocation.'}`, early ? null : 'warn')}
          <div>${ui.btn('Générer et envoyer les ' + missing.length + ' convocations', 'session.convocations', { id: s.id }, { tone: 'primary', icon: 'send' })}</div>`
          : valid.length ? ui.callout('Tous les participants validés ont reçu leur convocation, avec le programme, les horaires et le règlement intérieur.', 'good', 'check') : h`<p class="small muted">Aucune inscription validée pour l’instant : la convocation part dès que le dossier est complet et la convention signée.</p>`}
      </div>` })}
      ${ui.card({ title: 'Complétude', body: h`<div class="stack stack--sm">
        ${cov('Conventions et contrats signés', seat.filter(function (e) { return signed[e.id]; }).length, seat.length, waiting ? F.plural(waiting, 'document en attente', 'documents en attente') + ' de signature' : 'aucune signature en attente')}
        ${cov('Certificats de réalisation', done.filter(function (e) { return cert[e.id]; }).length, done.length, done.length ? 'participants ayant terminé le parcours' : 'générés automatiquement à la clôture de la session')}
      </div>` })}
    </div></div>`;
  }
  function tabEvaluations(c) {
    var s = c.s, sat = c.sat, byForm = {};
    sat.rows.forEach(function (r) { var b = byForm[r.formId] || (byForm[r.formId] = { n: 0, sum: 0 }); b.n++; b.sum += r.avg; });
    var forms = TR.sortBy(c.forms, function (f) { return f.sentAt; }), comments = TR.sortBy(sat.rows.filter(function (r) { return r.comment; }), function (r) { return r.at; }, true).slice(0, 4);
    var FORM = { planifie: ['Planifié', 'neutral'], envoye: ['Collecte en cours', 'info'], clos: ['Clos', 'neutral'] };
    return h`<div class="grid grid--main cat-cols"><div class="stack">
      ${ui.card({ title: 'Questionnaires', sub: forms.length ? F.plural(forms.length, 'questionnaire') : null, flush: true, actions: has('evaluations') ? ui.linkBtn('Toutes les évaluations', 'evaluations', null, { sm: true, tone: 'ghost' }) : '',
        body: ui.table({
          rows: forms, compact: true, rowAction: function () { return has('evaluations') ? { page: 'evaluations' } : null; },
          empty: ui.empty('Aucun questionnaire envoyé', s.status === 'terminee' ? 'Aucune évaluation n’a été rattachée à cette session.' : 'L’évaluation à chaud part automatiquement à la clôture de la session, l’évaluation à froid trois mois plus tard.'),
          cols: [
            { label: 'Questionnaire', cls: 'cat-col--sm', cell: function (f) { return h`<span class="strong">${f.title}</span><div class="sub">${f.kind === 'froid' ? 'À froid' : 'À chaud'} · <span class="mono">${f.id}</span></div>`; } },
            { label: 'Envoi', cls: 'tight', cell: function (f) { return h`${F.date(f.sentAt)}<div class="sub">réponses jusqu’au ${F.date(f.dueAt, 'court')}</div>`; } },
            { label: 'État', cls: 'tight', cell: function (f) { var m = FORM[f.status] || [f.status, 'neutral']; return ui.pill(m[0], m[1]); } },
            { label: 'Taux de réponse', cell: function (f) { var r = S.responseRate(f.id); return f.status === 'planifie' ? h`<span class="faint">—</span>` : ui.meter(r.n, r.expected, r.n + ' / ' + r.expected + ' · ' + F.pct(r.rate), r.rate >= 0.7 ? 'good' : r.rate >= 0.5 ? null : 'warn'); } },
            { label: 'Moyenne', cls: 'right', cell: function (f) { var b = byForm[f.id]; return b ? h`<span class="num strong">${F.dec(b.sum / b.n)}</span><span class="small muted"> / 5</span>` : h`<span class="faint">—</span>`; } }
          ]
        }) })}
      ${comments.length ? ui.card({ title: 'Verbatims récents', flush: true, body: h`<div class="list">${comments.map(function (r) { return h`<div class="list__item"><div class="list__main"><div class="cat-quote">« ${r.comment} »</div><div class="list__sub">${F.date(r.at)} · ${F.dec(r.avg)} sur 5</div></div>${ui.pill(r.avg >= 3.6 ? 'Favorable' : 'À traiter', r.avg >= 3.6 ? 'good' : 'warn')}</div>`; })}</div>` }) : ''}
    </div><div class="stack">
      ${ui.card({ title: 'Satisfaction de la session', sub: sat.n ? F.plural(sat.n, 'réponse') : null,
        body: sat.n ? h`<div class="cat-figs cat-figs--2">${figure('Note moyenne', h`${F.dec(sat.avg)}<small>/ 5</small>`, F.plural(sat.n, 'réponse'), sat.avg >= 4 ? 'good' : 'warn')}${figure('Recommandation', npsText(sat.nps), 'nette, en points')}</div>
          <div style="margin-top:12px">${ui.bars(R.evalQuestions.map(function (q) { var a = TR.avg(sat.rows, function (r) { return r.scores[q.id]; }); return { label: typo(q.label), value: a, display: F.dec(a), tone: a >= 4 ? 'good' : a >= 3.5 ? null : 'warn' }; }), { max: 5 })}</div>`
          : ui.empty('Pas encore de réponse', 'Les notes par question apparaîtront avec les premières évaluations.') })}
    </div></div>`;
  }
  function tabFinances(c) {
    var s = c.s, f = c.fin, cur = s.currency, v = c.v, G = {
      emises: f.invoices.filter(function (i) { return i.status !== 'prevue'; }), prevues: f.invoices.filter(function (i) { return i.status === 'prevue'; }),
      retard: f.invoices.filter(function (i) { return S.invoiceState(i) === 'en_retard'; }), toutes: f.invoices
    };
    var key = G[v.inv] ? v.inv : 'emises', rows = TR.sortBy(G[key], function (i) { return i.issueDate + i.id; }, key !== 'prevues'), n = v.more && v.more.id === s.id && v.more.tab === v.inv ? v.more.n : 20;
    var total = f.expected || 1, payers = R.fundingTypes.filter(function (t) { return f.byPayer[t.id]; }).map(function (t) { var b = f.byPayer[t.id]; return { label: typo(t.short), value: b.amount, display: F.kmoney(b.amount, cur), tone: t.id === 'entreprise' ? null : t.id === 'personnel' ? 'neutral' : 'thread' }; });
    function part(lbl, amount, cls) { return amount > 0 ? h`<span class="cat-stack__p cat-stack__p--${cls}" style="flex:${(amount / total).toFixed(4)}" title="${lbl} : ${F.money(amount, cur)}"></span>` : ''; }
    return h`<div class="grid grid--main cat-cols"><div class="stack">
      ${ui.card({ title: 'Produits de la session', sub: 'en ' + curName(cur), body: h`<div class="cat-figs cat-figs--4">
          ${figure('Facturé', F.money(f.invoiced, cur), F.plural(G.emises.length, 'facture'))}
          ${figure('Encaissé', F.money(f.paid, cur), f.invoiced ? F.pct(f.paid / f.invoiced) + ' du facturé' : null, f.paid ? 'good' : null)}
          ${figure('Reste à encaisser', F.money(f.due, cur), f.overdueCount ? F.money(f.overdue, cur) + ' en retard (' + f.overdueCount + ')' : 'aucun retard', f.overdueCount ? 'bad' : null)}
          ${figure('Échéances prévues', F.money(f.planned, cur), F.plural(G.prevues.length, 'échéance') + ' à émettre')}
        </div>
        ${f.expected ? h`<div class="cat-stack" role="img" aria-label="Encaissé, reste à encaisser et échéances prévues">${part('Encaissé', f.paid, 'paid')}${part('Reste à encaisser', f.due, 'due')}${part('Échéances prévues', f.planned, 'planned')}</div>
        <div class="legend"><span><i style="background:var(--good)"></i>Encaissé</span><span><i></i>Reste à encaisser</span><span><i class="cat-hatch"></i>Échéances prévues</span><span class="grow right">Total attendu <strong class="num">${F.money(f.expected, cur)}</strong></span></div>` : ''}` })}
      ${ui.card({ title: 'Factures et échéances', flush: true,
        actions: ui.seg('session', 'inv', [{ id: 'emises', label: 'Émises · ' + G.emises.length }, { id: 'prevues', label: 'Prévues · ' + G.prevues.length }, { id: 'retard', label: 'En retard · ' + G.retard.length }, { id: 'toutes', label: 'Toutes · ' + G.toutes.length }], key),
        body: ui.table({
          rows: rows.slice(0, n), compact: true, rowAction: function (i) { return has('facture') ? { page: 'facture', id: i.id } : { action: 'invoice.open', data: { id: i.id } }; },
          empty: ui.empty(key === 'retard' ? 'Aucune facture en retard' : key === 'prevues' ? 'Aucune échéance à venir' : 'Aucune facture pour l’instant', 'L’échéancier se crée à la validation de chaque inscription, selon le financeur.'),
          cols: [
            { label: 'Numéro', cls: 'tight', cell: function (i) { return h`<span class="mono">${i.id}</span>`; } },
            { label: 'Payeur', cls: 'cat-col--sm', cell: function (i) { return h`<span class="strong">${typo(i.payerLabel)}</span><div class="sub">${typo(R.meta('funding', i.payerType).short)} · ${typo(i.stepLabel)}</div>`; } },
            { label: 'Date', cls: 'tight', cell: function (i) { return h`${F.date(i.issueDate)}<div class="sub">${i.status === 'prevue' ? 'à émettre' : 'échéance ' + F.date(i.dueDate, 'court')}</div>`; } },
            { label: 'Montant', cls: 'right', cell: function (i) { return ui.money(i.total, i.currency); } },
            { label: 'Reste dû', cls: 'right', cell: function (i) { return i.status === 'prevue' ? h`<span class="faint">—</span>` : ui.money(S.due(i), i.currency); } },
            { label: 'État', cls: 'tight', cell: function (i) { return ui.status('invoice', S.invoiceState(i)); } }
          ],
          foot: h`<tr><td colspan="3">${F.plural(rows.length, 'ligne')}${rows.length > n ? ' · ' + n + ' affichées' : ''}</td><td class="right">${ui.money(TR.sum(rows, function (i) { return i.total; }), cur)}</td><td class="right">${ui.money(TR.sum(rows, function (i) { return i.status === 'prevue' ? 0 : S.due(i); }), cur)}</td><td></td></tr>`
        }),
        foot: rows.length > n ? ui.btn('Afficher ' + Math.min(20, rows.length - n) + ' lignes de plus', 'session.inv.more', { id: s.id }, { sm: true }) : null })}
    </div><div class="stack">
      ${ui.card({ title: 'Marge sur coûts pédagogiques', body: h`<div class="cat-margin${f.margin < 0 ? ' cat-margin--bad' : ''}"><div class="cat-margin__v num">${F.money(f.margin, cur)}</div><div class="small muted">${f.marginRate != null ? F.pct(f.marginRate) + ' des produits attendus' : 'aucun produit attendu à ce jour'}</div></div>
        <div style="margin-top:12px">${ui.dl([
          ['Produits attendus', h`<span class="num">${F.money(f.expected, cur)}</span>`],
          ['Coût des intervenants', h`<span class="num">− ${F.money(f.costProjected, cur)}</span>`],
          ['Marge', h`<span class="num strong">${F.money(f.margin, cur)}</span>`]
        ])}</div>
        <p class="small muted" style="margin-top:10px">${f.projected ? h`Coût projeté sur les ${s.daysTotal} journées du parcours à partir des ${f.daysPlanned} journées au planning.` : 'Coût calculé sur toutes les séances au planning.'} Tarif journalier de chaque intervenant, au prorata des heures ; hors salles et frais de structure.</p>` })}
      ${ui.card({ title: 'Coût des intervenants', sub: F.plural(f.halfDays, 'séance') + ' au planning', flush: true, body: ui.table({
        rows: f.trainers, compact: true, rowAction: has('formateur') ? function (b) { return { page: 'formateur', id: b.trainer.id }; } : null,
        empty: ui.empty('Aucune séance au planning', 'Le coût se calcule dès que les séances sont planifiées.'),
        cols: [
          { label: 'Intervenant', cell: function (b) { return h`<span class="strong">${b.trainer.name}</span><div class="sub">${b.trainer.status} · ${F.money(b.trainer.dayRate, b.trainer.currency)} par jour</div>`; } },
          { label: 'Heures', cls: 'right', cell: function (b) { return h`<span class="num">${F.hours(b.hours)}</span>`; } },
          { label: 'Coût', cls: 'right', cell: function (b) { return ui.money(b.cost, cur); } }
        ],
        foot: h`<tr><td>Séances au planning</td><td class="right num">${F.hours(f.hours)}</td><td class="right">${ui.money(f.cost, cur)}</td></tr>`
      }) })}
      ${payers.length ? ui.card({ title: 'Répartition par financeur', sub: 'facturé et prévu', body: ui.bars(payers) }) : ''}
    </div></div>`;
  }

  TR.route('session', {
    title: 'Session', space: 'bo', parent: 'sessions',
    render: function (id) {
      var s = TR.get('sessions', id);
      if (!s) return h`${ui.pageHead({ crumbs: [['Sessions', 'sessions'], ['Session introuvable']], title: 'Session introuvable' })}${ui.card({ body: ui.empty('Cette session n’existe pas ou a été supprimée', ui.link('sessions', null, 'Retour aux sessions')) })}`;
      var v = TR.vs('session', { tab: 'participants', roster: '', inv: 'emises', more: null }), i = S.sessionInfo(s), p = i.programme, T = D.today();
      var c = { s: s, i: i, p: p, site: i.site, v: v, T: T, fin: S.sessionFinance(s), att: S.attendanceStats({ sessionId: id }), sat: S.satisfaction({ sessionId: id }), seances: S.seancesOf(id),
        docs: TR.where('documents', function (d) { return d.sessionId === id; }), forms: TR.where('evalForms', function (f) { return f.sessionId === id; }) };
      var fin = c.fin, att = c.att, sat = c.sat, cur = s.currency, order = ['planifiee', 'confirmee', 'en_cours', 'terminee'], idx = order.indexOf(s.status);
      var subs = {
        planifiee: 'Ouverte aux inscriptions',
        confirmee: i.seats >= s.minSize ? 'Seuil d’ouverture atteint : ' + i.seats + ' pour ' + s.minSize : 'Seuil d’ouverture : ' + s.minSize + ' inscrits, ' + i.seats + ' à ce jour',
        en_cours: idx >= 2 ? 'Depuis le ' + F.date(s.start) : 'Démarrage ' + when(s.start),
        terminee: idx === 3 ? (s.end > T ? 'Clôturée avant la fin prévue le ' + F.date(s.end, 'court') : 'Le ' + F.date(s.end)) : 'Fin prévue le ' + F.date(s.end)
      };
      var steps = order.map(function (st, k) { return { label: R.label('session', st), sub: subs[st], state: k < idx || (k === idx && st === 'terminee') ? 'done' : k === idx ? 'current' : '' }; });
      var next = c.seances.filter(function (x) { return x.date >= T; })[0], opps = i.atRisk ? TR.count('opportunities', function (o) { return o.sessionId === id && R.oppOpenStages.indexOf(o.stage) !== -1; }) : 0;
      var cancelled = s.status === 'annulee' ? TR.find('events', function (x) { return x.sessionId === id && x.text === 'Session annulée'; }) : null;
      var TABS = { participants: tabParticipants, seances: tabSeances, documents: tabDocuments, evaluations: tabEvaluations, finances: tabFinances }, tab = TABS[v.tab] || v.tab === 'fil' ? v.tab : 'participants';
      return h`${ui.pageHead({
        crumbs: [['Sessions', 'sessions'], [s.id]], eyebrow: p.family + ' · ' + i.site.name + ' · ' + s.modality, title: S.sessionLabel(s),
        sub: h`${F.range(s.start, s.end)} · ${F.plural(s.daysTotal, 'journée')} · gestionnaire ${nm('staff', s.managerId)} · <span class="mono">${s.id}</span>`,
        actions: h`${ui.btn('Dupliquer', 'session.duplicate', { id: id }, { icon: 'copy' })}${isOpen(s) ? ui.btn('Annuler', 'session.cancel', { id: id }, { tone: 'danger' }) : ''}${s.status === 'planifiee' ? ui.btn('Confirmer la session', 'session.confirm', { id: id }, { tone: 'primary', icon: 'check' }) : ''}${s.status === 'en_cours' ? ui.btn('Clôturer la session', 'session.complete', { id: id }, { tone: 'primary', icon: 'lock' }) : ''}`
      })}
      <div class="stack">
        ${s.status === 'annulee' ? ui.callout(h`<strong>Session annulée${cancelled ? ' le ' + F.date(cancelled.at) : ''}.</strong> ${cancelled && cancelled.detail ? cancelled.detail + '. ' : ''}Les inscriptions ont été annulées, les échéances prévues supprimées et les séances à venir retirées du planning.`, 'bad') : ui.card({ body: ui.steps(steps) })}
        ${i.atRisk ? ui.callout(h`<strong>Seuil d’ouverture non atteint.</strong> ${F.plural(i.seats, 'inscrit')} pour un minimum de ${s.minSize}, démarrage ${when(s.start)}. ${opps ? F.plural(opps, 'opportunité ouverte vise', 'opportunités ouvertes visent') + ' cette session' : 'Aucune opportunité ouverte ne vise cette session'}${i.pending ? ' et ' + F.plural(i.pending, 'dossier reste', 'dossiers restent') + ' à finaliser' : ''}. ${has('pipeline') ? ui.link('pipeline', null, 'Voir les opportunités') : ''}`, 'warn') : ''}
        ${ui.kpis([
          { label: 'Inscrits', value: i.seats, unit: '/ ' + s.capacity, sub: s.status === 'annulee' ? F.plural(i.enrolments.length, 'inscription annulée', 'inscriptions annulées') : 'minimum ' + s.minSize + ' · ' + (i.pending ? F.plural(i.pending, 'dossier') + ' en cours · ' : '') + F.plural(i.free, 'place libre', 'places libres'), tone: !isOpen(s) ? null : i.atRisk ? 'bad' : i.seats >= s.minSize ? 'good' : 'warn' },
          { label: 'Facturé', value: F.kmoney(fin.invoiced, cur), sub: 'encaissé ' + F.kmoney(fin.paid, cur) + ' · prévu ' + F.kmoney(fin.planned, cur) + (fin.overdueCount ? ' · ' + F.plural(fin.overdueCount, 'facture') + ' en retard' : ''), tone: fin.overdueCount ? 'warn' : null },
          { label: 'Assiduité', value: F.pct(att.rate), sub: att.total ? F.num(att.total) + ' émargements · ' + F.plural(att.absent, 'absence non justifiée', 'absences non justifiées') : 'aucune séance émargée' },
          { label: 'Satisfaction', value: sat.n ? F.dec(sat.avg) : '—', unit: sat.n ? '/ 5' : null, sub: sat.n ? F.plural(sat.n, 'réponse') + ' · recommandation nette ' + npsText(sat.nps) : 'pas encore d’évaluation', tone: sat.n ? (sat.avg >= 4 ? 'good' : 'warn') : null },
          { label: 'Avancement', value: s.daysDone, unit: '/ ' + s.daysTotal + ' jours', sub: s.status === 'annulee' ? 'session annulée' : s.status === 'terminee' ? endedText(s) : next ? (s.status === 'en_cours' ? 'prochaine séance ' : 'première séance ') + when(next.date) : 'démarrage ' + when(s.start) }
        ])}
        <div>${ui.tabs('session', 'tab', [
          { id: 'participants', label: 'Participants', count: i.enrolments.length }, { id: 'seances', label: 'Séances', count: c.seances.length }, { id: 'documents', label: 'Documents', count: c.docs.length },
          { id: 'evaluations', label: 'Évaluations', count: c.forms.length }, { id: 'finances', label: 'Finances', count: fin.invoices.length }, { id: 'fil', label: 'Fil' }
        ], tab)}
        ${tab === 'fil' ? ui.card({ title: 'Le fil de la session', sub: 'inscriptions, documents, évaluations, factures : tout ce qui s’est passé, tous services confondus', cls: 'card--thread', body: ui.thread(S.thread({ sessionId: id }), { max: 80 }) }) : TABS[tab](c)}</div>
      </div>`;
    }
  });
})();
