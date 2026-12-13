/* Facturation : échéances à émettre, factures émises, retards et relances, balance âgée, produits constatés d’avance,
   exports comptables, facture détaillée avec règlements. Euro et franc CFA, consolidés selon le périmètre. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  var THIRD = ['opco', 'cpf', 'transitions_pro', 'fdfp']; // tiers payeurs réglant directement l’organisme (subrogation)
  var SEUILS = [7, 15, 30]; // jours de retard déclenchant les relances n° 1, 2 et 3

  /* ---------- Aides ---------- */
  function typeLabel(t) { return t === 'personnel' ? 'Particulier' : R.meta('funding', t).short; }
  function isIssued(i) { return i.status !== 'prevue' && i.status !== 'annulee' && i.status !== 'brouillon'; }
  function lastPay(i) { var p = i.payments || []; return p.length ? p[p.length - 1].date : null; }
  function inScope() { return TR.all('invoices').filter(S.inScope); }
  function stateOf(i) { return S.invoiceState(i); }
  function lateDays(i) { return Math.max(0, D.diff(D.today(), i.dueDate)); }
  function dueLevel(i) { var l = lateDays(i); return l > 30 ? 3 : l > 15 ? 2 : l > 7 ? 1 : 0; }
  function sumConv(rows, fn) { return TR.sum(rows, function (i) { return S.conv(fn(i), i.currency); }); }
  function curName(c) { return c === 'XOF' ? 'en francs CFA' : 'en euros'; }
  function dec(n, cur) { return cur === 'XOF' ? String(Math.round(n)) : (Math.round(n * 100) / 100).toFixed(2).replace('.', ','); }
  function slug(s) { return TR.norm(s).replace(/[^a-z0-9]+/g, '').toUpperCase().slice(0, 12); }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function avgDelay(rows) {
    var d = [];
    rows.forEach(function (i) { if (i.status === 'payee' && lastPay(i)) { var n = D.diff(lastPay(i), i.issueDate); if (n >= 0) d.push(n); } });
    return d.length ? Math.round(TR.sum(d) / d.length) : null;
  }

  /* ---------- Filtres et onglets de la liste ---------- */
  function view() { return TR.vs('facturation', { tab: 'emettre', entity: '', payer: '', session: '', q: '', sel: {}, tmp: 0 }); }
  function baseRows(v) {
    var multi = S.siteId() === 'all';
    return inScope().filter(function (i) {
      if (multi && v.entity && i.entityId !== v.entity) return false;
      if (v.payer && i.payerType !== v.payer) return false;
      if (v.session && i.sessionId !== v.session) return false;
      if (v.q && !TR.match(i.id + ' ' + i.payerLabel + ' ' + i.stepLabel, v.q)) return false;
      return true;
    });
  }
  var TABS = {
    emettre: function (i, lim) { return i.status === 'prevue' && i.issueDate <= lim; },
    emises: function (i) { var s = stateOf(i); return s === 'emise' || s === 'partielle'; },
    retard: function (i) { return stateOf(i) === 'en_retard'; },
    payees: function (i) { return stateOf(i) === 'payee'; },
    toutes: function () { return true; }
  };
  function sortTab(tab, rows) {
    if (tab === 'emettre') return TR.sortBy(rows, function (i) { return i.issueDate + i.id; });
    if (tab === 'emises') return TR.sortBy(rows, function (i) { return i.dueDate + i.id; });
    if (tab === 'retard') return TR.sortBy(rows, function (i) { return i.dueDate + i.id; });
    if (tab === 'payees') return TR.sortBy(rows, function (i) { return (lastPay(i) || i.issueDate) + i.id; }, true);
    var done = TR.sortBy(rows.filter(function (i) { return i.status !== 'prevue'; }), function (i) { return i.issueDate + i.id; }, true);
    return done.concat(TR.sortBy(rows.filter(function (i) { return i.status === 'prevue'; }), function (i) { return i.issueDate + i.id; }));
  }
  function tabRows(v, base) {
    var lim = D.add(D.today(), 30), fn = TABS[v.tab] || TABS.toutes;
    return sortTab(v.tab, (base || baseRows(v)).filter(function (i) { return fn(i, lim); }));
  }

  /* ---------- Page « Facturation » ---------- */
  TR.route('facturation', {
    title: 'Facturation', space: 'bo',
    nav: { group: 'Gestion', label: 'Facturation', icon: 'facturation', order: 10, badge: function () { var n = S.finance().overdueCount; return n ? { n: n, warn: true } : null; } },
    render: function () {
      var v = view(), cur = S.cur(), fin = S.finance(), all = inScope(), base = baseRows(v), lim = D.add(D.today(), 30);
      var counts = {};
      Object.keys(TABS).forEach(function (k) { counts[k] = base.filter(function (i) { return TABS[k](i, lim); }).length; });
      return h`${ui.pageHead({
        eyebrow: 'Gestion', title: 'Facturation',
        sub: 'Les échéances prévues à l’inscription deviennent des factures quand le service est rendu, puis suivent leur encaissement jusqu’au lettrage. ' + (S.siteId() === 'all' ? 'Montants consolidés en euros ; chaque entité garde sa devise.' : 'Montants ' + curName(cur) + '.'),
        actions: ui.btn('Exports', 'fa.export', null, { icon: 'download' })
      })}
      <div class="stack">
        <div class="fa-kpis">${kpis(fin, all, cur)}</div>
        <div class="grid grid--2">${agingCard(cur)}${payerCard(all, cur)}</div>
        ${S.siteId() === 'all' ? entityCard(all) : ''}
        ${listCard(v, base, counts)}
        ${pcaCard(all, cur)}
        ${einvoiceCard(all)}
      </div>`;
    }
  });

  function kpis(fin, all, cur) {
    var delay = avgDelay(all), nPlan = all.filter(function (i) { return TABS.emettre(i, D.add(D.today(), 30)); }).length;
    return ui.kpis([
      { label: 'Facturé depuis janvier', value: F.kmoney(fin.yearInvoiced, cur), sub: 'factures émises cette année' },
      { label: 'Encaissé', value: F.kmoney(fin.paid, cur), tone: 'good', sub: fin.invoiced ? F.pct(fin.paid / fin.invoiced) + ' du total facturé' : null },
      { label: 'Reste à encaisser', value: F.kmoney(fin.outstanding, cur), sub: 'créances sur factures émises' },
      { label: 'En retard', value: F.kmoney(fin.overdue, cur), tone: fin.overdueCount ? 'bad' : 'good', sub: fin.overdueCount ? F.plural(fin.overdueCount, 'facture échue', 'factures échues') : 'aucune facture échue' },
      { label: 'À émettre sous 30 jours', value: F.kmoney(fin.plannedNext30, cur), tone: nPlan ? 'warn' : null, sub: F.plural(nPlan, 'échéance prévue', 'échéances prévues') },
      { label: 'Délai moyen de paiement', value: delay == null ? '—' : String(delay), unit: delay == null ? '' : ' jours', sub: 'de l’émission au dernier règlement' }
    ]);
  }

  /* Balance âgée : barre segmentée proportionnelle aux montants. */
  function agingCard(cur) {
    var b = S.aging(), total = TR.sum(b, function (x) { return x.amount; }), late = b[1].amount + b[2].amount + b[3].amount;
    return ui.card({
      title: 'Balance âgée', sub: 'créances ' + curName(cur),
      actions: late ? h`<button type="button" class="btn btn--sm btn--ghost" data-action="vs" data-page="facturation" data-key="tab" data-value="retard">Voir les retards</button>` : '',
      body: total ? h`<div class="stack">
        <div class="row row--between"><div><div class="small muted">Reste à encaisser</div><div class="fa-big num">${F.money(total, cur)}</div></div><div class="right"><div class="small muted">dont échu</div><div class="fa-big num ${late ? 'fa-bad' : ''}">${F.money(late, cur)}</div></div></div>
        <div class="fa-seg" role="img" aria-label="Répartition des créances par ancienneté">${b.map(function (x, k) { return x.amount > 0 ? h`<span class="fa-seg__s fa-seg__s--${k}" style="flex:${(x.amount / total * 100).toFixed(2)} 1 0" title="${x.label} : ${F.money(x.amount, cur)}"></span>` : ''; })}</div>
        <div class="fa-legend">${b.map(function (x, k) {
          return h`<div class="fa-legend__i"><span class="fa-dot fa-seg__s--${k}"></span><div><div class="small muted">${x.label}</div><div class="strong num">${F.money(x.amount, cur)}</div><div class="small faint">${F.plural(x.n, 'facture')} · ${total ? F.pct(x.amount / total) : '0 %'}</div></div></div>`;
        })}</div></div>` : ui.empty('Aucune créance ouverte', 'Toutes les factures émises sont réglées.')
    });
  }

  function topLate(cur) {
    var l = TR.sortBy(inScope().filter(function (i) { return stateOf(i) === 'en_retard'; }), function (i) { return S.conv(S.due(i), i.currency); }, true).slice(0, 4);
    if (!l.length) return '';
    return h`<div><div class="small muted" style="margin-bottom:6px">Plus gros retards</div><div class="list fa-toplate">${l.map(function (i) { return h`<a class="list__item" href="${ui.href('facture', i.id)}"><div class="list__main"><div class="list__title">${i.payerLabel}</div><div class="list__sub">${i.id} · ${lateDays(i)} jours de retard · relance n° ${i.reminders || 0}</div></div>${ui.money(S.due(i), i.currency)}</a>`; })}</div></div>`;
  }

  /* Par type de payeur : encours, retard et part des tiers payeurs. */
  function payerCard(all, cur) {
    var by = {}, tot = 0, third = 0, totDue = 0, thirdDue = 0;
    all.forEach(function (i) {
      if (!isIssued(i)) return;
      var b = by[i.payerType] || (by[i.payerType] = { type: i.payerType, invoiced: 0, due: 0, late: 0 });
      var t = S.conv(i.total, i.currency), d = S.conv(S.due(i), i.currency);
      b.invoiced += t; b.due += d; tot += t; totDue += d;
      if (stateOf(i) === 'en_retard') b.late += d;
      if (THIRD.indexOf(i.payerType) !== -1) { third += t; thirdDue += d; }
    });
    var rows = TR.sortBy(Object.keys(by).map(function (k) { return by[k]; }), function (b) { return b.due; }, true);
    return ui.card({
      title: 'Par financeur', sub: 'facturé, reste dû et retard', flush: true,
      body: rows.length ? h`${ui.table({
        rows: rows, compact: true,
        cols: [
          { label: 'Payeur', cell: function (b) { return h`<div class="strong">${typeLabel(b.type)}</div><div class="sub">${F.pct(tot ? b.invoiced / tot : 0)} du facturé</div>`; } },
          { label: 'Facturé', cls: 'right', cell: function (b) { return ui.money(b.invoiced, cur); } },
          { label: 'Reste dû', cls: 'right', cell: function (b) { return ui.money(b.due, cur); } },
          { label: 'Dont en retard', cls: 'right', cell: function (b) { return b.late ? h`<span class="fa-bad num nowrap strong">${F.money(b.late, cur)}</span>` : h`<span class="faint">—</span>`; } }
        ]
      })}<div class="fa-note">${ui.icon('info')}<span>Tiers payeurs (OPCO, CPF, Transitions Pro, FDFP) : <strong>${F.pct(tot ? third / tot : 0)}</strong> du facturé et <strong>${F.pct(totDue ? thirdDue / totDue : 0)}</strong> du reste dû. Ils règlent directement l’organisme par subrogation, sans avance de l’apprenant ni de l’entreprise.</span></div>` : ui.empty('Aucune facture émise', 'Le détail par financeur apparaîtra à la première émission.')
    });
  }

  /* Chaque entité dans sa devise, avec la ligne consolidée en euros. */
  function entityCard(all) {
    var rows = TR.all('entities').map(function (e) {
      var mine = all.filter(function (i) { return i.entityId === e.id; }), iss = mine.filter(isIssued);
      return {
        e: e, n: iss.length, invoiced: TR.sum(iss, function (i) { return i.total; }), paid: TR.sum(iss, function (i) { return i.paid || 0; }),
        due: TR.sum(iss, function (i) { return S.due(i); }), late: TR.sum(iss.filter(function (i) { return stateOf(i) === 'en_retard'; }), function (i) { return S.due(i); }),
        plan: TR.sum(mine.filter(function (i) { return TABS.emettre(i, D.add(D.today(), 30)); }), function (i) { return i.total; }), mine: mine
      };
    }).filter(function (r) { return r.mine.length; });
    var cons = { invoiced: 0, paid: 0, due: 0, late: 0, plan: 0, n: 0 };
    rows.forEach(function (r) { var f = S.conv(1, r.e.currency); ['invoiced', 'paid', 'due', 'late', 'plan', 'n'].forEach(function (k) { cons[k] += k === 'n' ? r.n : r[k] * f; }); });
    var cur = S.cur();
    return ui.card({
      title: 'Par entité', sub: 'chaque entité facture dans sa devise', flush: true,
      body: ui.table({
        rows: rows, compact: true,
        cols: [
          { label: 'Entité', cell: function (r) { return h`<div class="strong">${r.e.country}</div><div class="sub">${r.e.name}</div>`; } },
          { label: 'Devise', cls: 'tight', cell: function (r) { return ui.chip(r.e.currency === 'XOF' ? 'Franc CFA' : 'Euro'); } },
          { label: 'Factures', cls: 'right', cell: function (r) { return h`<span class="num">${F.num(r.n)}</span>`; } },
          { label: 'Facturé', cls: 'right', cell: function (r) { return ui.money(r.invoiced, r.e.currency); } },
          { label: 'Encaissé', cls: 'right', cell: function (r) { return ui.money(r.paid, r.e.currency); } },
          { label: 'Reste dû', cls: 'right', cell: function (r) { return ui.money(r.due, r.e.currency); } },
          { label: 'En retard', cls: 'right', cell: function (r) { return r.late ? h`<span class="fa-bad num nowrap strong">${F.money(r.late, r.e.currency)}</span>` : h`<span class="faint">—</span>`; } },
          { label: 'À émettre (30 j)', cls: 'right', cell: function (r) { return ui.money(r.plan, r.e.currency); } }
        ],
        foot: h`<tr><td colspan="2">Consolidé ${curName(cur)}</td><td class="right num">${F.num(cons.n)}</td><td class="right num nowrap">${F.money(cons.invoiced, cur)}</td><td class="right num nowrap">${F.money(cons.paid, cur)}</td><td class="right num nowrap">${F.money(cons.due, cur)}</td><td class="right num nowrap">${F.money(cons.late, cur)}</td><td class="right num nowrap">${F.money(cons.plan, cur)}</td></tr>`
      })
    });
  }

  /* ---------- Liste ---------- */
  function filterBar(v) {
    var all = inScope(), multi = S.siteId() === 'all';
    var types = TR.uniq(all.map(function (i) { return i.payerType; })).map(function (t) { return { id: t, label: typeLabel(t) }; });
    var sids = TR.uniq(all.map(function (i) { return i.sessionId; })), sessions = TR.sortBy(sids.map(function (id) { return TR.get('sessions', id); }).filter(Boolean), function (s) { return s.start; }, true);
    var active = v.q || v.payer || v.session || (multi && v.entity);
    return h`<div class="filters">${ui.search('facturation', 'q', v.q, 'Numéro, payeur, échéance…')}
      ${multi ? ui.filter('facturation', 'entity', [{ id: 'FR', label: 'France (euro)' }, { id: 'CI', label: 'Côte d’Ivoire (franc CFA)' }], v.entity, 'Toutes les entités') : ''}
      ${ui.filter('facturation', 'payer', types, v.payer, 'Tous les payeurs')}
      ${ui.filter('facturation', 'session', sessions.map(function (s) { var p = S.name('programmes', s.programmeId); return { id: s.id, label: s.id + ' · ' + (p.length > 34 ? p.slice(0, 33) + '…' : p) }; }), v.session, 'Toutes les sessions')}
      ${active ? ui.btn('Réinitialiser', 'fa.reset', null, { sm: true, icon: 'x' }) : ''}</div>`;
  }

  function listCard(v, base, counts) {
    var rows = tabRows(v, base), cur = S.cur();
    var tabs = [{ id: 'emettre', label: 'À émettre' }, { id: 'emises', label: 'Émises' }, { id: 'retard', label: 'En retard' }, { id: 'payees', label: 'Payées' }, { id: 'toutes', label: 'Toutes' }].map(function (t) { t.count = counts[t.id]; return t; });
    return ui.card({
      title: 'Factures et échéances', flush: true, cls: 'fa-list',
      body: h`<div class="fa-listhead">${ui.tabs('facturation', 'tab', tabs, v.tab)}${filterBar(v)}</div>${tabIntro(v, rows)}${tableOf(v, rows, cur)}`
    });
  }

  function tabIntro(v, rows) {
    if (v.tab === 'emettre') {
      var n = rows.filter(function (i) { return v.sel[i.id]; }).length, tot = sumConv(rows.filter(function (i) { return v.sel[i.id]; }), function (i) { return i.total; });
      return h`<div class="fa-intro">${ui.callout(h`<strong>L’émission suit le service fait.</strong> Une échéance prévue ne devient facture qu’à son émission : elle reçoit alors un numéro, part chez le payeur (par la plateforme de facturation électronique pour les entreprises en France) et le délai de règlement court à partir d’aujourd’hui. Sont listées les échéances dont la date prévue tombe dans les 30 prochains jours.`, 'thread', 'thread')}
        <div class="fa-bar"><span class="small muted">${n ? F.plural(n, 'échéance sélectionnée', 'échéances sélectionnées') + ' · ' + F.money(tot, S.cur()) : 'Cochez les échéances dont le service est rendu.'}</span>${ui.btn(n ? 'Émettre la sélection (' + n + ')' : 'Émettre la sélection', 'fa.issue.sel', null, { tone: 'primary', sm: true, icon: 'send', disabled: !n })}</div></div>`;
    }
    if (v.tab === 'retard') {
      var due = rows.filter(function (i) { return i.reminders < dueLevel(i); }).length;
      return h`<div class="fa-intro"><div class="fa-bar"><span class="small muted">${due ? h`<strong>${F.plural(due, 'relance due', 'relances dues')}</strong> aujourd’hui` : 'Aucune relance due aujourd’hui'} · relances automatiques à 7, 15 et 30 jours de retard, appel du payeur après la troisième.</span>${ui.btn('Relancer tout', 'fa.remind.all', null, { sm: true, icon: 'mail', tone: due ? 'primary' : null })}</div></div>`;
    }
    return '';
  }

  function tableOf(v, rows, cur) {
    var tab = v.tab, multi = rows.some(function (i) { return i.currency !== cur; }), allSel = rows.length && rows.every(function (i) { return v.sel[i.id]; });
    var cols = [];
    if (tab === 'emettre') cols.push({
      label: h`<input type="checkbox" data-input="fa.selall" aria-label="Tout sélectionner" ${allSel ? TR.raw('checked') : ''}>`, cls: 'tight',
      cell: function (i) { return h`<input type="checkbox" data-input="fa.sel" data-id="${i.id}" aria-label="Sélectionner ${i.id}" ${v.sel[i.id] ? TR.raw('checked') : ''}>`; }
    });
    cols.push({ label: 'Numéro', cell: function (i) { return h`<div class="mono strong">${i.id}</div><div class="sub">${i.stepLabel || ''}</div>`; } });
    cols.push({ label: 'Payeur', cell: function (i) { return h`<div class="strong fa-clip">${i.payerLabel}</div><div class="sub">${typeLabel(i.payerType)}${S.siteId() === 'all' ? ' · ' + (i.entityId === 'CI' ? 'Côte d’Ivoire' : 'France') : ''}</div>`; } });
    cols.push({ label: 'Session', cell: function (i) { var s = TR.get('sessions', i.sessionId); return h`<div>${ui.link('session', i.sessionId, i.sessionId)}</div><div class="sub fa-clip">${s ? S.name('programmes', s.programmeId) : ''}</div>`; } });
    cols.push({ label: tab === 'emettre' ? 'Date prévue' : 'Émission', cell: function (i) { return h`<span class="nowrap">${F.date(i.issueDate, 'court')}</span>${tab === 'emettre' ? h`<div class="sub">${F.rel(i.issueDate)}</div>` : ''}`; } });
    if (tab !== 'emettre') cols.push({ label: 'Échéance', cell: function (i) { var st = stateOf(i); return h`<span class="nowrap">${F.date(i.dueDate, 'court')}</span>${st === 'en_retard' ? h`<div class="sub fa-bad strong">+ ${lateDays(i)} j</div>` : st === 'payee' || st === 'annulee' ? '' : h`<div class="sub">${F.rel(i.dueDate)}</div>`}`; } });
    cols.push({ label: 'Montant', cls: 'right', cell: function (i) { return ui.money(i.total, i.currency); } });
    var amountIdx = cols.length - 1;
    if (tab !== 'emettre') cols.push({ label: 'Réglé', cls: 'right', cell: function (i) { return i.paid ? ui.money(i.paid, i.currency) : h`<span class="faint">—</span>`; } });
    if (tab === 'retard') cols.push({ label: 'Relances', cls: 'tight', cell: function (i) { var due = dueLevel(i); return h`${i.reminders ? ui.pill('n° ' + i.reminders, i.reminders >= 3 ? 'bad' : 'warn') : ui.pill('Aucune', 'neutral', true)}${i.reminders < due ? h`<div class="sub">relance due</div>` : ''}`; } });
    cols.push({ label: 'Statut', cls: 'tight', cell: function (i) { return ui.status('invoice', stateOf(i)); } });
    if (tab === 'retard') cols.push({ label: '', cls: 'tight', cell: function (i) { return ui.btn('Relancer', 'fa.remind', { id: i.id }, { sm: true, icon: 'mail' }); } });

    var tot = sumConv(rows, function (i) { return i.total; }), paid = sumConv(rows, function (i) { return i.paid || 0; });
    var foot = rows.length ? h`<tr>${tab === 'emettre' ? h`<td></td>` : ''}<td colspan="${amountIdx - (tab === 'emettre' ? 1 : 0)}">${F.plural(rows.length, 'ligne')}${rows.length > 200 ? ' (200 affichées)' : ''}${multi || S.siteId() === 'all' ? ' · total consolidé ' + curName(cur) : ''}</td><td class="right num nowrap">${F.money(tot, cur)}</td>${tab !== 'emettre' ? h`<td class="right num nowrap">${F.money(paid, cur)}</td>` : ''}<td colspan="${cols.length - amountIdx - (tab === 'emettre' ? 1 : 2)}"></td></tr>` : '';
    var emptyText = { emettre: ['Rien à émettre dans les 30 prochains jours', 'Les prochaines échéances apparaîtront ici dès qu’elles approchent de leur date.'], emises: ['Aucune facture en attente de règlement', 'Les factures émises et non échues apparaissent ici.'], retard: ['Aucune facture en retard', 'Tous les règlements sont à jour sur ce périmètre.'], payees: ['Aucune facture payée', 'Les factures soldées apparaissent ici.'], toutes: ['Aucun résultat', 'Modifiez les filtres pour élargir la recherche.'] }[tab];
    return ui.table({ cols: cols, rows: rows, max: 200, foot: foot, rowAction: function (i) { return { page: 'facture', id: i.id }; }, empty: v.q || v.payer || v.session || (v.entity && S.siteId() === 'all') ? ui.empty('Aucun résultat', 'Aucune ligne de cet onglet ne correspond aux filtres : modifiez-les ou réinitialisez-les.') : ui.empty(emptyText[0], emptyText[1]) });
  }

  /* ---------- Produits constatés d’avance ---------- */
  function pcaRows(all) {
    var bySess = TR.groupBy(all.filter(function (i) { return i.status !== 'annulee'; }), function (i) { return i.sessionId; });
    return TR.sortBy(TR.where('sessions', function (s) { return S.inScope(s) && s.status === 'en_cours' && s.daysTotal; }).map(function (s) {
      var l = bySess[s.id] || [], contract = TR.sum(l, function (i) { return i.subtotal; }), invoiced = TR.sum(l.filter(isIssued), function (i) { return i.subtotal; });
      var earned = contract * Math.min(s.daysDone, s.daysTotal) / s.daysTotal;
      return { s: s, contract: contract, invoiced: invoiced, earned: earned, pca: Math.max(0, invoiced - earned), fae: Math.max(0, earned - invoiced) };
    }).filter(function (r) { return r.contract > 0; }), function (r) { return r.pca; }, true);
  }
  function pcaCard(all, cur) {
    var rows = pcaRows(all), c = function (k) { return TR.sum(rows, function (r) { return S.conv(r[k], r.s.currency); }); };
    return ui.card({
      title: 'Produits constatés d’avance', sub: 'sessions en cours, montants hors taxes', flush: true,
      body: h`<div class="fa-intro">${ui.callout(h`<strong>Règle appliquée :</strong> produit acquis = montant contractuel de la session × jours réalisés ÷ jours de la session. Produit constaté d’avance = montant facturé − produit acquis, quand la facturation devance la formation. Si la formation a avancé plus vite que la facturation, la différence est une facture à établir.`, null, 'info')}</div>${ui.table({
        rows: rows, compact: true, rowAction: function (r) { return { page: 'session', id: r.s.id }; },
        empty: ui.empty('Aucune session en cours', 'Les produits constatés d’avance se calculent pendant le déroulement des sessions.'),
        cols: [
          { label: 'Session', cell: function (r) { return h`<div class="strong fa-clip">${S.name('programmes', r.s.programmeId)}</div><div class="sub">${r.s.id} · ${TR.get('sites', r.s.siteId).name}</div>`; } },
          { label: 'Avancement', cell: function (r) { return ui.meter(r.s.daysDone, r.s.daysTotal, r.s.daysDone + ' / ' + r.s.daysTotal + ' j'); } },
          { label: 'Contrat', cls: 'right', cell: function (r) { return ui.money(r.contract, r.s.currency); } },
          { label: 'Facturé', cls: 'right', cell: function (r) { return ui.money(r.invoiced, r.s.currency); } },
          { label: 'Produit acquis', cls: 'right', cell: function (r) { return ui.money(r.earned, r.s.currency); } },
          { label: 'Constaté d’avance', cls: 'right', cell: function (r) { return r.pca ? h`<strong class="num nowrap">${F.money(r.pca, r.s.currency)}</strong>` : h`<span class="faint">—</span>`; } },
          { label: 'À facturer', cls: 'right', cell: function (r) { return r.fae ? h`<span class="num nowrap fa-warn strong">${F.money(r.fae, r.s.currency)}</span>` : h`<span class="faint">—</span>`; } }
        ],
        foot: rows.length ? h`<tr><td colspan="2">Total ${S.siteId() === 'all' ? 'consolidé ' : ''}${curName(cur)}</td><td class="right num nowrap">${F.money(c('contract'), cur)}</td><td class="right num nowrap">${F.money(c('invoiced'), cur)}</td><td class="right num nowrap">${F.money(c('earned'), cur)}</td><td class="right num nowrap">${F.money(c('pca'), cur)}</td><td class="right num nowrap">${F.money(c('fae'), cur)}</td></tr>` : ''
      })}`
    });
  }

  /* ---------- Facturation électronique ---------- */
  function einvoiceCard(all) {
    var iss = all.filter(isIssued), fr = iss.filter(function (i) { return i.entityId === 'FR'; }), ci = iss.filter(function (i) { return i.entityId === 'CI'; });
    var b2b = function (i) { return i.payerType === 'entreprise' || i.payerType === 'opco'; };
    var tiles = [];
    if (fr.length) {
      tiles.push({ label: 'Transmises en France', value: String(fr.filter(function (i) { return i.eInvoice === 'transmise'; }).length), tone: 'good', sub: 'format structuré, plateforme agréée' });
      tiles.push({ label: 'À transmettre', value: String(fr.filter(function (i) { return b2b(i) && i.eInvoice !== 'transmise'; }).length), sub: 'entreprises et OPCO non encore transmises' });
      tiles.push({ label: 'Sans transmission', value: String(fr.filter(function (i) { return !b2b(i); }).length), sub: 'particuliers et financeurs institutionnels' });
    }
    if (ci.length) tiles.push({ label: 'Émises en Côte d’Ivoire', value: String(ci.length), sub: 'certifiées par le système national' });
    return ui.card({
      title: 'Facturation électronique', sub: 'suivi de la transmission des factures émises',
      body: h`<div class="stack">${tiles.length ? ui.kpis(tiles) : ui.empty('Aucune facture émise', 'Le suivi apparaît dès la première émission.')}
        <p class="small muted">Chaque facture émise est transmise au format structuré par l’intermédiaire d’une plateforme agréée pour la France, et certifiée par le système national de facture électronique pour la Côte d’Ivoire. Le statut de transmission figure sur la fiche de chaque facture.</p></div>`
    });
  }

  /* ---------- Actions de la liste ---------- */
  TR.onInput('fa.sel', function (value, d) { var v = view(); if (value) v.sel[d.id] = true; else delete v.sel[d.id]; });
  TR.onInput('fa.selall', function (value) { var v = view(); tabRows(v).forEach(function (i) { if (value) v.sel[i.id] = true; else delete v.sel[i.id]; }); });
  TR.on('fa.reset', function () { var v = view(); v.q = ''; v.payer = ''; v.session = ''; v.entity = ''; });
  TR.on('fa.issue.sel', function () {
    var v = view(), ids = tabRows(v).filter(function (i) { return v.sel[i.id]; }).map(function (i) { return i.id; }), total = 0, nums = [];
    if (!ids.length) return ui.toast('Aucune échéance sélectionnée', { tone: 'bad', text: 'Cochez au moins une échéance à émettre.' });
    ids.forEach(function (id) { var c = O.invoice.issue(id); if (c) { total += S.conv(c.total, c.currency); nums.push(c.id); } delete v.sel[id]; });
    ui.toast(F.plural(nums.length, 'facture émise', 'factures émises'), { tone: 'good', text: F.money(total, S.cur()) + ' mis en recouvrement. Premier numéro : ' + nums[0] + '.', link: nums.length === 1 ? ['facture', nums[0], 'Ouvrir la facture'] : null });
  });
  TR.on('fa.remind', function (d) {
    var i = TR.get('invoices', d.id), before = i ? i.reminders : 0;
    if (!i) return;
    O.invoice.remind(d.id);
    if (TR.get('invoices', d.id).reminders === before) ui.toast('Relance non envoyée', { tone: 'bad', text: 'La règle d’automatisation « Facture en retard » est désactivée. Réactivez-la dans Automatisations.' });
  });
  TR.on('fa.remind.all', function () {
    var n = O.invoice.remindAll();
    if (n) ui.toast(F.plural(n, 'relance envoyée', 'relances envoyées'), { tone: 'good', text: 'Chaque payeur a reçu la relance correspondant à l’ancienneté de son retard.' });
    else ui.toast('Aucune relance due aujourd’hui', { text: 'Toutes les factures en retard ont déjà reçu la relance correspondant à leur ancienneté.' });
  });

  /* ---------- Exports ---------- */
  function ecritures(month) {
    var rows = [], n = 0, tot = {}, list = TR.sortBy(inScope().filter(function (i) { return isIssued(i) && i.issueDate.slice(0, 7) === month; }), function (i) { return i.issueDate + i.id; });
    rows.push(['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib', 'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'ValidDate', 'Montantdevise', 'Idevise'].join('|'));
    list.forEach(function (i) {
      n++;
      var ent = TR.get('entities', i.entityId), d = i.issueDate.replace(/-/g, ''), num = pad(n, 6), cur = i.currency, lib = 'Facture ' + i.id + ' ' + i.payerLabel;
      var aux = THIRD.indexOf(i.payerType) !== -1 || !(i.companyId || i.personId) ? slug(i.payerLabel) : (i.companyId || i.personId).replace('-', '');
      var let_ = i.status === 'payee' ? 'A' + pad(n, 4) : '';
      function line(acc, accLib, a, ax, axLib, debit, credit) { return ['VE', 'Journal des ventes', num, d, acc, accLib, a, axLib, i.id, d, lib, debit, credit, ax, d, '', cur].join('|'); }
      rows.push(line('411000', 'Clients', aux, let_, i.payerLabel, dec(i.total, cur), ''));
      rows.push(line('706000', 'Prestations de formation', '', '', '', '', dec(i.subtotal, cur)));
      if (ent.vatRate && i.vat) rows.push(line('445710', 'TVA collectée', '', '', '', '', dec(i.vat, cur)));
      tot[cur] = tot[cur] || { d: 0, c: 0 };
      tot[cur].d += i.total; tot[cur].c += i.subtotal + (ent.vatRate ? i.vat : 0);
    });
    return { text: rows.join('\n'), n: n, tot: tot };
  }
  function csv(rows) {
    function q(x) { return '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"'; }
    var out = [['Numéro', 'Payeur', 'Type de payeur', 'Session', 'Émission', 'Échéance', 'Devise', 'Montant HT', 'TVA', 'Montant TTC', 'Réglé', 'Reste dû', 'Statut'].map(q).join(';')];
    rows.forEach(function (i) { out.push([i.id, i.payerLabel, typeLabel(i.payerType), i.sessionId, i.issueDate, i.dueDate, i.currency, dec(i.subtotal, i.currency), dec(i.vat, i.currency), dec(i.total, i.currency), dec(i.paid || 0, i.currency), dec(S.due(i), i.currency), R.label('invoice', stateOf(i))].map(q).join(';')); });
    return out.join('\n');
  }
  function openExport() {
    var v = view(), ex = TR.vs('facturation-export', { month: D.today().slice(0, 7) }), months = [];
    var all = inScope().filter(isIssued);
    for (var m = 0; m < 12; m++) { var key = D.addMonths(D.monthStart(D.today()), -m).slice(0, 7); months.push({ id: key, label: cap(F.date(key + '-01', 'mois')) + ' · ' + F.plural(all.filter(function (i) { return i.issueDate.slice(0, 7) === key; }).length, 'facture') }); }
    var e = ecritures(ex.month), rows = tabRows(v), curs = Object.keys(e.tot);
    var tabName = { emettre: 'à émettre', emises: 'émises', retard: 'en retard', payees: 'payées', toutes: 'toutes' }[v.tab];
    ui.modal({
      title: 'Exports', size: 'xl',
      body: h`<div class="stack stack--lg">
        <section class="stack"><div><h3>Écritures comptables du mois</h3><p class="small muted">Journal des ventes : une écriture par facture émise, au débit du compte client 411 et au crédit du compte de produits 706 (et de la TVA collectée quand l’entité y est assujettie). Les factures annulées par avoir et les échéances non émises sont exclues.</p></div>
          <div class="row row--wrap">${ui.filter('facturation-export', 'month', months, ex.month)}<span class="small muted">${F.plural(e.n, 'facture')} · ${curs.length ? curs.map(function (c) { return 'débit ' + F.money(e.tot[c].d, c, { cents: true }) + ' = crédit ' + F.money(e.tot[c].c, c, { cents: true }); }).join(' · ') : 'aucune écriture ce mois-ci'}</span><span class="grow"></span>${ui.btn('Copier les écritures', 'fa.copy', { kind: 'ecr' }, { tone: 'primary', icon: 'copy', sm: true, disabled: !e.n })}</div>
          <textarea class="textarea fa-code" readonly rows="9" aria-label="Écritures comptables" wrap="off">${e.n ? e.text : 'Aucune facture émise sur ce mois pour le périmètre choisi.'}</textarea></section>
        <section class="stack"><div><h3>Factures filtrées (tableau)</h3><p class="small muted">Reprend l’onglet « ${tabName} » et les filtres de l’écran : ${F.plural(rows.length, 'ligne')}. Séparateur point-virgule, montants à virgule décimale, ouvrable dans un tableur.</p></div>
          <div class="row">${ui.btn('Copier le tableau', 'fa.copy', { kind: 'csv' }, { tone: 'primary', icon: 'copy', sm: true, disabled: !rows.length })}</div>
          <textarea class="textarea fa-code" readonly rows="7" aria-label="Tableau des factures filtrées" wrap="off">${rows.length ? csv(rows) : 'Aucune facture ne correspond aux filtres actuels.'}</textarea></section></div>`,
      foot: ui.btn('Fermer', 'modal.close')
    });
  }
  TR.on('fa.export', openExport);
  TR.on('fa.copy', function (d) {
    var v = view();
    if (d.kind === 'ecr') ui.copy(ecritures(TR.vs('facturation-export').month).text, 'Écritures comptables copiées');
    else ui.copy(csv(tabRows(v)), 'Tableau des factures copié');
  });

  /* ---------- Fiche facture ---------- */
  function stepsOf(i) {
    var st = stateOf(i), r = i.reminders || 0, idx = st === 'prevue' ? 0 : st === 'payee' ? 4 : r ? 2 : 1;
    var subs = [F.date(i.issueDate, 'court'), isIssued(i) ? 'le ' + F.date(i.issueDate, 'court') : '', r ? F.plural(r, 'relance') : '', st === 'payee' ? 'le ' + F.date(lastPay(i), 'court') : i.paid ? 'reste ' + F.money(S.due(i), i.currency) : ''];
    subs[0] = st === 'prevue' ? 'prévue le ' + F.date(i.issueDate, 'court') : '';
    return ['Prévue', 'Émise', 'Relancée', 'Payée'].map(function (l, k) { return { label: l, sub: subs[k], state: k < idx ? 'done' : k === idx ? 'current' : '' }; });
  }
  function reminderHistory(i) {
    var live = TR.where('events', function (e) { return e.invoiceId === i.id && /^Relance/.test(e.text); }), out = [];
    for (var k = 1; k <= (i.reminders || 0); k++) {
      var e = live.filter(function (x) { return x.text.indexOf('n° ' + k) !== -1; })[0];
      out.push({ n: k, at: e ? e.at : D.add(i.dueDate, SEUILS[k - 1] || 30), live: !!e });
    }
    return out;
  }

  TR.route('facture', {
    title: 'Facture', space: 'bo', parent: 'facturation',
    render: function (id) {
      var i = TR.get('invoices', id);
      if (!i) return h`${ui.pageHead({ crumbs: [['Facturation', 'facturation'], [id || 'Facture']], title: 'Facture introuvable' })}${ui.empty('Cette facture n’existe plus', h`Si une échéance vient d’être émise, elle a reçu son numéro définitif. ${ui.link('facturation', null, 'Retour à la facturation')}`)}`;
      var st = stateOf(i), cur = i.currency, ent = TR.get('entities', i.entityId), s = TR.get('sessions', i.sessionId), due = S.due(i), planned = i.status === 'prevue';
      var company = i.companyId ? TR.get('companies', i.companyId) : null, person = i.personId ? TR.get('people', i.personId) : null;
      var actions = '';
      if (planned) actions = ui.btn('Émettre la facture', 'fa.issue', { id: i.id }, { tone: 'primary', icon: 'send' });
      else if (st !== 'annulee') actions = h`${st === 'en_retard' ? ui.btn((i.reminders || 0) >= 3 ? 'Relancer à nouveau' : 'Relancer · n° ' + ((i.reminders || 0) + 1), 'fa.remind', { id: i.id }, { icon: 'mail' }) : ''}${due > 0 ? ui.btn('Enregistrer un règlement', 'fa.pay', { id: i.id }, { tone: 'primary', icon: 'wallet' }) : ''}${!i.paid && st !== 'payee' ? ui.btn('Annuler par avoir', 'fa.cancel', { id: i.id }, { tone: 'danger', icon: 'x' }) : ''}`;
      var filDetail = i.lines.length === 1 ? { enrolmentId: i.lines[0].enrolmentId } : { sessionId: i.sessionId };
      var hist = reminderHistory(i);
      var third = THIRD.indexOf(i.payerType) !== -1;
      return h`${ui.pageHead({
        crumbs: [['Facturation', 'facturation'], [i.id]], eyebrow: (i.stepLabel || 'Facture') + ' · ' + typeLabel(i.payerType), title: (planned ? 'Échéance ' : 'Facture ') + i.id,
        actions: h`${ui.status('invoice', st)}${actions}${ui.btn('Ouvrir la facture', 'invoice.open', { id: i.id }, { icon: 'eye' })}`
      })}
      <div class="stack">
        ${st === 'annulee' ? ui.callout('Cette facture a été annulée par avoir : elle ne figure plus dans les créances ni dans le facturé.', 'warn') : ui.card({ body: ui.steps(stepsOf(i)) })}
        ${planned ? ui.callout(h`Échéance prévue au ${F.date(i.issueDate)} : elle n’a pas encore de numéro de facture. L’émission suit le service fait ; à l’émission, le délai de règlement de ${R.paymentTerms(i.payerType)} jours court à partir du jour même.`, 'thread', 'thread') : ''}
        <div class="grid grid--main"><div class="stack">
          ${ui.card({ title: 'Aperçu de la facture', cls: 'fa-paper', body: TR.docs.invoice(i) })}
          ${ui.card({
            title: 'Lignes et dossiers', sub: F.plural(i.lines.length, 'ligne'), flush: true,
            body: ui.table({
              rows: i.lines, compact: true,
              cols: [
                { label: 'Apprenant', cell: function (l) { return h`<div class="strong">${ui.link('contact', l.personId, S.name('people', l.personId))}</div><div class="sub">${ui.link('dossier', l.enrolmentId, 'Dossier ' + l.enrolmentId)}</div>`; } },
                { label: 'Désignation', cell: function (l) { return h`<span class="small">${l.label}</span>`; } },
                { label: i.vatRate ? 'Montant HT' : 'Montant', cls: 'right', cell: function (l) { return ui.money(l.amount, cur); } }
              ],
              foot: h`<tr><td colspan="2">${i.vatRate ? 'Total HT' : 'Total'}</td><td class="right num nowrap">${F.money(i.subtotal, cur, { cents: true })}</td></tr>`
            })
          })}
        </div><div class="stack">
          ${ui.card({
            title: 'Détail', body: ui.dl([
              ['Payeur', h`<strong>${i.payerLabel}</strong><div class="small muted">${R.meta('funding', i.payerType).label}</div>`],
              third ? ['Mode de règlement', h`Par le financeur, en subrogation${person ? ' pour ' + person.name : ''}`] : null,
              company ? ['Entreprise', ui.link('compte', company.id, company.name)] : null,
              !company && person ? ['Personne', ui.link('contact', person.id, person.name)] : null,
              ['Session', s ? ui.link('session', s.id, s.id + ' · ' + S.name('programmes', s.programmeId)) : '—'],
              ['Entité', ent.name],
              ['Émission', F.date(i.issueDate)], ['Échéance', h`${F.date(i.dueDate)}${st === 'en_retard' ? h` <span class="fa-bad strong">· ${lateDays(i)} jours de retard</span>` : ''}`],
              ['Montant HT', F.money(i.subtotal, cur, { cents: true })],
              ['TVA', i.vatRate ? F.pct(i.vatRate) + ' : ' + F.money(i.vat, cur, { cents: true }) : ent.vatNote],
              ['Total à payer', h`<strong class="num">${F.money(i.total, cur, { cents: true })}</strong>`],
              ['Réglé', F.money(i.paid || 0, cur, { cents: true })],
              ['Reste dû', h`<strong class="num ${due > 0 && st === 'en_retard' ? 'fa-bad' : ''}">${F.money(due, cur, { cents: true })}</strong>`],
              ['Facture électronique', i.eInvoice ? ui.pill('Transmise à la plateforme agréée', 'good') : !isIssued(i) ? 'Après émission' : i.entityId === 'CI' ? 'Certifiée par le système national' : 'Pas de transmission structurée pour ce payeur']
            ])
          })}
          ${isIssued(i) || st === 'annulee' ? ui.card({
            title: 'Règlements reçus', sub: i.payments.length ? F.plural(i.payments.length, 'règlement') : null, flush: true,
            body: h`${i.payments.length ? h`<div class="list">${i.payments.map(function (p) { return h`<div class="list__item"><div class="list__main"><div class="list__title">${F.date(p.date)}</div><div class="list__sub">${p.method}</div></div>${ui.money(p.amount, cur)}</div>`; })}</div>` : ui.empty('Aucun règlement reçu', due > 0 ? 'Le premier règlement s’enregistre depuis le bouton en haut de la page.' : '')}${i.total ? h`<div class="fa-pay">${ui.meter(i.paid || 0, i.total, F.pct((i.paid || 0) / i.total) + ' réglé', st === 'payee' ? 'good' : st === 'en_retard' ? 'bad' : null)}<div class="small muted">Reste dû : <strong class="num">${F.money(due, cur, { cents: true })}</strong></div></div>` : ''}`
          }) : ''}
          ${isIssued(i) ? ui.card({
            title: 'Relances', sub: hist.length ? F.plural(hist.length, 'envoyée') : null, flush: true,
            body: hist.length || st === 'en_retard' ? h`<div class="list">${hist.map(function (x) { return h`<div class="list__item"><div class="list__main"><div class="list__title">Relance n° ${x.n}</div><div class="list__sub">${F.date(x.at)} · envoyée au payeur${x.live ? '' : ' (automatique)'}</div></div>${ui.pill(x.n >= 3 ? 'Dernier rappel' : 'Rappel', x.n >= 3 ? 'bad' : 'warn')}</div>`; })}${st === 'en_retard' ? h`<div class="list__item"><div class="list__main"><div class="list__title">${(i.reminders || 0) < dueLevel(i) ? 'Relance n° ' + ((i.reminders || 0) + 1) + ' due aujourd’hui' : (i.reminders || 0) >= 3 ? 'Appel du payeur à planifier' : 'Prochaine relance : n° ' + ((i.reminders || 0) + 1) + ' à ' + SEUILS[i.reminders || 0] + ' jours de retard'}</div><div class="list__sub">Relances automatiques à 7, 15 et 30 jours après l’échéance</div></div></div>` : ''}</div>` : ui.empty('Aucune relance', st === 'payee' ? 'Cette facture a été réglée sans relance.' : 'La facture n’est pas encore échue.')
          }) : ''}
          ${ui.card({ title: 'Le fil du dossier', sub: i.lines.length === 1 ? 'dossier ' + i.lines[0].enrolmentId : 'session ' + i.sessionId, cls: 'card--thread', body: ui.thread(S.thread(filDetail), { max: 14 }) })}
        </div></div>
      </div>`;
    }
  });

  TR.on('fa.issue', function (d) {
    var c = O.invoice.issue(d.id);
    if (!c) return;
    ui.toast('Facture ' + c.id + ' émise', { tone: 'good', text: F.money(c.total, c.currency) + ' à régler avant le ' + F.date(c.dueDate) + (c.eInvoice ? ', transmise à la plateforme agréée.' : '.') });
    TR.go('facture', c.id);
  });
  TR.on('fa.cancel', function (d) {
    var i = TR.get('invoices', d.id);
    if (!i) return;
    ui.confirm({
      title: 'Annuler la facture ' + i.id + ' par avoir ?', danger: true, okLabel: 'Émettre l’avoir',
      text: 'Un avoir du montant total (' + F.money(i.total, i.currency, { cents: true }) + ') annule la facture : elle sort des créances et du facturé, et l’opération est tracée au fil du dossier. Cette action est définitive.',
      onOk: function () { O.invoice.cancel(i.id); ui.toast('Facture annulée par avoir', { tone: 'good', text: i.id + ' ne figure plus dans les créances.' }); }
    });
  });
  TR.on('fa.pay', function (d) {
    var i = TR.get('invoices', d.id);
    if (!i) return;
    var due = S.due(i), xof = i.currency === 'XOF', methods = ['Virement', 'Carte bancaire', 'Prélèvement', 'Chèque'].concat(xof ? ['Paiement mobile'] : []);
    ui.modal({
      title: 'Enregistrer un règlement',
      body: h`<form data-submit="fa.pay.save" data-id="${i.id}" class="stack"><p class="muted">Facture <span class="mono">${i.id}</span> · ${i.payerLabel}<br>Reste dû : <strong class="num">${F.money(due, i.currency, { cents: true })}</strong> sur ${F.money(i.total, i.currency, { cents: true })}</p>
        <div class="form-grid">${ui.field('Montant reçu', ui.input('amount', xof ? Math.round(due) : Math.round(due * 100) / 100, { type: 'number', required: true, min: xof ? 1 : 0.01, step: xof ? 1 : 0.01 }), 'Un règlement partiel est possible ; il ne peut pas dépasser le reste dû.')}
        ${ui.field('Date du règlement', ui.input('date', D.today(), { type: 'date', required: true }))}
        ${ui.field('Mode de règlement', ui.select('method', methods, 'Virement'))}</div>
        <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn('Enregistrer le règlement', null, null, { tone: 'primary', submit: true, icon: 'check' })}</div></form>`
    });
  });
  TR.onSubmit('fa.pay.save', function (v, d) {
    var i = TR.get('invoices', d.id);
    if (!i) return ui.closeModal();
    var amt = Math.round((+String(v.amount).replace(',', '.') || 0) * 100) / 100, due = S.due(i);
    if (!(amt > 0)) return ui.toast('Montant invalide', { tone: 'bad', text: 'Saisissez un montant supérieur à zéro.' });
    if (amt > due + 0.005) return ui.toast('Montant supérieur au reste dû', { tone: 'bad', text: 'Le règlement ne peut pas dépasser ' + F.money(due, i.currency, { cents: true }) + '. Un trop-perçu se traite par avoir.' });
    if (!v.date || v.date > D.today()) return ui.toast('Date invalide', { tone: 'bad', text: 'La date d’un règlement reçu ne peut pas être dans le futur.' });
    if (v.date < i.issueDate) return ui.toast('Date invalide', { tone: 'bad', text: 'Le règlement ne peut pas précéder l’émission de la facture (' + F.date(i.issueDate) + ').' });
    var r = O.invoice.pay(i.id, amt, v.method, v.date);
    ui.closeModal();
    ui.toast(r.status === 'payee' ? 'Facture soldée' : 'Règlement partiel enregistré', { tone: 'good', text: F.money(amt, i.currency, { cents: true }) + ' reçus' + (r.status === 'payee' ? ' : la facture est payée et lettrée.' : '. Reste dû : ' + F.money(S.due(r), i.currency, { cents: true }) + '.') });
  });

  /* Le filtre du mois d’export passe par l’action générique « vs » : on rouvre la fenêtre avec le nouveau mois. */
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el && el.dataset && el.dataset.input === 'vs' && el.dataset.page === 'facturation-export') setTimeout(openExport, 0);
  });
})();
