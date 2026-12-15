/* Trame — application : routes, gabarit général (rail, barre du haut), délégation d'événements.

   Un écran s'enregistre ainsi :
     TR.route('sessions', { title: 'Sessions', space: 'bo', nav: { group: 'Scolarité', icon: 'sessions', order: 20, badge: fn },
                            parent: null, render: function (id) { return TR.html`…`; }, mount: function (el, id) {} });
   Adresse : #sessions (liste) ou #session--SES-27-001 (détail : « page--identifiant », lettres, chiffres et tirets uniquement).
   Actions :  <button data-action="enrol.admit" data-id="…">   → TR.on('enrol.admit', function (data, el, ev) {})
   Formulaires : <form data-submit="lead.create">              → TR.onSubmit('lead.create', function (values, data, form) {})
   Champs :   <input data-input="…">                           → TR.onInput('…', function (value, data, el) {})
   Glisser-déposer : <div draggable="true" data-drag="opp" data-id="…"> vers <div data-drop="opp.move" data-stage="…">
                     → TR.on('opp.move', function (data) { data.dragId, data.dragType, data.stage }) */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d;

  var routes = (TR.routes = {}), actions = {}, submits = {}, inputs = {};
  TR.route = function (name, def) { def.name = name; routes[name] = def; };
  TR.on = function (name, fn) { actions[name] = fn; };
  TR.onSubmit = function (name, fn) { submits[name] = fn; };
  TR.onInput = function (name, fn) { inputs[name] = fn; };
  TR.handlers = { actions: actions, submits: submits, inputs: inputs }; // lecture seule : sert aux vérifications de bout en bout
  TR.go = function (page, id) {
    var target = ui.href(page, id);
    if (location.hash === target) TR.app.render(); else location.hash = target;
  };

  var SPACES = [
    { id: 'bo', label: 'Back-office · équipe', home: 'cockpit' },
    { id: 'apprenant', label: 'Portail apprenant', home: 'espace-apprenant' },
    { id: 'formateur', label: 'Portail formateur', home: 'espace-formateur' },
    { id: 'entreprise', label: 'Portail entreprise', home: 'espace-entreprise' },
    { id: 'site', label: 'Site web public', home: 'site-web' }
  ];
  var GROUPS = ['Pilotage', 'Développement', 'Scolarité', 'Qualité', 'Gestion', 'Plateforme'];
  TR.spaces = SPACES;

  function parse() {
    var raw = (location.hash || '').replace(/^#/, ''), i = raw.indexOf('--');
    var page = i === -1 ? raw : raw.slice(0, i), id = i === -1 ? null : raw.slice(i + 2);
    if (!routes[page]) { var sp = SPACES.filter(function (s) { return s.id === TR.db.ctx.space; })[0] || SPACES[0]; page = routes[sp.home] ? sp.home : 'cockpit'; id = null; }
    return { page: page, id: id, route: routes[page] };
  }

  /* ---------- Gabarit ---------- */
  function brand() {
    var s = TR.db.settings;
    return h`<div class="rail__brand"><svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#1a2747"/><path d="M6 10h20M6 16h20M6 22h20" stroke="#3b4d7d" stroke-width="2" stroke-linecap="round"/><path d="M11 5v6c0 5 10 5 10 10v6" fill="none" stroke="#f2b632" stroke-width="2.6" stroke-linecap="round"/></svg><div><div class="brand-name">${s.productName}</div><div class="brand-tenant">${s.tenantName}</div></div></div>`;
  }
  function rail(cur) {
    var space = TR.db.ctx.space, list = Object.keys(routes).map(function (k) { return routes[k]; }).filter(function (r) { return r.nav && (r.space || 'bo') === space; });
    var groups = space === 'bo' ? GROUPS : [''];
    var active = cur.route.nav ? cur.page : cur.route.parent;
    return h`${brand()}
      <div class="rail__space"><select aria-label="Changer d’espace" data-input="space">${SPACES.map(function (s) { return h`<option value="${s.id}" ${s.id === space ? TR.raw('selected') : ''}>${s.label}</option>`; })}</select></div>
      <div class="rail__scroll">${groups.map(function (g) {
        var items = TR.sortBy(list.filter(function (r) { return (r.nav.group || '') === g; }), function (r) { return r.nav.order || 0; });
        if (!items.length) return '';
        return h`${g ? h`<div class="rail__group">${g}</div>` : ''}<nav class="rail__nav" aria-label="${g || 'Navigation'}">${items.map(function (r) {
          var b = r.nav.badge ? r.nav.badge() : null;
          return h`<a class="nav-item${r.name === active ? ' is-active' : ''}" href="#${r.name}" ${r.name === active ? TR.raw('aria-current="page"') : ''}>${ui.icon(r.nav.icon || r.name)}<span>${r.nav.label || r.title}</span>${b ? h`<span class="nav-badge${b.warn ? ' nav-badge--warn' : ''}">${b.n != null ? b.n : b}</span>` : ''}</a>`;
        })}</nav>`;
      })}
      ${space !== 'bo' ? h`<nav class="rail__nav rail__nav--back"><button class="nav-item" type="button" data-action="space.set" data-space="bo">${ui.icon('back')}<span>Retour au back-office</span></button></nav>` : ''}</div>
      <div class="rail__foot"><div style="margin-bottom:6px">Démonstration ${TR.version} · données fictives</div><button type="button" data-action="demo.guide">Parcours de démonstration</button> · <button type="button" data-action="demo.reset">Réinitialiser</button></div>`;
  }
  /* Sélecteur de langue : présent dans la barre du haut de tous les espaces. data-i18n-skip : jamais traduit. */
  function langSwitch() {
    var cur = TR.i18n.lang;
    return h`<div class="seg lang-switch" role="group" aria-label="Langue · Language · 语言" data-i18n-skip>${[['fr', 'FR', 'Français'], ['en', 'EN', 'English'], ['zh', '中文', '简体中文']].map(function (l) {
      return h`<button type="button" class="${l[0] === cur ? 'is-active' : ''}" aria-pressed="${l[0] === cur}" lang="${TR.i18n.htmlLang[l[0]]}" title="${l[2]}" data-action="lang.set" data-lang="${l[0]}">${l[1]}</button>`;
    })}</div>`;
  }
  function topbar() {
    var c = TR.db.ctx, sh = TR.vs('shell', { q: '' });
    if (c.space !== 'bo') {
      var who = c.space === 'apprenant' ? TR.sel.name('people', c.apprenantId) : c.space === 'formateur' ? TR.sel.name('trainers', c.formateurId) : c.space === 'entreprise' ? TR.sel.name('companies', c.entrepriseId) : null;
      return h`<div class="grow muted small">${c.space === 'site' ? 'Ce que voit un visiteur sur le site de l’école : chaque demande arrive directement dans le CRM.' : h`Vous voyez le portail tel que le voit <strong>${who}</strong>. Ce qui est fait ici apparaît aussitôt côté équipe.`}</div>${langSwitch()}${who ? ui.who(who, null, 'sm') : ''}`;
    }
    var results = sh.q && sh.q.length >= 2 ? TR.sel.search(sh.q) : null, lastGroup = null;
    return h`<div class="topbar__search">${ui.icon('search')}<input class="input" type="search" id="global-search" placeholder="Personne, entreprise, session, facture…" aria-label="Rechercher une personne, une entreprise, une session ou une facture" value="${sh.q}" data-input="vs" data-page="shell" data-key="q" autocomplete="off" aria-label="Recherche globale">
      ${results ? h`<div class="search-pop" role="listbox">${results.length ? results.map(function (r) {
        var g = r.group !== lastGroup ? h`<div class="search-pop__group">${r.group}</div>` : ''; lastGroup = r.group;
        return h`${g}<a href="${ui.href(r.page, r.id)}" data-action="search.pick" data-page="${r.page}" data-id="${r.id}"><strong>${r.label}</strong><span class="muted small">${r.sub}</span></a>`;
      }) : h`<div class="empty">Aucun résultat pour « ${sh.q} »</div>`}</div>` : ''}</div>
      <div class="topbar__spacer"></div>
      <label class="small muted" for="scope-site">Périmètre</label>
      <select class="select select--sm" id="scope-site" style="width:auto" data-input="ctx.site"><option value="all" ${c.siteId === 'all' ? TR.raw('selected') : ''}>Tous les sites</option>${TR.all('sites').map(function (s) { return h`<option value="${s.id}" ${c.siteId === s.id ? TR.raw('selected') : ''}>${s.name}</option>`; })}</select>
      <select class="select select--sm" style="width:auto" data-input="ctx.role" aria-label="Rôle">${[['direction', 'Direction'], ['conseiller', 'Conseiller formation'], ['gestionnaire', 'Gestionnaire de formation'], ['finance', 'Finance'], ['qualite', 'Qualité']].map(function (r) { return h`<option value="${r[0]}" ${c.role === r[0] ? TR.raw('selected') : ''}>${r[1]}</option>`; })}</select>
      ${langSwitch()}${ui.who(TR.ops.actor(), null, 'sm')}`;
  }

  /* ---------- Rendu : seules les zones dont le contenu a changé sont réécrites ---------- */
  var last = {}, lastKey = null;
  function put(id, html) {
    var s = html.toString();
    if (last[id] === s) return false;
    var el = document.getElementById(id);
    el.innerHTML = s; last[id] = s;
    return true;
  }
  function render() {
    if (!TR.db) return;
    var cur = parse(), route = cur.route, ctx = TR.db.ctx;
    if ((route.space || 'bo') !== ctx.space) ctx.space = route.space || 'bo';
    var act = document.activeElement, keep = act && act.id ? { id: act.id, s: act.selectionStart, e: act.selectionEnd } : null;
    document.documentElement.setAttribute('data-accent', TR.db.settings.accent || 'outremer');
    var body;
    try { body = route.render(cur.id); }
    catch (err) {
      if (window.console) console.error(err);
      body = h`${ui.pageHead({ title: 'Cet écran a rencontré une erreur' })}${ui.callout(h`<strong>${String(err && err.message ? err.message : err)}</strong><br>Les autres écrans restent utilisables. Vous pouvez aussi réinitialiser les données de démonstration.`, 'bad')}`;
    }
    put('rail', rail(cur));
    put('topbar', topbar());
    var view = document.getElementById('view');
    view.className = 'view' + (ctx.space === 'bo' ? '' : ' view--portal');
    var changed = put('view', body), key = cur.page + '--' + (cur.id || '');
    document.title = (route.title || 'Trame') + ' · ' + TR.db.settings.productName;
    if (key !== lastKey) { window.scrollTo(0, 0); lastKey = key; }
    if (keep) { var el = document.getElementById(keep.id); if (el && el !== document.activeElement) { el.focus(); try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch (e) { /* champ sans sélection */ } } }
    if (changed && route.mount) { try { route.mount(view, cur.id); } catch (err2) { if (window.console) console.error(err2); } }
  }
  var renderSoon = TR.debounce(render, 140);

  /* ---------- Événements ---------- */
  function dataOf(el) { var o = {}; for (var k in el.dataset) o[k] = el.dataset[k]; return o; }
  function setSpace(space) {
    var sp = SPACES.filter(function (s) { return s.id === space; })[0] || SPACES[0];
    TR.db.ctx.space = sp.id; TR.touch(); TR.go(sp.home);
  }
  function onClick(ev) {
    var el = ev.target.closest('[data-action]');
    if (!el) { var sh = TR.vs('shell'); if (sh.q && !ev.target.closest('.topbar__search')) { sh.q = ''; render(); } return; }
    var inner = ev.target.closest('a[href], button, input, select, textarea, label');
    if (inner && inner !== el && el.contains(inner)) return; // un lien ou un bouton dans une ligne cliquable garde la main
    var name = el.dataset.action, data = dataOf(el);
    if (name === 'modal.backdrop') { if (ev.target === el) ui.closeModal(); return; }
    if (el.tagName === 'A' && name !== 'search.pick') return; // les liens naviguent seuls
    ev.preventDefault();
    if (name === 'nav') return TR.go(data.page, data.id);
    if (name === 'vs') { TR.vs(data.page)[data.key] = data.value; return render(); }
    if (name === 'modal.close') return ui.closeModal();
    if (name === 'modal.confirm') { var fn = ui._confirm; ui._confirm = null; ui.closeModal(); if (fn) fn(); return; }
    if (name === 'search.pick') { TR.vs('shell').q = ''; return TR.go(data.page, data.id); }
    if (name === 'space.set') return setSpace(data.space);
    if (actions[name]) { actions[name](data, el, ev); TR.touch(); }
    else if (window.console) console.warn('Action sans gestionnaire : ' + name);
  }
  function onInput(ev) {
    var el = ev.target.closest('[data-input]');
    if (!el) return;
    var name = el.dataset.input, value = el.type === 'checkbox' ? el.checked : el.value, text = el.tagName === 'INPUT' && el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'date';
    if (ev.type === 'change' && text) return; // déjà traité à la frappe
    if (ev.type === 'input' && !text) return; // listes et cases : à la validation
    if (name === 'vs') { TR.vs(el.dataset.page)[el.dataset.key] = value; return text ? renderSoon() : render(); }
    if (name === 'space') return setSpace(value);
    if (name === 'ctx.site') { TR.ops.ctx.set({ siteId: value }); return; }
    if (name === 'ctx.role') { TR.ops.ctx.set({ role: value }); return; }
    if (inputs[name]) { inputs[name](value, dataOf(el), el); TR.touch(); }
  }
  function onSubmit(ev) {
    var form = ev.target.closest('form[data-submit]');
    if (!form) return;
    ev.preventDefault();
    var v = {};
    Array.prototype.forEach.call(form.elements, function (f) {
      if (!f.name) return;
      var val = f.type === 'checkbox' ? f.checked : f.type === 'radio' ? (f.checked ? f.value : undefined) : f.value;
      if (val === undefined) return;
      if (f.name in v) { if (!Array.isArray(v[f.name])) v[f.name] = [v[f.name]]; v[f.name].push(val); } else v[f.name] = val;
    });
    var name = form.dataset.submit;
    if (submits[name]) { submits[name](v, dataOf(form), form); TR.touch(); }
  }
  /* Glisser-déposer générique (pipeline, planning). */
  var drag = null;
  function onDragStart(ev) { var el = ev.target.closest && ev.target.closest('[data-drag]'); if (!el) return; drag = { type: el.dataset.drag, id: el.dataset.id }; el.classList.add('is-dragging'); try { ev.dataTransfer.setData('text/plain', drag.id); ev.dataTransfer.effectAllowed = 'move'; } catch (e) { /* ancien navigateur */ } }
  function onDragEnd(ev) { var el = ev.target.closest && ev.target.closest('[data-drag]'); if (el) el.classList.remove('is-dragging'); drag = null; Array.prototype.forEach.call(document.querySelectorAll('.is-over'), function (x) { x.classList.remove('is-over'); }); }
  function onDragOver(ev) { var z = ev.target.closest && ev.target.closest('[data-drop]'); if (!z || !drag) return; ev.preventDefault(); if (!z.classList.contains('is-over')) { Array.prototype.forEach.call(document.querySelectorAll('.is-over'), function (x) { x.classList.remove('is-over'); }); z.classList.add('is-over'); } }
  function onDrop(ev) {
    var z = ev.target.closest && ev.target.closest('[data-drop]');
    if (!z || !drag) return;
    ev.preventDefault();
    var data = dataOf(z); data.dragId = drag.id; data.dragType = drag.type;
    drag = null;
    if (actions[z.dataset.drop]) { actions[z.dataset.drop](data, z, ev); TR.touch(); }
  }
  function onKey(ev) {
    if (ev.key !== 'Escape') return;
    if (ui.modalOpen()) return ui.closeModal();
    var sh = TR.vs('shell'); if (sh.q) { sh.q = ''; render(); }
  }

  /* ---------- Parcours de démonstration et réinitialisation ---------- */
  TR.on('demo.reset', function () {
    ui.confirm({ title: 'Réinitialiser la démonstration ?', text: 'Toutes les saisies faites pendant la démonstration seront effacées et les données fictives d’origine rétablies.', okLabel: 'Réinitialiser', onOk: function () { TR.store.reset(); last = {}; TR.ops.dailyChecks(); TR.go('cockpit'); ui.toast('Données de démonstration rétablies', { tone: 'good' }); } });
  });
  TR.on('demo.guide', function () {
    var steps = [
      ['site-web', 'Un visiteur demande une brochure sur le site', 'La demande arrive dans le CRM, sans ressaisie : contact dédoublonné, conseiller attribué, accusé de réception envoyé.'],
      ['pipeline', 'Le conseiller fait avancer l’opportunité', 'Glissez la carte jusqu’à « Gagné » : le devis part, puis le dossier d’inscription s’ouvre.'],
      ['inscriptions', 'Le gestionnaire complète le dossier', 'Cochez les pièces, envoyez la convention : la signature électronique valide l’inscription.'],
      ['automatisations', 'Tout le reste se fait seul', 'Compte Microsoft 365, inscription Moodle, convocation, échéancier de facturation : une règle, un journal.'],
      ['planning', 'Le planning signale les conflits', 'Une salle et un formateur réservés deux fois : déplacez la séance pour lever le conflit.'],
      ['presences', 'Les apprenants émargent sur leur téléphone', 'Ouvrez une séance, signez depuis le téléphone simulé, clôturez la feuille.'],
      ['facturation', 'La facturation suit le service fait', 'Échéances, part OPCO ou CPF, relances automatiques, export comptable, euro et franc CFA.'],
      ['qualite', 'La conformité Qualiopi se lit en continu', 'Chaque indicateur est alimenté par les données réelles : preuves prêtes pour l’audit.'],
      ['cockpit', 'La direction voit tout sur un écran', 'Chiffre d’affaires, remplissage, satisfaction, alertes : Paris, Lyon et Abidjan consolidés.']
    ];
    ui.modal({
      title: 'Parcours de démonstration', size: 'lg',
      body: h`<p class="muted" style="margin-bottom:12px">Neuf étapes, du premier contact au pilotage. Comptez une quinzaine de minutes. Chaque étape ouvre l’écran concerné.</p><div class="list">${steps.map(function (s, i) {
        return h`<div class="list__item" data-action="demo.step" data-page="${s[0]}"><span class="avatar avatar--h${(i % 6) + 1}">${i + 1}</span><div class="list__main"><div class="list__title">${s[1]}</div><div class="list__sub" style="white-space:normal">${s[2]}</div></div>${ui.icon('arrow')}</div>`;
      })}</div>`
    });
  });
  TR.on('lang.set', function (d) { TR.i18n.set(d.lang); });
  TR.on('demo.step', function (d) { ui.closeModal(); var r = routes[d.page]; if (r && (r.space || 'bo') !== TR.db.ctx.space) TR.db.ctx.space = r.space || 'bo'; TR.go(d.page); });

  TR.app = {
    render: render,
    start: function () {
      TR.i18n.start();
      TR.store.init();
      TR.store.listen();
      TR.ops.dailyChecks();
      document.addEventListener('click', onClick);
      document.addEventListener('input', onInput);
      document.addEventListener('change', onInput);
      document.addEventListener('submit', onSubmit);
      document.addEventListener('dragstart', onDragStart);
      document.addEventListener('dragend', onDragEnd);
      document.addEventListener('dragover', onDragOver);
      document.addEventListener('drop', onDrop);
      document.addEventListener('keydown', onKey);
      window.addEventListener('hashchange', function () { ui.closeModal(); TR.vs('shell').q = ''; render(); });
      render();
    }
  };
})();
