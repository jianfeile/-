'use strict';
const { esc, fmtDateTime, fmtDateLong } = require('./util');

const PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const PATH_RE = /^[MLCQZmlcqz0-9 .,\-]{4,30000}$/; // chemin SVG compact, viewBox fixe 0 0 300 150

function sigMarkup(sig) {
  if (typeof sig !== 'string' || !sig) return '';
  if (PNG_RE.test(sig)) return `<img class="sig" alt="Signature" src="${sig}">`;
  if (PATH_RE.test(sig)) return `<svg class="sig" viewBox="0 0 300 150" role="img" aria-label="Signature"><path d="${sig}" fill="none" stroke="#101a33" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return '';
}

// Mention « hors connexion » : uniquement d'après le drapeau déclaré par l'appareil (jamais déduite de l'horloge).
function wasOffline(rec) { return rec.data.offline === true; }

const FLAG_LABELS = {
  horloge_en_avance: 'horloge de l’appareil en avance',
  horloge_suspecte: 'horloge de l’appareil suspecte',
  ecart_horloge: 'écart de plus de 10 min entre l’horloge de l’appareil et la réception',
  hors_creneau: 'signature hors de la demi-journée',
  correction: 'correction explicite du formateur',
};

function lineFor(store, session, slot, person, role) {
  const eff = store.effective(session.id, slot.id, person.id);
  return { person, role, eff };
}

function slotReport(store, session, slot) {
  const learners = session.learners.map((p) => lineFor(store, session, slot, p, 'apprenant'));
  const trainer = lineFor(store, session, slot, session.trainer, 'formateur');
  const present = learners.filter((l) => l.eff && l.eff.rec.data.status === 'présent').length;
  const absent = learners.filter((l) => l.eff && l.eff.rec.data.status === 'absent').length;
  const trainerSigned = !!(trainer.eff && trainer.eff.rec.data.status === 'présent');
  return {
    slot, learners, trainer, present, absent, expected: session.learners.length, trainerSigned,
    complete: present + absent === session.learners.length && trainerSigned,
  };
}

function completeness(store, session) {
  return session.slots.map((slot) => {
    const r = slotReport(store, session, slot);
    return { slotId: slot.id, date: slot.date, part: slot.part, start: slot.start, end: slot.end,
      expected: r.expected, present: r.present, absent: r.absent, trainerSigned: r.trainerSigned, complete: r.complete };
  });
}

function partLabel(p) { return p === 'matin' ? 'Matin' : 'Après-midi'; }

function renderRow(session, line, i) {
  const tz = session.timezone;
  const { person, role, eff } = line;
  const label = role === 'formateur' ? 'Form.' : String(i);
  if (!eff) {
    return `<tr><td class="n">${esc(label)}</td><td class="name">${esc(person.name)}</td><td colspan="4" class="muted">Non signé</td></tr>`;
  }
  const d = eff.rec.data;
  const notes = [];
  if (wasOffline(eff.rec)) notes.push(`signé hors connexion, synchronisé le ${esc(fmtDateTime(eff.rec.receivedAt, tz))}`);
  if (eff.corrected) notes.push(`corrigé : remplace ${eff.count - 1} enregistrement(s) antérieur(s), conservé(s) au journal`);
  else if (eff.count > 1) notes.push(`doublon : ${eff.count} enregistrements pour cette personne, le plus ancien est retenu`);
  for (const f of eff.rec.flags || []) notes.push(esc(FLAG_LABELS[f] || f));
  const status = d.status === 'présent' ? 'Présent·e' : 'Absent·e';
  return `<tr class="${d.status === 'absent' ? 'abs' : ''}">
<td class="n">${esc(label)}</td>
<td class="name">${esc(person.name)}</td>
<td class="st">${status}</td>
<td class="sigcell">${d.status === 'présent' ? sigMarkup(d.signature) : '<span class="muted">—</span>'}</td>
<td class="time">${esc(fmtDateTime(d.signedAt, tz))}${notes.length ? `<div class="note">${notes.join('<br>')}</div>` : ''}</td>
<td class="proof"><code>${esc(eff.rec.hash)}</code><div class="seq">seq ${eff.rec.seq}</div></td>
</tr>`;
}

function renderSheet(store, session, slot) {
  const r = slotReport(store, session, slot);
  const tz = session.timezone;
  const rows = r.learners.map((l, i) => renderRow(session, l, i + 1)).join('\n');
  const chain = store.verify();
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Feuille d’émargement — ${esc(session.title)} — ${esc(slot.date)} ${esc(partLabel(slot.part))}</title>
<link rel="stylesheet" href="/shared.css"><link rel="stylesheet" href="/admin/sheet.css">
</head><body>
<div class="toolbar noprint"><button id="print" type="button">Imprimer / enregistrer en PDF</button></div>
<main class="page">
<header class="head">
  <div class="brand">Trame · Émargement</div>
  <h1>Feuille d’émargement</h1>
</header>
<dl class="meta">
  <div><dt>Organisme</dt><dd>${esc(session.org)}</dd></div>
  <div><dt>Session</dt><dd>${esc(session.title)}</dd></div>
  <div><dt>Site</dt><dd>${esc(session.site)} <span class="muted">(${esc(tz)})</span></dd></div>
  <div><dt>Date</dt><dd>${esc(fmtDateLong(slot.date))}</dd></div>
  <div><dt>Demi-journée</dt><dd>${esc(partLabel(slot.part))}</dd></div>
  <div><dt>Horaires</dt><dd>${esc(slot.start)} – ${esc(slot.end)} <span class="muted">(heure locale)</span></dd></div>
  <div><dt>Complétude</dt><dd>${r.present} présent·e(s), ${r.absent} absent·e(s) sur ${r.expected} · formateur ${r.trainerSigned ? 'signé' : 'non signé'}</dd></div>
</dl>
<table class="grid">
<thead><tr class="rep"><th colspan="6">${esc(session.title)} — ${esc(session.site)} — ${esc(fmtDateLong(slot.date))}, ${esc(partLabel(slot.part))} (${esc(slot.start)} – ${esc(slot.end)})</th></tr>
<tr><th>N°</th><th>Apprenant·e</th><th>Statut</th><th>Signature</th><th>Date et heure (locale)</th><th>Preuve (empreinte SHA-256)</th></tr></thead>
<tbody>
${rows}
</tbody>
<tbody class="trainer">
${renderRow(session, r.trainer, 0)}
</tbody>
</table>
<footer class="foot">
  <p>Édité le ${esc(fmtDateTime(new Date().toISOString(), tz))} (heure de ${esc(session.site)}). Chaîne d’empreintes du journal : ${chain.ok ? 'vérifiée' : '<strong>ROMPUE</strong>'} (${chain.count} enregistrement(s)), dernier enregistrement seq ${chain.seq ?? 0}, tête <code>${esc(chain.head || '')}</code>.</p>
  <p class="muted">Pour un audit, conservez ce couple seq / tête hors du serveur (ancrage externe) : une troncature du journal ne pourrait alors plus passer inaperçue.</p>
  <p class="muted">Chaque empreinte = SHA-256(empreinte précédente + enregistrement canonique) ; elle permet de détecter toute modification a posteriori.</p>
</footer>
</main>
<script src="/admin/print.js"></script>
</body></html>`;
}

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

function renderCsv(store, session) {
  const tz = session.timezone;
  const head = ['session', 'site', 'fuseau', 'date', 'demi_journee', 'debut', 'fin', 'role', 'nom', 'statut',
    'signe_local', 'signe_utc', 'recu_utc', 'hors_connexion', 'doublon', 'nb_enregistrements', 'drapeaux', 'seq', 'empreinte'];
  const lines = [head.join(';')];
  for (const slot of session.slots) {
    const r = slotReport(store, session, slot);
    for (const line of [...r.learners, r.trainer]) {
      const base = [session.title, session.site, tz, slot.date, slot.part, slot.start, slot.end, line.role, line.person.name];
      if (!line.eff) { lines.push([...base, 'non signé', '', '', '', '', '', '', '', '', ''].map(csvCell).join(';')); continue; }
      const d = line.eff.rec.data;
      lines.push([...base, d.status, fmtDateTime(d.signedAt, tz), d.signedAt, line.eff.rec.receivedAt,
        wasOffline(line.eff.rec) ? 'oui' : 'non', line.eff.count > 1 ? 'oui' : 'non', line.eff.count,
        (line.eff.rec.flags || []).join(','), line.eff.rec.seq, line.eff.rec.hash].map(csvCell).join(';'));
    }
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}

module.exports = { slotReport, completeness, renderSheet, renderCsv, PNG_RE, PATH_RE };
