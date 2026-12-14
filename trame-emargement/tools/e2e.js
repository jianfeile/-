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

async function api(method, p, body, token = ADMIN, extra = {}) {
  const r = await fetch(base + p, { method, headers: { Authorization: 'Bearer ' + token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra }, body: body !== undefined ? JSON.stringify(body) : undefined });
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
const statusText = (page) => page.locator('#statustext').innerText();
async function waitStatus(page, re, timeout = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { const t = await statusText(page); if (re.test(t)) return t; await sleep(250); }
  return statusText(page);
}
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
    check('export Abidjan : 08:30 ; export Paris : 09:30', /class="time">08:30/.test(shC) && /class="time">09:30/.test(shD));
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
  } finally {
    await browser.close();
    server.kill('SIGTERM');
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignoré */ }
  }
  console.log(`\nRésultat : ${pass} réussi(s), ${fail} échec(s) sur ${pass + fail} vérifications.`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERREUR', e); try { server.kill(); } catch { /* ignoré */ } process.exit(2); });
