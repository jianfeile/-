/* Collecte des textes à traduire : node tools/i18n-harvest.js [--static-only] [--concurrency N]
   (a) analyse statique de index.html, js/core/*.js, js/modules/*.js ;
   (b) exploration dynamique en français de chaque écran, onglet, fenêtre et document imprimable (voir tools/i18n/crawl.js).
   Écrit tools/i18n/catalog.json et tools/i18n/parts/{socle,groupe-a,groupe-b,groupe-c}.json.
   Une clé est un texte français normalisé dont les nombres, dates, montants, codes et noms propres sont remplacés par {0}, {1}…
   ou une feuille de texte découpée sur « · », « — », « – », « | », « : », « , », « ( » (comme le fait i18n.js à l'exécution). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { scanSource } = require('./i18n/scan');
const { crawl, ROOT } = require('./i18n/crawl');

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const val = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const OUT = path.join(ROOT, 'tools', 'i18n');

/* ---------- i18n.js + util.js dans un contexte neutre, pour calculer les mêmes clés que le navigateur ---------- */
const sandbox = { console, Intl, localStorage: { getItem: () => null, setItem() {} }, location: { search: '' } };
sandbox.window = sandbox;
vm.createContext(sandbox);
['js/core/i18n.js', 'js/i18n/glossaire.js', 'js/core/util.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f }));
const I = sandbox.TR.i18n;
const keysOf = (text) => I.leafKeys(text);

const GROUP = {
  cockpit: 'groupe-a', crm: 'groupe-a', catalogue: 'groupe-a', inscriptions: 'groupe-a',
  planning: 'groupe-b', presences: 'groupe-b', documents: 'groupe-b', facturation: 'groupe-b', formateurs: 'groupe-b',
  qualite: 'groupe-c', portails: 'groupe-c', plateforme: 'groupe-c'
};

(async () => {
  const entries = new Map();   // clé -> { sources:Set, count, routes:Set, regions:Set, dyn, seed, forceSocle, whole }
  const get = (k) => { let e = entries.get(k); if (!e) entries.set(k, (e = { key: k, sources: new Set(), count: 0, routes: new Set(), regions: new Set(), dyn: 0, seed: false, forceSocle: false, whole: false })); return e; };

  /* ---------- (a) statique ---------- */
  const files = ['index.html'];
  ['js/core', 'js/modules'].forEach((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.js')).sort().forEach((f) => { if (f !== 'i18n.js') files.push(d + '/' + f); }));
  const routeModule = {};            // nom d'écran -> module
  const staticTexts = [];           // pour retrouver une source approchée
  let nStatic = 0;
  files.forEach((f) => {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    let items;
    if (f.endsWith('.html')) { items = []; src.split('\n').forEach((ln, i) => scanSource('`' + ln.replace(/`/g, '') + '`').forEach((x) => items.push({ text: x.text, line: i + 1, whole: x.whole }))); }
    else {
      items = scanSource(src);
      const mod = path.basename(f, '.js');
      let m; const re = /TR\.route\('([a-z0-9-]+)'/g;
      while ((m = re.exec(src))) routeModule[m[1]] = mod;
    }
    items.forEach((x) => {
      staticTexts.push({ text: x.text, src: f + ':' + x.line });
      keysOf(x.text).forEach((k) => {
        const e = get(k);
        if (e.sources.size < 6) e.sources.add(f + ':' + x.line);
        if (x.whole) { e.count++; e.whole = true; }
        e.staticSeen = true;
      });
      nStatic++;
    });
  });
  console.log('Statique : ' + nStatic + ' textes dans ' + files.length + ' fichiers');

  /* ---------- (b) dynamique ---------- */
  let seedKeys = null, nameWords = new Set();
  if (!flag('--static-only')) {
    console.log('Exploration dynamique (français)…');
    const t0 = Date.now();
    const snaps = new Map();
    const res = await crawl({
      lang: 'fr', concurrency: +val('--concurrency', 3),
      log: () => {},
      onSnap: async (s) => {
        const items = await s.page.evaluate(() => window.__c.harvest());
        if (!seedKeys) { seedKeys = await s.page.evaluate(() => window.__c.seedKeys()); nameWords = new Set(await s.page.evaluate(() => TR.i18n.nameWords())); }
        const seen = new Set();
        items.forEach((x) => {
          const e = get(x.k);
          if (!seen.has(x.k)) { seen.add(x.k); e.dyn++; }
          e.regions.add(x.r);
          if (s.forceSocle) e.forceSocle = true;
          if (x.r === 'view' || x.r === 'modal' || x.r === 'toast') { if (!/^(shell|docs)$/.test(s.route)) e.routes.add(s.route); }
        });
      }
    });
    console.log('  ' + res.jobs + ' parcours en ' + Math.round((Date.now() - t0) / 1000) + ' s' + (res.errors.length ? ' — erreurs : ' + res.errors.length : ''));
    res.errors.slice(0, 10).forEach((e) => console.log('  ! ' + e.where + ' : ' + e.msg));
    Object.keys(seedKeys || {}).forEach((k) => { const e = get(k); e.seed = true; });
  }

  /* Un texte seulement présent dans le code (jamais vu à l'écran) doit être un texte entier ; les prénoms et noms des listes de la base ne se traduisent pas. */
  entries.forEach((e, k) => {
    if (!e.dyn && !e.seed && (!e.whole || nameWords.has(k))) entries.delete(k);
    else if (nameWords.has(k) && !/ /.test(k) && e.dyn === 0) entries.delete(k);
  });

  /* ---------- sources approchées pour les clés vues à l'exécution ---------- */
  entries.forEach((e) => {
    if (e.sources.size) return;
    const frags = e.key.split(/\{\d+\}/).map((x) => x.trim()).filter((x) => x.length >= 6).sort((a, b) => b.length - a.length);
    if (!frags.length) return;
    for (const st of staticTexts) {
      if (st.text.includes(frags[0])) { e.sources.add(st.src + ' (approx.)'); if (e.sources.size >= 3) break; }
    }
  });

  /* ---------- répartition ---------- */
  let covered = 0;
  const parts = { socle: [], 'groupe-a': [], 'groupe-b': [], 'groupe-c': [] };
  const why = { socle: {} };
  const bump = (r) => { why.socle[r] = (why.socle[r] || 0) + 1; };
  const groupOfSource = (s) => { const m = /^js\/modules\/([a-z]+)\.js/.exec(s); return m ? GROUP[m[1]] : null; };
  entries.forEach((e) => {
    const exactSources = Array.from(e.sources).filter((s) => !/approx/.test(s));
    const srcAll = Array.from(e.sources);
    const routes = Array.from(e.routes).sort();
    const rec = { key: e.key, routes, sources: srcAll, count: e.count + e.dyn };
    if (I.has('en', e.key) && I.has('zh', e.key)) { rec.glossaire = true; covered++; }
    let part = null, reason = null;
    if (exactSources.some((s) => /^js\/core\//.test(s))) reason = 'source js/core';
    else if (e.forceSocle) reason = 'coque / documents imprimables';
    else if (['rail', 'topbar', 'banner', 'toast'].some((r) => e.regions.has(r))) reason = 'menu, barre du haut, notifications';
    else if (routes.length >= 3) reason = 'vu sur 3 écrans ou plus';
    else if (e.seed) reason = 'données de démonstration';
    if (reason) { part = 'socle'; bump(reason); }
    else {
      const gs = new Set(routes.map((r) => GROUP[routeModule[r]]).filter(Boolean));
      if (gs.size === 1) part = Array.from(gs)[0];
      else if (gs.size > 1) { part = 'socle'; bump('vu dans plusieurs groupes'); }
      else {
        const sg = new Set(exactSources.map(groupOfSource).filter(Boolean));
        if (sg.size === 1) part = Array.from(sg)[0]; else if (!exactSources.length && srcAll.length) { const ag = new Set(srcAll.map((s) => groupOfSource(s)).filter(Boolean)); part = ag.size === 1 ? Array.from(ag)[0] : 'socle'; if (part === 'socle') bump('source inconnue'); } else { part = 'socle'; bump(exactSources.length ? 'plusieurs fichiers' : 'source inconnue'); }
      }
    }
    parts[part].push(rec);
  });
  Object.values(parts).forEach((l) => l.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));
  const all = [].concat(...Object.values(parts)).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  fs.mkdirSync(path.join(OUT, 'parts'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'catalog.json'), JSON.stringify(all, null, 1) + '\n');
  Object.keys(parts).forEach((p) => fs.writeFileSync(path.join(OUT, 'parts', p + '.json'), JSON.stringify(parts[p], null, 1) + '\n'));
  console.log('\nClés au total : ' + all.length);
  Object.keys(parts).forEach((p) => console.log('  ' + p.padEnd(9) + String(parts[p].length).padStart(6)));
  console.log('Déjà traduits par le glossaire (champ « glossaire »: true, à ne pas retraduire) : ' + covered);
  console.log('Raisons du socle : ' + JSON.stringify(why.socle));
  const noRoute = all.filter((r) => !r.routes.length).length;
  console.log('Clés jamais vues à l’écran (statique ou données seules) : ' + noRoute);
})().catch((e) => { console.error(e); process.exit(1); });
