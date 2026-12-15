/* Parcours de bout en bout (Playwright) : node tools/e2e.js
   Charge index.html dans un contexte neuf, visite tous les écrans à deux largeurs, déroule le parcours de démonstration
   et vérifie le fichier unique dist/index.html. Affiche PASS / FAIL, un total, et sort en erreur au moindre échec. */
const { chromium } = require('playwright');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const URL = 'file://' + path.join(ROOT, 'index.html');
const DIST = 'file://' + path.join(ROOT, 'dist', 'index.html');
const DESK = { width: 1366, height: 850 }, MOB = { width: 390, height: 844 };

let total = 0, failed = 0;
function ok(cond, label, extra) {
  total++;
  if (cond) { console.log('PASS ' + label); return true; }
  failed++; console.log('FAIL ' + label + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''));
  return false;
}

/* Table de TR.db pour chaque écran de détail. */
const TABLE = { opportunite: 'opportunities', compte: 'companies', contact: 'people', programme: 'programmes', session: 'sessions', dossier: 'enrolments', document: 'documents', emargement: 'seances', evaluation: 'evalForms', facture: 'invoices', formateur: 'trainers' };
const CORE_ACTIONS = ['nav', 'vs', 'modal.close', 'modal.confirm', 'modal.backdrop', 'search.pick', 'space.set'];
const CORE_INPUTS = ['vs', 'space', 'ctx.site', 'ctx.role'];

function watch(page, errs) {
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' && !/Failed to load resource/.test(t)) errs.push('console: ' + t.slice(0, 240));
    if (m.type() === 'warning' && /Action sans gestionnaire/.test(t)) errs.push('warn: ' + t);
  });
}

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  const newPage = async (viewport, url) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'fr-FR' });
    const page = await ctx.newPage();
    watch(page, errs);
    await page.goto(url || URL);
    await page.waitForTimeout(500);
    return { ctx, page };
  };
  const take = () => errs.splice(0, errs.length);

  /* ===== a + b. Tous les écrans, deux largeurs ===== */
  console.log('# a/b. Écrans, débordement, actions, liens');
  const first = await newPage(DESK);
  const plan = await first.page.evaluate((TABLE) => {
    const out = [];
    Object.values(TR.routes).forEach((r) => {
      if (!r.parent) { out.push({ name: r.name, id: null }); return; }
      const t = TABLE[r.name];
      const rec = t && TR.all(t)[0];
      out.push({ name: r.name, id: rec ? rec.id : 'REEL-MANQUANT', table: t });
      out.push({ name: r.name, id: 'ZZ-INCONNU', unknown: true });
    });
    return { list: out, handlers: { actions: Object.keys(TR.handlers.actions), submits: Object.keys(TR.handlers.submits), inputs: Object.keys(TR.handlers.inputs) }, routes: Object.keys(TR.routes) };
  }, TABLE);
  await first.ctx.close();
  ok(plan.list.length >= 30, 'routes inventoriées : ' + plan.list.length);
  plan.list.forEach((p) => { if (p.id === 'REEL-MANQUANT') ok(false, 'identifiant réel pour ' + p.name); });
  const knownA = new Set(plan.handlers.actions.concat(CORE_ACTIONS)), knownS = new Set(plan.handlers.submits), knownI = new Set(plan.handlers.inputs.concat(CORE_INPUTS));
  const seenActions = new Set(), badActions = new Set(), badLinks = new Set();

  for (const vp of [DESK, MOB]) {
    const { ctx, page } = await newPage(vp);
    take();
    for (const p of plan.list) {
      if (p.id === 'REEL-MANQUANT') continue;
      const hash = p.id ? p.name + '--' + p.id : p.name, label = hash + ' @' + vp.width;
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(160);
      const r = await page.evaluate(() => {
        const v = document.getElementById('view');
        const acts = Array.from(document.querySelectorAll('[data-action]')).map((e) => e.dataset.action);
        const subs = Array.from(document.querySelectorAll('[data-submit]')).map((e) => e.dataset.submit);
        const inps = Array.from(document.querySelectorAll('[data-input]')).map((e) => e.dataset.input);
        const drops = Array.from(document.querySelectorAll('[data-drop]')).map((e) => e.dataset.drop);
        const links = Array.from(document.querySelectorAll('a[href^="#"]')).map((a) => a.getAttribute('href'));
        return {
          len: v.innerText.trim().length, html: v.innerHTML.length, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
          crash: /Cet écran a rencontré une erreur/.test(v.innerText), acts, subs, inps, drops, links, hash: location.hash,
          empty: !!v.querySelector('.empty'), text: v.innerText.slice(0, 80)
        };
      });
      const e = take();
      ok(e.length === 0, 'aucune erreur : ' + label, e);
      ok(!r.crash && r.len > 20, 'contenu affiché : ' + label, r.text);
      ok(r.sw <= r.cw, 'pas de débordement horizontal : ' + label, r.sw + ' > ' + r.cw);
      if (p.unknown) ok(r.empty && !r.crash, 'identifiant inconnu : état vide : ' + label, r.text);
      if (vp === DESK) {
        r.acts.forEach((a) => { seenActions.add(a); if (!knownA.has(a)) badActions.add(a + ' (' + label + ')'); });
        r.drops.forEach((a) => { if (!knownA.has(a)) badActions.add('drop ' + a + ' (' + label + ')'); });
        r.subs.forEach((a) => { if (!knownS.has(a)) badActions.add('submit ' + a + ' (' + label + ')'); });
        r.inps.forEach((a) => { if (!knownI.has(a)) badActions.add('input ' + a + ' (' + label + ')'); });
        r.links.forEach((l) => {
          const m = /^#([a-z0-9-]*?)(?:--([A-Za-z0-9-]+))?$/.exec(l);
          if (l === '#') return;
          if (!m || !plan.routes.includes(m[1])) badLinks.add(l + ' (' + label + ')');
        });
      }
    }
    await ctx.close();
  }
  ok(badActions.size === 0, 'chaque data-action / data-submit / data-input / data-drop a un gestionnaire (' + seenActions.size + ' actions distinctes)', Array.from(badActions));
  ok(badLinks.size === 0, 'chaque lien interne pointe vers un écran enregistré', Array.from(badLinks));

  /* ===== c. Parcours de démonstration ===== */
  console.log('# c. Parcours de démonstration');
  {
    const { ctx, page } = await newPage(DESK);
    take();
    const ev = (f, a) => page.evaluate(f, a);
    const wait = (ms) => page.waitForTimeout(ms || 220);
    const go = async (h) => { await ev((h) => { location.hash = h; }, h); await wait(300); };
    const noErr = (label) => { const e = take(); ok(e.length === 0, 'aucune erreur : ' + label, e); };
    const count = (t) => ev((t) => TR.all(t).length, t);

    // Fenêtre du parcours
    await page.click('[data-action="demo.guide"]'); await wait();
    ok(await page.locator('.modal [data-action="demo.step"]').count() === 9, 'parcours : neuf étapes listées');
    await page.locator('.modal [data-action="demo.step"]').first().click(); await wait(300);
    ok(await ev(() => location.hash) === '#site-web', 'parcours : étape 1 ouvre le site web');

    // 1. Site web : le formulaire crée une opportunité
    const opp0 = await count('opportunities'), ppl0 = await count('people'), mail0 = await count('outbox'), ev0 = await count('events');
    await page.fill('#site-form input[name="firstName"]', 'Camille'); await page.fill('#site-form input[name="lastName"]', 'Essai');
    await page.fill('#site-form input[name="email"]', 'camille.essai@demo-e2e.example');
    await page.fill('#site-form input[name="phone"]', '06 00 00 00 00');
    await page.locator('#site-form button[type="submit"]').click(); await wait(400);
    const leadId = await ev(() => { const o = TR.all('opportunities'); return o[o.length - 1].id; });
    ok(await count('opportunities') === opp0 + 1, 'site web : une opportunité est créée', leadId);
    ok(await count('people') === ppl0 + 1 && await count('outbox') > mail0 && await count('events') > ev0, 'site web : contact, accusé de réception et fil');
    ok(/enregistrée/.test(await ev(() => document.getElementById('view').innerText)), 'site web : message de remerciement');
    const lead = await ev((id) => JSON.parse(JSON.stringify(TR.get('opportunities', id))), leadId);
    ok(lead.stage === 'nouveau' && !!lead.ownerId, 'site web : étape « nouveau », conseiller attribué', [lead.stage, lead.ownerId]);
    noErr('site web');

    // 2. Pipeline : glisser la carte jusqu'à « Gagné » (par étapes)
    await ev(() => TR.ops.ctx.set({ space: 'bo' })); await go('pipeline');
    const drag = async (fromSel, toSel) => {
      await ev(([f, t]) => { // carte et cible dans la fenêtre : défilement horizontal du tableau, vertical de la page
        const k = document.querySelector('.kanban'), A = document.querySelector(f), B = document.querySelector(t);
        if (k && B) { const kr = k.getBoundingClientRect(), br = B.getBoundingClientRect(); if (br.right > kr.right) k.scrollLeft += br.right - kr.right + 8; if (br.left < kr.left) k.scrollLeft -= kr.left - br.left + 8; }
        const r = A.getBoundingClientRect(); window.scrollTo(0, Math.max(0, window.scrollY + r.top - 200));
      }, [fromSel, toSel]);
      await wait(80);
      const a = await page.locator(fromSel).first().boundingBox(), b = await page.locator(toSel).first().boundingBox();
      const ty = Math.max(b.y + 20, Math.min(b.y + b.height - 6, a.y + 40, 800));
      await page.mouse.move(a.x + a.width / 2, a.y + 10); await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2 + 6, a.y + 16, { steps: 4 });
      await page.mouse.move(b.x + b.width / 2, ty, { steps: 14 });
      await wait(60); await page.mouse.up(); await wait(350);
    };
    ok(await page.locator('.kanban [data-drag="opp"][data-id="' + leadId + '"]').count() === 1, 'pipeline : la carte est dans la colonne Nouveau');
    await drag('.kanban [data-drag="opp"][data-id="' + leadId + '"]', '.kanban__col[data-stage="qualifie"]');
    ok(await ev((id) => TR.get('opportunities', id).stage, leadId) === 'qualifie', 'pipeline : glisser vers Qualifié');
    await drag('.kanban [data-drag="opp"][data-id="' + leadId + '"]', '.kanban__col[data-stage="proposition"]');
    ok(await ev((id) => TR.get('opportunities', id).stage, leadId) === 'proposition', 'pipeline : glisser vers Proposition');
    ok(await ev((id) => TR.count('quotes', (q) => q.opportunityId === id), leadId) === 1, 'pipeline : un devis est généré');
    const enr0 = await count('enrolments');
    await drag('.kanban [data-drag="opp"][data-id="' + leadId + '"]', '.kanban__col[data-stage="gagne"]');
    ok(await page.locator('.modal form[data-submit="opp.win"]').count() === 1, 'pipeline : « Gagné » ouvre le choix de session');
    await page.locator('.modal form[data-submit="opp.win"] button[type="submit"]').click(); await wait(500);
    ok(await ev((id) => TR.get('opportunities', id).stage, leadId) === 'gagne', 'pipeline : opportunité gagnée');
    ok(await count('enrolments') === enr0 + 1, 'pipeline : une inscription est créée');
    const enrId = await ev(() => { const e = TR.all('enrolments'); return e[e.length - 1].id; });
    noErr('pipeline');

    // 3. Dossier : pièces, admission, signature, validation
    await go('dossier--' + enrId);
    ok(await page.locator('.view h1').count() === 1, 'dossier : écran affiché ' + enrId);
    const miss = await ev((id) => { const e = TR.get('enrolments', id); return TR.rules.dossier(e, TR.get('programmes', e.programmeId)).missing.filter((x) => x.id !== 'convention').map((x) => x.id); }, enrId);
    for (const m of miss) { await page.locator('#ins-pc-' + m).check(); await wait(200); }
    ok(await ev((id) => { const e = TR.get('enrolments', id); return TR.rules.dossier(e, TR.get('programmes', e.programmeId)).missing.filter((x) => x.id !== 'convention').length; }, enrId) === 0, 'dossier : pièces cochées (' + miss.length + ')');
    if (await page.locator('form[data-submit="ins.admission"]').count()) { // programme sélectif : décision d'admission
      await page.fill('form[data-submit="ins.admission"] textarea[name="note"]', 'Parcours cohérent avec les prérequis.');
      await page.locator('form[data-submit="ins.admission"] button[type="submit"]').click(); await wait(400);
    } else if (await page.locator('[data-action="ins.admit"]').count()) { await page.locator('[data-action="ins.admit"]').first().click(); await wait(300); }
    ok(await ev((id) => TR.get('enrolments', id).status, enrId) === 'admis', 'dossier : admission', await ev((id) => TR.get('enrolments', id).status, enrId));
    const sg = page.locator('.ins-doc [data-action="doc.sign"]');
    ok(await sg.count() > 0, 'dossier : la convention attend sa signature');
    await sg.first().click(); await wait(300);
    if (await page.locator('.modal button:has-text("Signer")').count()) { await page.locator('.modal button:has-text("Signer")').first().click(); await wait(500); }
    let st = await ev((id) => TR.get('enrolments', id).status, enrId);
    if (st === 'admis') { // exemplaire papier : validation manuelle
      await page.locator('#ins-pc-convention').check(); await wait(200);
      await page.locator('.ins-actions [data-action="ins.validate"]').first().click(); await wait(300);
      await page.locator('.modal [data-action="ins.validate.confirm"]').click(); await wait(500);
      st = await ev((id) => TR.get('enrolments', id).status, enrId);
    }
    ok(st === 'inscrit' || st === 'en_formation', 'dossier : inscription validée', st);
    ok(await ev((id) => { const e = TR.get('enrolments', id); return !!e.validatedAt && !!TR.get('people', e.personId).m365; }, enrId), 'dossier : validation, compte créé par l’automatisation');
    noErr('dossier');

    // 4. Automatisations : exécutions en direct
    await go('automatisations');
    const live = await ev(() => TR.count('automationRuns', (r) => r.live));
    ok(live > 0, 'automatisations : exécutions en direct (' + live + ')');
    ok(await ev((id) => { const n = TR.sel.name('people', TR.get('enrolments', id).personId); return TR.count('automationRuns', (r) => r.live && (r.subject || '').indexOf(n) !== -1); }, enrId) > 0, 'automatisations : une exécution porte sur le nouveau dossier');
    ok(await page.locator('.view table tbody tr, .view .list__item').count() > 3, 'automatisations : journal affiché');
    noErr('automatisations');

    // 5. Planning : déplacer une séance (glisser-déposer)
    await go('planning');
    const moved = await (async () => {
      const cands = await ev(() => Array.from(document.querySelectorAll('.pl-event[draggable="true"]')).slice(0, 12).map((e) => e.dataset.id));
      for (const id of cands) {
        const before = await ev((i) => { const s = TR.get('seances', i); return s.date + s.slot + s.roomId; }, id);
        const targets = await ev((i) => {
          const ev = document.querySelector('.pl-event[data-id="' + i + '"]'), cell = ev.closest('.pl-cell');
          return Array.from(document.querySelectorAll('.pl-cell')).filter((c) => c !== cell && !c.querySelector('.pl-event')).slice(0, 25).map((c) => '.pl-cell[data-row="' + c.dataset.row + '"][data-date="' + c.dataset.date + '"][data-slot="' + c.dataset.slot + '"]');
        }, id);
        for (const t of targets) {
          await drag('.pl-event[data-id="' + id + '"]', t);
          if (await ev((i) => { const s = TR.get('seances', i); return s.date + s.slot + s.roomId; }, id) !== before) return id;
          await ev(() => { document.getElementById('toast-host').innerHTML = ''; });
        }
      }
      return null;
    })();
    ok(!!moved, 'planning : une séance est déplacée par glisser-déposer', moved);
    if (moved) ok(await ev((i) => TR.all('events').some((e) => e.seanceId === i), moved), 'planning : le déplacement est tracé dans le fil');
    noErr('planning');

    // 6. Émargement : rouvrir une séance passée et signer
    const past = await ev(() => { const T = TR.d.today(); const s = TR.all('seances').filter((x) => x.date < T && x.closed && x.roomId !== 'VISIO' && TR.sel.roster(x).length >= 3 && TR.sel.roster(x).some((e) => { const a = TR.get('attendance', x.id + ':' + e.id); return !(a && a.signedAt); })).sort((a, b) => b.date.localeCompare(a.date))[0]; return s.id; });
    await go('emargement--' + past);
    await page.locator('[data-action="pr.reopen"]').first().click(); await wait(300);
    ok(await ev((i) => TR.get('seances', i).closed === false, past), 'émargement : feuille rouverte ' + past);
    const learner = await page.locator('#pr-who').inputValue();
    const pad = await page.locator('#pr-pad').boundingBox();
    await page.mouse.move(pad.x + 20, pad.y + 40); await page.mouse.down();
    await page.mouse.move(pad.x + 80, pad.y + 80, { steps: 8 }); await page.mouse.move(pad.x + 150, pad.y + 50, { steps: 8 }); await page.mouse.up();
    await page.locator('button:has-text("Signer ma présence")').click(); await wait(400);
    const a = await ev(([s, e]) => { const x = TR.get('attendance', s + ':' + e); return x && { status: x.status, sig: !!x.signature }; }, [past, learner]);
    ok(a && (a.status === 'present' || a.status === 'retard') && a.sig, 'émargement : la signature est enregistrée', a);
    await page.locator('button:has-text("Clôturer la feuille")').click(); await wait(300);
    await page.locator('.modal [data-action="modal.confirm"]').click(); await wait(400);
    ok(await ev((i) => TR.get('seances', i).closed === true, past), 'émargement : feuille clôturée');
    noErr('émargement');

    // 7. Facturation : émettre une facture
    await go('facturation');
    const iss0 = await ev(() => TR.count('invoices', (i) => i.status === 'emise')), prev0 = await ev(() => TR.count('invoices', (i) => i.status === 'prevue'));
    const boxes = await page.$$eval('input[data-input="fa.sel"]', (e) => e.slice(0, 2).map((x) => x.dataset.id));
    ok(boxes.length === 2, 'facturation : échéances à émettre proposées');
    for (const id of boxes) await page.click('input[data-id="' + id + '"]');
    await page.click('[data-action="fa.issue.sel"]'); await wait(400);
    ok(await ev(() => TR.count('invoices', (i) => i.status === 'emise')) === iss0 + 2 && await ev(() => TR.count('invoices', (i) => i.status === 'prevue')) === prev0 - 2, 'facturation : deux factures émises');
    noErr('facturation');

    // 8. Qualité et cockpit
    await go('qualite');
    ok(await page.locator('.view h1').count() === 1 && (await ev(() => document.getElementById('view').innerText.length)) > 400, 'qualité : indicateurs affichés');
    ok(await page.locator('.kpi, .ql-ind, .card').count() > 5, 'qualité : cartes et indicateurs');
    noErr('qualité');
    await go('cockpit');
    ok(await page.locator('.kpi').count() >= 4, 'cockpit : indicateurs affichés (' + await page.locator('.kpi').count() + ')');
    ok(/€/.test(await ev(() => document.getElementById('view').innerText)), 'cockpit : montants en euros');

    // Périmètre Abidjan : F CFA
    await page.selectOption('#scope-site', 'ABJ'); await wait(400);
    ok(/F\s?CFA/.test(await ev(() => document.getElementById('view').innerText)), 'périmètre Abidjan : F CFA sur le cockpit');
    await go('facturation');
    ok(/F\s?CFA/.test(await ev(() => document.getElementById('view').innerText)), 'périmètre Abidjan : F CFA sur la facturation');
    await page.selectOption('#scope-site', 'all'); await wait(400);
    ok(await ev(() => TR.db.ctx.siteId) === 'all', 'périmètre : retour à « Tous les sites »');
    await go('cockpit');
    ok(/€/.test(await ev(() => document.getElementById('view').innerText)), 'cockpit : euros de nouveau');
    noErr('périmètre et cockpit');
    await ctx.close();
  }

  /* ===== d. Portails à 390 px ===== */
  console.log('# d. Portails');
  {
    const { ctx, page } = await newPage(MOB);
    take();
    for (const r of ['espace-apprenant', 'espace-entreprise', 'espace-formateur']) {
      await page.evaluate((h) => { location.hash = h; }, r); await page.waitForTimeout(500);
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, len: document.getElementById('view').innerText.length, crash: /Cet écran a rencontré/.test(document.getElementById('view').innerText) }));
      const e = take();
      ok(e.length === 0 && !m.crash && m.len > 100, 'portail ' + r + ' : affiché sans erreur', e.concat(String(m.len)));
      ok(m.sw <= m.cw, 'portail ' + r + ' : pas de débordement à 390 px', m.sw + ' > ' + m.cw);
    }
    await ctx.close();
  }

  /* ===== e. Fichier unique dist/index.html ===== */
  console.log('# e. Fichier unique');
  try { execFileSync('node', [path.join(__dirname, 'build.js')], { cwd: ROOT, stdio: 'pipe' }); ok(true, 'node tools/build.js'); } catch (e) { ok(false, 'node tools/build.js', String(e.message).slice(0, 200)); }
  for (const mode of ['normal', 'stockage refusé']) {
    const ctx = await browser.newContext({ viewport: DESK });
    if (mode !== 'normal') await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError: accès refusé'); } }); });
    const page = await ctx.newPage(); watch(page, errs); take();
    await page.goto(DIST); await page.waitForTimeout(800);
    const m = await page.evaluate(() => ({ kpi: document.querySelectorAll('.kpi').length, title: (document.querySelector('.view h1') || {}).innerText, db: !!window.TR && !!TR.db }));
    const e = take();
    ok(e.length === 0, 'dist (' + mode + ') : aucune erreur', e);
    ok(m.db && m.kpi >= 4, 'dist (' + mode + ') : le pilotage s’affiche', m);
    if (mode !== 'normal') { // une action reste possible sans stockage
      await page.evaluate(() => { location.hash = 'pipeline'; }); await page.waitForTimeout(300);
      ok(await page.locator('.kanban').count() === 1 && take().length === 0, 'dist (' + mode + ') : navigation possible');
    }
    await ctx.close();
  }

  await browser.close();
  console.log('\n' + (total - failed) + ' / ' + total + ' contrôles réussis' + (failed ? ' — ' + failed + ' ÉCHEC(S)' : ''));
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL exception — ' + (e && e.stack || e)); process.exit(1); });
