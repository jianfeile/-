'use strict';
// Test bout en bout : node tools/e2e.js
// Démarre le serveur sur un port libre avec un dossier de données temporaire, pilote Chromium (Playwright).
const { spawn } = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');

const SHOTS = process.env.SHOTS_DIR || '/tmp/claude-0/s/484556370679/scratchpad/shots/emargement';
const ADMIN = 'e2e-admin-' + Math.random().toString(36).slice(2);
const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let pass = 0; let fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (detail !== undefined ? '  → ' + detail : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

let base; let server; let dataDir;
async function startServer() {
  const port = await freePort();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trame-e2e-'));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dataDir, ADMIN_TOKEN: ADMIN }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res, rej) => { server.stdout.on('data', (d) => { if (String(d).includes('écoute sur')) res(); }); server.on('exit', () => rej(new Error('serveur arrêté'))); setTimeout(() => rej(new Error('démarrage trop long')), 10000); });
  base = `http://127.0.0.1:${port}`;
}

async function api(method, p, body, token = ADMIN, extra = {}) { return apiAt(base, method, p, body, token, extra); }
async function apiAt(b, method, p, body, token = ADMIN, extra = {}) {
  const r = await fetch(b + p, { method, headers: { Authorization: 'Bearer ' + token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* texte */ }
  return { status: r.status, json, text, headers: r.headers };
}
const today = new Date().toISOString().slice(0, 10);
async function createSession(title, site, learners, slots) {
  const r = await api('POST', '/api/admin/sessions', { title, site, trainerName: 'Formateur Test', learners, slots: slots || [{ date: today, part: 'matin', start: '09:00', end: '12:30' }, { date: today, part: 'après-midi', start: '14:00', end: '17:30' }] });
  if (r.status !== 201) throw new Error('création session : ' + r.text);
  const s = r.json.session;
  const l = await api('POST', `/api/admin/sessions/${s.id}/trainer-link`, {});
  return { session: s, token: l.json.token, link: `${base}${l.json.path}` };
}

const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'fr-FR' };

async function openApp(browser, link, label) {
  const ctx = await browser.newContext(MOBILE);
  const page = await ctx.newPage();
  const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
  page.on('pageerror', (e) => console.log('  [pageerror ' + label + ']', e.message));
  await page.goto(link);
  await page.waitForSelector('[data-slot]', { timeout: 15000 });
  try { await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 8000 }); } catch {
    await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 8000 });
  }
  // laisse le précache se terminer
  await page.evaluate(async () => { const keys = await caches.keys(); for (const k of keys) { const c = await caches.open(k); await c.keys(); } });
  return { ctx, page, dialogs, cdp: await ctx.newCDPSession(page) };
}

async function draw(page, cdp) {
  const box = await page.locator('.pad canvas').boundingBox();
  const x0 = box.x + box.width * 0.15; const w = box.width * 0.7; const y0 = box.y + box.height * 0.5; const amp = box.height * 0.2;
  const pts = Array.from({ length: 28 }, (_, i) => ({ x: x0 + (w * i) / 27, y: y0 + Math.sin(i / 2.5) * amp * (1 - i / 40), id: 0 }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
  for (const p of pts.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] }); await sleep(8); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function signPerson(app, personId, shot) {
  await app.page.locator(`button[data-person="${personId}"]`).click();
  await app.page.waitForSelector('.pad canvas');
  await draw(app.page, app.cdp);
  await app.page.waitForFunction(() => !document.getElementById('padok').disabled);
  if (shot) await app.page.screenshot({ path: path.join(SHOTS, shot) });
  await app.page.locator('#padok').click();
  await app.page.waitForSelector('.pad', { state: 'detached' });
}
async function startAux(dir, env = {}) {
  const port = await freePort();
  const proc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: dir, ADMIN_TOKEN: ADMIN, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout.on('data', (d) => { out += d; }); proc.stderr.on('data', (d) => { out += d; });
  await new Promise((res, rej) => {
    const t = setInterval(() => { if (out.includes('écoute sur')) { clearInterval(t); res(); } }, 40);
    proc.on('exit', () => { clearInterval(t); rej(new Error('serveur auxiliaire arrêté : ' + out)); });
    setTimeout(() => rej(new Error('démarrage auxiliaire trop long')), 10000);
  });
  return { base: `http://127.0.0.1:${port}`, out: () => out, stop: () => new Promise((r) => { proc.removeAllListeners('exit'); proc.once('exit', r); proc.kill('SIGTERM'); }) };
}
const statusText = (page) => page.locator('#statustext').innerText();
async function waitStatus(page, re, timeout = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { const t = await statusText(page); if (re.test(t)) return t; await sleep(250); }
  return statusText(page);
}
const idbCounts = (page) => page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('trame-emargement');
  r.onerror = () => rej(r.error);
  r.onsuccess = () => {
    const d = r.result; const names = [...d.objectStoreNames]; const out = {}; let left = names.length;
    if (!left) { d.close(); res(out); return; }
    for (const n of names) { const q = d.transaction(n).objectStore(n).count(); q.onsuccess = () => { out[n] = q.result; if (!--left) { d.close(); res(out); } }; }
  };
}));
async function exportEvents(since = 0) { return (await api('GET', `/api/export/events?since=${since}`)).json; }

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await startServer();
  console.log('Serveur de test : ' + base);
  const browser = await chromium.launch();
  const XSS = '<script>alert(1)</script>';

  try {
    // ---------- Sécurité de base ----------
    console.log('\n[1] Sécurité et API d’administration');
    const noAuth = await api('GET', '/api/admin/sessions', undefined, 'mauvais');
    check('API admin refuse un mauvais jeton (401)', noAuth.status === 401);
    const home = await fetch(base + '/app/');
    const csp = home.headers.get('content-security-policy') || '';
    check('CSP présente, sans unsafe-inline', /script-src 'self'/.test(csp) && !/unsafe-inline/.test(csp), csp);
    const trav = await new Promise((res) => { const rq = http.request({ host: '127.0.0.1', port: new URL(base).port, path: '/app/../../server.js', method: 'GET' }, (r) => { r.resume(); res(r.statusCode); }); rq.end(); });
    const trav2 = await new Promise((res) => { const rq = http.request({ host: '127.0.0.1', port: new URL(base).port, path: '/%2e%2e/server.js', method: 'GET' }, (r) => { r.resume(); res(r.statusCode); }); rq.end(); });
    check('pas de traversée de répertoire', [301, 400, 403, 404].includes(trav) && [400, 403, 404].includes(trav2), `${trav}/${trav2}`);
    const bad = await api('POST', '/api/sync', { events: [] }, 'x'.repeat(32));
    check('sync refuse un jeton formateur inconnu (401)', bad.status === 401);

    // ---------- Session A ----------
    console.log('\n[2] Parcours hors connexion (un appareil)');
    const A = await createSession('Session A — essai', 'Paris', ['Alice Testeur', XSS, 'Dora "Q" O\'Neil <b>gras</b>', 'Émile Absent']);
    const big = await api('POST', '/api/sync', { events: [{ pad: 'x'.repeat(4 * 1024 * 1024) }] }, A.token);
    check('limite de taille du corps (413)', big.status === 413, big.status);
    const L = A.session.learners; const T = A.session.trainer;
    const app = await openApp(browser, A.link, 'A');
    check('service worker actif', await app.page.evaluate(() => !!navigator.serviceWorker.controller));
    await app.page.locator('[data-slot]').first().click();
    await app.page.waitForSelector('[data-person]');
    check('liste des apprenants affichée', (await app.page.locator('[data-person]').count()) === 5);
    check('nom avec <script> affiché comme texte', (await app.page.locator('.nm strong', { hasText: XSS }).count()) === 1);
    const persist = await app.page.evaluate(() => navigator.storage.persisted());
    check('avertissement de stockage si persist() refusé', persist || (await app.page.locator('.notice', { hasText: 'Stockage non garanti' }).count()) === 1);

    await app.ctx.setOffline(true);
    await app.page.reload();
    await app.page.waitForSelector('[data-slot]', { timeout: 10000 });
    check('rechargement hors connexion : application + roster présents', (await app.page.locator('[data-slot]').count()) === 2 && (await app.page.locator('h1', { hasText: 'Session A' }).count()) === 1);
    check('barre d’état « Hors connexion »', /Hors connexion — 0 signature en attente/.test(await statusText(app.page)), await statusText(app.page));
    await app.page.locator('[data-slot]').first().click();
    await app.page.waitForSelector('[data-person]');

    await signPerson(app, L[0].id, 'pad.png');
    await signPerson(app, L[1].id);
    await signPerson(app, L[2].id);
    await app.page.locator(`.lrow:has([data-person="${L[3].id}"]) [data-act="absent"]`).click();
    await app.page.locator('[data-act="absent-yes"]').click();
    await app.page.waitForSelector(`.lbtn.absent[data-person="${L[3].id}"]`);
    await signPerson(app, T.id);
    check('barre d’état : 5 signatures en attente', /Hors connexion — 5 signatures en attente/.test(await statusText(app.page)), await statusText(app.page));
    check('demi-journée clôturée affichée', (await app.page.locator('.closed').count()) === 1);
    await app.page.screenshot({ path: path.join(SHOTS, 'liste-hors-connexion.png') });
    check('aucune alerte JS (XSS)', app.dialogs.length === 0, app.dialogs.join('|'));

    await app.page.close();
    const page2 = await app.ctx.newPage();
    await page2.goto(A.link);
    await page2.waitForSelector('[data-slot]', { timeout: 10000 });
    check('nouvelle page hors connexion : file conservée (IndexedDB)', /Hors connexion — 5 signatures en attente/.test(await statusText(page2)), await statusText(page2));
    await page2.locator('[data-slot]').first().click();
    await page2.waitForSelector('[data-person]');
    check('états conservés (3 signés, 1 absent)', (await page2.locator('.lbtn.signed').count()) === 4 && (await page2.locator('.lbtn.absent').count()) === 1);
    check('aucun événement côté serveur avant la reconnexion', (await exportEvents()).events.length === 0);

    console.log('\n[3] Reconnexion et synchronisation');
    await app.ctx.setOffline(false);
    const st = await waitStatus(page2, /Tout est synchronisé/);
    check('file vidée : « Tout est synchronisé · dernière synchro hh:mm »', /Tout est synchronisé · dernière synchro \d\d:\d\d/.test(st), st);
    await page2.screenshot({ path: path.join(SHOTS, 'liste-synchronisee.png') });
    const ex = await exportEvents();
    check('le serveur a exactement les 5 événements', ex.events.length === 5, ex.events.length);
    check('événements : 4 présents/1 absent, bon rôle', ex.events.filter((e) => e.event.status === 'présent').length === 4 && ex.events.filter((e) => e.event.role === 'formateur').length === 1);
    check('événements signés hors connexion marqués', ex.events.every((e) => e.event.offline === true));
    const ver = await api('GET', '/api/verify');
    check('chaîne d’empreintes vérifiée', ver.json.ok === true && ver.json.count >= 5, JSON.stringify(ver.json));
    check('file locale vide après accusé', await page2.evaluate(() => new Promise((res) => { const r = indexedDB.open('trame-emargement'); r.onsuccess = () => { const q = r.result.transaction('queue').objectStore('queue').count(); q.onsuccess = () => res(q.result === 0); }; })));
    const comp = (await api('GET', '/api/admin/sessions')).json.sessions.find((s) => s.id === A.session.id).completeness[0];
    check('complétude : 3 signés, 1 absent, formateur signé', comp.present === 3 && comp.absent === 1 && comp.trainerSigned && comp.complete, JSON.stringify(comp));

    console.log('\n[4] Rejeu idempotent');
    const replay = await api('POST', '/api/sync', { events: ex.events.map((e) => e.event) }, A.token);
    check('rejeu : 0 accepté, 5 déjà connus', replay.json.accepted.length === 0 && replay.json.known.length === 5, JSON.stringify(replay.json));
    check('rejeu : pas de doublon dans le journal', (await exportEvents()).events.length === 5);
    const invalid = await api('POST', '/api/sync', { events: [{ ...ex.events[0].event, id: 'pas-un-uuid' }, { ...ex.events[0].event, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', sessionId: 'autre' }] }, A.token);
    check('événements invalides rejetés', invalid.json.rejected.length === 2 && invalid.json.accepted.length === 0);
    const since = await exportEvents(3);
    check('export ?since=seq filtre', since.events.every((e) => e.seq > 3) && since.events.length === ex.events.filter((e) => e.seq > 3).length);

    console.log('\n[5] Deux appareils hors connexion');
    const B = await createSession('Session B — deux appareils', 'Lyon', ['Léo Premier', 'Mia Deuxième', 'Noé Troisième']);
    const d1 = await openApp(browser, B.link, 'B1');
    const d2 = await openApp(browser, B.link, 'B2');
    for (const d of [d1, d2]) { await d.page.locator('[data-slot]').first().click(); await d.page.waitForSelector('[data-person]'); }
    await d1.ctx.setOffline(true); await d2.ctx.setOffline(true);
    const LB = B.session.learners;
    await signPerson(d1, LB[0].id); await sleep(1100); await signPerson(d1, LB[1].id);
    await signPerson(d2, LB[1].id); await signPerson(d2, LB[2].id);
    check('appareil 1 : 2 en attente', /2 signatures en attente/.test(await statusText(d1.page)));
    check('appareil 2 : 2 en attente', /2 signatures en attente/.test(await statusText(d2.page)));
    await d1.ctx.setOffline(false); await d2.ctx.setOffline(false);
    const s1 = await waitStatus(d1.page, /Tout est synchronisé/); const s2 = await waitStatus(d2.page, /Tout est synchronisé/);
    check('les deux appareils synchronisés', /Tout est synchronisé/.test(s1) && /Tout est synchronisé/.test(s2), s1 + ' / ' + s2);
    const evB = (await exportEvents()).events.filter((e) => e.event.sessionId === B.session.id);
    check('4 événements conservés (doublon inclus)', evB.length === 4, evB.length);
    const dupEvs = evB.filter((e) => e.event.personId === LB[1].id).sort((a, b) => Date.parse(a.event.signedAt) - Date.parse(b.event.signedAt));
    check('la personne signée sur les deux appareils a 2 événements', dupEvs.length === 2 && dupEvs[0].event.deviceId !== dupEvs[1].event.deviceId);
    const sheetB = await api('GET', `/api/admin/sessions/${B.session.id}/slots/${B.session.slots[0].id}/sheet`);
    check('export : le plus ancien retenu, doublon signalé', sheetB.text.includes(dupEvs[0].hash) && !sheetB.text.includes(dupEvs[1].hash) && /doublon/.test(sheetB.text));
    check('export : les 3 apprenants figurent', LB.every((l) => sheetB.text.includes(l.name)) && (sheetB.text.match(/class="sig"/g) || []).length === 3);
    const csvB = await api('GET', `/api/admin/sessions/${B.session.id}/export.csv`);
    check('CSV : doublon marqué', /"oui";"2"/.test(csvB.text));
    await d1.ctx.close(); await d2.ctx.close();

    console.log('\n[6] Fuseaux horaires (Abidjan / Paris)');
    const C = await createSession('Session C — Abidjan', 'Abidjan', ['Awa Fictive', 'Bako Imaginaire'], [{ date: '2027-02-03', part: 'matin', start: '08:30', end: '12:00' }]);
    const D = await createSession('Session D — Paris', 'Paris', ['Awa Fictive', 'Bako Imaginaire'], [{ date: '2027-02-03', part: 'matin', start: '08:30', end: '12:00' }]);
    check('fuseaux déduits du site', C.session.timezone === 'Africa/Abidjan' && D.session.timezone === 'Europe/Paris');
    const mk = (S) => ({ id: '11111111-1111-4111-8111-111111111111', sessionId: S.session.id, slotId: S.session.slots[0].id, personId: S.session.learners[0].id, role: 'apprenant', status: 'présent', signature: PNG1, signedAt: '2027-02-03T08:30:00.000Z', deviceId: 'device-test-0001', appVersion: '1.0.0' });
    const sc = await api('POST', '/api/sync', { events: [mk(C)] }, C.token);
    const sd = await api('POST', '/api/sync', { events: [{ ...mk(D), id: '22222222-2222-4222-8222-222222222222' }] }, D.token);
    check('événements acceptés', sc.json.accepted.length === 1 && sd.json.accepted.length === 1, sc.text + sd.text);
    const evC = (await exportEvents()).events.find((e) => e.event.sessionId === C.session.id);
    check('horloge en avance signalée', evC.flags.includes('horloge_en_avance'), JSON.stringify(evC.flags));
    const appC = await openApp(browser, C.link, 'C');
    await appC.page.locator('[data-slot]').first().click();
    await appC.page.waitForSelector('[data-person]');
    const rowC = await appC.page.locator(`button[data-person="${C.session.learners[0].id}"]`).innerText();
    check('app Abidjan : heure locale Africa/Abidjan (08:30)', /Signé à 08:30/.test(rowC), rowC);
    await appC.ctx.close();
    const appD = await openApp(browser, D.link, 'D');
    await appD.page.locator('[data-slot]').first().click();
    await appD.page.waitForSelector('[data-person]');
    const rowD = await appD.page.locator(`button[data-person="${D.session.learners[0].id}"]`).innerText();
    check('app Paris : heure locale Europe/Paris (09:30)', /Signé à 09:30/.test(rowD), rowD);
    await appD.ctx.close();
    const shC = (await api('GET', `/api/admin/sessions/${C.session.id}/slots/${C.session.slots[0].id}/sheet`)).text;
    const shD = (await api('GET', `/api/admin/sessions/${D.session.id}/slots/${D.session.slots[0].id}/sheet`)).text;
    check('export Abidjan : 08:30 ; export Paris : 09:30 (avec la date complète)', /class="time">03\/02\/2027 à 08:30/.test(shC) && /class="time">03\/02\/2027 à 09:30/.test(shD));
    check('export : horaires du créneau et fuseau', shC.includes('08:30 – 12:00') && shC.includes('Africa/Abidjan'));
    const csvC = (await api('GET', `/api/admin/sessions/${C.session.id}/export.csv`)).text;
    check('CSV Abidjan en heure locale', csvC.includes('03/02/2027 à 08:30'));

    console.log('\n[7] Feuille d’émargement de la session A');
    const sheetA = await api('GET', `/api/admin/sessions/${A.session.id}/slots/${A.session.slots[0].id}/sheet`);
    check('export : 4 signatures (3 apprenants + formateur) en images', (sheetA.text.match(/<img class="sig"/g) || []).length === 4, (sheetA.text.match(/<img class="sig"/g) || []).length);
    check('export : empreinte de chaque ligne', ex.events.every((e) => sheetA.text.includes(e.hash)));
    check('export : <script> rendu comme texte', sheetA.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !sheetA.text.includes('<script>alert(1)'));
    check('export : mention « signé hors connexion, synchronisé le »', /signé hors connexion, synchronisé le \d\d\/\d\d\/\d{4} à \d\d:\d\d/.test(sheetA.text));
    check('export : guillemets et balises échappés', sheetA.text.includes('Dora &quot;Q&quot; O&#39;Neil &lt;b&gt;gras&lt;/b&gt;'));
    const csvA = (await api('GET', `/api/admin/sessions/${A.session.id}/export.csv`)).text;
    check('CSV : une ligne par personne et par demi-journée', csvA.trim().split('\r\n').length === 1 + 2 * 5);

    const actx = await browser.newContext({ viewport: { width: 900, height: 1250 }, deviceScaleFactor: 1 });
    const login = await actx.request.post(base + '/api/admin/login', { data: { token: ADMIN } });
    check('connexion admin par cookie', login.ok());
    const ap = await actx.newPage();
    const adlg = []; ap.on('dialog', (d) => { adlg.push(d.message()); d.dismiss(); });
    await ap.goto(`${base}/api/admin/sessions/${A.session.id}/slots/${A.session.slots[0].id}/sheet`);
    await ap.waitForSelector('table.grid');
    check('feuille ouverte dans le navigateur : pas d’alerte, images chargées', adlg.length === 0 && (await ap.locator('img.sig').evaluateAll((els) => els.every((i) => i.complete && i.naturalWidth > 0))));
    await ap.screenshot({ path: path.join(SHOTS, 'export.png'), fullPage: false });
    await ap.pdf({ path: path.join(SHOTS, 'export.pdf'), format: 'A4', printBackground: true });
    const adm = await actx.newPage();
    await adm.goto(base + '/admin/');
    await adm.waitForSelector('.card');
    check('page d’administration : sessions listées', (await adm.locator('section.card').count()) === 4);
    await adm.screenshot({ path: path.join(SHOTS, 'admin.png') });
    await actx.close();
    await page2.context().close();

    // =====================================================================
    console.log('\n[8] Horloge, créneau et choix de l’enregistrement retenu');
    const iso = (ms) => new Date(ms).toISOString();
    const nowMs = Date.now();
    const mkEv = (S, i, over = {}) => ({ id: crypto.randomUUID(), sessionId: S.session.id, slotId: S.session.slots[0].id, personId: i === 'T' ? S.session.trainer.id : S.session.learners[i].id, role: i === 'T' ? 'formateur' : 'apprenant', status: 'présent', signature: PNG1, signedAt: iso(Date.now()), deviceId: 'device-test-0002', appVersion: '1.0.0', ...over });
    const fullDay = [{ date: today, part: 'matin', start: '00:00', end: '23:59' }];
    const F = await createSession('Session F — horloge', 'Abidjan', ['Fanta Un', 'Fanta Deux', 'Fanta Trois'], fullDay);
    const lag = await api('POST', '/api/sync', { events: [mkEv(F, 0, { signedAt: iso(nowMs - 3 * 3600e3) })] }, F.token);
    const evLag = (await exportEvents()).events.find((e) => e.event.id === lag.json.accepted[0]);
    check('retard d’horloge de 3 h (non signalé hors ligne) : drapeau ecart_horloge', evLag.flags.includes('ecart_horloge'), JSON.stringify(evLag.flags));
    const shF = (await api('GET', `/api/admin/sessions/${F.session.id}/slots/${F.session.slots[0].id}/sheet`)).text;
    check('feuille : pas de mention « hors connexion » déduite de l’horloge', !/signé hors connexion/.test(shF) && /écart de plus de 10 min/.test(shF));
    const badFmt = await api('POST', '/api/sync', { events: [mkEv(F, 1, { signedAt: '1' })] }, F.token);
    check('signedAt « 1 » refusé', badFmt.json.rejected.length === 1 && badFmt.json.accepted.length === 0, badFmt.text);
    for (const bad of ['2027-02-30T10:00:00Z', '2027-02-03T24:00:00Z', '2027-02-03T10:60:00Z', '2027-02-03T10:00:00+25:00']) {
      const rb = await api('POST', '/api/sync', { events: [mkEv(F, 1, { signedAt: bad })] }, F.token);
      check('signedAt impossible refusé (pas d’arrondi silencieux) : ' + bad, rb.json.rejected.length === 1 && rb.json.accepted.length === 0, rb.text);
    }
    const old1970 = mkEv(F, 2, { signedAt: '1970-01-01T00:00:00Z' });
    const good = mkEv(F, 2, {});
    await api('POST', '/api/sync', { events: [old1970] }, F.token);
    await api('POST', '/api/sync', { events: [good] }, F.token);
    const exF = (await exportEvents()).events;
    const hGood = exF.find((e) => e.event.id === good.id).hash; const hOld = exF.find((e) => e.event.id === old1970.id);
    check('horloge 1970 : drapeau horloge_suspecte', hOld.flags.includes('horloge_suspecte'));
    const shF2 = (await api('GET', `/api/admin/sessions/${F.session.id}/slots/${F.session.slots[0].id}/sheet`)).text;
    check('une date fausse (1970) ne supplante pas la signature valide', shF2.includes(hGood) && !shF2.includes(hOld.hash));
    const E = await createSession('Session E — créneau', 'Abidjan', ['Eli Un'], [{ date: '2027-02-03', part: 'matin', start: '08:30', end: '12:00' }]);
    const offSlot = await api('POST', '/api/sync', { events: [mkEv(E, 0, { signedAt: iso(nowMs), offline: true })] }, E.token);
    const inSlot = await api('POST', '/api/sync', { events: [mkEv(E, 0, { signedAt: '2027-02-03T08:40:00.000Z' })] }, E.token);
    const exE = (await exportEvents()).events.filter((e) => e.event.sessionId === E.session.id);
    check('signature hors de la demi-journée : drapeau hors_creneau', exE.find((e) => e.event.id === offSlot.json.accepted[0]).flags.includes('hors_creneau'));
    check('signature dans la demi-journée : pas de hors_creneau', !exE.find((e) => e.event.id === inSlot.json.accepted[0]).flags.includes('hors_creneau'));
    const shE = (await api('GET', `/api/admin/sessions/${E.session.id}/slots/${E.session.slots[0].id}/sheet`)).text;
    check('feuille : retient la signature dans le créneau, date complète affichée', shE.includes(exE.find((e) => e.event.id === inSlot.json.accepted[0]).hash) && /03\/02\/2027 à 08:40/.test(shE));

    console.log('\n[9] Correction d’une absence');
    const G = await createSession('Session G — correction', 'Abidjan', ['Gaël Un', 'Gaël Deux'], fullDay);
    const abs = mkEv(G, 0, { status: 'absent', signature: null, signedAt: iso(nowMs - 2000) });
    const late = mkEv(G, 0, { signedAt: iso(nowMs), correction: true });
    await api('POST', '/api/sync', { events: [abs] }, G.token);
    const shG0 = (await api('GET', `/api/admin/sessions/${G.session.id}/slots/${G.session.slots[0].id}/sheet`)).text;
    check('avant correction : absent·e', /Absent·e/.test(shG0));
    await api('POST', '/api/sync', { events: [late] }, G.token);
    const shG = (await api('GET', `/api/admin/sessions/${G.session.id}/slots/${G.session.slots[0].id}/sheet`)).text;
    check('après correction : présent·e avec signature, mention corrigé', /Présent·e/.test(shG) && /<img class="sig"/.test(shG) && /corrigé : remplace 1 enregistrement/.test(shG), '');
    check('correction : l’absence initiale reste au journal', (await exportEvents()).events.filter((e) => e.event.personId === G.session.learners[0].id).length === 2);
    const ver9 = await api('GET', '/api/verify');
    check('chaîne valide après corrections', ver9.json.ok === true);

    const H = await createSession('Session H — correction UI', 'Paris', ['Hugo Un', 'Hana Deux'], fullDay);
    const hApp = await openApp(browser, H.link, 'H');
    await hApp.page.locator('[data-slot]').first().click();
    await hApp.page.waitForSelector('[data-person]');
    const HL = H.session.learners;
    await hApp.page.locator(`.lrow:has([data-person="${HL[0].id}"]) [data-act="absent"]`).click();
    await hApp.page.locator('[data-act="absent-yes"]').click();
    await hApp.page.waitForSelector(`.lbtn.absent[data-person="${HL[0].id}"]`);
    await hApp.page.locator(`button[data-person="${HL[0].id}"]`).click();
    await hApp.page.waitForSelector('.pad canvas');
    check('app : toucher une absence ouvre le pavé de correction', /Correction/.test(await hApp.page.locator('.pad .ph p').innerText()));
    check('pavé : le focus entre dans le dialogue', await hApp.page.evaluate(() => !!document.activeElement.closest('.pad')));
    await hApp.page.keyboard.press('Tab');
    check('pavé : Tab reste piégé dans le dialogue', await hApp.page.evaluate(() => !!document.activeElement.closest('.pad')));
    await hApp.page.keyboard.press('Escape');
    check('pavé : Échap ferme le pavé', (await hApp.page.locator('.pad').count()) === 0);
    check('pavé : le focus revient sur la ligne', await hApp.page.evaluate((id) => document.activeElement && document.activeElement.getAttribute('data-person') === id, HL[0].id));
    await signPerson(hApp, HL[0].id);
    check('pavé : après « Valider », le focus revient sur la ligne', await hApp.page.evaluate((id) => document.activeElement && document.activeElement.getAttribute('data-person') === id, HL[0].id));
    await waitStatus(hApp.page, /Tout est synchronisé/);
    check('app : l’apprenant corrigé apparaît signé', (await hApp.page.locator(`.lbtn.signed[data-person="${HL[0].id}"]`).count()) === 1);
    const evH = (await exportEvents()).events.filter((e) => e.event.personId === HL[0].id);
    check('serveur : absence + correction conservées', evH.length === 2 && evH.some((e) => e.event.correction === true && e.event.status === 'présent'));
    await hApp.ctx.close();

    console.log('\n[10] Révocation et expiration des liens formateur');
    const R = await createSession('Session R — révocation', 'Paris', ['Rémi Un', 'Rita Deux'], fullDay);
    const lk = await api('GET', `/api/admin/sessions/${R.session.id}/trainer-links`);
    check('liste des liens : un lien actif', lk.json.links.length === 1 && lk.json.links[0].active && !!lk.json.links[0].expiresAt, lk.text);
    const okSync = await api('POST', '/api/sync', { events: [] }, R.token);
    check('lien actif accepté', okSync.status === 200);
    const rev = await api('POST', `/api/admin/sessions/${R.session.id}/trainer-links/${lk.json.links[0].id}/revoke`, {});
    check('révocation inscrite', rev.status === 200 && rev.json.link.revokedAt);
    check('lien révoqué refusé (401) sur /api/sync et /api/session', (await api('POST', '/api/sync', { events: [] }, R.token)).status === 401 && (await api('GET', '/api/session', undefined, R.token)).status === 401);
    check('chaîne valide après révocation', (await api('GET', '/api/verify')).json.ok === true);
    const ttl = await api('POST', `/api/admin/sessions/${R.session.id}/trainer-link`, { ttlSeconds: 1 });
    check('lien à durée courte accepté au début', (await api('GET', '/api/session', undefined, ttl.json.token)).status === 200);
    await sleep(1600);
    check('lien expiré refusé (401)', (await api('GET', '/api/session', undefined, ttl.json.token)).status === 401);

    // Interface : lien révoqué avec des signatures en attente → rien n'est masqué
    const R2 = await createSession('Session R2 — 401 en app', 'Paris', ['Rosa Un', 'Rita Deux'], fullDay);
    const rApp = await openApp(browser, R2.link, 'R2');
    await rApp.page.locator('[data-slot]').first().click();
    await rApp.page.waitForSelector('[data-person]');
    await rApp.ctx.setOffline(true);
    await signPerson(rApp, R2.session.learners[0].id);
    const lk2 = (await api('GET', `/api/admin/sessions/${R2.session.id}/trainer-links`)).json.links[0];
    await api('POST', `/api/admin/sessions/${R2.session.id}/trainer-links/${lk2.id}/revoke`, {});
    await rApp.ctx.setOffline(false);
    await rApp.page.locator('#syncbtn').click();
    await waitStatus(rApp.page, /refusé par le serveur/);
    check('401 : barre d’état « Lien formateur refusé » (et non « Serveur injoignable »)', /Lien formateur refusé.*1 signature/.test(await statusText(rApp.page)), await statusText(rApp.page));
    check('401 : la liste reste visible avec la signature en attente', (await rApp.page.locator('[data-person]').count()) === 3 && (await rApp.page.locator('.lbtn.signed').count()) === 1 && (await rApp.page.locator('h1', { hasText: 'Lien invalide' }).count()) === 0);
    check('401 : export local de la file proposé', (await rApp.page.locator('#exportq').count()) === 1);
    const [dl] = await Promise.all([rApp.page.waitForEvent('download'), rApp.page.locator('#exportq').click()]);
    const dlJson = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    check('401 : le fichier exporté contient la signature', dlJson.events.length === 1 && dlJson.events[0].status === 'présent');
    check('401 + file non vide : données conservées dans IndexedDB (pas d’effacement)', (await idbCounts(rApp.page)).queue === 1 && (await idbCounts(rApp.page)).meta > 0);
    await rApp.ctx.close();

    console.log('\n[10b] Effacement des données de l’appareil');
    const W = await createSession('Session W — effacement', 'Paris', ['Wanda Un', 'Willy Deux'], fullDay);
    const wApp = await openApp(browser, W.link, 'W');
    await wApp.page.locator('[data-slot]').first().click();
    await wApp.page.waitForSelector('[data-person]');
    await wApp.ctx.setOffline(true);
    await signPerson(wApp, W.session.learners[0].id);
    await wApp.page.locator('button.back').click();
    check('effacement : bouton désactivé avec signature en attente', await wApp.page.locator('#wipebtn').isDisabled() && /1 signature en attente : synchronisez d’abord/.test(await wApp.page.locator('#wipewhy').innerText()), await wApp.page.locator('#wipewhy').innerText().catch(() => '?'));
    await wApp.ctx.setOffline(false);
    await wApp.page.locator('#syncbtn').click();
    await waitStatus(wApp.page, /Tout est synchronisé/);
    await wApp.page.waitForFunction(() => !document.getElementById('wipebtn').disabled);
    check('effacement : bouton actif après synchronisation', await wApp.page.locator('#wipebtn').isEnabled());
    await wApp.page.locator('#wipebtn').click();
    check('effacement : confirmation dans l’application (pas de boîte native)', /seront effacés de cet appareil/.test(await wApp.page.locator('#wipeconfirm').innerText()) && wApp.dialogs.length === 0);
    await wApp.page.locator('#wipeno').click();
    check('effacement : annulation conserve la liste', (await wApp.page.locator('[data-slot]').count()) === 1 && (await wApp.page.locator('#wipebtn').count()) === 1);
    check('effacement : les données sont bien présentes avant', (await idbCounts(wApp.page)).meta > 0);
    await wApp.page.locator('#wipebtn').click();
    await wApp.page.locator('#wipeyes').click();
    await wApp.page.waitForFunction(() => document.body.innerText.includes('Données effacées de cet appareil. Rouvrez le lien formateur pour reprendre.'));
    const wc = await idbCounts(wApp.page);
    check('effacement : tous les stores IndexedDB sont vides', Object.keys(wc).length === 3 && Object.values(wc).every((n) => n === 0), JSON.stringify(wc));
    await wApp.page.reload();
    await wApp.page.waitForSelector('#app .notice');
    check('effacement : après rechargement, aucune liste affichée', (await wApp.page.locator('[data-person], [data-slot]').count()) === 0 && (await wApp.page.locator('h1', { hasText: 'Lien formateur requis' }).count()) === 1);
    const wc2 = await idbCounts(wApp.page);
    check('effacement : aucun jeton ni liste après rechargement', (wc2.meta || 0) <= 1 && !(await wApp.page.evaluate(() => JSON.stringify([localStorage, sessionStorage]) )).includes(W.token), JSON.stringify(wc2));
    check('effacement : aucune réponse /api en cache du service worker', await wApp.page.evaluate(async () => { for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (new URL(r.url).pathname.startsWith('/api')) return false; return true; }));
    await wApp.ctx.close();

    // Lien révoqué, file vide : l’application s’efface seule
    const V = await createSession('Session V — révocation file vide', 'Paris', ['Vera Un', 'Victor Deux'], fullDay);
    const vApp = await openApp(browser, V.link, 'V');
    const lkv = (await api('GET', `/api/admin/sessions/${V.session.id}/trainer-links`)).json.links[0];
    await api('POST', `/api/admin/sessions/${V.session.id}/trainer-links/${lkv.id}/revoke`, {});
    await vApp.page.locator('#syncbtn').click();
    await vApp.page.waitForFunction(() => document.body.innerText.includes('Ce lien formateur est révoqué ou expiré. Les données ont été effacées de cet appareil.'), null, { timeout: 15000 });
    const vc = await idbCounts(vApp.page);
    check('révocation + file vide : effacement automatique de tous les stores', Object.values(vc).every((n) => n === 0), JSON.stringify(vc));
    await vApp.page.reload();
    await vApp.page.waitForSelector('#app .notice');
    check('révocation + file vide : rechargement sans liste', (await vApp.page.locator('[data-person], [data-slot]').count()) === 0);
    await vApp.ctx.close();

    // Course : une signature est en cours d'écriture dans IndexedDB au moment où le 401 arrive (file mémoire encore vide).
    const RC = await createSession('Session R — course effacement', 'Paris', ['Rita Un'], fullDay);
    const racApp = await openApp(browser, RC.link, 'R');
    const lkrc = (await api('GET', `/api/admin/sessions/${RC.session.id}/trainer-links`)).json.links[0];
    await api('POST', `/api/admin/sessions/${RC.session.id}/trainer-links/${lkrc.id}/revoke`, {});
    await racApp.page.evaluate((ids) => new Promise((res) => {
      const o = indexedDB.open('trame-emargement');
      o.onsuccess = () => {
        const t = o.result.transaction('queue', 'readwrite'); const st = t.objectStore('queue');
        const ev = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', sessionId: ids.s, slotId: ids.slot, personId: ids.p, role: 'apprenant', status: 'présent', signature: 'M0 0L10 10', signedAt: new Date().toISOString(), deviceId: 'device-race-001', appVersion: '1.0.0' };
        st.put({ id: ev.id, event: ev, createdAt: ev.signedAt });
        const t0 = performance.now();
        const spin = () => { if (performance.now() - t0 < 1200) st.count().onsuccess = spin; };
        spin(); res();
      };
    }), { s: RC.session.id, slot: RC.session.slots[0].id, p: RC.session.learners[0].id });
    await racApp.page.locator('#syncbtn').click();
    await sleep(2500);
    const rcc = await idbCounts(racApp.page);
    check('course : une signature en cours d’écriture n’est pas effacée par le 401 (file non vide dans IndexedDB)', rcc.queue === 1, JSON.stringify(rcc));
    check('course : l’application ne s’efface pas et signale le lien refusé', !(await racApp.page.locator('body').innerText()).includes('Appareil effacé') && (await racApp.page.locator('.notice.err').count()) >= 1);
    await racApp.ctx.close();

    console.log('\n[11] Changement de lien avec des signatures en attente');
    const J = await createSession('Session J — ancienne', 'Paris', ['Jeanne Un', 'Jules Deux'], fullDay);
    const K = await createSession('Session K — nouvelle', 'Paris', ['Karim Un'], fullDay);
    const jApp = await openApp(browser, J.link, 'J');
    await jApp.page.locator('[data-slot]').first().click();
    await jApp.page.waitForSelector('[data-person]');
    await jApp.ctx.route('**/api/sync', (r) => r.abort());
    await signPerson(jApp, J.session.learners[0].id);
    await jApp.page.close();
    const jp = await jApp.ctx.newPage();
    await jp.goto(K.link);
    await jp.waitForSelector('[data-slot]');
    check('lien B ouvert avec file en attente : reste sur A avec bannière', (await jp.locator('h1', { hasText: 'Session J' }).count()) === 1 && (await jp.locator('.notice', { hasText: 'encore en attente' }).count()) === 1);
    await jApp.ctx.unroute('**/api/sync');
    await jp.locator('#syncbtn').click();
    await jp.waitForSelector('h1:has-text("Session K")', { timeout: 15000 }).catch(() => {});
    check('après envoi de la file : bascule automatique vers le nouveau lien', (await jp.locator('h1', { hasText: 'Session K' }).count()) === 1, await jp.locator('h1').innerText());
    check('la signature de la session A est bien au serveur', (await exportEvents()).events.filter((e) => e.event.sessionId === J.session.id).length === 1);
    await jApp.ctx.close();

    console.log('\n[12] Feuille A4 sur plusieurs pages (en-tête répété, numérotation)');
    const names25 = Array.from({ length: 25 }, (_, i) => `Apprenant Fictif ${i + 1}`);
    const P = await createSession('Session P — vingt-cinq', 'Paris', names25, fullDay);
    await api('POST', '/api/sync', { events: [...P.session.learners.map((_, i) => mkEv(P, i)), mkEv(P, 'T')] }, P.token);
    const pctx = await browser.newContext({ viewport: { width: 900, height: 1250 } });
    await pctx.request.post(base + '/api/admin/login', { data: { token: ADMIN } });
    const pp = await pctx.newPage();
    await pp.goto(`${base}/api/admin/sessions/${P.session.id}/slots/${P.session.slots[0].id}/sheet`);
    await pp.waitForSelector('table.grid');
    const pdfPath = path.join(SHOTS, 'export-25.pdf');
    await pp.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
    let pages = null;
    try { pages = execFileSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' }).split('\f').filter((x) => x.trim()); } catch { /* pdftotext absent */ }
    if (pages) {
      check('feuille de 25 apprenants : plusieurs pages A4', pages.length >= 2, pages.length);
      check('chaque page rappelle session et demi-journée', pages.every((t) => t.includes('Session P — vingt-cinq') && /Matin/.test(t)));
      check('chaque page est numérotée « Page x / y »', pages.every((t, i) => new RegExp(`Page ${i + 1} / ${pages.length}`).test(t)), pages.map((t) => (t.match(/Page \d+ \/ \d+/) || ['—'])[0]).join(','));
    } else check('pdftotext indisponible : contrôle PDF ignoré', true);
    await pctx.close();

    // =====================================================================
    console.log('\n[13] Intégrité du journal (redémarrages)');
    const lineCount = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).length;
    async function seedAux(dir, env) {
      const a = await startAux(dir, env);
      const sres = await apiAt(a.base, 'POST', '/api/admin/sessions', { title: 'Session journal', site: 'Paris', trainerName: 'Formateur Test', learners: ['L Un', 'L Deux', 'L Trois', 'L Quatre'], slots: fullDay });
      const lres = await apiAt(a.base, 'POST', `/api/admin/sessions/${sres.json.session.id}/trainer-link`, {});
      const S = { session: sres.json.session };
      const evs = S.session.learners.map((_, i) => mkEv(S, i));
      const sy = await apiAt(a.base, 'POST', '/api/sync', { events: evs }, lres.json.token);
      return { a, S, token: lres.json.token, accepted: sy.json.accepted.length };
    }
    const mkdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'trame-e2e-j-'));
    // 3a : dernière ligne cassée
    {
      const dir = mkdir(); const { a, accepted, token: tok3a } = await seedAux(dir);
      check('journal : 4 signatures + session + lien = 6 lignes', accepted === 4 && lineCount(path.join(dir, 'events.jsonl')) === 6);
      await a.stop();
      const f = path.join(dir, 'events.jsonl'); const orig = fs.readFileSync(f, 'utf8');
      const broken = orig.trimEnd().slice(0, -20) + '\n'; fs.writeFileSync(f, broken);
      const b = await startAux(dir);
      check('dernière ligne cassée : le journal n’est PAS tronqué automatiquement', fs.readFileSync(f, 'utf8') === broken);
      const hh = await apiAt(b.base, 'GET', '/api/health');
      const vv = await apiAt(b.base, 'GET', '/api/verify');
      check('dernière ligne cassée : mode lecture seule + vérification en échec', hh.json.readOnly === true && vv.json.ok === false, JSON.stringify(vv.json));
      const sesRO = (await apiAt(b.base, 'GET', '/api/admin/sessions')).json.sessions[0];
      check('lecture seule : l’administration reste consultable', !!sesRO && sesRO.title === 'Session journal');
      check('lecture seule : création de session refusée (503)', (await apiAt(b.base, 'POST', '/api/admin/sessions', { title: 't' })).status === 503);
      const tokRO = await apiAt(b.base, 'POST', `/api/admin/sessions/${sesRO.id}/trainer-link`, {});
      check('lecture seule : émission de lien refusée (503)', tokRO.status === 503);
      check('lecture seule : /api/sync refusé (503), le client garde sa file', (await apiAt(b.base, 'POST', '/api/sync', { events: [] }, tok3a)).status === 503);
      check('lecture seule : /api/admin/me signale l’alerte', !!(await apiAt(b.base, 'GET', '/api/admin/me')).json.readOnly);
      await b.stop();
      // récupération explicite
      const c = await startAux(dir, { RECOVER: 'quarantine' });
      const q = fs.readdirSync(dir).filter((x) => x.startsWith('events.jsonl.quarantine-'));
      check('RECOVER=quarantine : original conservé en quarantaine, serveur à nouveau en écriture', q.length === 1 && fs.readFileSync(path.join(dir, q[0]), 'utf8') === broken && (await apiAt(c.base, 'GET', '/api/health')).json.readOnly === false);
      check('RECOVER : chaîne valide sur la partie conservée', (await apiAt(c.base, 'GET', '/api/verify')).json.ok === true);
      await c.stop();
    }
    // 3b : dernière ligne supprimée
    {
      const dir = mkdir(); const { a } = await seedAux(dir); await a.stop();
      const f = path.join(dir, 'events.jsonl');
      const lines = fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()); lines.pop();
      fs.writeFileSync(f, lines.join('\n') + '\n');
      const b = await startAux(dir);
      const vv = await apiAt(b.base, 'GET', '/api/verify');
      check('dernière ligne supprimée : détectée (ancrage), lecture seule', (await apiAt(b.base, 'GET', '/api/health')).json.readOnly === true && vv.json.ok === false && /tronqu/.test(vv.json.reason || ''), JSON.stringify(vv.json));
      check('dernière ligne supprimée : fichier non modifié', lineCount(f) === 5);
      await b.stop();
    }
    // corruption au milieu
    {
      const dir = mkdir(); const { a } = await seedAux(dir); await a.stop();
      const f = path.join(dir, 'events.jsonl');
      const lines = fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()); lines[2] = lines[2].slice(0, 30);
      fs.writeFileSync(f, lines.join('\n') + '\n');
      const b = await startAux(dir);
      check('corruption au milieu : le serveur démarre (lecture seule) au lieu de s’arrêter', (await apiAt(b.base, 'GET', '/api/health')).json.readOnly === true);
      check('corruption au milieu : la partie saine reste consultable', (await apiAt(b.base, 'GET', '/api/admin/sessions')).json.sessions.length === 1);
      await b.stop();
    }
    // arrêt brutal : ligne finale incomplète, ancrage cohérent → reprise sûre avec quarantaine
    {
      const dir = mkdir(); const { a, token } = await seedAux(dir); await a.stop();
      const f = path.join(dir, 'events.jsonl');
      fs.appendFileSync(f, '{"seq":7,"receivedAt":"2027-01-01T00:0');
      const b = await startAux(dir);
      check('ligne finale incomplète d’un arrêt brutal (ancrage cohérent) : reprise en écriture, original en quarantaine', (await apiAt(b.base, 'GET', '/api/health')).json.readOnly === false && fs.readdirSync(dir).some((x) => x.startsWith('events.jsonl.quarantine-')));
      check('après reprise : chaîne valide', (await apiAt(b.base, 'GET', '/api/verify')).json.ok === true);
      void token;
      await b.stop();
    }

    console.log('\n[14] Limitation des essais de connexion admin');
    {
      const dir = mkdir(); const a = await startAux(dir);
      const t0 = Date.now();
      const rs = await Promise.all(Array.from({ length: 50 }, () => fetch(a.base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'x' }) })));
      const codes = rs.map((r) => r.status);
      check('50 essais parallèles : au plus 6 réponses 401, le reste 429', codes.filter((c) => c === 401).length <= 6 && codes.filter((c) => c === 429).length >= 44, JSON.stringify({ n401: codes.filter((c) => c === 401).length, n429: codes.filter((c) => c === 429).length, ms: Date.now() - t0 }));
      check('429 avec Retry-After', !!rs.find((r) => r.status === 429).headers.get('retry-after'));
      const goodLogin = await fetch(a.base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: ADMIN }) });
      check('adresse verrouillée : même le bon mot de passe est refusé temporairement', goodLogin.status === 429);
      await a.stop();
      const b = await startAux(mkdir());
      const ok = await fetch(b.base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: ADMIN }) });
      const cookie = ok.headers.get('set-cookie') || '';
      check('cookie = identifiant de session aléatoire (jamais le mot de passe)', ok.status === 200 && !cookie.includes(ADMIN) && /trame_admin=[\w-]{40,}/.test(cookie), cookie);
      const viaCookie = await fetch(b.base + '/api/admin/me', { headers: { Cookie: cookie.split(';')[0] } });
      check('le cookie de session ouvre l’administration', viaCookie.status === 200);
      check('un cookie portant le mot de passe est refusé', (await fetch(b.base + '/api/admin/me', { headers: { Cookie: 'trame_admin=' + ADMIN } })).status === 401);
      await b.stop();
      const c = await startAux(mkdir());
      const bc = (await Promise.all(Array.from({ length: 40 }, (_, i) => fetch(c.base + '/api/admin/me', { headers: { Authorization: 'Bearer faux-' + i } })))).map((r) => r.status);
      check('jeton en en-tête Authorization : essais limités comme la connexion (au plus 6 réponses 401)', bc.filter((x) => x === 401).length <= 6 && bc.filter((x) => x === 429).length >= 34, JSON.stringify(bc));
      check('jeton en en-tête : adresse verrouillée, même le bon jeton est refusé temporairement', (await fetch(c.base + '/api/admin/me', { headers: { Authorization: 'Bearer ' + ADMIN } })).status === 429);
      await c.stop();
      const d = await startAux(mkdir());
      const okMany = (await Promise.all(Array.from({ length: 30 }, () => fetch(d.base + '/api/admin/me', { headers: { Authorization: 'Bearer ' + ADMIN } })))).map((r) => r.status);
      check('jeton valide en en-tête : jamais limité', okMany.every((x) => x === 200), JSON.stringify(okMany));
      await d.stop();
    }

    console.log('\n[15] Signatures refusées, classement des corrections, plafond global, 401 non fiables');
    {
      // (1) file bloquée par des signatures refusées
      const Q = await createSession('Session Q — refusées', 'Paris', ['Quentin Un', 'Quitterie Deux'], fullDay);
      const qApp = await openApp(browser, Q.link, 'Q');
      await qApp.page.locator('[data-slot]').first().click();
      await qApp.page.waitForSelector('[data-person]');
      await qApp.page.route('**/api/sync', (route) => {
        const evs = JSON.parse(route.request().postData()).events;
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: [], known: [], rejected: evs.map((e) => ({ id: e.id, reason: 'Événement invalide (test)' })) }) });
      });
      await signPerson(qApp, Q.session.learners[0].id);
      await qApp.page.waitForSelector('#rejbanner', { timeout: 20000 });
      const banner = await qApp.page.locator('#rejbanner').innerText();
      check('refusées : bannière « 1 signature refusée(s) par le serveur » avec le motif', /1 signature refusée\(s\) par le serveur/.test(banner) && /Événement invalide \(test\)/.test(banner), banner);
      check('refusées : retrait impossible avant l’export', (await qApp.page.locator('#removerej').count()) === 0 && (await qApp.page.locator('#exportrej').count()) === 1);
      await qApp.page.locator('button.back').click();
      const why1 = await qApp.page.locator('#wipewhy').innerText();
      check('refusées : effacement bloqué, message « refusée(s) » (pas « en attente »)', await qApp.page.locator('#wipebtn').isDisabled() && /refusée\(s\) par le serveur/.test(why1) && !/en attente/.test(why1), why1);
      await qApp.page.locator('[data-slot]').first().click();
      await qApp.page.waitForSelector('[data-person]');
      await qApp.ctx.setOffline(true);
      await signPerson(qApp, Q.session.learners[1].id);
      const [dlq] = await Promise.all([qApp.page.waitForEvent('download'), qApp.page.locator('#exportrej').click()]);
      const dq = JSON.parse(fs.readFileSync(await dlq.path(), 'utf8'));
      check('refusées : export JSON des seules signatures refusées', dq.events.length === 1 && dq.events[0].personId === Q.session.learners[0].id, JSON.stringify(dq.events.map((e) => e.personId)));
      await qApp.page.locator('#removerej').click();
      check('refusées : confirmation dans l’application (pas de boîte native)', (await qApp.page.locator('#removerejconfirm').count()) === 1 && qApp.dialogs.length === 0);
      await qApp.page.locator('#removerejno').click();
      check('refusées : annulation conserve tout', (await idbCounts(qApp.page)).queue === 2);
      await qApp.page.locator('#removerej').click();
      await qApp.page.locator('#removerejyes').click();
      await qApp.page.waitForFunction(() => !document.getElementById('rejbanner'));
      check('refusées : le retrait ne supprime que les refusées (la signature en attente reste)', (await idbCounts(qApp.page)).queue === 1);
      await qApp.page.locator('button.back').click();
      const why2 = await qApp.page.locator('#wipewhy').innerText();
      check('en attente : effacement toujours bloqué, message « en attente »', await qApp.page.locator('#wipebtn').isDisabled() && /1 signature en attente : synchronisez d’abord/.test(why2), why2);
      await qApp.page.unroute('**/api/sync');
      await qApp.ctx.setOffline(false);
      await qApp.page.locator('#syncbtn').click();
      await waitStatus(qApp.page, /Tout est synchronisé/);
      await qApp.page.waitForFunction(() => !document.getElementById('wipebtn').disabled);
      check('après retrait et synchronisation : effacement possible', await qApp.page.locator('#wipebtn').isEnabled());
      await qApp.ctx.close();

      // (2) classement des corrections
      const K = await createSession('Session K — classement', 'Abidjan', ['Kim Un', 'Kay Deux', 'Kit Trois'], fullDay);
      const now0 = Date.now();
      const eff = async (i) => {
        const sh = (await api('GET', `/api/admin/sessions/${K.session.id}/slots/${K.session.slots[0].id}/sheet`)).text;
        return sh;
      };
      // 0 : correction reçue d’abord avec horloge suspecte (1970) ; absence propre ensuite → l’événement propre l’emporte
      const k0a = mkEv(K, 0, { status: 'absent', signature: null, signedAt: iso(now0 - 5000) });
      const k0s = mkEv(K, 0, { signedAt: '1970-01-01T00:00:00Z', correction: true });
      await api('POST', '/api/sync', { events: [k0s] }, K.token);
      await api('POST', '/api/sync', { events: [k0a] }, K.token);
      const ex0 = (await exportEvents()).events.filter((e) => e.event.personId === K.session.learners[0].id);
      const hAbs = ex0.find((e) => e.event.id === k0a.id).hash; const hSus = ex0.find((e) => e.event.id === k0s.id);
      check('classement : horloge_suspecte (même corrigé) ne prime jamais sur un événement sans drapeau', hSus.flags.includes('horloge_suspecte'));
      const shK = await eff();
      check('classement : la feuille retient l’événement sans drapeau', shK.includes(hAbs) && !shK.includes(hSus.hash));
      // 1 : deux corrections ; la plus récente reçue gagne même si son heure d’appareil est plus ancienne
      const k1a = mkEv(K, 1, { status: 'absent', signature: null, signedAt: iso(now0 - 9000) });
      const k1b = mkEv(K, 1, { signedAt: iso(now0 - 1000), correction: true });
      const k1c = mkEv(K, 1, { status: 'absent', signature: null, signedAt: iso(now0 - 4000), correction: true });
      for (const e of [k1a, k1b, k1c]) await api('POST', '/api/sync', { events: [e] }, K.token);
      const ex1 = (await exportEvents()).events.filter((e) => e.event.personId === K.session.learners[1].id);
      const shK1 = await eff();
      check('classement : la correction la plus récemment reçue (seq) l’emporte, pas l’heure de l’appareil', shK1.includes(ex1.find((e) => e.event.id === k1c.id).hash) && !shK1.includes(ex1.find((e) => e.event.id === k1b.id).hash), '');
    }

    {
      // (3) plafond global : n’empêche pas un jeton valide ; (4) codes de refus
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trame-e2e-k-'));
      const a = await startAux(dir, { TRUST_PROXY: '1' });
      const xff = (i) => ({ 'X-Forwarded-For': '10.1.' + Math.floor(i / 250) + '.' + (i % 250) });
      const rs = [];
      for (let i = 0; i < 230; i += 10) rs.push(...await Promise.all(Array.from({ length: 10 }, (_, j) => fetch(a.base + '/api/admin/me', { headers: { Authorization: 'Bearer faux-' + (i + j), ...xff(i + j) } }))));
      const c = rs.map((r) => r.status);
      check('plafond global atteint : essais invalides refusés (429)', c.filter((x) => x === 429).length >= 20, JSON.stringify({ n401: c.filter((x) => x === 401).length, n429: c.filter((x) => x === 429).length }));
      const okTok = await fetch(a.base + '/api/admin/me', { headers: { Authorization: 'Bearer ' + ADMIN, ...xff(900) } });
      check('plafond global : le jeton administrateur valide passe quand même', okTok.status === 200, okTok.status);
      const badTok = await fetch(a.base + '/api/admin/me', { headers: { Authorization: 'Bearer faux', ...xff(901) } });
      check('plafond global : un jeton invalide reste refusé (429)', badTok.status === 429, badTok.status);
      await a.stop();
      const S1 = await createSession('Session S — codes 401', 'Paris', ['Sam Un'], fullDay);
      const unk = await api('GET', '/api/session', undefined, 'f'.repeat(32));
      check('401 formateur : corps JSON avec code lien_invalide (lien inconnu)', unk.status === 401 && unk.json && unk.json.code === 'lien_invalide', unk.text);
      const lk = (await api('GET', `/api/admin/sessions/${S1.session.id}/trainer-links`)).json.links[0];
      await api('POST', `/api/admin/sessions/${S1.session.id}/trainer-links/${lk.id}/revoke`, {});
      const rv = await api('GET', '/api/session', undefined, S1.token);
      check('401 formateur : code lien_revoque (lien révoqué)', rv.status === 401 && rv.json && rv.json.code === 'lien_revoque', rv.text);

      // (4) un 401 qui ne vient pas de notre serveur n’efface rien
      const P = await createSession('Session P — portail captif', 'Paris', ['Paul Un'], fullDay);
      const pApp = await openApp(browser, P.link, 'P');
      await pApp.page.route('**/api/**', (route) => route.fulfill({ status: 401, contentType: 'text/html', body: '<html>Portail captif</html>' }));
      await pApp.page.locator('#syncbtn').click();
      await waitStatus(pApp.page, /Serveur injoignable/);
      check('401 non JSON (portail captif) : « Serveur injoignable », rien n’est effacé', (await pApp.page.locator('[data-slot]').count()) === 1 && (await idbCounts(pApp.page)).meta > 0 && !/refusé par le serveur/.test(await statusText(pApp.page)), await statusText(pApp.page));
      await pApp.page.unroute('**/api/**');
      await pApp.page.route('**/api/**', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Authentification requise' }) }));
      await pApp.page.locator('#syncbtn').click();
      await sleep(1500);
      check('401 JSON sans code de lien : pas d’effacement', (await pApp.page.locator('[data-slot]').count()) === 1 && (await idbCounts(pApp.page)).meta > 0);
      await pApp.ctx.close();
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignoré */ }
  }
  console.log(`\nRésultat : ${pass} réussi(s), ${fail} échec(s) sur ${pass + fail} vérifications.`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERREUR', e); try { server.kill(); } catch { /* ignoré */ } process.exit(2); });
