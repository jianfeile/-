'use strict';
// Journal append-only (JSONL) chaîné par hachage + état dérivé reconstruit au démarrage.
const fs = require('node:fs');
const path = require('node:path');
const { sha256, canonical } = require('./util');

const GENESIS = '0'.repeat(64);

function hashRecord(prev, rec) {
  const { hash, ...rest } = rec; // eslint-disable-line no-unused-vars
  return sha256(prev + canonical(rest));
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'events.jsonl');
    this.seq = 0;
    this.head = GENESIS;
    this.sessions = new Map();
    this.tokens = []; // { sessionId, hash, label, createdAt }
    this.signatures = []; // enregistrements de type 'signature', dans l'ordre de réception
    this.sigIds = new Map(); // id d'événement -> enregistrement
    this.byKey = new Map(); // sessionId|slotId|personId -> [enregistrements]
    this.warnings = [];
  }

  load() {
    fs.mkdirSync(this.dir, { recursive: true });
    if (fs.existsSync(this.file)) {
      const raw = fs.readFileSync(this.file, 'utf8');
      const lines = raw.split('\n');
      let good = 0;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;
        let rec;
        try { rec = JSON.parse(line); } catch {
          if (i >= lines.length - 2) { // dernière ligne tronquée (arrêt brutal pendant l'écriture)
            this.warnings.push('Dernière ligne illisible ignorée et tronquée.');
            fs.truncateSync(this.file, Buffer.byteLength(lines.slice(0, i).join('\n') + (i ? '\n' : '')));
            break;
          }
          throw new Error('Journal corrompu à la ligne ' + (i + 1));
        }
        if (hashRecord(this.head, rec) !== rec.hash) this.warnings.push('Chaîne rompue à seq=' + rec.seq);
        this.head = rec.hash;
        this.seq = rec.seq;
        this.apply(rec);
        good++;
      }
      this.count = good;
    }
    this.fd = fs.openSync(this.file, 'a');
    return this;
  }

  apply(rec) {
    if (rec.type === 'session') this.sessions.set(rec.data.id, rec.data);
    else if (rec.type === 'trainer_token') this.tokens.push({ ...rec.data });
    else if (rec.type === 'signature') {
      this.signatures.push(rec);
      this.sigIds.set(rec.data.id, rec);
      const k = `${rec.data.sessionId}|${rec.data.slotId}|${rec.data.personId}`;
      if (!this.byKey.has(k)) this.byKey.set(k, []);
      this.byKey.get(k).push(rec);
    }
  }

  // items : [{ type, data, flags?, receivedAt? }] — écrit en une fois puis fsync avant d'accuser réception.
  append(items) {
    const now = new Date().toISOString();
    let prev = this.head;
    let seq = this.seq;
    let out = [];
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
    for (const r of out) this.apply(r);
    return out;
  }

  verify() {
    let prev = GENESIS;
    let n = 0;
    let expectedSeq = 0;
    if (!fs.existsSync(this.file)) return { ok: true, count: 0, head: GENESIS };
    for (const line of fs.readFileSync(this.file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      n++;
      expectedSeq++;
      let rec;
      try { rec = JSON.parse(line); } catch { return { ok: false, count: n, brokenAt: expectedSeq, reason: 'ligne illisible' }; }
      if (rec.seq !== expectedSeq) return { ok: false, count: n, brokenAt: rec.seq, reason: 'numéro de séquence discontinu' };
      if (hashRecord(prev, rec) !== rec.hash) return { ok: false, count: n, brokenAt: rec.seq, reason: 'empreinte invalide' };
      prev = rec.hash;
    }
    return { ok: true, count: n, head: prev };
  }

  tokenSession(token) {
    const h = sha256(String(token));
    let found = null;
    for (const t of this.tokens) { // parcours complet, comparaison à temps constant
      const a = Buffer.from(t.hash, 'hex');
      const b = Buffer.from(h, 'hex');
      if (a.length === b.length && require('node:crypto').timingSafeEqual(a, b)) found = t;
    }
    return found ? found.sessionId : null;
  }

  // Signature retenue = la plus ancienne (signedAt, puis seq).
  effective(sessionId, slotId, personId) {
    const recs = this.byKey.get(`${sessionId}|${slotId}|${personId}`);
    if (!recs || !recs.length) return null;
    const sorted = [...recs].sort((a, b) => (Date.parse(a.data.signedAt) - Date.parse(b.data.signedAt)) || (a.seq - b.seq));
    return { rec: sorted[0], count: sorted.length, all: sorted };
  }
}

module.exports = { Store, GENESIS, hashRecord };
