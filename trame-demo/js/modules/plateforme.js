/* Plateforme : automatisations, connecteurs, paramètres.
   Ce qui remplace la colle entre les anciens outils : règles lisibles et journalisées, connecteurs documentés,
   réglages de l'organisme, reprise des données, données personnelles et journal d'audit. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  var COPY = {}; // textes à copier, indexés par clé (le rendu reste pur : seul ce tampon est alimenté)

  /* ---------- Utilitaires ---------- */
  function J(o) { return JSON.stringify(o, null, 2); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  var SYS_TONE = { 'Microsoft 365': 'info', Teams: 'info', Messagerie: 'info', LMS: 'accent', Documents: 'warn' };
  function sysTag(system) { return R.systems[system] ? ui.sys(system) : h`<span class="tag-sys tag-sys--${SYS_TONE[system] || 'neutral'}">${system}</span>`; }
  function sw(on, action, id, label) {
    return h`<button type="button" class="pf-switch${on ? ' is-on' : ''}" role="switch" aria-checked="${String(!!on)}" aria-label="${label}" data-action="${action}" data-id="${id}"><span></span></button>`;
  }
  function code(key, text, label) {
    COPY[key] = text;
    return h`<div class="pf-codewrap"><div class="pf-codewrap__bar"><button type="button" class="btn btn--sm" data-action="pf.copy" data-key="${key}" data-label="${label || 'Copié dans le presse-papiers'}">${ui.icon('copy')}Copier</button></div><pre class="pf-code" data-i18n-skip>${text}</pre></div>`;
  }
  function upn(p) { return TR.norm(p.firstName).replace(/[^a-z]/g, '') + '.' + TR.norm(p.lastName).replace(/[^a-z]/g, '') + '@apprenants.institut-demo.example'; }
  function hash(s) { var n = 7; for (var i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0; return n; }
  function runDay(r) { return String(r.at).slice(0, 10); }
  function timeOf(at) { return F.time(String(at)); }
  function ruleName(id) { return S.name('automations', id); }

  TR.on('pf.copy', function (d) { ui.copy(COPY[d.key] || '', d.label); });

  /* =====================================================================================
     AUTOMATISATIONS
     ===================================================================================== */

  /* Sujets réels proposés pour simuler une règle : { id, label, ctx } */
  function candidates(trigger) {
    var T = D.today(), out = [], i;
    function enrolCtx(e) { return { enrolment: e, person: TR.get('people', e.personId), session: TR.get('sessions', e.sessionId), programme: TR.get('programmes', e.programmeId) }; }
    if (trigger === 'lead.created') {
      TR.sortBy(TR.where('opportunities', function (o) { return o.source === 'Site web'; }), function (o) { return o.createdAt; }, true).slice(0, 6).forEach(function (o) {
        out.push({ id: o.id, label: S.name('people', o.personId) + ' · ' + S.name('programmes', o.programmeId), ctx: { opportunity: o, person: TR.get('people', o.personId), programme: TR.get('programmes', o.programmeId), personCreated: false } });
      });
    } else if (trigger === 'document.signed') {
      TR.sortBy(TR.where('documents', function (d) { return d.status === 'signe' && (d.type === 'convention' || d.type === 'contrat') && d.signedAt; }), function (d) { return d.signedAt; }, true).slice(0, 6).forEach(function (d) {
        var e = TR.get('enrolments', d.enrolmentId); if (!e) return;
        var c = enrolCtx(e); c.doc = d; out.push({ id: d.id, label: R.docTypes[d.type] + ' · ' + c.person.name, ctx: c });
      });
    } else if (trigger === 'enrolment.validated') {
      TR.sortBy(TR.where('enrolments', function (e) { return e.validatedAt; }), function (e) { return e.validatedAt; }, true).slice(0, 6).forEach(function (e) {
        var c = enrolCtx(e); out.push({ id: e.id, label: c.person.name + ' · ' + c.programme.title, ctx: c });
      });
    } else if (trigger === 'seance.closed') {
      TR.sortBy(TR.where('seances', function (x) { return x.closed; }), function (x) { return x.date + x.slot; }, true).slice(0, 6).forEach(function (sc) {
        var s = TR.get('sessions', sc.sessionId), roster = S.roster(sc), att = S.attendanceOf(sc.id);
        out.push({ id: sc.id, label: sc.title + ' · ' + F.date(sc.date, 'court'), ctx: { seance: sc, session: s, roster: roster, absent: roster.filter(function (e) { return att[e.id] && att[e.id].status === 'absent'; }) } });
      });
    } else if (trigger === 'session.completed') {
      TR.sortBy(TR.where('sessions', function (s) { return s.status === 'terminee'; }), function (s) { return s.end; }, true).slice(0, 6).forEach(function (s) {
        out.push({ id: s.id, label: S.sessionLabel(s), ctx: { session: s, programme: TR.get('programmes', s.programmeId), enrolments: TR.where('enrolments', function (e) { return e.sessionId === s.id && e.status === 'termine'; }) } });
      });
    } else if (trigger === 'invoice.overdue') {
      TR.sortBy(TR.where('invoices', function (x) { return S.invoiceState(x) === 'en_retard'; }), function (x) { return x.reminders || 0; }, true).slice(0, 6).forEach(function (x) {
        out.push({ id: x.id, label: x.id + ' · ' + x.payerLabel, ctx: { invoice: x } });
      });
    } else if (trigger === 'eval.submitted') {
      TR.sortBy(TR.all('evalResponses'), function (r) { return r.avg; }).slice(0, 6).forEach(function (r) {
        var e = TR.get('enrolments', r.enrolmentId); if (!e) return;
        out.push({ id: r.id, label: S.name('people', e.personId) + ' · ' + F.dec(r.avg) + ' sur 5', ctx: { response: r, avg: r.avg, enrolment: e, session: TR.get('sessions', r.sessionId), person: TR.get('people', e.personId) } });
      });
    } else if (trigger === 'session.atRisk') {
      TR.sortBy(TR.where('sessions', function (s) { return (s.status === 'planifiee' || s.status === 'confirmee') && s.start > T; }), function (s) { return S.seats(s.id) - s.minSize; }).slice(0, 6).forEach(function (s) {
        out.push({ id: s.id, label: S.sessionLabel(s) + ' · ' + S.seats(s.id) + ' / ' + s.minSize + ' inscrits', ctx: { session: s } });
      });
    }
    for (i = 0; i < out.length; i++) out[i].ctx.subject = out[i].label;
    return out;
  }

  /* Ce que chaque étape enverrait, sans rien écrire : miroir lisible des gestionnaires de TR.auto. */
  function simulate(op, c, a) {
    var T = D.today(), e = c.enrolment, s = c.session, p = c.person, pr = c.programme;
    switch (op) {
      case 'crm.dedupe': return 'Recherche de ' + p.email + ' : contact existant retrouvé (' + p.id + '), aucun doublon créé';
      case 'crm.assign':
        var adv = TR.where('staff', function (x) { return x.role === 'Conseiller formation' && x.siteId === c.opportunity.siteId; });
        if (!adv.length) adv = TR.where('staff', function (x) { return x.role === 'Conseiller formation'; });
        var load = function (x) { return TR.count('opportunities', function (o) { return o.ownerId === x.id && R.oppOpenStages.indexOf(o.stage) !== -1; }); };
        var owner = TR.sortBy(adv, load)[0];
        return 'Attribution de ' + c.opportunity.id + ' à ' + owner.name + ' (' + F.plural(load(owner), 'opportunité ouverte', 'opportunités ouvertes') + ' avant attribution)';
      case 'mail.send': return 'E-mail à ' + p.email + ' : « Votre demande concernant « ' + pr.title + ' » », brochure du programme en pièce jointe';
      case 'task.create':
        if (c.opportunity) return 'Tâche « Rappeler ' + p.name + ' » au conseiller, échéance ' + F.date(D.addWorkdays(T, 2), 'court');
        if (c.invoice) return c.invoice.reminders < 3 ? 'Aucune tâche à ce stade : relance n° ' + (c.invoice.reminders + 1) + ' sur 3 (tâche d’appel à la troisième)' : 'Tâche « Appeler le payeur » pour la finance, échéance ' + F.date(D.addWorkdays(T, 1), 'court');
        return 'Tâche « Relancer les opportunités ouvertes » pour le conseiller, échéance ' + F.date(D.addWorkdays(T, 1), 'court');
      case 'doc.archive': return 'Dépôt de « ' + c.doc.title + ' » dans ' + c.doc.storage;
      case 'enrol.check': var d = R.dossier(e, pr); return d.complete ? 'Dossier complet (' + d.total + ' pièces sur ' + d.total + ')' : 'Il manque : ' + d.missing.map(function (x) { return x.label; }).join(', ');
      case 'enrol.validate':
        if (e.validatedAt) return 'Aucune écriture : inscription déjà validée le ' + F.date(e.validatedAt);
        return R.dossier(e, pr).complete ? 'Passage au statut « ' + (s.status === 'en_cours' ? 'En formation' : 'Inscrit') + ' », place confirmée sur ' + s.id : 'Dossier incomplet : validation différée';
      case 'teams.notify':
        if (s && c.avg != null) return 'Message au canal qualité et au responsable pédagogique : évaluation à ' + F.dec(c.avg) + ' sur 5 sur ' + s.id;
        if (s && s.managerId) return 'Message au gestionnaire de formation ' + S.name('staff', s.managerId) + ' à propos de ' + s.id;
        return 'Message au canal de l’équipe';
      case 'm365.account': return p.m365 ? 'Compte déjà actif pour ' + p.name + ' : rien à créer' : 'Création de l’utilisateur ' + upn(p) + ' et attribution de la licence apprenant';
      case 'lms.enrol': return 'Inscription de ' + p.name + ' au cours ' + pr.lmsCourse + ', groupe ' + s.id;
      case 'doc.folder': return 'Création du dossier Dossiers/' + s.id + '/' + p.lastName.toUpperCase() + ' ' + p.firstName;
      case 'doc.convocation':
        var lead = D.diff(s.start, T);
        return lead > 21 ? 'Convocation programmée à J-21, le ' + F.date(D.add(s.start, -21), 'court') : 'Convocation envoyée à ' + p.email + ' pour le ' + F.date(s.start, 'long');
      case 'invoice.schedule':
        var have = TR.count('invoices', function (i) { return i.lines.some(function (l) { return l.enrolmentId === e.id; }); });
        if (have) return 'Échéancier déjà créé (' + F.plural(have, 'échéance') + ') : rien à générer';
        var n = 0; e.funding.forEach(function (f) { n += R.schedule(f.type, s, pr, e.validatedAt || T).length; });
        return F.plural(n, 'échéance') + ' à créer pour ' + F.money(e.price, e.currency) + ', ' + F.plural(e.funding.length, 'financeur');
      case 'attendance.lock': return 'Feuille « ' + c.seance.title + ' » horodatée et scellée';
      case 'attendance.alert': return c.absent.length ? F.plural(c.absent.length, 'absence signalée', 'absences signalées') + ' à l’apprenant et au financeur' : 'Aucune absence à signaler';
      case 'hours.update': return F.hours(c.seance.hours * (c.roster.length - c.absent.length)) + ' ajoutées aux heures réalisées (' + (c.roster.length - c.absent.length) + ' présents)';
      case 'eval.send': return 'Évaluation à chaud envoyée à ' + F.plural(c.enrolments.length, 'participant') + ', réponse attendue avant le ' + F.date(D.add(T, 14), 'court');
      case 'doc.certificates': return F.plural(c.enrolments.length, 'certificat de réalisation', 'certificats de réalisation') + ' et attestations générés' + (pr.family === 'Diplômant' || pr.family === 'Certifiant' ? ' ; diplômes après le jury' : '');
      case 'eval.plan': return 'Évaluation à froid programmée le ' + F.date(D.add(s.end, 90));
      case 'invoice.balance':
        var due = TR.count('invoices', function (i) { return i.sessionId === s.id && i.status === 'prevue' && i.issueDate <= D.add(s.end, 1); });
        return due ? F.plural(due, 'facture de solde émise', 'factures de solde émises') : 'Aucun solde à émettre';
      case 'mail.reminder': return 'Relance n° ' + ((c.invoice.reminders || 0) + 1) + ' au payeur ' + c.invoice.payerLabel + ' pour ' + F.money(S.due(c.invoice), c.invoice.currency, { cents: true }) + ' échus le ' + F.date(c.invoice.dueDate, 'court');
      case 'quality.complaint': return 'Réclamation « Évaluation défavorable (' + F.dec(c.avg) + ' sur 5) » ouverte, gravité ' + (c.avg < 2 ? 'majeure' : 'mineure');
    }
    return a.label;
  }

  function simModal(ruleId, sampleId) {
    var rule = TR.get('automations', ruleId), list = candidates(rule.trigger), cur = list.filter(function (x) { return x.id === sampleId; })[0] || list[0];
    var body;
    if (!cur) {
      body = ui.empty('Aucun sujet disponible', 'Aucune donnée ne correspond encore au déclencheur de cette règle.');
    } else {
      body = h`<div class="stack">
        ${ui.callout(h`<strong>Simulation.</strong> Rien n’est écrit ni envoyé : voici ce que la règle ferait avec ce sujet réel, étape par étape.`, null, 'play')}
        ${rule.enabled ? '' : ui.callout('Cette règle est actuellement suspendue : en conditions réelles, aucune de ces étapes ne partirait.', 'warn')}
        <div class="form-grid"><div class="field span-2"><label for="pf-sim-sample">Sujet de la simulation</label><select class="select" id="pf-sim-sample" data-input="pf.sim.sample" data-rule="${rule.id}">${list.map(function (x) { return h`<option value="${x.id}" ${x.id === cur.id ? TR.raw('selected') : ''}>${x.label}</option>`; })}</select><span class="field__hint">Déclencheur : ${rule.triggerLabel}</span></div></div>
        <ol class="pf-sim">${rule.actions.map(function (a, i) {
          return h`<li class="pf-sim__step"><span class="pf-sim__n">${i + 1}</span><div class="grow"><div class="pf-sim__head"><strong>${a.label}</strong>${sysTag(a.system)}</div><div class="pf-sim__text"><span class="pf-sim__to">Trame → ${a.system}</span>${simulate(a.op, cur.ctx, a)}</div></div></li>`;
        })}</ol></div>`;
    }
    ui.modal({ title: 'Simuler : ' + rule.name, size: 'lg', body: body, foot: ui.btn('Fermer', 'modal.close', null, { tone: 'primary' }) });
  }
  TR.on('pf.sim', function (d) { simModal(d.id); });
  TR.onInput('pf.sim.sample', function (value, d) { simModal(d.rule, value); });

  TR.on('pf.toggle', function (d) {
    var r = O.rule.toggle(d.id);
    ui.toast('Règle « ' + r.name + ' » ' + (r.enabled ? 'activée' : 'suspendue'), { tone: r.enabled ? 'good' : null, text: r.enabled ? 'Elle se déclenchera à nouveau.' : 'Ses déclencheurs ne lancent plus aucune étape.' });
  });
  TR.on('pf.rule.journal', function (d) {
    TR.vs('automatisations').rule = d.id; TR.vs('automatisations').live = 'tous'; TR.app.render();
    setTimeout(function () { var el = document.getElementById('pf-journal'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  });

  var STEP_STATUS = { ok: ['Exécutée', 'good'], 'ignoré': ['Ignorée', 'neutral'], erreur: ['En erreur', 'bad'] };
  function runState(r) { return r.steps.some(function (s) { return s.status === 'erreur'; }) ? ui.pill('En erreur', 'bad') : ui.pill('Réussie', 'good'); }

  TR.on('pf.run', function (d) {
    var r = TR.get('automationRuns', d.id), rule = TR.get('automations', r.ruleId);
    ui.modal({
      title: 'Exécution ' + r.id, size: 'lg',
      body: h`<div class="stack">
        ${ui.dl([['Règle', rule ? rule.name : r.ruleId], ['Déclencheur', rule ? rule.triggerLabel : '—'], ['Sujet', r.subject], ['Début', F.dateTime(r.at)], ['Durée', F.dec(r.durationMs / 1000) + ' s'], ['Résultat', runState(r)], ['Origine', r.live ? ui.pill('Pendant cette démonstration', 'thread') : 'Historique de la plateforme']])}
        <div><h4 style="margin-bottom:8px">Étapes</h4>${ui.table({
          rows: r.steps, compact: true,
          cols: [
            { label: '#', cls: 'tight', cell: function (s) { return r.steps.indexOf(s) + 1; } },
            { label: 'Étape', cell: function (s) { return s.label; } },
            { label: 'Système', cls: 'tight', cell: function (s) { return sysTag(s.system); } },
            { label: 'Statut', cls: 'tight', cell: function (s) { var m = STEP_STATUS[s.status] || [s.status, 'neutral']; return ui.pill(m[0], m[1]); } },
            { label: 'Détail', cell: function (s) { return s.detail || h`<span class="muted">Terminée sans anomalie</span>`; } }
          ]
        })}</div></div>`,
      foot: ui.btn('Fermer', 'modal.close', null, { tone: 'primary' })
    });
  });

  function ruleCard(rule, byRule) {
    var last = rule.lastRun;
    return h`<article class="card pf-rule${rule.enabled ? '' : ' is-off'}">
      <div class="card__head"><h3>${rule.name}</h3>${rule.enabled ? '' : ui.pill('Suspendue', 'warn')}${sw(rule.enabled, 'pf.toggle', rule.id, (rule.enabled ? 'Suspendre' : 'Activer') + ' la règle ' + rule.name)}</div>
      <div class="card__body stack--sm stack">
        <div class="pf-trigger"><span class="pf-label">Quand</span><span>${rule.triggerLabel}</span><code class="pf-code-inline">${rule.trigger}</code></div>
        <div><span class="pf-label">Alors, dans l’ordre</span>
          <ol class="pf-actions">${rule.actions.map(function (a) { return h`<li><span class="pf-actions__label">${a.label}</span>${sysTag(a.system)}</li>`; })}</ol></div>
      </div>
      <div class="card__foot pf-rule__foot"><span><strong class="num">${F.num(rule.runs)}</strong> exécutions</span><span class="muted">dernière ${last ? F.rel(String(last).slice(0, 10)) + (timeOf(last) ? ', ' + timeOf(last) : '') : 'jamais'}</span><span class="grow"></span>${ui.btn('Journal', 'pf.rule.journal', { id: rule.id }, { sm: true, tone: 'ghost', title: 'Voir les exécutions de cette règle' })}${ui.btn('Simuler', 'pf.sim', { id: rule.id }, { sm: true, icon: 'play' })}</div>
    </article>`;
  }

  TR.route('automatisations', {
    title: 'Automatisations', space: 'bo',
    nav: { group: 'Plateforme', label: 'Automatisations', icon: 'automatisations', order: 10 },
    render: function () {
      var vs = TR.vs('automatisations', { rule: '', live: 'tous', minutes: '4' });
      var T = D.today(), since = D.add(T, -30), rules = TR.all('automations');
      var runs30 = TR.where('automationRuns', function (r) { return runDay(r) >= since; });
      var failed = runs30.filter(function (r) { return r.steps.some(function (s) { return s.status === 'erreur'; }); }).length;
      var done = TR.sum(runs30, function (r) { return r.steps.filter(function (s) { return s.status === 'ok'; }).length; });
      var mins = +vs.minutes || 4, saved = (done * mins) / 60;
      var active = rules.filter(function (r) { return r.enabled; }).length;
      var all = TR.sortBy(TR.all('automationRuns'), function (r) { return r.at; }, true);
      var shown = all.filter(function (r) { return (!vs.rule || r.ruleId === vs.rule) && (vs.live !== 'live' || r.live); });
      return h`${ui.pageHead({ eyebrow: 'Plateforme', title: 'Automatisations', sub: 'Les règles qui remplacent les flux dispersés entre vos outils : chaque déclencheur, chaque étape et chaque exécution est lisible, activable et journalisé.', actions: h`<span class="muted small">${active} règles actives sur ${rules.length}</span>` })}
      ${ui.kpis([
        { label: 'Exécutions sur 30 jours', value: F.num(runs30.length), sub: F.plural(active, 'règle active', 'règles actives') },
        { label: 'Taux de réussite', value: runs30.length ? F.pct((runs30.length - failed) / runs30.length) : '—', sub: failed ? F.plural(failed, 'exécution en erreur', 'exécutions en erreur') : 'aucune exécution en erreur', tone: failed ? 'warn' : 'good' },
        { label: 'Étapes exécutées', value: F.num(done), sub: 'envois, créations, mises à jour' },
        { label: 'Saisies évitées (estimation)', value: F.dec(saved), unit: 'h', sub: 'hypothèse : ' + mins + ' min par étape automatisée', tone: 'good' }
      ])}
      <div class="filters pf-assume"><label for="f-automatisations-minutes" class="small muted">Hypothèse de temps de traitement manuel par étape</label>${ui.filter('automatisations', 'minutes', [{ id: '2', label: '2 minutes' }, { id: '4', label: '4 minutes' }, { id: '6', label: '6 minutes' }, { id: '10', label: '10 minutes' }], vs.minutes)}<span class="small muted">Estimation indicative : à ajuster selon vos équipes.</span></div>
      <div class="pf-rules" style="margin-top:16px">${rules.map(function (r) { return ruleCard(r); })}</div>
      <div id="pf-journal" style="margin-top:24px">${ui.card({
        title: 'Journal des exécutions', sub: F.plural(shown.length, 'exécution'), flush: true,
        actions: h`<div class="row row--sm row--wrap">${ui.filter('automatisations', 'rule', rules.map(function (r) { return { id: r.id, label: r.name }; }), vs.rule, 'Toutes les règles')}${ui.seg('automatisations', 'live', [{ id: 'tous', label: 'Toutes' }, { id: 'live', label: 'Pendant cette démonstration' }], vs.live)}</div>`,
        body: ui.table({
          rows: shown, max: 40, compact: true, rowAction: function (r) { return { action: 'pf.run', data: { id: r.id } }; },
          empty: vs.live === 'live' ? ui.empty('Rien pendant cette démonstration pour l’instant', 'Validez une inscription, clôturez une feuille d’émargement ou saisissez une demande : l’exécution apparaîtra ici.') : null,
          cols: [
            { label: 'Date', cls: 'nowrap', cell: function (r) { return h`${F.date(runDay(r), 'court')} <span class="muted">${timeOf(r.at)}</span>`; } },
            { label: 'Règle', cell: function (r) { return h`<span class="strong">${ruleName(r.ruleId)}</span>${r.live ? h` ${ui.pill('Démonstration', 'thread')}` : ''}`; } },
            { label: 'Sujet', cell: function (r) { return r.subject; } },
            { label: 'Systèmes', cell: function (r) { return h`<span class="pf-tags">${TR.uniq(r.steps.map(function (s) { return s.system; })).map(sysTag)}</span>`; } },
            { label: 'Durée', cls: 'right num nowrap', cell: function (r) { return F.dec(r.durationMs / 1000) + ' s'; } },
            { label: 'Résultat', cls: 'tight', cell: runState }
          ]
        })
      })}</div>`;
    }
  });

  /* =====================================================================================
     CONNECTEURS
     ===================================================================================== */
  var CAT_ORDER = ['Identité', 'Microsoft 365', 'Pédagogie', 'Documents', 'Finance', 'Financement', 'CRM', 'Pilotage'];
  var CAT_NOTE = { 'Identité': 'Qui se connecte et avec quels droits', 'Microsoft 365': 'Messagerie, agendas, classes virtuelles, archivage', 'Pédagogie': 'Cours en ligne et examens', 'Documents': 'Signature des conventions et contrats', 'Finance': 'Comptabilité, factures électroniques, encaissements', 'Financement': 'Dossiers des financeurs', 'CRM': 'Origine des demandes', 'Pilotage': 'Tableaux de bord du groupe' };
  var STATUS = { connecte: ['Connecté', 'good'], a_configurer: ['À configurer', 'warn'], optionnel: ['Facultatif', 'neutral'] };

  /* Flux, données échangées et messages types de chaque connecteur. Les messages sont des exemples générés
     à partir des données de la démonstration : aucun service extérieur n'est appelé. */
  function learner() {
    var e = TR.find('enrolments', function (x) { return x.status === 'en_formation' && x.companyId; }) || TR.find('enrolments', function (x) { return x.status === 'en_formation'; }) || TR.all('enrolments')[0];
    return { e: e, p: TR.get('people', e.personId), s: TR.get('sessions', e.sessionId), g: TR.get('programmes', e.programmeId), c: e.companyId ? TR.get('companies', e.companyId) : null };
  }
  function pickInvoice(entity) { return TR.find('invoices', function (i) { return i.entityId === entity && i.status !== 'prevue' && i.status !== 'annulee'; }) || TR.find('invoices', function (i) { return i.status !== 'prevue'; }); }
  function amountText(n, cur) { return cur === 'XOF' ? String(Math.round(n)) : n.toFixed(2).replace('.', ','); }
  function ymd(iso) { return String(iso).slice(0, 10).replace(/-/g, ''); }

  var CONN = {
    entra: {
      dir: 'both', out: ['Création, mise à jour et désactivation des comptes', 'Attribution de la licence apprenant ou intervenant'], inn: ['Connexions réussies et groupes de l’utilisateur'], data: ['Identité (nom, prénom, e-mail)', 'Groupes et rôles', 'Statut du compte'],
      samples: function () { var l = learner(); return [
        { title: 'Création du compte à la validation de l’inscription', text: 'POST https://annuaire.institut-demo.example/scim/v2/Users\n' + J({ schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'], userName: upn(l.p), name: { givenName: l.p.firstName, familyName: l.p.lastName }, displayName: l.p.name, emails: [{ value: l.p.email, type: 'work' }], externalId: l.p.id, active: true, groups: ['GRP-Apprenants', 'GRP-' + l.s.id] }) },
        { title: 'Attribution de la licence', text: 'POST https://annuaire.institut-demo.example/utilisateurs/' + upn(l.p) + '/licences\n' + J({ ajouter: [{ offre: 'LICENCE-APPRENANT' }], retirer: [] }) }]; }
    },
    outlook: {
      dir: 'both', out: ['Invitations dans l’agenda des intervenants', 'E-mails transactionnels (convocations, relances, accusés de réception)'], inn: ['Disponibilités des intervenants', 'Réponses aux invitations'], data: ['Séances (date, créneau, salle)', 'Messages et pièces jointes', 'Disponibilités'],
      samples: function () { var sc = TR.find('seances', function (x) { return x.date >= D.today(); }) || TR.all('seances')[0], t = TR.get('trainers', sc.trainerId); return [
        { title: 'Invitation dans l’agenda de l’intervenant', text: 'POST https://messagerie.institut-demo.example/agendas/' + (t ? t.email : 'intervenant@exemple.example') + '/evenements\n' + J({ objet: sc.title, debut: sc.date + 'T' + sc.start + ':00', fin: sc.date + 'T' + sc.end + ':00', fuseau: 'Europe/Paris', lieu: S.roomLabel(sc.roomId), participants: [{ nom: t ? t.name : '', adresse: t ? t.email : '' }], reference: sc.id }) }]; }
    },
    teams: {
      dir: 'out', out: ['Création des classes virtuelles', 'Notifications aux équipes (alertes, nouvelles inscriptions)'], inn: [], data: ['Séances à distance', 'Liens de connexion', 'Messages d’équipe'],
      samples: function () { var sc = TR.find('seances', function (x) { return x.mode === 'distanciel' && x.date >= D.today(); }) || TR.find('seances', function (x) { return x.mode === 'distanciel'; }) || TR.all('seances')[0]; return [
        { title: 'Création de la classe virtuelle', text: 'POST https://visio.institut-demo.example/reunions\n' + J({ sujet: sc.title, debut: sc.date + 'T' + sc.start + ':00', fin: sc.date + 'T' + sc.end + ':00', fuseau: 'Europe/Paris', animateur: S.name('trainers', sc.trainerId), salleDAttente: true, reference: sc.id }) },
        { title: 'Notification au canal de l’équipe', text: 'POST https://visio.institut-demo.example/canaux/equipe-scolarite/messages\n' + J({ titre: 'Seuil d’ouverture non atteint', texte: 'Moins de participants que le minimum à J-21 : consultez la session et relancez les opportunités ouvertes.', lien: 'https://trame.institut-demo.example/#sessions' }) }]; }
    },
    sharepoint: {
      dir: 'out', out: ['Création du dossier de l’apprenant', 'Dépôt des documents signés avec leurs métadonnées'], inn: [], data: ['Arborescence Dossiers/session/apprenant', 'Documents signés (PDF)', 'Métadonnées de classement'],
      samples: function () { var l = learner(), path = 'Dossiers/' + l.s.id + '/' + l.p.lastName.toUpperCase() + ' ' + l.p.firstName; return [
        { title: 'Dépôt d’un document signé dans le dossier', text: 'PUT https://documents.institut-demo.example/fichiers/' + encodeURI(path) + '/Convention-' + l.e.id + '.pdf\n' + J({ dossier: path, nomFichier: 'Convention-' + l.e.id + '.pdf', type: 'Convention de formation', statut: 'Signé', metadonnees: { inscription: l.e.id, session: l.s.id, personne: l.p.id, conservation: '5 ans après la fin de l’action' } }) }]; }
    },
    lms: {
      dir: 'both', out: ['Inscription au cours et au groupe de la session', 'Désinscription en cas d’abandon ou d’annulation'], inn: ['Achèvement du cours', 'Notes et activités terminées'], data: ['Apprenant (e-mail, identifiant)', 'Cours et groupe', 'Achèvement et notes'],
      samples: function () { var l = learner(); return [
        { title: 'Inscription au cours et au groupe', text: 'POST https://cours.institut-demo.example/api/inscriptions\n' + J({ cours: l.g.lmsCourse, groupe: l.s.id, role: 'apprenant', utilisateur: { identifiant: upn(l.p), prenom: l.p.firstName, nom: l.p.lastName, email: l.p.email }, debut: l.s.start, fin: l.s.end }) },
        { title: 'Retour : achèvement du cours (reçu)', text: 'POST https://trame.institut-demo.example/api/entrant/achevements\n' + J({ cours: l.g.lmsCourse, utilisateur: upn(l.p), achevement: 'termine', note: 14.5, sur: 20, date: D.today() }) }]; }
    },
    signature: {
      dir: 'both', out: ['Envoi des conventions, contrats et feuilles à signer'], inn: ['Signature effectuée avec preuve et horodatage', 'Refus ou expiration'], data: ['Document à signer (PDF)', 'Signataires et ordre de signature', 'Certificat de preuve'],
      samples: function () { var l = learner(); return [
        { title: 'Envoi d’une enveloppe à signer', text: 'POST https://signature.institut-demo.example/enveloppes\n' + J({ titre: (l.c ? 'Convention de formation' : 'Contrat de formation professionnelle') + ' — ' + l.g.title, documents: [{ nom: (l.c ? 'Convention-' : 'Contrat-') + l.e.id + '.pdf', reference: l.e.id }], signataires: [{ nom: l.p.name, email: l.p.email, ordre: 1, niveau: 'avance' }].concat(l.c ? [{ nom: l.c.name, role: 'Représentant de l’entreprise', ordre: 2, niveau: 'avance' }] : []), expiration: D.add(D.today(), 15), rappels: [3, 7], retourApi: 'https://trame.institut-demo.example/api/entrant/signatures' }) },
        { title: 'Retour : document signé (reçu)', text: J({ evenement: 'document.signe', enveloppe: 'ENV-' + (hash(l.e.id) % 90000 + 10000), reference: l.e.id, signePar: l.p.name, horodatage: D.now() + ':12', empreinte: 'sha256:' + (hash(l.e.id) * 7919).toString(16).padStart(12, '0') + '…' }) }]; }
    },
    compta: {
      dir: 'out', out: ['Écritures de vente à l’émission de chaque facture', 'Écritures d’encaissement au lettrage'], inn: [], data: ['Factures et avoirs', 'Encaissements et lettrage', 'Fichier des écritures comptables'],
      samples: function () { var i = pickInvoice('FR'), ref = i.id, ht = i.subtotal, tva = i.vat; var n = ref.replace(/\D/g, '').slice(-6); var rows = ['JournalCode|JournalLib|EcritureNum|EcritureDate|CompteNum|CompteLib|CompAuxNum|CompAuxLib|PieceRef|PieceDate|EcritureLib|Debit|Credit', ['VE', 'Journal des ventes', n, ymd(i.issueDate), '411000', 'Clients', (i.companyId || i.personId || 'DIV'), i.payerLabel, ref, ymd(i.issueDate), 'Facture ' + ref, amountText(i.total, i.currency), amountText(0, i.currency)].join('|'), ['VE', 'Journal des ventes', n, ymd(i.issueDate), '706000', 'Prestations de formation', '', '', ref, ymd(i.issueDate), 'Facture ' + ref, amountText(0, i.currency), amountText(ht, i.currency)].join('|')];
        if (tva) rows.push(['VE', 'Journal des ventes', n, ymd(i.issueDate), '445710', 'TVA collectée', '', '', ref, ymd(i.issueDate), 'Facture ' + ref, amountText(0, i.currency), amountText(tva, i.currency)].join('|'));
        return [{ title: 'Écritures de la facture ' + ref + ' (extrait du fichier d’export)', text: rows.join('\n') }]; }
    },
    efacture: {
      dir: 'both', out: ['Transmission des factures aux entreprises clientes'], inn: ['Statuts de dépôt, de mise à disposition et de paiement'], data: ['Facture structurée et PDF', 'Statuts du cycle de vie'],
      samples: function () { var i = pickInvoice('FR'); return [
        { title: 'Facture structurée transmise (extrait)', text: '<CrossIndustryInvoice>\n  <ExchangedDocument>\n    <ID>' + i.id + '</ID>\n    <TypeCode>380</TypeCode>\n    <IssueDateTime>' + i.issueDate + '</IssueDateTime>\n  </ExchangedDocument>\n  <SupplyChainTradeTransaction>\n    <ApplicableHeaderTradeAgreement>\n      <SellerTradeParty><Name>' + S.name('entities', i.entityId) + '</Name></SellerTradeParty>\n      <BuyerTradeParty><Name>' + i.payerLabel + '</Name></BuyerTradeParty>\n    </ApplicableHeaderTradeAgreement>\n    <ApplicableHeaderTradeSettlement>\n      <InvoiceCurrencyCode>' + i.currency + '</InvoiceCurrencyCode>\n      <TaxBasisTotalAmount>' + i.subtotal.toFixed(2) + '</TaxBasisTotalAmount>\n      <GrandTotalAmount>' + i.total.toFixed(2) + '</GrandTotalAmount>\n      <DuePayableAmount>' + S.due(i).toFixed(2) + '</DuePayableAmount>\n      <DueDate>' + i.dueDate + '</DueDate>\n    </ApplicableHeaderTradeSettlement>\n  </SupplyChainTradeTransaction>\n</CrossIndustryInvoice>' },
        { title: 'Retour : statut de la facture (reçu)', text: J({ facture: i.id, statut: 'mise_a_disposition', horodatage: D.now() + ':00' }) }]; }
    },
    paiement: {
      dir: 'both', out: ['Création d’un lien de paiement pour chaque facture'], inn: ['Confirmation de paiement', 'Prélèvements rejetés'], data: ['Montant et référence de facture', 'Moyen de paiement', 'Confirmation de règlement'],
      samples: function () { var i = pickInvoice('FR'), p = i.personId ? TR.get('people', i.personId) : null; return [
        { title: 'Création du lien de paiement', text: 'POST https://paiement.institut-demo.example/liens\n' + J({ reference: i.id, montant: S.due(i) || i.total, devise: i.currency, libelle: 'Facture ' + i.id + ' — ' + i.payerLabel, moyens: ['carte', 'prelevement_sepa'], expiration: D.add(D.today(), 30), client: { nom: i.payerLabel, email: p ? p.email : 'comptabilite@payeur.example' }, retour: 'https://trame.institut-demo.example/#facture--' + i.id }) },
        { title: 'Retour : paiement confirmé (reçu)', text: J({ evenement: 'paiement.confirme', reference: i.id, montant: S.due(i) || i.total, devise: i.currency, moyen: 'carte', date: D.now() + ':00' }) }]; }
    },
    mobilemoney: {
      dir: 'both', out: ['Demande de paiement envoyée au téléphone du payeur'], inn: ['Confirmation de l’opérateur', 'Rapprochement automatique avec la facture'], data: ['Montant en francs CFA', 'Numéro de téléphone du payeur', 'Référence de transaction'],
      samples: function () { var i = pickInvoice('CI'), p = i.personId ? TR.get('people', i.personId) : (i.companyId ? TR.get('people', (TR.get('companies', i.companyId).contactIds || [])[0]) : null); return [
        { title: 'Demande de paiement par téléphone', text: 'POST https://encaissement.institut-demo.example/demandes\n' + J({ reference: i.id, montant: Math.round(S.due(i) || i.total), devise: 'XOF', telephone: p && p.phone ? p.phone : '+225 07 00 00 00 00', libelle: 'Facture ' + i.id, operateurs: ['tous'], delaiReponse: '10 minutes' }) },
        { title: 'Retour : transaction confirmée (reçu)', text: J({ evenement: 'transaction.confirmee', reference: i.id, montant: Math.round(S.due(i) || i.total), devise: 'XOF', transaction: 'TX-' + (hash(i.id) % 900000 + 100000), date: D.now() + ':00' }) }]; }
    },
    cpf: {
      dir: 'both', out: ['Déclaration d’entrée en formation et du service fait'], inn: ['Dossiers des titulaires à traiter', 'Statuts de validation'], data: ['Dossier du titulaire', 'Dates et durée réalisée', 'Attestation de service fait'],
      samples: function () { var e = TR.find('enrolments', function (x) { return x.funding.some(function (f) { return f.type === 'cpf'; }); }) || learner().e, s = TR.get('sessions', e.sessionId), g = TR.get('programmes', e.programmeId); var hrs = S.hours(e); return [
        { title: 'Déclaration du service fait', text: 'POST https://financeurs.institut-demo.example/dossiers/' + e.id + '/service-fait\n' + J({ dossier: e.id, titulaire: S.name('people', e.personId), formation: g.title, debut: s.start, fin: s.end, heuresPrevues: Math.round(hrs.planned), heuresRealisees: Math.round(hrs.done), assiduite: Math.round(hrs.rate * 100) + ' %', pieces: ['Certificat de réalisation', 'Feuilles d’émargement'] }) }]; }
    },
    examens: {
      dir: 'both', out: ['Création des sessions d’examen à distance et liste des candidats'], inn: ['Résultats et incidents de surveillance'], data: ['Candidats et créneaux', 'Règles de surveillance', 'Résultats'],
      samples: function () { var l = learner(); return [
        { title: 'Création d’une session d’examen surveillée', text: 'POST https://examens.institut-demo.example/sessions\n' + J({ epreuve: l.g.title + ' — examen final', creneau: { debut: D.add(l.s.end, -1) + 'T09:00:00', duree: '3 heures' }, surveillance: { identite: true, environnement: true, enregistrement: true }, candidats: [{ nom: l.p.name, email: l.p.email, amenagement: l.e.accessibility || null }], retour: 'https://trame.institut-demo.example/api/entrant/examens' }) }]; }
    },
    bi: {
      dir: 'out', out: ['Mise à disposition de jeux de données en lecture seule'], inn: [], data: ['Inscriptions, présences, facturation, satisfaction', 'Actualisation quotidienne'],
      samples: function () { var e = learner().e; return [
        { title: 'Lecture d’un jeu de données (réponse)', text: 'GET https://donnees.institut-demo.example/odata/inscriptions?$top=2&$select=id,statut,site,montant\n' + J({ valeur: TR.all('enrolments').slice(0, 2).map(function (x) { return { id: x.id, statut: R.label('enrol', x.status), site: x.siteId, montant: x.price, devise: x.currency }; }), total: TR.all('enrolments').length, actualisation: D.today() + 'T06:00:00' }) }]; }
    },
    site: {
      dir: 'in', out: [], inn: ['Demandes de brochure et de renseignements', 'Candidatures'], data: ['Coordonnées du visiteur', 'Programme et session souhaités', 'Consentement'],
      samples: function () { var o = TR.find('opportunities', function (x) { return x.source === 'Site web'; }) || TR.all('opportunities')[0], p = TR.get('people', o.personId); return [
        { title: 'Réception d’un formulaire du site', text: 'POST https://trame.institut-demo.example/api/demandes\n' + J({ programme: o.programmeId, session: o.sessionId, prenom: p.firstName, nom: p.lastName, email: p.email, entreprise: o.companyId ? S.name('companies', o.companyId) : null, places: o.seats, message: o.message || '', consentement: true }) },
        { title: 'Réponse de la plateforme', text: J({ opportunite: o.id, contact: p.id, statut: 'nouveau', accuseReception: 'envoyé' }) }]; }
    }
  };
  var DIRS = { out: 'Sortant', inn: 'Entrant', in: 'Entrant', both: 'Dans les deux sens' };

  function connCard(c) {
    var meta = CONN[c.id] || { dir: 'out', out: [], inn: [], data: [] }, st = STATUS[c.status] || STATUS.optionnel, t = c.lastTest;
    return h`<button type="button" class="card pf-conn" data-action="pf.conn" data-id="${c.id}">
      <span class="pf-conn__top"><strong>${c.name}</strong>${ui.pill(st[0], st[1])}</span>
      <span class="pf-conn__role">${c.role}</span>
      <span class="pf-conn__flow"><span class="pf-dir pf-dir--${meta.dir}">${DIRS[meta.dir]}</span>${c.metric ? h`<span class="pf-conn__metric">${c.metric}</span>` : h`<span class="muted small">${c.detail}</span>`}</span>
      <span class="pf-conn__test small ${t ? (t.ok ? 'is-ok' : 'is-ko') : 'muted'}">${t ? (t.ok ? 'Dernier test réussi ' : 'Dernier test en échec ') + F.rel(t.at.slice(0, 10)) : 'Jamais testé'}</span></button>`;
  }

  function connModal(id) {
    var c = TR.get('integrations', id), meta = CONN[id] || { dir: 'out', out: [], inn: [], data: [], samples: function () { return []; } }, st = STATUS[c.status] || STATUS.optionnel, samples = meta.samples(), t = c.lastTest;
    ui.modal({
      title: c.name, size: 'xl',
      body: h`<div class="stack">
        <div class="row row--wrap row--sm">${ui.pill(st[0], st[1])}${ui.chip(c.category)}<span class="pf-dir pf-dir--${meta.dir}">${DIRS[meta.dir]}</span>${t ? h`<span class="small ${t.ok ? 'pf-ok' : 'pf-ko'}">${t.ok ? 'Dernier test réussi' : 'Dernier test en échec'} : ${F.dateTime(t.at)}, ${t.ms} ms</span>` : h`<span class="small muted">Jamais testé</span>`}</div>
        ${ui.dl([['Rôle', c.role], ['Protocole', c.detail], ['Indicateur', c.metric || '—'], ['Données échangées', meta.data.join(' · ')]])}
        <div class="grid grid--2">
          <div class="card card--plain"><div class="card__body"><h4 class="pf-flowhead">${ui.icon('upload')}Ce que la plateforme envoie</h4>${meta.out.length ? h`<ul class="pf-list">${meta.out.map(function (x) { return h`<li>${x}</li>`; })}</ul>` : h`<p class="muted small">Rien : ce connecteur ne fait que recevoir.</p>`}</div></div>
          <div class="card card--plain"><div class="card__body"><h4 class="pf-flowhead">${ui.icon('download')}Ce que la plateforme reçoit</h4>${meta.inn.length ? h`<ul class="pf-list">${meta.inn.map(function (x) { return h`<li>${x}</li>`; })}</ul>` : h`<p class="muted small">Rien : ce connecteur ne fait qu’émettre.</p>`}</div></div>
        </div>
        <div><h4 style="margin-bottom:8px">Messages types</h4><p class="small muted" style="margin-bottom:10px">Exemples construits avec les données de cette démonstration. Les adresses sont fictives et rien n’est transmis.</p>
          <div class="stack">${samples.map(function (m, i) { return h`<div><div class="small strong" style="margin-bottom:4px">${m.title}</div>${code('conn-' + id + '-' + i, m.text, 'Message copié')}</div>`; })}</div></div>
        ${c.status === 'a_configurer' ? h`<form data-submit="pf.conn.config" data-id="${c.id}" class="card card--thread"><div class="card__body"><h4 style="margin-bottom:8px">Configurer la connexion</h4><div class="form-grid"><div class="field">${h`<label>Adresse du service</label>`}${ui.input('url', '', { required: true, placeholder: 'https://…' })}</div><div class="field"><label>Identifiant de l’organisme</label>${ui.input('account', '', { required: true, placeholder: 'Fourni par le service' })}</div></div><div style="margin-top:12px">${ui.btn('Enregistrer et activer', null, null, { tone: 'primary', submit: true, icon: 'check' })}</div></div></form>` : ''}
        <div id="pf-test" class="pf-test" aria-live="polite"></div></div>`,
      foot: h`${ui.btn('Fermer', 'modal.close')}${ui.btn('Tester la connexion', 'pf.test', { id: c.id }, { tone: 'primary', icon: 'refresh' })}`
    });
  }
  TR.on('pf.conn', function (d) { connModal(d.id); });
  TR.onSubmit('pf.conn.config', function (v, d) {
    var c = TR.update('integrations', d.id, { status: 'connecte', detail: c0(d.id).detail, configuredAt: D.now(), endpoint: v.url });
    O.log('Plateforme', 'Connecteur « ' + c.name + ' » configuré et activé', {}, { detail: 'Identifiant de l’organisme enregistré' });
    ui.toast('Connecteur activé', { tone: 'good', text: c.name + ' est maintenant connecté.' });
    connModal(d.id);
  });
  function c0(id) { return TR.get('integrations', id); }

  var testing = false;
  TR.on('pf.test', function (d) {
    if (testing) return;
    var c = c0(d.id), box = document.getElementById('pf-test'), ok = c.status === 'connecte', steps = ['Résolution du service', 'Authentification', 'Lecture d’un échantillon', 'Écriture d’un message de contrôle'], i = 0, ms = 160 + (hash(c.id) % 240);
    testing = true;
    function paint(final) {
      if (!box || !document.body.contains(box)) box = document.getElementById('pf-test');
      if (!box) return;
      var shownSteps = steps.slice(0, Math.min(i + 1, steps.length));
      box.innerHTML = h`<div class="card card--plain"><div class="card__body"><div class="row row--between" style="margin-bottom:8px"><strong>Test de connexion</strong><span class="small muted">${final ? '' : 'en cours…'}</span></div>
        ${ui.progress(final ? 100 : (i / steps.length) * 100, 100, final ? (ok ? 'good' : 'bad') : null)}
        <ul class="pf-test__steps">${shownSteps.map(function (s, k) {
          var failed = !ok && k === 1 && (final || i > 1), pending = !final && k === i;
          if (!ok && k > 1) return '';
          return h`<li class="${failed ? 'is-ko' : pending ? 'is-wait' : 'is-ok'}">${failed ? 'Échec' : pending ? '…' : 'OK'} · ${s}</li>`;
        })}</ul>
        ${final ? (ok ? ui.callout(h`<strong>Connexion établie.</strong> Réponse du service en ${ms} ms ; un échantillon a été lu et un message de contrôle accepté.`, 'good', 'check') : ui.callout(h`<strong>Connexion impossible.</strong> L’authentification a été refusée : aucune adresse ni identifiant d’organisme n’est enregistré. Renseignez le formulaire ci-dessus pour activer ce connecteur.`, 'bad')) : ''}</div></div>`.toString();
    }
    paint(false);
    (function tick() {
      setTimeout(function () {
        i++;
        var last = ok ? steps.length : 2;
        if (i < last) { paint(false); tick(); return; }
        i = last;
        TR.update('integrations', c.id, { lastTest: { at: D.now(), ok: ok, ms: ms } });
        O.log('Plateforme', 'Test de connexion « ' + c.name + ' » : ' + (ok ? 'réussi' : 'échec'), {}, { detail: ok ? 'Réponse en ' + ms + ' ms' : 'Authentification refusée, connecteur non configuré' });
        paint(true);
        testing = false;
      }, 420);
    })();
  });

  /* Comptes arrivés au terme de leur parcours : plus aucune inscription active, dernière session finie depuis plus de N jours. */
  function dueAccounts() {
    var T = D.today(), days = +TR.db.settings.deprovisionDays || 90, by = {}, out = [];
    TR.all('enrolments').forEach(function (e) { (by[e.personId] = by[e.personId] || []).push(e); });
    TR.all('people').forEach(function (p) {
      if (!p.m365 || !by[p.id]) return;
      var active = false, last = '';
      by[p.id].forEach(function (e) {
        if (['preinscrit', 'dossier_incomplet', 'admis', 'inscrit', 'en_formation'].indexOf(e.status) !== -1) active = true;
        var s = TR.get('sessions', e.sessionId); if (s && s.end > last) last = s.end;
      });
      if (!active && last && D.diff(T, last) >= days) out.push(p);
    });
    return out;
  }
  TR.onInput('pf.sso.delay', function (v) { O.settings.set({ deprovisionDays: +v }); });
  TR.on('pf.deprovision', function () {
    var list = dueAccounts();
    if (!list.length) { ui.toast('Aucun compte à désactiver', { text: 'Tous les comptes actifs correspondent à une formation en cours ou récente.' }); return; }
    ui.confirm({
      title: 'Désactiver ' + F.plural(list.length, 'compte', 'comptes') + ' ?', text: 'Le compte et la licence de chaque personne concernée seront retirés. Les dossiers, présences et certificats restent conservés.', okLabel: 'Désactiver', danger: true,
      onOk: function () {
        list.forEach(function (p) { TR.update('people', p.id, { m365: null, m365DeactivatedAt: D.today() }); });
        O.log('Plateforme', F.plural(list.length, 'compte désactivé', 'comptes désactivés') + ' après la fin de formation', {}, { detail: 'Délai de ' + (TR.db.settings.deprovisionDays || 90) + ' jours, licences libérées' });
        ui.toast(F.plural(list.length, 'compte désactivé', 'comptes désactivés'), { tone: 'good' });
      }
    });
  });

  function ssoTab() {
    var ent = TR.get('integrations', 'entra'), days = +TR.db.settings.deprovisionDays || 90;
    var actives = TR.count('people', function (p) { return p.m365; }), off = TR.count('people', function (p) { return p.m365DeactivatedAt; }), due = dueAccounts();
    var rule = TR.get('automations', 'AUTO-03');
    var recent = TR.sortBy(TR.where('automationRuns', function (r) { return r.ruleId === 'AUTO-03'; }), function (r) { return r.at; }, true).slice(0, 5);
    var groups = [['GRP-Direction', 'Direction'], ['GRP-Conseillers', 'Conseiller formation'], ['GRP-Scolarite', 'Gestionnaire de formation'], ['GRP-Finance', 'Finance'], ['GRP-Qualite', 'Qualité']];
    return h`<div class="grid grid--main">
      <div class="stack">
        ${ui.card({ title: 'Connexion avec l’annuaire de l’établissement', sub: ent ? ent.name : '', actions: ent ? ui.pill(STATUS[ent.status][0], STATUS[ent.status][1]) : '',
          body: h`<div class="stack">
            <p class="muted">Les équipes se connectent avec leur compte habituel : pas de mot de passe supplémentaire, et la politique de sécurité de l’annuaire (double authentification comprise) s’applique à Trame.</p>
            ${ui.steps([{ label: 'Ouverture de Trame', sub: 'adresse de l’école', state: 'done' }, { label: 'Redirection', sub: 'vers l’annuaire', state: 'done' }, { label: 'Authentification', sub: 'selon la politique', state: 'done' }, { label: 'Retour', sub: 'jeton signé', state: 'done' }, { label: 'Droits', sub: 'rôle selon les groupes', state: 'current' }])}
            ${ui.table({ rows: groups, compact: true, cols: [{ label: 'Groupe de l’annuaire', cell: function (g) { return h`<code class="pf-code-inline">${g[0]}</code>`; } }, { label: 'Rôle dans Trame', cell: function (g) { return g[1]; } }, { label: 'Membres', cls: 'right num', cell: function (g) { return TR.count('staff', function (x) { return x.role === g[1]; }); } }] })}
          </div>` })}
        ${ui.card({ title: 'Derniers comptes créés automatiquement', sub: rule ? rule.name : '', flush: true,
          body: recent.length ? h`<div class="list">${recent.map(function (r) { return h`<div class="list__item" data-action="pf.run" data-id="${r.id}"><div class="list__main"><div class="list__title">${r.subject}</div><div class="list__sub">${F.dateTime(r.at)} · compte et licence, inscription au cours, dossier, convocation</div></div>${runState(r)}</div>`; })}</div>` : ui.empty('Aucune création pour l’instant', 'Validez une inscription : le compte apparaît ici.') })}
      </div>
      <div class="stack">
        ${ui.card({ title: 'Cycle de vie des comptes',
          body: h`<div class="stack">
            ${ui.dl([['Comptes actifs', h`<strong class="num">${F.num(actives)}</strong>`], ['Comptes désactivés', h`<span class="num">${F.num(off)}</span>`], ['Création', h`${rule && rule.enabled ? ui.pill('Automatique', 'good') : ui.pill('Règle suspendue', 'warn')} à la validation de l’inscription`], ['Désactivation', 'Automatique après la fin de la dernière formation']])}
            <div class="field"><label for="pf-sso-delay">Délai avant désactivation</label><select class="select" id="pf-sso-delay" data-input="pf.sso.delay">${[30, 60, 90, 180].map(function (n) { return h`<option value="${n}" ${n === days ? TR.raw('selected') : ''}>${n} jours après la fin</option>`; })}</select></div>
            ${due.length ? ui.callout(h`<strong>${F.plural(due.length, 'compte arrivé', 'comptes arrivés')} à échéance.</strong> Aucune formation active, dernière session terminée depuis plus de ${days} jours.`, 'warn') : ui.callout('Aucun compte à désactiver : chaque compte actif correspond à une formation en cours ou récente.', 'good', 'check')}
            ${ui.btn(due.length ? 'Désactiver ' + F.plural(due.length, 'compte', 'comptes') : 'Rien à désactiver', 'pf.deprovision', null, { tone: due.length ? 'primary' : null, disabled: !due.length })}
          </div>` })}
        ${ui.card({ title: 'Intervenants et visiteurs', body: h`<p class="small muted">Les intervenants se connectent au portail formateur avec un compte invité créé à la signature de leur contrat de prestation. Les entreprises clientes accèdent à leur portail par lien nominatif.</p>` })}
      </div></div>`;
  }

  /* Corps d'une notification sortante : événement de la plateforme, données utiles du sujet. */
  function eventBody(trigger) {
    var c = candidates(trigger)[0], x = c ? c.ctx : {}, data;
    switch (trigger) {
      case 'lead.created': data = { opportunite: x.opportunity.id, contact: x.person.id, programme: x.programme.id, origine: x.opportunity.source, places: x.opportunity.seats, montant: x.opportunity.amount, devise: x.opportunity.currency }; break;
      case 'document.signed': data = { document: x.doc.id, type: x.doc.type, inscription: x.enrolment.id, signePar: x.doc.signedBy, signeLe: x.doc.signedAt }; break;
      case 'enrolment.validated': data = { inscription: x.enrolment.id, personne: x.person.id, session: x.session.id, programme: x.programme.id, statut: x.enrolment.status }; break;
      case 'seance.closed': data = { seance: x.seance.id, session: x.session.id, attendus: x.roster.length, absents: x.absent.length }; break;
      case 'session.completed': data = { session: x.session.id, programme: x.programme.id, participants: x.enrolments.length, fin: x.session.end }; break;
      case 'invoice.overdue': data = { facture: x.invoice.id, payeur: x.invoice.payerLabel, resteAPayer: S.due(x.invoice), devise: x.invoice.currency, echeance: x.invoice.dueDate, relances: x.invoice.reminders }; break;
      case 'eval.submitted': data = { evaluation: x.response.id, session: x.response.sessionId, moyenne: x.avg, recommandation: x.response.nps }; break;
      case 'session.atRisk': data = { session: x.session.id, inscrits: S.seats(x.session.id), minimum: x.session.minSize, debut: x.session.start }; break;
      default: data = {};
    }
    return J({ id: 'evt_' + hash(trigger).toString(16), type: trigger, version: 'v1', cree: D.now() + ':00', organisme: String(TR.db.settings.tenantShort || '').toLowerCase(), donnees: data });
  }
  TR.on('pf.event', function (d) { TR.vs('connecteurs').event = d.id; });

  function apiTab() {
    var vs = TR.vs('connecteurs'), rules = TR.all('automations'), cur = vs.event || rules[0].id, rule = TR.get('automations', cur) || rules[0];
    return h`<div class="grid grid--main">
      ${ui.card({ title: 'Événements notifiables', sub: 'repris des déclencheurs des automatisations', flush: true,
        body: ui.table({ rows: rules, compact: true, rowAction: function (r) { return { action: 'pf.event', data: { id: r.id } }; },
          cols: [
            { label: 'Événement', cell: function (r) { return h`<code class="pf-code-inline${r.id === rule.id ? ' is-on' : ''}">${r.trigger}</code>`; } },
            { label: 'Se produit quand', cell: function (r) { return r.triggerLabel; } },
            { label: 'Règle', cls: 'tight', cell: function (r) { return r.enabled ? ui.pill('Active', 'good') : ui.pill('Suspendue', 'warn'); } }
          ] }) })}
      <div class="stack">
        ${ui.card({ title: 'Exemple de notification', sub: rule.trigger, body: h`<div class="stack"><p class="small muted">Corps envoyé en JSON à l’adresse de réception de vos outils, construit avec un sujet réel de la démonstration.</p>${code('api-' + rule.id, 'POST https://outils.institut-demo.example/notifications\nContent-Type: application/json\nX-Trame-Signature: sha256=' + (hash(rule.id) * 2654435761 >>> 0).toString(16) + '…\n\n' + eventBody(rule.trigger), 'Notification copiée')}</div>` })}
        ${ui.card({ title: 'Fonctionnement', body: ui.dl([['Format', 'JSON, version v1'], ['Signature', 'En-tête signé pour authentifier l’expéditeur'], ['Reprise', 'Trois nouvelles tentatives espacées en cas d’échec'], ['Lecture', 'Point d’accès en lecture seule pour le pilotage']]) })}
      </div></div>`;
  }

  TR.route('connecteurs', {
    title: 'Connecteurs', space: 'bo',
    nav: { group: 'Plateforme', label: 'Connecteurs', icon: 'connecteurs', order: 20 },
    render: function () {
      var vs = TR.vs('connecteurs', { tab: 'carte', event: '' }), list = TR.all('integrations');
      var ok = list.filter(function (c) { return c.status === 'connecte'; }).length, todo = list.filter(function (c) { return c.status === 'a_configurer'; }).length;
      var steps = TR.sum(TR.all('automations').filter(function (r) { return r.enabled; }), function (r) { return r.actions.length; });
      var tests = list.filter(function (c) { return c.lastTest; }).sort(function (a, b) { return cmp(b.lastTest.at, a.lastTest.at); });
      var body;
      if (vs.tab === 'sso') body = ssoTab();
      else if (vs.tab === 'api') body = apiTab();
      else {
        var cats = TR.uniq(CAT_ORDER.concat(list.map(function (c) { return c.category; }))).filter(function (k) { return list.some(function (c) { return c.category === k; }); });
        body = h`<div class="stack stack--lg">${cats.map(function (k) {
          return h`<section><div class="pf-cat"><h3>${k}</h3><span class="muted small">${CAT_NOTE[k] || ''}</span></div><div class="pf-conns">${list.filter(function (c) { return c.category === k; }).map(connCard)}</div></section>`;
        })}</div>`;
      }
      return h`${ui.pageHead({ eyebrow: 'Plateforme', title: 'Connecteurs', sub: 'Une carte unique de tout ce qui est relié à la plateforme : ce qui part, ce qui revient, et la preuve que cela fonctionne.' })}
      ${ui.kpis([
        { label: 'Connecteurs actifs', value: ok, unit: ' sur ' + list.length, tone: 'good', sub: 'échanges automatiques' },
        { label: 'À configurer', value: todo, tone: todo ? 'warn' : null, sub: todo ? list.filter(function (c) { return c.status === 'a_configurer'; }).map(function (c) { return c.name; }).join(', ') : 'tout est branché' },
        { label: 'Étapes automatisées', value: steps, sub: 'dans les règles actives' },
        { label: 'Dernier test', value: tests.length ? F.rel(tests[0].lastTest.at.slice(0, 10)) : '—', sub: tests.length ? tests[0].name : 'ouvrez un connecteur pour le tester', tone: tests.length && !tests[0].lastTest.ok ? 'bad' : null }
      ])}
      <div style="margin-top:18px">${ui.tabs('connecteurs', 'tab', [{ id: 'carte', label: 'Carte des connecteurs', count: list.length }, { id: 'sso', label: 'Connexion unique et comptes' }, { id: 'api', label: 'API et notifications sortantes', count: TR.all('automations').length }], vs.tab)}${body}</div>`;
    }
  });

  /* =====================================================================================
     PARAMÈTRES
     ===================================================================================== */
  var ACCENTS = [['outremer', 'Outremer', '#2646e0'], ['emeraude', 'Émeraude', '#0b7a63'], ['grenat', 'Grenat', '#a3243b'], ['ardoise', 'Ardoise', '#33415c']];
  var ROLES = [['direction', 'Direction', 'S-01'], ['conseiller', 'Conseiller formation', 'S-03'], ['gestionnaire', 'Gestionnaire de formation', 'S-08'], ['finance', 'Finance', 'S-12'], ['qualite', 'Qualité', 'S-14']];
  var DOMAINS = [
    ['Pilotage et tableaux de bord', 'E', 'L', 'L', 'L', 'L'], ['Opportunités, comptes et contacts', 'L', 'E', 'L', 'L', 'A'], ['Catalogue et sessions', 'E', 'L', 'E', 'L', 'L'],
    ['Planning et intervenants', 'L', 'L', 'E', 'A', 'L'], ['Inscriptions et documents', 'L', 'L', 'E', 'L', 'L'], ['Présences et émargements', 'L', 'A', 'E', 'A', 'L'],
    ['Évaluations et certifications', 'L', 'A', 'E', 'A', 'E'], ['Qualité et conformité', 'L', 'A', 'L', 'A', 'E'], ['Facturation et recouvrement', 'L', 'A', 'L', 'E', 'L'],
    ['Automatisations et connecteurs', 'E', 'A', 'A', 'L', 'L'], ['Paramètres et données personnelles', 'E', 'A', 'A', 'A', 'L']
  ];
  var LEVEL = { E: ['Écriture', 'good'], L: ['Lecture', 'info'], A: ['Aucun', 'neutral'] };

  var TABS = [{ id: 'organisme', label: 'Organisme' }, { id: 'sites', label: 'Sites et entités' }, { id: 'roles', label: 'Rôles et droits' }, { id: 'reprise', label: 'Reprise des données' }, { id: 'rgpd', label: 'Données personnelles' }, { id: 'journal', label: 'Journal' }, { id: 'demo', label: 'Démonstration' }];

  /* ---------- Organisme ---------- */
  TR.onInput('pf.org.name', function (v) { if (v.trim()) O.settings.set({ tenantName: v }); });
  TR.onInput('pf.org.short', function (v) { if (v.trim()) O.settings.set({ tenantShort: v.trim().slice(0, 4).toUpperCase() }); });
  TR.on('pf.accent', function (d) { O.settings.set({ accent: d.accent }); O.log('Plateforme', 'Couleur d’accent changée : ' + d.label, {}); });

  function orgTab() {
    var s = TR.db.settings;
    return h`<div class="grid grid--2">
      ${ui.card({ title: 'Identité de l’organisme', sub: 'appliquée partout, aussitôt', body: h`<div class="stack">
        <div class="field"><label for="pf-org-name">Nom de l’organisme</label><input class="input" id="pf-org-name" value="${s.tenantName}" data-input="pf.org.name" autocomplete="off"><span class="field__hint">Apparaît dans le menu, les documents, les e-mails et les portails.</span></div>
        <div class="field"><label for="pf-org-short">Sigle</label><input class="input" id="pf-org-short" value="${s.tenantShort}" data-i18n-skip maxlength="4" style="max-width:120px" data-input="pf.org.short" autocomplete="off"><span class="field__hint">Quatre caractères au plus, utilisé dans les en-têtes des portails.</span></div>
        <div class="field"><label>Couleur d’accent</label><div class="pf-swatches" role="group" aria-label="Couleur d’accent">${ACCENTS.map(function (a) {
          return h`<button type="button" class="pf-swatch${(s.accent || 'outremer') === a[0] ? ' is-on' : ''}" aria-pressed="${String((s.accent || 'outremer') === a[0])}" data-action="pf.accent" data-accent="${a[0]}" data-label="${a[1]}"><i style="background:${a[2]}"></i>${a[1]}</button>`;
        })}</div></div>
        ${ui.callout('La démonstration utilise des données entièrement fictives : personnes, entreprises, montants et organismes sont inventés. Saisissez le nom de votre établissement pour la personnaliser sans rien importer de réel.', 'thread')}
      </div>` })}
      ${ui.card({ title: 'Aperçu', body: h`<div class="stack">
        <div class="pf-preview pf-preview--rail"><span class="pf-preview__mark" data-i18n-skip>${s.tenantShort}</span><div><div class="pf-preview__name">${s.productName}</div><div class="pf-preview__tenant">${s.tenantName}</div></div></div>
        <div class="pf-preview pf-preview--doc"><div class="pf-preview__org">${s.tenantName}</div><div class="small muted">Convocation à la formation · en-tête des documents et des e-mails</div><div style="margin-top:10px">${ui.btn('Bouton principal', null, null, { tone: 'primary' })} ${ui.pill('Statut', 'accent')} <span class="pf-prev-link">Lien</span></div></div>
        <p class="small muted">Entité française : ${S.name('entities', 'FR')} · entité ivoirienne : ${S.name('entities', 'CI')}.</p>
      </div>` })}</div>`;
  }

  /* ---------- Sites et entités ---------- */
  function sitesTab() {
    var sessions = TR.groupBy(TR.all('sessions'), function (x) { return x.siteId; }), rooms = TR.groupBy(TR.all('rooms'), function (x) { return x.siteId || ''; });
    var learners = {}; TR.all('enrolments').forEach(function (e) { if (['admis', 'inscrit', 'en_formation'].indexOf(e.status) !== -1) { (learners[e.siteId] = learners[e.siteId] || {})[e.personId] = 1; } });
    var cols = [];
    return h`<div class="stack stack--lg">
      ${ui.card({ title: 'Entités juridiques', sub: 'une facturation par entité, dans sa devise', flush: true, body: ui.table({ rows: TR.all('entities'), compact: true, cols: [
        { label: 'Entité', cell: function (x) { return h`<span class="strong">${x.name}</span><div class="sub">${x.country}</div>`; } },
        { label: 'Devise', cls: 'tight', cell: function (x) { return x.currency === 'XOF' ? 'Franc CFA' : 'Euro'; } },
        { label: 'Régime de TVA', cell: function (x) { return x.vatRate ? 'TVA à ' + F.pct(x.vatRate) : h`Exonérée<div class="sub">${x.vatNote || ''}</div>`; } },
        { label: 'Préfixe des factures', cls: 'tight', cell: function (x) { return h`<code class="pf-code-inline">${x.invoicePrefix}-${D.year(D.today())}-0001</code>`; } },
        { label: 'Déclaration d’activité', cell: function (x) { return x.nda || '—'; } }
      ] }) })}
      ${ui.card({ title: 'Sites', flush: true, body: ui.table({ rows: TR.all('sites'), compact: true, cols: [
        { label: 'Site', cell: function (x) { return h`<span class="strong">${x.name}</span><div class="sub">${x.city}, ${x.country}</div>`; } },
        { label: 'Entité', cls: 'tight', cell: function (x) { return ui.chip(x.entityId); } },
        { label: 'Salles', cls: 'right num', cell: function (x) { return (rooms[x.id] || []).length; } },
        { label: 'Sessions en cours ou à venir', cls: 'right num', cell: function (x) { return (sessions[x.id] || []).filter(function (s) { return s.status !== 'terminee' && s.status !== 'annulee'; }).length; } },
        { label: 'Sessions au total', cls: 'right num', cell: function (x) { return (sessions[x.id] || []).length; } },
        { label: 'Apprenants actifs', cls: 'right num', cell: function (x) { return F.num(Object.keys(learners[x.id] || {}).length); } }
      ] }) })}
      ${ui.card({ title: 'Salles et équipements', flush: true, body: ui.table({ rows: TR.sortBy(TR.all('rooms'), function (r) { return (r.siteId || 'ZZZ') + r.name; }), compact: true, max: 40, cols: [
        { label: 'Salle', cell: function (r) { return h`<span class="strong">${r.name}</span>`; } },
        { label: 'Site', cls: 'tight', cell: function (r) { return r.siteId ? S.name('sites', r.siteId) : 'À distance'; } },
        { label: 'Capacité', cls: 'right num', cell: function (r) { return r.capacity + ' places'; } },
        { label: 'Équipements', cell: function (r) { return h`<span class="pf-tags">${(r.equip || []).map(ui.chip)}</span>`; } }
      ] }) })}</div>`;
  }

  /* ---------- Rôles et droits ---------- */
  TR.on('pf.role', function (d) {
    O.ctx.set({ role: d.role });
    ui.toast('Vous voyez l’application comme : ' + d.label, { text: 'Les actions suivantes seront inscrites au nom de ' + O.actor() + '.', tone: 'good' });
  });
  function rolesTab() {
    var cur = TR.db.ctx.role;
    return h`<div class="stack stack--lg">
      <div class="pf-roles">${ROLES.map(function (r) {
        var st = TR.get('staff', r[2]), on = cur === r[0];
        return h`<div class="card pf-role${on ? ' is-on' : ''}"><div class="card__body stack stack--sm"><div class="row row--between"><strong>${r[1]}</strong>${on ? ui.pill('Rôle actuel', 'thread') : ''}</div>${st ? ui.who(st.name, st.title, 'sm') : ''}${on ? ui.btn('Vous voyez ce rôle', null, null, { sm: true, disabled: true }) : ui.btn('Voir l’application comme…', 'pf.role', { role: r[0], label: r[1] }, { sm: true, icon: 'eye' })}</div></div>`;
      })}</div>
      ${ui.card({ title: 'Droits par domaine', sub: 'profils proposés', flush: true, body: h`<div class="table-wrap"><table class="table table--compact pf-matrix"><thead><tr><th>Domaine</th>${ROLES.map(function (r) { return h`<th class="center${cur === r[0] ? ' is-cur' : ''}">${r[1]}</th>`; })}</tr></thead><tbody>${DOMAINS.map(function (d) {
        return h`<tr><td class="strong">${d[0]}</td>${ROLES.map(function (r, i) { var l = LEVEL[d[i + 1]]; return h`<td class="center${cur === r[0] ? ' is-cur' : ''}">${ui.pill(l[0], l[1], d[i + 1] === 'A')}</td>`; })}</tr>`;
      })}</tbody></table></div>`, foot: h`${ui.icon('info')}<span>Dans la démonstration, changer de rôle modifie l’auteur des actions et le fil du dossier ; tous les écrans restent consultables pour la présentation.</span>` })}</div>`;
  }

  /* ---------- Reprise des données ---------- */
  var FIELDS = [
    { id: 'lastName', label: 'Nom', syn: ['nom', 'nom de famille', 'lastname', 'last name', 'surname'] },
    { id: 'firstName', label: 'Prénom', syn: ['prenom', 'firstname', 'first name', 'given name'] },
    { id: 'email', label: 'E-mail', syn: ['email', 'e mail', 'courriel', 'mail', 'adresse e mail', 'adresse email', 'adresse mail', 'messagerie'] },
    { id: 'company', label: 'Entreprise', syn: ['entreprise', 'societe', 'raison sociale', 'organisation', 'employeur', 'company', 'structure'] },
    { id: 'phone', label: 'Téléphone', syn: ['telephone', 'tel', 'mobile', 'portable', 'phone', 'numero de telephone'] },
    { id: 'jobTitle', label: 'Fonction', syn: ['fonction', 'poste', 'intitule du poste', 'titre', 'job title', 'metier'] }
  ];
  var SOURCES = [{ id: 'crm', label: 'Export d’un CRM' }, { id: 'scolarite', label: 'Logiciel de scolarité' }, { id: 'tableur', label: 'Tableur' }];
  function srcLabel(id) { return (SOURCES.filter(function (s) { return s.id === id; })[0] || SOURCES[0]).label; }
  function hkey(s) { return TR.norm(s).replace(/[^a-z0-9]+/g, ' ').trim(); }

  function detectSep(line) {
    var n = { ';': 0, ',': 0, '\t': 0 }, q = false;
    for (var i = 0; i < line.length; i++) { var ch = line.charAt(i); if (ch === '"') q = !q; else if (!q && n[ch] !== undefined) n[ch]++; }
    return n['\t'] >= n[';'] && n['\t'] >= n[','] && n['\t'] > 0 ? '\t' : n[';'] >= n[','] && n[';'] > 0 ? ';' : ',';
  }
  /* Lecture d'un texte délimité : séparateur détecté, champs entre guillemets (virgules, retours à la ligne et guillemets doublés). */
  function parseDelimited(text) {
    text = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    var sep = detectSep(text.split('\n')[0] || ''), rows = [], row = [], field = '', q = false, wasQuoted = false;
    function endField() { row.push(field); field = ''; wasQuoted = false; }
    function endRow() { endField(); if (row.some(function (x) { return String(x).trim() !== ''; })) rows.push(row); row = []; }
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (q) { if (ch === '"') { if (text.charAt(i + 1) === '"') { field += '"'; i++; } else q = false; } else field += ch; }
      else if (ch === '"' && field === '' && !wasQuoted) { q = true; wasQuoted = true; }
      else if (ch === sep) endField();
      else if (ch === '\n') endRow();
      else field += ch;
    }
    if (field !== '' || row.length) endRow();
    return { sep: sep, headers: (rows[0] || []).map(function (x) { return String(x).trim(); }), rows: rows.slice(1) };
  }
  function autoMap(headers) {
    var map = {}, used = {};
    FIELDS.forEach(function (f) {
      var idx = -1;
      headers.forEach(function (hd, i) { if (idx === -1 && !used[i] && f.syn.indexOf(hkey(hd)) !== -1) idx = i; });
      map[f.id] = idx; if (idx !== -1) used[idx] = 1;
    });
    return map;
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  /* Contrôle des lignes : prêtes, fusionnées avec un contact existant ou un doublon du fichier, rejetées. */
  function analyse(imp) {
    var p = imp.parsed, byEmail = {}, seen = {}, out = [], c = { ready: 0, merge: 0, dup: 0, reject: 0 };
    TR.all('people').forEach(function (x) { if (x.email) byEmail[TR.norm(x.email)] = x; });
    p.rows.forEach(function (r, i) {
      var rec = {};
      FIELDS.forEach(function (f) { var k = imp.map[f.id]; rec[f.id] = k != null && k >= 0 ? String(r[k] == null ? '' : r[k]).trim() : ''; });
      var key = TR.norm(rec.email), res = { line: i + 2, rec: rec, kind: 'ready', reason: 'Nouveau contact' };
      if (!rec.email) { res.kind = 'reject'; res.reason = 'E-mail manquant'; }
      else if (!EMAIL_RE.test(rec.email)) { res.kind = 'reject'; res.reason = 'E-mail invalide : « ' + rec.email + ' »'; }
      else if (!rec.lastName && !rec.firstName) { res.kind = 'reject'; res.reason = 'Nom et prénom manquants'; }
      else if (seen[key]) { res.kind = 'dup'; res.reason = 'Doublon de la ligne ' + seen[key] + ' du fichier'; }
      else if (byEmail[key]) { res.kind = 'merge'; res.reason = 'Contact existant : ' + byEmail[key].name; res.person = byEmail[key]; }
      if (res.kind !== 'reject' && !seen[key]) seen[key] = res.line;
      c[res.kind]++; out.push(res);
    });
    return { rows: out, counts: c };
  }

  function sampleText(source) {
    var ex = TR.find('people', function (x) { return x.email && x.companyId && x.kinds.indexOf('contact') !== -1; }) || TR.all('people')[0];
    var exCompany = ex.companyId ? S.name('companies', ex.companyId) : '';
    var base = [
      ['Lemaire', 'Odile', 'odile.lemaire@groupe-aurore.example', 'Groupe Aurore', '01 55 20 41 18', 'Directrice des ressources humaines'],
      ['Tanguy', 'Mathis', 'mathis.tanguy@maisons-du-littoral.example', 'Maisons du Littoral', '06 12 48 77 03', 'Responsable formation'],
      ['Kouadio', 'Aya', 'aya.kouadio@sahel-logistique.example', 'Sahel Logistique', '+225 07 48 12 90 33', 'Directrice des opérations'],
      ['Rouvière', 'Basile', 'basile.rouviere@atelier-rouviere.example', 'Atelier Rouvière', '04 72 11 30 65', 'Gérant'],
      ['Diabaté', 'Mariam', 'mariam.diabate@banque-lagune.example', 'Banque de la Lagune', '+225 05 77 31 08 42', 'Responsable développement des talents'],
      ['Chassagne', 'Luc', 'luc.chassagne@transports-chassagne.example', 'Transports Chassagne, Fils et Cie', '04 78 52 19 36', 'Directeur général'],
      ['Bellamy', 'Inès', 'ines.bellamy@cabinet-bellamy.example', 'Cabinet Bellamy Conseil', '01 42 77 03 51', 'Associée'],
      ['Konan', 'Yves', 'yves.konan@distribution-ivoire.example', 'Distribution Ivoire', '+225 01 40 22 18 76', 'Responsable des achats'],
      ['Pelletier', 'Hélène', 'helene.pelletier@groupe-aurore.example', 'Groupe Aurore', '01 55 20 41 27', 'Responsable paie et administration'],
      ['Fabre', 'Antoine', 'antoine.fabre@fabre-energies.example', 'Fabre Énergies', '04 72 40 66 12', 'Directeur commercial'],
      [ex.lastName.toUpperCase(), ex.firstName, ex.email.toUpperCase(), exCompany, '06 00 00 00 00', ex.jobTitle || 'Responsable'],
      ['Moreau', 'Julien', 'julien.moreau(at)verlaine-sante', 'Verlaine Santé', '01 40 11 22 33', 'Directeur des opérations']
    ];
    var heads = { crm: ['Nom', 'Prénom', 'Courriel', 'Société', 'Téléphone', 'Fonction'], scolarite: ['NOM', 'PRENOM', 'E-mail', 'Entreprise', 'Mobile', 'Poste'], tableur: ['Nom', 'Prénom', 'Adresse e-mail', 'Raison sociale', 'Tél.', 'Fonction'] };
    var sep = source === 'crm' ? ';' : source === 'scolarite' ? ',' : '\t';
    function cell(v) { v = String(v); return v.indexOf(sep) !== -1 || v.indexOf('"') !== -1 ? '"' + v.replace(/"/g, '""') + '"' : v; }
    return [heads[source]].concat(base).map(function (r) { return r.map(cell).join(sep); }).join('\n');
  }

  function impState() { return TR.vs('reprise', { step: 1, source: 'crm', siteId: 'PAR', text: '', parsed: null, map: {}, result: null }); }
  TR.on('pf.imp.sample', function () {
    var imp = impState(); imp.text = sampleText(imp.source);
    ui.toast('Exemple chargé', { text: 'Douze lignes fictives, dont un doublon d’un contact existant et une ligne invalide.' });
  });
  TR.on('pf.imp.analyse', function () {
    var imp = impState(), el = document.getElementById('pf-imp-text'), text = el ? el.value : imp.text;
    imp.text = text;
    var p = parseDelimited(text);
    if (!p.headers.length || !p.rows.length) { ui.toast('Rien à analyser', { tone: 'bad', text: 'Collez un texte avec une ligne d’en-têtes puis au moins une ligne de données, ou chargez l’exemple.' }); return; }
    imp.parsed = p; imp.map = autoMap(p.headers); imp.step = 2; imp.result = null;
  });
  TR.on('pf.imp.back', function () { impState().step = 1; });
  TR.onInput('pf.imp.map', function (v, d) { var imp = impState(); imp.map[d.field] = +v; });
  TR.on('pf.imp.reset', function () { var imp = impState(); imp.step = 1; imp.text = ''; imp.parsed = null; imp.map = {}; imp.result = null; });
  TR.on('pf.imp.run', function () {
    var imp = impState(), a = analyse(imp), siteId = imp.siteId, created = [], merged = 0, companies = 0, filled = 0, sl = srcLabel(imp.source);
    a.rows.forEach(function (r) {
      if (r.kind === 'ready') {
        var rec = r.rec, comp = null;
        if (rec.company) {
          var had = TR.find('companies', function (x) { return TR.norm(x.name) === TR.norm(rec.company); });
          comp = O.company.upsert(rec.company, siteId); if (!had) companies++;
        }
        var up = O.person.upsert({ firstName: rec.firstName, lastName: rec.lastName, email: rec.email, phone: rec.phone, jobTitle: rec.jobTitle, companyId: comp ? comp.id : null, siteId: siteId, source: 'Reprise de données', kinds: ['contact'] });
        if (comp && comp.contactIds.indexOf(up.person.id) === -1) comp.contactIds.push(up.person.id);
        if (up.created) { created.push(up.person); O.log('CRM', 'Contact créé par la reprise de données', { personId: up.person.id, companyId: comp ? comp.id : null }, { detail: sl + (comp ? ', ' + comp.name : '') }); }
        else merged++;
      } else if (r.kind === 'merge') {
        var p = r.person, patch = {};
        if (!p.phone && r.rec.phone) patch.phone = r.rec.phone;
        if (!p.jobTitle && r.rec.jobTitle) patch.jobTitle = r.rec.jobTitle;
        if (Object.keys(patch).length) { TR.update('people', p.id, patch); filled++; O.log('CRM', 'Fiche complétée par la reprise de données', { personId: p.id }, { detail: Object.keys(patch).map(function (k) { return k === 'phone' ? 'téléphone' : 'fonction'; }).join(', ') + ' renseigné' }); }
        merged++;
      } else if (r.kind === 'dup') merged++;
    });
    var entry = { id: 'IMP-' + (((TR.db.settings.imports || []).length) + 1), at: D.now(), source: sl, total: a.rows.length, created: created.length, merged: merged, rejected: a.counts.reject, companies: companies };
    O.settings.set({ imports: [entry].concat(TR.db.settings.imports || []) });
    O.log('Plateforme', 'Reprise de données : ' + sl, {}, { detail: F.plural(created.length, 'contact créé', 'contacts créés') + ', ' + F.plural(merged, 'fusionné') + ', ' + F.plural(a.counts.reject, 'rejeté') });
    imp.result = { entry: entry, ids: created.map(function (x) { return x.id; }), filled: filled };
    imp.step = 3;
    ui.toast('Reprise terminée', { tone: 'good', text: F.plural(created.length, 'contact créé', 'contacts créés') + ', ' + F.plural(merged, 'doublon fusionné', 'doublons fusionnés') + '.' });
  });

  function repriseTab() {
    var imp = impState(), step = imp.step, hist = TR.db.settings.imports || [];
    var stepper = ui.steps([{ label: '1. Source et données', sub: 'collez ou chargez un exemple', state: step > 1 ? 'done' : 'current' }, { label: '2. Correspondance et contrôle', sub: 'colonnes et anomalies', state: step > 2 ? 'done' : step === 2 ? 'current' : '' }, { label: '3. Import', sub: 'résumé et historique', state: step === 3 ? 'current' : '' }]);
    var body;
    if (step === 1) {
      body = h`<div class="stack">
        <div class="form-grid">
          <div class="field"><label>D’où viennent les données ?</label>${ui.seg('reprise', 'source', SOURCES, imp.source)}</div>
          <div class="field"><label for="f-reprise-siteId">Site de rattachement des contacts</label>${ui.filter('reprise', 'siteId', TR.all('sites').map(function (x) { return { id: x.id, label: x.name }; }), imp.siteId)}</div>
        </div>
        <div class="field"><label for="pf-imp-text">Données à reprendre</label><textarea class="textarea pf-imp-text" id="pf-imp-text" spellcheck="false" placeholder="Première ligne : les en-têtes de colonnes (Nom, Prénom, E-mail…). Séparateur : point-virgule, virgule ou tabulation.">${imp.text}</textarea><span class="field__hint">Séparateur reconnu automatiquement ; les champs entre guillemets sont acceptés.</span></div>
        <div class="row row--wrap">${ui.btn('Charger un exemple', 'pf.imp.sample', null, { icon: 'upload' })}<span class="grow"></span>${ui.btn('Analyser les données', 'pf.imp.analyse', null, { tone: 'primary', icon: 'arrow' })}</div></div>`;
    } else if (step === 2) {
      var a = analyse(imp), c = a.counts, noEmail = imp.map.email == null || imp.map.email < 0, noName = (imp.map.lastName == null || imp.map.lastName < 0) && (imp.map.firstName == null || imp.map.firstName < 0);
      var importable = c.ready + c.merge + c.dup, first = imp.parsed.rows[0] || [];
      body = h`<div class="stack">
        <div class="pf-sep small muted">Séparateur détecté : <strong>${imp.parsed.sep === '\t' ? 'tabulation' : imp.parsed.sep === ';' ? 'point-virgule' : 'virgule'}</strong> · ${F.plural(imp.parsed.rows.length, 'ligne')} · ${F.plural(imp.parsed.headers.length, 'colonne')}</div>
        <div><h4 style="margin-bottom:8px">Correspondance des colonnes</h4>${ui.table({ rows: FIELDS, compact: true, cols: [
          { label: 'Champ de la plateforme', cell: function (f) { return h`<span class="strong">${f.label}</span>${f.id === 'email' ? h` <span class="muted small">obligatoire</span>` : ''}`; } },
          { label: 'Colonne de votre fichier', cell: function (f) { return h`<select class="select select--sm" data-input="pf.imp.map" data-field="${f.id}" aria-label="Colonne pour ${f.label}"><option value="-1" ${imp.map[f.id] < 0 ? TR.raw('selected') : ''}>Ignorer</option>${imp.parsed.headers.map(function (hd, i) { return h`<option value="${i}" ${imp.map[f.id] === i ? TR.raw('selected') : ''}>${hd || 'Colonne ' + (i + 1)}</option>`; })}</select>`; } },
          { label: 'Exemple (première ligne)', cell: function (f) { var k = imp.map[f.id]; return k >= 0 && first[k] ? first[k] : h`<span class="faint">—</span>`; } }
        ] })}</div>
        ${ui.kpis([
          { label: 'Prêts à importer', value: c.ready, tone: 'good', sub: 'nouveaux contacts' },
          { label: 'Doublons fusionnés', value: c.merge + c.dup, tone: c.merge + c.dup ? 'warn' : null, sub: c.merge + ' avec un contact existant' + (c.dup ? ', ' + c.dup + ' dans le fichier' : '') },
          { label: 'Lignes rejetées', value: c.reject, tone: c.reject ? 'bad' : null, sub: c.reject ? 'listées ci-dessous' : 'aucune anomalie' }
        ])}
        ${noEmail ? ui.callout('Aucune colonne n’est associée au champ E-mail : il sert à retrouver les contacts existants et reste obligatoire.', 'bad') : ''}
        ${noName && !noEmail ? ui.callout('Associez au moins une colonne au nom ou au prénom.', 'bad') : ''}
        ${c.reject ? ui.callout(h`<strong>Lignes rejetées.</strong> Elles ne seront pas importées : corrigez-les dans la source puis relancez, ou poursuivez sans elles.`, 'warn') : ''}
        <div><h4 style="margin-bottom:8px">Contrôle ligne à ligne</h4>${ui.table({ rows: TR.sortBy(a.rows, function (r) { return { reject: 0, dup: 1, merge: 2, ready: 3 }[r.kind]; }), max: 40, compact: true, cols: [
          { label: 'Ligne', cls: 'tight num right', cell: function (r) { return r.line; } },
          { label: 'Contact', cell: function (r) { return h`<span class="strong">${(r.rec.firstName + ' ' + r.rec.lastName).trim() || '—'}</span><div class="sub">${r.rec.email || 'sans e-mail'}${r.rec.company ? ' · ' + r.rec.company : ''}</div>`; } },
          { label: 'Résultat', cls: 'tight', cell: function (r) { return r.kind === 'ready' ? ui.pill('Prêt', 'good') : r.kind === 'merge' ? ui.pill('Fusionné', 'info') : r.kind === 'dup' ? ui.pill('Doublon', 'warn') : ui.pill('Rejeté', 'bad'); } },
          { label: 'Détail', cell: function (r) { return r.reason; } }
        ] })}</div>
        <div class="row row--wrap">${ui.btn('Retour', 'pf.imp.back', null, { icon: 'back' })}<span class="grow"></span>${ui.btn(importable ? 'Importer ' + F.plural(c.ready, 'contact') : 'Rien à importer', 'pf.imp.run', null, { tone: 'primary', icon: 'check', disabled: noEmail || noName || !importable })}</div></div>`;
    } else {
      var r = imp.result, e = r.entry;
      body = h`<div class="stack">
        ${ui.callout(h`<strong>Reprise terminée.</strong> Les contacts sont dans le CRM, avec leur origine et une ligne au fil du dossier.`, 'good', 'check')}
        ${ui.kpis([{ label: 'Contacts créés', value: e.created, tone: 'good' }, { label: 'Entreprises créées', value: e.companies }, { label: 'Doublons fusionnés', value: e.merged, sub: r.filled ? F.plural(r.filled, 'fiche complétée', 'fiches complétées') : 'aucune fiche modifiée' }, { label: 'Lignes rejetées', value: e.rejected, tone: e.rejected ? 'warn' : null }])}
        ${r.ids.length ? h`<div><h4 style="margin-bottom:8px">Premiers contacts créés</h4><div class="list pf-boxlist">${r.ids.slice(0, 6).map(function (id) { var p = TR.get('people', id); return h`<a class="list__item" href="${ui.href('contact', id)}"><div class="list__main"><div class="list__title">${p.name}</div><div class="list__sub">${p.email}${p.companyId ? ' · ' + S.name('companies', p.companyId) : ''}</div></div>${ui.icon('arrow')}</a>`; })}</div></div>` : ''}
        <div class="row">${ui.btn('Nouvelle reprise', 'pf.imp.reset', null, { icon: 'refresh' })}${ui.linkBtn('Voir les contacts', 'comptes', null, { tone: 'primary' })}</div></div>`;
    }
    return h`<div class="stack stack--lg">
      ${ui.card({ title: 'Reprise des données', sub: 'depuis un export de vos outils actuels', body: h`<div class="stack">${stepper}${body}</div>` })}
      ${ui.card({ title: 'Historique des reprises', flush: true, body: ui.table({ rows: hist, compact: true, empty: ui.empty('Aucune reprise pour l’instant', 'Chaque import terminé est consigné ici.'), cols: [
        { label: 'Date', cls: 'nowrap', cell: function (x) { return F.dateTime(x.at); } },
        { label: 'Source', cell: function (x) { return x.source; } },
        { label: 'Lignes', cls: 'right num', cell: function (x) { return x.total; } },
        { label: 'Créés', cls: 'right num', cell: function (x) { return x.created; } },
        { label: 'Fusionnés', cls: 'right num', cell: function (x) { return x.merged; } },
        { label: 'Rejetés', cls: 'right num', cell: function (x) { return x.rejected; } }
      ] }) })}</div>`;
  }

  /* ---------- Données personnelles ---------- */
  var RUNNING = ['admis', 'inscrit', 'en_formation'];
  function runningEnrolments(pid) { return TR.where('enrolments', function (e) { return e.personId === pid && RUNNING.indexOf(e.status) !== -1; }); }
  function holdings(pid) {
    var enrols = TR.where('enrolments', function (e) { return e.personId === pid; }), ids = {};
    enrols.forEach(function (e) { ids[e.id] = e; });
    return {
      enrols: enrols,
      docs: TR.where('documents', function (d) { return d.personId === pid || ids[d.enrolmentId]; }),
      attendance: TR.where('attendance', function (a) { return ids[a.enrolmentId]; }),
      evals: TR.where('evalResponses', function (r) { return ids[r.enrolmentId]; }),
      certs: TR.where('certificates', function (c) { return c.personId === pid; }),
      invoices: TR.where('invoices', function (i) { return i.personId === pid || i.lines.some(function (l) { return l.personId === pid || ids[l.enrolmentId]; }); }),
      opps: TR.where('opportunities', function (o) { return o.personId === pid; }),
      mails: TR.where('outbox', function (m) { return m.personId === pid; }),
      events: TR.where('events', function (x) { return x.personId === pid || (x.enrolmentId && ids[x.enrolmentId]); })
    };
  }

  function exportText(pid) {
    var p = TR.get('people', pid), x = holdings(pid), st = TR.db.settings, L = [];
    function sec(t) { L.push('', t.toUpperCase(), ''); }
    L.push('EXPORT DES DONNÉES PERSONNELLES', st.tenantName, 'Établi le ' + F.date(D.today(), 'long') + ', à la demande de la personne concernée');
    sec('1. Identité et coordonnées');
    L.push('Identifiant : ' + p.id, 'Nom : ' + p.lastName, 'Prénom : ' + p.firstName, 'E-mail : ' + (p.email || '—'), 'Téléphone : ' + (p.phone || '—'), 'Ville : ' + (p.city || '—') + ', ' + (p.country || '—'), 'Fonction : ' + (p.jobTitle || '—'),
      'Entreprise : ' + (p.companyId ? S.name('companies', p.companyId) : '—'), 'Origine du contact : ' + (p.source || '—') + ', créé le ' + F.date(p.createdAt), 'Consentement aux communications : ' + (p.consent ? 'oui' : 'non'), 'Compte de l’école : ' + (p.m365 ? upn(p) : 'aucun'));
    sec('2. Inscriptions (' + x.enrols.length + ')');
    if (!x.enrols.length) L.push('Aucune inscription.');
    x.enrols.forEach(function (e) { var s = TR.get('sessions', e.sessionId); L.push('- ' + e.id + ' · ' + S.name('programmes', e.programmeId) + ' · ' + (s ? F.range(s.start, s.end) : '') + ' · statut : ' + R.label('enrol', e.status) + ' · prix ' + F.money(e.price, e.currency) + ' · financement : ' + e.funding.map(function (f) { return R.meta('funding', f.type).short; }).join(' + ') + (e.accessibility ? ' · aménagement : ' + e.accessibility : '') + (e.result ? ' · résultat : ' + e.result : '')); });
    sec('3. Documents (' + x.docs.length + ')');
    if (!x.docs.length) L.push('Aucun document.');
    x.docs.slice(0, 40).forEach(function (d) { L.push('- ' + R.docTypes[d.type] + ' · ' + R.label('doc', d.status) + (d.signedAt ? ' · signé le ' + F.dateTime(d.signedAt) : '') + ' · ' + d.id); });
    if (x.docs.length > 40) L.push('… et ' + (x.docs.length - 40) + ' autres documents.');
    sec('4. Assiduité');
    var cnt = {}; x.attendance.forEach(function (a) { cnt[a.status] = (cnt[a.status] || 0) + 1; });
    L.push(x.attendance.length ? x.attendance.length + ' émargements : ' + Object.keys(cnt).map(function (k) { return cnt[k] + ' ' + R.label('attendance', k).toLowerCase(); }).join(', ') + '.' : 'Aucun émargement.');
    sec('5. Évaluations de satisfaction (' + x.evals.length + ')');
    if (!x.evals.length) L.push('Aucune évaluation.');
    x.evals.forEach(function (r) { L.push('- ' + F.date(r.at) + ' · moyenne ' + F.dec(r.avg) + ' sur 5 · recommandation ' + r.nps + ' sur 10' + (r.comment ? ' · « ' + r.comment + ' »' : '')); });
    sec('6. Certificats et diplômes (' + x.certs.length + ')');
    if (!x.certs.length) L.push('Aucun certificat.');
    x.certs.forEach(function (c) { L.push('- ' + c.title + ' · délivré le ' + F.date(c.issuedAt) + ' · code ' + c.code); });
    sec('7. Facturation (' + x.invoices.length + ')');
    if (!x.invoices.length) L.push('Aucune facture rattachée.');
    x.invoices.slice(0, 40).forEach(function (i) { L.push('- ' + i.id + ' · ' + i.payerLabel + ' · ' + F.money(i.total, i.currency, { cents: true }) + ' · ' + R.label('invoice', S.invoiceState(i))); });
    sec('8. Opportunités commerciales (' + x.opps.length + ')');
    if (!x.opps.length) L.push('Aucune opportunité.');
    x.opps.forEach(function (o) { L.push('- ' + o.title + ' · ' + R.label('opp', o.stage) + ' · ' + F.money(o.amount, o.currency)); });
    sec('9. E-mails envoyés (' + x.mails.length + ')');
    if (!x.mails.length) L.push('Aucun e-mail conservé.');
    x.mails.slice(0, 30).forEach(function (m) { L.push('- ' + F.dateTime(m.at) + ' · ' + m.subject); });
    sec('10. Historique du dossier');
    var th = S.thread({ personId: pid }, { max: 60 });
    if (!th.length) L.push('Aucun événement.');
    th.forEach(function (e) { L.push('- ' + F.dateTime(e.at) + ' · ' + (e.system || '') + ' · ' + e.text + (e.detail ? ' (' + e.detail + ')' : '')); });
    sec('Vos droits');
    L.push('Vous pouvez demander la rectification, l’effacement ou la limitation du traitement de ces données auprès du délégué à la protection des données de ' + st.tenantName + '.', 'Certaines données sont conservées pour répondre à des obligations légales (facturation, justification des actions de formation).');
    return L.join('\n');
  }

  function scrub(pid, oldName, anonName) {
    var n = 0, enrolIds = {};
    TR.where('enrolments', function (e) { return e.personId === pid; }).forEach(function (e) {
      enrolIds[e.id] = 1;
      var f = e.funding.map(function (x) { return x.type === 'personnel' ? { type: x.type, label: anonName, companyId: x.companyId, amount: x.amount } : x; });
      TR.update('enrolments', e.id, { funding: f }); n++;
    });
    TR.where('documents', function (d) { return d.personId === pid || enrolIds[d.enrolmentId]; }).forEach(function (d) { if (d.signedBy === oldName) { TR.update('documents', d.id, { signedBy: anonName, signature: null }); n++; } });
    TR.where('attendance', function (a) { return enrolIds[a.enrolmentId] && a.signature; }).forEach(function (a) { TR.update('attendance', a.id, { signature: null }); });
    TR.where('invoices', function (i) { return i.personId === pid || i.lines.some(function (l) { return l.personId === pid; }); }).forEach(function (i) {
      TR.update('invoices', i.id, { payerLabel: i.payerLabel === oldName ? anonName : i.payerLabel, lines: i.lines.map(function (l) { return l.personId === pid ? { enrolmentId: l.enrolmentId, personId: l.personId, label: l.label.split(oldName).join(anonName), amount: l.amount } : l; }) }); n++;
    });
    TR.where('outbox', function (m) { return m.personId === pid; }).forEach(function (m) { TR.update('outbox', m.id, { to: 'anonymise@anonymise.invalid', body: 'Contenu supprimé à la demande de la personne concernée.', subject: m.subject.split(oldName).join(anonName) }); n++; });
    TR.where('events', function (x) { return x.actor === oldName || (x.text && x.text.indexOf(oldName) !== -1); }).forEach(function (x) { TR.update('events', x.id, { actor: x.actor === oldName ? anonName : x.actor, text: x.text.split(oldName).join(anonName) }); });
    return n;
  }

  TR.on('pf.rgpd.pick', function (d) { TR.vs('rgpd').pid = d.id; });
  TR.on('pf.rgpd.export', function (d) {
    var p = TR.get('people', d.id), text = exportText(d.id);
    COPY.export = text;
    O.log('Plateforme', 'Export des données personnelles généré', { personId: d.id }, { detail: 'Demande d’accès de la personne concernée' });
    ui.modal({ title: 'Données de ' + p.name, size: 'xl', body: h`<div class="stack">${ui.callout('Ce texte rassemble tout ce que la plateforme détient sur la personne. Copiez-le pour le lui remettre.', null, 'info')}<pre class="pf-code pf-export">${text}</pre></div>`, foot: h`${ui.btn('Fermer', 'modal.close')}${ui.btn('Copier l’export', 'pf.copy', { key: 'export', label: 'Export copié' }, { tone: 'primary', icon: 'copy' })}` });
  });
  TR.on('pf.rgpd.anon', function (d) {
    var p = TR.get('people', d.id), run = runningEnrolments(d.id);
    if (run.length) {
      ui.modal({ title: 'Anonymisation impossible', body: h`<div class="stack">${ui.callout(h`<strong>${p.name} suit ou va suivre une formation.</strong> Tant qu’une inscription est en cours, l’identité doit rester connue : convention, émargements et certificat de réalisation l’exigent.`, 'bad')}${ui.table({ rows: run, compact: true, cols: [{ label: 'Inscription', cell: function (e) { return h`${e.id}<div class="sub">${S.name('programmes', e.programmeId)}</div>`; } }, { label: 'Statut', cls: 'tight', cell: function (e) { return ui.status('enrol', e.status); } }] })}<p class="small muted">Vous pourrez anonymiser cette personne une fois la formation terminée ou l’inscription annulée.</p></div>`, foot: ui.btn('Compris', 'modal.close', null, { tone: 'primary' }) });
      return;
    }
    ui.confirm({
      title: 'Anonymiser ' + p.name + ' ?', danger: true, okLabel: 'Anonymiser',
      text: 'Le nom, l’e-mail, le téléphone et les autres données d’identité seront remplacés de façon irréversible. Les montants, présences et résultats restent conservés sans lien avec une personne identifiable.',
      onOk: function () {
        var old = p.name, anon = 'Personne anonymisée ' + p.id;
        TR.update('people', p.id, { firstName: 'Personne', lastName: 'anonymisée ' + p.id, name: anon, email: 'anonyme-' + p.id.toLowerCase() + '@anonymise.invalid', phone: '', city: '', jobTitle: '', consent: false, m365: null, moodle: false, anonymisedAt: D.today() });
        var n = scrub(p.id, old, anon);
        var co = p.companyId ? TR.get('companies', p.companyId) : null;
        O.log('Plateforme', 'Données personnelles anonymisées', { personId: p.id }, { detail: 'Identité remplacée, ' + F.plural(n, 'enregistrement lié nettoyé', 'enregistrements liés nettoyés') + (co ? ', rattachement à l’entreprise conservé' : '') });
        ui.toast('Personne anonymisée', { tone: 'good', text: 'L’identité est effacée dans toute la plateforme.' });
      }
    });
  });

  var RETENTION = [
    { cat: 'Contacts et prospects sans activité', dur: '3 ans', from: 'Dernier échange', end: 'Suppression ou anonymisation' },
    { cat: 'Dossiers d’inscription, conventions et contrats', dur: '5 ans', from: 'Fin de l’action de formation', end: 'Archivage puis suppression' },
    { cat: 'Feuilles d’émargement et certificats de réalisation', dur: '5 ans', from: 'Fin de l’action de formation', end: 'Archivage puis suppression' },
    { cat: 'Évaluations de satisfaction', dur: '3 ans', from: 'Date de la réponse', end: 'Conservation sans nom, pour les statistiques' },
    { cat: 'Factures et pièces comptables', dur: '10 ans', from: 'Clôture de l’exercice', end: 'Archivage légal puis suppression' },
    { cat: 'Diplômes et attestations délivrés', dur: 'Illimitée', from: 'Date de délivrance', end: 'Registre conservé pour vérifier l’authenticité' },
    { cat: 'Comptes numériques des apprenants', dur: 'Délai réglable', from: 'Fin de la dernière formation', end: 'Désactivation du compte et de la licence' },
    { cat: 'Fil du dossier et journal d’activité', dur: '1 an', from: 'Date de l’événement', end: 'Suppression' }
  ];
  function retentionCounts() {
    var T = D.today(), enrolled = {}, out = {};
    TR.all('enrolments').forEach(function (e) { enrolled[e.personId] = 1; });
    out[0] = TR.count('people', function (p) { return !enrolled[p.id] && !p.anonymisedAt && D.diff(T, p.createdAt) > 3 * 365; });
    var old5 = {}; TR.all('sessions').forEach(function (s) { if (D.diff(T, s.end) > 5 * 365) old5[s.id] = 1; });
    out[1] = TR.count('enrolments', function (e) { return old5[e.sessionId]; });
    out[2] = TR.count('attendance', function (a) { var sc = TR.get('seances', a.seanceId); return sc && D.diff(T, sc.date) > 5 * 365; });
    out[3] = TR.count('evalResponses', function (r) { return D.diff(T, r.at) > 3 * 365; });
    out[4] = TR.count('invoices', function (i) { return i.issueDate && D.diff(T, i.issueDate) > 10 * 365; });
    out[6] = dueAccounts().length;
    out[7] = TR.count('events', function (x) { return D.diff(T, String(x.at).slice(0, 10)) > 365; });
    return out;
  }

  function rgpdTab() {
    var vs = TR.vs('rgpd', { q: '', pid: '' }), people = TR.all('people'), matches = [];
    if (vs.q && vs.q.length >= 2) { for (var i = 0; i < people.length && matches.length < 8; i++) if (TR.match(people[i].name + ' ' + people[i].email, vs.q)) matches.push(people[i]); }
    var sel = vs.pid ? TR.get('people', vs.pid) : null, counts = retentionCounts(), side;
    if (sel) {
      var x = holdings(sel.id), run = runningEnrolments(sel.id);
      side = h`<div class="stack">
        <div class="row row--top">${ui.who(sel.name, sel.email || '—')}<span class="grow"></span>${sel.anonymisedAt ? ui.pill('Anonymisée', 'neutral') : ''}</div>
        ${ui.dl([['Profil', sel.kinds.join(', ')], ['Origine', sel.source], ['Créé le', F.date(sel.createdAt)], ['Consentement', sel.consent ? 'Donné' : 'Non donné'], ['Inscriptions', x.enrols.length], ['Documents', x.docs.length], ['Émargements', x.attendance.length], ['Évaluations', x.evals.length], ['Factures', x.invoices.length], ['E-mails conservés', x.mails.length]])}
        ${run.length ? ui.callout(h`<strong>${F.plural(run.length, 'inscription en cours', 'inscriptions en cours')}.</strong> L’anonymisation sera refusée tant que la formation n’est pas terminée.`, 'warn') : ''}
        <div class="row row--wrap">${ui.btn('Exporter les données de la personne', 'pf.rgpd.export', { id: sel.id }, { tone: 'primary', icon: 'download' })}${ui.btn('Anonymiser', 'pf.rgpd.anon', { id: sel.id }, { tone: 'danger', icon: 'lock', disabled: !!sel.anonymisedAt, title: sel.anonymisedAt ? 'Déjà anonymisée' : null })}</div></div>`;
    } else side = ui.empty('Aucune personne sélectionnée', 'Recherchez une personne à gauche pour consulter ce que la plateforme détient sur elle, l’exporter ou l’anonymiser.');
    return h`<div class="stack stack--lg"><div class="grid grid--side">
      ${ui.card({ title: 'Rechercher une personne', body: h`<div class="stack">${ui.search('rgpd', 'q', vs.q, 'Nom, prénom ou e-mail')}${vs.q && vs.q.length >= 2 ? (matches.length ? h`<div class="list pf-boxlist">${matches.map(function (p) { return h`<div class="list__item${sel && sel.id === p.id ? ' is-on' : ''}" data-action="pf.rgpd.pick" data-id="${p.id}"><div class="list__main"><div class="list__title">${p.name}</div><div class="list__sub">${p.email || '—'}${p.companyId ? ' · ' + S.name('companies', p.companyId) : ''}</div></div>${p.anonymisedAt ? ui.pill('Anonymisée', 'neutral') : ''}</div>`; })}</div>` : ui.empty('Aucun résultat', 'Vérifiez l’orthographe ou cherchez par e-mail.')) : h`<p class="small muted">Saisissez au moins deux caractères.</p>`}</div>` })}
      ${ui.card({ title: sel ? 'Ce que nous détenons' : 'Droits des personnes', body: side })}</div>
      ${ui.card({ title: 'Durées de conservation', sub: 'politique appliquée par défaut', flush: true, body: ui.table({ rows: RETENTION.map(function (r, i) { return { r: r, n: counts[i] }; }), compact: true, cols: [
        { label: 'Catégorie de données', cell: function (x) { return h`<span class="strong">${x.r.cat}</span>`; } },
        { label: 'Durée', cls: 'nowrap', cell: function (x) { return x.r.dur; } },
        { label: 'À compter de', cell: function (x) { return x.r.from; } },
        { label: 'Au terme', cell: function (x) { return x.r.end; } },
        { label: 'À traiter', cls: 'right num', cell: function (x) { return x.n == null ? h`<span class="faint">—</span>` : x.n ? ui.pill(F.num(x.n), 'warn') : ui.pill('0', 'good', true); } }
      ] }), foot: h`${ui.icon('info')}<span>Durées proposées par défaut, à valider avec le délégué à la protection des données de l’établissement.</span>` })}</div>`;
  }

  /* ---------- Journal ---------- */
  function refLink(x) {
    if (x.invoiceId && TR.get('invoices', x.invoiceId)) return ui.link('facture', x.invoiceId, x.invoiceId);
    if (x.opportunityId) return ui.link('opportunite', x.opportunityId, x.opportunityId);
    if (x.sessionId && TR.get('sessions', x.sessionId)) return ui.link('session', x.sessionId, x.sessionId);
    if (x.personId && TR.get('people', x.personId)) return ui.link('contact', x.personId, S.name('people', x.personId));
    return h`<span class="faint">—</span>`;
  }
  function journalTab() {
    var vs = TR.vs('journal', { sys: '', q: '' }), ev = TR.all('events'), live = ev.length > 0;
    var src = live ? ev.map(function (x) { return x; }) : S.recent(200);
    var systems = TR.uniq(src.map(function (x) { return x.system; })).filter(Boolean).sort();
    var rows = TR.sortBy(src.filter(function (x) { return (!vs.sys || x.system === vs.sys) && TR.match(x.text + ' ' + (x.detail || '') + ' ' + (x.actor || '') + ' ' + (x.system || ''), vs.q); }), function (x) { return x.at; }, true);
    var filters = h`<div class="filters">${ui.search('journal', 'q', vs.q, 'Rechercher dans le journal')}${ui.filter('journal', 'sys', systems, vs.sys, 'Tous les systèmes')}<span class="small muted">${F.plural(rows.length, 'entrée')}</span></div>`;
    if (!live) {
      return h`<div class="stack">${ui.callout('Le journal d’audit se remplit au fil des actions : inscription validée, facture émise, règle activée, contact importé… Voici en attendant l’historique des automatisations.', 'thread')}${filters}${ui.card({ title: 'Historique récent', body: ui.thread(rows.map(function (x) { return { at: x.at, system: x.system, text: x.text, detail: x.detail, auto: x.auto }; }), { max: 40 }) })}</div>`;
    }
    return h`<div class="stack">${filters}${ui.card({ title: 'Journal d’audit', sub: 'qui a fait quoi, quand', flush: true, body: ui.table({ rows: rows, max: 100, compact: true,
      empty: ui.empty('Aucune entrée', 'Aucune action ne correspond à ces filtres.'),
      cols: [
        { label: 'Date', cls: 'nowrap', cell: function (x) { return h`${F.date(String(x.at).slice(0, 10), 'court')} <span class="muted">${timeOf(String(x.at).slice(0, 16))}</span>`; } },
        { label: 'Système', cls: 'tight', cell: function (x) { return sysTag(x.system); } },
        { label: 'Événement', cell: function (x) { return h`${x.text}${x.detail ? h`<div class="sub">${x.detail}</div>` : ''}`; } },
        { label: 'Auteur', cls: 'nowrap', cell: function (x) { return x.actor || h`<span class="tag-sys tag-sys--thread">automatique</span>`; } },
        { label: 'Dossier', cell: refLink }
      ] }) })}</div>`;
  }

  /* ---------- Démonstration ---------- */
  function demoTab() {
    var m = TR.db.meta, imports = (TR.db.settings.imports || []).length;
    return h`<div class="grid grid--2">
      ${ui.card({ title: 'Parcours de démonstration', body: h`<div class="stack"><p class="muted">Neuf étapes guidées, du premier contact au pilotage de la direction. Chaque étape ouvre l’écran concerné.</p>${ui.btn('Lancer le parcours', 'demo.guide', null, { tone: 'primary', icon: 'play' })}</div>` })}
      ${ui.card({ title: 'Réinitialiser les données', body: h`<div class="stack"><p class="muted">Efface les saisies faites pendant la démonstration et rétablit les données fictives d’origine. Le nom de l’organisme et la couleur d’accent sont conservés.</p>${ui.btn('Réinitialiser les données', 'demo.reset', null, { tone: 'danger', icon: 'refresh' })}</div>` })}
      ${ui.card({ title: 'État de la démonstration', body: ui.dl([['Version', TR.version], ['Données générées le', F.date(m.seededOn, 'long')], ['Enregistrement local', TR.store.persisted ? 'Actif dans ce navigateur' : 'En attente'], ['Événements au journal', F.num(TR.all('events').length)], ['Reprises de données', imports], ['Exécutions en direct', TR.count('automationRuns', function (r) { return r.live; })]]) })}
      ${ui.card({ title: 'À savoir', body: h`<ul class="pf-list"><li>Personnes, entreprises, montants et organismes sont fictifs.</li><li>Aucun e-mail n’est envoyé et aucun service extérieur n’est appelé : les connecteurs sont simulés.</li><li>Les saisies restent dans ce navigateur ; elles sont partagées entre les fenêtres ouvertes sur la démonstration.</li></ul>` })}</div>`;
  }

  TR.route('parametres', {
    title: 'Paramètres', space: 'bo',
    nav: { group: 'Plateforme', label: 'Paramètres', icon: 'parametres', order: 30 },
    render: function () {
      var vs = TR.vs('parametres', { tab: 'organisme' }), body;
      switch (vs.tab) {
        case 'sites': body = sitesTab(); break;
        case 'roles': body = rolesTab(); break;
        case 'reprise': body = repriseTab(); break;
        case 'rgpd': body = rgpdTab(); break;
        case 'journal': body = journalTab(); break;
        case 'demo': body = demoTab(); break;
        default: body = orgTab();
      }
      return h`${ui.pageHead({ eyebrow: 'Plateforme', title: 'Paramètres', sub: 'L’organisme, ses sites, les droits de chacun, la reprise des données historiques et la protection des données personnelles.' })}${ui.tabs('parametres', 'tab', TABS, vs.tab)}${body}`;
    }
  });
})();
