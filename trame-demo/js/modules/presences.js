/* Présences : l'émargement numérique, du suivi de la journée à la feuille d'une demi-journée.
   Écrans : « presences » (journée, absences à traiter, assiduité par session) et « emargement » (feuille d'une séance,
   avec le téléphone de l'apprenant simulé, le mode hors connexion et la classe virtuelle).
   Toute écriture passe par TR.ops.attendance / TR.ops.seance ; ici on ne calcule que de l'affichage. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  var METHODS = { smartphone: 'Téléphone', tablette: 'Tablette', visio: 'Classe virtuelle', manuel: 'Saisie par l’équipe' };
  var SHORT = { present: 'Présent', retard: 'Retard', excuse: 'Justifié', absent: 'Absent' };
  var REASONS = ['Maladie (certificat médical)', 'Obligation professionnelle', 'Raison familiale', 'Grève ou incident de transport', 'Autre motif'];
  var THRESHOLD = 0.8; // seuil d'assiduité sous lequel un financeur peut réduire sa prise en charge

  /* ---------- Utilitaires ---------- */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function nowHM() { var d = new Date(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
  function toMin(t) { return +t.slice(0, 2) * 60 + +t.slice(3, 5); }
  function hm(t) { return TR.fmt.clock(t); }
  function span(sc) { return hm(sc.start) + ' – ' + hm(sc.end); }
  function slotName(sc) { return R.slots[sc.slot].label.toLowerCase(); }
  function sess(sc) { return TR.get('sessions', sc.sessionId); }
  function virtual(sc) { return sc.roomId === 'VISIO' || sc.mode === 'distanciel'; }
  function signed(a) { return !!a && (a.status === 'present' || a.status === 'retard'); }
  function dur(min) { return Math.floor(min / 60) + ' h ' + pad2(min % 60); }
  function roster(sc) { return TR.sortBy(S.roster(sc), function (e) { var p = S.person(e.personId); return TR.norm(p.lastName + ' ' + p.firstName); }); }
  function companyOf(e) { return e.companyId ? TR.get('companies', e.companyId) : null; }
  function learnerSub(e) { var c = companyOf(e); return c ? c.name : 'À titre individuel'; }
  function attIndex() { var m = {}; TR.all('attendance').forEach(function (a) { (m[a.seanceId] = m[a.seanceId] || []).push(a); }); return m; }
  function countBy(list) { var c = { present: 0, retard: 0, excuse: 0, absent: 0, signed: 0 }; list.forEach(function (a) { c[a.status]++; if (signed(a)) c.signed++; }); return c; }
  function canSign(sc) { return sc.date <= D.today(); }
  function isPast(sc) { var T = D.today(); return sc.date < T || (sc.date === T && sc.end <= nowHM()); }
  /* État d'une feuille : l'équipe sait d'un coup d'œil ce qui reste à faire. */
  function stateOf(sc) {
    var T = D.today();
    if (sc.closed) return { id: 'closed', label: 'Clôturée', tone: 'good' };
    if (sc.date > T) return { id: 'future', label: 'À venir', tone: 'neutral' };
    if (isPast(sc)) return { id: 'toclose', label: 'À clôturer', tone: 'warn' };
    if (sc.date === T && sc.start > nowHM()) return { id: 'soon', label: 'Ouverte', tone: 'info' };
    return { id: 'live', label: 'En cours', tone: 'info' };
  }
  function toCloseCount() {
    var n = 0;
    TR.all('seances').forEach(function (sc) { if (!sc.closed && isPast(sc) && S.inScope(sess(sc))) n++; });
    return n;
  }
  function scopedStats() {
    if (S.siteId() === 'all') return S.attendanceStats({});
    var t = { total: 0, present: 0, retard: 0, excuse: 0, absent: 0 };
    TR.all('sessions').forEach(function (s) {
      if (!S.inScope(s)) return;
      var st = S.attendanceStats({ sessionId: s.id });
      ['total', 'present', 'retard', 'excuse', 'absent'].forEach(function (k) { t[k] += st[k]; });
    });
    t.rate = t.total ? (t.present + t.retard) / t.total : null;
    return t;
  }
  function seanceDays() {
    var m = {};
    TR.all('seances').forEach(function (sc) { if (S.inScope(sess(sc))) m[sc.date] = 1; });
    return Object.keys(m).sort();
  }
  function lastHeld() {
    var best = null, T = D.today();
    TR.all('seances').forEach(function (sc) { if (sc.date <= T && S.inScope(sess(sc)) && (!best || sc.date + sc.slot > best.date + best.slot)) best = sc; });
    return best;
  }

  /* ---------- État d'écran ---------- */
  function pv() { return TR.vs('presences', { tab: 'journee', day: '', q: '', session: '' }); }
  /* Simulateur de téléphone : apprenant qui tient l'appareil, mode hors connexion, file d'attente (en mémoire seulement). */
  function sim() { return TR.vs('emargement-sim', { seanceId: '', enrolId: '', done: null, offline: false, queue: [] }); }
  var pads = { learner: null, trainer: null };

  /* =====================================================================================
     Écran « Présences »
     ===================================================================================== */
  function absences() {
    var T = D.today(), from = D.add(T, -30), out = [];
    TR.all('attendance').forEach(function (a) {
      if (a.status !== 'absent') return;
      var sc = TR.get('seances', a.seanceId);
      if (!sc || sc.date < from || sc.date > T || !S.inScope(sess(sc))) return;
      var e = TR.get('enrolments', a.enrolmentId);
      if (!e || e.status === 'abandon') return;
      out.push({ a: a, sc: sc, e: e });
    });
    return TR.sortBy(out, function (r) { return r.sc.date + r.sc.slot + r.e.id; }, true);
  }

  function kpis(abs) {
    var st = scopedStats(), toClose = toCloseCount(), r = st.rate;
    return ui.kpis([
      { label: 'Taux d’assiduité', value: r == null ? '—' : F.dec(r * 100), unit: r == null ? '' : '%', tone: r == null ? null : r >= 0.9 ? 'good' : r >= 0.82 ? 'warn' : 'bad', sub: F.num(st.total) + ' émargements depuis l’ouverture des sessions' },
      { label: 'Absences non justifiées', value: F.num(abs.length), tone: abs.length ? 'warn' : 'good', sub: 'sur 30 jours · ' + F.num(st.absent) + ' au total' },
      { label: 'Retards', value: F.num(st.retard), sub: st.total ? F.pct(st.retard / st.total, true) + ' des émargements' : 'aucun émargement' },
      { label: 'Feuilles à clôturer', value: F.num(toClose), tone: toClose ? 'warn' : 'good', sub: toClose ? 'séances passées non scellées' : 'toutes les séances passées sont scellées' }
    ]);
  }

  function dayBar(vs, day) {
    var T = D.today(), days = seanceDays(), prev = null, next = null;
    days.forEach(function (d) { if (d < day) prev = d; else if (d > day && !next) next = d; });
    var rel = day === T ? 'Aujourd’hui' : F.rel(day);
    return h`<div class="pr-daybar">
      ${ui.btn('Jour précédent', 'vs', { page: 'presences', key: 'day', value: prev }, { sm: true, icon: 'back', disabled: !prev, title: prev ? 'Aller au ' + F.date(prev, 'long') : 'Aucune séance avant cette date' })}
      <div class="pr-daybar__date"><div class="pr-daybar__d">${F.date(day, 'long')}</div><div class="small muted">${rel.charAt(0).toUpperCase() + rel.slice(1)}</div></div>
      ${ui.btn('Jour suivant', 'vs', { page: 'presences', key: 'day', value: next }, { sm: true, icon: 'arrow', disabled: !next, title: next ? 'Aller au ' + F.date(next, 'long') : 'Aucune séance après cette date' })}
      ${ui.btn('Aujourd’hui', 'vs', { page: 'presences', key: 'day', value: T }, { sm: true, tone: day === T ? '' : 'primary' })}
      <input class="input input--sm pr-daybar__pick" type="date" value="${day}" aria-label="Choisir un jour" data-input="vs" data-page="presences" data-key="day">
    </div>`;
  }

  function seanceCard(sc, rows, ros) {
    var s = sess(sc), st = stateOf(sc), c = countBy(rows), site = TR.get('sites', s.siteId), tr = S.name('trainers', sc.trainerId);
    var tone = !ros.length ? null : c.signed >= ros.length ? 'good' : st.id === 'toclose' ? 'bad' : sc.date > D.today() ? null : 'thread';
    return h`<article class="pr-card pr-card--${st.id}" data-action="nav" data-page="emargement" data-id="${sc.id}">
      <div class="pr-card__top"><span class="pr-card__time">${span(sc)}</span>${ui.pill(st.label, st.tone)}</div>
      <h3 class="pr-card__title">${sc.title}</h3>
      <div class="small muted pr-card__sub">${S.sessionLabel(s)}</div>
      <div class="pr-card__meta"><span>${ui.icon('user')}${tr}</span><span>${ui.icon(virtual(sc) ? 'video' : 'pin')}${S.roomLabel(sc.roomId)}</span>${ui.chip(site ? site.name : '')}</div>
      <div class="pr-card__meter"><div class="small"><strong class="num">${c.signed} / ${ros.length}</strong> <span class="muted">signatures</span></div>${ui.progress(c.signed, ros.length, tone)}</div>
      <div class="pr-card__foot"><span class="small muted">${c.absent ? F.plural(c.absent, 'absent') : ''}${c.absent && c.retard ? ' · ' : ''}${c.retard ? F.plural(c.retard, 'retard') : ''}${!c.absent && !c.retard ? (sc.date > D.today() ? F.plural(ros.length, 'apprenant attendu', 'apprenants attendus') : c.signed ? 'Aucune absence' : 'Aucune signature pour l’instant') : ''}</span>${ui.linkBtn(sc.closed ? 'Voir la feuille' : 'Ouvrir la feuille', 'emargement', sc.id, { sm: true, tone: sc.closed ? '' : 'primary' })}</div>
    </article>`;
  }

  function dayTab(vs) {
    var day = vs.day || S.focusDay(), list = S.seancesOn(day), idx = attIndex();
    var cards = list.map(function (sc) { return seanceCard(sc, idx[sc.id] || [], roster(sc)); });
    var feed = S.recent(8);
    return h`${dayBar(vs, day)}
      <div class="grid grid--main" style="margin-top:14px">
        <div>${cards.length ? h`<div class="pr-cards">${cards}</div>` : ui.card({ body: ui.empty('Aucune séance ce jour', h`Ni cours ni examen n’est planifié le ${F.date(day, 'long')} sur ce périmètre. Utilisez les flèches pour rejoindre le jour de formation le plus proche.`) })}</div>
        ${ui.card({ title: 'Au fil de l’eau', sub: 'activité récente', body: ui.thread(feed) })}
      </div>`;
  }

  function absenceTab(vs, abs) {
    var rows = abs.filter(function (r) {
      return (!vs.session || r.sc.sessionId === vs.session) && (!vs.q || TR.match(S.name('people', r.e.personId) + ' ' + learnerSub(r.e), vs.q));
    });
    var sessions = TR.uniq(abs.map(function (r) { return r.sc.sessionId; })).map(function (id) { return { id: id, label: S.sessionLabel(TR.get('sessions', id)) }; });
    return h`<div class="filters row row--wrap" style="margin-bottom:12px">${ui.search('presences', 'q', vs.q, 'Rechercher un apprenant')}${ui.filter('presences', 'session', sessions, vs.session, 'Toutes les sessions')}<span class="small muted">${F.plural(rows.length, 'absence à traiter', 'absences à traiter')} sur les 30 derniers jours</span></div>
      ${ui.card({
        flush: true,
        body: ui.table({
          rows: rows, max: 60,
          empty: ui.empty(abs.length ? 'Aucun résultat' : 'Aucune absence à traiter', abs.length ? 'Modifiez la recherche ou le filtre.' : 'Toutes les absences des 30 derniers jours sont justifiées. Rien à relancer.'),
          cols: [
            { label: 'Apprenant', cell: function (r) { return ui.who(S.name('people', r.e.personId), learnerSub(r.e), 'sm'); } },
            { label: 'Séance manquée', cell: function (r) { return h`<div class="strong">${r.sc.title}</div><div class="sub">${F.date(r.sc.date, 'jour')} ${F.date(r.sc.date, 'court').split(' ').slice(1).join(' ')}, ${slotName(r.sc)} · ${r.sc.sessionId}</div>`; } },
            { label: 'Suivi', cell: function (r) { return r.a.employerNotifiedAt ? ui.pill('Employeur prévenu le ' + F.date(r.a.employerNotifiedAt, 'court'), 'info') : ui.pill('Non traité', 'warn'); } },
            { label: '', cls: 'right tight', cell: function (r) {
              return h`<div class="row row--sm" style="justify-content:flex-end">${ui.btn('Justifier', 'pr.justify', { seance: r.sc.id, enrol: r.e.id }, { sm: true, icon: 'check' })}${r.e.companyId && !r.a.employerNotifiedAt ? ui.btn('Prévenir l’employeur', 'pr.employer', { seance: r.sc.id, enrol: r.e.id }, { sm: true, icon: 'mail' }) : ''}</div>`;
            } }
          ]
        })
      })}`;
  }

  function sessionTab(vs) {
    var running = TR.sortBy(TR.where('sessions', function (s) { return s.status === 'en_cours' && S.inScope(s); }), function (s) { return s.id; });
    var abs = {};
    TR.all('attendance').forEach(function (a) { if (a.status === 'absent') abs[a.enrolmentId] = (abs[a.enrolmentId] || 0) + 1; });
    var low = [], lowBy = {};
    running.forEach(function (s) {
      S.enrolmentsOf(s.id).forEach(function (e) {
        if (e.status !== 'en_formation') return;
        var hr = S.hours(e);
        if (hr.planned >= 7 && hr.rate < THRESHOLD) { low.push({ e: e, s: s, hr: hr }); lowBy[s.id] = (lowBy[s.id] || 0) + 1; }
      });
    });
    low = TR.sortBy(low, function (r) { return r.hr.rate; });
    var shownLow = low.filter(function (r) { return !vs.session || r.s.id === vs.session; });
    var shownSessions = running.filter(function (s) { return !vs.session || s.id === vs.session; });
    return h`<div class="filters row row--wrap" style="margin-bottom:12px">${ui.filter('presences', 'session', running.map(function (s) { return { id: s.id, label: S.sessionLabel(s) }; }), vs.session, 'Toutes les sessions en cours')}</div>
      <div class="stack">
        ${ui.card({
          title: 'Assiduité des sessions en cours', sub: F.plural(shownSessions.length, 'session'), flush: true,
          body: ui.table({
            rows: shownSessions, compact: true, rowAction: function (s) { return { page: 'session', id: s.id }; },
            empty: ui.empty('Aucune session en cours', 'Aucune session n’est ouverte sur ce périmètre.'),
            cols: [
              { label: 'Session', cell: function (s) { return h`<div class="strong">${S.name('programmes', s.programmeId)}</div><div class="sub">${s.id} · ${s.label} · ${TR.get('sites', s.siteId).name}</div>`; } },
              { label: 'Assiduité', cell: function (s) { var st = S.attendanceStats({ sessionId: s.id }); return st.rate == null ? h`<span class="faint">—</span>` : ui.meter(st.rate, 1, F.pct(st.rate, true), st.rate >= 0.9 ? 'good' : st.rate >= 0.82 ? 'warn' : 'bad'); } },
              { label: 'Absences', cls: 'right', cell: function (s) { var st = S.attendanceStats({ sessionId: s.id }); return h`<span class="num">${F.num(st.absent)}</span>`; } },
              { label: 'Retards', cls: 'right', cell: function (s) { var st = S.attendanceStats({ sessionId: s.id }); return h`<span class="num">${F.num(st.retard)}</span>`; } },
              { label: 'Sous 80 %', cls: 'right', cell: function (s) { var n = lowBy[s.id] || 0; return n ? ui.pill(F.plural(n, 'apprenant'), 'bad') : ui.pill('Aucun', 'good'); } }
            ]
          })
        })}
        ${ui.card({
          title: 'Apprenants sous le seuil de 80 %', sub: F.plural(shownLow.length, 'apprenant'), flush: true,
          body: h`<div style="padding:0 16px 12px">${ui.callout('En dessous de 80 % d’assiduité, un financeur (OPCO, CPF, Transitions Pro) peut réduire sa prise en charge au prorata des heures non suivies, et le certificat de réalisation mentionne les heures effectives. Contactez l’apprenant et son employeur avant la fin de la session.', 'warn')}</div>${ui.table({
            rows: shownLow, max: 40, rowAction: function (r) { return { page: 'dossier', id: r.e.id }; },
            empty: ui.empty('Aucun apprenant sous le seuil', 'Tous les apprenants des sessions en cours dépassent 80 % d’assiduité.'),
            cols: [
              { label: 'Apprenant', cell: function (r) { return ui.who(S.name('people', r.e.personId), learnerSub(r.e), 'sm'); } },
              { label: 'Session', cell: function (r) { return h`<div>${S.name('programmes', r.s.programmeId)}</div><div class="sub">${r.s.id}</div>`; } },
              { label: 'Heures suivies', cls: 'right', cell: function (r) { return h`<span class="num">${F.hours(r.hr.done)} / ${F.hours(r.hr.planned)}</span>`; } },
              { label: 'Assiduité', cell: function (r) { return ui.meter(r.hr.rate, 1, F.pct(r.hr.rate), r.hr.rate < 0.65 ? 'bad' : 'warn'); } },
              { label: 'Absences', cls: 'right', cell: function (r) { return h`<span class="num">${F.num(abs[r.e.id] || 0)}</span>`; } },
              { label: '', cls: 'right tight', cell: function (r) { return ui.link('dossier', r.e.id, 'Voir le dossier'); } }
            ]
          })}`
        })}
      </div>`;
  }

  TR.route('presences', {
    title: 'Présences', space: 'bo',
    nav: { group: 'Scolarité', label: 'Présences', icon: 'presences', order: 60, badge: function () { var n = toCloseCount(); return n ? { n: n, warn: true } : null; } },
    render: function () {
      var vs = pv(), abs = absences(), toClose = toCloseCount();
      var tabs = [{ id: 'journee', label: 'Journée' }, { id: 'absences', label: 'Absences à traiter', count: abs.length }, { id: 'sessions', label: 'Par session' }];
      if (!tabs.some(function (t) { return t.id === vs.tab; })) vs.tab = 'journee';
      return h`${ui.pageHead({ eyebrow: 'Scolarité', title: 'Présences', sub: 'Émargement numérique par demi-journée : signature sur téléphone, feuille scellée à la clôture, absences signalées sans ressaisie.', actions: toClose ? ui.pill(F.plural(toClose, 'feuille') + ' à clôturer', 'warn') : '' })}
        <div class="stack">${kpis(abs)}
        <div>${ui.tabs('presences', 'tab', tabs, vs.tab)}${vs.tab === 'absences' ? absenceTab(vs, abs) : vs.tab === 'sessions' ? sessionTab(vs) : dayTab(vs)}</div></div>`;
    }
  });

  /* ---------- Justifier une absence, prévenir l'employeur ---------- */
  TR.on('pr.justify', function (d) {
    var e = TR.get('enrolments', d.enrol), sc = TR.get('seances', d.seance);
    if (!e || !sc) return;
    ui.modal({
      title: 'Justifier une absence',
      body: h`<form data-submit="pr.justify.save" data-seance="${sc.id}" data-enrol="${e.id}" class="stack">
        <div class="callout">${ui.icon('info')}<div><strong>${S.name('people', e.personId)}</strong> · ${sc.title}<br>${F.date(sc.date, 'long')}, ${slotName(sc)}. L’absence passera en « Absence justifiée » et ne comptera plus comme absence non justifiée auprès du financeur.</div></div>
        <div class="form-grid">${ui.field('Motif', ui.select('reason', REASONS, REASONS[0], { required: true }))}${ui.field('Précision (facultatif)', ui.input('detail', '', { placeholder: 'Ex. certificat transmis par e-mail' }))}</div>
        ${ui.check('proof', 'Un justificatif a été reçu et classé au dossier', true)}
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Enregistrer la justification', null, null, { tone: 'primary', icon: 'check', submit: true })}</div></form>`
    });
  });
  TR.onSubmit('pr.justify.save', function (v, d) {
    var sc = TR.get('seances', d.seance), e = TR.get('enrolments', d.enrol);
    if (!sc || !e) return;
    var a = O.attendance.set(sc.id, e.id, 'excuse');
    TR.update('attendance', a.id, { reason: v.reason, reasonDetail: v.detail || '', proof: !!v.proof, justifiedAt: D.now(), signature: null });
    O.log('Scolarité', 'Absence justifiée : ' + sc.title, { personId: e.personId, companyId: e.companyId, enrolmentId: e.id, sessionId: sc.sessionId, seanceId: sc.id }, { detail: v.reason + (v.detail ? ' — ' + v.detail : '') + (v.proof ? ', justificatif classé' : '') });
    ui.closeModal();
    ui.toast('Absence justifiée', { tone: 'good', text: S.name('people', e.personId) + ' · ' + v.reason, steps: ['Statut passé à « Absence justifiée »', 'Entrée ajoutée au fil du dossier'] });
  });

  function employerMail(e, sc) {
    var t = TR.i18n.t, fill = function (tpl, v) { return tpl.replace(/\{(\d)\}/g, function (a, k) { return v[+k]; }); };
    var c = companyOf(e), contact = c && c.contactIds && c.contactIds.length ? S.person(c.contactIds[0]) : null, p = S.person(e.personId), prog = TR.get('programmes', e.programmeId);
    return {
      to: contact ? contact.email : 'rh@' + TR.norm(c ? c.name : 'entreprise').replace(/[^a-z0-9]+/g, '-') + '.example',
      subject: 'Absence de ' + p.name + ' — ' + prog.title,
      body: [contact ? t('Bonjour ' + contact.firstName + ',') : t('Bonjour,'),
        fill(t('{0} n’était pas présent(e) à la séance « {1} » du {2} ({3}), dans le cadre de la formation {4} ({5}).'), [p.name, t(sc.title), F.date(sc.date, 'long'), t(slotName(sc)), t(prog.title), sc.sessionId]),
        t('Aucun justificatif ne nous est parvenu à ce jour. Pouvez-vous nous indiquer le motif de cette absence ? Elle sera portée à l’émargement et peut avoir une incidence sur la prise en charge par le financeur.'),
        t('Bien cordialement,') + '\n' + t('Le service scolarité') + ' — ' + TR.db.settings.tenantName].join('\n\n')
    };
  }
  TR.on('pr.employer', function (d) {
    var e = TR.get('enrolments', d.enrol), sc = TR.get('seances', d.seance);
    if (!e || !sc || !e.companyId) return;
    var m = employerMail(e, sc);
    ui.modal({
      title: 'Prévenir l’employeur', size: 'lg',
      body: h`<form data-submit="pr.employer.send" data-seance="${sc.id}" data-enrol="${e.id}" class="stack">
        <div class="callout">${ui.icon('mail')}<div>Le message est envoyé au contact formation de <strong>${companyOf(e).name}</strong>. Pour la démonstration, il est enregistré dans les e-mails envoyés sans quitter le navigateur.</div></div>
        ${ui.field('Destinataire', ui.input('to', m.to, { required: true }))}${ui.field('Objet', ui.input('subject', m.subject, { required: true }))}
        ${ui.field('Message', h`<textarea class="textarea" name="body" rows="9" required>${m.body}</textarea>`)}
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Envoyer le message', null, null, { tone: 'primary', icon: 'send', submit: true })}</div></form>`
    });
  });
  TR.onSubmit('pr.employer.send', function (v, d) {
    var sc = TR.get('seances', d.seance), e = TR.get('enrolments', d.enrol), a = TR.get('attendance', d.seance + ':' + d.enrol);
    if (!sc || !e) return;
    O.mail(v.to, v.subject, v.body, { personId: e.personId, companyId: e.companyId, enrolmentId: e.id, sessionId: sc.sessionId });
    if (a) TR.update('attendance', a.id, { employerNotifiedAt: D.today() });
    O.log('Scolarité', 'Employeur prévenu de l’absence : ' + sc.title, { personId: e.personId, companyId: e.companyId, enrolmentId: e.id, sessionId: sc.sessionId, seanceId: sc.id }, { detail: v.to });
    ui.closeModal();
    ui.toast('Message envoyé à l’employeur', { tone: 'good', text: v.to, steps: ['Copie classée dans les e-mails envoyés', 'Suivi ajouté au fil du dossier'] });
  });

  /* =====================================================================================
     Écran « Feuille d'émargement »
     ===================================================================================== */
  function queueOf(sc) { return sim().queue.filter(function (q) { return q.seanceId === sc.id; }); }
  function queued(sc, enrolId) { return queueOf(sc).some(function (q) { return q.enrolmentId === enrolId; }); }
  /* Apprenant suivant sans signature (ni file d'attente), à partir de l'apprenant courant. */
  function nextLearner(sc, ros, att, from) {
    var start = Math.max(0, ros.map(function (e) { return e.id; }).indexOf(from) + 1);
    for (var k = 0; k < ros.length; k++) {
      var e = ros[(start + k) % ros.length];
      if (e.id !== from && !signed(att[e.id]) && !queued(sc, e.id)) return e;
    }
    return null;
  }

  function segCtl(sc, e, a, off) {
    return h`<div class="pr-seg" role="group" aria-label="État de présence">${R.attendanceStatuses.map(function (st) {
      var on = !!a && a.status === st.id;
      return h`<button type="button" class="pr-seg__btn pr-seg__btn--${st.id}${on ? ' is-on' : ''}" aria-pressed="${on}" ${off ? TR.raw('disabled') : ''} data-action="pr.set" data-seance="${sc.id}" data-enrol="${e.id}" data-status="${st.id}">${SHORT[st.id]}</button>`;
    })}</div>`;
  }
  function proofCell(sc, e, a) {
    if (queued(sc, e.id)) return ui.pill('Signé hors connexion, en attente de synchronisation', 'warn');
    if (a && a.signedAt) {
      return h`<div class="pr-proof"><div><span class="num strong">${F.time(a.signedAt)}</span> <span class="muted small">· ${METHODS[a.method] || 'Saisie par l’équipe'}${a.minutes ? ' · connecté ' + dur(a.minutes) : ''}</span></div>${a.signature ? h`<img class="pr-sigthumb" src="${a.signature}" alt="Signature de ${S.name('people', e.personId)}">` : ''}</div>`;
    }
    if (a && a.status === 'excuse') return h`<span class="small muted">${a.reason || 'Absence justifiée'}${a.reasonDetail ? ' — ' + a.reasonDetail : ''}</span>`;
    if (a && a.status === 'absent') return h`<span class="small muted">Aucune signature${a.employerNotifiedAt ? ' · employeur prévenu' : ''}</span>`;
    return h`<span class="faint small">En attente de signature</span>`;
  }

  function rosterCard(sc, ros, att, st) {
    var rows = ros.map(function (e) { return att[e.id]; }).filter(Boolean), c = countBy(rows), q = queueOf(sc).length, off = sc.closed || !canSign(sc);
    var unmarked = ros.length - rows.length;
    return ui.card({
      title: 'Apprenants attendus', sub: ros.length + ' inscrits à cette séance', flush: true,
      body: h`<div class="pr-sum">
          <div class="pr-sum__bar"><div class="small"><strong class="num">${c.signed} / ${ros.length}</strong> signatures</div>${ui.progress(c.signed, ros.length, c.signed >= ros.length && ros.length ? 'good' : 'thread')}</div>
          <div class="pr-sum__pills">${ui.pill(F.plural(c.present, 'présent'), 'good')}${c.retard ? ui.pill(c.retard + ' en retard', 'warn') : ''}${c.excuse ? ui.pill(F.plural(c.excuse, 'justifié'), 'info') : ''}${c.absent ? ui.pill(F.plural(c.absent, 'absent'), 'bad') : ''}${unmarked > 0 ? ui.pill(unmarked + ' sans état', 'neutral') : ''}${q ? ui.pill(q + ' en attente de synchronisation', 'warn') : ''}</div>
        </div>
        ${ros.length ? h`<div class="pr-roster"><div class="pr-row pr-row--head"><span>Apprenant</span><span>État de présence</span><span>Signature</span></div>${ros.map(function (e) {
          var a = att[e.id];
          return h`<div class="pr-row${queued(sc, e.id) ? ' is-queued' : ''}"><div class="pr-row__who">${ui.who(S.name('people', e.personId), learnerSub(e), 'sm')}</div><div>${segCtl(sc, e, a, off)}</div><div>${proofCell(sc, e, a)}</div></div>`;
        })}</div>` : ui.empty('Personne n’est attendu', 'Aucune inscription active sur cette session.')}`
    });
  }

  /* ---------- Téléphone de l'apprenant ---------- */
  function phoneBody(sc, ros, att, sm, cur) {
    var tenant = TR.db.settings.tenantName, q = queueOf(sc).length;
    var head = h`<div class="pr-phone__org">${tenant}</div>`;
    if (sc.closed) return h`${head}<div class="pr-phone__state"><span class="pr-phone__icon pr-phone__icon--lock">${ui.icon('lock')}</span><h3>Feuille clôturée</h3><p class="small muted">L’émargement de cette séance est terminé. Rouvrez la feuille côté équipe pour corriger une signature.</p></div>`;
    if (!canSign(sc)) return h`${head}<div class="pr-phone__state"><span class="pr-phone__icon">${ui.icon('clock')}</span><h3>Pas encore ouvert</h3><p class="small muted">L’émargement s’ouvre le ${F.date(sc.date, 'long')}. Vous pourrez signer depuis ce téléphone dès le début de la séance.</p></div>`;
    if (!cur) return h`${head}<div class="pr-phone__state"><span class="pr-phone__icon">${ui.icon('user')}</span><h3>Aucun apprenant</h3><p class="small muted">Aucune inscription active ne permet d’émarger à cette séance.</p></div>`;
    var p = S.person(cur.personId), a = att[cur.id], nxt = nextLearner(sc, ros, att, cur.id), isQ = queued(sc, cur.id);
    var banner = sm.offline ? h`<div class="pr-phone__offline">${ui.icon('alert')}<span>${q ? F.plural(q, 'signature') + ' en attente de synchronisation' : 'Hors connexion : les signatures sont gardées sur ce téléphone'}</span></div>` : '';
    var nextBtn = nxt ? ui.btn('Apprenant suivant : ' + S.person(nxt.personId).firstName, 'pr.next', { id: sc.id }, { block: true, icon: 'arrow' }) : h`<p class="small muted center">Tous les apprenants attendus ont signé.</p>`;
    if (sm.done && sm.done.enrolId === cur.id && sm.done.seanceId === sc.id) {
      var o = sm.done.offline;
      return h`${head}${banner}<div class="pr-phone__state"><span class="pr-phone__icon pr-phone__icon--ok">${ui.icon('check')}</span><h3>${o ? 'Signature enregistrée' : sm.done.status === 'retard' ? 'Retard enregistré' : 'Présence enregistrée'}</h3><p class="small">${p.firstName} ${p.lastName}, ${o ? 'votre signature est conservée sur ce téléphone et sera envoyée dès le retour du réseau.' : 'votre signature est horodatée à ' + F.time(sm.done.at) + ' et rattachée à votre dossier.'}</p></div>${nextBtn}`;
    }
    if (signed(a) || isQ) {
      return h`${head}${banner}<div class="pr-phone__state"><span class="pr-phone__icon pr-phone__icon--ok">${ui.icon('check')}</span><h3>Déjà signé</h3><p class="small">${p.firstName} ${p.lastName} a déjà émargé${a && a.signedAt ? ' à ' + F.time(a.signedAt) : ' (en attente de synchronisation)'}.</p></div>${nextBtn}`;
    }
    return h`${head}${banner}<div><div class="small muted">Bonjour ${p.firstName},</div><h3>${sc.title}</h3><div class="small muted">${F.date(sc.date, 'long')} · ${span(sc)}<br>${S.roomLabel(sc.roomId)} · ${S.name('trainers', sc.trainerId)}</div></div>
      <div><div class="small strong" style="margin-bottom:4px">Signez dans le cadre</div><canvas class="sigpad pr-pad" id="pr-pad" aria-label="Zone de signature"></canvas></div>
      <div class="row"><button type="button" class="btn btn--sm" data-action="pr.pad.clear" data-pad="learner">Effacer</button><button type="button" class="btn btn--primary pr-grow" data-action="pr.sign" data-id="${sc.id}">${ui.icon('sign')}Signer ma présence</button></div>`;
  }

  function simCard(sc, ros, att) {
    var sm = sim();
    if (sm.seanceId !== sc.id) { sm.seanceId = sc.id; sm.done = null; sm.enrolId = ''; }
    var cur = TR.get('enrolments', sm.enrolId);
    if (!cur || ros.indexOf(cur) === -1) { cur = nextLearner(sc, ros, att, '') || ros[0] || null; sm.enrolId = cur ? cur.id : ''; }
    var q = queueOf(sc).length, code = 'EMG-' + sc.id.slice(4), link = 'https://emargement.trame.example/' + sc.id;
    return ui.card({
      title: 'Ce que voit l’apprenant', sub: 'simulation sur téléphone', cls: 'pr-sim',
      body: h`<div class="pr-qr"><div class="pr-qr__code">${ui.qr(code)}</div><div class="grow"><div class="small muted">Code affiché dans la salle</div><div class="mono strong">${code}</div><div class="small muted" style="margin:4px 0 8px">L’apprenant le scanne avec son téléphone : aucune application à installer.</div>${ui.btn('Copier le lien', 'pr.copy', { id: sc.id }, { sm: true, icon: 'copy' })}</div></div>
        <div class="pr-simctl"><div class="field"><label for="pr-who">Apprenant qui tient le téléphone</label><select class="select" id="pr-who" data-input="pr.who" ${ros.length ? '' : TR.raw('disabled')}>${ros.map(function (e) {
          var done = signed(att[e.id]) || queued(sc, e.id);
          return h`<option value="${e.id}" ${cur && e.id === cur.id ? TR.raw('selected') : ''}>${S.name('people', e.personId)}${done ? ' (a signé)' : ''}</option>`;
        })}</select></div>
        <label class="pr-switch"><input type="checkbox" data-input="pr.offline" ${sm.offline ? TR.raw('checked') : ''}><span class="pr-switch__track" aria-hidden="true"></span><span><strong>Hors connexion</strong><span class="small muted" style="display:block">Campus à réseau instable : les signatures sont gardées sur le téléphone puis envoyées au retour du réseau.</span></span></label></div>
        <div class="pr-phonewrap"><div class="phone pr-phone"><div class="phone__screen"><div class="phone__bar"><span>${F.time(D.now())}</span><span>${sm.offline ? 'Hors connexion' : 'Réseau 4G'}</span></div><div class="phone__body">${phoneBody(sc, ros, att, sm, cur)}</div></div></div></div>
        ${q ? h`<div class="pr-queue">${ui.icon('refresh')}<span><strong>${F.plural(q, 'signature')} en attente de synchronisation.</strong> Désactivez « Hors connexion » pour les envoyer.</span></div>` : ''}`
    });
  }

  /* ---------- Classe virtuelle : présence relevée dans le journal de connexion ---------- */
  function visioCard(sc, ros, att) {
    var log = sc.visioLog || [], off = sc.closed || !canSign(sc), by = {};
    log.forEach(function (r) { by[r.enrolmentId] = r; });
    var total = Math.round(sc.hours * 60);
    return ui.card({
      title: 'Présence à distance', sub: 'classe virtuelle Teams', cls: 'pr-sim',
      body: h`<div class="stack">
        ${ui.callout('La présence est relevée dans le journal de connexion de la classe virtuelle : « présent » à partir de 80 % de la durée, « en retard » si la connexion a eu lieu plus de 15 minutes après le début. En dessous, l’équipe tranche.', null, 'video')}
        ${ui.btn(sc.visioImportedAt ? 'Importer à nouveau les connexions' : 'Importer les connexions de la classe virtuelle', 'pr.visio', { id: sc.id }, { tone: 'primary', icon: 'download', block: true, disabled: off })}
        ${sc.visioImportedAt ? h`<div class="small muted">Dernier import : ${F.dateTime(sc.visioImportedAt)} · ${F.plural(log.length, 'connexion')}.</div>` : ''}
        ${log.length ? h`<div class="pr-vlog">${log.map(function (r) {
          var e = TR.get('enrolments', r.enrolmentId), a = att[r.enrolmentId], ok = r.minutes >= total * THRESHOLD;
          return h`<div class="pr-vlog__row"><div class="grow"><div class="strong small">${S.name('people', e.personId)}</div><div class="small muted">Connecté à ${F.time(r.joinedAt)} · ${dur(r.minutes)} sur ${dur(total)}</div></div>${ok ? ui.status('attendance', a ? a.status : 'present') : ui.pill('Durée insuffisante', 'warn')}</div>`;
        })}</div>` : ''}</div>`
    });
  }

  function trainerCard(sc) {
    var tr = TR.get('trainers', sc.trainerId), done = !!sc.trainerSignedAt, off = sc.closed || !canSign(sc);
    return ui.card({
      title: 'Signature du formateur', sub: tr ? tr.name : '',
      body: done ? h`<div class="row row--wrap"><span class="pr-phone__icon pr-phone__icon--ok pr-phone__icon--sm">${ui.icon('check')}</span><div class="grow"><div class="strong">Séance attestée par ${tr ? tr.name : 'le formateur'}</div><div class="small muted">Signée le ${F.dateTime(sc.trainerSignedAt)}, jointe à la feuille d’émargement.</div></div>${sc.trainerSignature ? h`<img class="pr-sigthumb pr-sigthumb--lg" src="${sc.trainerSignature}" alt="Signature du formateur">` : ''}</div>`
        : off ? h`<p class="small muted">${sc.closed ? 'La feuille est clôturée et aucune signature du formateur n’y figure. Rouvrez-la pour l’ajouter.' : 'Le formateur signera à partir du début de la séance.'}</p>`
        : h`<p class="small muted" style="margin-bottom:8px">Le formateur certifie avoir dispensé la séance « ${sc.title} » et la présence des apprenants signataires.</p><canvas class="sigpad pr-pad" id="pr-trainer-pad" aria-label="Signature du formateur"></canvas><div class="row" style="margin-top:10px;justify-content:flex-end">${ui.btn('Effacer', 'pr.pad.clear', { pad: 'trainer' }, { sm: true })}${ui.btn('Signer en tant que formateur', 'pr.trainer.sign', { id: sc.id }, { tone: 'primary', icon: 'sign' })}</div>`
    });
  }

  TR.route('emargement', {
    title: 'Feuille d’émargement', space: 'bo', parent: 'presences',
    render: function (id) {
      var sc = TR.get('seances', id);
      if (!sc) return h`${ui.pageHead({ crumbs: [['Présences', 'presences'], ['Séance introuvable']], title: 'Séance introuvable' })}${ui.empty('Cette séance n’existe pas', ui.link('presences', null, 'Retour aux présences'))}`;
      var s = sess(sc), p = TR.get('programmes', s.programmeId), st = stateOf(sc), ros = roster(sc), att = S.attendanceOf(sc.id), site = TR.get('sites', s.siteId);
      var off = sc.closed || !canSign(sc), prev = lastHeld();
      var callout = sc.closed ? ui.callout(h`<strong>Feuille clôturée et scellée.</strong> Elle est en lecture seule ; les heures réalisées sont à jour. Utilisez « Rouvrir » pour corriger une signature.`, 'good', 'lock')
        : !canSign(sc) ? ui.callout(h`<strong>Cette séance n’a pas encore eu lieu.</strong> L’émargement, la saisie manuelle et la clôture s’ouvrent le ${F.date(sc.date, 'long')}.${prev && prev.id !== sc.id ? h` Pour essayer la signature dès maintenant, ouvrez <a href="${ui.href('emargement', prev.id)}">la dernière séance tenue</a> et rouvrez-la.` : ''}`, 'warn') : '';
      var actions = h`${ui.btn('Feuille imprimable', 'sheet.open', { id: sc.id }, { icon: 'print' })}${sc.closed ? ui.btn('Rouvrir', 'pr.reopen', { id: sc.id }, { icon: 'refresh' }) : h`${ui.btn('Tout marquer présent', 'pr.all', { id: sc.id }, { icon: 'check', disabled: off })}${ui.btn('Clôturer la feuille', 'pr.close', { id: sc.id }, { tone: 'primary', icon: 'lock', disabled: off })}`}`;
      return h`${ui.pageHead({
        crumbs: [['Présences', 'presences'], [sc.id]], eyebrow: p.title + ' · ' + s.label, title: sc.title,
        sub: h`${F.date(sc.date, 'long')} · ${slotName(sc)}, ${span(sc)} · ${F.hours(sc.hours)}<br>${S.name('trainers', sc.trainerId)} · ${virtual(sc) ? 'classe virtuelle Teams' : S.roomLabel(sc.roomId)}${site ? ' · ' + site.name : ''} · ${ui.link('session', s.id, s.id)}`,
        actions: h`${ui.pill(st.label, st.tone)}${actions}`
      })}
      <div class="stack">${callout}
        <div class="pr-cols">
          <div class="stack">${rosterCard(sc, ros, att, st)}${trainerCard(sc)}${ui.card({ title: 'Fil de la session', sub: s.id, body: ui.thread(S.thread({ sessionId: s.id }), { max: 8 }) })}</div>
          <div class="pr-side">${virtual(sc) ? visioCard(sc, ros, att) : simCard(sc, ros, att)}</div>
        </div></div>`;
    },
    mount: function (el) {
      var l = el.querySelector('#pr-pad'), t = el.querySelector('#pr-trainer-pad');
      pads.learner = l ? ui.sigpad(l) : null;
      pads.trainer = t ? ui.sigpad(t) : null;
    }
  });

  /* ---------- Actions de la feuille ---------- */
  function openSeance(id) { var sc = TR.get('seances', id); return sc && !sc.closed && canSign(sc) ? sc : null; }

  TR.on('pr.set', function (d) {
    var sc = openSeance(d.seance), e = TR.get('enrolments', d.enrol);
    if (!sc || !e) return ui.toast('Feuille verrouillée', { tone: 'bad', text: 'Rouvrez la feuille pour modifier une présence.' });
    var a = TR.get('attendance', sc.id + ':' + e.id);
    if (a && a.status === d.status) return;
    var was = a ? a.status : null;
    a = O.attendance.set(sc.id, e.id, d.status, 'manuel');
    if (d.status === 'absent' || d.status === 'excuse') TR.update('attendance', a.id, { signature: null });
    O.log('Scolarité', 'Présence saisie par l’équipe : ' + sc.title, { personId: e.personId, enrolmentId: e.id, sessionId: sc.sessionId, seanceId: sc.id }, { detail: S.name('people', e.personId) + ' — ' + R.label('attendance', d.status) + (was ? ' (avant : ' + R.label('attendance', was).toLowerCase() + ')' : '') });
  });
  TR.on('pr.all', function (d) {
    var sc = openSeance(d.id);
    if (!sc) return;
    var att = S.attendanceOf(sc.id), n = 0;
    roster(sc).forEach(function (e) { if (!att[e.id] && !queued(sc, e.id)) { O.attendance.set(sc.id, e.id, 'present', 'manuel'); n++; } });
    if (!n) return ui.toast('Rien à marquer', { text: 'Tous les apprenants ont déjà un état de présence.' });
    O.log('Scolarité', 'Tous les apprenants marqués présents : ' + sc.title, { sessionId: sc.sessionId, seanceId: sc.id }, { detail: F.plural(n, 'apprenant') + ' marqués par l’équipe' });
    ui.toast(F.plural(n, 'apprenant') + ' marqué' + (n > 1 ? 's' : '') + ' présent' + (n > 1 ? 's' : ''), { tone: 'good', text: 'Les états déjà saisis n’ont pas été modifiés.' });
  });
  TR.on('pr.close', function (d) {
    var sc = openSeance(d.id);
    if (!sc) return;
    var ros = roster(sc), att = S.attendanceOf(sc.id), marked = ros.filter(function (e) { return att[e.id]; }).length;
    if (queueOf(sc).length) return ui.toast('Signatures en attente', { tone: 'bad', text: 'Des signatures faites hors connexion ne sont pas encore synchronisées : désactivez « Hors connexion » avant de clôturer.' });
    if (!marked) return ui.toast('Clôture impossible', { tone: 'bad', text: 'Personne n’est marqué : faites signer les apprenants ou utilisez « Tout marquer présent » avant de clôturer la feuille.' });
    var gone = ros.filter(function (e) { return !att[e.id] || att[e.id].status === 'absent'; }).length;
    ui.confirm({
      title: 'Clôturer la feuille ?',
      text: 'La feuille sera scellée et horodatée. Les ' + F.plural(ros.length - marked, 'apprenant') + ' sans état seront marqués absents, ' + F.plural(gone, 'absent') + ' recevront un e-mail leur demandant un justificatif, et les heures réalisées seront mises à jour' + (sc.trainerSignedAt ? '.' : '. Le formateur n’a pas encore signé.') + ' Vous pourrez la rouvrir si besoin.',
      okLabel: 'Clôturer la feuille',
      onOk: function () {
        var s = sess(sc);
        O.seance.close(sc.id);
        var a2 = S.attendanceOf(sc.id), c = countBy(ros.map(function (e) { return a2[e.id]; }).filter(Boolean));
        ui.toast('Feuille clôturée', { tone: 'good', text: c.signed + ' présents sur ' + ros.length, steps: ['Feuille scellée et horodatée', c.absent ? F.plural(c.absent, 'absence signalée', 'absences signalées') + ' aux apprenants' : 'Aucune absence à signaler', 'Heures réalisées mises à jour', s.status === 'terminee' ? 'Dernière séance : session terminée' : 'Entrée ajoutée au fil de la session'] });
        TR.touch();
      }
    });
  });
  TR.on('pr.reopen', function (d) {
    var sc = TR.get('seances', d.id);
    if (!sc || !sc.closed) return;
    O.seance.reopen(sc.id);
    O.log('Scolarité', 'Feuille d’émargement rouverte : ' + sc.title, { sessionId: sc.sessionId, seanceId: sc.id }, { detail: 'corrections possibles jusqu’à la prochaine clôture' });
    ui.toast('Feuille rouverte', { text: 'Les états déjà enregistrés sont conservés ; clôturez de nouveau pour sceller la feuille.' });
  });

  /* ---------- Téléphone simulé ---------- */
  TR.onInput('pr.who', function (value) { var sm = sim(); sm.enrolId = value; sm.done = null; });
  TR.on('pr.next', function (d) {
    var sc = TR.get('seances', d.id), sm = sim();
    if (!sc) return;
    var e = nextLearner(sc, roster(sc), S.attendanceOf(sc.id), sm.enrolId);
    if (!e) return ui.toast('Tous les apprenants ont signé', { tone: 'good' });
    sm.enrolId = e.id; sm.done = null;
  });
  TR.on('pr.pad.clear', function (d) { var p = pads[d.pad]; if (p) p.clear(); });
  TR.on('pr.copy', function (d) { ui.copy('https://emargement.trame.example/' + d.id, 'Lien de signature copié'); });
  TR.on('pr.sign', function (d) {
    var sc = TR.get('seances', d.id), sm = sim();
    if (!sc) return;
    if (sc.closed) return ui.toast('Feuille clôturée', { tone: 'bad', text: 'La signature n’est plus possible.' });
    if (!canSign(sc)) return ui.toast('Séance à venir', { tone: 'bad', text: 'L’émargement s’ouvre le jour de la séance.' });
    var e = TR.get('enrolments', sm.enrolId);
    if (!e) return;
    if (!pads.learner || pads.learner.isEmpty()) return ui.toast('Signature manquante', { tone: 'bad', text: 'Tracez votre signature dans le cadre avant de valider.' });
    var sig = pads.learner.data(), now = D.now();
    if (sm.offline) {
      var hhmm = now.slice(11, 16), tNow = toMin(hhmm), late = sc.date === D.today() && tNow > toMin(sc.start) + 15 && tNow < toMin(sc.end);
      sm.queue.push({ seanceId: sc.id, enrolmentId: e.id, signature: sig, at: now, status: late ? 'retard' : 'present' });
      sm.done = { enrolId: e.id, seanceId: sc.id, offline: true, at: now };
      ui.toast('Signature gardée sur le téléphone', { tone: 'thread', text: F.plural(queueOf(sc).length, 'signature') + ' en attente de synchronisation.' });
    } else {
      var a = O.attendance.sign(sc.id, e.id, 'smartphone', sig);
      sm.done = { enrolId: e.id, seanceId: sc.id, offline: false, status: a.status, at: a.signedAt };
      ui.toast('Présence enregistrée', { tone: 'good', text: S.name('people', e.personId) + ' · ' + F.time(a.signedAt) });
    }
  });
  TR.onInput('pr.offline', function (value) {
    var sm = sim();
    sm.offline = !!value;
    if (sm.offline) return ui.toast('Mode hors connexion', { tone: 'thread', text: 'Les prochaines signatures resteront sur le téléphone.' });
    var n = 0, skipped = 0;
    sm.queue.forEach(function (q) {
      var sc = TR.get('seances', q.seanceId);
      if (!sc || sc.closed) { skipped++; return; }
      var a = O.attendance.sign(q.seanceId, q.enrolmentId, 'smartphone', q.signature);
      if (a.status !== q.status) a = O.attendance.set(q.seanceId, q.enrolmentId, q.status, 'smartphone');
      TR.update('attendance', a.id, { signedAt: q.at.slice(0, 16), signature: q.signature });
      n++;
    });
    sm.queue = [];
    if (n || skipped) ui.toast(n ? F.plural(n, 'signature synchronisée', 'signatures synchronisées') : 'Réseau rétabli', { tone: 'good', text: n ? 'Les signatures gardées sur le téléphone ont été envoyées avec leur heure d’origine.' : '', steps: skipped ? [F.plural(skipped, 'signature ignorée', 'signatures ignorées') + ' : feuille clôturée entre-temps'] : null });
    else ui.toast('Réseau rétabli', { tone: 'good', text: 'Aucune signature en attente.' });
  });

  /* ---------- Signature du formateur ---------- */
  TR.on('pr.trainer.sign', function (d) {
    var sc = openSeance(d.id);
    if (!sc) return ui.toast('Feuille verrouillée', { tone: 'bad', text: 'Rouvrez la feuille pour ajouter la signature du formateur.' });
    if (!pads.trainer || pads.trainer.isEmpty()) return ui.toast('Signature manquante', { tone: 'bad', text: 'Le formateur doit signer dans le cadre.' });
    var name = S.name('trainers', sc.trainerId);
    TR.update('seances', sc.id, { trainerSignedAt: D.now(), trainerSignature: pads.trainer.data() });
    O.log('Scolarité', 'Signature du formateur : ' + sc.title, { sessionId: sc.sessionId, seanceId: sc.id, trainerId: sc.trainerId }, { detail: name + ' atteste la tenue de la séance', actor: name });
    ui.toast('Séance attestée par le formateur', { tone: 'good', text: name });
  });

  /* ---------- Classe virtuelle : import du journal de connexion (simulé) ---------- */
  TR.on('pr.visio', function (d) {
    var sc = openSeance(d.id);
    if (!sc) return;
    var seed = Array.prototype.reduce.call(sc.id, function (a, c) { return (a * 31 + c.charCodeAt(0)) >>> 0; }, 11), rnd = TR.prng(seed), total = Math.round(sc.hours * 60), att = S.attendanceOf(sc.id), log = [], n = 0, late = 0, short = 0;
    roster(sc).forEach(function (e) {
      var r = rnd(), offset = r < 0.82 ? rnd.int(0, 6) : r < 0.92 ? rnd.int(18, 34) : rnd.int(10, 30), minutes = r < 0.92 ? total - offset - rnd.int(0, 8) : rnd.int(40, 110);
      var at = toMin(sc.start) + offset, joined = sc.date + 'T' + pad2(Math.floor(at / 60)) + ':' + pad2(at % 60);
      log.push({ enrolmentId: e.id, joinedAt: joined, minutes: minutes });
      if (minutes < total * THRESHOLD) { short++; return; }
      var old = att[e.id];
      if (signed(old) && old.method !== 'visio') return;
      var a = O.attendance.set(sc.id, e.id, offset > 15 ? 'retard' : 'present', 'visio');
      TR.update('attendance', a.id, { signedAt: joined, minutes: minutes });
      n++; if (offset > 15) late++;
    });
    TR.update('seances', sc.id, { visioLog: log, visioImportedAt: D.now() });
    O.log('Scolarité', 'Connexions de la classe virtuelle importées : ' + sc.title, { sessionId: sc.sessionId, seanceId: sc.id }, { detail: F.plural(n, 'présence relevée', 'présences relevées') + (late ? ' dont ' + late + ' en retard' : '') + (short ? ', ' + F.plural(short, 'connexion insuffisante', 'connexions insuffisantes') : ''), auto: true });
    ui.toast('Connexions importées', { tone: 'good', text: F.plural(log.length, 'connexion') + ' lues dans le journal de la classe virtuelle', steps: [F.plural(n, 'présence marquée', 'présences marquées') + (late ? ' (' + late + ' en retard)' : ''), short ? F.plural(short, 'connexion trop courte', 'connexions trop courtes') + ' : à traiter par l’équipe' : 'Aucune connexion trop courte'] });
  });
})();
