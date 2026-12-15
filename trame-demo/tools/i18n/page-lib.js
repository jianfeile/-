/* Fonctions injectées dans la page par tools/i18n/crawl.js (window.__c). Aucune dépendance : s'exécute dans le navigateur. */
(function () {
  'use strict';
  var SKIP = '[data-i18n-skip],[contenteditable]:not([contenteditable="false"]),script,style,textarea,noscript';
  var CORE_ACTIONS = /^(nav|vs|modal\.close|modal\.confirm|modal\.backdrop|search\.pick|space\.set|lang\.set|demo\.step|demo\.reset)$/;
  var ACC = /[àâçéèêëîïôûùüÿœÀÂÇÉÈÊËÎÏÔÛÙÜŸŒ]/;
  var FRW = /(?<![\p{L}'’-])(?:le|la|les|des|du|un|une|et|ou|pour|avec|sans|sur|dans|par|vous|votre|vos|nous|est|sont|aucun|aucune|ce|cette|ces|qui|que|au|aux|pas|plus|tous|toutes|chaque|ne)(?![\p{L}'’-])|(?<![\p{L}])(?:l|d|s|n|qu|c|j|m|t)['’]\p{L}/u;

  function region(el) {
    return el.closest('#rail') ? 'rail' : el.closest('#topbar') ? 'topbar' : el.closest('.demo-banner') ? 'banner' : el.closest('#modal-host') ? 'modal' : el.closest('#toast-host') ? 'toast' : el.closest('#view') ? 'view' : 'other';
  }

  /* Tous les textes visibles et attributs traduisibles : [{ t, r, a }] */
  function collect() {
    var out = [], cache = new Map();
    function visible(el) {
      if (!el) return false;
      if (el.tagName === 'OPTION' || el.tagName === 'OPTGROUP') return visible(el.closest('select'));
      var v = cache.get(el);
      if (v === undefined) { v = el.checkVisibility ? el.checkVisibility() : true; cache.set(el, v); }
      return v;
    }
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var n;
    while ((n = walker.nextNode())) {
      var p = n.parentElement;
      if (!p || !/\S/.test(n.data) || p.closest(SKIP) || p.closest('.avatar') || !visible(p)) continue;
      out.push({ t: n.data, r: region(p), a: '' });
    }
    var els = document.body.querySelectorAll('[placeholder],[title],[aria-label],[alt],input[type=button],input[type=submit],input[type=reset]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest(SKIP) || !visible(el)) continue;
      ['placeholder', 'title', 'aria-label', 'alt'].forEach(function (a) { var v = el.getAttribute(a); if (v && /\S/.test(v)) out.push({ t: v, r: region(el), a: a }); });
      if (el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.type)) { var vv = el.getAttribute('value'); if (vv && /\S/.test(vv)) out.push({ t: vv, r: region(el), a: 'value' }); }
    }
    if (document.title) out.push({ t: document.title, r: 'title', a: '' });
    return out;
  }

  function keysOf(text) { return TR.i18n.leafKeys(text); }

  /* Le texte (déjà normalisé) contient-il encore du français, hors données ? */
  var PROPER = /Caisse des Dépôts|OPCO Mobilités|Côte d['’]Ivoire|Mon Compte Formation|Cacao d’Ébrié|(?:San-Pédro|Saint-Étienne|Vénissieux)/g, nameWords = null;
  function residueOf(core) {
    var I = TR.i18n;
    if (!/\p{L}/u.test(core) || I.isData(core)) return false;
    var key = I.template(core).key.replace(/\{\d+\}/g, ' ');
    /* Noms propres sans équivalent (organismes, villes, personnes de la base) : ne comptent pas comme du français. */
    key = key.replace(PROPER, ' ');
    if (!nameWords) { nameWords = new Set(I.nameWords().map(function (w) { return w.replace(/[.,;:()«»]/g, ''); })); }
    key = key.split(/[\s，。：；、（）()·—–,:;«»“”"\u4e00-\u9fff]+/).filter(function (w) { return w && !nameWords.has(w) && !nameWords.has(w.replace(/^[dl]['’]/, '')); }).join(' ');
    return ACC.test(key) || FRW.test(key);
  }

  window.__c = {
    collect: collect,
    keysOf: keysOf,
    /* Pour la collecte : [{ k, r }] (clé de feuille, région). */
    harvest: function () {
      var out = [];
      collect().forEach(function (x) { keysOf(x.t).forEach(function (k) { out.push({ k: k, r: x.r }); }); });
      return out;
    },
    /* Pour la vérification : textes visibles contenant du français résiduel, et manques cumulés. */
    hasResidue: residueOf,
    check: function () {
      var I = TR.i18n, resid = [];
      collect().forEach(function (x) { var core = I.norm(x.t); if (residueOf(core)) resid.push({ t: core, r: x.r }); });
      return { resid: resid, misses: Array.from(I.misses.entries()) };
    },
    /* Contrôles d'onglets / segments visibles. */
    controls: function () {
      var seen = {}, out = [];
      document.querySelectorAll('#view [data-action="vs"], #modal-host [data-action="vs"]').forEach(function (el) {
        if (!el.checkVisibility || !el.checkVisibility()) return;
        var d = el.dataset, id = d.page + '|' + d.key + '|' + d.value;
        if (seen[id]) return; seen[id] = 1;
        out.push({ page: d.page, key: d.key, value: d.value, id: id, active: el.classList.contains('is-active') || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' });
      });
      return out;
    },
    /* Boutons d'action de l'écran (hors navigation et actions du cœur). */
    actions: function () {
      var seen = {}, out = [];
      document.querySelectorAll('#view button[data-action]').forEach(function (el) {
        var a = el.dataset.action;
        if (CORE_ACTIONS.test(a) || /(^|\.)print$/.test(a) || seen[a] || el.disabled || !el.checkVisibility || !el.checkVisibility()) return;
        seen[a] = 1; out.push(a);
      });
      return out;
    },
    snapState: function () {
      var host = document.getElementById('modal-host');
      return { modal: !!(host && host.innerHTML), hash: location.hash, db: JSON.stringify(TR.db).length, toasts: document.getElementById('toast-host').children.length };
    },
    /* Textes libres de la base : clés de feuilles (données de démonstration). */
    seedKeys: function () {
      var out = {};
      function add(s) { keysOf(s).forEach(function (k) { out[k] = (out[k] || 0) + 1; }); }
      function walk(v, depth) {
        if (typeof v === 'string') { if (/\p{L}/u.test(v) && !/^data:/.test(v) && !/^[a-z0-9_.:-]+$/.test(v) && !/^\d{4}-\d{2}-\d{2}/.test(v)) add(v); return; }
        if (!v || typeof v !== 'object' || depth > 6) return;
        if (Array.isArray(v)) { v.forEach(function (x) { walk(x, depth + 1); }); return; }
        Object.keys(v).forEach(function (k) { if (k !== 'storage' && k !== 'signature' && k !== 'firstName' && k !== 'lastName') walk(v[k], depth + 1); });
      }
      Object.keys(TR.db).forEach(function (t) { if (t !== 'meta' && t !== 'ctx') walk(TR.db[t], 0); });
      return out;
    },
    /* Plan de visite : écrans de liste et fiches (plusieurs enregistrements, états variés). */
    plan: function (TABLE) {
      var out = [];
      Object.values(TR.routes).forEach(function (r) {
        if (!r.parent) { out.push({ name: r.name, id: null }); return; }
        var t = TABLE[r.name], rows = t ? TR.all(t) : [], picked = [], seen = {};
        rows.forEach(function (x) { var k = String(x.status || x.stage || x.type || x.kind || ''); if (!seen[k] && picked.length < 5) { seen[k] = 1; picked.push(x.id); } });
        if (rows[0] && picked.indexOf(rows[0].id) === -1) picked.unshift(rows[0].id);
        picked.forEach(function (id) { out.push({ name: r.name, id: id }); });
        out.push({ name: r.name, id: 'ZZ-INCONNU' });
      });
      return out;
    },
    /* Documents imprimables : un exemplaire de chaque type. */
    docSamples: function () {
      var X = TR.docs, out = [];
      function firstBy(table, fn) { var seen = {}, res = []; TR.all(table).forEach(function (r) { var k = fn(r); if (!seen[k]) { seen[k] = 1; res.push(r); } }); return res; }
      firstBy('documents', function (d) { return d.type + '/' + d.status; }).slice(0, 14).forEach(function (d) { out.push(['open', d.id]); });
      TR.all('documents').filter(function (d) { return d.status === 'a_signer'; }).slice(0, 1).forEach(function (d) { out.push(['sign', d.id]); });
      firstBy('invoices', function (i) { return i.status + '/' + (i.vatRate ? 1 : 0) + '/' + i.currency + '/' + (i.paid ? 1 : 0); }).slice(0, 8).forEach(function (i) { out.push(['openInvoice', i.id]); });
      firstBy('quotes', function (q) { return q.status; }).forEach(function (q) { out.push(['openQuote', q.id]); });
      firstBy('certificates', function (c) { return c.type; }).forEach(function (c) { out.push(['openCertificate', c.id]); });
      firstBy('seances', function (s) { return String(!!s.closed); }).forEach(function (s) { out.push(['openSheet', s.id]); });
      return out;
    },
    openDoc: function (kind, id) {
      var X = TR.docs;
      if (kind === 'sign') X.sign(id); else X[kind](id);
      return !!document.querySelector('#modal-host .modal');
    }
  };
})();
