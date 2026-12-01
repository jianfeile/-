// Usage tracking, the seller's admin page and corrections to the question bank. Needs the D1 binding DB (see store.mjs).
//
//   POST /api/sync     from the app, now and then: who this device is and how far its owner is
//   GET  /api/patches  from the app: corrections made in the admin page since the bank file was built
//   POST /api/admin    { key: ADMIN_KEY, op, ... } for the admin page
//
// Settings: DB (D1 binding), CONTENT_KEY (corrections to paid questions are encrypted with it), ADMIN_KEY.
import { codeIsValid, normCode, makeCode, fmtCode } from './unlock-core.mjs';
import { ensure, clip, refOk, parisDay, deviceLimit } from './store.mjs';
import { authorize, statusOf, addDevice } from './auth.mjs';

const enc = new TextEncoder();
const json = (obj, status = 200, extra) => new Response(JSON.stringify(obj), {
  status, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }, extra || {}),
});
const MAX_BODY = 400000;
const FIELDS = { q: 'text', qz: 'text', e: 'text', o: 'four', oz: 'four' };     // what a correction may change

async function readBody(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try { const b = JSON.parse(text); return b && typeof b === 'object' ? b : null; } catch { return null; }
}
const b64 = (u) => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const num = (v, max) => (Number.isFinite(v) && v >= 0 ? Math.min(Math.floor(v), max) : 0);

// ---------------------------------------------------------------- /api/sync
function tidySum(x) {
  x = x && typeof x === 'object' ? x : {};
  return { demo: num(x.demo, 1), wx: num(x.wx, 1), nodate: num(x.nodate, 1), seen: num(x.seen, 9999), ok: num(x.ok, 9999), miss: num(x.miss, 9999), ans: num(x.ans, 999999), pool: num(x.pool, 9999), exams: num(x.exams, 99), best: num(x.best, 99), bestN: num(x.bestN, 99) };
}
function tidyState(x) {
  x = x && typeof x === 'object' ? x : {};
  const stats = {}, days = {};
  let n = 0;
  for (const [id, s] of Object.entries(x.stats && typeof x.stats === 'object' ? x.stats : {})) {
    if (++n > 3000) break;
    if (/^[A-Za-z0-9_-]{1,16}$/.test(id) && Array.isArray(s)) stats[id] = s.slice(0, 5).map((v) => num(v, 1e13));
  }
  for (const [k, d] of Object.entries(x.days && typeof x.days === 'object' ? x.days : {})) {
    if (/^\d{4}-\d\d-\d\d$/.test(k) && Array.isArray(d)) days[k] = [num(d[0], 9999), num(d[1], 9999)];
  }
  const exams = (Array.isArray(x.exams) ? x.exams : []).slice(0, 10).map((e) => {
    const out = { ts: num(e && e.ts, 1e13), target: clip(e && e.target, 8), mini: !!(e && e.mini), score: num(e && e.score, 99), n: num(e && e.n, 99), passAt: num(e && e.passAt, 99), secs: num(e && e.secs, 99999) };
    // the detail the result page shows: per theme [right, asked], per question [id, answer given, option order]
    if (e && e.th && typeof e.th === 'object') { out.th = {}; for (const [t, v] of Object.entries(e.th).slice(0, 12)) if (/^[a-z]{1,16}$/.test(t) && Array.isArray(v)) out.th[t] = [num(v[0], 99), num(v[1], 99)]; }
    if (e && Array.isArray(e.items)) out.items = e.items.slice(0, 60).filter((it) => Array.isArray(it) && /^[A-Za-z0-9_-]{1,16}$/.test(String(it[0]))).map((it) => [String(it[0]), Math.max(-1, num(it[1], 3)), clip(String(it[2] || ''), 4)]);
    return out;
  });
  return { stats, days, exams };
}
// what two devices of the same person know, put together: per question the newer record, per day the larger count,
// exams by their time; anything from before a reset is dropped
function since(x, resetAt) {
  if (!resetAt) return x;
  const day = parisDay(resetAt), stats = {}, days = {};
  for (const [id, s] of Object.entries(x.stats)) if ((s[4] || 0) >= resetAt) stats[id] = s;
  for (const [k, d] of Object.entries(x.days)) if (k >= day) days[k] = d;
  return { stats, days, exams: x.exams.filter((e) => e.ts >= resetAt) };
}
export function mergeState(a, b, resetAt) {
  a = since(tidyState(a), resetAt); b = since(tidyState(b), resetAt);
  const stats = Object.assign({}, a.stats), days = Object.assign({}, a.days), seen = {};
  for (const [id, s] of Object.entries(b.stats)) { const o = stats[id]; if (!o || (s[4] || 0) > (o[4] || 0) || ((s[4] || 0) === (o[4] || 0) && s[0] > o[0])) stats[id] = s; }
  for (const [k, d] of Object.entries(b.days)) { const o = days[k]; days[k] = o ? [Math.max(o[0], d[0]), Math.max(o[1], d[1])] : d; }
  const exams = a.exams.concat(b.exams).filter((e) => (seen[e.ts] ? false : (seen[e.ts] = 1))).sort((x, y) => y.ts - x.ts).slice(0, 10);
  return { stats, days, exams };
}
export async function sync(request, env, cf) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const d = await ensure(env);
  if (!d) return json({ error: 'not_configured' }, 503);
  const body = await readBody(request);
  if (!body || typeof body.device !== 'string' || !/^[a-f0-9]{16,32}$/.test(body.device)) return json({ error: 'bad_request' }, 400);
  const code = normCode(body.code);
  const buyer = !!(code && env.CONTENT_KEY && await codeIsValid(env, code));
  let login = typeof body.login === 'string' ? body.login.trim().toLowerCase() : '';
  if (!(login.length <= 120 && (/^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/.test(login) || /^\+?\d{6,15}$/.test(login)))) login = '';
  const id = buyer ? 'b:' + code : (login ? 'u:' + login : 'v:' + body.device), now = Date.now(), optin = body.optin ? 1 : 0;
  const ref = refOk(body.ref), geo = cf || {};
  const level = /^[a-z]{2,4}$/.test(body.level || '') ? body.level : '';
  const examDate = /^\d{4}-\d\d-\d\d$/.test(body.examDate || '') ? body.examDate : '';
  const stmts = [];
  // the same person as the visitor this device was until now (and, once they pay, as the account they signed in with):
  // keep when they first came and who sent them, drop the earlier line
  const earlier = ['v:' + body.device].concat(buyer && login ? ['u:' + login] : []).filter((x) => x !== id);
  for (const old of earlier) {
    const was = await d.prepare('SELECT created, ref FROM users WHERE id = ?1').bind(old).first();
    if (was) {
      stmts.push(d.prepare(`INSERT INTO users (id, ref, created, last_seen) VALUES (?1, ?2, ?3, ?4)
        ON CONFLICT(id) DO UPDATE SET created = MIN(users.created, excluded.created), ref = CASE WHEN users.ref IS NULL OR users.ref = '' THEN excluded.ref ELSE users.ref END`)
        .bind(id, refOk(was.ref), was.created || now, now));
      stmts.push(d.prepare('UPDATE days SET user = ?1 WHERE user = ?2 AND day NOT IN (SELECT day FROM days WHERE user = ?1)').bind(id, old));
      stmts.push(d.prepare('DELETE FROM days WHERE user = ?1').bind(old));
      stmts.push(d.prepare('DELETE FROM users WHERE id = ?1').bind(old));
    }
  }
  // progress: what this device knows, put together with what the same person did on other devices
  const had = await d.prepare('SELECT state, reset_at FROM users WHERE id = ?1').bind(id).first();
  const resetAt = Math.max(num(body.resetAt, 1e13), num(had && had.reset_at, 1e13));
  let stored = null; try { stored = had && had.state ? JSON.parse(had.state) : null; } catch { /* start from this device */ }
  const state = mergeState(stored, body.state, resetAt);
  stmts.push(d.prepare(`INSERT INTO users (id, ref, device, created, last_seen, country, city, ua, level, exam_date, unlocked, sum, state, login, optin, reset_at)
    VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
    ON CONFLICT(id) DO UPDATE SET ref = CASE WHEN users.ref IS NULL OR users.ref = '' THEN excluded.ref ELSE users.ref END,
      device = excluded.device, last_seen = excluded.last_seen, country = excluded.country, city = excluded.city, ua = excluded.ua,
      level = excluded.level, exam_date = excluded.exam_date, unlocked = excluded.unlocked, sum = excluded.sum, state = excluded.state,
      login = CASE WHEN excluded.login != '' THEN excluded.login ELSE users.login END, optin = excluded.optin, reset_at = excluded.reset_at`)
    .bind(id, ref, body.device, now, clip(geo.country, 8), clip(geo.city, 80), clip(request.headers.get('user-agent') || '', 200), level, examDate,
      buyer || body.unlocked ? 1 : 0, JSON.stringify(tidySum(body.sum)), JSON.stringify(state), login, optin, resetAt));
  stmts.push(d.prepare('INSERT INTO days (user, day, n) VALUES (?1, ?2, 1) ON CONFLICT(user, day) DO UPDATE SET n = n + 1').bind(id, parisDay(now)));
  await d.batch(stmts);
  return json(body.pull ? { ok: true, state, resetAt } : { ok: true });
}

// ---------------------------------------------------------------- /api/patches
function tidyPatch(data) {
  const out = {};
  for (const [k, kind] of Object.entries(FIELDS)) {
    const v = data ? data[k] : undefined;
    if (v === undefined) continue;
    if (kind === 'text') { if (typeof v !== 'string' || !v.trim() || v.length > 4000) return null; out[k] = v.trim(); }
    else { if (!Array.isArray(v) || v.length !== 4 || v.some((x) => typeof x !== 'string' || !x.trim() || x.length > 600)) return null; out[k] = v.map((x) => x.trim()); }
  }
  return Object.keys(out).length ? out : null;
}
export async function patches(request, env) {
  if (request.method !== 'GET') return json({ error: 'method' }, 405);
  const d = await ensure(env);
  if (!d) return json({ ok: true, v: 0, free: {}, paid: null });
  const rows = (await d.prepare('SELECT qid, free, data, t FROM patches').all()).results || [];
  const free = {}, paid = {};
  let v = 0;
  for (const r of rows) { (r.free ? free : paid)[r.qid] = JSON.parse(r.data); v = Math.max(v, r.t); }
  let sealed = null;
  if (Object.keys(paid).length && env.CONTENT_KEY) {
    const key = await crypto.subtle.importKey('raw', unb64(env.CONTENT_KEY), { name: 'AES-GCM' }, false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    sealed = { iv: b64(iv), ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(paid))))) };
  }
  return json({ ok: true, v, free, paid: sealed }, 200, { 'cache-control': 'public, max-age=60' });
}

// ---------------------------------------------------------------- backups
async function dump(d) {
  const all = async (q) => (await d.prepare(q).all()).results || [];
  return { ok: true, at: Date.now(), users: await all('SELECT * FROM users'), days: await all('SELECT * FROM days'), patches: await all('SELECT * FROM patches'),
    codes: await all('SELECT * FROM codes'), code_devices: await all('SELECT * FROM code_devices'), refs: await all('SELECT * FROM refs'),
    devices: await all('SELECT id, pattern IS NOT NULL AS has_pattern, label, created, last, fails FROM devices') };
}
// /api/backup: the same export for a machine that fetches it on a schedule (a private repository's workflow), with its own
// key in the Authorization header: "Bearer <BACKUP_KEY>". The key opens nothing else. Without BACKUP_KEY the address does not exist.
export async function backup(request, env) {
  const key = (env && env.BACKUP_KEY) || '';
  if (!key || key.length < 24) return json({ error: 'not_found' }, 404);
  const given = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const a = enc.encode(given), b = enc.encode(key);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  if (diff) { await new Promise((r) => setTimeout(r, 800)); return json({ error: 'forbidden' }, 403); }
  const d = await ensure(env);
  if (!d) return json({ error: 'no_database' }, 503);
  return json(await dump(d), 200, { 'cache-control': 'no-store' });
}

// ---------------------------------------------------------------- /api/admin
const viewKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const LIST = 'id, login, optin, email, ref, created, paid_at, last_seen, country, city, ua, level, exam_date, unlocked, sum, (SELECT COUNT(*) FROM days WHERE days.user = users.id) AS days';
export async function admin(request, env) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const body = await readBody(request);
  const auth = await authorize(body, env);
  if (!auth.ok) return json(Object.assign({ error: auth.error }, auth.left ? { left: auth.left } : {}), statusOf(auth.error));
  const op = body.op;
  if (op === 'login') return json({ ok: true, token: auth.token || body.token, exp: auth.exp || 0 });
  const d = await ensure(env);
  if (!d) return json({ error: 'no_database' }, 503);
  if (op === 'users') {
    const rows = (await d.prepare('SELECT ' + LIST + ' FROM users ORDER BY last_seen DESC LIMIT 3000').all()).results || [];
    return json({ ok: true, users: rows.map((r) => Object.assign(r, { sum: r.sum ? JSON.parse(r.sum) : null })) });
  }
  if (op === 'user') {
    const r = await d.prepare('SELECT ' + LIST + ', state FROM users WHERE id = ?1').bind(String(body.id || '')).first();
    if (!r) return json({ error: 'not_found' }, 404);
    const days = (await d.prepare('SELECT day, n FROM days WHERE user = ?1 ORDER BY day DESC LIMIT 400').bind(r.id).all()).results || [];
    const devList = r.id.startsWith('b:') ? (await d.prepare('SELECT device, t, ua, city, country FROM code_devices WHERE code = ?1 ORDER BY t').bind(r.id.slice(2)).all()).results || [] : [];
    return json({ ok: true, devices: devList.length, deviceList: devList.map((x) => ({ device: String(x.device).slice(0, 6), t: x.t, ua: x.ua || '', city: x.city || '', country: x.country || '' })), limit: deviceLimit(env), user: Object.assign(r, { sum: r.sum ? JSON.parse(r.sum) : null, state: r.state ? JSON.parse(r.state) : null }), days });
  }
  if (op === 'user-del') {          // someone asked for their record to be erased
    const id = String(body.id || '');
    await d.batch([d.prepare('DELETE FROM days WHERE user = ?1').bind(id), d.prepare('DELETE FROM users WHERE id = ?1').bind(id)]);
    return json({ ok: true });
  }
  if (op === 'device-add') {       // only within a quarter of an hour of a sign-in with the password: a pattern cannot be used to add devices
    if (auth.kind !== 'f' || Date.now() - auth.issued > 15 * 60000) return json({ error: 'full_login_needed' }, 403);
    const r = await addDevice(env, body.pattern, request.headers.get('user-agent') || '');
    return json(r, r.ok ? 200 : 400);
  }
  if (op === 'devices') {
    const rows = (await d.prepare('SELECT id, label, created, last FROM devices ORDER BY last DESC').all()).results || [];
    return json({ ok: true, devices: rows });
  }
  if (op === 'device-del') {
    await d.prepare('DELETE FROM devices WHERE id = ?1').bind(String(body.id || '')).run();
    return json({ ok: true });
  }
  if (op === 'refs') {
    // every referrer has a page of their own: kaocivique.com/partner#<view>. Made here for those who have none yet.
    const missing = (await d.prepare("SELECT code FROM refs WHERE view IS NULL OR view = ''").all()).results || [];
    if (missing.length) await d.batch(missing.map((r) => d.prepare('UPDATE refs SET view = ?2 WHERE code = ?1').bind(r.code, viewKey())));
    const rows = (await d.prepare('SELECT code, name, pct, created, view FROM refs ORDER BY created DESC LIMIT 2000').all()).results || [];
    return json({ ok: true, refs: rows });
  }
  if (op === 'ref-set') {          // a new referrer (the code is made up here unless one is given), or new details for one
    const name = clip(body.name, 60).trim(), pct = Math.max(0, Math.min(100, Math.round(Number(body.pct)) || 0));
    if (!name) return json({ error: 'bad_request' }, 400);
    let code = typeof body.code === 'string' ? body.code.trim() : '';
    if (code && !refOk(code)) return json({ error: 'bad_code' }, 400);
    if (!code) {
      const A = 'abcdefghjkmnpqrstuvwxyz23456789';
      for (let tries = 0; tries < 20 && !code; tries++) {
        const c = Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => A[b % A.length]).join('');
        if (!(await d.prepare('SELECT 1 AS x FROM refs WHERE code = ?1').bind(c).first())) code = c;
      }
      if (!code) return json({ error: 'server' }, 500);
    } else if (body.fresh && await d.prepare('SELECT 1 AS x FROM refs WHERE code = ?1').bind(code).first()) return json({ error: 'taken' }, 409);
    await d.prepare('INSERT INTO refs (code, name, pct, created, view) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(code) DO UPDATE SET name = excluded.name, pct = excluded.pct').bind(code, name, pct, Date.now(), viewKey()).run();
    const row = await d.prepare('SELECT view FROM refs WHERE code = ?1').bind(code).first();
    return json({ ok: true, code, view: row ? row.view : '' });
  }
  if (op === 'ref-view-new') {     // the referrer's page link leaked or should stop working: a new one, the old one dies
    const view = viewKey();
    await d.prepare('UPDATE refs SET view = ?2 WHERE code = ?1').bind(String(body.code || ''), view).run();
    return json({ ok: true, view });
  }
  if (op === 'ref-del') {          // the link keeps working and past visits stay counted; the name just leaves the list
    await d.prepare('DELETE FROM refs WHERE code = ?1').bind(String(body.code || '')).run();
    return json({ ok: true });
  }
  if (op === 'codes') {
    const rows = (await d.prepare('SELECT code, note, created, used_at, used_by, revoked FROM codes ORDER BY created DESC LIMIT 2000').all()).results || [];
    return json({ ok: true, codes: rows.map((r) => Object.assign(r, { code: fmtCode(r.code), revoked: !!r.revoked })) });
  }
  if (op === 'code-new') {
    if (!env.CONTENT_KEY) return json({ error: 'not_configured' }, 503);
    const n = Math.max(1, Math.min(50, Math.floor(Number(body.n) || 1))), note = clip(body.note, 80), made = [], now = Date.now();
    for (let i = 0; i < n; i++) made.push(await makeCode(env));
    await d.batch(made.map((c) => d.prepare('INSERT OR IGNORE INTO codes (code, note, created) VALUES (?1, ?2, ?3)').bind(c, note, now)));
    return json({ ok: true, codes: made.map(fmtCode) });
  }
  if (op === 'code-del' || op === 'code-reset') {
    const code = normCode(body.code);
    if (!code) return json({ error: 'bad_request' }, 400);
    if (op === 'code-reset') await d.batch([d.prepare('UPDATE codes SET used_by = NULL, used_at = NULL WHERE code = ?1').bind(code), d.prepare('DELETE FROM code_devices WHERE code = ?1').bind(code)]);   // a buyer changed phone
    // cancelling also works for a code issued after a payment, which is not in the list until now
    else await d.prepare('INSERT INTO codes (code, note, created, revoked) VALUES (?1, ?2, ?3, 1) ON CONFLICT(code) DO UPDATE SET revoked = 1').bind(code, '付款后发的码', Date.now()).run();
    return json({ ok: true });
  }
  if (op === 'export') return json(await dump(d));           // a backup: every table as it is (admin device secrets left out)
  if (op === 'key') return json({ ok: true, k: env.CONTENT_KEY || '' });         // the admin page opens the bank file with it, to show the questions
  if (op === 'patches') {
    const rows = (await d.prepare('SELECT qid, free, data, t FROM patches ORDER BY t DESC').all()).results || [];
    return json({ ok: true, patches: rows.map((r) => ({ qid: r.qid, free: !!r.free, data: JSON.parse(r.data), t: r.t })) });
  }
  if (op === 'patch-set') {
    const data = tidyPatch(body.data);
    if (typeof body.qid !== 'string' || !/^[A-Za-z0-9_-]{1,16}$/.test(body.qid) || !data) return json({ error: 'bad_request' }, 400);
    await d.prepare('INSERT INTO patches (qid, free, data, t) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(qid) DO UPDATE SET free = excluded.free, data = excluded.data, t = excluded.t')
      .bind(body.qid, body.free ? 1 : 0, JSON.stringify(data), Date.now()).run();
    return json({ ok: true });
  }
  if (op === 'patch-del') {
    await d.prepare('DELETE FROM patches WHERE qid = ?1').bind(String(body.qid || '')).run();
    return json({ ok: true });
  }
  return json({ error: 'bad_request' }, 400);
}
