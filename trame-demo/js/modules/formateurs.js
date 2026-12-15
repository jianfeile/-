/* Formateurs : le corps enseignant (dossiers, conformité, charge, honoraires) et le portail du formateur.
   Les deux écrans lisent et écrivent les mêmes tables : une signature ou une indisponibilité saisie dans le portail
   apparaît aussitôt dans le dossier côté équipe, et inversement. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;
  var PT = 'espace-formateur';

  /* ---------- Utilitaires ---------- */
  function today() { return D.today(); }
  function trainerInScope(t) { var s = S.siteId(); return s === 'all' || (t.siteIds || [t.siteId]).indexOf(s) !== -1; }
  function siteNames(t) { return (t.siteIds || [t.siteId]).map(function (id) { return S.name('sites', id); }).join(', '); }
  function hm(t) { return TR.fmt.clock(t); }
  function span(x) { return hm(x.start) + ' – ' + hm(x.end); }
  function slotLabel(x) { return R.slots[x.slot].label; }
  function monthLabel(key) { return F.date(key + '-01', 'mois'); }
  function seancesOf(tid) { return TR.sortBy(TR.where('seances', function (x) { return x.trainerId === tid; }), function (x) { return x.date + x.slot; }); }
  function sessionsOf(tid) {
    var ids = {};
    TR.all('sessions').forEach(function (s) { if (s.trainerIds.indexOf(tid) !== -1) ids[s.id] = s; });
    TR.all('seances').forEach(function (x) { if (x.trainerId === tid && !ids[x.sessionId]) ids[x.sessionId] = TR.get('sessions', x.sessionId); });
    return Object.keys(ids).map(function (k) { return ids[k]; }).filter(Boolean);
  }
  function statusTone(st) { return st === 'Prestataire' ? 'info' : st === 'Salarié' ? 'accent' : 'neutral'; }
  function sessionTitle(s) { return S.name('programmes', s.programmeId) + ' · ' + s.label; }

  /* ---------- Conformité du dossier : CV, diplômes, contrat, attestation de vigilance (prestataires) ---------- */
  function compliance(t) {
    var T = today(), d = t.docs || {}, items = [];
    items.push({ id: 'cv', label: 'Curriculum vitae', state: d.cv ? 'ok' : 'bad', text: d.cv ? 'Reçu et à jour' : 'Manquant', short: 'CV manquant' });
    items.push({ id: 'diplomes', label: 'Diplômes et justificatifs de qualification', state: d.diplomes ? 'ok' : 'bad', text: d.diplomes ? 'Reçus' : 'Manquants', short: 'Diplômes manquants' });
    items.push({ id: 'contrat', label: t.status === 'Prestataire' ? 'Contrat de prestation' : t.status === 'Salarié' ? 'Avenant d’intervention' : 'Contrat de vacation', state: d.contrat === 'signé' ? 'ok' : 'warn', text: d.contrat === 'signé' ? 'Signé' : 'En attente de signature', short: 'Contrat à signer' });
    if (t.status === 'Prestataire') {
      var a = d.attestationSociale, n = a ? D.diff(a, T) : null;
      if (!a) items.push({ id: 'attestation', label: 'Attestation de vigilance', state: 'bad', text: 'Absente', short: 'Attestation absente', expiry: null });
      else if (n < 0) items.push({ id: 'attestation', label: 'Attestation de vigilance', state: 'bad', text: 'Échue depuis ' + F.plural(-n, 'jour'), short: 'Attestation échue', expiry: a });
      else if (n <= 30) items.push({ id: 'attestation', label: 'Attestation de vigilance', state: 'warn', text: n === 0 ? 'Échéance aujourd’hui' : 'Échéance dans ' + F.plural(n, 'jour'), short: 'Attestation à renouveler', expiry: a });
      else items.push({ id: 'attestation', label: 'Attestation de vigilance', state: 'ok', text: 'Valide', short: '', expiry: a });
    } else items.push({ id: 'attestation', label: 'Attestation de vigilance', state: 'na', text: 'Non exigée pour ce statut', short: '' });
    var req = items.filter(function (i) { return i.state !== 'na'; }), ok = req.filter(function (i) { return i.state === 'ok'; });
    var issues = items.filter(function (i) { return i.state === 'bad' || i.state === 'warn'; });
    var att = items[3];
    return { items: items, total: req.length, done: ok.length, complete: ok.length === req.length, issues: issues, expiring: att.state === 'warn' || (att.state === 'bad' && att.expiry != null), tone: ok.length === req.length ? 'good' : issues.some(function (i) { return i.state === 'bad'; }) ? 'bad' : 'warn' };
  }

  /* ---------- Index calculés une seule fois par écran ---------- */
  function indexAll() {
    var T = today(), to = D.add(T, 60), back = D.add(T, -30), half = {}, recent = {}, sat = {}, sessions = {};
    TR.all('sessions').forEach(function (s) { sessions[s.id] = s; });
    TR.all('seances').forEach(function (x) {
      if (x.date >= T && x.date <= to) half[x.trainerId] = (half[x.trainerId] || 0) + 1;
      if (x.date >= back && x.date <= to) recent[x.trainerId] = 1;
    });
    TR.all('evalResponses').forEach(function (r) {
      var s = sessions[r.sessionId];
      if (!s || !S.inScope(s)) return;
      s.trainerIds.forEach(function (tid) { var o = sat[tid] || (sat[tid] = { n: 0, sum: 0 }); o.n++; o.sum += r.avg; });
    });
    return { half: half, recent: recent, sat: sat };
  }
  function badgeCount() { return TR.where('trainers', function (t) { return trainerInScope(t) && !compliance(t).complete; }).length; }

  /* ---------- Honoraires : demi-journées animées (séances clôturées) × demi-tarif journalier ---------- */
  function statement(t, month) {
    var lines = {}, half = 0, hours = 0;
    seancesOf(t.id).forEach(function (x) {
      if (!x.closed || x.date.slice(0, 7) !== month) return;
      var l = lines[x.sessionId] || (lines[x.sessionId] = { sessionId: x.sessionId, half: 0, hours: 0, dates: [] });
      l.half++; l.hours += x.hours; if (l.dates.indexOf(x.date) === -1) l.dates.push(x.date);
      half++; hours += x.hours;
    });
    var rate = t.dayRate / 2, list = Object.keys(lines).map(function (k) { var l = lines[k]; l.amount = l.half * rate; l.label = sessionTitle(TR.get('sessions', l.sessionId)); return l; });
    return { lines: TR.sortBy(list, function (l) { return l.dates[0]; }), half: half, hours: hours, rate: rate, dayRate: t.dayRate, total: half * rate, cur: t.currency, month: month };
  }
  function monthsOf(t) {
    var m = {};
    seancesOf(t.id).forEach(function (x) { if (x.closed) m[x.date.slice(0, 7)] = 1; });
    var l = Object.keys(m).sort().reverse();
    return l.length ? l.slice(0, 12) : [today().slice(0, 7)];
  }
  function statementText(t, st) {
    var out = ['Relevé d’honoraires — ' + t.name, TR.db.settings.tenantName, 'Période : ' + monthLabel(st.month), 'Statut : ' + t.status + ' · tarif journalier ' + F.money(t.dayRate, t.currency) + ' (demi-journée : ' + F.money(st.rate, t.currency) + ')', ''];
    st.lines.forEach(function (l) { out.push(l.label + ' : ' + F.plural(l.half, 'demi-journée') + ' (' + F.hours(l.hours) + ') = ' + F.money(l.amount, t.currency)); });
    if (!st.lines.length) out.push('Aucune demi-journée animée sur la période.');
    out.push('', 'Total : ' + F.plural(st.half, 'demi-journée') + ' = ' + F.money(st.total, t.currency));
    return out.join('\n');
  }
  function monthSelect(t, vsName, current) {
    return h`<select class="select select--sm" style="width:11.5em;min-width:0" aria-label="Mois du relevé" data-input="fo.month" data-page="${vsName}" data-tid="${t.id}">${monthsOf(t).map(function (m) { return h`<option value="${m}" ${m === current ? TR.raw('selected') : ''}>${monthLabel(m)}</option>`; })}</select>`;
  }
  function currentMonth(t, v) { var ms = monthsOf(t); return ms.indexOf(v.month) !== -1 ? v.month : ms[0]; }
  function honorairesBody(t, vsName) {
    var v = TR.vs(vsName), month = currentMonth(t, v), st = statement(t, month);
    var cols = monthsOf(t).slice(0, 6).reverse().map(function (m) { var x = statement(t, m); return { label: F.date(m + '-01', 'court').replace(/^1 /, ''), value: x.total, display: x.total ? F.kmoney(x.total, t.currency).replace(' F CFA', '') : '' }; });
    return h`<div class="row row--wrap row--between" style="margin-bottom:12px"><div class="row row--sm">${monthSelect(t, vsName, month)}<span class="small muted">Demi-journée à ${F.money(st.rate, t.currency)} (tarif journalier ${F.money(t.dayRate, t.currency)})</span></div>${ui.btn('Voir le relevé', 'fo.statement', { tid: t.id, month: month }, { tone: 'primary', icon: 'wallet', sm: true })}</div>
      ${st.lines.length ? ui.table({
        rows: st.lines, compact: true,
        cols: [
          { label: 'Session', cell: function (l) { return h`<div class="strong">${l.label}</div><div class="sub">${l.dates.map(function (d) { return F.date(d, 'court'); }).join(', ')}</div>`; } },
          { label: 'Demi-j.', cls: 'right', cell: function (l) { return h`<span class="num">${l.half}</span>`; } },
          { label: 'Montant', cls: 'right', cell: function (l) { return ui.money(l.amount, t.currency); } }
        ],
        foot: h`<tr><td>Total</td><td class="right"><span class="num">${st.half}</span></td><td class="right">${ui.money(st.total, t.currency)}</td></tr>`
      }) : ui.empty('Aucune demi-journée animée en ' + monthLabel(month), 'Le relevé se construit à partir des séances dont la feuille d’émargement est clôturée.')}
      ${cols.some(function (c) { return c.value > 0; }) ? h`<div class="fo-trend"><div class="small muted" style="margin-bottom:6px">Honoraires des derniers mois, en ${t.currency === 'XOF' ? 'francs CFA' : 'euros'}</div>${ui.cols(cols, { height: 110 })}</div>` : ''}`;
  }
  TR.onInput('fo.month', function (value, d) { TR.vs(d.page).month = value; });
  TR.on('fo.statement', function (d) {
    var t = TR.get('trainers', d.tid), st = statement(t, d.month);
    var cur = t.currency;
    ui.modal({
      title: 'Relevé d’honoraires — ' + monthLabel(d.month), size: 'lg',
      body: h`<div class="doc"><div class="doc__head"><div><div class="doc__org">${TR.db.settings.tenantName}</div><div class="small muted">${t.currency === 'XOF' ? 'Entité ivoirienne, facturation en francs CFA' : 'Entité française, facturation en euros'}</div></div><div class="right"><div class="strong">Relevé d’honoraires</div><div class="mono">${t.id} · ${d.month}</div><div class="small muted">Établi le ${F.date(today())}</div></div></div>
        <h3>Intervenant</h3><p><strong>${t.name}</strong> · ${t.status}<br><span class="small muted">${t.email} · tarif journalier ${F.money(t.dayRate, cur)}, soit ${F.money(st.rate, cur)} la demi-journée</span></p>
        <h3>Prestations de ${monthLabel(d.month)}</h3>
        ${st.lines.length ? h`<table><thead><tr><th>Session</th><th>Dates</th><th class="right">Demi-journées</th><th class="right">Heures</th><th class="right">Montant</th></tr></thead><tbody>${st.lines.map(function (l) { return h`<tr><td>${l.label}</td><td>${l.dates.map(function (x) { return F.date(x, 'court'); }).join(', ')}</td><td class="right">${l.half}</td><td class="right">${F.hours(l.hours)}</td><td class="right">${F.money(l.amount, cur)}</td></tr>`; })}<tr><td colspan="2"><strong>Total</strong></td><td class="right"><strong>${st.half}</strong></td><td class="right"><strong>${F.hours(st.hours)}</strong></td><td class="right"><strong>${F.money(st.total, cur)}</strong></td></tr></tbody></table>` : h`<p class="muted">Aucune demi-journée animée sur la période : le relevé est à zéro.</p>`}
        <div class="doc__foot">Seules les séances dont la feuille d’émargement est clôturée sont comptées. Document de démonstration : personnes et montants fictifs.</div></div>`,
      foot: h`${ui.btn('Fermer', 'modal.close')}${ui.btn('Copier le relevé', 'fo.copyStatement', { tid: d.tid, month: d.month }, { tone: 'primary', icon: 'copy' })}`
    });
  });
  TR.on('fo.copyStatement', function (d) { var t = TR.get('trainers', d.tid); ui.copy(statementText(t, statement(t, d.month)), 'Relevé copié dans le presse-papiers'); });

  /* ---------- Grille de disponibilités : 4 semaines, un clic = une indisponibilité ---------- */
  function clashes(t) {
    var T = today(), un = {}, out = [];
    (t.unavailable || []).forEach(function (d) { un[d] = 1; });
    seancesOf(t.id).forEach(function (x) { if (x.date >= T && un[x.date]) out.push(x); });
    return out;
  }
  function availGrid(t, vsName) {
    var v = TR.vs(vsName), off = parseInt(v.off, 10) || 0, T = today(), start = D.add(D.monday(T), off * 28), end = D.add(start, 27);
    var by = {}, un = {};
    seancesOf(t.id).forEach(function (x) { if (x.date >= start && x.date <= end) (by[x.date] = by[x.date] || []).push(x); });
    (t.unavailable || []).forEach(function (d) { un[d] = 1; });
    var head = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.'].map(function (d) { return h`<div class="fo-grid__head">${d}</div>`; });
    var weeks = [];
    for (var w = 0; w < 4; w++) {
      var ws = D.add(start, w * 7), cells = [];
      for (var i = 0; i < 5; i++) {
        var date = D.add(ws, i), list = by[date] || [], isOff = R.isOff(date), past = date < T, label = +date.slice(8) === 1 || (w === 0 && i === 0) ? F.date(date, 'court') : String(+date.slice(8));
        var inner = h`<b>${label}</b>${list.map(function (x) { return h`<span class="fo-mark${x.closed ? ' is-done' : ''}" title="${slotLabel(x)} : ${x.title}"><span class="fo-long">${slotLabel(x)}</span><span class="fo-short">${x.slot === 'AM' ? 'Mat.' : 'Ap.-m.'}</span></span>`; })}${un[date] ? h`<span class="fo-unav">${list.length ? 'Conflit' : 'Indispo.'}</span>` : ''}`;
        var cls = 'fo-day' + (un[date] ? ' is-unav' : '') + (un[date] && list.length ? ' is-clash' : '') + (date === T ? ' is-today' : '');
        if (isOff || past) cells.push(h`<div class="${cls} is-off" aria-label="${F.date(date, 'long')}${isOff && !past ? ', jour non travaillé' : ''}">${inner}</div>`);
        else cells.push(h`<button type="button" class="${cls}" data-action="fo.toggle" data-tid="${t.id}" data-date="${date}" data-page="${vsName}" aria-pressed="${!!un[date]}" aria-label="${F.date(date, 'long')}${un[date] ? ', indisponible' : ', disponible'}">${inner}</button>`);
      }
      weeks.push(h`<div class="fo-week">Semaine du ${F.date(ws, 'court')}</div>${cells}`);
    }
    var clash = clashes(t);
    return h`<div class="row row--between row--wrap" style="margin-bottom:10px"><div class="seg" role="group"><button type="button" data-action="vs" data-page="${vsName}" data-key="off" data-value="${off - 1}" ${off <= 0 ? TR.raw('disabled') : ''}>Précédentes</button><button type="button" class="${off === 0 ? 'is-active' : ''}" data-action="vs" data-page="${vsName}" data-key="off" data-value="0">Aujourd’hui</button><button type="button" data-action="vs" data-page="${vsName}" data-key="off" data-value="${off + 1}">Suivantes</button></div><span class="small muted">${F.range(start, end)}</span></div>
      ${clash.length ? ui.callout(h`<strong>${F.plural(clash.length, 'séance programmée', 'séances programmées')} un jour d’indisponibilité.</strong> ${TR.uniq(clash.map(function (x) { return F.date(x.date, 'court') + ' (' + slotLabel(x).toLowerCase() + ')'; })).slice(0, 6).join(', ')}. ${ui.link('planning', null, 'Replanifier dans le planning')}`, 'warn') : ''}
      <div class="fo-grid" role="group" aria-label="Disponibilités sur quatre semaines">${head}${weeks}</div>
      <div class="legend" style="margin-top:10px"><span><i style="background:var(--accent)"></i>Séance programmée</span><span><i style="background:var(--good)"></i>Séance animée</span><span><i style="background:var(--bad)"></i>Indisponible</span><span class="muted">Cliquez sur un jour travaillé pour le déclarer indisponible ou disponible.</span></div>`;
  }
  TR.on('fo.toggle', function (d) {
    var t = TR.get('trainers', d.tid), on = (t.unavailable || []).indexOf(d.date) === -1;
    O.trainer.setUnavailable(d.tid, d.date, on);
    O.log('Scolarité', (on ? 'Indisponibilité déclarée : ' : 'Disponibilité rétablie : ') + t.name, {}, { detail: F.date(d.date, 'long') });
    var hit = on ? seancesOf(d.tid).filter(function (x) { return x.date === d.date; }) : [];
    if (hit.length) ui.toast('Indisponibilité enregistrée, mais une séance est programmée', { tone: 'bad', text: hit[0].title + ' — ' + slotLabel(hit[0]).toLowerCase() + (hit.length > 1 ? ' et ' + (hit.length - 1) + ' autre' : '') + '. Replanifiez-la dans le planning.', link: ['planning', null, 'Ouvrir le planning'] });
    else ui.toast(on ? 'Indisponibilité enregistrée' : 'Disponibilité rétablie', { tone: 'good', text: F.date(d.date, 'long') });
  });

  /* ---------- Actions du dossier de conformité (équipe et portail) ---------- */
  TR.on('fo.sign', function (d) {
    var t = O.trainer.signContract(d.id);
    ui.toast('Contrat signé', { tone: 'good', text: t.name + ' : le dossier de conformité est mis à jour.' });
  });
  TR.on('fo.renew', function (d) {
    var t = O.trainer.renewAttestation(d.id);
    ui.toast('Attestation de vigilance renouvelée', { tone: 'good', text: 'Nouvelle échéance : ' + F.date(t.docs.attestationSociale, 'long') + '.' });
  });
  TR.on('fo.received', function (d) {
    var t = TR.get('trainers', d.id), docs = {};
    for (var k in t.docs) docs[k] = t.docs[k];
    docs[d.doc] = true;
    TR.update('trainers', d.id, { docs: docs });
    O.log('Qualité', (d.doc === 'cv' ? 'CV reçu : ' : 'Diplômes reçus : ') + t.name, {});
    ui.toast('Pièce enregistrée', { tone: 'good', text: t.name });
  });
  function complianceRow(t, it, portal) {
    var tone = it.state === 'ok' ? 'good' : it.state === 'na' ? 'neutral' : it.state, icon = it.state === 'ok' ? 'check' : it.state === 'na' ? 'info' : 'alert', action = '';
    if (it.id === 'contrat' && it.state !== 'ok') action = ui.btn(portal ? 'Signer mon contrat' : 'Faire signer le contrat', 'fo.sign', { id: t.id }, { tone: 'primary', sm: true, icon: 'sign' });
    else if (it.id === 'attestation' && (it.state === 'bad' || it.state === 'warn')) action = ui.btn(portal ? 'Transmettre une attestation à jour' : 'Renouveler l’attestation de vigilance', 'fo.renew', { id: t.id }, { tone: 'primary', sm: true, icon: 'refresh' });
    else if ((it.id === 'cv' || it.id === 'diplomes') && it.state === 'bad' && !portal) action = ui.btn('Enregistrer la pièce reçue', 'fo.received', { id: t.id, doc: it.id }, { sm: true, icon: 'upload' });
    return h`<div class="fo-comp fo-comp--${tone}"><span class="fo-comp__ico">${ui.icon(icon)}</span><div class="fo-comp__main"><div class="strong">${it.label}</div><div class="small muted">${it.text}${it.expiry && it.state !== 'bad' || (it.expiry && it.state === 'bad') ? h` · <span data-i18n-skip>${TR.i18n.lang === 'fr' ? 'échéance' : TR.i18n.t('échéance de validité')}</span> ${F.date(it.expiry)}` : ''}</div></div><div class="fo-comp__side">${it.state === 'na' ? '' : ui.pill(it.state === 'ok' ? 'Conforme' : it.state === 'warn' ? 'À traiter' : 'Bloquant', tone)}${action}</div></div>`;
  }

  /* =====================================================================================
     Liste des formateurs
     ===================================================================================== */
  TR.route('formateurs', {
    title: 'Formateurs', space: 'bo',
    nav: { group: 'Gestion', label: 'Formateurs', icon: 'formateurs', order: 20, badge: function () { var n = badgeCount(); return n ? { n: n, warn: true } : null; } },
    render: function () {
      var v = TR.vs('formateurs', { q: '', exp: '', site: '', status: '', comp: '' }), ix = indexAll();
      var all = TR.all('trainers').filter(trainerInScope), cmap = {};
      all.forEach(function (t) { cmap[t.id] = compliance(t); });
      var rows = all.filter(function (t) {
        var c = cmap[t.id];
        if (v.exp && t.expertise.indexOf(v.exp) === -1) return false;
        if (v.site && (t.siteIds || [t.siteId]).indexOf(v.site) === -1) return false;
        if (v.status && t.status !== v.status) return false;
        if (v.comp === 'complet' && !c.complete) return false;
        if (v.comp === 'incomplet' && c.complete) return false;
        if (v.comp === 'echeance' && !c.expiring) return false;
        if (v.q && !TR.match(t.name + ' ' + t.expertise.join(' ') + ' ' + t.email, v.q)) return false;
        return true;
      });
      rows = TR.sortBy(rows, function (t) { return TR.norm(t.lastName + ' ' + t.firstName); });
      var active = all.filter(function (t) { return ix.recent[t.id]; }).length, half = TR.sum(all, function (t) { return ix.half[t.id]; });
      var sat = S.satisfaction({}), todo = all.filter(function (t) { return !cmap[t.id].complete; }).length;
      var exps = TR.uniq([].concat.apply([], TR.all('trainers').map(function (t) { return t.expertise; }))).sort(function (a, b) { return a.localeCompare(b, 'fr'); });
      var sts = TR.uniq(TR.all('trainers').map(function (t) { return t.status; })).sort();
      return h`<div class="stack">
        ${ui.pageHead({ eyebrow: 'Gestion', title: 'Formateurs', sub: 'Le corps enseignant : dossiers de conformité, charge programmée, satisfaction et honoraires.', actions: ui.linkBtn('Portail formateur', PT, null, { icon: 'user' }) })}
        ${ui.kpis([
          { label: 'Intervenants actifs', value: active, sub: 'sur ' + all.length + ' référencés, séances sur 90 jours glissants' },
          { label: 'Jours programmés sur 60 jours', value: F.dec(half / 2), sub: F.plural(half, 'demi-journée') + ' à animer' },
          { label: 'Satisfaction moyenne', value: sat.avg != null ? F.dec(sat.avg) : '—', unit: sat.avg != null ? '/ 5' : null, sub: F.plural(sat.n, 'évaluation') + ' des apprenants', tone: sat.avg != null && sat.avg < 4 ? 'warn' : 'good' },
          { label: 'Dossiers à compléter', value: todo, sub: todo ? 'pièce, contrat ou attestation de vigilance' : 'tous les dossiers sont conformes', tone: todo ? 'warn' : 'good' }
        ])}
        <div><div class="filters">${ui.search('formateurs', 'q', v.q, 'Rechercher un formateur, une expertise…')}
          ${ui.filter('formateurs', 'exp', exps, v.exp, 'Toutes les expertises')}
          ${ui.filter('formateurs', 'site', TR.all('sites').map(function (s) { return { id: s.id, label: s.name }; }), v.site, 'Tous les sites')}
          ${ui.filter('formateurs', 'status', sts, v.status, 'Tous les statuts')}
          ${ui.filter('formateurs', 'comp', [{ id: 'complet', label: 'Dossier conforme' }, { id: 'incomplet', label: 'Dossier à compléter' }, { id: 'echeance', label: 'Attestation à renouveler' }], v.comp, 'Toute conformité')}
          <span class="small muted">${F.plural(rows.length, 'formateur')}</span></div>
        ${ui.card({ flush: true, body: ui.table({
          rows: rows, rowAction: function (t) { return { page: 'formateur', id: t.id }; },
          empty: ui.empty('Aucun formateur ne correspond', 'Modifiez la recherche ou les filtres pour élargir la liste.'),
          cols: [
            { label: 'Formateur', cell: function (t) { return ui.who(t.name, 'Depuis ' + F.date(t.since, 'mois')); } },
            { label: 'Expertise', cell: function (t) { return h`<div class="fo-chips">${t.expertise.slice(0, 2).map(ui.chip)}${t.expertise.length > 2 ? ui.chip('+' + (t.expertise.length - 2)) : ''}</div>`; } },
            { label: 'Site', cell: function (t) { return h`<span class="small">${siteNames(t)}</span>`; } },
            { label: 'Statut', cls: 'tight', cell: function (t) { return ui.pill(t.status, statusTone(t.status), true); } },
            { label: 'Demi-j. à 60 j', cls: 'right', cell: function (t) { var n = ix.half[t.id] || 0; return n ? h`<span class="num">${n}</span>` : h`<span class="faint">—</span>`; } },
            { label: 'Satisfaction', cls: 'tight', cell: function (t) { var s = ix.sat[t.id]; return s ? h`<span class="nowrap">${ui.stars(s.sum / s.n)} <span class="num small">${F.dec(s.sum / s.n)}</span></span><div class="small muted">${F.plural(s.n, 'avis', 'avis')}</div>` : h`<span class="faint">—</span>`; } },
            { label: 'Tarif / jour', cls: 'right', cell: function (t) { return ui.money(t.dayRate, t.currency); } },
            { label: 'Conformité', cell: function (t) { var c = cmap[t.id]; return h`${ui.meter(c.done, c.total, c.done + ' / ' + c.total, c.tone)}<div class="small ${c.complete ? 'muted' : ''}" style="${c.complete ? '' : 'color:var(--' + (c.tone === 'bad' ? 'bad' : 'warn') + ')'}">${c.complete ? 'Dossier conforme' : c.issues[0].short + (c.issues.length > 1 ? ' et ' + (c.issues.length - 1) + ' autre' + (c.issues.length > 2 ? 's' : '') : '')}</div>`; } }
          ]
        }) })}</div></div>`;
    }
  });

  /* =====================================================================================
     Dossier d'un formateur
     ===================================================================================== */
  function seanceRow(x) {
    var s = TR.get('sessions', x.sessionId);
    return { x: x, s: s };
  }
  function seancesCard(t, v) {
    var T = today(), all = seancesOf(t.id), up = all.filter(function (x) { return x.date >= T && !x.closed; }), past = all.filter(function (x) { return x.closed || x.date < T; }).reverse();
    var list = v.stab === 'passees' ? past : up, conf = S.conflictIds(D.add(T, -60), D.add(T, 240));
    return ui.card({
      title: 'Séances', flush: true,
      actions: ui.tabs('formateur', 'stab', [{ id: 'avenir', label: 'À venir', count: up.length }, { id: 'passees', label: 'Passées', count: past.length }], v.stab),
      body: ui.table({
        rows: list.map(seanceRow), compact: true, max: 14,
        empty: ui.empty(v.stab === 'passees' ? 'Aucune séance passée' : 'Aucune séance à venir', v.stab === 'passees' ? 'Les séances animées apparaîtront ici.' : 'Aucune séance n’est programmée pour ce formateur.'),
        cols: [
          { label: 'Date', cls: 'tight', cell: function (r) { return h`<div class="strong nowrap">${TR.i18n.lang === 'fr' ? F.date(r.x.date, 'jour') + ' ' + TR.cal.MOIS[+r.x.date.slice(5, 7) - 1] : TR.cal.JOURS[D.dow(r.x.date) - 1] + ' ' + F.date(r.x.date, 'court')}</div><div class="sub">${slotLabel(r.x)}, ${span(r.x)}</div>`; } },
          { label: 'Séance', cell: function (r) { return h`<div class="strong">${r.x.title}</div><div class="sub">${ui.link('session', r.s.id, sessionTitle(r.s))}${conf[r.x.id] ? h` ${ui.pill('Conflit', 'bad')}` : ''}</div>`; } },
          { label: 'Lieu', cell: function (r) { return h`<span class="small">${S.roomLabel(r.x.roomId)}</span>`; } },
          { label: 'Feuille', cls: 'tight', cell: function (r) { return r.x.closed ? h`${ui.pill('Clôturée', 'good')} ${ui.link('emargement', r.x.id, 'Feuille')}` : r.x.date <= T ? ui.link('emargement', r.x.id, 'Émarger') : h`<span class="faint">—</span>`; } }
        ]
      })
    });
  }
  function ratingsCard(t, portal) {
    var sat = S.satisfaction({ trainerId: t.id });
    if (!sat.n) return ui.card({ title: 'Évaluations des apprenants', body: ui.empty('Pas encore d’évaluation', 'Les réponses aux questionnaires de fin de session apparaîtront ici, de façon anonyme.') });
    var bySession = TR.groupBy(sat.rows, function (r) { return r.sessionId; });
    var q = R.evalQuestions.map(function (e) { return { label: e.label, value: TR.avg(sat.rows, function (r) { return r.scores[e.id]; }), display: F.dec(TR.avg(sat.rows, function (r) { return r.scores[e.id]; })) + ' / 5' }; });
    var comments = TR.sortBy(sat.rows.filter(function (r) { return r.comment; }), function (r) { return r.at; }, true).slice(0, portal ? 8 : 5);
    return ui.card({
      title: 'Évaluations des apprenants', sub: portal ? null : 'sessions auxquelles ' + t.firstName + ' intervient',
      body: h`<div class="grid grid--2"><div class="stack stack--sm"><div class="row"><div class="fo-score">${F.dec(sat.avg)}<small>/ 5</small></div><div>${ui.stars(sat.avg)}<div class="small muted">${F.plural(sat.n, 'réponse')} · NPS ${sat.nps != null ? (sat.nps > 0 ? '+' : '') + sat.nps : '—'}</div></div></div>
        ${ui.bars(q, { max: 5 })}</div>
        <div class="stack stack--sm"><div class="strong small">Par session</div>${ui.table({ compact: true, rows: Object.keys(bySession).map(function (sid) { var l = bySession[sid]; return { s: TR.get('sessions', sid), n: l.length, avg: TR.avg(l, function (r) { return r.avg; }) }; }), cols: [
          { label: 'Session', cell: function (r) { return portal ? h`<div class="strong">${S.name('programmes', r.s.programmeId)}</div><div class="sub">${r.s.label}</div>` : h`<div class="strong">${ui.link('session', r.s.id, S.name('programmes', r.s.programmeId))}</div><div class="sub">${r.s.label}</div>`; } },
          { label: 'Avis', cls: 'right', cell: function (r) { return h`<span class="num">${r.n}</span>`; } },
          { label: 'Moyenne', cls: 'right', cell: function (r) { return h`<span class="num strong">${F.dec(r.avg)}</span>`; } }
        ] })}</div></div>
        ${comments.length ? h`<div class="divider"></div><div class="strong small" style="margin-bottom:6px">Commentaires récents, sans nom</div><div class="fo-quotes">${comments.map(function (r) { var s = TR.get('sessions', r.sessionId); return h`<figure class="fo-quote"><blockquote>« ${r.comment} »</blockquote><figcaption>${ui.stars(r.avg)} <span class="small muted">${S.name('programmes', s.programmeId)} · ${F.date(r.at, 'moyen')}</span></figcaption></figure>`; })}</div>` : ''}`
    });
  }
  function threadFor(t) {
    var ev = [], T = today();
    TR.all('events').forEach(function (x) {
      if (x.trainerId === t.id || (x.text && x.text.indexOf(t.name) !== -1)) ev.push({ at: x.at, system: x.system, text: x.text, detail: x.detail, auto: x.auto, live: true, actor: x.actor });
    });
    var byMonth = {};
    seancesOf(t.id).forEach(function (x) { if (x.closed) byMonth[x.date.slice(0, 7)] = (byMonth[x.date.slice(0, 7)] || 0) + 1; });
    Object.keys(byMonth).sort().reverse().slice(0, 4).forEach(function (m) {
      var last = TR.sortBy(seancesOf(t.id).filter(function (x) { return x.closed && x.date.slice(0, 7) === m; }), function (x) { return x.date; }, true)[0];
      ev.push({ at: last.date + 'T18:00', system: 'Scolarité', text: F.plural(byMonth[m], 'demi-journée animée', 'demi-journées animées') + ' en ' + monthLabel(m), detail: 'feuilles clôturées' });
    });
    var c = compliance(t), att = t.docs.attestationSociale;
    if (att && t.status === 'Prestataire') ev.push({ at: att < T ? att + 'T08:00' : T + 'T00:00', system: 'Qualité', text: att < T ? 'Attestation de vigilance échue' : 'Attestation de vigilance valide jusqu’au ' + F.date(att), detail: att < T ? 'À renouveler avant toute nouvelle intervention' : null });
    ev.push({ at: t.since + 'T09:00', system: 'Scolarité', text: 'Intervenant référencé', detail: t.status + ', ' + siteNames(t) });
    return TR.sortBy(ev, function (e) { return e.at.length === 10 ? e.at + 'T00:00' : e.at; }, true).filter(function (e) { return e.at.slice(0, 10) <= T || e.live; });
  }

  TR.route('formateur', {
    title: 'Dossier formateur', space: 'bo', parent: 'formateurs',
    render: function (id) {
      var t = TR.get('trainers', id);
      if (!t) return h`${ui.pageHead({ title: 'Formateur introuvable', crumbs: [['Formateurs', 'formateurs']] })}${ui.empty('Ce formateur n’existe pas', 'Retournez à la liste pour en choisir un autre.')}`;
      var v = TR.vs('formateur', { stab: 'avenir', off: 0, month: null }), T = today(), c = compliance(t), all = seancesOf(t.id);
      var half60 = all.filter(function (x) { return x.date >= T && x.date <= D.add(T, 60); }).length, sat = S.satisfaction({ trainerId: t.id });
      var month = currentMonth(t, v), st = statement(t, month);
      var conflicts = S.conflicts(D.add(T, -30), D.add(T, 240)).filter(function (x) { return x.kind === 'formateur' && x.resourceId === t.id; });
      var sess = sessionsOf(t.id).filter(function (s) { return s.status === 'en_cours' || s.status === 'confirmee' || s.status === 'planifiee'; });
      return h`<div class="stack">
        ${ui.pageHead({ eyebrow: 'Formateur', title: t.name, crumbs: [['Formateurs', 'formateurs'], [t.name]], sub: t.status + ' · ' + t.expertise.join(', ') + ' · ' + siteNames(t),
          actions: h`${ui.btn('Copier l’adresse e-mail', 'fo.copy', { text: t.email }, { icon: 'mail' })}${ui.linkBtn('Planning', 'planning', null, { icon: 'planning' })}${ui.btn('Relevé d’honoraires', 'fo.statement', { tid: t.id, month: month }, { tone: 'primary', icon: 'wallet' })}`
        })}
        ${ui.kpis([
          { label: 'Demi-journées à 60 jours', value: half60, sub: F.dec(half60 / 2) + ' jours à animer' },
          { label: 'Satisfaction', value: sat.avg != null ? F.dec(sat.avg) : '—', unit: sat.avg != null ? '/ 5' : null, sub: F.plural(sat.n, 'évaluation'), tone: sat.avg != null && sat.avg < 4 ? 'warn' : null },
          { label: 'Honoraires de ' + monthLabel(month), value: F.kmoney(st.total, t.currency).replace(' F CFA', ''), unit: t.currency === 'XOF' ? 'F CFA' : null, sub: F.plural(st.half, 'demi-journée') + ' animées' },
          { label: 'Conformité du dossier', value: c.done + ' / ' + c.total, sub: c.complete ? 'dossier conforme' : c.issues.map(function (i) { return i.short.toLowerCase(); }).join(', '), tone: c.complete ? 'good' : c.tone }
        ])}
        <div class="grid grid--main"><div class="stack">
          ${ui.card({ title: 'Dossier de conformité', sub: c.done + ' pièces sur ' + c.total + ' en règle', body: h`<div class="fo-comps">${c.items.map(function (it) { return complianceRow(t, it, false); })}</div>` })}
          ${ui.card({ title: 'Disponibilités', sub: 'quatre semaines', body: availGrid(t, 'formateur') })}
          ${seancesCard(t, v)}
          ${ratingsCard(t, false)}
        </div><div class="stack">
          ${ui.card({ title: 'Profil', body: h`<div class="stack stack--sm"><div class="row">${ui.avatar(t.name, 'lg')}<div><div class="strong">${t.name}</div><div class="small muted">${t.status} depuis ${F.date(t.since, 'mois')}</div></div></div>
            <p>${t.bio}</p>${ui.dl([['Expertise', h`<div class="fo-chips">${t.expertise.map(ui.chip)}</div>`], ['Sites', siteNames(t)], ['Animation à distance', t.remote ? 'Oui, classe virtuelle possible' : 'Non, présentiel uniquement'], ['Tarif journalier', ui.money(t.dayRate, t.currency)], ['E-mail', h`<span class="mono small">${t.email}</span>`], ['Téléphone', t.phone], ['Sessions en cours ou à venir', sess.length ? h`<div class="stack stack--sm">${sess.slice(0, 6).map(function (s) { return ui.link('session', s.id, sessionTitle(s)); })}</div>` : 'Aucune']])}</div>` })}
          ${ui.card({ title: 'Relevé d’honoraires', body: honorairesBody(t, 'formateur') })}
          ${conflicts.length ? ui.card({ title: 'Conflits de planning', sub: F.plural(conflicts.length, 'conflit'), flush: true, body: h`<div class="list">${conflicts.map(function (k) { return h`<div class="list__item" data-action="nav" data-page="planning"><span class="pill pill--bad" aria-hidden="true" style="padding:2px 5px"></span><div class="list__main"><div class="list__title">${F.date(k.date, 'long')} · ${R.slots[k.slot].label.toLowerCase()}</div><div class="list__sub" style="white-space:normal">Réservé sur ${k.seances.length} sessions : ${k.seances.map(function (x) { return x.sessionId; }).join(', ')}</div></div>${ui.icon('arrow')}</div>`; })}</div>` }) : ui.card({ title: 'Conflits de planning', body: ui.callout('Aucun conflit : ce formateur n’est réservé qu’une fois par créneau.', 'good', 'check') })}
          ${ui.card({ title: 'Le fil du dossier', body: ui.thread(threadFor(t), { max: 12 }) })}
        </div></div></div>`;
    }
  });
  TR.on('fo.copy', function (d) { ui.copy(d.text, 'Adresse copiée'); });

  /* =====================================================================================
     Portail du formateur
     ===================================================================================== */
  var TABS = [
    { id: 'seances', label: 'Mes séances', short: 'Séances', icon: 'calendar' },
    { id: 'documents', label: 'Mes documents', short: 'Documents', icon: 'documents' },
    { id: 'dispos', label: 'Mes disponibilités', short: 'Dispos', icon: 'clock' },
    { id: 'honoraires', label: 'Mes honoraires', short: 'Honoraires', icon: 'wallet' },
    { id: 'retours', label: 'Retours des apprenants', short: 'Retours', icon: 'star' }
  ];
  function currentTrainer() { return TR.get('trainers', TR.db.ctx.formateurId) || TR.all('trainers')[0]; }
  TR.onInput('fo.as', function (value) { var v = TR.vs(PT); v.open = null; v.off = 0; v.month = null; v.sess = ''; O.ctx.set({ formateurId: value }); });

  function stampNow() { return D.now(); }
  /* Statut d'émargement d'un apprenant : un état par ligne, trois boutons larges (usage au téléphone). */
  function sheet(x, t, portalState) {
    var roster = S.roster(x), att = S.attendanceOf(x.id), n = 0;
    roster.forEach(function (e) { var a = att[e.id]; if (a && (a.status === 'present' || a.status === 'retard')) n++; });
    var locked = !!x.closed, signed = x.trainerSignedAt;
    var buttons = [['present', 'Présent'], ['retard', 'Retard'], ['absent', 'Absent']];
    return h`<div class="fo-sheet">
      <div class="row row--between row--wrap"><div class="strong">Feuille d’émargement</div><div class="small muted">${n} présent${n > 1 ? 's' : ''} sur ${roster.length}${locked ? ' · clôturée' : ''}</div></div>
      ${roster.length ? h`<div class="fo-roster">${roster.map(function (e) {
        var p = TR.get('people', e.personId), a = att[e.id], st = a ? a.status : null;
        return h`<div class="fo-learner"><div class="fo-learner__who">${ui.who(p.name, a && a.signedAt && a.method === 'smartphone' ? 'a signé sur son téléphone à ' + F.time(a.signedAt) : p.jobTitle)}</div>
          <div class="fo-att" role="group" aria-label="Présence de ${p.name}">${buttons.map(function (b) { return h`<button type="button" class="fo-att__btn fo-att__btn--${b[0]}${st === b[0] || (st === 'excuse' && b[0] === 'absent') ? ' is-on' : ''}" aria-pressed="${st === b[0]}" ${locked ? TR.raw('disabled') : ''} data-action="fo.att" data-seance="${x.id}" data-enrol="${e.id}" data-status="${b[0]}">${b[1]}</button>`; })}</div></div>`;
      })}</div>` : ui.empty('Aucun apprenant attendu', 'Aucune inscription active sur cette session.')}
      ${locked ? h`<div class="callout callout--good">${ui.icon('check')}<div>Feuille clôturée${signed ? ', signée par ' + t.firstName + ' ' + F.dateTime(x.trainerSignedAt) : ''}. Elle est archivée dans le dossier de la session.</div></div>` : h`<div class="fo-sheet__foot">
        <div class="row row--wrap">${ui.btn('Tout le monde est présent', 'fo.attAll', { seance: x.id }, { icon: 'check' })}${signed ? h`<span class="pill pill--good">Signée par vous à ${F.time(signed)}</span>` : ui.btn('Signer la feuille', 'fo.signSheet', { seance: x.id }, { icon: 'sign' })}</div>
        ${ui.btn('Clôturer la feuille', 'fo.closeSheet', { seance: x.id }, { tone: 'primary', icon: 'lock', block: true, disabled: !signed, title: signed ? '' : 'Signez la feuille avant de la clôturer' })}
        ${signed ? '' : h`<p class="small muted">Signez la feuille pour pouvoir la clôturer. Les apprenants sans signature seront marqués absents.</p>`}</div>`}</div>`;
  }
  TR.on('fo.att', function (d) {
    var sc = TR.get('seances', d.seance);
    if (sc.closed) return ui.toast('Feuille clôturée', { tone: 'bad', text: 'Elle ne peut plus être modifiée.' });
    var cur = TR.get('attendance', d.seance + ':' + d.enrol);
    O.attendance.set(d.seance, d.enrol, d.status, cur && cur.signedAt && cur.method === 'smartphone' && cur.status === d.status ? cur.method : 'manuel');
  });
  TR.on('fo.attAll', function (d) {
    var sc = TR.get('seances', d.seance), att = S.attendanceOf(d.seance), k = 0;
    S.roster(sc).forEach(function (e) { var a = att[e.id]; if (!a || (a.status !== 'present' && a.status !== 'retard')) { O.attendance.set(d.seance, e.id, 'present', 'manuel'); k++; } });
    ui.toast(k ? 'Présences enregistrées' : 'Rien à modifier', { tone: 'good', text: k ? F.plural(k, 'apprenant marqué présent', 'apprenants marqués présents') + '.' : 'Tous les apprenants sont déjà présents.' });
  });
  TR.on('fo.signSheet', function (d) {
    var sc = TR.get('seances', d.seance), t = currentTrainer();
    TR.update('seances', d.seance, { trainerSignedAt: stampNow(), trainerSignedBy: t.name });
    O.log('Scolarité', 'Feuille d’émargement signée par le formateur : ' + sc.title, { sessionId: sc.sessionId }, { detail: t.name });
    ui.toast('Feuille signée', { tone: 'good', text: 'Vous pouvez maintenant la clôturer.' });
  });
  TR.on('fo.closeSheet', function (d) {
    var sc = TR.get('seances', d.seance);
    if (!sc.trainerSignedAt) return ui.toast('Signez d’abord la feuille', { tone: 'bad' });
    var roster = S.roster(sc), att = S.attendanceOf(sc.id), missing = roster.filter(function (e) { return !att[e.id]; }).length;
    ui.confirm({
      title: 'Clôturer la feuille d’émargement ?', okLabel: 'Clôturer la feuille',
      text: (missing ? F.plural(missing, 'apprenant n’a pas signé', 'apprenants n’ont pas signé') + ' : ' + (missing > 1 ? 'ils seront marqués absents' : 'il sera marqué absent') + '. ' : '') + 'Une fois clôturée, la feuille est verrouillée, les absences sont signalées aux financeurs et la séance compte dans vos honoraires.',
      onOk: function () { O.seance.close(d.seance); ui.toast('Feuille clôturée', { tone: 'good', text: sc.title }); }
    });
  });

  function seanceCard(x, t, open, T) {
    var s = TR.get('sessions', x.sessionId), roster = S.roster(x).length, isToday = x.date === T, due = x.date <= T && !x.closed;
    var room = TR.get('rooms', x.roomId), place = !room ? '—' : room.virtual ? room.name : room.external ? 'Lieu extérieur' : room.name + ', ' + S.name('sites', s.siteId);
    return h`<article class="fo-sc${due ? ' is-due' : ''}">
      <div class="fo-sc__head"><div class="fo-sc__when"><span>${isToday ? 'Aujourd’hui' : F.date(x.date, 'jour')}</span><b>${hm(x.start)}</b><small>${hm(x.end)}</small></div>
        <div class="fo-sc__main"><div class="strong">${x.title}</div><div class="small muted">${sessionTitle(s)}</div>
          <div class="fo-sc__meta"><span>${ui.icon(x.mode === 'distanciel' ? 'video' : 'pin')}${place}</span><span>${ui.icon('user')}${F.plural(roster, 'apprenant')}</span><span>${ui.icon('clock')}${slotLabel(x)}, ${F.hours(x.hours)}</span></div></div>
        <div class="fo-sc__side">${x.closed ? ui.pill('Clôturée', 'good') : due ? ui.pill('À émarger', 'warn') : ui.pill(F.rel(x.date), 'neutral')}${due ? ui.btn(open ? 'Masquer la feuille' : 'Ouvrir la feuille', 'vs', { page: PT, key: 'open', value: open ? '' : x.id }, { sm: true, tone: open ? null : 'primary', icon: 'presences' }) : ''}</div></div>
      ${due && open ? sheet(x, t) : ''}</article>`;
  }
  function pSeances(t, v) {
    var T = today(), all = seancesOf(t.id), todayList = all.filter(function (x) { return x.date === T; });
    var due = all.filter(function (x) { return x.date <= T && !x.closed; }), up = all.filter(function (x) { return x.date > T; }), done = all.filter(function (x) { return x.closed; }).reverse().slice(0, 5);
    var open = v.open == null ? (due[0] ? due[0].id : '') : v.open;
    var nextDay = up[0] ? up[0].date : null;
    var dueIds = {}; due.forEach(function (x) { dueIds[x.id] = 1; });
    var todayOnly = todayList.filter(function (x) { return !dueIds[x.id]; });
    return h`<div class="stack">
      <div class="fo-hero"><div class="fo-hero__date">${F.date(T, 'long')}</div><h1>Bonjour ${t.firstName}</h1>
        <p>${todayList.length ? F.plural(todayList.length, 'séance') + ' aujourd’hui' : 'Pas de séance aujourd’hui'}${due.length ? ', ' + F.plural(due.length, 'feuille d’émargement') + ' à signer et clôturer' : ''}.${!todayList.length && nextDay ? ' Prochaine séance ' + F.rel(nextDay) + '.' : ''}</p></div>
      ${due.length ? h`<section class="stack stack--sm"><h2 class="fo-h">À émarger</h2>${due.map(function (x) { return seanceCard(x, t, open === x.id, T); })}</section>` : ''}
      ${todayOnly.length ? h`<section class="stack stack--sm"><h2 class="fo-h">Aujourd’hui</h2>${todayOnly.map(function (x) { return seanceCard(x, t, false, T); })}</section>` : ''}
      <section class="stack stack--sm"><h2 class="fo-h">À venir</h2>${up.length ? up.slice(0, v.more ? 30 : 6).map(function (x) { return seanceCard(x, t, false, T); }) : ui.card({ body: ui.empty('Aucune séance à venir', 'Votre prochain créneau apparaîtra ici dès que le planning sera établi.') })}${up.length > 6 && !v.more ? ui.btn('Voir les ' + (Math.min(up.length, 30) - 6) + ' séances suivantes', 'vs', { page: PT, key: 'more', value: '1' }, { block: true }) : ''}</section>
      ${done.length ? h`<section class="stack stack--sm"><h2 class="fo-h">Récemment animées</h2>${ui.card({ flush: true, body: h`<div class="list">${done.map(function (x) { var s = TR.get('sessions', x.sessionId); return h`<div class="list__item"><div class="list__main"><div class="list__title">${x.title}</div><div class="list__sub">${F.date(x.date, 'long')} · ${slotLabel(x).toLowerCase()} · ${S.name('programmes', s.programmeId)}</div></div>${ui.pill('Clôturée', 'good')}</div>`; })}</div>` })}</section>` : ''}
    </div>`;
  }

  function pDocuments(t) {
    var c = compliance(t), sess = sessionsOf(t.id).filter(function (s) { return s.status !== 'terminee' && s.status !== 'annulee'; });
    sess = TR.sortBy(sess, function (s) { return s.start; });
    return h`<div class="stack">
      ${ui.callout(c.complete ? 'Votre dossier est complet : vous pouvez intervenir sans autre démarche.' : h`<strong>Votre dossier n’est pas complet.</strong> ${c.issues.map(function (i) { return i.short; }).join(', ')}.`, c.complete ? 'good' : 'warn', c.complete ? 'check' : 'alert')}
      ${ui.card({ title: 'Mon dossier administratif', body: h`<div class="fo-comps">${c.items.map(function (it) { return complianceRow(t, it, true); })}</div>` })}
      ${ui.card({ title: 'Fiches programme de mes sessions', sub: F.plural(sess.length, 'session'), flush: true, body: sess.length ? h`<div class="list">${sess.map(function (s) {
        var p = TR.get('programmes', s.programmeId), n = seancesOf(t.id).filter(function (x) { return x.sessionId === s.id && x.date >= today(); }).length;
        return h`<div class="list__item"><div class="list__main"><div class="list__title">${p.title}</div><div class="list__sub" style="white-space:normal">${s.label} · ${S.name('sites', s.siteId)} · ${F.range(s.start, s.end)} · ${F.plural(n, 'séance')} à venir pour vous</div></div>${ui.btn('Fiche programme', 'fo.prog', { id: p.id, session: s.id }, { sm: true, icon: 'documents' })}</div>`;
      })}</div>` : ui.empty('Aucune session en cours', 'Les fiches programme de vos prochaines sessions apparaîtront ici.') })}</div>`;
  }
  TR.on('fo.prog', function (d) {
    var p = TR.get('programmes', d.id), s = TR.get('sessions', d.session), t = currentTrainer(), mine = seancesOf(t.id).filter(function (x) { return x.sessionId === d.session; });
    var titles = TR.uniq(mine.map(function (x) { return x.title; }));
    ui.modal({
      title: 'Fiche programme — ' + p.title, size: 'lg',
      body: h`<div class="stack">${ui.dl([['Niveau', p.level], ['Durée', p.durationDays + ' jours, ' + F.hours(p.durationHours)], ['Modalité', p.modality], ['Public', p.audience], ['Prérequis', p.prerequisites], ['Session', s ? s.label + ', ' + F.range(s.start, s.end) : null]])}
        <div><div class="strong" style="margin-bottom:6px">Objectifs</div><ul class="fo-ul">${(p.objectives || []).map(function (o) { return h`<li>${o}</li>`; })}</ul></div>
        <div><div class="strong" style="margin-bottom:6px">Modules</div><ul class="fo-ul">${(p.modules || []).map(function (m) { return h`<li>${m}${titles.indexOf(m) !== -1 ? h` ${ui.pill('Vous intervenez', 'accent')}` : ''}</li>`; })}</ul></div>
        <p class="small muted">${F.plural(mine.length, 'demi-journée')} vous ${mine.length > 1 ? 'sont confiées' : 'est confiée'} sur cette session.</p></div>`,
      foot: ui.btn('Fermer', 'modal.close', null, { tone: 'primary' })
    });
  });

  function pDispos(t) {
    return h`<div class="stack">${ui.card({ title: 'Mes disponibilités', sub: 'quatre semaines', body: availGrid(t, PT) })}${ui.callout('Vos indisponibilités sont transmises au planning : l’équipe ne vous programmera pas sur ces jours.', null, 'info')}</div>`;
  }
  function pHonoraires(t) { return ui.card({ title: 'Mes honoraires', sub: 'demi-journées animées, feuille clôturée', body: honorairesBody(t, PT) }); }
  function pRetours(t, v) {
    var sess = sessionsOf(t.id).filter(function (s) { return S.inScope(s); });
    return h`<div class="stack"><div class="filters">${ui.filter(PT, 'sess', sess.map(function (s) { return { id: s.id, label: sessionTitle(s) }; }), v.sess, 'Toutes mes sessions')}</div>${ratingsCardFiltered(t, v.sess)}</div>`;
  }
  function ratingsCardFiltered(t, sessionId) {
    if (!sessionId) return ratingsCard(t, true);
    var sat = S.satisfaction({ sessionId: sessionId });
    if (!sat.n) return ui.card({ title: 'Évaluations des apprenants', body: ui.empty('Pas encore d’évaluation', 'Aucun apprenant de cette session n’a encore répondu au questionnaire.') });
    var q = R.evalQuestions.map(function (e) { var a = TR.avg(sat.rows, function (r) { return r.scores[e.id]; }); return { label: e.label, value: a, display: F.dec(a) + ' / 5' }; });
    var comments = TR.sortBy(sat.rows.filter(function (r) { return r.comment; }), function (r) { return r.at; }, true);
    return ui.card({ title: 'Évaluations de la session', sub: F.plural(sat.n, 'réponse'), body: h`<div class="stack"><div class="row"><div class="fo-score">${F.dec(sat.avg)}<small>/ 5</small></div><div>${ui.stars(sat.avg)}<div class="small muted">NPS ${sat.nps != null ? (sat.nps > 0 ? '+' : '') + sat.nps : '—'}</div></div></div>${ui.bars(q, { max: 5 })}
      ${comments.length ? h`<div class="divider"></div><div class="fo-quotes">${comments.map(function (r) { return h`<figure class="fo-quote"><blockquote>« ${r.comment} »</blockquote><figcaption>${ui.stars(r.avg)} <span class="small muted">${F.date(r.at, 'moyen')}</span></figcaption></figure>`; })}</div>` : ui.empty('Aucun commentaire', 'Les apprenants n’ont pas laissé de remarque écrite.')}</div>` });
  }

  TR.route(PT, {
    title: 'Portail formateur', space: 'formateur',
    render: function () {
      var t = currentTrainer(), v = TR.vs(PT, { tab: 'seances', open: null, off: 0, month: null, sess: '', more: '' }), T = today(), c = compliance(t);
      var due = seancesOf(t.id).filter(function (x) { return x.date <= T && !x.closed; }).length, docs = c.issues.length;
      var counts = { seances: due, documents: docs };
      var body = v.tab === 'documents' ? pDocuments(t) : v.tab === 'dispos' ? pDispos(t) : v.tab === 'honoraires' ? pHonoraires(t) : v.tab === 'retours' ? pRetours(t, v) : pSeances(t, v);
      return h`<div class="fo-portal">
        <div class="fo-top"><div class="fo-brand"><span class="fo-brand__mark" data-i18n-skip>${TR.db.settings.tenantShort || 'T'}</span><div class="fo-brand__txt"><strong>Portail formateur</strong><span>${TR.db.settings.tenantName}</span></div></div>
          <label class="fo-demo"><span>Voir le portail de…</span><select class="select" data-input="fo.as" aria-label="Voir le portail de">${TR.sortBy(TR.all('trainers'), function (x) { return TR.norm(x.lastName); }).map(function (x) { return h`<option value="${x.id}" ${x.id === t.id ? TR.raw('selected') : ''}>${x.name} — ${x.status}</option>`; })}</select></label></div>
        <nav class="fo-nav" role="tablist" aria-label="Sections du portail">${TABS.map(function (b) { return h`<button type="button" role="tab" aria-selected="${b.id === v.tab}" class="${b.id === v.tab ? 'is-active' : ''}" data-action="vs" data-page="${PT}" data-key="tab" data-value="${b.id}">${ui.icon(b.icon)}<span class="fo-nav__long">${b.label}</span><span class="fo-nav__short">${b.short}</span>${counts[b.id] ? h`<span class="fo-nav__count">${counts[b.id]}</span>` : ''}</button>`; })}</nav>
        <div class="fo-body">${body}</div></div>`;
    }
  });
})();
