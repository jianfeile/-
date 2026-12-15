/* Exploration partagée par tools/i18n-harvest.js et tools/i18n-check.js : visite chaque écran (listes et fiches),
   ouvre onglets et segments, fenêtres de saisie (boutons d'action), documents imprimables, puis appelle onSnap pour chaque état.
   La persistance locale de la base est neutralisée : chaque chargement repart du jeu de données d'origine (déterministe). */
const { chromium } = require('playwright');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const URL0 = 'file://' + path.join(ROOT, 'index.html');
const DIST_URL = 'file://' + path.join(ROOT, 'dist', 'index.html');
const TABLE = { opportunite: 'opportunities', compte: 'companies', contact: 'people', programme: 'programmes', session: 'sessions', dossier: 'enrolments', document: 'documents', emargement: 'seances', evaluation: 'evalForms', facture: 'invoices', formateur: 'trainers' };
const DESK = { width: 1366, height: 850 }, MOB = { width: 390, height: 844 };

async function newContext(browser, lang, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || DESK, deviceScaleFactor: 1, locale: lang === 'zh' ? 'zh-CN' : lang === 'en' ? 'en-GB' : 'fr-FR' });
  await ctx.addInitScript((l) => {
    try {
      if (l !== 'fr') localStorage.setItem('trame.lang', l); else localStorage.removeItem('trame.lang');
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === 'trame-demo-v1') return; return set.call(this, k, v); };
    } catch (e) { /* ignoré */ }
  }, lang);
  await ctx.addInitScript({ path: path.join(__dirname, 'page-lib.js') });
  return ctx;
}

function attach(page, errs) {
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && !/Failed to load resource/.test(t)) errs.push('console: ' + t.slice(0, 240));
    if (m.type() === 'warning' && /Action sans gestionnaire/.test(t)) errs.push('warn: ' + t);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => s.replace(/[^A-Za-z0-9-]+/g, '_');

/* opts : { lang, routes: [filtre], shots: dossier|null, concurrency, onSnap(snap), onError(msg, where), log(msg) }
   snap : { route, label, state, page, forceSocle } — appelle onSnap en fournissant la page (pour evaluate). */
async function crawl(opts) {
  const URL = opts.dist ? DIST_URL : URL0;   // --dist : vérifie dist/index.html (fichier unique)
  const log = opts.log || (() => {});
  const browser = await chromium.launch();
  const lang = opts.lang || 'fr';
  const errsAll = [];
  const filter = opts.routes && opts.routes.length ? new Set(opts.routes) : null;

  const boot = await newContext(browser, lang);
  const bp = await boot.newPage();
  await bp.goto(URL); await bp.waitForTimeout(500);
  let plan = await bp.evaluate((T) => window.__c.plan(T), TABLE);
  await boot.close();
  if (filter) plan = plan.filter((p) => filter.has(p.name));

  const jobs = plan.map((p) => ({ kind: 'route', item: p }));
  if (!filter) jobs.unshift({ kind: 'shell' }, { kind: 'docs' });
  else if (filter.has('documents')) jobs.push({ kind: 'docs' });

  async function withPage(fn) {
    const ctx = await newContext(browser, lang);
    const page = await ctx.newPage();
    const errs = [];
    attach(page, errs);
    try { await fn(page, errs); } finally { await ctx.close(); }
    return errs;
  }
  async function open(page, hash) {
    await page.goto(URL);
    if (hash) await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForTimeout(280);
  }
  async function snap(page, meta) {
    await opts.onSnap(Object.assign({ page }, meta));
  }
  async function closeModal(page) {
    for (let i = 0; i < 3; i++) {
      const st = await page.evaluate(() => window.__c.snapState());
      if (!st.modal) return;
      await page.keyboard.press('Escape'); await page.waitForTimeout(80);
    }
    await page.evaluate(() => TR.ui.closeModal());
  }
  async function clickCtrl(page, c) {
    const sel = '[data-action="vs"][data-page="' + c.page + '"][data-key="' + c.key + '"][data-value="' + String(c.value).replace(/"/g, '\\"') + '"]';
    await page.locator(sel).first().click({ timeout: 2500 });
    await page.waitForTimeout(110);
  }

  async function runRoute(page, errs, item) {
    const hash = item.id ? item.name + '--' + item.id : item.name, label = hash;
    const tag = (state) => ({ route: item.name, label, state });
    await open(page, hash);
    await snap(page, tag('base'));
    if (opts.shots) {
      const dir = path.join(opts.shots, lang);
      require('fs').mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, slug(label) + '-desktop.png') });
      await page.setViewportSize(MOB); await page.waitForTimeout(160);
      await page.screenshot({ path: path.join(dir, slug(label) + '-390.png') });
      await page.setViewportSize(DESK); await page.waitForTimeout(120);
    }
    if (item.id === 'ZZ-INCONNU') return;
    /* Onglets et segments : exploration en largeur, états successifs. */
    const states = [{ ctrl: null, actions: await page.evaluate(() => window.__c.actions()) }];
    const done = new Set(), queue = (await page.evaluate(() => window.__c.controls())).slice();
    queue.forEach((c) => { if (c.active) done.add(c.id); });
    let guard = 0;
    while (queue.length && guard++ < 60) {
      const c = queue.shift();
      if (done.has(c.id)) continue;
      done.add(c.id);
      try { await clickCtrl(page, c); } catch (e) { continue; }
      await snap(page, tag('tab:' + c.id));
      const acts = await page.evaluate(() => window.__c.actions());
      states.push({ ctrl: c, actions: acts });
      (await page.evaluate(() => window.__c.controls())).forEach((n) => { if (!done.has(n.id) && !queue.some((q) => q.id === n.id)) queue.push(n); });
    }
    /* Boutons d'action : on les clique un à un depuis l'état où ils apparaissent ; fenêtres et notifications sont relevées. */
    const todo = [], seenA = new Set();
    states.forEach((s) => s.actions.forEach((a) => { if (!seenA.has(a)) { seenA.add(a); todo.push({ a, ctrl: s.ctrl }); } }));
    let stale = true, current = null;
    for (const t of todo) {
      if (stale || current !== (t.ctrl && t.ctrl.id)) {
        await open(page, hash);
        if (t.ctrl) { try { await clickCtrl(page, t.ctrl); } catch (e) { continue; } }
        current = t.ctrl && t.ctrl.id; stale = false;
      }
      const before = await page.evaluate(() => window.__c.snapState());
      const loc = page.locator('#view button[data-action="' + t.a + '"]:visible').first();
      try { await loc.click({ timeout: 2500 }); } catch (e) { stale = true; continue; }
      await page.waitForTimeout(170);
      const after = await page.evaluate(() => window.__c.snapState());
      if (after.modal || after.toasts > before.toasts || after.db !== before.db) await snap(page, tag('action:' + t.a));
      if (after.modal) await closeModal(page);
      if (after.db !== before.db || after.hash !== before.hash || after.toasts !== before.toasts) stale = true;
      if (page.isClosed()) break;
    }
  }

  async function runShell(page) {
    await open(page, 'cockpit');
    await page.locator('.rail__foot [data-action="demo.guide"]').click(); await page.waitForTimeout(150);
    await snap(page, { route: 'shell', label: 'shell-guide', state: 'guide', forceSocle: true });
    await closeModal(page);
    await page.locator('.rail__foot [data-action="demo.reset"]').click(); await page.waitForTimeout(150);
    await snap(page, { route: 'shell', label: 'shell-reset', state: 'reset', forceSocle: true });
    await closeModal(page);
    for (const q of ['ab', 'zzzzzz']) {
      await page.fill('#global-search', q); await page.waitForTimeout(400);
      await snap(page, { route: 'shell', label: 'shell-search-' + q, state: 'search', forceSocle: true });
    }
    for (const space of ['apprenant', 'formateur', 'entreprise', 'site']) {
      await page.evaluate((s) => { const sel = document.querySelector('select[data-input="space"]'); sel.value = s; sel.dispatchEvent(new Event('change', { bubbles: true })); }, space);
      await page.waitForTimeout(300);
      await snap(page, { route: 'shell', label: 'shell-space-' + space, state: 'space', forceSocle: true });
    }
  }

  async function runDocs(page) {
    await open(page, 'documents');
    const samples = await page.evaluate(() => window.__c.docSamples());
    for (const [kind, id] of samples) {
      const ok = await page.evaluate(([k, i]) => window.__c.openDoc(k, i), [kind, id]);
      await page.waitForTimeout(120);
      if (ok) await snap(page, { route: 'docs', label: 'docs-' + kind + '-' + id, state: kind, forceSocle: true });
      await closeModal(page);
    }
  }

  let next = 0;
  const conc = Math.max(1, opts.concurrency || 3);
  async function worker() {
    while (next < jobs.length) {
      const job = jobs[next++];
      const where = job.kind === 'route' ? (job.item.id ? job.item.name + '--' + job.item.id : job.item.name) : job.kind;
      try {
        const errs = await withPage(async (page) => {
          if (job.kind === 'route') await runRoute(page, null, job.item);
          else if (job.kind === 'shell') await runShell(page);
          else await runDocs(page);
        });
        errs.forEach((e) => errsAll.push({ where, msg: e }));
      } catch (e) {
        errsAll.push({ where, msg: 'crawl: ' + String(e && e.message || e).split('\n')[0] });
      }
      log('  ' + where);
    }
  }
  await Promise.all(Array.from({ length: conc }, worker));
  await browser.close();
  return { errors: errsAll, jobs: jobs.length };
}

module.exports = { crawl, URL: URL0, DIST_URL, ROOT, TABLE, DESK, MOB, sleep };
