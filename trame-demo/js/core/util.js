/* Trame — utilitaires : gabarits HTML sûrs, dates, formats, identifiants.
   Tout le code vit sous l'espace de noms global TR (scripts classiques, pas de modules ES :
   la démo doit s'ouvrir aussi bien hébergée que depuis un simple fichier). */
(function () {
  'use strict';
  var TR = (window.TR = window.TR || {});
  TR.version = '0.1.0';

  /* ---------- Gabarits HTML sûrs ----------
     h`<p>${texte}</p>` échappe chaque valeur interpolée, sauf :
     - un autre résultat de h`` ou TR.raw(...) (inséré tel quel),
     - un tableau (chaque élément est rendu puis concaténé),
     - null / undefined / false / true (rien). */
  function Safe(s) { this.s = s; }
  Safe.prototype.toString = function () { return this.s; };
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  TR.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  };
  TR.raw = function (s) { return new Safe(String(s == null ? '' : s)); };
  function out(v) {
    if (v == null || v === false || v === true) return '';
    if (v instanceof Safe) return v.s;
    if (Array.isArray(v)) { var r = ''; for (var i = 0; i < v.length; i++) r += out(v[i]); return r; }
    return TR.esc(v);
  }
  TR.html = function (strings) {
    var s = strings[0];
    for (var i = 1; i < arguments.length; i++) s += out(arguments[i]) + strings[i];
    return new Safe(s);
  };
  TR.join = function (arr, sep) {
    var r = '';
    for (var i = 0; i < arr.length; i++) r += (i ? out(sep) : '') + out(arr[i]);
    return new Safe(r);
  };

  /* ---------- Dates (chaînes ISO locales 'AAAA-MM-JJ', jamais d'UTC implicite) ---------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function toDate(iso) {
    var p = String(iso).slice(0, 10).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function toIso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  var D = (TR.d = {
    toDate: toDate,
    toIso: toIso,
    today: function () { return toIso(new Date()); },
    now: function () {
      var d = new Date();
      return toIso(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    },
    add: function (iso, days) { var d = toDate(iso); d.setDate(d.getDate() + days); return toIso(d); },
    addMonths: function (iso, m) { var d = toDate(iso); d.setMonth(d.getMonth() + m); return toIso(d); },
    diff: function (a, b) { return Math.round((toDate(a) - toDate(b)) / 864e5); }, // a - b, en jours
    dow: function (iso) { var n = toDate(iso).getDay(); return n === 0 ? 7 : n; }, // lundi = 1 … dimanche = 7
    isWeekend: function (iso) { return D.dow(iso) > 5; },
    monday: function (iso) { return D.add(iso, 1 - D.dow(iso)); },
    monthStart: function (iso) { return String(iso).slice(0, 7) + '-01'; },
    nextWorkday: function (iso) { var x = iso; while (D.isWeekend(x)) x = D.add(x, 1); return x; },
    addWorkdays: function (iso, n) {
      var x = iso, step = n < 0 ? -1 : 1, left = Math.abs(n);
      while (left > 0) { x = D.add(x, step); if (!D.isWeekend(x)) left--; }
      return x;
    },
    year: function (iso) { return +String(iso).slice(0, 4); }
  });

  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var JOURS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
  var JOURS_LONG = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  TR.cal = { MOIS: MOIS, MOIS_LONG: MOIS_LONG, JOURS: JOURS, JOURS_LONG: JOURS_LONG };

  /* ---------- Formats ---------- */
  // Intl sépare les milliers par une espace fine insécable (U+202F) que toutes les polices n'ont pas : on la remplace par une insécable classique.
  function nf(opts) { var f = new Intl.NumberFormat('fr-FR', opts); return { format: function (n) { return f.format(n).replace(/[\u202f\u2009]/g, '\u00a0'); } }; }
  var nf0 = nf({ maximumFractionDigits: 0 });
  var nf1 = nf({ minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var nf2 = nf({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
  TR.XOF_PER_EUR = 655.957; // parité fixe du franc CFA (UEMOA) avec l'euro
  var F = (TR.fmt = {
    num: function (n) { return nf0.format(Math.round(n || 0)); },
    dec: function (n, digits) { return (digits === 2 ? nf2 : nf1).format(n || 0); },
    /* Montant dans sa devise. cur : 'EUR' | 'XOF'. opts.cents pour afficher les centimes (factures). */
    money: function (n, cur, opts) {
      n = n || 0;
      if (cur === 'XOF') return nf0.format(Math.round(n)) + ' F CFA';
      return (opts && opts.cents ? nf2.format(n) : nf0.format(Math.round(n))) + ' €';
    },
    /* Montant abrégé pour les indicateurs : 128 k€, 1,4 M€, 12,5 M F CFA. */
    kmoney: function (n, cur) {
      n = n || 0;
      var unit = cur === 'XOF' ? ' F CFA' : '€', a = Math.abs(n);
      if (a >= 1e6) return nf1.format(n / 1e6).replace(',0', '') + ' M' + (cur === 'XOF' ? unit : '€');
      if (a >= 1e4 && cur !== 'XOF') return nf0.format(n / 1e3) + ' k€';
      if (a >= 1e4) return nf0.format(n / 1e3) + ' k' + unit;
      return F.money(n, cur);
    },
    toEur: function (n, cur) { return cur === 'XOF' ? n / TR.XOF_PER_EUR : n; },
    fromEur: function (n, cur) { return cur === 'XOF' ? Math.round((n * TR.XOF_PER_EUR) / 500) * 500 : n; },
    pct: function (x, digits) {
      if (x == null || isNaN(x)) return '—';
      return (digits ? nf1.format(x * 100) : nf0.format(Math.round(x * 100))) + ' %';
    },
    /* style : 'court' 12 janv. · 'moyen' 12 janv. 2027 (défaut) · 'long' mardi 12 janvier 2027 · 'num' 12/01/2027 · 'jour' mar. 12 */
    date: function (iso, style) {
      if (!iso) return '—';
      var d = toDate(iso), j = d.getDate(), m = d.getMonth(), y = d.getFullYear();
      if (style === 'num') return pad(j) + '/' + pad(m + 1) + '/' + y;
      if (style === 'court') return j + ' ' + MOIS[m];
      if (style === 'jour') return JOURS[D.dow(iso) - 1] + ' ' + j;
      if (style === 'long') return JOURS_LONG[D.dow(iso) - 1] + ' ' + (j === 1 ? '1er' : j) + ' ' + MOIS_LONG[m] + ' ' + y;
      if (style === 'mois') return MOIS_LONG[m] + ' ' + y;
      return j + ' ' + MOIS[m] + ' ' + y;
    },
    time: function (isoDateTime) { return isoDateTime && isoDateTime.length > 10 ? isoDateTime.slice(11, 16).replace(':', ' h ') : ''; },
    dateTime: function (isoDateTime) {
      if (!isoDateTime) return '—';
      var t = F.time(isoDateTime);
      return F.date(isoDateTime, 'moyen') + (t ? ' à ' + t : '');
    },
    range: function (a, b) {
      if (!a) return '—';
      if (!b || a === b) return F.date(a);
      var da = toDate(a), db = toDate(b);
      if (da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth())
        return da.getDate() + ' – ' + F.date(b);
      if (da.getFullYear() === db.getFullYear()) return F.date(a, 'court') + ' – ' + F.date(b);
      return F.date(a) + ' – ' + F.date(b);
    },
    /* « aujourd'hui », « demain », « dans 12 j », « il y a 3 j » */
    rel: function (iso) {
      if (!iso) return '—';
      var n = D.diff(iso, D.today());
      if (n === 0) return "aujourd’hui";
      if (n === 1) return 'demain';
      if (n === -1) return 'hier';
      if (n > 1 && n < 60) return 'dans ' + n + ' j';
      if (n < -1 && n > -60) return 'il y a ' + -n + ' j';
      return F.date(iso);
    },
    hours: function (h) { return (Math.round(h * 10) / 10 + '').replace('.', ',') + ' h'; },
    initials: function (name) {
      var p = String(name || '').trim().split(/\s+/);
      return ((p[0] || '').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase();
    },
    plural: function (n, one, many) { return nf0.format(n) + ' ' + (n > 1 ? many || one + 's' : one); }
  });

  /* ---------- Divers ---------- */
  /* Générateur pseudo-aléatoire déterministe (mulberry32) : les données de démo sont identiques à chaque chargement. */
  TR.prng = function (seed) {
    var a = seed >>> 0;
    var rnd = function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    rnd.int = function (min, max) { return min + Math.floor(rnd() * (max - min + 1)); };
    rnd.pick = function (arr) { return arr[Math.floor(rnd() * arr.length)]; };
    rnd.chance = function (p) { return rnd() < p; };
    rnd.shuffle = function (arr) {
      var a2 = arr.slice();
      for (var i = a2.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a2[i]; a2[i] = a2[j]; a2[j] = t; }
      return a2;
    };
    return rnd;
  };
  TR.sum = function (arr, fn) { var s = 0; for (var i = 0; i < arr.length; i++) s += fn ? fn(arr[i]) || 0 : arr[i] || 0; return s; };
  TR.avg = function (arr, fn) { return arr.length ? TR.sum(arr, fn) / arr.length : null; };
  TR.groupBy = function (arr, fn) {
    var m = {};
    for (var i = 0; i < arr.length; i++) { var k = fn(arr[i]); (m[k] = m[k] || []).push(arr[i]); }
    return m;
  };
  TR.sortBy = function (arr, fn, desc) {
    return arr.slice().sort(function (a, b) {
      var x = fn(a), y = fn(b);
      return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1);
    });
  };
  TR.uniq = function (arr) { return arr.filter(function (x, i) { return arr.indexOf(x) === i; }); };
  TR.clamp = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
  TR.debounce = function (fn, ms) {
    var t;
    return function () { var args = arguments, self = this; clearTimeout(t); t = setTimeout(function () { fn.apply(self, args); }, ms); };
  };
  /* Recherche insensible à la casse et aux accents. */
  TR.norm = function (s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  TR.match = function (haystack, needle) { return !needle || TR.norm(haystack).indexOf(TR.norm(needle)) !== -1; };
  /* La page tourne-t-elle dans un cadre (aperçu hébergé) ? Les téléchargements et l'impression n'y sont pas permis. */
  TR.framed = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();
})();
