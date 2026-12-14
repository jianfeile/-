'use strict';
// Crée deux sessions fictives (Abidjan et Paris) via l'API d'administration et affiche les liens formateur.
// Usage : ADMIN_TOKEN=... node tools/seed.js [http://127.0.0.1:3000]
const base = (process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const token = process.env.ADMIN_TOKEN;
if (!token) { console.error('Définissez ADMIN_TOKEN (jeton affiché au démarrage du serveur).'); process.exit(1); }

function days(start, n, amTimes, pmTimes) {
  const slots = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.parse(start + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10);
    slots.push({ date: d, part: 'matin', start: amTimes[0], end: amTimes[1] });
    slots.push({ date: d, part: 'après-midi', start: pmTimes[0], end: pmTimes[1] });
  }
  return slots;
}

const SESSIONS = [
  {
    title: 'Leadership et management d’équipe — Abidjan (démo)', site: 'Abidjan', trainerName: 'Marc Delorme-Test',
    learners: ['Adjoua Kessiéra', 'Yves Tapé-Lobo', 'Mariam Sidibéo', 'Koffi Brouzan', 'Nadège Ouassa', 'Ibrahim Tchagbélé'],
    slots: days('2027-02-03', 3, ['08:30', '12:00'], ['14:00', '17:30']),
  },
  {
    title: 'Pilotage de la performance — Paris (démo)', site: 'Paris', trainerName: 'Hélène Vauclair-Test',
    learners: ['Camille Verdier', 'Lucas Marchois', 'Inès Fontaneau', 'Hugo Pelletraz', 'Léa Montbrun', 'Noah Valcourt'],
    slots: days('2027-02-03', 3, ['09:00', '12:30'], ['14:00', '17:30']),
  },
];

async function call(path, body) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body || {}) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path} → ${r.status} ${j.error}`);
  return j;
}

(async () => {
  for (const s of SESSIONS) {
    const { session } = await call('/api/admin/sessions', s);
    const link = await call(`/api/admin/sessions/${session.id}/trainer-link`);
    console.log(`\n${session.title}\n  session : ${session.id} (${session.timezone})\n  lien formateur : ${base}${link.path}`);
  }
  console.log(`\nAdministration : ${base}/admin/`);
})().catch((e) => { console.error(e.message); process.exit(1); });
