/* Trame — internationalisation : français (langue des sources), anglais, chinois simplifié.

   Principe : les écrans écrivent toujours du français. Quand la langue n'est pas « fr », une couche observe le DOM
   (MutationObserver) et remplace chaque texte, placeholder, title, aria-label et alt par sa traduction.
   Rien ne change pour le français : la couche est inerte.

   Dictionnaires (clé = texte français exact, espaces normalisés) :
     TR.i18n.add('en', { 'Enregistrer': 'Save', 'Il reste {0} places': '{0} places left' });
     TR.i18n.addPatterns('en', [[/^Relance envoyée à (.+)$/, 'Reminder sent to $1'], [/^(\d+) jours?$/, function (m, n) { return n + ' days'; }]]);
     TR.i18n.keep(['Moodle', 'Microsoft 365']);        // textes laissés tels quels (marques, sigles)

   Ordre de résolution d'un texte (espaces réduits, espaces de début et de fin conservés) :
     1. clé exacte ; 2. modèle numérique : nombres, montants, pourcentages, dates, heures, codes (SES-26-001), e-mails, URL,
        téléphones et noms propres de TR.db (personnes, entreprises, sites, salles, intervenants) sont remplacés par {0}, {1}…
        et la clé « Il reste {0} places » est cherchée ; les valeurs sont réinsérées (converties dans la langue : 12 000 → 12,000) ;
     3. motifs (addPatterns), dans l'ordre d'ajout ; 4. découpage sur « · », « — », « – », « | », « : », « , », « ( » : chaque morceau est traduit.
   Dans un motif, la chaîne de remplacement accepte $1 (capture brute) et $t1 (capture traduite) ; une fonction reçoit (m0, m1, …)
   et peut appeler TR.i18n.t(texte).
   Les textes sans traduction sont comptés dans TR.i18n.misses (Map texte-modèle → occurrences) : voir tools/i18n-check.js. */
(function () {
  'use strict';
  var TR = (window.TR = window.TR || {});
  var LANGS = ['fr', 'en', 'zh'], HTML_LANG = { fr: 'fr', en: 'en', zh: 'zh-Hans' };

  /* ---------- Langue courante ---------- */
  /* Le choix est gardé dans localStorage ; en secours (stockage refusé, cadre isolé), dans window.name,
     qui survit au rechargement de la même fenêtre ou du même cadre. */
  var WN = /(?:^|;)trame\.lang=(fr|en|zh)(?=;|$)/;
  function rememberLang(l) {
    try {
      var rest = String(window.name || '').split(';').filter(function (p) { return p && p.indexOf('trame.lang=') !== 0; });
      rest.push('trame.lang=' + l);
      window.name = rest.join(';');
    } catch (e) { /* ignoré */ }
  }
  var lang = 'fr', stored = null;
  var qs = window.location ? /[?&]lang=(fr|en|zh)\b/.exec(window.location.search || '') : null;
  if (qs) {
    stored = qs[1];
    try { window.localStorage.setItem('trame.lang', stored); } catch (e1) { /* stockage indisponible */ }
    rememberLang(stored);
    try { window.history.replaceState(null, '', window.location.href.replace(/([?&])lang=(fr|en|zh)&?/, '$1').replace(/[?&]$/, '')); } catch (e0) { /* cadre isolé */ }
  }
  if (!stored) { try { stored = window.localStorage && window.localStorage.getItem('trame.lang'); } catch (e2) { stored = null; } }
  if (!stored) { var wn = WN.exec(window.name || ''); if (wn) stored = wn[1]; }
  if (LANGS.indexOf(stored) !== -1) lang = stored;

  var I = (TR.i18n = { lang: lang, langs: LANGS, htmlLang: HTML_LANG, misses: new Map() });
  var dict = { en: {}, zh: {} }, patterns = { en: [], zh: [] }, KEEP = {};
  var cache = new Map();

  I.set = function (l) {
    if (LANGS.indexOf(l) === -1) return;
    try { window.localStorage.setItem('trame.lang', l); } catch (e) { /* ignoré */ }
    rememberLang(l);
    window.location.reload();
  };

  /* ---------- Normalisation ---------- */
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  I.norm = norm;
  function hasLetter(s) { return /\p{L}/u.test(s); }
  function letterless(key) { return !hasLetter(key.replace(/\{\d+\}/g, '')); }

  I.add = function (l, entries) {
    if (!dict[l]) return;
    for (var k in entries) if (Object.prototype.hasOwnProperty.call(entries, k)) dict[l][norm(k)] = entries[k];
    cache.clear();
  };
  I.addPatterns = function (l, list) {
    if (!patterns[l]) return;
    for (var i = 0; i < list.length; i++) patterns[l].push(list[i]);
    cache.clear();
  };
  I.keep = function (list) { for (var i = 0; i < list.length; i++) KEEP[norm(list[i])] = true; cache.clear(); };
  I.has = function (l, key) { return !!(dict[l] && Object.prototype.hasOwnProperty.call(dict[l], norm(key))); };
  I.dict = dict; I.patterns = patterns;

  /* ---------- Noms propres de la base (personnes, entreprises, sites, salles, intervenants) ---------- */
  var nameSet = null, nameSig = '', nameMax = 1;
  var NAME_FIELDS = { people: ['name'], companies: ['name'], trainers: ['name'], staff: ['name'], sites: ['name'], rooms: ['name'], entities: ['name'] };
  function names() {
    if (!TR.db || !TR.all) return null;
    var sig = '';
    for (var t in NAME_FIELDS) sig += (TR.db[t] ? TR.db[t].length : 0) + ',';
    if (nameSet && sig === nameSig) return nameSet;
    var set = new Set(), max = 1;
    function put(n) { if (typeof n !== 'string') return; n = norm(n); if (n.length < 3) return; set.add(n); var w = n.split(' ').length; if (w > max) max = w; }
    for (var tb in NAME_FIELDS) (TR.db[tb] || []).forEach(function (r) {
      NAME_FIELDS[tb].forEach(function (f) { put(r[f]); });
      if (r.firstName && r.lastName) { put(r.firstName + ' ' + r.lastName); put(r.lastName + ' ' + r.firstName); put(r.lastName.toUpperCase() + ' ' + r.firstName); }
    });
    if (TR.db.settings) { put(TR.db.settings.tenantName); put(TR.db.settings.productName); }
    nameSet = set; nameSig = sig; nameMax = Math.min(max, 7);
    cache.clear();
    return set;
  }
  /* Positions des noms propres connus dans un texte : [{ s, e, v }] */
  function findNames(text) {
    var set = names();
    if (!set || !set.size) return [];
    var words = [], re = /\S+/g, m, out = [];
    while ((m = re.exec(text))) {
      var s = m.index, e = s + m[0].length, w = m[0], lead = /^[("«“]+/.exec(w);
      if (lead) s += lead[0].length;
      words.push({ s: s, e: e });
    }
    for (var i = 0; i < words.length; i++) {
      var hit = null;
      for (var j = Math.min(words.length - 1, i + nameMax - 1); j >= i; j--) {
        var cand = text.slice(words[i].s, words[j].e);
        if (set.has(cand)) { hit = { s: words[i].s, e: words[j].e, v: cand }; break; }
        var stripped = cand.replace(/[.,;:!?)»”"’']+$/, '');
        if (stripped !== cand && set.has(stripped)) { hit = { s: words[i].s, e: words[i].s + stripped.length, v: stripped }; break; }
      }
      if (hit) { out.push(hit); while (i + 1 < words.length && words[i + 1].s < hit.e) i++; }
    }
    return out;
  }
  I.findNames = function (text) { return findNames(norm(text)); };
  I.nameWords = function () { var set = names(), w = []; if (set) set.forEach(function (n) { n.split(' ').forEach(function (x) { if (x.length > 1) w.push(x); }); }); return w; };
  I.hasNames = function () { var s = names(); return !!(s && s.size); };

  /* ---------- Jetons : nombres, dates, montants… ---------- */
  var CAL_FALLBACK = { fr: { MOIS: [], MOIS_LONG: [], JOURS: [], JOURS_LONG: [] } };
  function cals() { return (TR.cal && TR.cal.all) || CAL_FALLBACK; }
  function rx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function alt(list) {
    var out = [];
    list.forEach(function (n) { out.push(n); var c = n.charAt(0).toUpperCase() + n.slice(1); if (c !== n) out.push(c); });
    out.sort(function (a, b) { return b.length - a.length; });
    return out.map(rx).join('|');
  }
  function latinDates(cal) {
    if (!cal || !cal.MOIS.length) return [];
    var DAY = alt(cal.JOURS_LONG.concat(cal.JOURS)), MON = alt(cal.MOIS_LONG.concat(cal.MOIS));
    return [
      '(?<!\\p{L})(?:' + DAY + ') \\d{1,2}(?:er)?(?: (?:' + MON + ')(?: \\d{4})?)?(?![\\p{L}\\d])',
      '(?<![\\p{L}\\d.,])\\d{1,2}(?:er)? (?:' + MON + ')(?: \\d{4})?(?![\\p{L}\\d])',
      '(?<!\\p{L})(?:' + MON + ') \\d{4}(?!\\d)',
      '(?<!\\p{L})(?:' + DAY + '|' + MON + ')(?![\\p{L}])'
    ];
  }
  var ZH_WD = '(?:周|星期)[一二三四五六日]', ZH_D = '(?:\\d{4}年)?\\d{1,2}月(?:\\d{1,2}日)?';
  var ZH_DATES = [
    '(?:' + ZH_WD + ' ?)?' + ZH_D + '(?: ?' + ZH_WD + ')?',
    '\\d{4}年\\d{1,2}月\\d{1,2}日(?: ?' + ZH_WD + ')?',
    '\\d{1,2}日(?: ?' + ZH_WD + ')?',
    ZH_WD + '(?: \\d{1,2}日?)?'
  ];
  var tokenReCache = null;
  function tokenRe() {
    if (tokenReCache) return tokenReCache;
    var c = cals(), non = lang !== 'fr';
    var NUM = non ? '\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d{1,3}(?: \\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?' : '\\d{1,3}(?: \\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?';
    var B = '(?<![\\d.,])(?:' + NUM + ')';
    var parts = [
      '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+',                                   // e-mail
      '(?:https?:\\/\\/|www\\.)[^\\s)]+',                                   // URL
      '\\b[A-Z][A-Z0-9]{0,5}(?:-[A-Z0-9]+)+\\b',                          // code : SES-26-001, TR-YR94-NVDK
      '\\b[A-Z]{2}\\d{2}(?: ?[A-Z0-9]{4}){2,}(?: ?[A-Z0-9]{1,3})?\\b',                  // IBAN
      '\\+\\d{2,3}(?: \\d{2}){4,5}', '(?<!\\d)0\\d(?: \\d{2}){4}(?!\\d)',  // téléphone
      '\\d{4}-\\d{2}-\\d{2}(?:T\\d{2}:\\d{2})?',                          // date ISO
      '(?<![\\d.,])\\d{3} \\d{3} \\d{3} \\d{5}(?![\\d,])', '(?<![\\d.,])\\d{2} \\d{2} \\d{5} \\d{2}(?![\\d,])',   // SIRET, numéro de déclaration d'activité
      '(?<![\\d.])\\d+(?:\\.\\d+){2,}(?![\\d.])',                              // version : 0.1.0
      '(?<![\\d/])\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}(?![\\d/])', '(?<![\\d/])\\d{4}\\/\\d{1,2}\\/\\d{1,2}(?![\\d/])'
    ];
    if (c.fr && c.fr.MOIS.length) parts.push('(?<![\\p{L}\\d.,])\\d{1,2}(?:er)? [–-] \\d{1,2}(?:er)? (?:' + alt(c.fr.MOIS_LONG.concat(c.fr.MOIS)) + ')(?: \\d{4})?(?![\\p{L}\\d])');   // 3 – 8 déc. 2026
    parts = parts.concat(latinDates(c.fr));
    if (lang === 'en') parts = parts.concat(latinDates(c.en));
    if (lang === 'zh') parts = parts.concat(ZH_DATES);
    parts = parts.concat([
      '(?<![\\d:])\\d{1,2}:\\d{2}(?![\\d:])', '(?<!\\d)\\d{1,2} h \\d{2}(?!\\d)',          // heure
      '-?€(?:' + NUM.replace(/\\d\{1,3\}\(\?: \\d\{3\}\)\+\(\?:,\\d\+\)\?\|/, '') + ')(?:[kM])?',  // €12,000 · €128k
      B + '(?: ?[kM])?(?: ?€| F CFA)',                                                    // 12 000 € · 12,5 M F CFA
      B + ' ?%',                                                                          // 12 % · 12%
      B + ' ?小时',
      B
    ]);
    var re = new RegExp(parts.join('|'), 'gu');
    if (TR.cal && TR.cal.all) tokenReCache = re;   // tant que util.js n'est pas chargé, on ne fige pas l'expression
    return re;
  }

  /* Remplace les jetons par {0}, {1}… ; renvoie { key, vals }. */
  function template(core) {
    var spans = findNames(core), masked = core, i;
    if (spans.length) {
      masked = ''; var p = 0;
      for (i = 0; i < spans.length; i++) { masked += core.slice(p, spans[i].s) + new Array(spans[i].e - spans[i].s + 1).join('\uE000'); p = spans[i].e; }
      masked += core.slice(p);
    }
    var re = tokenRe(), m;
    re.lastIndex = 0;
    while ((m = re.exec(masked))) {
      if (!m[0]) { re.lastIndex++; continue; }
      spans.push({ s: m.index, e: m.index + m[0].length, v: core.slice(m.index, m.index + m[0].length) });
    }
    if (!spans.length) return { key: core, vals: [] };
    spans.sort(function (a, b) { return a.s - b.s; });
    var key = '', pos = 0, vals = [];
    for (i = 0; i < spans.length; i++) { key += core.slice(pos, spans[i].s) + '{' + vals.length + '}'; vals.push(spans[i].v); pos = spans[i].e; }
    key += core.slice(pos);
    return { key: key, vals: vals };
  }
  I.template = template;
  /* Clé de dictionnaire d'un texte brut (utilisée par les outils de collecte). */
  I.key = function (text) { var t = template(norm(text)); return t.key; };

  /* ---------- Conversion des valeurs réinsérées (format français → langue courante) ---------- */
  var FR_NAMES = null;
  function frNames() {
    if (FR_NAMES) return FR_NAMES;
    var f = cals().fr, DAY = alt(f.JOURS_LONG.concat(f.JOURS)), MON = alt(f.MOIS_LONG.concat(f.MOIS)), idx = { dow: {}, mon: {}, monLong: {}, dowLong: {} };
    f.JOURS.forEach(function (n, i) { idx.dow[n.toLowerCase()] = i; });
    f.JOURS_LONG.forEach(function (n, i) { idx.dow[n.toLowerCase()] = i; idx.dowLong[n.toLowerCase()] = true; });
    f.MOIS.forEach(function (n, i) { idx.mon[n.toLowerCase()] = i; });
    f.MOIS_LONG.forEach(function (n, i) { idx.mon[n.toLowerCase()] = i; if (n.length > 4 && !/\.$/.test(n)) idx.monLong[n.toLowerCase()] = i; });
    FR_NAMES = {
      idx: idx,
      full: new RegExp('^(?:(' + DAY + ') )?(\\d{1,2})(?:er)?(?: (' + MON + ')(?: (\\d{4}))?)?$', 'u'),
      my: new RegExp('^(' + MON + ') (\\d{4})$', 'u'),
      one: new RegExp('^(' + DAY + '|' + MON + ')$', 'u')
    };
    return FR_NAMES;
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function convNum(t) {
    var m = /^(\d{1,3}(?: \d{3})+)(?:,(\d+))?$/.exec(t);
    if (m) return m[1].replace(/ /g, ',') + (m[2] ? '.' + m[2] : '');
    if (/^\d+,(?:\d{1,2}|\d{4,})$/.test(t)) return t.replace(',', '.');
    return t;
  }
  function fmtDate(p) { // { dow, d, m, y, long }
    var cal = cals()[lang], mon = p.m != null ? (p.long ? cal.MOIS_LONG : cal.MOIS)[p.m] : null, dn = p.dow != null ? (p.long ? cal.JOURS_LONG : cal.JOURS)[p.dow] : null;
    if (lang === 'zh') {
      var s = (p.y ? p.y + '年' : '') + (p.m != null ? (p.m + 1) + '月' : '') + (p.d != null ? p.d + '日' : '');
      return s ? s + (dn ? ' ' + dn : '') : dn || '';
    }
    return (dn ? dn + (p.d != null ? ' ' : '') : '') + (p.d != null ? p.d : '') + (mon ? (p.d != null ? ' ' : '') + mon : '') + (p.y ? ' ' + p.y : '');
  }
  function conv(tok) {
    if (lang === 'fr') return tok;
    var m, N = frNames();
    if ((m = /^(\d{1,2}) h (\d{2})$/.exec(tok))) return pad2(+m[1]) + ':' + m[2];
    if ((m = /^(-?)(\d{1,3}(?: \d{3})*(?:,\d+)?|\d+(?:,\d+)?)(?: ?([kM]))?( ?€| F CFA)$/.exec(tok))) {
      var n = convNum(m[2]) + (m[3] || '');
      return /€/.test(m[4]) ? m[1] + '€' + n.replace(/([kM])$/, '$1') : m[1] + n + ' F CFA';
    }
    if ((m = /^(.+?) ?%$/.exec(tok)) && /^[\d ,.]+$/.test(m[1])) return convNum(m[1]) + '%';
    if (/^\d[\d ,]*$/.test(tok)) return convNum(tok);
    if (lang === 'zh' && (m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(tok))) return m[3] + '/' + pad2(+m[2]) + '/' + pad2(+m[1]);
    var lo = tok.toLowerCase();
    if ((m = /^(\d{1,2})(?:er)? [–-] (.+)$/.exec(tok)) && (m[2] = N.full.exec(m[2])) && m[2][3]) {
      var m2 = m[2], mon2 = N.idx.mon[m2[3].toLowerCase()], y2 = m2[4] ? +m2[4] : null;
      return lang === 'zh' ? fmtDate({ d: +m[1], m: mon2, y: y2 }) + ' – ' + (+m2[2]) + '日' : (+m[1]) + ' – ' + fmtDate({ d: +m2[2], m: mon2, y: y2, long: N.idx.monLong[m2[3].toLowerCase()] != null });
    }
    if ((m = N.full.exec(tok)) && (m[1] || m[3])) {
      var mm = m[3] ? N.idx.mon[m[3].toLowerCase()] : null;
      return fmtDate({ dow: m[1] ? N.idx.dow[m[1].toLowerCase()] : null, d: +m[2], m: mm, y: m[4] ? +m[4] : null, long: !!(m[1] && N.idx.dowLong[m[1].toLowerCase()]) || !!(m[3] && N.idx.monLong[m[3].toLowerCase()] != null && !(m[1] && !N.idx.dowLong[m[1].toLowerCase()])) });
    }
    if ((m = N.my.exec(tok))) return fmtDate({ m: N.idx.mon[m[1].toLowerCase()], y: +m[2], long: N.idx.monLong[m[1].toLowerCase()] != null });
    if (N.one.test(tok)) {
      if (N.idx.mon[lo] != null && N.idx.dow[lo] == null) return fmtDate({ m: N.idx.mon[lo], long: N.idx.monLong[lo] != null });
      if (N.idx.dow[lo] != null) return fmtDate({ dow: N.idx.dow[lo], long: !!N.idx.dowLong[lo] });
    }
    return tok;
  }
  function fill(tpl, vals) { return tpl.replace(/\{(\d+)\}/g, function (all, i) { return vals[i] != null ? conv(vals[i]) : all; }); }
  /* Convertit tous les jetons de format français d'un texte déjà traduit (résultat de motif ou de découpage). */
  function localize(text) {
    if (lang === 'fr') return text;
    var re = tokenRe();
    re.lastIndex = 0;
    return text.replace(re, function (t) { return t ? conv(t) : t; });
  }

  /* ---------- Résolution ---------- */
  var SEP = / · | — | – | \| | : |, | \(|\)| \/ /;
  var SEP_G = new RegExp('(' + SEP.source + ')');
  function sepOut(sep) {
    if (lang === 'zh') {
      var z = { ' : ': '：', ', ': '，', ' (': '（', ')': '）' };
      if (z[sep]) return z[sep];
    }
    if (lang === 'en' && sep === ' : ') return ': ';
    return sep;
  }
  function tOr(x) { var r = lookup(norm(x), 1); return r == null ? x : r; }
  function byPattern(core) {
    var list = patterns[lang] || [];
    for (var i = 0; i < list.length; i++) {
      var re = list[i][0], rep = list[i][1];
      re.lastIndex = 0;
      var m = re.exec(core);
      if (!m) continue;
      var out = typeof rep === 'function' ? rep.apply(null, m) : rep.replace(/\$t(\d)|\$(\d)|\$&/g, function (all, a, b) { return a != null ? tOr(m[+a] || '') : b != null ? (m[+b] || '') : m[0]; });
      if (out != null) return localize(out);
    }
    return null;
  }
  function bySegments(core, depth) {
    var parts = core.split(SEP_G);
    if (parts.length < 3 || depth > 2) return null;
    var out = '', changed = false;
    for (var i = 0; i < parts.length; i++) {
      if (i % 2) { out += sepOut(parts[i]); continue; }
      var p = parts[i];
      if (!p.trim()) { out += p; continue; }
      var sp = /^(\s*)([\s\S]*?)(\s*)$/.exec(p);
      if (!hasLetter(sp[2])) { out += sp[1] + localize(sp[2]) + sp[3]; continue; }      // « € », « . » : rien à traduire
      var r = lookup(sp[2], depth + 1);
      if (r == null) return null;
      if (r !== sp[2]) changed = true;
      out += sp[1] + r + sp[3];
    }
    return out;
  }
  /* Séparateurs décoratifs en début ou fin de texte (« · signée le… ») : mis de côté avant la recherche. */
  var PEEL_L = /^(?:[·•—–|→›»]\s+)+/, PEEL_R = /(?:\s+[·•—–|→›«])+$/;
  function peel(core) {
    var pre = '', post = '', m;
    if ((m = PEEL_L.exec(core))) { pre = m[0]; core = core.slice(pre.length); }
    if ((m = PEEL_R.exec(core))) { post = m[0]; core = core.slice(0, core.length - post.length); }
    return [pre, core, post];
  }
  /* Feuilles d'un texte : morceaux séparés par « · », « — », « : », « , »… (sans les séparateurs décoratifs d'extrémité). */
  function leafCores(core) {
    var c = peel(core)[1], ps = c.split(SEP_G), out = [];
    if (ps.length < 3) return [c];
    for (var i = 0; i < ps.length; i += 2) if (ps[i].trim()) out.push(ps[i]);
    return out;
  }
  I.leafKeys = function (text) {
    return leafCores(norm(text)).map(function (c) { return template(c).key; }).filter(function (k) { return hasLetter(k.replace(/\{\d+\}/g, '')); });
  };
  function lookup(core, depth) {
    depth = depth || 0;
    var hit = cache.get(core);
    if (hit !== undefined) return hit;
    var r = resolve(core, depth);
    cache.set(core, r);
    return r;
  }
  function resolve(core, depth) {
    var d = dict[lang];
    if (d && Object.prototype.hasOwnProperty.call(d, core)) return d[core];
    if (KEEP[core]) return core;
    var t = template(core);
    if (t.vals.length) {
      if (d && Object.prototype.hasOwnProperty.call(d, t.key)) return fill(d[t.key], t.vals);
      if (letterless(t.key)) return fill(t.key, t.vals);   // noms, nombres, dates seuls : rien à traduire
    }
    var r = byPattern(core);
    if (r != null) return r;
    if (/^[A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ0-9 ./&+-]*$/.test(core)) return core;  // sigles : PDF, CPF, OPCO
    var pe = peel(core);
    if (pe[0] || pe[2]) { r = lookup(pe[1], depth + 1); if (r != null) return pe[0] + r + pe[2]; }
    r = bySegments(core, depth);
    if (r != null) return localize(r);
    if (/\S :$/.test(core) && depth < 3) { r = lookup(core.slice(0, -2), depth + 1); if (r != null) return r + sepOut(' : ').replace(/\s+$/, ''); }   // « Tiers payeurs (…) : » suivi d'une balise
    if (t.vals.length) {                                      // dernier recours : motifs sur le modèle
      r = byPattern(t.key);
      if (r != null) return fill(r, t.vals);
    }
    return null;
  }
  function record(core) {
    leafCores(core).forEach(function (c) {
      if (lookup(c, 1) != null) return;
      var k = template(c).key;
      if (!hasLetter(k.replace(/\{\d+\}/g, ''))) return;
      I.misses.set(k, (I.misses.get(k) || 0) + 1);
    });
  }
  function trRaw(s) {
    if (lang === 'fr' || s == null) return s;
    s = String(s);
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), raw = m[2], core = norm(raw);
    if (!core) return s;
    var r;
    if (!hasLetter(core)) { r = localize(core); return r === core ? s : m[1] + r + m[3]; }
    r = lookup(core, 0);
    if (r == null && /\n/.test(raw)) {
      var lines = raw.split(/(\s*\n\s*)/), ok = true, out = '';
      for (var i = 0; i < lines.length; i++) {
        if (i % 2) { out += lines[i]; continue; }
        var c = norm(lines[i]);
        if (!c) { out += lines[i]; continue; }
        var lr = hasLetter(c) ? lookup(c, 0) : localize(c);
        if (lr == null) { ok = false; record(c); } else out += lr;
      }
      return ok ? m[1] + out + m[3] : s;
    }
    if (r == null) { record(core); return s; }
    return m[1] + r + m[3];
  }
  /* Chinois : ponctuation pleine chasse autour des caractères chinois (le code source compose du texte avec des « , », « ( » et « . » latins). */
  var HAN = '[\\u3400-\\u9fff]';
  var ZH_RULES = [
    [new RegExp('(' + HAN + ')\\.(?=\\s|$)', 'g'), '$1。'],
    [new RegExp('(' + HAN + ')\\s?,\\s?(?=\\S)', 'g'), '$1，'],
    [new RegExp('(' + HAN + ')\\s?;\\s?(?=\\S)', 'g'), '$1；'],
    [new RegExp('(' + HAN + ')\\s?:(?=\\s|$)', 'g'), '$1：'],
    [new RegExp('\\(([^()（）]*' + HAN + '[^()（）]*)[)）]', 'g'), '（$1）'],
    [/\(([^()（）]*)）/g, '（$1）'],
    [new RegExp('（([^()（）]*)\\)', 'g'), '（$1）'],
    [/决定：缺少：/g, '决定，目前尚缺：'],
    [/ +([，。；：、）])/g, '$1'],
    [/([，；。]) +/g, '$1'],
    [new RegExp('([：）]) +(?=' + HAN + ')', 'g'), '$1'],
    [new RegExp('([A-Za-z0-9])\\.$'), function (m0, c, i, all) { return new RegExp(HAN + '{3}').test(all) ? c + '。' : m0; }]
  ];
  /* Énumérations de mots courts (« 销售，学籍，质量 » → « 销售、学籍、质量 »), sans toucher aux enchaînements de propositions. */
  var ITEM = '(?:' + HAN + '{2,6}(?: [A-Za-z]{1,6})?|[A-ZÀ-Ý][\\wÀ-ÿ.’\'&+-]*(?: [\\wÀ-ÿ.’\'&-]+){0,3})';
  var ZH_LIST3 = new RegExp('(^|[：—·（ ])(' + ITEM + '(?:，' + ITEM + '){2,})(?=$|[。；）—·，… 等])', 'g');
  var ZH_LIST_AND = new RegExp('(^|[：—·（ 。])(' + HAN + '{2,6})，(' + HAN + '{2,6}[和与及或]' + HAN + '{2,8})(?=$|[。；）—·，…])', 'g');
  var ZH_LIST2 = new RegExp('( — )(' + HAN + '{2,6}，' + HAN + '{2,6})(?=$| · )', 'g');
  function zhFix(t) {
    if (!new RegExp(HAN).test(t)) return t;
    for (var i = 0; i < ZH_RULES.length; i++) t = t.replace(ZH_RULES[i][0], ZH_RULES[i][1]);
    if (t.indexOf('，') !== -1) {
      var tos = function (m0, pre, list) { return pre + list.replace(/，/g, '、'); };
      t = t.replace(ZH_LIST3, tos).replace(ZH_LIST2, tos).replace(ZH_LIST_AND, function (m0, pre, a, b) { return pre + a + '、' + b; });
    }
    return t;
  }
  /* Anglais : typographie anglaise (« : » et « ; » collés au mot), « Dossiers/ » → « Files/ », pluriel de zéro (« 0 instalments »). */
  var PL = { instalment: 'instalments', file: 'files', funder: 'funders', invoice: 'invoices', session: 'sessions', participant: 'participants', document: 'documents', class: 'classes', enrolment: 'enrolments', event: 'events', row: 'rows', learner: 'learners', opportunity: 'opportunities', complaint: 'complaints', alert: 'alerts', reminder: 'reminders', quote: 'quotes', day: 'days', trainer: 'trainers' };
  function enFix(t) {
    if (t.indexOf('{') !== -1) return t;
    return t
      .replace(/(\S) ([;:!?])(?=\s|$)/g, '$1$2')
      .replace(/\bDossiers\//g, 'Files/')
      .replace(/(documents are in): missing: /g, '$1; still missing: ')
      .replace(/([A-Za-z])'([a-z])/g, '$1’$2')
      .replace(/(^|[\s(])"([^"\n]+)"(?=[\s.,;:)]|$)/g, '$1“$2”')
      .replace(/(^|[^\d.,\w-])0 (instalment|file|funder|invoice|session|participant|document|class|enrolment|event|row|learner|opportunity|complaint|alert|reminder|quote|day|trainer)(?![\w-])/g, function (m0, a, w) { return a + '0 ' + PL[w]; });
  }
  function tr(s) { var r = trRaw(s); return typeof r !== 'string' ? r : lang === 'zh' ? zhFix(r).replace(/(\S) : /g, '$1：') : lang === 'en' ? enFix(r) : r; }
  /* Pour le code qui fabrique des textes hors DOM : TR.i18n.t('Texte français'). */
  I.t = function (fr) { return lang === 'fr' ? fr : tr(fr); };
  I.isData = function (text) {
    var core = norm(text);
    if (!hasLetter(core)) return true;
    if (KEEP[core] || /^[A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ0-9 ./&+-]*$/.test(core)) return true;
    var t = template(core);
    return letterless(t.key);
  };
  I.lookup = function (text) { return lang === 'fr' ? null : lookup(norm(text), 0); };

  /* ---------- Application au DOM ---------- */
  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'value', 'content'];
  var textDone = new WeakMap(), attrDone = new WeakMap(), observer = null;
  var SKIP_TAG = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1 };
  var SKIP_SEL = '[data-i18n-skip],[contenteditable]:not([contenteditable="false"])';
  function skipEl(el) { return !!(SKIP_TAG[el.tagName] || (el.classList && el.classList.contains('avatar')) || (el.hasAttribute && (el.hasAttribute('data-i18n-skip') || (el.hasAttribute('contenteditable') && el.getAttribute('contenteditable') !== 'false')))); }
  function inSkipped(el) { return !!(el && el.nodeType === 1 && (el.closest(SKIP_SEL) || el.closest('script,style,textarea,noscript'))); }
  function doText(node) {
    var v = node.data;
    if (textDone.get(node) === v || !/\S/.test(v)) return;
    var out = tr(v);
    textDone.set(node, out);
    if (out !== v) node.data = out;
  }
  function doAttr(el, a) {
    if (!el.hasAttribute(a)) return;
    if (a === 'value' && !(el.tagName === 'INPUT' && /^(button|submit|reset)$/i.test(el.getAttribute('type') || ''))) return;
    if (a === 'content' && !(el.tagName === 'META' && el.getAttribute('name') === 'description')) return;
    var v = el.getAttribute(a), done = attrDone.get(el);
    if (done && done[a] === v) return;
    var out = tr(v);
    if (!done) { done = {}; attrDone.set(el, done); }
    done[a] = out;
    if (out !== v) el.setAttribute(a, out);
  }
  function walk(n) {
    if (n.nodeType === 3) { doText(n); return; }
    if (n.nodeType !== 1 || skipEl(n)) return;
    for (var i = 0; i < ATTRS.length; i++) doAttr(n, ATTRS[i]);
    for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
  }
  function walkRoot(n) {
    if (!n || !n.parentNode && n !== document.documentElement) return;
    var host = n.nodeType === 1 ? n : n.parentNode;
    if (inSkipped(host)) return;
    walk(n);
  }
  I.apply = function (root) { if (lang !== 'fr') walkRoot(root || document.documentElement); };
  function onMutations(records) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.type === 'childList') { for (var j = 0; j < r.addedNodes.length; j++) walkRoot(r.addedNodes[j]); }
      else if (r.type === 'characterData') { if (r.target.parentNode && !inSkipped(r.target.parentNode)) doText(r.target); }
      else if (r.type === 'attributes') { if (!skipEl(r.target) && !inSkipped(r.target)) doAttr(r.target, r.attributeName); }
    }
  }
  var started = false;
  /* Démarre l'observation : appelée par TR.app.start() une fois tous les dictionnaires chargés (ou à DOMContentLoaded à défaut). */
  I.start = function () {
    if (started || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    started = true;
    document.documentElement.setAttribute('lang', HTML_LANG[lang]);
    if (lang === 'fr') return;
    walk(document.documentElement);
    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ATTRS });
  };
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('lang', HTML_LANG[lang]);
    document.addEventListener('DOMContentLoaded', function () { I.start(); });
  }
})();
