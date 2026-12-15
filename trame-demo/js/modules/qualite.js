/* Qualité : évaluations de satisfaction, certifications et conformité Qualiopi en continu.
   Tout ce qui se calcule vient de TR.sel ; les écritures passent par TR.ops. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  /* ---------- Aides communes ---------- */
  function sessOf(id) { return TR.get('sessions', id); }
  function inScopeSession(id) { var s = sessOf(id); return !!s && S.inScope(s); }
  function isCertifying(p) { return !!p && (p.family === 'Diplômant' || p.family === 'Certifiant' || !!p.vae); }
  function isRegistered(p) { return !!p && /RNCP/.test(p.level || ''); }
  function lk(page, id, label) { return TR.routes[page] ? ui.link(page, id, label) : label; }
  function staffName(id) { var s = TR.get('staff', id); return s ? s.name : '—'; }
  function siteName(id) { var s = TR.get('sites', id); return s ? s.name : ''; }
  function tone(avg) { return avg == null ? '' : avg >= 4 ? 'good' : avg >= 3 ? 'warn' : 'bad'; }
  function scoreCell(avg) {
    if (avg == null) return h`<span class="faint">—</span>`;
    return h`<span class="ql-score">${ui.stars(avg)}<span class="num ql-tone-${tone(avg)}">${F.dec(avg)}</span></span>`;
  }
  function npsText(n) { return n == null ? '—' : (n > 0 ? '+' : '') + n; }
  function sortKey(e) { return e.at.length === 10 ? e.at + 'T00:00' : e.at; }
  function noRoute(title, text) { return h`${ui.pageHead({ title: title })}${ui.empty(title, text)}`; }
  function scrollTo(id) { setTimeout(function () { var el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'auto', block: 'start' }); }, 60); }

  /* =====================================================================================
     ÉVALUATIONS
     ===================================================================================== */
  var KINDS = { chaud: 'À chaud', froid: 'À froid', inter: 'Intermédiaire' };
  function kindKey(f) { return /^Bilan/.test(f.title) ? 'inter' : f.kind; }
  var FORM_ST = { clos: ['Clos', 'neutral'], envoye: ['En cours', 'info'], planifie: ['Planifié', 'accent'] };
  function formPill(f) { var m = FORM_ST[f.status] || [f.status, 'neutral']; return ui.pill(m[0], m[1]); }

  /* Index unique : réponses par questionnaire, intervenants par session (via les séances). */
  function evalModel() {
    var forms = TR.all('evalForms').filter(function (f) { return inScopeSession(f.sessionId); });
    var byForm = {}, trainersOf = {};
    TR.all('evalResponses').forEach(function (r) { (byForm[r.formId] = byForm[r.formId] || []).push(r); });
    TR.all('seances').forEach(function (x) { var t = trainersOf[x.sessionId] = trainersOf[x.sessionId] || []; if (t.indexOf(x.trainerId) === -1) t.push(x.trainerId); });
    var rows = forms.map(function (f) {
      var list = byForm[f.id] || [], rr = S.responseRate(f.id), s = sessOf(f.sessionId);
      return { f: f, s: s, p: TR.get('programmes', s.programmeId), list: list, n: list.length, expected: rr.expected, rate: rr.rate, avg: TR.avg(list, function (r) { return r.avg; }) };
    });
    rows = TR.sortBy(rows, function (r) { return r.f.sentAt + r.f.id; }, true);
    var sat = S.satisfaction({}), closed = rows.filter(function (r) { return r.f.status === 'clos'; });
    var exp = TR.sum(closed, function (r) { return r.expected; });
    var open = rows.filter(function (r) { return r.f.status === 'envoye'; });
    return {
      rows: rows, sat: sat, trainersOf: trainersOf,
      rate: exp ? TR.sum(closed, function (r) { return r.n; }) / exp : null,
      open: open, missing: TR.sum(open, function (r) { return Math.max(0, r.expected - r.n); }),
      perCrit: R.evalQuestions.map(function (q) { return { q: q, avg: TR.avg(sat.rows, function (r) { return r.scores[q.id] || 0; }) }; })
    };
  }

  function ranking(m, kind) {
    var map = {};
    m.sat.rows.forEach(function (r) {
      var s = sessOf(r.sessionId), keys = kind === 'prog' ? [s.programmeId] : (m.trainersOf[s.id] || []);
      keys.forEach(function (k) {
        var x = map[k] || (map[k] = { id: k, n: 0, sum: 0, prom: 0, det: 0 });
        x.n++; x.sum += r.avg;
        if (r.nps >= 9) x.prom++; else if (r.nps <= 6) x.det++;
      });
    });
    return TR.sortBy(Object.keys(map).map(function (k) { var x = map[k]; x.avg = x.sum / x.n; x.nps = Math.round(((x.prom - x.det) / x.n) * 100); return x; }), function (x) { return x.avg * 1000 + x.n; }, true);
  }

  function criteriaCard(m) {
    var low = TR.sortBy(m.perCrit.filter(function (c) { return c.avg != null; }), function (c) { return c.avg; })[0];
    return ui.card({
      title: 'Satisfaction par critère', sub: F.plural(m.sat.n, 'réponse'),
      body: m.sat.n ? h`${ui.bars(m.perCrit.map(function (c) { return { label: c.q.label, value: c.avg || 0, display: F.dec(c.avg) + ' / 5', tone: c.avg >= 4 ? 'good' : '' }; }), { max: 5 })}
        ${low ? h`<p class="small muted" style="margin-top:12px">Critère le moins bien noté : <strong>${low.q.label}</strong> (${F.dec(low.avg)} sur 5). Les barres vertes dépassent 4 sur 5.</p>` : ''}` : ui.empty('Aucune réponse sur ce périmètre')
    });
  }

  function rankingCard(m, vs) {
    var list = ranking(m, vs.rank);
    return ui.card({
      title: 'Classement', cls: 'ql-card', sub: vs.rank === 'prog' ? 'par programme' : 'par intervenant', flush: true,
      actions: ui.seg('evaluations', 'rank', [{ id: 'prog', label: 'Programmes' }, { id: 'int', label: 'Intervenants' }], vs.rank),
      body: list.length ? h`<div class="ql-scroll">${ui.table({
        compact: true, max: 60, rows: list,
        cols: [
          { label: '#', cls: 'tight num', cell: function (x) { return list.indexOf(x) + 1; } },
          { label: vs.rank === 'prog' ? 'Programme' : 'Intervenant', cell: function (x) {
            if (vs.rank === 'prog') { var p = TR.get('programmes', x.id); return h`<span class="strong">${p ? p.title : x.id}</span>`; }
            var t = TR.get('trainers', x.id); return h`<span class="strong">${t ? t.name : x.id}</span>`;
          } },
          { label: 'Réponses', cls: 'right num', cell: function (x) { return x.n; } },
          { label: 'Note', cls: 'right', cell: function (x) { return scoreCell(x.avg); } },
          { label: 'Recomm.', cls: 'right num', cell: function (x) { return npsText(x.nps); } }
        ]
      })}</div>` : ui.empty('Aucune réponse', 'Le classement apparaît dès les premières évaluations.'),
      foot: h`<span class="small muted">${vs.rank === 'prog' ? 'Moyenne des évaluations de toutes les sessions du programme.' : 'Note de la session attribuée à chaque intervenant qui y a animé au moins une séance.'}</span>`
    });
  }

  function commentsCard(m, vs) {
    var rows = TR.sortBy(m.sat.rows.filter(function (r) { return r.comment && (vs.cm !== 'bas' || r.avg < 3); }), function (r) { return r.at + r.id; }, true);
    var lowN = m.sat.rows.filter(function (r) { return r.comment && r.avg < 3; }).length;
    return ui.card({
      title: 'Commentaires récents', cls: 'ql-card', sub: lowN ? F.plural(lowN, 'défavorable') : null, flush: true,
      actions: ui.seg('evaluations', 'cm', [{ id: 'tous', label: 'Tous' }, { id: 'bas', label: 'Défavorables' }], vs.cm),
      body: rows.length ? h`<div class="ql-comments">${rows.slice(0, 7).map(function (r) {
        var s = sessOf(r.sessionId), p = TR.get('programmes', s.programmeId), e = TR.get('enrolments', r.enrolmentId), low = r.avg < 3;
        return h`<button type="button" class="ql-comment${low ? ' ql-comment--low' : ''}" data-action="nav" data-page="evaluation" data-id="${r.formId}">
          <div class="ql-comment__meta">${ui.stars(r.avg)}<span class="num strong ql-tone-${tone(r.avg)}">${F.dec(r.avg)}</span>${low ? ui.pill('À traiter', 'bad') : ''}<span>${F.date(r.at, 'court')}</span></div>
          <div class="ql-comment__text">« ${r.comment} »</div>
          <div class="ql-comment__where">${e ? S.name('people', e.personId) + ' · ' : ''}${p ? p.title : ''} — ${s.label}</div></button>`;
      })}</div>` : ui.empty('Aucun commentaire', vs.cm === 'bas' ? 'Aucune évaluation défavorable commentée sur ce périmètre.' : 'Les commentaires libres des apprenants apparaissent ici.')
    });
  }

  function formsCard(m, vs) {
    var rows = m.rows.filter(function (r) {
      if (vs.kind && kindKey(r.f) !== vs.kind) return false;
      if (vs.status && r.f.status !== vs.status) return false;
      return !vs.q || TR.match(r.p.title + ' ' + r.s.label + ' ' + r.s.id + ' ' + r.f.title, vs.q);
    });
    return ui.card({
      title: 'Questionnaires', cls: 'ql-card', sub: F.plural(rows.length, 'questionnaire') + (rows.length !== m.rows.length ? ' sur ' + m.rows.length : ''), flush: true,
      body: h`<div class="filters" style="padding:12px 16px 0">${ui.search('evaluations', 'q', vs.q, 'Programme, session…')}
        ${ui.filter('evaluations', 'kind', [{ id: 'chaud', label: 'À chaud' }, { id: 'froid', label: 'À froid' }, { id: 'inter', label: 'Intermédiaire' }], vs.kind, 'Tous les types')}
        ${ui.filter('evaluations', 'status', [{ id: 'envoye', label: 'En cours' }, { id: 'clos', label: 'Clos' }, { id: 'planifie', label: 'Planifiés' }], vs.status, 'Tous les états')}</div>
        ${ui.table({
          rows: rows, max: 60, rowAction: function (r) { return { page: 'evaluation', id: r.f.id }; },
          empty: ui.empty('Aucun questionnaire', 'Modifiez les filtres pour élargir la recherche.'),
          cols: [
            { label: 'Session', cell: function (r) { return h`<div class="strong">${r.p.title}</div><div class="ql-sub">${r.s.label} · ${siteName(r.s.siteId)} · <span class="mono">${r.s.id}</span></div>`; } },
            { label: 'Type', cell: function (r) { return h`${ui.pill(KINDS[kindKey(r.f)], kindKey(r.f) === 'froid' ? 'info' : 'neutral')}`; } },
            { label: 'Envoyé', cls: 'nowrap', cell: function (r) { return F.date(r.f.sentAt, 'court'); } },
            { label: 'Échéance', cls: 'nowrap', cell: function (r) { return h`${F.date(r.f.dueAt, 'court')}${r.f.status === 'envoye' ? h`<div class="ql-sub">${F.rel(r.f.dueAt)}</div>` : ''}`; } },
            { label: 'Réponses', cell: function (r) { return r.f.status === 'planifie' ? h`<span class="faint">${F.plural(r.expected, 'attendue')}</span>` : ui.meter(r.n, Math.max(r.expected, 1), r.n + ' / ' + r.expected, r.rate != null && r.rate < 0.5 ? 'warn' : 'good'); } },
            { label: 'Moyenne', cls: 'right', cell: function (r) { return scoreCell(r.avg); } },
            { label: 'État', cell: function (r) { return formPill(r.f); } }
          ]
        })}`
    });
  }

  function renderEvaluations() {
    var vs = TR.vs('evaluations', { kind: '', status: '', q: '', rank: 'prog', cm: 'tous' });
    var m = evalModel(), s = m.sat;
    return h`${ui.pageHead({ eyebrow: 'Qualité', title: 'Évaluations', sub: 'Satisfaction à chaud, à froid et en cours de parcours : le recueil des appréciations (indicateur 30) et leur prise en compte (indicateur 32).', actions: ui.linkBtn('Conformité Qualiopi', 'qualite', null, { icon: 'qualite' }) })}
      ${ui.kpis([
        { label: 'Satisfaction moyenne', value: s.avg != null ? F.dec(s.avg) : '—', unit: ' / 5', sub: F.plural(s.n, 'réponse') + ' consolidées', tone: tone(s.avg) === 'bad' ? 'bad' : tone(s.avg) === 'good' ? 'good' : 'warn' },
        { label: 'Indice de recommandation', value: npsText(s.nps), sub: 'promoteurs moins détracteurs, en points', tone: s.nps == null ? '' : s.nps >= 30 ? 'good' : s.nps >= 0 ? 'warn' : 'bad' },
        { label: 'Taux de réponse', value: F.pct(m.rate), sub: 'sur les questionnaires clos', tone: m.rate == null ? '' : m.rate >= 0.7 ? 'good' : m.rate >= 0.5 ? 'warn' : 'bad' },
        { label: 'Questionnaires en attente', value: m.open.length, sub: m.open.length ? F.plural(m.missing, 'réponse manquante', 'réponses manquantes') : 'Aucun questionnaire ouvert', tone: m.open.length ? 'warn' : 'good' }
      ])}
      <div class="grid grid--2" style="margin-top:16px;align-items:start">${criteriaCard(m)}${rankingCard(m, vs)}</div>
      <div style="margin-top:16px">${commentsCard(m, vs)}</div>
      <div style="margin-top:16px">${formsCard(m, vs)}</div>`;
  }

  /* ---------- Fiche d'un questionnaire ---------- */
  function respondersOf(f) { var m = {}; TR.all('evalResponses').forEach(function (r) { if (r.formId === f.id) m[r.enrolmentId] = r; }); return m; }
  function roster(f) { // apprenants attendus : mêmes statuts que S.responseRate
    return TR.where('enrolments', function (e) { return e.sessionId === f.sessionId && (e.status === 'termine' || e.status === 'en_formation'); });
  }
  function nonResponders(f) { var done = respondersOf(f); return roster(f).filter(function (e) { return !done[e.id]; }); }

  function renderEvaluation(id) {
    var f = TR.get('evalForms', id), s = f && sessOf(f.sessionId);
    if (!f || !s) return noRoute('Questionnaire introuvable', 'Ce questionnaire n’existe plus. Revenez à la liste des évaluations.');
    var p = TR.get('programmes', s.programmeId), list = TR.where('evalResponses', function (r) { return r.formId === id; });
    var rr = S.responseRate(id), avg = TR.avg(list, function (r) { return r.avg; }), prom = 0, det = 0;
    list.forEach(function (r) { if (r.nps >= 9) prom++; else if (r.nps <= 6) det++; });
    var nps = list.length ? Math.round(((prom - det) / list.length) * 100) : null;
    var miss = f.status === 'planifie' ? [] : nonResponders(f), planned = f.status === 'planifie';
    var dist = [1, 2, 3, 4, 5].map(function (v) { return { label: v + (v === 1 ? ' étoile' : ' ét.'), value: list.filter(function (r) { return Math.round(r.avg) === v; }).length, tone: v <= 2 ? 'thread' : '' }; });
    dist.forEach(function (d) { d.display = d.value ? String(d.value) : ''; });
    var npsCols = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (v) { var n = list.filter(function (r) { return r.nps === v; }).length; return { label: String(v), value: n, display: n ? String(n) : '', tone: v >= 9 ? '' : v >= 7 ? 'soft' : 'thread' }; });
    var perCrit = R.evalQuestions.map(function (q) { return { label: q.label, value: TR.avg(list, function (r) { return r.scores[q.id] || 0; }) || 0 }; });
    var comments = TR.sortBy(list.filter(function (r) { return r.comment; }), function (r) { return r.avg; });
    var complaints = TR.where('complaints', function (c) { return c.sessionId === s.id; });
    var thread = S.thread({ sessionId: s.id }).filter(function (e) { return e.system === 'Qualité' || e.system === 'Automatisation'; });
    var actions = planned
      ? ui.btn('Envoyer maintenant', 'ql.eval.send', { id: f.id }, { tone: 'primary', icon: 'send' })
      : h`${miss.length ? ui.btn('Relancer les non-répondants (' + miss.length + ')', 'ql.eval.remind', { id: f.id }, { icon: 'mail' }) : ''}${miss.length ? ui.btn('Répondre à la place d’un apprenant', 'ql.eval.new', { id: f.id }, { tone: 'primary', icon: 'edit' }) : ''}`;
    return h`${ui.pageHead({ crumbs: [['Évaluations', 'evaluations'], [p.title + ' — ' + s.label]], eyebrow: KINDS[kindKey(f)], title: f.title + ' · ' + p.title, sub: s.label + ' · ' + siteName(s.siteId) + ' · ' + F.range(s.start, s.end) + ' · session ' + s.id, actions: actions })}
      ${planned ? ui.callout(h`Ce questionnaire est <strong>planifié pour le ${F.date(f.sentAt, 'long')}</strong> (trois mois après la fin de la session). Vous pouvez l’envoyer dès maintenant aux ${rr.expected} participants attendus.`, 'thread') : ''}
      ${ui.kpis([
        { label: 'Moyenne', value: avg != null ? F.dec(avg) : '—', unit: ' / 5', sub: F.plural(list.length, 'réponse'), tone: tone(avg) === 'bad' ? 'bad' : tone(avg) === 'good' ? 'good' : 'warn' },
        { label: 'Recommandation', value: npsText(nps), sub: prom + ' promoteurs, ' + det + ' détracteurs' },
        { label: 'Réponses reçues', value: list.length + ' / ' + rr.expected, sub: rr.rate != null ? F.pct(rr.rate) + ' de réponse' : 'Aucun participant attendu', tone: rr.rate != null && rr.rate < 0.5 && !planned ? 'warn' : '' },
        { label: 'Échéance', value: F.date(f.dueAt, 'court'), sub: planned ? 'envoi le ' + F.date(f.sentAt, 'court') : f.status === 'clos' ? 'questionnaire clos' : F.rel(f.dueAt) }
      ])}
      <div class="grid grid--main" style="margin-top:16px">
        <div class="stack">
          <div class="grid grid--2">
            ${ui.card({ title: 'Répartition des notes', sub: 'moyenne par réponse', body: list.length ? ui.cols(dist, { height: 130 }) : ui.empty('Aucune réponse pour l’instant') })}
            ${ui.card({ title: 'Recommandation', sub: 'de 0 à 10', body: list.length ? ui.cols(npsCols, { height: 130 }) : ui.empty('Aucune réponse pour l’instant') })}
          </div>
          ${ui.card({ title: 'Notes par critère', body: list.length ? ui.bars(perCrit.map(function (c) { return { label: c.label, value: c.value, display: F.dec(c.value) + ' / 5', tone: c.value >= 4 ? 'good' : '' }; }), { max: 5 }) : ui.empty('Aucune réponse pour l’instant') })}
          ${ui.card({ title: 'Commentaires', sub: F.plural(comments.length, 'commentaire'), flush: true, body: comments.length ? h`<div class="ql-comments">${comments.map(function (r) {
            var e = TR.get('enrolments', r.enrolmentId), low = r.avg < 3;
            return h`<div class="ql-comment${low ? ' ql-comment--low' : ''}" style="cursor:default"><div class="ql-comment__meta">${ui.stars(r.avg)}<span class="num strong ql-tone-${tone(r.avg)}">${F.dec(r.avg)}</span>${low ? ui.pill('Défavorable', 'bad') : ''}<span>${F.date(r.at, 'court')}</span><span>recommandation ${r.nps} sur 10</span></div><div class="ql-comment__text">« ${r.comment} »</div><div class="ql-comment__where">${e ? S.name('people', e.personId) : ''}</div></div>`;
          })}</div>` : ui.empty('Aucun commentaire libre') })}
        </div>
        <div class="stack">
          ${ui.card({ title: planned ? 'Participants attendus' : 'Non-répondants', sub: planned ? String(rr.expected) : miss.length ? String(miss.length) : null, flush: true,
            foot: !planned && f.remindedAt ? h`<span class="small muted">Dernière relance le ${F.date(f.remindedAt)}${f.reminders > 1 ? ' (' + f.reminders + ' relances)' : ''}.</span>` : null,
            body: planned ? h`<div class="list">${roster(f).slice(0, 8).map(function (e) { return h`<div class="list__item">${ui.who(S.name('people', e.personId))}</div>`; })}</div>`
              : miss.length ? h`<div class="list">${miss.map(function (e) {
                var pe = TR.get('people', e.personId);
                return h`<div class="list__item">${ui.who(pe.name, pe.email)}${ui.btn('Répondre', 'ql.eval.new', { id: f.id, enrol: e.id }, { sm: true })}</div>`;
              })}</div>` : h`<div style="padding:16px">${ui.callout('Tous les participants attendus ont répondu.', 'good', 'check')}</div>` })}
          ${complaints.length ? ui.card({ title: 'Réclamations de la session', sub: String(complaints.length), flush: true, body: h`<div class="list">${complaints.map(function (c) {
            return h`<div class="list__item" data-action="ql.goto" data-tab="rec"><div class="list__main"><div class="list__title">${c.id} · ${c.subject}</div><div class="list__sub">${F.date(c.date)} · ${c.origin}</div></div>${cPill(c.status)}</div>`;
          })}</div>`, foot: h`${ui.link('qualite', null, 'Ouvrir la conformité Qualiopi')}` }) : ''}
          ${ui.card({ title: 'Le fil de la session', sub: 'qualité', body: ui.thread(thread, { max: 8 }) })}
        </div>
      </div>`;
  }

  /* Relance et envoi */
  TR.on('ql.eval.remind', function (d) {
    var f = TR.get('evalForms', d.id), miss = nonResponders(f), s = sessOf(f.sessionId), p = TR.get('programmes', s.programmeId);
    if (!miss.length) return ui.toast('Tous les participants ont déjà répondu', { tone: 'good' });
    miss.forEach(function (e) {
      var pe = TR.get('people', e.personId);
      O.mail(pe.email, 'Votre avis sur « ' + p.title + ' »', 'Bonjour ' + pe.firstName + ',\n\nVotre avis sur la formation « ' + p.title + ' » (' + s.label + ') nous est précieux : le questionnaire ne prend que trois minutes. Il reste ouvert jusqu’au ' + F.date(f.dueAt, 'long') + '.\n\nMerci d’avance,\nL’équipe qualité', { personId: pe.id, enrolmentId: e.id, sessionId: s.id });
    });
    TR.update('evalForms', f.id, { remindedAt: D.today(), reminders: (f.reminders || 0) + 1 });
    O.log('Qualité', 'Relance du questionnaire « ' + f.title + ' » : ' + F.plural(miss.length, 'participant relancé', 'participants relancés'), { sessionId: s.id }, { detail: p.title });
    ui.toast(F.plural(miss.length, 'relance envoyée', 'relances envoyées'), { tone: 'good', text: 'Un e-mail personnalisé est parti à chaque non-répondant ; il est consultable dans les e-mails envoyés.' });
  });
  TR.on('ql.eval.send', function (d) {
    var f = TR.get('evalForms', d.id), s = sessOf(f.sessionId), p = TR.get('programmes', s.programmeId), list = roster(f), T = D.today();
    TR.update('evalForms', f.id, { status: 'envoye', sentAt: T, dueAt: D.add(T, 14) });
    list.forEach(function (e) {
      var pe = TR.get('people', e.personId);
      O.mail(pe.email, 'Votre avis, trois mois après « ' + p.title + ' »', 'Bonjour ' + pe.firstName + ',\n\nTrois mois après la formation, qu’en retenez-vous au quotidien ? Le questionnaire reste ouvert deux semaines.', { personId: pe.id, enrolmentId: e.id, sessionId: s.id });
    });
    O.log('Qualité', 'Questionnaire « ' + f.title + ' » envoyé', { sessionId: s.id }, { detail: F.plural(list.length, 'participant') });
    ui.toast('Questionnaire envoyé', { tone: 'good', text: F.plural(list.length, 'participant') + ', réponses attendues avant le ' + F.date(D.add(T, 14)) + '.' });
  });

  /* Saisie d'une évaluation à la place d'un apprenant */
  function rateGroup(name, from, to, cls) {
    var vals = []; for (var v = from; v <= to; v++) vals.push(v);
    return h`<div class="ql-rate${cls ? ' ' + cls : ''}" role="radiogroup">${vals.map(function (v) { return h`<label><input type="radio" name="${name}" value="${v}" required data-input="ql.eval.live"><span>${v}</span></label>`; })}</div>`;
  }
  TR.on('ql.eval.new', function (d) {
    var f = TR.get('evalForms', d.id), miss = nonResponders(f);
    if (!miss.length) return ui.toast('Tous les participants ont déjà répondu', { tone: 'good' });
    ui.modal({
      title: 'Répondre à la place d’un apprenant', size: 'lg',
      body: h`<form data-submit="ql.eval.submit" data-id="${f.id}" class="stack">
        ${ui.callout('Saisie assistée, par exemple après un appel ou un échange sur place. La réponse est rattachée au dossier de l’apprenant et suit les mêmes règles qu’une réponse en ligne.', null, 'info')}
        ${ui.field('Apprenant', ui.select('enrolmentId', miss.map(function (e) { return { id: e.id, label: S.name('people', e.personId) }; }), d.enrol || miss[0].id))}
        <div>${R.evalQuestions.map(function (q) { return h`<div class="ql-q"><span class="ql-q__label">${q.label}</span>${rateGroup('s_' + q.id, 1, 5)}</div>`; })}</div>
        <div class="field"><label>Recommanderiez-vous cette formation ? (0 : pas du tout, 10 : sans hésiter)</label>${rateGroup('nps', 0, 10, 'ql-rate--nps')}</div>
        ${ui.field('Commentaire', ui.textarea('comment', '', { placeholder: 'Ce qui a été apprécié, ce qui pourrait être amélioré…' }))}
        <div class="ql-live" id="ql-live">Moyenne : renseignez les cinq critères.</div>
        <div class="row row--wrap" style="justify-content:space-between"><div class="row row--sm">${ui.btn('Exemple favorable', 'ql.eval.fill', { mode: 'bon' }, { sm: true })}${ui.btn('Exemple défavorable', 'ql.eval.fill', { mode: 'bas' }, { sm: true })}</div>
        <div class="row">${ui.btn('Annuler', 'modal.close')}${ui.btn('Enregistrer la réponse', null, null, { tone: 'primary', submit: true, icon: 'check' })}</div></div></form>`
    });
  });
  function liveAvg(form) {
    var tot = 0, n = 0, box = document.getElementById('ql-live');
    R.evalQuestions.forEach(function (q) { var c = form.querySelector('input[name="s_' + q.id + '"]:checked'); if (c) { tot += +c.value; n++; } });
    if (!box) return;
    if (n < R.evalQuestions.length) { box.className = 'ql-live'; box.textContent = 'Moyenne : renseignez les cinq critères (' + n + ' sur ' + R.evalQuestions.length + ').'; return; }
    var avg = Math.round((tot / n) * 100) / 100;
    box.className = 'ql-live ' + (avg < 3 ? 'is-low' : 'is-ok');
    box.textContent = 'Moyenne : ' + F.dec(avg) + ' sur 5.' + (avg < 3 ? ' En dessous de 3, une réclamation sera ouverte automatiquement.' : '');
  }
  TR.onInput('ql.eval.live', function (v, d, el) { var form = el.closest('form'); if (form) liveAvg(form); });
  TR.on('ql.eval.fill', function (d, el) {
    var form = el.closest('form'), bas = d.mode === 'bas', vals = bas ? [2, 2, 3, 2, 2] : [5, 4, 5, 4, 5];
    R.evalQuestions.forEach(function (q, i) { var r = form.querySelector('input[name="s_' + q.id + '"][value="' + vals[i] + '"]'); if (r) r.checked = true; });
    var n = form.querySelector('input[name="nps"][value="' + (bas ? 3 : 9) + '"]'); if (n) n.checked = true;
    form.querySelector('textarea[name="comment"]').value = bas ? 'Le contenu ne correspondait pas à ce qui était annoncé et l’organisation était confuse.' : 'Intervenant très clair, cas pratiques directement applicables dans mon équipe.';
    liveAvg(form);
  });
  TR.onSubmit('ql.eval.submit', function (v, data) {
    var f = TR.get('evalForms', data.id), scores = {}, ok = true;
    R.evalQuestions.forEach(function (q) { var x = +v['s_' + q.id]; if (!x) ok = false; scores[q.id] = x; });
    if (!ok || v.nps === undefined) return ui.toast('Renseignez les cinq critères et la recommandation', { tone: 'bad' });
    var before = TR.count('complaints'), r = O.evaluation.submit(f.id, v.enrolmentId, scores, +v.nps, (v.comment || '').trim());
    ui.closeModal();
    ui.toast('Évaluation enregistrée', { tone: r.avg < 3 ? 'bad' : 'good', text: 'Moyenne ' + F.dec(r.avg) + ' sur 5 pour ' + S.name('people', TR.get('enrolments', v.enrolmentId).personId) + '.' });
    if (r.avg < 3 && TR.count('complaints') === before) ui.toast('Aucune réclamation ouverte', { tone: 'bad', text: 'La règle « Évaluation défavorable » est désactivée dans les automatisations.' });
  });

  TR.route('evaluations', { title: 'Évaluations', space: 'bo', nav: { group: 'Qualité', label: 'Évaluations', icon: 'evaluations', order: 10 }, render: renderEvaluations });
  TR.route('evaluation', { title: 'Questionnaire', space: 'bo', parent: 'evaluations', render: renderEvaluation });

  /* =====================================================================================
     CERTIFICATIONS
     ===================================================================================== */
  var CERT_TYPES = { diplome: ['Diplôme', 'accent'], certificat: ['Certificat', 'info'], attestation: ['Attestation de compétences', 'neutral'] };
  function certPill(c) { var m = CERT_TYPES[c.type] || [c.type, 'neutral']; return ui.pill(m[0], m[1]); }

  function certModel() {
    var T = D.today(), certs = TR.all('certificates').filter(function (c) { return inScopeSession(c.sessionId); });
    var hasCert = {}; TR.all('certificates').forEach(function (c) { hasCert[c.enrolmentId] = c; });
    var enrols = TR.all('enrolments').filter(function (e) { return S.inScope(e); });
    var from = D.add(T, -365);
    certs = certs.map(function (c) { var o = {}; for (var k in c) o[k] = c[k]; o.reg = isRegistered(TR.get('programmes', c.programmeId)) ? (c.registry === 'transmis' ? 'transmis' : 'a_transmettre') : 'non'; return o; });
    var finished = [], toIssue = [], awaiting = [], failed = [];
    enrols.forEach(function (e) {
      var p = TR.get('programmes', e.programmeId), cert = isCertifying(p);
      if (e.status !== 'termine') return;
      if (cert && e.result) finished.push(e);
      if (cert && !e.result) awaiting.push(e);
      if (cert && e.result === 'ajourne') failed.push(e);
      if (!hasCert[e.id] && (cert ? e.result === 'valide' : true)) toIssue.push(e);
    });
    var passed = finished.filter(function (e) { return e.result === 'valide'; }).length;
    return {
      certs: TR.sortBy(certs, function (c) { return (c.reg === 'non' ? (c.type === 'attestation' ? '0' : '1') : '2') + c.issuedAt + c.id; }, true), hasCert: hasCert, enrols: enrols,
      issued12: certs.filter(function (c) { return c.issuedAt >= from; }),
      finished: finished, passed: passed, rate: finished.length ? passed / finished.length : null,
      toIssue: toIssue, awaiting: awaiting, failed: failed,
      pendingReg: certs.filter(function (c) { return c.reg === 'a_transmettre'; })
    };
  }

  function regPill(c) {
    if (c.reg === 'transmis') return ui.pill('Transmis le ' + F.date(c.registryAt, 'court'), 'good');
    if (c.reg === 'a_transmettre') return ui.pill('À transmettre', 'warn');
    return h`<span class="faint" title="Certification non enregistrée au répertoire national">Non concerné</span>`;
  }

  function certsTab(m, vs) {
    var progIds = TR.uniq(m.certs.map(function (c) { return c.programmeId; }));
    var rows = m.certs.filter(function (c) {
      if (vs.type && c.type !== vs.type) return false;
      if (vs.prog && c.programmeId !== vs.prog) return false;
      if (vs.reg && c.reg !== vs.reg) return false;
      return !vs.q || TR.match(S.name('people', c.personId) + ' ' + c.code + ' ' + c.title, vs.q);
    });
    var selIds = Object.keys(vs.sel).filter(function (k) { return vs.sel[k]; });
    return h`<div class="filters">${ui.search('certifications', 'q', vs.q, 'Titulaire, code, intitulé…')}
        ${ui.filter('certifications', 'type', [{ id: 'diplome', label: 'Diplômes' }, { id: 'certificat', label: 'Certificats' }, { id: 'attestation', label: 'Attestations de compétences' }], vs.type, 'Tous les types')}
        ${ui.filter('certifications', 'prog', progIds.map(function (id) { return { id: id, label: S.name('programmes', id) }; }), vs.prog, 'Tous les programmes')}
        ${ui.filter('certifications', 'reg', [{ id: 'a_transmettre', label: 'À transmettre' }, { id: 'transmis', label: 'Transmis' }, { id: 'non', label: 'Non concernés' }], vs.reg, 'Tout le répertoire')}</div>
      ${m.pendingReg.length || selIds.length ? ui.callout(h`<strong>Transmission des titulaires.</strong> Pour les certifications enregistrées au répertoire national, l’organisme transmet la liste des titulaires dès la délivrance. ${m.pendingReg.length ? F.plural(m.pendingReg.length, 'titulaire reste', 'titulaires restent') + ' à transmettre.' : 'Tous les titulaires ont été transmis.'}
        <div class="row row--wrap row--sm" style="margin-top:8px">${m.pendingReg.length ? ui.btn('Sélectionner les ' + m.pendingReg.length + ' à transmettre', 'ql.cert.selpend', null, { sm: true }) : ''}${selIds.length ? ui.btn('Transmettre les titulaires (' + selIds.length + ')', 'ql.cert.transmit', null, { sm: true, tone: 'primary', icon: 'send' }) : ''}${selIds.length ? ui.btn('Vider la sélection', 'ql.cert.selclear', null, { sm: true }) : ''}</div>`, 'thread', 'info') : ''}
      <div style="margin-top:12px">${ui.card({
        title: 'Certificats délivrés', cls: 'ql-card', sub: F.plural(rows.length, 'document') + (rows.length !== m.certs.length ? ' sur ' + m.certs.length : ''), flush: true,
        body: ui.table({
          rows: rows, max: vs.limit, rowAction: function (c) { return { action: 'cert.open', data: { id: c.id } }; },
          empty: ui.empty('Aucun certificat', 'Modifiez les filtres pour élargir la recherche.'),
          cols: [
            { label: '', cls: 'tight', cell: function (c) { return c.reg === 'a_transmettre' ? h`<input type="checkbox" data-input="ql.cert.sel" data-id="${c.id}" aria-label="Sélectionner ${S.name('people', c.personId)}" ${vs.sel[c.id] ? TR.raw('checked') : ''}>` : ''; } },
            { label: 'Titulaire', cell: function (c) { return h`<div class="strong">${S.name('people', c.personId)}</div><div class="ql-sub">${S.name('programmes', c.programmeId)}</div>`; } },
            { label: 'Type', cell: certPill },
            { label: 'Délivré le', cls: 'nowrap', cell: function (c) { return F.date(c.issuedAt); } },
            { label: 'Code de vérification', cell: function (c) { return h`<span class="mono">${c.code}</span>`; } },
            { label: 'Badge', cell: function (c) { return c.badge ? ui.pill('Badge numérique', 'accent', true) : h`<span class="faint">—</span>`; } },
            { label: 'Répertoire national', cell: regPill },
            { label: '', cls: 'tight', cell: function (c) { return ui.btn('Ouvrir', 'cert.open', { id: c.id }, { sm: true, icon: 'eye' }); } }
          ]
        }),
        foot: rows.length > vs.limit ? h`${ui.btn('Afficher 40 certificats de plus', 'ql.cert.more', null, { sm: true })}` : null
      })}</div>`;
  }

  function toIssueTab(m) {
    var rows = TR.sortBy(m.toIssue, function (e) { var s = sessOf(e.sessionId); return s.end; });
    function resultCell(e) {
      var p = TR.get('programmes', e.programmeId);
      return isCertifying(p) ? h`${ui.pill('Validé', 'good')}${e.mention && e.mention !== 'Sans mention' ? h` <span class="ql-sub">mention ${e.mention}</span>` : ''}` : h`<span class="muted">Formation suivie</span>`;
    }
    return h`<div class="stack">
      ${ui.card({
        title: 'Certificats à délivrer', cls: 'ql-card', sub: rows.length ? F.plural(rows.length, 'dossier') : null, flush: true,
        actions: rows.length > 1 ? ui.btn('Délivrer les ' + rows.length + ' documents', 'ql.cert.issueall', null, { sm: true, tone: 'primary', icon: 'check' }) : null,
        body: rows.length ? ui.table({
          rows: rows, max: 100,
          cols: [
            { label: 'Apprenant', cell: function (e) { return h`<div class="strong">${S.name('people', e.personId)}</div><div class="ql-sub">${S.name('programmes', e.programmeId)}</div>`; } },
            { label: 'Session', cell: function (e) { var s = sessOf(e.sessionId); return h`${lk('session', s.id, s.label)}<div class="ql-sub">${F.range(s.start, s.end)}</div>`; } },
            { label: 'Résultat', cell: resultCell },
            { label: 'Dossier', cell: function (e) { return lk('dossier', e.id, e.id); } },
            { label: '', cls: 'tight', cell: function (e) { return ui.btn('Délivrer', 'ql.cert.issue', { id: e.id }, { sm: true, tone: 'primary' }); } }
          ]
        }) : ui.empty('Rien à délivrer', 'Chaque parcours terminé reçoit son document à la clôture de la session, grâce à la règle « Session terminée ». Un parcours certifiant attend la décision du jury.')
      })}
      <div class="grid grid--2">
        ${ui.card({ title: 'Résultats à saisir', sub: m.awaiting.length ? String(m.awaiting.length) : null, flush: true, body: m.awaiting.length ? h`<div class="list">${m.awaiting.slice(0, 10).map(function (e) {
          return h`<div class="list__item" data-action="nav" data-page="dossier" data-id="${e.id}"><div class="list__main"><div class="list__title">${S.name('people', e.personId)}</div><div class="list__sub">${S.name('programmes', e.programmeId)} · délibération du jury</div></div>${ui.icon('arrow')}</div>`;
        })}</div>` : ui.empty('Aucun résultat en attente', 'Tous les parcours terminés ont fait l’objet d’une décision du jury.') })}
        ${ui.card({ title: 'Parcours non validés', sub: m.failed.length ? String(m.failed.length) : null, flush: true, body: m.failed.length ? h`<div class="list">${m.failed.map(function (e) {
          return h`<div class="list__item" data-action="nav" data-page="dossier" data-id="${e.id}"><div class="list__main"><div class="list__title">${S.name('people', e.personId)}</div><div class="list__sub">${S.name('programmes', e.programmeId)} · ajourné par le jury, aucun certificat délivré</div></div>${ui.pill('Ajourné', 'bad')}</div>`;
        })}</div>` : ui.empty('Aucun ajournement') })}
      </div></div>`;
  }

  function resultsTab(m) {
    var by = {};
    m.enrols.forEach(function (e) {
      var p = TR.get('programmes', e.programmeId);
      if (!isCertifying(p)) return;
      var x = by[p.id] || (by[p.id] = { p: p, enrolled: 0, running: 0, presented: 0, passed: 0, failed: 0, dropped: 0 });
      if (e.status === 'abandon') { x.dropped++; x.enrolled++; return; }
      if (R.seatStatuses.indexOf(e.status) === -1) return;
      x.enrolled++;
      if (e.status === 'termine' && e.result) { x.presented++; if (e.result === 'valide') x.passed++; else x.failed++; }
      else x.running++;
    });
    var rows = TR.sortBy(Object.keys(by).map(function (k) { return by[k]; }), function (x) { return x.enrolled; }, true);
    var tot = { enrolled: 0, running: 0, presented: 0, passed: 0, failed: 0, dropped: 0 };
    rows.forEach(function (x) { for (var k in tot) tot[k] += x[k]; });
    return h`<div class="stack">${ui.card({
      title: 'Résultats par programme certifiant', sub: 'indicateur 2 et 3', flush: true,
      body: ui.table({
        rows: rows,
        empty: ui.empty('Aucun parcours certifiant sur ce périmètre'),
        cols: [
          { label: 'Programme', cell: function (x) { return h`<div class="strong">${lk('programme', x.p.id, x.p.title)}</div><div class="ql-sub">${x.p.level}</div>`; } },
          { label: 'Inscrits', cls: 'right num', cell: function (x) { return x.enrolled; } },
          { label: 'En cours', cls: 'right num', cell: function (x) { return x.running; } },
          { label: 'Présentés', cls: 'right num', cell: function (x) { return x.presented; } },
          { label: 'Admis', cls: 'right num', cell: function (x) { return x.passed; } },
          { label: 'Réussite', cell: function (x) { return x.presented ? ui.meter(x.passed, x.presented, F.pct(x.passed / x.presented), x.passed / x.presented >= 0.8 ? 'good' : 'warn') : h`<span class="faint">Premier jury à venir</span>`; } },
          { label: 'Abandons', cls: 'right', cell: function (x) { return x.enrolled ? h`<span class="num ${x.dropped / x.enrolled > 0.1 ? 'ql-tone-bad' : ''}">${x.dropped} · ${F.pct(x.dropped / x.enrolled)}</span>` : '—'; } }
        ],
        foot: rows.length ? h`<tr><td>Ensemble des parcours certifiants</td><td class="right num">${tot.enrolled}</td><td class="right num">${tot.running}</td><td class="right num">${tot.presented}</td><td class="right num">${tot.passed}</td><td>${tot.presented ? F.pct(tot.passed / tot.presented) : '—'}</td><td class="right num">${tot.dropped} · ${tot.enrolled ? F.pct(tot.dropped / tot.enrolled) : '—'}</td></tr>` : null
      }),
      foot: h`<span class="small muted">Base de calcul : inscrits = dossiers confirmés (admis, inscrits, en formation, terminés) et abandons ; présentés = parcours terminés avec décision du jury ; taux de réussite = admis sur présentés ; taux d’abandon = abandons sur inscrits. Un parcours encore en cours n’entre pas dans le taux de réussite.</span>`
    })}</div>`;
  }

  /* Vérification publique : ce que verrait un employeur ou un recruteur */
  function verifyCode(raw) {
    var code = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!/^TR-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) return { code: code, state: 'format' };
    var c = TR.find('certificates', function (x) { return x.code === code; });
    return c ? { code: code, state: 'ok', certId: c.id } : { code: code, state: 'inconnu' };
  }
  function verifyTab(vs) {
    var v = vs.verify, res = '';
    if (v && v.state === 'ok') {
      var c = TR.get('certificates', v.certId), s = sessOf(c.sessionId), p = TR.get('programmes', c.programmeId), e = TR.get('enrolments', c.enrolmentId), ent = TR.get('entities', s.entityId);
      res = h`<div class="ql-result ql-result--ok"><div class="ql-result__head">${ui.icon('check')}<div><strong>Document authentique</strong><div class="small">Ce code correspond à un document délivré par l’organisme.</div></div></div>
        <div class="ql-result__body">${ui.dl([
          ['Titulaire', h`<strong>${S.name('people', c.personId)}</strong>`], ['Document', c.title], ['Type', certPill(c)], ['Niveau', p.level || 'Formation non diplômante'],
          ['Délivré par', ent ? ent.name : TR.db.settings.tenantName], ['Date de délivrance', F.date(c.issuedAt, 'long')], ['Session', F.range(s.start, s.end) + ' · ' + siteName(s.siteId)],
          e && e.mention && e.mention !== 'Sans mention' ? ['Mention', e.mention] : null, ['Code', h`<span class="mono">${c.code}</span>`], ['Situation', ui.pill('Valide', 'good')]
        ])}<div style="margin-top:12px">${ui.btn('Ouvrir le document', 'cert.open', { id: c.id }, { icon: 'eye' })}</div></div></div>`;
    } else if (v && v.state === 'inconnu') {
      res = h`<div class="ql-result ql-result--ko"><div class="ql-result__head">${ui.icon('alert')}<div><strong>Code inconnu</strong><div class="small">Aucun document délivré par l’organisme ne porte le code ${v.code}.</div></div></div><div class="ql-result__body small muted">Vérifiez la saisie (lettres et chiffres, sans espace) ou demandez à la personne concernée de transmettre à nouveau son document. En cas de doute, contactez le service scolarité.</div></div>`;
    } else if (v && v.state === 'format') {
      res = h`<div class="ql-result ql-result--ko"><div class="ql-result__head">${ui.icon('alert')}<div><strong>Format de code invalide</strong><div class="small">Un code de vérification se présente ainsi : TR-XXXX-XXXX.</div></div></div></div>`;
    }
    return h`<div class="grid grid--side" style="align-items:start">
      ${ui.card({ title: 'Vérifier un certificat', sub: 'vue d’un tiers', body: h`<form data-submit="ql.cert.verify" class="stack">
        <p class="muted small">Cette page est celle qu’un employeur ou un recruteur consulte avec le code imprimé sur le diplôme, le certificat ou l’attestation. Elle ne montre que ce qui est utile pour s’assurer de son authenticité.</p>
        ${ui.field('Code de vérification', h`<input class="input ql-verify__code" name="code" value="${v ? v.code : ''}" placeholder="TR-XXXX-XXXX" required autocomplete="off" maxlength="14">`)}
        <div class="row row--wrap">${ui.btn('Vérifier', null, null, { tone: 'primary', submit: true, icon: 'search' })}${ui.btn('Utiliser un code d’exemple', 'ql.cert.sample', { which: 'ok' }, { icon: 'copy' })}${ui.btn('Essayer un code inconnu', 'ql.cert.sample', { which: 'ko' })}</div></form>` })}
      <div>${res || ui.card({ title: 'Résultat', body: ui.empty('Aucune vérification en cours', 'Saisissez un code ou utilisez le code d’exemple pour voir ce que découvre un tiers.') })}</div></div>`;
  }

  function renderCertifications() {
    var vs = TR.vs('certifications', { tab: 'certificats', q: '', type: '', prog: '', reg: '', sel: {}, verify: null, limit: 30 });
    var m = certModel();
    var tabs = [
      { id: 'certificats', label: 'Certificats', count: m.certs.length },
      { id: 'delivrer', label: 'À délivrer', count: m.toIssue.length },
      { id: 'resultats', label: 'Résultats par programme' },
      { id: 'verifier', label: 'Vérifier un certificat' }
    ];
    return h`${ui.pageHead({ eyebrow: 'Qualité', title: 'Certifications', sub: 'Du jury à la remise du document : certificats, diplômes et attestations, résultats par programme et vérification publique de l’authenticité.' })}
      ${ui.kpis([
        { label: 'Délivrés sur 12 mois', value: m.issued12.length, sub: m.issued12.filter(function (c) { return c.type !== 'attestation'; }).length + ' diplômes ou certificats, ' + m.issued12.filter(function (c) { return c.type === 'attestation'; }).length + ' attestations' },
        { label: 'Taux de réussite', value: F.pct(m.rate), sub: m.finished.length ? m.passed + ' admis sur ' + F.plural(m.finished.length, 'candidat') : 'Aucun jury tenu', tone: m.rate == null ? '' : m.rate >= 0.8 ? 'good' : 'warn' },
        { label: 'Résultats à saisir', value: m.awaiting.length, sub: m.awaiting.length ? 'décisions du jury en attente' : 'Aucune décision en attente', tone: m.awaiting.length ? 'warn' : 'good' },
        { label: 'Certificats à délivrer', value: m.toIssue.length, sub: m.toIssue.length ? 'parcours terminés sans document' : 'Tous les documents sont délivrés', tone: m.toIssue.length ? 'warn' : 'good' },
        { label: 'Titulaires à transmettre', value: m.pendingReg.length, sub: 'répertoire national des certifications', tone: m.pendingReg.length ? 'warn' : 'good' }
      ])}
      <div style="margin-top:18px">${ui.tabs('certifications', 'tab', tabs, vs.tab)}
      ${vs.tab === 'delivrer' ? toIssueTab(m) : vs.tab === 'resultats' ? resultsTab(m) : vs.tab === 'verifier' ? verifyTab(vs) : certsTab(m, vs)}</div>`;
  }
  TR.route('certifications', { title: 'Certifications', space: 'bo', nav: { group: 'Qualité', label: 'Certifications', icon: 'certifications', order: 20 }, render: renderCertifications });

  TR.onInput('ql.cert.sel', function (v, d) { TR.vs('certifications').sel[d.id] = !!v; });
  TR.on('ql.cert.selpend', function () { var vs = TR.vs('certifications'); certModel().pendingReg.forEach(function (c) { vs.sel[c.id] = true; }); });
  TR.on('ql.cert.more', function () { TR.vs('certifications').limit += 40; });
  TR.on('ql.cert.selclear', function () { TR.vs('certifications').sel = {}; });
  TR.on('ql.cert.transmit', function () {
    var vs = TR.vs('certifications'), ids = Object.keys(vs.sel).filter(function (k) { return vs.sel[k]; });
    ui.confirm({
      title: 'Transmettre les titulaires ?', okLabel: 'Transmettre',
      text: F.plural(ids.length, 'titulaire sera transmis', 'titulaires seront transmis') + ' au répertoire national des certifications, comme l’exige l’enregistrement du titre. La date de transmission est conservée au dossier de chaque titulaire.',
      onOk: function () {
        var T = D.today(), n = 0;
        ids.forEach(function (id) {
          var c = TR.get('certificates', id);
          if (!c || c.registry === 'transmis') return;
          TR.update('certificates', id, { registry: 'transmis', registryAt: T });
          O.log('Scolarité', 'Titulaire transmis au répertoire national : ' + S.name('people', c.personId), { personId: c.personId, enrolmentId: c.enrolmentId, sessionId: c.sessionId }, { detail: c.title + ' · transmission des titulaires de certifications enregistrées' });
          n++;
        });
        vs.sel = {};
        ui.toast(F.plural(n, 'titulaire transmis', 'titulaires transmis'), { tone: 'good', text: 'Date de transmission inscrite à chaque dossier.' });
      }
    });
  });
  TR.on('ql.cert.issue', function (d) {
    var c = O.cert.issue(d.id);
    ui.toast('Document délivré', { tone: 'good', text: c.title + ' · code de vérification ' + c.code });
  });
  TR.on('ql.cert.issueall', function () {
    var list = certModel().toIssue;
    ui.confirm({ title: 'Délivrer ' + F.plural(list.length, 'document') + ' ?', okLabel: 'Délivrer', text: 'Un certificat, un diplôme ou une attestation est établi pour chaque parcours terminé de la liste, avec son code de vérification.', onOk: function () {
      list.forEach(function (e) { O.cert.issue(e.id); });
      ui.toast(F.plural(list.length, 'document délivré', 'documents délivrés'), { tone: 'good' });
    } });
  });
  TR.onSubmit('ql.cert.verify', function (v) { runVerify(v.code); });
  function runVerify(code) {
    var vs = TR.vs('certifications'), r = verifyCode(code);
    vs.verify = r; vs.tab = 'verifier';
    if (r.state === 'ok') {
      var c = TR.get('certificates', r.certId);
      O.log('Scolarité', 'Authenticité du document vérifiée par un tiers', { personId: c.personId, enrolmentId: c.enrolmentId, sessionId: c.sessionId }, { detail: c.title + ' · code ' + c.code });
    }
  }
  TR.on('ql.cert.sample', function (d) {
    if (d.which === 'ko') return runVerify('TR-ZZZZ-0000');
    var c = TR.sortBy(TR.all('certificates').filter(function (x) { return inScopeSession(x.sessionId); }), function (x) { return (x.type === 'attestation' ? '0' : '1') + x.issuedAt; }, true)[0];
    if (c) runVerify(c.code);
  });

  /* =====================================================================================
     QUALITÉ : conformité Qualiopi, réclamations, actions d'amélioration, bilan, dossier d'audit
     ===================================================================================== */
  var QST = { conforme: ['Conforme', 'good'], a_surveiller: ['À surveiller', 'warn'], ecart: ['Écart', 'bad'], na: ['Non applicable', 'neutral'] };
  var CST = { ouverte: ['Ouverte', 'warn'], en_cours: ['En cours de traitement', 'info'], close: ['Clôturée', 'good'] };
  var AST = { a_faire: ['À faire', 'neutral'], en_cours: ['En cours', 'info'], termine: ['Terminée', 'good'] };
  var SCOPES = { tous: 'Toutes les formations', certifiant: 'Formations certifiantes', alternance: 'Alternance', cfa: 'Apprentissage (CFA)' };
  function qPill(st) { var m = QST[st] || [st, 'neutral']; return ui.pill(m[0], m[1]); }
  function cPill(st) { var m = CST[st] || [st, 'neutral']; return ui.pill(m[0], m[1]); }
  function aPill(st) { var m = AST[st] || [st, 'neutral']; return ui.pill(m[0], m[1]); }
  function indLabel(n) { var l = ''; R.qualiopi.forEach(function (c) { c.indicators.forEach(function (i) { if (i.n === n) l = i.label; }); }); return l; }
  function critTitle(n) { var l = ''; R.qualiopi.forEach(function (c) { if (c.n === n) l = c.title; }); return l; }
  function short(t, n) { return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; }

  /* Preuves collectées par la plateforme : comptées une fois par affichage, sur le périmètre choisi. */
  function proofCtx() {
    var T = D.today(), c = { sid: {} };
    TR.all('sessions').forEach(function (s) { if (S.inScope(s)) c.sid[s.id] = s; });
    c.progs = TR.all('programmes');
    c.complete = c.progs.filter(function (p) { return p.objectives.length && p.prerequisites && p.audience && p.priceEUR; }).length;
    c.sessOpen = TR.count('sessions', function (s) { return c.sid[s.id] && (s.status === 'planifiee' || s.status === 'confirmee'); });
    var docs = TR.all('documents').filter(function (d) { return c.sid[d.sessionId]; });
    c.signed = docs.filter(function (d) { return (d.type === 'convention' || d.type === 'contrat') && d.status === 'signe'; }).length;
    c.convoc = docs.filter(function (d) { return d.type === 'convocation'; }).length;
    c.certReal = docs.filter(function (d) { return d.type === 'certificat_realisation'; }).length;
    c.sheets = TR.count('seances', function (x) { return c.sid[x.sessionId] && x.closed; });
    c.signatures = 0;
    TR.all('attendance').forEach(function (a) { if (!a.signedAt) return; var sc = TR.get('seances', a.seanceId); if (sc && c.sid[sc.sessionId]) c.signatures++; });
    c.enrols = TR.all('enrolments').filter(function (e) { return S.inScope(e); });
    c.active = c.enrols.filter(function (e) { return R.holdsSeat(e); });
    c.posit = c.active.filter(function (e) { return e.pieces.positionnement; }).length;
    c.reglement = c.active.filter(function (e) { return e.pieces.reglement; }).length;
    c.accom = c.enrols.filter(function (e) { return e.accessibility; }).length;
    c.sat = S.satisfaction({});
    c.forms = TR.all('evalForms').filter(function (f) { return c.sid[f.sessionId]; });
    c.certs = TR.count('certificates', function (x) { return c.sid[x.sessionId]; });
    c.trainers = TR.all('trainers').filter(function (t) { return S.siteId() === 'all' || t.siteIds.indexOf(S.siteId()) !== -1; });
    c.trCv = c.trainers.filter(function (t) { return t.docs.cv && t.docs.diplomes; }).length;
    c.trContract = c.trainers.filter(function (t) { return t.docs.contrat === 'signé'; }).length;
    c.subs = c.trainers.filter(function (t) { return t.status === 'Prestataire'; });
    c.subsOk = c.subs.filter(function (t) { return t.docs.attestationSociale && t.docs.attestationSociale >= T; }).length;
    c.conflicts = S.conflicts(T, D.add(T, 30)).length;
    c.lms = c.progs.filter(function (p) { return p.lmsCourse; }).length;
    c.certProgs = c.progs.filter(function (p) { return isCertifying(p) && p.level; }).length;
    c.complaints = TR.all('complaints').filter(function (x) { return !x.sessionId || c.sid[x.sessionId]; });
    c.complaintsClosed = c.complaints.filter(function (x) { return x.status === 'close'; }).length;
    c.actions = TR.all('actions');
    c.actionsDone = c.actions.filter(function (a) { return a.status === 'termine'; }).length;
    return c;
  }
  var PROOFS = {
    1: function (c) { return [[F.plural(c.complete, 'fiche programme complète') + ' sur ' + c.progs.length + ' (objectifs, prérequis, public, tarif)', 'catalogue'], [F.plural(c.sessOpen, 'session ouverte aux inscriptions', 'sessions ouvertes aux inscriptions'), 'sessions']]; },
    2: function (c) { return [[F.plural(c.sat.n, 'évaluation consolidée', 'évaluations consolidées') + ', satisfaction ' + (c.sat.avg ? F.dec(c.sat.avg) + ' sur 5' : '—'), 'evaluations'], ['Résultats par programme certifiant', 'certifications']]; },
    3: function (c) { return [['Taux de réussite par programme certifiant', 'certifications']]; },
    4: function (c) { return [[c.posit + ' dossiers avec positionnement sur ' + c.active.length, 'inscriptions'], [F.plural(c.signed, 'convention ou contrat signé', 'conventions ou contrats signés'), 'documents']]; },
    5: function (c) { return [[F.plural(c.progs.filter(function (p) { return p.objectives.length >= 2; }).length, 'programme') + ' avec objectifs évaluables', 'catalogue']]; },
    6: function (c) { return [[F.plural(c.progs.filter(function (p) { return p.modules.length >= 2 && p.modality; }).length, 'programme') + ' avec contenus et modalités décrits', 'catalogue']]; },
    7: function (c) { return [[F.plural(c.certProgs, 'parcours certifiant') + ' rattaché' + (c.certProgs > 1 ? 's' : '') + ' à un référentiel', 'catalogue']]; },
    8: function (c) { return [[c.posit + ' tests de positionnement réalisés', 'inscriptions']]; },
    9: function (c) { return [[F.plural(c.convoc, 'convocation envoyée', 'convocations envoyées'), 'documents'], [c.reglement + ' règlements intérieurs acceptés', 'inscriptions']]; },
    10: function (c) { return [[F.plural(c.accom, 'aménagement suivi', 'aménagements suivis') + ' au dossier', 'inscriptions']]; },
    11: function (c) { return [[F.plural(c.certs, 'attestation, certificat ou diplôme délivré', 'attestations, certificats ou diplômes délivrés'), 'certifications'], [F.plural(c.certReal, 'certificat de réalisation'), 'documents']]; },
    12: function (c) { return [[F.plural(c.sheets, 'feuille d’émargement clôturée', 'feuilles d’émargement clôturées') + ', ' + F.num(c.signatures) + ' signatures', 'presences']]; },
    16: function (c) { return [[F.plural(c.certs, 'document délivré', 'documents délivrés') + ' après décision du jury', 'certifications']]; },
    17: function (c) { return [[c.conflicts ? F.plural(c.conflicts, 'conflit de planning', 'conflits de planning') + ' sur 30 jours' : 'Aucun conflit de salle ni d’intervenant sur 30 jours', 'planning']]; },
    18: function (c) { return [[c.trContract + ' contrats signés sur ' + c.trainers.length + ' intervenants', 'formateurs']]; },
    19: function (c) { return [[F.plural(c.lms, 'programme') + ' relié' + (c.lms > 1 ? 's' : '') + ' à un espace de cours en ligne', 'catalogue']]; },
    21: function (c) { return [[c.trCv + ' intervenants avec CV et justificatifs sur ' + c.trainers.length, 'formateurs']]; },
    26: function (c) { return [[F.plural(c.accom, 'demande d’aménagement suivie', 'demandes d’aménagement suivies'), 'inscriptions']]; },
    27: function (c) { return [[c.subsOk + ' attestations de vigilance valides sur ' + c.subs.length + ' prestataires', 'formateurs']]; },
    30: function (c) { return [[F.plural(c.forms.length, 'questionnaire') + ' dont ' + c.forms.filter(function (f) { return f.status === 'clos'; }).length + ' clos', 'evaluations']]; },
    31: function (c) { return [[F.plural(c.complaints.length, 'réclamation') + ' dont ' + c.complaintsClosed + ' clôturée' + (c.complaintsClosed > 1 ? 's' : ''), 'tab:rec']]; },
    32: function (c) { return [[F.plural(c.actions.length, 'action d’amélioration', 'actions d’amélioration') + ' dont ' + c.actionsDone + ' terminée' + (c.actionsDone > 1 ? 's' : ''), 'tab:act']]; }
  };
  function proofsOf(n, ctx) { return PROOFS[n] ? PROOFS[n](ctx) : []; }

  /* ---------- Synthèse ---------- */
  function counts(list) { var o = { conforme: 0, a_surveiller: 0, ecart: 0, na: 0 }; list.forEach(function (i) { o[i.status]++; }); return o; }
  function heroCard(items, score) {
    var applicable = score.total, pct = applicable ? Math.round((score.conforme / applicable) * 100) : 0, na = items.length - applicable;
    var todo = TR.sortBy(items.filter(function (i) { return i.status === 'ecart' || i.status === 'a_surveiller'; }), function (i) { return (i.status === 'ecart' ? '0' : '1') + (i.n < 10 ? '0' : '') + i.n; });
    return h`<section class="card"><div class="card__body"><div class="ql-hero">
      <div class="ql-ring" style="--p:${pct}"><div class="ql-ring__in"><strong>${pct} %</strong><span>conforme</span></div></div>
      <div class="ql-hero__txt"><h2>${score.conforme} indicateurs conformes sur ${applicable} applicables</h2>
        <p class="muted small">Calculé à partir des données de la plateforme, indicateur par indicateur, sur les 7 critères du référentiel national. ${na} indicateurs relèvent de l’alternance ou de l’apprentissage et ne s’appliquent pas à l’organisme.</p>
        <div class="ql-counts">${ui.pill(score.conforme + ' conformes', 'good')}${ui.pill(score.surveiller + ' à surveiller', 'warn')}${ui.pill(score.ecart + (score.ecart > 1 ? ' écarts' : ' écart'), score.ecart ? 'bad' : 'neutral')}${ui.pill(na + ' non applicables', 'neutral', true)}</div></div>
      <div class="ql-strip">${R.qualiopi.map(function (c) {
        var l = items.filter(function (i) { return i.criterion === c.n; }), k = counts(l), app = l.length - k.na;
        return h`<button type="button" class="ql-tile" data-action="ql.crit.focus" data-n="${c.n}" title="${c.title}"><div class="ql-tile__n">Critère ${c.n}</div><div class="ql-tile__v">${k.conforme}<span class="faint"> / ${app}</span></div>
          <div class="ql-stack"><i class="is-good" style="flex:${k.conforme}"></i><i class="is-warn" style="flex:${k.a_surveiller}"></i><i class="is-bad" style="flex:${k.ecart}"></i></div></button>`;
      })}</div>
      ${todo.length ? h`<div class="ql-todo"><div class="eyebrow">À traiter en priorité</div>${todo.map(function (i) {
        return h`<div class="ql-todo__row">${qPill(i.status)}<div class="grow"><strong>Indicateur ${i.n}</strong> · ${short(i.label, 90)}<div class="small muted">${i.evidence}</div></div>${ui.btn('Voir', 'ql.crit.focus', { n: i.criterion, ind: i.n }, { sm: true })}</div>`;
      })}</div>` : ''}
    </div></div></section>`;
  }

  /* ---------- Critères repliables ---------- */
  function proofChip(p) {
    var text = p[0], t = p[1];
    if (t.indexOf('tab:') === 0) return h`<button type="button" class="ql-proof" data-action="ql.goto" data-tab="${t.slice(4)}">${ui.icon('link')}${text}</button>`;
    if (!TR.routes[t]) return '';
    return h`<a class="ql-proof" href="#${t}">${ui.icon('link')}${text}</a>`;
  }
  var CHEV = TR.raw('<svg class="icon ql-crit__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>');
  function critSection(c, list, open, ctx) {
    var k = counts(list);
    return h`<section class="ql-crit${open ? ' is-open' : ''}" id="ql-crit-${c.n}">
      <button type="button" class="ql-crit__head" data-action="ql.crit.toggle" data-n="${c.n}" aria-expanded="${String(open)}"><span class="ql-crit__n">${c.n}</span><span class="ql-crit__title">${c.title}</span>
        <span class="ql-crit__counts">${k.conforme ? ui.pill(k.conforme, 'good') : ''}${k.a_surveiller ? ui.pill(k.a_surveiller, 'warn') : ''}${k.ecart ? ui.pill(k.ecart, 'bad') : ''}${k.na ? ui.pill(k.na, 'neutral', true) : ''}</span>${CHEV}</button>
      ${open ? h`<div class="ql-crit__body">${list.map(function (i) {
        var proofs = i.status === 'na' ? [] : proofsOf(i.n, ctx);
        return h`<div class="ql-ind${i.status === 'na' ? ' ql-ind--na' : ''}" id="ql-ind-${i.n}"><div class="ql-ind__n">${i.n}</div>
          <div><div class="ql-ind__label">${i.label}</div><div class="ql-ind__ev">${i.evidence}</div><div class="ql-ind__scope">${SCOPES[i.scope] || i.scope}</div>
            ${proofs.length || i.complaints || i.actions ? h`<div class="ql-proofs">${proofs.map(proofChip)}${i.complaints ? h`<button type="button" class="ql-proof ql-proof--warn" data-action="ql.goto" data-tab="rec" data-ind="${i.n}">${F.plural(i.complaints, 'réclamation')}</button>` : ''}${i.actions ? h`<button type="button" class="ql-proof ql-proof--warn" data-action="ql.goto" data-tab="act" data-ind="${i.n}">${F.plural(i.actions, 'action ouverte', 'actions ouvertes')}</button>` : ''}</div>` : ''}</div>
          <div class="ql-ind__side">${qPill(i.status)}${i.metric != null ? ui.meter(i.metric, 1, F.pct(i.metric), i.status === 'conforme' ? 'good' : i.status === 'ecart' ? 'bad' : 'warn') : ''}</div></div>`;
      })}</div>` : ''}</section>`;
  }
  function confTab(vs, items, score, ctx) {
    var shown = items.filter(function (i) {
      if (vs.scope && i.scope !== vs.scope) return false;
      if (vs.st === 'todo') return i.status === 'ecart' || i.status === 'a_surveiller';
      return !vs.st || i.status === vs.st;
    });
    var forced = !!(vs.scope || vs.st);
    var crits = R.qualiopi.map(function (c) { return { c: c, list: shown.filter(function (i) { return i.criterion === c.n; }) }; }).filter(function (x) { return x.list.length; });
    return h`${heroCard(items, score)}
      <div class="filters" style="margin-top:16px">
        <select class="select" data-input="vs" data-page="qualite" data-key="scope" aria-label="Périmètre d’application">${h`<option value="">Tous les périmètres</option>`}${Object.keys(SCOPES).map(function (k) { return h`<option value="${k}" ${vs.scope === k ? TR.raw('selected') : ''}>${SCOPES[k]}</option>`; })}</select>
        ${ui.seg('qualite', 'st', [{ id: '', label: 'Tous' }, { id: 'todo', label: 'À traiter' }, { id: 'conforme', label: 'Conformes' }, { id: 'na', label: 'Non applicables' }], vs.st)}
        <span class="grow"></span>${ui.btn('Tout déplier', 'ql.crit.all', { mode: 'open' }, { sm: true })}${ui.btn('Tout replier', 'ql.crit.all', { mode: 'close' }, { sm: true })}</div>
      <div class="ql-crits">${crits.length ? crits.map(function (x) { return critSection(x.c, x.list, forced || !!vs.open[x.c.n], ctx); }) : ui.empty('Aucun indicateur', 'Aucun indicateur ne correspond à ce filtre.')}</div>`;
  }

  /* ---------- Réclamations ---------- */
  function dueOf(c) { return D.addWorkdays(c.date, 5); } // délai cible : 5 jours ouvrés
  function indFilterChip(vs) {
    return vs.ind ? h`<span class="pill pill--accent">Indicateur ${vs.ind}</span>${ui.btn('Retirer le filtre', 'ql.ind.clear', null, { sm: true })}` : '';
  }
  function recTab(vs, complaints) {
    var T = D.today();
    var rows = complaints.filter(function (c) {
      if (vs.ind && String(c.indicator) !== String(vs.ind)) return false;
      return vs.rec === 'toutes' || (vs.rec === 'ouvertes' ? c.status !== 'close' : c.status === 'close');
    });
    rows = TR.sortBy(rows, function (c) { return c.date; }, true);
    rows = TR.sortBy(rows, function (c) { return c.status === 'close' ? 1 : 0; });
    return h`<div class="stack">${ui.card({
      title: 'Réclamations', cls: 'ql-card', sub: F.plural(rows.length, 'réclamation') + ' · délai cible de traitement : 5 jours ouvrés', flush: true,
      actions: h`${indFilterChip(vs)}${ui.seg('qualite', 'rec', [{ id: 'toutes', label: 'Toutes' }, { id: 'ouvertes', label: 'Ouvertes' }, { id: 'closes', label: 'Clôturées' }], vs.rec)}${ui.btn('Nouvelle réclamation', 'ql.rec.new', null, { sm: true, tone: 'primary', icon: 'plus' })}`,
      body: ui.table({
        rows: rows, empty: ui.empty('Aucune réclamation', 'Aucune réclamation ne correspond à ce filtre.'),
        cols: [
          { label: 'Réclamation', cell: function (c) { return h`<div class="mono strong">${c.id}</div><div class="ql-sub">${F.date(c.date, 'court')} · ${c.origin}</div>`; } },
          { label: 'Objet et session', cell: function (c) {
            var s = c.sessionId ? sessOf(c.sessionId) : null;
            return h`<div class="strong" style="max-width:380px;white-space:normal">${c.subject}</div>${s ? h`<div class="ql-sub">${lk('session', s.id, S.name('programmes', s.programmeId) + ' — ' + s.label)}</div>` : h`<div class="ql-sub">Sans session précise</div>`}`;
          } },
          { label: 'Gravité', cell: function (c) { return ui.pill(c.severity, c.severity === 'Majeure' ? 'bad' : 'neutral'); } },
          { label: 'Indicateur', cell: function (c) { return h`<div class="strong">n° ${c.indicator}</div><div class="ql-sub ql-clamp" style="max-width:230px;white-space:normal">${short(indLabel(c.indicator), 70)}</div>`; } },
          { label: 'Échéance', cls: 'nowrap', cell: function (c) {
            if (c.status === 'close') return h`<span class="ql-sub">Clôturée le ${F.date(c.closedAt, 'court')}<br>en ${F.plural(Math.max(0, D.diff(c.closedAt, c.date)), 'jour')}</span>`;
            var due = dueOf(c), late = due < T;
            return h`<span class="${late ? 'ql-late' : ''}">${F.date(due, 'court')}</span><div class="ql-sub ${late ? 'ql-late' : ''}">${late ? 'en retard · ' : ''}${F.rel(due)}</div>`;
          } },
          { label: 'Statut', cell: function (c) { return cPill(c.status); } },
          { label: '', cell: function (c) {
            return h`<div class="row row--sm" style="justify-content:flex-end;flex-wrap:wrap">${c.status === 'ouverte' ? ui.btn('Prendre en charge', 'ql.rec.status', { id: c.id, status: 'en_cours' }, { sm: true }) : ''}${c.status !== 'close' ? ui.btn('Clôturer', 'ql.rec.status', { id: c.id, status: 'close' }, { sm: true, icon: 'check' }) : ui.btn('Rouvrir', 'ql.rec.status', { id: c.id, status: 'ouverte' }, { sm: true })}${c.status !== 'close' ? ui.btn('Créer une action', 'ql.act.new', { rec: c.id }, { sm: true, icon: 'plus' }) : ''}</div>`;
          } }
        ]
      })
    })}${journalCard()}</div>`;
  }
  var ORIGINS = ['Apprenant', 'Entreprise', 'Formateur', 'Financeur', 'Autre'];
  function indOptions() { var out = []; S.qualiopi().forEach(function (i) { if (i.status !== 'na') out.push({ id: i.n, label: i.n + ' — ' + short(i.label, 80) }); }); return out; }
  TR.on('ql.rec.new', function () {
    var sessions = TR.sortBy(TR.all('sessions').filter(function (s) { return S.inScope(s) && s.status !== 'annulee'; }), function (s) { return s.start; }, true);
    ui.modal({
      title: 'Nouvelle réclamation', size: 'lg',
      body: h`<form data-submit="ql.rec.create" class="stack"><div class="form-grid">
        ${ui.field('Session concernée', ui.select('sessionId', sessions.map(function (s) { return { id: s.id, label: S.sessionLabel(s) + ' (' + s.id + ')' }; }), '', { blank: 'Aucune session précise' }), null, 'span-2')}
        ${ui.field('Origine', ui.select('origin', ORIGINS, 'Apprenant'))}${ui.field('Gravité', ui.select('severity', ['Mineure', 'Majeure'], 'Mineure'))}
        ${ui.field('Indicateur Qualiopi concerné', ui.select('indicator', indOptions(), 31), 'Le traitement des réclamations relève de l’indicateur 31.', 'span-2')}
        ${ui.field('Objet de la réclamation', ui.textarea('subject', '', { required: true, placeholder: 'Décrivez la difficulté signalée, en une ou deux phrases.' }), null, 'span-2')}</div>
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Enregistrer la réclamation', null, null, { tone: 'primary', submit: true, icon: 'check' })}</div></form>`
    });
  });
  TR.onSubmit('ql.rec.create', function (v) {
    var subject = (v.subject || '').trim();
    if (!subject) return ui.toast('Décrivez l’objet de la réclamation', { tone: 'bad' });
    var c = O.complaint.create({ sessionId: v.sessionId || null, origin: v.origin, subject: subject, severity: v.severity, indicator: v.indicator });
    var vs = TR.vs('qualite'); vs.tab = 'rec'; vs.rec = 'toutes'; vs.ind = '';
    ui.closeModal();
    ui.toast('Réclamation ' + c.id + ' enregistrée', { tone: 'good', text: 'Délai cible de traitement : ' + F.date(dueOf(c), 'long') + '.' });
  });
  TR.on('ql.rec.status', function (d) {
    O.complaint.setStatus(d.id, d.status);
    ui.toast(d.status === 'close' ? 'Réclamation clôturée' : d.status === 'en_cours' ? 'Réclamation prise en charge' : 'Réclamation rouverte', { tone: 'good', text: d.id });
  });

  /* ---------- Actions d'amélioration ---------- */
  function actTab(vs) {
    var T = D.today(), all = TR.all('actions');
    var rows = all.filter(function (a) {
      if (vs.ind && String(a.indicator) !== String(vs.ind)) return false;
      if (vs.act === 'ouvertes') return a.status !== 'termine';
      if (vs.act === 'terminees') return a.status === 'termine';
      if (vs.act === 'retard') return a.status !== 'termine' && a.dueDate < T;
      return true;
    });
    rows = TR.sortBy(rows, function (a) { return (a.status === 'termine' ? '1' : '0') + a.dueDate; });
    return h`<div class="stack">${ui.card({
      title: 'Actions d’amélioration', cls: 'ql-card', sub: F.plural(rows.length, 'action') + ' · issues des réclamations, des évaluations, des audits et de la veille', flush: true,
      actions: h`${indFilterChip(vs)}${ui.seg('qualite', 'act', [{ id: 'toutes', label: 'Toutes' }, { id: 'ouvertes', label: 'Ouvertes' }, { id: 'retard', label: 'En retard' }, { id: 'terminees', label: 'Terminées' }], vs.act)}${ui.btn('Nouvelle action', 'ql.act.new', null, { sm: true, tone: 'primary', icon: 'plus' })}`,
      body: ui.table({
        rows: rows, empty: ui.empty('Aucune action', 'Aucune action ne correspond à ce filtre.'),
        cols: [
          { label: 'Action', cell: function (a) { return h`<div class="strong" style="max-width:420px;white-space:normal">${a.title}</div><div class="ql-sub"><span class="mono">${a.id}</span> · origine : ${a.origin}</div>`; } },
          { label: 'Indicateur', cell: function (a) { return h`<div class="strong">n° ${a.indicator}</div><div class="ql-sub ql-clamp" style="max-width:220px;white-space:normal">${short(indLabel(a.indicator), 64)}</div>`; } },
          { label: 'Échéance', cls: 'nowrap', cell: function (a) {
            var late = a.status !== 'termine' && a.dueDate < T;
            return h`<span class="${late ? 'ql-late' : ''}">${F.date(a.dueDate)}</span>${a.status !== 'termine' ? h`<div class="ql-sub ${late ? 'ql-late' : ''}">${late ? 'en retard · ' : ''}${F.rel(a.dueDate)}</div>` : ''}`;
          } },
          { label: 'Responsable', cell: function (a) { return staffName(a.ownerId); } },
          { label: 'Statut', cell: function (a) { return h`${aPill(a.status)}${a.status !== 'termine' && a.dueDate < T ? h` ${ui.pill('En retard', 'bad')}` : ''}`; } },
          { label: '', cell: function (a) {
            return h`<div class="row row--sm" style="justify-content:flex-end">${a.status === 'a_faire' ? ui.btn('Démarrer', 'ql.act.status', { id: a.id, status: 'en_cours' }, { sm: true }) : ''}${a.status !== 'termine' ? ui.btn('Terminer', 'ql.act.status', { id: a.id, status: 'termine' }, { sm: true, icon: 'check' }) : ui.btn('Rouvrir', 'ql.act.status', { id: a.id, status: 'en_cours' }, { sm: true })}</div>`;
          } }
        ]
      })
    })}${journalCard()}</div>`;
  }
  var ACT_ORIGINS = ['Réclamation', 'Évaluation à chaud', 'Audit interne', 'Veille réglementaire', 'Revue de direction', 'Certification'];
  TR.on('ql.act.new', function (d) {
    var rec = d.rec ? TR.get('complaints', d.rec) : null, T = D.today();
    ui.modal({
      title: 'Nouvelle action d’amélioration', size: 'lg',
      body: h`<form data-submit="ql.act.create" class="stack"><div class="form-grid">
        ${ui.field('Action à mener', ui.textarea('title', rec ? (TR.i18n.lang === 'fr' ? 'Traiter la cause : ' + rec.subject : TR.i18n.t('Traiter la cause') + (TR.i18n.lang === 'zh' ? '：' : ': ') + TR.i18n.t(rec.subject)) : '', { required: true, placeholder: 'Ce qui sera fait, de façon précise et vérifiable.' }), null, 'span-2')}
        ${ui.field('Origine', ui.select('origin', ACT_ORIGINS, rec ? 'Réclamation' : 'Audit interne'))}${ui.field('Indicateur Qualiopi', ui.select('indicator', indOptions(), rec ? rec.indicator : 32))}
        ${ui.field('Échéance', ui.input('dueDate', D.add(T, 30), { type: 'date', required: true, min: T }))}${ui.field('Responsable', ui.select('ownerId', TR.all('staff').map(function (s) { return { id: s.id, label: s.name + ' — ' + s.role }; }), 'S-14'))}</div>
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Créer l’action', null, null, { tone: 'primary', submit: true, icon: 'check' })}</div></form>`
    });
  });
  TR.onSubmit('ql.act.create', function (v) {
    var title = (v.title || '').trim();
    if (!title || !v.dueDate) return ui.toast('Précisez l’action et son échéance', { tone: 'bad' });
    var a = O.action.create({ title: title, origin: v.origin, indicator: v.indicator, dueDate: v.dueDate });
    if (v.ownerId && v.ownerId !== a.ownerId) TR.update('actions', a.id, { ownerId: v.ownerId });
    var vs = TR.vs('qualite'); vs.tab = 'act'; vs.act = 'toutes'; vs.ind = '';
    ui.closeModal();
    ui.toast('Action ' + a.id + ' créée', { tone: 'good', text: 'Échéance le ' + F.date(a.dueDate, 'long') + ', ' + staffName(v.ownerId) + '.' });
  });
  TR.on('ql.act.status', function (d) {
    var a = TR.get('actions', d.id);
    O.action.setStatus(d.id, d.status);
    O.log('Qualité', 'Action ' + d.id + ' : ' + (d.status === 'termine' ? 'terminée' : d.status === 'en_cours' ? (a.status === 'termine' ? 'rouverte' : 'démarrée') : 'à faire'), {}, { detail: a.title });
    ui.toast(d.status === 'termine' ? 'Action terminée' : 'Action mise à jour', { tone: 'good', text: d.id });
  });

  /* ---------- Journal (le fil de la qualité) ---------- */
  function journalCard() {
    var ev = S.thread({}).filter(function (e) { return e.system === 'Qualité'; });
    TR.all('complaints').forEach(function (c) {
      if (c.sessionId && !inScopeSession(c.sessionId)) return;
      ev.push({ at: c.date, system: 'Qualité', text: 'Réclamation ' + c.id + ' enregistrée', detail: c.subject, link: c.sessionId && TR.routes.session ? ['session', c.sessionId, 'Session'] : null });
      if (c.closedAt) ev.push({ at: c.closedAt, system: 'Qualité', text: 'Réclamation ' + c.id + ' clôturée' });
    });
    TR.all('evalResponses').forEach(function (r) { if (r.avg < 3 && inScopeSession(r.sessionId)) ev.push({ at: r.at, system: 'Qualité', text: 'Évaluation défavorable reçue : ' + F.dec(r.avg) + ' sur 5', detail: r.comment || null, link: ['evaluation', r.formId, 'Questionnaire'] }); });
    ev = TR.sortBy(ev, function (e) { return sortKey(e); }, true);
    return ui.card({ title: 'Le fil de la qualité', sub: 'réclamations, évaluations défavorables, actions', body: ui.thread(ev, { max: 10 }) });
  }

  /* ---------- Bilan pédagogique et financier ---------- */
  function primaryFunder(e) { var f = TR.sortBy(e.funding || [], function (x) { return x.amount; }, true)[0]; return f ? f.type : 'personnel'; }
  function bilan() {
    var T = D.today(), from = D.add(T, -365), by = {}, all = { persons: {}, hours: 0, rev: 0, sessions: {} };
    function slot(t) { return by[t] || (by[t] = { type: t, persons: {}, hours: 0, rev: 0 }); }
    TR.all('attendance').forEach(function (a) {
      if (a.status !== 'present' && a.status !== 'retard') return;
      var sc = TR.get('seances', a.seanceId); if (!sc || sc.date < from || sc.date > T) return;
      var s = sessOf(sc.sessionId); if (!s || !S.inScope(s)) return;
      var e = TR.get('enrolments', a.enrolmentId); if (!e) return;
      var x = slot(primaryFunder(e));
      x.persons[e.personId] = 1; x.hours += sc.hours; all.hours += sc.hours; all.persons[e.personId] = 1; all.sessions[s.id] = 1;
    });
    TR.all('invoices').forEach(function (i) {
      if (!S.inScope(i) || i.status === 'prevue' || i.status === 'annulee' || i.status === 'brouillon' || i.issueDate < from || i.issueDate > T) return;
      var v = S.conv(i.subtotal, i.currency); slot(i.payerType).rev += v; all.rev += v;
    });
    var rows = TR.sortBy(Object.keys(by).map(function (k) { var x = by[k]; x.n = Object.keys(x.persons).length; return x; }), function (x) { return x.rev; }, true);
    return { from: from, to: T, rows: rows, learners: Object.keys(all.persons).length, hours: all.hours, rev: all.rev, sessions: Object.keys(all.sessions).length };
  }
  function bilanText(b) {
    var cur = S.cur(), lines = ['Bilan pédagogique et financier — du ' + F.date(b.from) + ' au ' + F.date(b.to), 'Apprenants : ' + b.learners + ' · heures-stagiaires : ' + F.hours(b.hours) + ' · produits HT : ' + F.money(b.rev, cur), ''];
    b.rows.forEach(function (x) { lines.push(R.meta('funding', x.type).label + ' : ' + x.n + ' apprenants, ' + F.hours(x.hours) + ', ' + F.money(x.rev, cur)); });
    return lines.join('\n');
  }
  function bilanTab() {
    var b = bilan(), cur = S.cur();
    return h`<div class="stack">${ui.card({
      title: 'Bilan pédagogique et financier', cls: 'ql-card', sub: 'du ' + F.date(b.from) + ' au ' + F.date(b.to) + ' · ' + (S.siteId() === 'all' ? 'tous les sites' : S.name('sites', S.siteId())),
      actions: ui.btn('Copier les chiffres', 'ql.bilan.copy', null, { sm: true, icon: 'copy' }),
      body: h`${ui.kpis([
        { label: 'Apprenants formés', value: F.num(b.learners), sub: F.plural(b.sessions, 'session suivie', 'sessions suivies') },
        { label: 'Heures-stagiaires', value: F.num(b.hours), unit: ' h', sub: 'heures émargées, présents et retards' },
        { label: 'Produits de la formation', value: F.kmoney(b.rev, cur), sub: 'facturés hors taxes' }
      ])}
      <div style="margin-top:14px">${ui.table({
        rows: b.rows, empty: ui.empty('Aucune activité sur les 12 derniers mois', 'Aucune séance émargée ni facture émise sur ce périmètre.'),
        cols: [
          { label: 'Type de financeur', cell: function (x) { return h`<span class="strong">${R.meta('funding', x.type).label}</span>`; } },
          { label: 'Apprenants', cls: 'right num', cell: function (x) { return x.n; } },
          { label: 'Heures-stagiaires', cls: 'right num', cell: function (x) { return F.hours(x.hours); } },
          { label: 'Produits HT', cls: 'right num', cell: function (x) { return F.money(x.rev, cur); } },
          { label: 'Part', cls: 'right', cell: function (x) { return b.rev ? ui.meter(x.rev, b.rev, F.pct(x.rev / b.rev)) : '—'; } }
        ],
        foot: b.rows.length ? h`<tr><td>Total</td><td class="right num">${b.learners}</td><td class="right num">${F.hours(b.hours)}</td><td class="right num">${F.money(b.rev, cur)}</td><td></td></tr>` : null
      })}</div>`
    })}
    ${ui.card({ title: 'Base de calcul', cls: 'card--plain', body: h`<div class="ql-basis">Les chiffres sont recalculés à chaque affichage à partir des données réelles de la plateforme.<ul>
      <li><strong>Période</strong> : les 12 derniers mois glissants, jusqu’à aujourd’hui.</li>
      <li><strong>Apprenants</strong> : personnes ayant émargé au moins une séance (présent ou en retard) de la période. Le total compte chaque personne une fois, même financée par plusieurs financeurs.</li>
      <li><strong>Heures-stagiaires</strong> : durée de chaque séance émargée, par apprenant présent ou en retard.</li>
      <li><strong>Financeur</strong> : apprenants et heures sont rattachés au financeur principal du dossier, celui qui prend en charge la plus grande part du plan de financement.</li>
      <li><strong>Produits</strong> : factures émises sur la période, hors échéances prévues et factures annulées, par type de payeur, hors taxes, converties en ${cur === 'XOF' ? 'francs CFA' : 'euros'} selon le périmètre choisi.</li></ul></div>` })}</div>`;
  }
  TR.on('ql.bilan.copy', function () { ui.copy(bilanText(bilan()), 'Bilan copié dans le presse-papiers'); });

  /* ---------- Dossier d'audit ---------- */
  function auditText(items, score, ctx) {
    var T = D.today(), L = [], sep = '------------------------------------------------------------';
    L.push('DOSSIER DE PREUVES — AUDIT QUALIOPI', TR.db.settings.tenantName, 'Édité le ' + F.date(T, 'long') + ' · périmètre : ' + (S.siteId() === 'all' ? 'tous les sites' : S.name('sites', S.siteId())), '');
    L.push('Synthèse : ' + score.conforme + ' indicateurs conformes sur ' + score.total + ' applicables, ' + score.surveiller + ' à surveiller, ' + score.ecart + (score.ecart > 1 ? ' écarts' : ' écart') + '.', sep);
    R.qualiopi.forEach(function (c) {
      L.push('', 'CRITÈRE ' + c.n + ' — ' + c.title);
      items.filter(function (i) { return i.criterion === c.n; }).forEach(function (i) {
        L.push('', '  Indicateur ' + i.n + ' — ' + i.label, '    Statut : ' + QST[i.status][0].toUpperCase() + ' · applicabilité : ' + (SCOPES[i.scope] || i.scope));
        L.push('    Constat : ' + i.evidence);
        if (i.status !== 'na') {
          proofsOf(i.n, ctx).forEach(function (p) {
            var page = p[1].indexOf('tab:') === 0 ? 'Qualité' : (TR.routes[p[1]] ? TR.routes[p[1]].title : null);
            if (page) L.push('    Preuve : ' + p[0] + ' (écran « ' + page + ' »)');
          });
          TR.where('complaints', function (x) { return x.indicator === i.n; }).forEach(function (x) { L.push('    Réclamation ' + x.id + ' du ' + F.date(x.date) + ' : ' + x.subject + ' — ' + CST[x.status][0].toLowerCase() + (x.closedAt ? ' le ' + F.date(x.closedAt) : '')); });
          TR.where('actions', function (x) { return x.indicator === i.n; }).forEach(function (x) { L.push('    Action ' + x.id + ' (échéance ' + F.date(x.dueDate) + ') : ' + x.title + ' — ' + AST[x.status][0].toLowerCase()); });
        }
      });
    });
    L.push('', sep, 'Document établi par la plateforme à partir des données de l’organisme ; chaque preuve renvoie à l’écran où elle peut être consultée pendant l’audit.');
    return L.join('\n');
  }
  TR.on('ql.audit.open', function () {
    var items = S.qualiopi(), score = S.qualiopiScore(), text = auditText(items, score, proofCtx());
    ui.modal({
      title: 'Dossier d’audit', size: 'xl',
      body: h`<p class="muted small" style="margin-bottom:10px">Preuves rassemblées critère par critère, avec le constat chiffré de chaque indicateur, les réclamations et actions associées. Copiez ce texte dans le dossier remis à l’auditeur.</p><pre class="ql-audit" id="ql-audit-text" tabindex="0">${text}</pre>`,
      foot: h`${ui.btn('Fermer', 'modal.close')}${ui.btn('Copier le dossier', 'ql.audit.copy', null, { tone: 'primary', icon: 'copy' })}`
    });
  });
  TR.on('ql.audit.copy', function () {
    var el = document.getElementById('ql-audit-text');
    ui.copy(el ? el.textContent : auditText(S.qualiopi(), S.qualiopiScore(), proofCtx()), 'Dossier d’audit copié');
    O.log('Qualité', 'Dossier de preuves préparé pour l’audit', {}, { detail: S.qualiopiScore().conforme + ' indicateurs conformes sur ' + S.qualiopiScore().total });
  });

  /* ---------- Écran ---------- */
  function renderQualite() {
    var vs = TR.vs('qualite', { tab: 'conf', scope: '', st: '', open: null, ind: '', rec: 'toutes', act: 'toutes' });
    var items = S.qualiopi(), score = S.qualiopiScore(), T = D.today(), ctx = proofCtx();
    if (!vs.open) { vs.open = {}; items.forEach(function (i) { if (i.status === 'ecart' || i.status === 'a_surveiller') vs.open[i.criterion] = true; }); }
    var complaints = ctx.complaints, actions = ctx.actions;
    var openRec = complaints.filter(function (c) { return c.status !== 'close'; }), lateRec = openRec.filter(function (c) { return dueOf(c) < T; });
    var openAct = actions.filter(function (a) { return a.status !== 'termine'; }), lateAct = openAct.filter(function (a) { return a.dueDate < T; });
    var closed = complaints.filter(function (c) { return c.status === 'close' && c.closedAt; });
    var delay = closed.length ? TR.sum(closed, function (c) { return D.diff(c.closedAt, c.date); }) / closed.length : null;
    var tabs = [
      { id: 'conf', label: 'Conformité des indicateurs', count: score.ecart + score.surveiller || null },
      { id: 'rec', label: 'Réclamations', count: openRec.length || null },
      { id: 'act', label: 'Actions d’amélioration', count: openAct.length || null },
      { id: 'bilan', label: 'Bilan pédagogique et financier' }
    ];
    return h`${ui.pageHead({ eyebrow: 'Qualité', title: 'Qualité', sub: 'La conformité Qualiopi se lit en continu : chaque indicateur est alimenté par les données réelles de la plateforme, et les preuves sont prêtes pour l’audit.',
      actions: h`${ui.btn('Nouvelle réclamation', 'ql.rec.new', null, { icon: 'plus' })}${ui.btn('Préparer le dossier d’audit', 'ql.audit.open', null, { tone: 'primary', icon: 'documents' })}` })}
      ${ui.kpis([
        { label: 'Indicateurs en écart', value: score.ecart, sub: score.surveiller + ' à surveiller sur ' + score.total + ' applicables', tone: score.ecart ? 'bad' : score.surveiller ? 'warn' : 'good' },
        { label: 'Réclamations ouvertes', value: openRec.length, sub: lateRec.length ? F.plural(lateRec.length, 'hors du délai cible de 5 jours ouvrés', 'hors du délai cible de 5 jours ouvrés') : 'toutes dans le délai cible', tone: lateRec.length ? 'bad' : openRec.length ? 'warn' : 'good' },
        { label: 'Délai moyen de clôture', value: delay != null ? F.dec(delay) : '—', unit: delay != null ? ' jours' : '', sub: F.plural(closed.length, 'réclamation clôturée', 'réclamations clôturées') },
        { label: 'Actions d’amélioration ouvertes', value: openAct.length, sub: lateAct.length ? F.plural(lateAct.length, 'action en retard', 'actions en retard') : 'aucune en retard', tone: lateAct.length ? 'bad' : '' }
      ])}
      <div style="margin-top:18px" id="ql-top">${ui.tabs('qualite', 'tab', tabs, vs.tab)}
      ${vs.tab === 'rec' ? recTab(vs, complaints) : vs.tab === 'act' ? actTab(vs) : vs.tab === 'bilan' ? bilanTab() : confTab(vs, items, score, ctx)}</div>`;
  }
  TR.route('qualite', {
    title: 'Qualité', space: 'bo',
    nav: { group: 'Qualité', label: 'Qualité', icon: 'qualite', order: 30, badge: function () { var n = S.qualiopi().filter(function (i) { return i.status === 'ecart'; }).length; return n ? { n: n, warn: true } : null; } },
    render: renderQualite
  });

  TR.on('ql.goto', function (d) { var vs = TR.vs('qualite'); vs.tab = d.tab; vs.ind = d.ind || ''; if (location.hash !== '#qualite') TR.go('qualite'); scrollTo('ql-top'); });
  TR.on('ql.ind.clear', function () { TR.vs('qualite').ind = ''; });
  TR.on('ql.crit.toggle', function (d) { var vs = TR.vs('qualite'); vs.open[d.n] = !vs.open[d.n]; });
  TR.on('ql.crit.all', function (d) { var vs = TR.vs('qualite'); vs.open = {}; if (d.mode === 'open') R.qualiopi.forEach(function (c) { vs.open[c.n] = true; }); vs.scope = ''; vs.st = ''; });
  TR.on('ql.crit.focus', function (d) { var vs = TR.vs('qualite'); vs.tab = 'conf'; vs.scope = ''; vs.st = ''; vs.open[d.n] = true; scrollTo(d.ind ? 'ql-ind-' + d.ind : 'ql-crit-' + d.n); });
})();
