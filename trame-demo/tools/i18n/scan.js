/* Analyse statique : textes français dans les littéraux de chaîne et les parties fixes des gabarits.
   scanSource(src) -> [{ text, line, whole }] ; whole = le littéral entier est un texte (pas un fragment de concaténation). */
function decode(s) {
  return s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&hellip;/g, '…').replace(/&middot;/g, '·').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&rsquo;/g, '’').replace(/&times;/g, '×').replace(/&euro;/g, '€').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)));
}
function cook(s) {
  return s.replace(/\\(u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|\r?\n|[\s\S])/g, (m, a, b, c, d) => {
    if (b) return String.fromCodePoint(parseInt(b, 16));
    if (c) return String.fromCharCode(parseInt(c, 16));
    if (d) return String.fromCharCode(parseInt(d, 16));
    if (a === 'n') return '\n'; if (a === 't') return '\t'; if (a === 'r') return '';
    if (/^\r?\n$/.test(a)) return '';
    return a;
  });
}

function tokenise(src) {
  const out = [], n = src.length;
  let i = 0, line = 1, prev = '';
  function skipRegex() {
    i++; let cls = false;
    while (i < n && src[i] !== '\n') {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '[') cls = true; else if (c === ']') cls = false; else if (c === '/' && !cls) { i++; break; }
      i++;
    }
    while (i < n && /[a-z]/.test(src[i])) i++;
  }
  function readString(q) {
    const start = i, startLine = line; i++;
    while (i < n && src[i] !== q && src[i] !== '\n') { if (src[i] === '\\') i++; i++; }
    const raw = src.slice(start + 1, i); i++;
    out.push({ text: cook(raw), line: startLine, whole: true, tpl: false });
  }
  function readTemplate() {
    i++; let buf = '', startLine = line, hadExpr = false;
    const flush = (touchEnd) => { if (buf) out.push({ text: cook(buf), line: startLine, whole: !hadExpr && !touchEnd, tpl: true, touchEnd, html: true }); buf = ''; };
    while (i < n && src[i] !== '`') {
      if (src[i] === '\\') { buf += src[i] + src[i + 1]; if (src[i + 1] === '\n') line++; i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') {
        flush(true); hadExpr = true; i += 2;
        scan(1);            // expression : on lit jusqu'à l'accolade fermante
        startLine = line;
        continue;
      }
      if (src[i] === '\n') line++;
      buf += src[i++];
    }
    flush(false); i++;
  }
  function scan(depth) {
    while (i < n) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const chunk = src.slice(i, e < 0 ? n : e + 2); line += (chunk.match(/\n/g) || []).length; i = e < 0 ? n : e + 2; continue; }
      if (c === '"' || c === "'") { readString(c); prev = 's'; continue; }
      if (c === '`') { readTemplate(); prev = 's'; continue; }
      if (c === '{') { depth++; i++; prev = '{'; continue; }
      if (c === '}') { depth--; i++; prev = '}'; if (depth === 0) return; continue; }
      if (c === '/') {
        const before = src.slice(Math.max(0, i - 12), i);
        if (/[(,=:[!&|?{};]\s*$/.test(before) || /\breturn\s*$/.test(before) || prev === '') { skipRegex(); prev = 's'; continue; }
      }
      if (!/\s/.test(c)) prev = c;
      i++;
    }
  }
  scan(1000000);
  return out;
}

/* Extrait les textes d'un fragment HTML (ou d'un texte simple). */
function pieces(item) {
  const s = item.text, res = [];
  const attrRe = /\b(?:placeholder|title|aria-label|alt)="([^"<>]*)"/g;
  let m;
  const hasTag = /<[a-zA-Z/!]|>/.test(s);
  if (!hasTag) { res.push({ t: s, whole: item.whole }); return res; }
  while ((m = attrRe.exec(s))) res.push({ t: m[1], whole: true });
  // retire les balises complètes, la fin ouverte d'une balise et le début d'une balise commencée avant
  let body = s.replace(/<[^<>]*>/g, '\u0000').replace(/<[^<>]*$/, '\u0000').replace(/^[^<>\u0000]*>/, '\u0000');
  body.split('\u0000').forEach((part) => res.push({ t: part, whole: false }));
  return res;
}

const STOP = new Set('le la les de du des un une et ou à en pour par sur dans avec sans est sont ce cette ces votre vos nous vous aucun aucune au aux que qui ne pas plus tous toutes chaque déjà ou où si se sa son ses leur leurs il elle ils elles mais donc car'.split(' '));
const DENY = new Set('Escape Enter Tab English Français F January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday Jan Feb Mar Apr Jun Jul Aug Sep Oct Nov Dec Mon Tue Wed Thu Fri Sat Sun'.split(' '));
function looksFrench(t) {
  if (DENY.has(t)) return false;
  if (!/\p{L}/u.test(t) || t.length < 2 || t.length > 600) return false;
  if (/[{}]|=>|\bfunction\b|\bvar\(|\bpx\b|;\s*$|^\s*[.#\[]|\$\{|\\n|^[A-Za-z]+\(.*\)$/.test(t)) return false;
  if (/^(https?:|\/|#|data:|M\d)/.test(t) || /^[a-z0-9_.\/#:@=*\[\]-]+$/.test(t)) return false;          // identifiants, URL, chemins, classes
  if (/^[a-z]+(?:[-_.][a-z0-9]+)+( [a-z]+(?:[-_.][a-z0-9]+)+)*$/.test(t)) return false;                    // classes CSS
  if (/^[A-Z0-9 _.\/-]+$/.test(t) && !/ /.test(t)) return t.length > 3 && false;
  const words = t.split(/\s+/);
  if (/[àâçéèêëîïôûùüÿœÀÉÈÊ]/.test(t)) return true;
  if (words.length >= 2 && words.some((w) => STOP.has(w.toLowerCase().replace(/[^\p{L}’']/gu, '')))) return true;
  if (words.length >= 2 && /^[A-Z]/.test(t) && !/[=<>_]/.test(t)) return true;
  if (words.length === 1 && /^[A-Z][a-z]{3,}$/.test(t)) return true;
  return false;
}

function scanSource(src) {
  const out = [];
  tokenise(src).forEach((tok) => {
    pieces(tok).forEach((p) => {
      let t = decode(p.t);
      const whole = p.whole && !(tok.tpl && (tok.touchEnd || /^\s|\s$/.test(t)));
      const frag = /^\s|\s$|[(:;,\-–—«]$/.test(t) && !/[.?!»)]$/.test(t.trim());
      t = t.replace(/\s+/g, ' ').trim();
      if (!t || !looksFrench(t)) return;
      out.push({ text: t, line: tok.line, whole: whole && !frag });
    });
  });
  return out;
}

module.exports = { scanSource, looksFrench, decode };
