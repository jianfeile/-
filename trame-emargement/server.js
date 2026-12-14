'use strict';
// Trame · Émargement — serveur sans dépendance (Node >= 20).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Store } = require('./lib/store');
const { SITES, SITE_TZ, TIMEZONES, PARTS, sha256, safeEqual, validDate, validTime } = require('./lib/util');
const { completeness, renderSheet, renderCsv, PNG_RE, PATH_RE } = require('./lib/sheet');

const PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;
const HOST = process.env.HOST || '127.0.0.1';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const ORG_NAME = process.env.ORG_NAME || 'École Exemple de Management (démo)';
let ADMIN_TOKEN = process.env.ADMIN_TOKEN;
let generated = false;
if (!ADMIN_TOKEN) { ADMIN_TOKEN = crypto.randomBytes(18).toString('base64url'); generated = true; }

const PUBLIC = fs.realpathSync(path.join(__dirname, 'public'));
const MAX_SIG = 30 * 1024;
const MAX_SKEW_MS = 10 * 60 * 1000;
const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const store = new Store(DATA_DIR).load();
store.warnings.forEach((w) => console.warn('[avertissement]', w));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
  "manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

function secHeaders(res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
}
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function sendText(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body), ...extra });
  res.end(body);
}
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) { reject(new HttpError(413, 'Corps de requête trop volumineux')); req.resume(); return; }
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Corps de requête trop volumineux')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req, limit) {
  const ct = String(req.headers['content-type'] || '');
  if (!/^application\/json/i.test(ct)) throw new HttpError(415, 'Content-Type application/json requis');
  const raw = await readBody(req, limit);
  try { const v = JSON.parse(raw); if (v === null || typeof v !== 'object') throw new Error(); return v; } catch { throw new HttpError(400, 'JSON invalide'); }
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignoré */ } }
  }
  return out;
}
function isAdmin(req) {
  const h = String(req.headers.authorization || '');
  const t = h.startsWith('Bearer ') ? h.slice(7) : parseCookies(req).trame_admin;
  return !!t && safeEqual(t, ADMIN_TOKEN);
}
function requireAdmin(req) { if (!isAdmin(req)) throw new HttpError(401, 'Authentification administrateur requise'); }
function trainerSession(req) {
  const h = String(req.headers.authorization || '');
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const sid = t ? store.tokenSession(t) : null;
  if (!sid || !store.sessions.get(sid)) throw new HttpError(401, 'Lien formateur invalide');
  return store.sessions.get(sid);
}

// ---------- Validation ----------
function cleanName(s, max = 100) {
  if (typeof s !== 'string') return null;
  const v = s.normalize('NFC').replace(/\s+/g, ' ').trim();
  return v && v.length <= max ? v : null;
}
function validateSessionInput(b) {
  const title = cleanName(b.title, 120);
  if (!title) return 'Titre requis (120 caractères max.)';
  if (!SITES.includes(b.site)) return 'Site invalide (Paris, Lyon ou Abidjan)';
  const timezone = b.timezone || SITE_TZ[b.site];
  if (!TIMEZONES.includes(timezone)) return 'Fuseau horaire invalide';
  if (!Array.isArray(b.slots) || !b.slots.length || b.slots.length > 200) return 'Entre 1 et 200 demi-journées requises';
  const slots = [];
  const seen = new Set();
  for (const s of b.slots) {
    if (!s || !validDate(s.date) || !PARTS.includes(s.part) || !validTime(s.start) || !validTime(s.end) || s.start >= s.end) return 'Demi-journée invalide';
    const id = `${s.date}-${s.part === 'matin' ? 'm' : 'a'}`;
    if (seen.has(id)) return 'Demi-journée en double : ' + id;
    seen.add(id);
    slots.push({ id, date: s.date, part: s.part, start: s.start, end: s.end });
  }
  slots.sort((a, b) => (a.date + (a.part === 'matin' ? 0 : 1)).localeCompare(b.date + (b.part === 'matin' ? 0 : 1)));
  if (!Array.isArray(b.learners) || !b.learners.length || b.learners.length > 300) return 'Entre 1 et 300 apprenants requis';
  const learners = [];
  for (const n of b.learners) {
    const name = cleanName(typeof n === 'string' ? n : n && n.name);
    if (!name) return 'Nom d’apprenant invalide';
    learners.push({ id: 'p_' + crypto.randomBytes(5).toString('hex'), name });
  }
  const tname = cleanName(b.trainerName || b.trainer || 'Formateur');
  if (!tname) return 'Nom du formateur invalide';
  return {
    id: 'ses_' + crypto.randomBytes(5).toString('hex'), org: ORG_NAME, title, site: b.site, timezone, slots, learners,
    trainer: { id: 't_' + crypto.randomBytes(5).toString('hex'), name: tname }, createdAt: new Date().toISOString(),
  };
}

function validateEvent(ev, session) {
  if (!ev || typeof ev !== 'object') return 'événement invalide';
  if (typeof ev.id !== 'string' || !UUID4.test(ev.id)) return 'id (UUID v4) invalide';
  if (ev.sessionId !== session.id) return 'session différente du lien formateur';
  if (!session.slots.some((s) => s.id === ev.slotId)) return 'demi-journée inconnue';
  const isTrainer = ev.personId === session.trainer.id;
  if (!isTrainer && !session.learners.some((l) => l.id === ev.personId)) return 'personne inconnue';
  if (ev.role !== (isTrainer ? 'formateur' : 'apprenant')) return 'rôle incohérent';
  if (ev.status !== 'présent' && ev.status !== 'absent') return 'statut invalide';
  if (isTrainer && ev.status !== 'présent') return 'le formateur ne peut que signer';
  if (ev.status === 'présent') {
    const s = ev.signature;
    if (typeof s !== 'string' || !s) return 'signature requise';
    if (s.length > MAX_SIG) return 'signature trop volumineuse (30 Ko max.)';
    if (s.startsWith('data:')) {
      if (!PNG_RE.test(s)) return 'signature PNG invalide';
      if (!Buffer.from(s.slice(22), 'base64').subarray(0, 8).equals(PNG_MAGIC)) return 'signature PNG invalide';
    } else if (!PATH_RE.test(s)) return 'signature invalide';
  } else if (ev.signature !== null && ev.signature !== undefined && ev.signature !== '') return 'une absence ne porte pas de signature';
  if (typeof ev.signedAt !== 'string' || Number.isNaN(Date.parse(ev.signedAt))) return 'signedAt invalide';
  if (typeof ev.deviceId !== 'string' || !/^[\w-]{8,64}$/.test(ev.deviceId)) return 'deviceId invalide';
  if (typeof ev.appVersion !== 'string' || ev.appVersion.length > 20) return 'appVersion invalide';
  return null;
}
function cleanEvent(ev) {
  const out = {
    id: ev.id.toLowerCase(), sessionId: ev.sessionId, slotId: ev.slotId, personId: ev.personId, role: ev.role, status: ev.status,
    signature: ev.status === 'présent' ? ev.signature : null, signedAt: new Date(ev.signedAt).toISOString(),
    deviceId: ev.deviceId, appVersion: ev.appVersion,
  };
  if (ev.offline === true) out.offline = true;
  return out;
}

// ---------- Routes API ----------
function sessionSummary(s) {
  return { id: s.id, org: s.org, title: s.title, site: s.site, timezone: s.timezone, createdAt: s.createdAt,
    slots: s.slots, learners: s.learners, trainer: s.trainer, completeness: completeness(store, s),
    trainerLinks: store.tokens.filter((t) => t.sessionId === s.id).length };
}

function rosterFor(session) {
  const states = {};
  for (const slot of session.slots) {
    for (const p of [...session.learners, session.trainer]) {
      const e = store.effective(session.id, slot.id, p.id);
      if (e) states[`${slot.id}|${p.id}`] = { status: e.rec.data.status, signedAt: e.rec.data.signedAt };
    }
  }
  return { org: session.org, session: { id: session.id, title: session.title, site: session.site, timezone: session.timezone },
    slots: session.slots, learners: session.learners, trainer: session.trainer, states, serverTime: new Date().toISOString() };
}

async function handleApi(req, res, url) {
  const m = req.method;
  const p = url.pathname;
  let mm;

  if (p === '/api/health' && m === 'GET') return sendJson(res, 200, { ok: true, seq: store.seq });

  if (p === '/api/admin/login' && m === 'POST') {
    const b = await readJson(req, 4096);
    if (typeof b.token !== 'string' || !safeEqual(b.token, ADMIN_TOKEN)) {
      await new Promise((r) => setTimeout(r, 600));
      throw new HttpError(401, 'Mot de passe incorrect');
    }
    const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
    res.setHeader('Set-Cookie', `trame_admin=${encodeURIComponent(ADMIN_TOKEN)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure ? '; Secure' : ''}`);
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/admin/logout' && m === 'POST') {
    res.setHeader('Set-Cookie', 'trame_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/admin/me' && m === 'GET') { requireAdmin(req); return sendJson(res, 200, { ok: true, org: ORG_NAME }); }

  if (p === '/api/admin/sessions' && m === 'GET') {
    requireAdmin(req);
    return sendJson(res, 200, { sessions: [...store.sessions.values()].map(sessionSummary) });
  }
  if (p === '/api/admin/sessions' && m === 'POST') {
    requireAdmin(req);
    const v = validateSessionInput(await readJson(req, 256 * 1024));
    if (typeof v === 'string') throw new HttpError(400, v);
    store.append([{ type: 'session', data: v }]);
    return sendJson(res, 201, { session: sessionSummary(v) });
  }
  if ((mm = p.match(/^\/api\/admin\/sessions\/([\w-]+)\/trainer-link$/)) && m === 'POST') {
    requireAdmin(req);
    const s = store.sessions.get(mm[1]);
    if (!s) throw new HttpError(404, 'Session introuvable');
    const token = crypto.randomBytes(16).toString('hex'); // 128 bits
    store.append([{ type: 'trainer_token', data: { sessionId: s.id, hash: sha256(token), label: 'formateur', createdAt: new Date().toISOString() } }]);
    return sendJson(res, 201, { token, path: `/app/#${token}` });
  }
  if ((mm = p.match(/^\/api\/admin\/sessions\/([\w-]+)\/slots\/([\w-]+)\/sheet$/)) && m === 'GET') {
    requireAdmin(req);
    const s = store.sessions.get(mm[1]);
    const slot = s && s.slots.find((x) => x.id === mm[2]);
    if (!slot) throw new HttpError(404, 'Demi-journée introuvable');
    return sendText(res, 200, 'text/html; charset=utf-8', renderSheet(store, s, slot));
  }
  if ((mm = p.match(/^\/api\/admin\/sessions\/([\w-]+)\/export\.csv$/)) && m === 'GET') {
    requireAdmin(req);
    const s = store.sessions.get(mm[1]);
    if (!s) throw new HttpError(404, 'Session introuvable');
    return sendText(res, 200, 'text/csv; charset=utf-8', renderCsv(store, s), { 'Content-Disposition': `attachment; filename="emargement-${s.id}.csv"` });
  }
  if (p === '/api/verify' && m === 'GET') { requireAdmin(req); return sendJson(res, 200, store.verify()); }
  if (p === '/api/export/events' && m === 'GET') {
    requireAdmin(req);
    const since = Number(url.searchParams.get('since') || 0);
    if (!Number.isInteger(since) || since < 0) throw new HttpError(400, 'since invalide');
    const events = store.signatures.filter((r) => r.seq > since).map((r) => ({ seq: r.seq, receivedAt: r.receivedAt, flags: r.flags || [], hash: r.hash, event: r.data }));
    return sendJson(res, 200, { since, lastSeq: store.seq, events });
  }

  if (p === '/api/session' && m === 'GET') return sendJson(res, 200, rosterFor(trainerSession(req)));

  if (p === '/api/sync' && m === 'POST') {
    const session = trainerSession(req);
    const b = await readJson(req, 3 * 1024 * 1024);
    if (!Array.isArray(b.events) || b.events.length > 100) throw new HttpError(400, 'events : tableau de 100 éléments max.');
    const now = Date.now();
    const accepted = [];
    const known = [];
    const rejected = [];
    const items = [];
    const batchIds = new Set();
    for (const ev of b.events) {
      const err = validateEvent(ev, session);
      if (err) { rejected.push({ id: ev && typeof ev.id === 'string' ? ev.id : null, reason: err }); continue; }
      const c = cleanEvent(ev);
      if (store.sigIds.has(c.id) || batchIds.has(c.id)) { known.push(c.id); continue; }
      batchIds.add(c.id);
      const flags = [];
      const signed = Date.parse(c.signedAt);
      if (now - signed < -MAX_SKEW_MS) flags.push('horloge_en_avance');
      if (signed < now - 45 * 24 * 3600 * 1000) flags.push('horloge_suspecte');
      items.push({ type: 'signature', data: c, flags, receivedAt: new Date(now).toISOString() });
      accepted.push(c.id);
    }
    if (items.length) store.append(items); // fsync avant l'accusé de réception
    return sendJson(res, 200, { accepted, known, rejected, seq: store.seq });
  }

  throw new HttpError(404, 'Route inconnue');
}

// ---------- Statique ----------
function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Méthode non autorisée');
  let p;
  try { p = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'Chemin invalide'); }
  if (p.includes('\0') || p.split('/').some((seg) => seg.startsWith('.') || seg === '..')) throw new HttpError(404, 'Introuvable');
  if (p === '/') { res.writeHead(302, { Location: '/admin/' }); return res.end(); }
  const rel = p.endsWith('/') ? p + 'index.html' : p;
  const full = path.resolve(PUBLIC, '.' + rel);
  if (full !== PUBLIC && !full.startsWith(PUBLIC + path.sep)) throw new HttpError(403, 'Accès interdit');
  let real;
  try { real = fs.realpathSync(full); } catch { throw new HttpError(404, 'Introuvable'); }
  if (!real.startsWith(PUBLIC + path.sep)) throw new HttpError(403, 'Accès interdit');
  const st = fs.statSync(real);
  if (st.isDirectory()) { res.writeHead(301, { Location: p.replace(/\/?$/, '/') }); return res.end(); }
  const headers = { 'Content-Type': MIME[path.extname(real).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' };
  if (path.basename(real) === 'sw.js') headers['Service-Worker-Allowed'] = '/app/';
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(real).pipe(res);
}

const server = http.createServer(async (req, res) => {
  secHeaders(res);
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else serveStatic(req, res, url.pathname);
  } catch (e) {
    if (res.headersSent) { res.end(); return; }
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    sendJson(res, status, { error: status === 500 ? 'Erreur interne' : e.message });
  }
});
server.requestTimeout = 30000;

server.listen(PORT, HOST, () => {
  const addr = server.address();
  console.log(`Trame · Émargement — écoute sur http://${HOST}:${addr.port}`);
  console.log(`Données : ${DATA_DIR} (${store.sessions.size} session(s), ${store.signatures.length} signature(s), tête ${store.head.slice(0, 12)}…)`);
  if (generated) console.log(`ADMIN_TOKEN absent : jeton généré pour ce démarrage → ${ADMIN_TOKEN}`);
  else console.log('Administration : /admin/ (mot de passe = ADMIN_TOKEN)');
});

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1000).unref(); });
