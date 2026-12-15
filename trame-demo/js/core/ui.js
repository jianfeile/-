/* Trame — composants d'interface. Chaque fonction renvoie un fragment sûr (TR.html) ; aucune ne touche au DOM,
   sauf la fenêtre modale, les notifications et le bloc de signature qui vivent hors de l'écran courant. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, F = TR.fmt, R = TR.rules;
  var ui = (TR.ui = {});

  /* ---------- Icônes (tracés 24 × 24, trait) ---------- */
  var ICONS = {
    cockpit: 'M3 13h7V3H3zM14 21h7V11h-7zM3 21h7v-5H3zM14 3v5h7V3z',
    pipeline: 'M3 5h18M6 12h12M10 19h4',
    comptes: 'M4 21V5l8-2v18M12 9l8 2v10M8 9v.01M8 13v.01M8 17v.01M16 14v.01M16 18v.01',
    catalogue: 'M4 4h7v16H4zM13 4h7v16h-7zM7 8h1M16 8h1M7 12h1M16 12h1',
    sessions: 'M3 9l9-5 9 5-9 5zM7 12v4c0 1.5 2.5 3 5 3s5-1.5 5-3v-4M21 9v6',
    planning: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5M8 14h2M14 14h2M8 17h2',
    inscriptions: 'M15 4h4v17H5V4h4M9 3h6v4H9zM9 12l2 2 4-4M9 17h6',
    documents: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
    presences: 'M4 20c0-3 3-5 6-5s6 2 6 5M10 11a4 4 0 100-8 4 4 0 000 8zM16 10l2 2 4-4',
    evaluations: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
    qualite: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
    certifications: 'M12 14a5 5 0 100-10 5 5 0 000 10zM9 13l-2 8 5-3 5 3-2-8',
    facturation: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
    formateurs: 'M3 5h18v11H3zM8 21h8M12 16v5M7 9h5M7 12h8',
    automatisations: 'M13 2L4 14h7l-1 8 9-12h-7z',
    connecteurs: 'M9 7V3M15 7V3M7 7h10v5a5 5 0 01-10 0zM12 17v4',
    parametres: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 1-2-1.5V4h-4v2.5L9 8 7 7l-2 4 2 1v0l-2 1 2 4 2-1 2 1.5V20h4v-2.5l2-1.5 2 1 2-4z',
    search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
    plus: 'M12 5v14M5 12h14',
    check: 'M5 12l5 5 9-10',
    x: 'M6 6l12 12M18 6L6 18',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    back: 'M19 12H5M11 6l-6 6 6 6',
    alert: 'M12 3l10 18H2zM12 10v5M12 18v.01',
    info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v6M12 7v.01',
    mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
    phone: 'M8 2h8v20H8zM11 18h2',
    sign: 'M3 17c3-6 5-9 7-9s0 8 2 8 3-5 5-5 2 3 4 3M3 21h18',
    download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    print: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z',
    user: 'M4 21c0-4 4-6 8-6s8 2 8 6M12 11a4 4 0 100-8 4 4 0 000 8z',
    building: 'M5 21V3h9v18M14 9h5v12M9 7v.01M9 11v.01M9 15v.01',
    euro: 'M18 6a7 7 0 100 12M4 10h9M4 14h9',
    clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
    globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    refresh: 'M4 12a8 8 0 0114-5l2 2M20 4v5h-5M20 12a8 8 0 01-14 5l-2-2M4 20v-5h5',
    filter: 'M3 5h18l-7 8v6l-4 2v-8z',
    thread: 'M4 6c6 0 4 6 10 6s4 6 6 6M4 6v.01M20 18v.01',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
    lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
    send: 'M21 3L3 10l7 3 3 7zM10 13l5-5',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
    upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
    play: 'M7 4l13 8-13 8z',
    calendar: 'M4 6h16v15H4zM4 10h16M8 3v5M16 3v5',
    video: 'M3 6h13v12H3zM16 10l5-3v10l-5-3',
    pin: 'M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11zM12 12a2 2 0 100-4 2 2 0 000 4z',
    chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
    link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
    trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
    edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
    wallet: 'M3 6h16v3h2v8h-2v3H3zM16 13v.01',
    more: 'M5 12v.01M12 12v.01M19 12v.01'
  };
  ui.icon = function (name) {
    return TR.raw('<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (ICONS[name] || ICONS.info) + '"/></svg>');
  };

  /* ---------- Étiquettes et identités ---------- */
  ui.pill = function (label, tone, plain) { return h`<span class="pill pill--${tone || 'neutral'}${plain ? ' pill--plain' : ''}">${label}</span>`; };
  /* ui.status('enrol', 'inscrit') — kind : opp | enrol | session | invoice | doc | attendance */
  ui.status = function (kind, id) { var m = R.meta(kind, id); return ui.pill(m.label, m.tone); };
  ui.chip = function (label) { return h`<span class="chip">${label}</span>`; };
  ui.sys = function (system) {
    var m = R.systems[system] || { tone: 'neutral' }, I = TR.i18n, k = 'étiquette : ' + system;
    /* Hors français, une étiquette peut avoir sa forme courte (« Scolarité » : menu « Academic administration », étiquette « Academics »). */
    if (I && I.lang !== 'fr' && I.has(I.lang, k)) return h`<span class="tag-sys tag-sys--${m.tone}" data-i18n-skip>${I.t(k)}</span>`;
    return h`<span class="tag-sys tag-sys--${m.tone}">${system}</span>`;
  };
  function hue(name) { var s = 0, n = String(name || ''); for (var i = 0; i < n.length; i++) s = (s + n.charCodeAt(i) * (i + 1)) % 6; return s + 1; }
  ui.avatar = function (name, size) { return h`<span class="avatar avatar--h${hue(name)}${size ? ' avatar--' + size : ''}" aria-hidden="true">${F.initials(name)}</span>`; };
  ui.who = function (name, sub, size) { return h`<span class="who">${ui.avatar(name, size)}<span class="grow"><span class="who__name">${name}</span>${sub ? h`<span class="who__sub" style="display:block">${sub}</span>` : ''}</span></span>`; };
  ui.money = function (n, cur, opts) { return h`<span class="num nowrap">${F.money(n, cur, opts)}</span>`; };
  ui.stars = function (avg) {
    if (avg == null) return h`<span class="faint">—</span>`;
    var n = Math.round(avg), s = '';
    for (var i = 1; i <= 5; i++) s += i <= n ? '★' : '<span class="off">★</span>';
    return h`<span class="stars" title="${F.dec(avg)} sur 5">${TR.raw(s)}</span>`;
  };

  /* ---------- Liens et boutons ----------
     ui.link('session', 'SES-27-001', 'Voir la session') -> <a href="#session--SES-27-001">
     ui.btn('Valider', 'enrol.validate', { id: 'INS-00012' }, { tone: 'primary', icon: 'check', sm: true }) */
  ui.href = function (page, id) { return '#' + page + (id ? '--' + id : ''); };
  ui.link = function (page, id, label, cls) { return h`<a href="${ui.href(page, id)}" class="${cls || ''}">${label}</a>`; };
  function dataAttrs(data) {
    var s = '';
    for (var k in data || {}) if (data[k] != null) s += ' data-' + k.replace(/[A-Z]/g, function (c) { return '-' + c.toLowerCase(); }) + '="' + TR.esc(data[k]) + '"';
    return TR.raw(s);
  }
  ui.data = dataAttrs;
  ui.btn = function (label, action, data, o) {
    o = o || {};
    return h`<button type="${o.submit ? 'submit' : 'button'}" class="btn${o.tone ? ' btn--' + o.tone : ''}${o.sm ? ' btn--sm' : ''}${o.block ? ' btn--block' : ''}" ${action ? TR.raw('data-action="' + TR.esc(action) + '"') : ''}${dataAttrs(data)}${o.disabled ? TR.raw(' disabled') : ''}${o.title ? TR.raw(' title="' + TR.esc(o.title) + '"') : ''}>${o.icon ? ui.icon(o.icon) : ''}${label}</button>`;
  };
  ui.linkBtn = function (label, page, id, o) {
    o = o || {};
    return h`<a class="btn${o.tone ? ' btn--' + o.tone : ''}${o.sm ? ' btn--sm' : ''}" href="${ui.href(page, id)}">${o.icon ? ui.icon(o.icon) : ''}${label}</a>`;
  };

  /* ---------- Blocs ---------- */
  /* ui.pageHead({ eyebrow, title, sub, actions: fragment, crumbs: [[label, page, id], …] }) */
  ui.pageHead = function (o) {
    return h`${o.crumbs ? h`<nav class="crumbs" aria-label="Fil d’Ariane">${TR.join(o.crumbs.map(function (c) { return c[1] ? ui.link(c[1], c[2], c[0]) : h`<span>${c[0]}</span>`; }), TR.raw('<span>›</span>'))}</nav>` : ''}
    <header class="page-head"><div class="page-head__titles">${o.eyebrow ? h`<div class="eyebrow">${o.eyebrow}</div>` : ''}<h1>${o.title}</h1>${o.sub ? h`<p>${o.sub}</p>` : ''}</div>${o.actions ? h`<div class="page-head__actions">${o.actions}</div>` : ''}</header>`;
  };
  /* ui.card({ title, sub, actions, body, flush, foot, cls }) */
  ui.card = function (o) {
    return h`<section class="card ${o.cls || ''}">${o.title ? h`<div class="card__head"><h3>${o.title}</h3>${o.sub ? h`<span class="muted">${o.sub}</span>` : ''}${o.actions || ''}</div>` : ''}<div class="card__body${o.flush ? ' card__body--flush' : ''}">${o.body}</div>${o.foot ? h`<div class="card__foot">${o.foot}</div>` : ''}</section>`;
  };
  /* ui.kpi({ label, value, unit, sub, tone, page, id }) */
  ui.kpi = function (o) {
    var inner = h`<div class="kpi__label">${o.label}</div><div class="kpi__value">${o.value}${o.unit ? h`<small>${o.unit}</small>` : ''}</div>${o.sub ? h`<div class="kpi__sub">${o.sub}</div>` : ''}`;
    if (o.page) return h`<a class="kpi kpi--link${o.tone ? ' kpi--' + o.tone : ''}" href="${ui.href(o.page, o.id)}" style="color:inherit;text-decoration:none">${inner}</a>`;
    return h`<div class="kpi${o.tone ? ' kpi--' + o.tone : ''}">${inner}</div>`;
  };
  ui.kpis = function (list) { return h`<div class="kpi-grid">${list.map(ui.kpi)}</div>`; };
  ui.empty = function (title, text) { return h`<div class="empty"><strong>${title}</strong>${text || ''}</div>`; };
  ui.callout = function (text, tone, icon) { return h`<div class="callout${tone ? ' callout--' + tone : ''}">${ui.icon(icon || (tone === 'warn' || tone === 'bad' ? 'alert' : 'info'))}<div>${text}</div></div>`; };
  ui.dl = function (pairs) { return h`<dl class="dl">${pairs.filter(Boolean).map(function (p) { return h`<dt>${p[0]}</dt><dd>${p[1] == null || p[1] === '' ? '—' : p[1]}</dd>`; })}</dl>`; };
  ui.progress = function (value, max, tone) {
    var pct = max ? TR.clamp((value / max) * 100, 0, 100) : 0;
    return h`<div class="progress${tone ? ' progress--' + tone : ''}" role="img" aria-label="${Math.round(pct)} %"><span style="width:${pct.toFixed(1)}%"></span></div>`;
  };
  ui.meter = function (value, max, label, tone) { return h`<div class="meter">${ui.progress(value, max, tone)}<span class="meter__val">${label != null ? label : value + ' / ' + max}</span></div>`; };
  /* ui.bars([{ label, value, display, tone }], { max }) — barres horizontales */
  ui.bars = function (rows, o) {
    var max = (o && o.max) || Math.max.apply(null, rows.map(function (r) { return r.value; }).concat([1]));
    return h`<div class="bars">${rows.map(function (r) {
      return h`<div class="bars__row"><span class="bars__label" title="${r.label}">${r.label}</span><span class="bars__track"><span class="bars__fill${r.tone ? ' bars__fill--' + r.tone : ''}" style="width:${TR.clamp((r.value / max) * 100, 0, 100).toFixed(1)}%"></span></span><span class="bars__val">${r.display != null ? r.display : F.num(r.value)}</span></div>`;
    })}</div>`;
  };
  /* ui.cols([{ label, value, display, tone }], { height }) — histogramme vertical */
  ui.cols = function (cols, o) {
    var max = Math.max.apply(null, cols.map(function (c) { return c.value; }).concat([1]));
    return h`<div class="cols-chart" style="height:${(o && o.height) || 140}px">${cols.map(function (c) {
      return h`<div class="cols-chart__col" title="${c.label} : ${c.display != null ? c.display : F.num(c.value)}"><span class="cols-chart__v">${c.display != null ? c.display : ''}</span><span class="cols-chart__bar${c.tone ? ' cols-chart__bar--' + c.tone : ''}" style="height:${((c.value / max) * 100).toFixed(1)}%"></span><span class="cols-chart__x">${c.label}</span></div>`;
    })}</div>`;
  };

  /* ui.table({ cols: [{ label, cls, cell(row) }], rows, empty, rowAction(row) -> { action, data } | { page, id }, max, foot, compact })
     Le tableau est tronqué à max lignes (200 par défaut) et l'indique : jamais de coupe silencieuse. */
  ui.table = function (o) {
    var rows = o.rows || [], max = o.max || 200, shown = rows.slice(0, max);
    if (!rows.length) return o.empty || ui.empty('Aucun résultat', 'Modifiez les filtres pour élargir la recherche.');
    return h`<div class="table-wrap"><table class="table${o.compact ? ' table--compact' : ''}"><thead><tr>${o.cols.map(function (c) { return h`<th class="${c.cls || ''}">${c.label}</th>`; })}</tr></thead><tbody>${shown.map(function (r) {
      var ra = o.rowAction ? o.rowAction(r) : null, attr = '';
      if (ra && ra.page) attr = TR.raw('data-action="nav" data-page="' + TR.esc(ra.page) + '"' + (ra.id ? ' data-id="' + TR.esc(ra.id) + '"' : ''));
      else if (ra && ra.action) attr = h`data-action="${ra.action}"${dataAttrs(ra.data)}`;
      return h`<tr ${attr}>${o.cols.map(function (c) { return h`<td class="${c.cls || ''}">${c.cell(r)}</td>`; })}</tr>`;
    })}</tbody>${o.foot ? h`<tfoot>${o.foot}</tfoot>` : ''}</table></div>${rows.length > max ? h`<div class="table-count">${F.num(max)} lignes affichées sur ${F.num(rows.length)}. Affinez les filtres pour voir les autres.</div>` : ''}`;
  };

  /* ---------- État d'écran : onglets, segments, filtres ----------
     TR.vs('sessions', { tab: 'liste', q: '' }) renvoie l'objet d'état de l'écran (conservé pendant la navigation).
     Les composants ci-dessous écrivent dedans via l'action générique « vs » puis relancent le rendu. */
  var VS = {};
  TR.vs = function (page, defaults) {
    var s = VS[page] || (VS[page] = {});
    for (var k in defaults || {}) if (!(k in s)) s[k] = defaults[k];
    return s;
  };
  ui.tabs = function (page, key, tabs, current) {
    return h`<div class="tabs" role="tablist">${tabs.map(function (t) {
      return h`<button type="button" role="tab" aria-selected="${t.id === current}" class="${t.id === current ? 'is-active' : ''}" data-action="vs" data-page="${page}" data-key="${key}" data-value="${t.id}">${t.label}${t.count != null ? h`<span class="count">${t.count}</span>` : ''}</button>`;
    })}</div>`;
  };
  ui.seg = function (page, key, options, current) {
    return h`<div class="seg" role="group">${options.map(function (t) {
      return h`<button type="button" class="${t.id === current ? 'is-active' : ''}" aria-pressed="${t.id === current}" data-action="vs" data-page="${page}" data-key="${key}" data-value="${t.id}">${t.label}</button>`;
    })}</div>`;
  };
  ui.search = function (page, key, value, placeholder) {
    return h`<input class="input" type="search" id="f-${page}-${key}" placeholder="${placeholder || 'Rechercher…'}" value="${value || ''}" data-input="vs" data-page="${page}" data-key="${key}" autocomplete="off">`;
  };
  /* options : [{ id, label }] ou ['a', 'b'] ; all : libellé de l'option « tous » (valeur '') */
  ui.filter = function (page, key, options, current, all) {
    return h`<select class="select" id="f-${page}-${key}" data-input="vs" data-page="${page}" data-key="${key}" aria-label="${all || key}">${all ? h`<option value="">${all}</option>` : ''}${options.map(function (o) {
      var id = o.id != null ? o.id : o, label = o.label != null ? o.label : o;
      return h`<option value="${id}" ${String(id) === String(current) ? TR.raw('selected') : ''}>${label}</option>`;
    })}</select>`;
  };

  /* ---------- Formulaires ---------- */
  /* ui.field('Nom', ui.input('lastName', valeur, { required: true })) */
  ui.field = function (label, control, hint, cls) { return h`<div class="field ${cls || ''}"><label>${label}</label>${control}${hint ? h`<span class="field__hint">${hint}</span>` : ''}</div>`; };
  ui.input = function (name, value, o) {
    o = o || {};
    return h`<input class="input" name="${name}" type="${o.type || 'text'}" value="${value == null ? '' : value}" ${o.required ? TR.raw('required') : ''} ${o.placeholder ? TR.raw('placeholder="' + TR.esc(o.placeholder) + '"') : ''} ${o.min != null ? TR.raw('min="' + TR.esc(o.min) + '"') : ''} ${o.step != null ? TR.raw('step="' + TR.esc(o.step) + '"') : ''} autocomplete="off">`;
  };
  ui.select = function (name, options, value, o) {
    o = o || {};
    return h`<select class="select" name="${name}" ${o.required ? TR.raw('required') : ''}>${o.blank ? h`<option value="">${o.blank}</option>` : ''}${options.map(function (op) {
      var id = op.id != null ? op.id : op, label = op.label != null ? op.label : op;
      return h`<option value="${id}" ${String(id) === String(value) ? TR.raw('selected') : ''}>${label}</option>`;
    })}</select>`;
  };
  ui.textarea = function (name, value, o) { return h`<textarea class="textarea" name="${name}" ${o && o.required ? TR.raw('required') : ''} ${o && o.placeholder ? TR.raw('placeholder="' + TR.esc(o.placeholder) + '"') : ''}>${value || ''}</textarea>`; };
  ui.check = function (name, label, checked) { return h`<label class="check"><input type="checkbox" name="${name}" ${checked ? TR.raw('checked') : ''}><span>${label}</span></label>`; };

  /* ---------- Fenêtre modale ----------
     ui.modal({ title, body, foot, size: 'lg' | 'xl', onMount(el) }) ; ui.closeModal()
     Les formulaires à l'intérieur utilisent data-submit="…" comme partout ailleurs. */
  var lastFocus = null;
  ui.modal = function (o) {
    var host = document.getElementById('modal-host');
    lastFocus = document.activeElement;
    host.innerHTML = h`<div class="modal-backdrop" data-action="modal.backdrop"><div class="modal${o.size ? ' modal--' + o.size : ''}" role="dialog" aria-modal="true" aria-label="${o.title}"><div class="modal__head"><h2>${o.title}</h2><button class="icon-btn" type="button" data-action="modal.close" aria-label="Fermer">${ui.icon('x')}</button></div><div class="modal__body">${o.body}</div>${o.foot ? h`<div class="modal__foot">${o.foot}</div>` : ''}</div></div>`.toString();
    var first = host.querySelector('input:not([type=hidden]), select, textarea, .modal__foot .btn--primary, button.btn');
    if (first) first.focus();
    if (o.onMount) o.onMount(host.querySelector('.modal'));
  };
  ui.closeModal = function () {
    var host = document.getElementById('modal-host');
    if (!host || !host.innerHTML) return;
    host.innerHTML = '';
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  };
  ui.modalOpen = function () { var host = document.getElementById('modal-host'); return !!(host && host.innerHTML); };
  /* Remplace window.confirm (indisponible dans un cadre hébergé). */
  ui.confirm = function (o) {
    ui.modal({
      title: o.title, body: h`<p>${o.text}</p>`,
      foot: h`${ui.btn('Annuler', 'modal.close')}${ui.btn(o.okLabel || 'Confirmer', 'modal.confirm', null, { tone: o.danger ? 'danger' : 'primary' })}`
    });
    ui._confirm = o.onOk;
  };

  /* ---------- Notifications ---------- */
  ui.toast = function (title, o) {
    o = o || {};
    var host = document.getElementById('toast-host');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast' + (o.tone ? ' toast--' + o.tone : '');
    el.setAttribute('role', 'status');
    el.innerHTML = h`<div class="grow"><div class="toast__title">${title}</div>${o.text ? h`<div>${o.text}</div>` : ''}${o.steps ? h`<ul class="toast__steps">${o.steps.map(function (s) { return h`<li>${s}</li>`; })}</ul>` : ''}${o.link ? h`<div style="margin-top:4px"><a href="${ui.href(o.link[0], o.link[1])}">${o.link[2]}</a></div>` : ''}</div>`.toString();
    host.appendChild(el);
    while (host.children.length > 4) host.removeChild(host.firstChild);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, o.ms || (o.steps ? 7000 : 4200));
  };

  /* ---------- Presse-papiers (pas de téléchargement possible dans un cadre hébergé) ---------- */
  ui.copy = function (text, label) {
    function done() { ui.toast(label || 'Copié dans le presse-papiers', { tone: 'good' }); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { ui.toast('Copie impossible : sélectionnez le texte manuellement', { tone: 'bad' }); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
  };

  /* ---------- Bloc de signature manuscrite ----------
     Dans le gabarit : <canvas class="sigpad" id="sig"></canvas> ; après montage : var pad = ui.sigpad(canvas)
     pad.isEmpty(), pad.clear(), pad.data() -> image PNG encodée (data URL). */
  ui.sigpad = function (canvas) {
    var ctx = canvas.getContext('2d'), drawing = false, empty = true, ratio = window.devicePixelRatio || 1;
    function size() { var r = canvas.getBoundingClientRect(); canvas.width = r.width * ratio; canvas.height = r.height * ratio; ctx.scale(ratio, ratio); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#101a33'; }
    size();
    function pos(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    canvas.addEventListener('pointerdown', function (e) { drawing = true; empty = false; var p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); canvas.setPointerCapture(e.pointerId); e.preventDefault(); });
    canvas.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); });
    canvas.addEventListener('pointerup', function () { drawing = false; });
    canvas.addEventListener('pointercancel', function () { drawing = false; });
    return {
      isEmpty: function () { return empty; },
      clear: function () { ctx.clearRect(0, 0, canvas.width, canvas.height); empty = true; },
      data: function () { return canvas.toDataURL('image/png'); }
    };
  };

  /* ---------- Motif de code à scanner (décoratif : dessin déterministe, pas un vrai QR) ---------- */
  ui.qr = function (seed) {
    var rnd = TR.prng(Array.prototype.reduce.call(String(seed), function (a, c) { return (a * 31 + c.charCodeAt(0)) >>> 0; }, 7));
    var n = 21, cells = '';
    function finder(x, y) { return (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7); }
    function finderOn(x, y) { var fx = x >= n - 7 ? x - (n - 7) : x, fy = y >= n - 7 ? y - (n - 7) : y; return fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4); }
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      var on = finder(x, y) ? finderOn(x, y) : rnd() < 0.48;
      if (on) cells += '<rect x="' + x + '" y="' + y + '" width="1" height="1"/>';
    }
    return TR.raw('<svg class="qr" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges" role="img" aria-label="Code à scanner"><g fill="#101a33">' + cells + '</g></svg>');
  };

  /* ---------- Le fil : chronologie d'événements ----------
     events : [{ at: 'AAAA-MM-JJ' ou 'AAAA-MM-JJTHH:MM', system, text, detail, auto, live, link: [page, id, libellé] }] */
  ui.thread = function (events, o) {
    if (!events.length) return ui.empty('Rien pour l’instant', 'Les événements apparaîtront ici au fil du dossier.');
    var list = o && o.max ? events.slice(0, o.max) : events;
    return h`<div class="thread">${list.map(function (e) {
      return h`<div class="thread__item${e.auto ? ' thread__item--auto' : ''}${e.live ? ' thread__item--live' : ''}"><div class="thread__meta"><span>${F.dateTime(e.at)}</span>${e.system ? ui.sys(e.system) : ''}${e.auto ? h`<span class="tag-sys tag-sys--thread">automatique</span>` : ''}${e.actor ? h`<span>${e.actor}</span>` : ''}</div><div class="thread__text">${e.text}${e.detail ? h` <span class="muted">— ${e.detail}</span>` : ''}${e.link ? h` · ${ui.link(e.link[0], e.link[1], e.link[2])}` : ''}</div></div>`;
    })}</div>${o && o.max && events.length > o.max ? h`<p class="small muted" style="margin-top:10px">${events.length - o.max} événements plus anciens non affichés.</p>` : ''}`;
  };

  /* ---------- Étapes d'un parcours ---------- */
  ui.steps = function (steps) { // [{ label, sub, state: 'done' | 'current' | '' }]
    return h`<div class="steps">${steps.map(function (s) { return h`<div class="steps__item ${s.state === 'done' ? 'is-done' : s.state === 'current' ? 'is-current' : ''}">${s.label}${s.sub ? h`<small>${s.sub}</small>` : ''}</div>`; })}</div>`;
  };
})();
