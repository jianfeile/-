/* Vérification des traductions : node tools/i18n-check.js [--lang en|zh] [--routes a,b,…] [--shots dossier] [--fr]
                                                           [--limit N] [--all] [--dist] [--json fichier] [--concurrency N]
   Visite chaque écran, fiche, onglet, fenêtre et document imprimable (comme tools/i18n-harvest.js) dans la langue demandée, puis signale :
     (i)   les textes sans traduction (TR.i18n.misses), hors données (noms de la base, nombres, dates, e-mails, codes, URL) ;
     (ii)  le français résiduel visible (lettres accentuées ou mots français courants), regroupé par écran ;
     (iii) les erreurs de console.
   --shots : enregistre une capture bureau (1366 px) et une capture 390 px par écran dans <dossier>/<langue>/.
   --routes : liste d'écrans (noms de TR.routes : « session,sessions »), pour ne vérifier que son périmètre.
   --dist : vérifie le fichier unique dist/index.html au lieu de index.html.
   --fr : explore en français et vérifie seulement l'absence d'erreur de console (la couche i18n doit rester inerte).
   Code de sortie 1 s'il reste un manque, du français résiduel ou une erreur. */
const fs = require('fs');
const path = require('path');
const { crawl } = require('./i18n/crawl');

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const val = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const LIMIT = flag('--all') ? 1e9 : +val('--limit', 40);
const routes = val('--routes', '') ? val('--routes', '').split(',').map((s) => s.trim()).filter(Boolean) : [];
const langs = flag('--fr') ? ['fr'] : val('--lang', '') ? [val('--lang', '')] : ['en', 'zh'];
const shots = val('--shots', null) ? path.resolve(val('--shots', null)) : null;

async function run(lang) {
  const misses = new Map();      // clé -> { n, routes:Set }
  const resid = new Map();       // texte -> { n, routes:Set }
  const uiErrs = new Set();
  const perLabel = new Map();
  const t0 = Date.now();
  const res = await crawl({
    lang, routes, shots, dist: flag('--dist'), concurrency: +val('--concurrency', 3),
    onSnap: async (s) => {
      if (lang === 'fr') {
        const st = await s.page.evaluate(() => ({ lang: TR.i18n.lang, html: document.documentElement.lang, sw: !!document.querySelector('.lang-switch'), miss: TR.i18n.misses.size }));
        if (st.lang !== 'fr' || st.html !== 'fr') uiErrs.add('langue ou <html lang> incorrect en français (' + st.lang + ', ' + st.html + ')');
        if (st.miss) uiErrs.add('la couche i18n a enregistré des manques en français');
        if (!st.sw && s.route !== 'shell' && s.route !== 'docs') uiErrs.add('sélecteur de langue absent : ' + s.label);
        return;
      }
      const r = await s.page.evaluate(() => {
        const out = window.__c.check(), words = new Set(TR.i18n.nameWords());
        const wordOnly = (t) => !/ /.test(t) && words.has(t);
        out.misses = out.misses.filter(([k]) => !wordOnly(k.replace(/^[·\s]+|[\s:,]+$/g, '')));
        out.resid = out.resid.filter((x) => { const bits = x.t.split(' ').filter((w) => !words.has(w.replace(/[.,;:()«»、，；：（）]/g, ''))); return window.__c.hasResidue(bits.join(' ')); });
        out.ui = { sw: !!document.querySelector('.lang-switch'), html: document.documentElement.lang, lang: TR.i18n.lang };
        return out;
      });
      if (r.ui.lang !== lang) uiErrs.add('TR.i18n.lang = ' + r.ui.lang);
      const want = { en: 'en', zh: 'zh-Hans' }[lang];
      if (r.ui.html !== want) uiErrs.add('<html lang> = ' + r.ui.html + ' (attendu ' + want + ')');
      if (!r.ui.sw && s.route !== 'docs') uiErrs.add('sélecteur de langue absent : ' + s.label);
      const key = s.label;
      const prev = perLabel.get(key) || new Map();
      r.misses.forEach(([k, n]) => { prev.set(k, Math.max(prev.get(k) || 0, n)); });
      perLabel.set(key, prev);
      r.misses.forEach(([k]) => { const e = misses.get(k) || { n: 0, routes: new Set() }; e.routes.add(s.route); misses.set(k, e); });
      r.resid.forEach((x) => { const e = resid.get(x.t) || { n: 0, routes: new Set() }; e.n++; e.routes.add(s.route); resid.set(x.t, e); });
    }
  });
  perLabel.forEach((m) => m.forEach((n, k) => { misses.get(k).n += n; }));
  const dur = Math.round((Date.now() - t0) / 1000);
  return { lang, misses, resid, errors: res.errors, uiErrs: Array.from(uiErrs), dur, jobs: res.jobs };
}

(async () => {
  let bad = false;
  const report = {};
  for (const lang of langs) {
    console.log('\n=== ' + lang + (routes.length ? ' · écrans : ' + routes.join(',') : '') + ' ===');
    const r = await run(lang);
    const occ = Array.from(r.misses.values()).reduce((a, e) => a + e.n, 0);
    console.log(r.jobs + ' parcours en ' + r.dur + ' s');
    if (lang !== 'fr') {
      console.log('(i) Textes sans traduction : ' + r.misses.size + ' clés distinctes (' + occ + ' occurrences)');
      Array.from(r.misses.entries()).sort((a, b) => b[1].n - a[1].n).slice(0, LIMIT).forEach(([k, e]) => console.log('   ' + String(e.n).padStart(5) + '  ' + JSON.stringify(k) + '  [' + Array.from(e.routes).slice(0, 4).join(', ') + (e.routes.size > 4 ? ', …' : '') + ']'));
      if (r.misses.size > LIMIT) console.log('   … ' + (r.misses.size - LIMIT) + ' autres (--all ou --json)');
      const byRoute = new Map();
      r.resid.forEach((e, t) => e.routes.forEach((rt) => { const l = byRoute.get(rt) || []; l.push([t, e.n]); byRoute.set(rt, l); }));
      console.log('(ii) Français résiduel visible : ' + r.resid.size + ' textes distincts sur ' + byRoute.size + ' écrans');
      Array.from(byRoute.entries()).sort((a, b) => b[1].length - a[1].length).forEach(([rt, l]) => {
        console.log('   ' + rt + ' (' + l.length + ')');
        l.sort((a, b) => b[1] - a[1]).slice(0, Math.min(5, LIMIT)).forEach(([t, n]) => console.log('      ' + String(n).padStart(3) + '  ' + JSON.stringify(t.length > 110 ? t.slice(0, 110) + '…' : t)));
      });
    }
    console.log((lang === 'fr' ? '' : '(iii) ') + 'Erreurs de console : ' + r.errors.length);
    r.errors.slice(0, 15).forEach((e) => console.log('   ' + e.where + ' : ' + e.msg));
    if (r.uiErrs.length) { console.log('Interface : ' + r.uiErrs.length + ' anomalie(s)'); r.uiErrs.slice(0, 10).forEach((e) => console.log('   ' + e)); }
    report[lang] = { misses: Object.fromEntries(Array.from(r.misses.entries()).map(([k, e]) => [k, { n: e.n, routes: Array.from(e.routes) }])), residue: Object.fromEntries(Array.from(r.resid.entries()).map(([k, e]) => [k, { n: e.n, routes: Array.from(e.routes) }])), errors: r.errors, ui: r.uiErrs };
    if (r.misses.size || r.resid.size || r.errors.length || r.uiErrs.length) bad = true;
  }
  if (val('--json', null)) fs.writeFileSync(val('--json', null), JSON.stringify(report, null, 1));
  console.log(bad ? '\nÉCHEC : il reste des manques, du français résiduel ou des erreurs.' : '\nOK : aucune anomalie.');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
