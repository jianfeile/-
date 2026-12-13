/* Écran « Pilotage » : ce que la direction regarde le matin. Tout vient de TR.sel, rien n'est calculé ici. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel;

  function dayCard() {
    var day = S.focusDay(), list = S.seancesOn(day), T = D.today(), conflicts = S.conflictIds(day, day);
    var bySession = TR.groupBy(list, function (x) { return x.sessionId; });
    var rows = Object.keys(bySession).map(function (sid) {
      var l = bySession[sid], s = TR.get('sessions', sid), first = l[0], roster = S.roster(first), att = S.attendanceOf(first.id), signed = Object.keys(att).filter(function (k) { return att[k].signedAt; }).length;
      var conflict = l.some(function (x) { return conflicts[x.id]; });
      return h`<div class="list__item" data-action="nav" data-page="emargement" data-id="${first.id}"><div class="list__main"><div class="list__title">${S.sessionLabel(s)}</div><div class="list__sub">${first.title} · ${S.name('trainers', first.trainerId)} · ${S.roomLabel(first.roomId)}${l.length > 1 ? ' · journée entière' : ' · ' + R.slots[first.slot].label.toLowerCase()}</div></div>${conflict ? ui.pill('Conflit', 'bad') : ''}<span class="small muted nowrap">${day === T ? signed + ' / ' + roster.length + ' signatures' : F.plural(roster.length, 'attendu')}</span>${ui.chip(TR.get('sites', s.siteId).name)}</div>`;
    });
    return ui.card({
      title: day === T ? 'Aujourd’hui en formation' : 'Prochaine journée de formation', sub: F.date(day, 'long'), flush: true,
      actions: ui.linkBtn('Planning', 'planning', null, { sm: true, tone: 'ghost' }),
      body: rows.length ? h`<div class="list">${rows}</div>` : ui.empty('Aucune séance planifiée', 'Le planning des prochains jours est vide sur ce périmètre.')
    });
  }

  function alertsCard() {
    var alerts = S.alerts();
    return ui.card({
      title: 'À traiter', sub: alerts.length ? F.plural(alerts.length, 'alerte') : null, flush: true,
      body: alerts.length ? h`<div class="list">${alerts.map(function (a) {
        return h`<div class="list__item" data-action="nav" data-page="${a.page}" ${a.id ? TR.raw('data-id="' + TR.esc(a.id) + '"') : ''}><span class="pill pill--${a.tone}" aria-hidden="true" style="padding:2px 5px"></span><div class="list__main"><div class="list__title" style="white-space:normal">${a.text}</div><div class="list__sub">${a.detail}</div></div>${ui.sys(a.system)}</div>`;
      })}</div>` : ui.empty('Rien à signaler', 'Aucun conflit, aucun retard, aucun dossier bloquant.')
    });
  }

  function revenueCard() {
    var m = S.monthly(5, 3), cur = S.cur(), max = Math.max.apply(null, m.map(function (x) { return Math.max(x.invoiced + x.planned, x.paid); }).concat([1]));
    return ui.card({
      title: 'Facturation et encaissements', sub: 'par mois, ' + (cur === 'XOF' ? 'en francs CFA' : 'en euros'),
      body: h`<div class="cols-chart" style="height:170px">${m.map(function (x) {
        var tot = x.invoiced + x.planned;
        return h`<div class="cols-chart__col" title="${x.label} : facturé ${F.money(x.invoiced, cur)}, encaissé ${F.money(x.paid, cur)}${x.planned ? ', prévu ' + F.money(x.planned, cur) : ''}"><span class="cols-chart__v">${tot ? F.kmoney(tot, cur).replace(' F CFA', '') : ''}</span><div style="display:flex;gap:3px;align-items:flex-end;height:${((Math.max(tot, x.paid) / max) * 100).toFixed(1)}%;width:100%;justify-content:center;min-height:2px"><span style="width:42%;max-width:20px;display:flex;flex-direction:column;justify-content:flex-end;height:${Math.max(tot, x.paid) ? ((tot / Math.max(tot, x.paid)) * 100).toFixed(1) : 0}%"><span style="flex:${x.planned || 0.0001};background:repeating-linear-gradient(135deg,var(--accent-soft),var(--accent-soft) 3px,#cfd8ff 3px,#cfd8ff 6px);border-radius:3px 3px 0 0"></span><span style="flex:${x.invoiced || 0.0001};background:var(--accent);${x.planned ? '' : 'border-radius:3px 3px 0 0'}"></span></span><span style="width:42%;max-width:20px;background:var(--good);border-radius:3px 3px 0 0;height:${Math.max(tot, x.paid) ? ((x.paid / Math.max(tot, x.paid)) * 100).toFixed(1) : 0}%"></span></div><span class="cols-chart__x" style="${x.current ? 'font-weight:700;color:var(--text)' : ''}">${x.label}</span></div>`;
      })}</div><div class="legend" style="margin-top:10px"><span><i></i>Facturé</span><span><i style="background:#cfd8ff"></i>Échéances prévues</span><span><i style="background:var(--good)"></i>Encaissé</span></div>`
    });
  }

  function fillCard() {
    var T = D.today(), list = TR.where('sessions', function (s) { return S.inScope(s) && (s.status === 'planifiee' || s.status === 'confirmee') && s.start >= T; });
    list = TR.sortBy(list, function (s) { return s.start; }).slice(0, 8);
    return ui.card({
      title: 'Remplissage des prochaines sessions', flush: true, actions: ui.linkBtn('Toutes les sessions', 'sessions', null, { sm: true, tone: 'ghost' }),
      body: ui.table({
        rows: list, compact: true, rowAction: function (s) { return { page: 'session', id: s.id }; },
        cols: [
          { label: 'Session', cell: function (s) { return h`<div class="strong">${S.name('programmes', s.programmeId)}</div><div class="sub">${s.id} · ${TR.get('sites', s.siteId).name} · ${F.rel(s.start)}</div>`; } },
          { label: 'Places', cell: function (s) { var i = S.sessionInfo(s); return ui.meter(i.seats, s.capacity, i.seats + ' / ' + s.capacity, i.atRisk ? 'bad' : i.fill >= 0.85 ? 'good' : i.seats < s.minSize ? 'warn' : null); } },
          { label: 'État', cls: 'tight', cell: function (s) { var i = S.sessionInfo(s); return i.atRisk ? ui.pill('Sous le seuil', 'bad') : ui.status('session', s.status); } }
        ]
      })
    });
  }

  function pipelineCard() {
    var p = S.pipeline(), cur = S.cur();
    return ui.card({
      title: 'Pipeline commercial', sub: F.plural(p.open, 'opportunité ouverte', 'opportunités ouvertes'), actions: ui.linkBtn('Ouvrir', 'pipeline', null, { sm: true, tone: 'ghost' }),
      body: ui.bars(R.oppOpenStages.map(function (id) { var b = p.by[id]; return { label: b.stage.label, value: b.amount, display: F.kmoney(b.amount, cur), tone: id === 'negociation' ? 'thread' : null }; }))
    });
  }

  function sitesCard() {
    if (S.siteId() !== 'all') return '';
    var rows = TR.all('sites').map(function (site) {
      var sessions = TR.where('sessions', function (s) { return s.siteId === site.id && (s.status === 'en_cours' || s.status === 'confirmee' || s.status === 'planifiee'); });
      var learners = TR.count('enrolments', function (e) { return e.siteId === site.id && (e.status === 'en_formation' || e.status === 'inscrit'); });
      var inv = TR.where('invoices', function (i) { return i.siteId === site.id && i.status !== 'prevue' && i.status !== 'annulee'; });
      var cur = site.entityId === 'CI' ? 'XOF' : 'EUR';
      return { site: site, sessions: sessions.length, learners: learners, invoiced: TR.sum(inv, function (i) { return i.total; }), cur: cur, due: TR.sum(inv, function (i) { return S.due(i); }) };
    });
    return ui.card({
      title: 'Par site', sub: 'chaque entité dans sa devise', flush: true,
      body: ui.table({
        rows: rows, compact: true,
        cols: [
          { label: 'Site', cell: function (r) { return h`<span class="strong">${r.site.label}</span><div class="sub">${r.site.country}</div>`; } },
          { label: 'Sessions actives', cls: 'right', cell: function (r) { return r.sessions; } },
          { label: 'Apprenants', cls: 'right', cell: function (r) { return r.learners; } },
          { label: 'Facturé', cls: 'right', cell: function (r) { return ui.money(r.invoiced, r.cur); } },
          { label: 'Reste à encaisser', cls: 'right', cell: function (r) { return ui.money(r.due, r.cur); } }
        ]
      })
    });
  }

  TR.route('cockpit', {
    title: 'Pilotage', space: 'bo', nav: { group: 'Pilotage', label: 'Pilotage', icon: 'cockpit', order: 1 },
    render: function () {
      var fin = S.finance(), cur = S.cur(), pipe = S.pipeline(), sat = S.satisfaction({}), att = S.attendanceStats({}), q = S.qualiopiScore();
      var learners = TR.count('enrolments', function (e) { return S.inScope(e) && (e.status === 'en_formation' || e.status === 'inscrit'); });
      var running = TR.count('sessions', function (s) { return S.inScope(s) && s.status === 'en_cours'; });
      var pending = TR.count('enrolments', function (e) { return S.inScope(e) && (R.pendingStatuses.indexOf(e.status) !== -1 || e.status === 'admis'); });
      return h`${ui.pageHead({
        eyebrow: F.date(D.today(), 'long'), title: 'Pilotage',
        sub: 'Du premier contact au diplôme sur un seul écran : commercial, scolarité, qualité et finance partagent les mêmes données.',
        actions: h`${ui.btn('Parcours de démonstration', 'demo.guide', null, { icon: 'play' })}${ui.linkBtn('Nouvelle demande', 'pipeline', null, { tone: 'primary', icon: 'plus' })}`
      })}
      <div class="stack">
        ${ui.kpis([
          { label: 'Facturé depuis le 1er janvier', value: F.kmoney(fin.yearInvoiced, cur), sub: F.kmoney(fin.plannedNext30, cur) + ' d’échéances à émettre sous 30 jours', page: 'facturation' },
          { label: 'Reste à encaisser', value: F.kmoney(fin.outstanding, cur), sub: fin.overdueCount ? F.kmoney(fin.overdue, cur) + ' en retard (' + fin.overdueCount + ')' : 'aucun retard', tone: fin.overdue > fin.outstanding * 0.3 ? 'warn' : null, page: 'facturation' },
          { label: 'Pipeline pondéré', value: F.kmoney(pipe.weighted, cur), sub: 'taux de transformation ' + F.pct(pipe.winRate) + ' sur 90 jours', page: 'pipeline' },
          { label: 'Apprenants en parcours', value: F.num(learners), sub: F.plural(running, 'session') + ' en cours · ' + pending + ' dossiers à finaliser', page: 'inscriptions' },
          { label: 'Satisfaction', value: sat.avg ? F.dec(sat.avg) : '—', unit: '/ 5', sub: 'recommandation nette ' + (sat.nps != null ? (sat.nps > 0 ? '+' : '') + sat.nps : '—') + ' · ' + F.num(sat.n) + ' réponses', tone: sat.avg >= 4 ? 'good' : 'warn', page: 'evaluations' },
          { label: 'Assiduité', value: F.pct(att.rate), sub: 'émargement numérique par demi-journée', page: 'presences' },
          { label: 'Conformité Qualiopi', value: q.conforme + ' / ' + q.total, sub: q.ecart ? F.plural(q.ecart, 'écart') + ' à corriger' : q.surveiller ? F.plural(q.surveiller, 'indicateur') + ' à surveiller' : 'tous les indicateurs conformes', tone: q.ecart ? 'bad' : q.surveiller ? 'warn' : 'good', page: 'qualite' }
        ])}
        <div class="grid grid--main"><div class="stack">${dayCard()}${revenueCard()}${fillCard()}</div><div class="stack">${alertsCard()}${pipelineCard()}${ui.card({ title: 'Activité récente', sub: 'le fil', cls: 'card--thread', body: ui.thread(S.recent(8)) })}</div></div>
        ${sitesCard()}
      </div>`;
    }
  });
})();
