'use strict';
// Journal append-only (JSONL) chaîné par hachage + état dérivé reconstruit au démarrage.
// Le fichier du journal n'est JAMAIS modifié automatiquement en cas d'anomalie : le serveur démarre
// alors en lecture seule (mode dégradé) ; une troncature n'est faite que si elle est prouvée sûre
// (ligne finale incomplète d'un arrêt brutal, ancrage cohérent) ou demandée (RECOVER=quarantine),
// et l'original est toujours conservé dans un fichier de quarantaine.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { sha256, canonical } = require('./util');

const GENESIS = '0'.repeat(64);
// Drapeaux qui rendent l'heure de signature peu fiable : un enregistrement fiable passe avant.
const UNRELIABLE = ['horloge_suspecte', 'horloge_en_avance', 'ecart_horloge', 'hors_creneau'];

function hashRecord(prev, rec) {
  const { hash, ...rest } = rec; // eslint-disable-line no-unused-vars
  return sha256(prev + canonical(rest));
}
// Plus le score est bas, plus l'heure de signature est fiable (0 = aucun drapeau d'horloge).
const WEIGHT = { horloge_suspecte: 4, hors_creneau: 2, horloge_en_avance: 1, ecart_horloge: 1 };
const score = (r) => (r.flags || []).reduce((n, f) => n + (WEIGHT[f] || 0), 0);

class Store {
  constructor(dir, opts = {}) {
    this.dir = dir;
    this.file = path.join(dir, 'events.jsonl');
    this.anchorFile = path.join(dir, 'anchors.jsonl');
    this.recover = opts.recover === 'quarantine';
    this.seq = 0;
    this.head = GENESIS;
    this.hashes = []; // hashes[i] = empreinte du seq i+1
    this.sessions = new Map();
    this.tokens = []; // { sessionId, hash, label, createdAt, expiresAt, revokedAt }
    this.signatures = [];
    this.sigIds = new Map();
    this.byKey = new Map();
    this.warnings = [];
    this.readOnly = null; // chaîne de caractères = raison du mode lecture seule
  }

  static stamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }

  readAnchors() {
    const out = [];
    if (!fs.existsSync(this.anchorFile)) return null;
    const lines = fs.readFileSync(this.anchorFile, 'utf8').split('\n').filter((l) => l.trim());
    lines.forEach((l, i) => {
      try { const a = JSON.parse(l); if (Number.isInteger(a.seq) && typeof a.hash === 'string') out.push(a); } catch {
        if (i !== lines.length - 1) out.push({ bad: true });
      }
    });
    return out;
  }

  load() {
    fs.mkdirSync(this.dir, { recursive: true });
    let goodBytes = 0;
    let problem = null; // { reason, torn }
    if (fs.existsSync(this.file)) {
      const raw = fs.readFileSync(this.file, 'utf8');
      const lines = raw.split('\n');
      const lastNonBlank = (() => { for (let i = lines.length - 1; i >= 0; i--) if (lines[i].trim()) return i; return -1; })();
      let offset = 0;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const len = Buffer.byteLength(line) + 1;
        if (!line.trim()) { offset += len; continue; }
        let rec = null;
        try { rec = JSON.parse(line); } catch { /* traité plus bas */ }
        if (!rec || typeof rec !== 'object') { problem = { reason: `Journal : ligne ${i + 1} illisible`, torn: i === lastNonBlank }; break; }
        if (rec.seq !== this.seq + 1) { problem = { reason: `Journal : numéro de séquence discontinu à la ligne ${i + 1}`, torn: false }; break; }
        if (hashRecord(this.head, rec) !== rec.hash) { problem = { reason: `Journal : empreinte invalide à seq=${rec.seq}`, torn: false }; break; }
        this.head = rec.hash; this.seq = rec.seq; this.hashes.push(rec.hash);
        this.apply(rec);
        offset += len;
        goodBytes = offset;
      }
    }
    // Ancrages : tête de chaîne conservée à part, pour détecter une troncature ou une suppression.
    const anchors = this.readAnchors();
    let anchorOk = true;
    if (anchors) {
      for (const a of anchors) {
        if (a.bad) { anchorOk = false; if (!problem) problem = { reason: 'Fichier d’ancrage illisible', torn: false }; break; }
        if (a.seq > this.seq) {
          anchorOk = false;
          if (!problem || problem.torn) problem = { reason: `Journal tronqué ou supprimé : l’ancrage atteste ${a.seq} enregistrement(s), le journal n’en contient que ${this.seq}`, torn: false };
          break;
        }
        if (a.seq > 0 && this.hashes[a.seq - 1] !== a.hash) { anchorOk = false; problem = { reason: `Journal modifié : l’empreinte de seq=${a.seq} ne correspond plus à l’ancrage`, torn: false }; break; }
      }
    }
    if (problem) {
      const safeTorn = problem.torn && anchorOk && anchors !== null;
      if (safeTorn || this.recover) {
        const q = `${this.file}.quarantine-${Store.stamp()}`;
        fs.copyFileSync(this.file, q);
        fs.truncateSync(this.file, goodBytes);
        if (!safeTorn || !anchors || anchors.some((a) => a.bad || a.seq > this.seq)) {
          if (fs.existsSync(this.anchorFile)) fs.copyFileSync(this.anchorFile, `${this.anchorFile}.quarantine-${Store.stamp()}`);
          fs.writeFileSync(this.anchorFile, this.seq ? JSON.stringify({ seq: this.seq, hash: this.head, at: new Date().toISOString() }) + '\n' : '');
        }
        this.warnings.push(`${problem.reason}. Original conservé dans ${path.basename(q)} ; journal ramené à ${this.seq} enregistrement(s) valide(s).`);
        problem = null;
      } else {
        this.readOnly = problem.reason + '. Serveur en LECTURE SEULE : aucune signature n’est acceptée tant que le journal n’est pas examiné (restaurer la sauvegarde, ou relancer avec RECOVER=quarantine pour isoler la partie invalide).';
        this.warnings.push(this.readOnly);
      }
    }
    this.count = this.seq;
    if (!this.readOnly) {
      this.fd = fs.openSync(this.file, 'a');
      this.afd = fs.openSync(this.anchorFile, 'a');
      if (!anchors && this.seq) this.writeAnchor(); // premier démarrage sur un journal existant
    }
    return this;
  }

  writeAnchor() {
    try {
      fs.writeSync(this.afd, JSON.stringify({ seq: this.seq, hash: this.head, at: new Date().toISOString() }) + '\n');
      fs.fsyncSync(this.afd);
    } catch (e) { console.error('[avertissement] écriture de l’ancrage impossible :', e.message); }
  }

  apply(rec) {
    if (rec.type === 'session') this.sessions.set(rec.data.id, rec.data);
    else if (rec.type === 'trainer_token') this.tokens.push({ ...rec.data });
    else if (rec.type === 'trainer_token_revoked') {
      const t = this.tokens.find((x) => x.hash === rec.data.hash);
      if (t && !t.revokedAt) t.revokedAt = rec.receivedAt;
    } else if (rec.type === 'signature') {
      this.signatures.push(rec);
      this.sigIds.set(rec.data.id, rec);
      const k = `${rec.data.sessionId}|${rec.data.slotId}|${rec.data.personId}`;
      if (!this.byKey.has(k)) this.byKey.set(k, []);
      this.byKey.get(k).push(rec);
    }
  }

  // items : [{ type, data, flags?, receivedAt? }] — écrit en une fois puis fsync avant d'accuser réception.
  append(items) {
    if (this.readOnly) { const e = new Error('Serveur en lecture seule : journal à examiner'); e.status = 503; throw e; }
    const now = new Date().toISOString();
    let prev = this.head;
    let seq = this.seq;
    const out = [];
    let lines = '';
    for (const it of items) {
      seq += 1;
      const rec = { seq, receivedAt: it.receivedAt || now, type: it.type, data: it.data };
      if (it.flags && it.flags.length) rec.flags = it.flags;
      rec.hash = hashRecord(prev, rec);
      prev = rec.hash;
      lines += JSON.stringify(rec) + '\n';
      out.push(rec);
    }
    fs.writeSync(this.fd, lines);
    fs.fsyncSync(this.fd);
    this.head = prev;
    this.seq = seq;
    for (const r of out) { this.hashes.push(r.hash); this.apply(r); }
    this.writeAnchor();
    return out;
  }

  verify() {
    let prev = GENESIS;
    let n = 0;
    const hashes = [];
    const base = { seq: n, head: prev };
    if (fs.existsSync(this.file)) {
      for (const line of fs.readFileSync(this.file, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        n++;
        let rec;
        try { rec = JSON.parse(line); } catch { return { ok: false, count: n, brokenAt: n, reason: 'ligne illisible' }; }
        if (rec.seq !== n) return { ok: false, count: n, brokenAt: rec.seq, reason: 'numéro de séquence discontinu' };
        if (hashRecord(prev, rec) !== rec.hash) return { ok: false, count: n, brokenAt: rec.seq, reason: 'empreinte invalide' };
        prev = rec.hash; hashes.push(prev);
      }
    }
    base.seq = n; base.head = prev;
    const anchors = this.readAnchors() || [];
    for (const a of anchors) {
      if (a.bad) return { ok: false, count: n, reason: 'fichier d’ancrage illisible', ...base };
      if (a.seq > n) return { ok: false, count: n, brokenAt: n + 1, reason: `journal tronqué : l’ancrage atteste ${a.seq} enregistrement(s)`, ...base };
      if (a.seq > 0 && hashes[a.seq - 1] !== a.hash) return { ok: false, count: n, brokenAt: a.seq, reason: 'empreinte différente de l’ancrage', ...base };
    }
    if (this.readOnly) return { ok: false, count: n, reason: this.readOnly, degraded: true, ...base };
    return { ok: true, count: n, ...base };
  }

  tokenSession(token, nowMs = Date.now()) {
    const h = Buffer.from(sha256(String(token)), 'hex');
    let found = null;
    for (const t of this.tokens) { // parcours complet, comparaison à temps constant
      const a = Buffer.from(t.hash, 'hex');
      if (a.length === h.length && crypto.timingSafeEqual(a, h)) found = t;
    }
    if (!found || found.revokedAt) return null;
    if (found.expiresAt && Date.parse(found.expiresAt) < nowMs) return null;
    return found.sessionId;
  }
  // Motif précis d'un refus de jeton formateur (code renvoyé au client).
  tokenFailure(token, nowMs = Date.now()) {
    const h = sha256(String(token));
    const t = this.tokens.find((x) => x.hash === h);
    if (!t) return 'lien_invalide';
    if (t.revokedAt) return 'lien_revoque';
    if (t.expiresAt && Date.parse(t.expiresAt) < nowMs) return 'lien_expire';
    return 'lien_invalide';
  }

  // Enregistrement retenu : un événement « horloge_suspecte » ne prime jamais sur un autre. Parmi les candidats
  // restants, la correction la plus récente (ordre de réception, seq — jamais l'heure de l'appareil) l'emporte ;
  // sans correction, enregistrement à horloge la plus fiable, puis le plus ancien (signedAt, puis seq).
  // Tout reste dans le journal.
  effective(sessionId, slotId, personId) {
    const recs = this.byKey.get(`${sessionId}|${slotId}|${personId}`);
    if (!recs || !recs.length) return null;
    const suspect = (r) => (r.flags || []).includes('horloge_suspecte');
    const t = (r) => Date.parse(r.data.signedAt);
    const oldest = (a, b) => (score(a) - score(b)) || (t(a) - t(b)) || (a.seq - b.seq);
    const clean = recs.filter((r) => !suspect(r));
    const pool = clean.length ? clean : recs;
    const corr = pool.filter((r) => r.data.correction === true).sort((a, b) => b.seq - a.seq);
    const rest = pool.filter((r) => !corr.includes(r)).sort(oldest);
    const dropped = recs.filter((r) => !pool.includes(r)).sort(oldest);
    const all = [...corr, ...rest, ...dropped];
    return { rec: all[0], count: all.length, all, corrected: corr.length > 0 && all[0] === corr[0] };
  }
}

module.exports = { Store, GENESIS, hashRecord, UNRELIABLE };
