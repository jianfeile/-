/* Trame — documents : gabarits (convention, contrat, convocation, certificats, facture, devis, feuille d'émargement),
   visionneuse et signature électronique. Tous les écrans ouvrent un document par les mêmes actions :
     data-action="doc.open" data-id="DOC-…"      data-action="doc.sign" data-id="DOC-…"
     data-action="invoice.open" data-id="FAC-…"  data-action="quote.open" data-id="DEV-…"
     data-action="cert.open" data-id="CERT-…"    data-action="sheet.open" data-id="<séance>" */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules;
  var X = (TR.docs = {});

  function org(entityId) {
    var e = TR.get('entities', entityId) || TR.get('entities', 'FR'), ci = e.id === 'CI';
    return { entity: e, name: e.name, address: ci ? 'Immeuble Démonstration, avenue du Plateau, Abidjan' : '12 rue de la Démonstration, 75015 Paris', idLine: ci ? 'RCCM CI-ABJ-0000-B-00000 · ' + e.nda : 'SIRET 000 000 000 00000 · Déclaration d’activité n° ' + e.nda + ' (cet enregistrement ne vaut pas agrément de l’État)', iban: ci ? 'CI00 0000 0000 0000 0000 0000 000' : 'FR76 0000 0000 0000 0000 0000 000' };
  }
  function head(o, title, ref, date) {
    return h`<div class="doc__head"><div><div class="doc__org">${o.name}</div><div class="small muted">${o.address}</div></div><div class="right"><div class="strong">${title}</div><div class="mono">${ref}</div><div class="small muted">${date ? F.date(date, 'long') : ''}</div></div></div>`;
  }
  function foot(o, extra) { return h`<div class="doc__foot">${o.name} · ${o.idLine}${extra ? h`<br>${extra}` : ''}<br>Document de démonstration : organisme, personnes et montants fictifs.</div>`; }
  function ctxOf(d) {
    var e = TR.get('enrolments', d.enrolmentId), s = TR.get('sessions', d.sessionId || (e && e.sessionId));
    return { e: e, s: s, p: TR.get('programmes', s.programmeId), person: TR.get('people', d.personId || (e && e.personId)), company: d.companyId ? TR.get('companies', d.companyId) : null, o: org(s.entityId), site: TR.get('sites', s.siteId) };
  }
  function place(c) {
    if (c.s.distance) return 'À distance (classe virtuelle Microsoft Teams et plateforme Moodle)';
    var first = TR.sel.seancesOf(c.s.id)[0], room = first ? TR.get('rooms', first.roomId) : null;
    return c.site.label + ' — ' + c.site.city + (room && !room.external && !room.virtual ? ', ' + room.name : '');
  }
  function signBlock(d, c, leftLabel) {
    return h`<div class="doc__sign"><div class="doc__signbox"><strong>${leftLabel || 'Pour l’organisme de formation'}</strong><br>Hélène Roussel, directrice générale<br><span class="mono">Signé électroniquement le ${F.date(d.createdAt)}</span></div>
      <div class="doc__signbox"><strong>${c.company ? 'Pour l’entreprise ' + c.company.name : 'Le stagiaire'}</strong><br>${d.signedAt ? h`${d.signedBy}<br><span class="mono">Signé électroniquement le ${F.dateTime(d.signedAt)}</span>${d.signature ? h`<img src="${d.signature}" alt="Signature manuscrite">` : ''}` : h`<span class="faint">En attente de signature</span>`}</div></div>`;
  }
  function scheduleRows(c) {
    var rows = [];
    c.e.funding.forEach(function (f) { R.schedule(f.type, c.s, c.p, c.e.validatedAt || c.e.createdAt).forEach(function (st) { rows.push(h`<tr><td>${st.label}</td><td>${f.label} <span class="muted">(${R.meta('funding', f.type).short})</span></td><td>${F.date(st.date)}</td><td class="right">${F.money(f.amount * st.pct, c.e.currency, { cents: true })}</td></tr>`); }); });
    return h`<table><thead><tr><th>Échéance</th><th>Payeur</th><th>Date</th><th class="right">Montant</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  /* ---------- Corps des documents du dossier ---------- */
  X.body = function (d) {
    var c = ctxOf(d), vat = c.o.entity.vatRate, stamp = d.status === 'signe' ? h`<div class="doc__stamp">Signé</div>` : '';
    if (d.type === 'convention' || d.type === 'contrat') {
      var conv = d.type === 'convention';
      return h`<article class="doc">${stamp}${head(c.o, R.docTypes[d.type], d.id, d.createdAt)}
        <p>${conv ? h`Entre <strong>${c.o.name}</strong>, ci-après « l’organisme de formation », et <strong>${c.company ? c.company.name : '—'}</strong> (${c.company ? c.company.city : ''}), ci-après « l’entreprise », il est convenu ce qui suit, en application des articles L. 6353-1 et suivants du Code du travail.` : h`Entre <strong>${c.o.name}</strong>, ci-après « l’organisme de formation », et <strong>${c.person.name}</strong>, ci-après « le stagiaire », il est conclu le présent contrat en application des articles L. 6353-3 à L. 6353-7 du Code du travail.`}</p>
        <h3>Article 1 — Objet</h3><p>L’organisme réalise l’action de formation <strong>${c.p.title}</strong>${c.p.level ? h` (${c.p.level})` : ''}${conv ? h` au bénéfice de <strong>${c.person.name}</strong>, ${c.person.jobTitle.toLowerCase()}` : ''}.</p>
        <p>Objectifs : ${c.p.objectives.join(' ; ').toLowerCase()}.</p>
        <h3>Article 2 — Nature, durée et déroulement</h3>
        <table><tbody><tr><th>Session</th><td>${c.s.id} — ${c.s.label}</td></tr><tr><th>Dates</th><td>du ${F.date(c.s.start, 'long')} au ${F.date(c.s.end, 'long')}</td></tr><tr><th>Durée</th><td>${c.p.durationDays} jours, soit ${c.p.durationHours} heures</td></tr><tr><th>Modalité</th><td>${c.s.modality}</td></tr><tr><th>Lieu</th><td>${place(c)}</td></tr><tr><th>Public et prérequis</th><td>${c.p.audience} ${c.p.prerequisites}</td></tr></tbody></table>
        <h3>Article 3 — Prix et règlement</h3><p>Le prix de l’action est fixé à <strong>${F.money(c.e.price, c.e.currency, { cents: true })}</strong>${vat ? h` hors taxes, TVA ${F.pct(vat)} en sus` : h` net de taxe (${c.o.entity.vatNote})`}.</p>${scheduleRows(c)}
        ${conv ? '' : h`<h3>Article 4 — Délai de rétractation</h3><p>Le stagiaire dispose d’un délai de dix jours à compter de la signature du présent contrat pour se rétracter (quatorze jours si le contrat est conclu à distance), par lettre recommandée avec avis de réception. Aucune somme ne peut être exigée avant l’expiration de ce délai ; il ne peut ensuite être payé plus de 30 % du prix convenu, le solde donnant lieu à des paiements échelonnés au fur et à mesure du déroulement de l’action.</p>`}
        <h3>Article ${conv ? 4 : 5} — Moyens pédagogiques, suivi et sanction</h3><p>Supports et activités accessibles sur la plateforme pédagogique. L’assiduité est attestée par émargement numérique par demi-journée. Les acquis sont évalués ${c.p.family === 'Formation courte' ? 'par mises en situation et questionnaire final' : 'par contrôle continu, études de cas et soutenance devant un jury'}. Un certificat de réalisation est remis à l’issue de l’action.</p>
        <h3>Article ${conv ? 5 : 6} — Report, abandon, dédit</h3><p>En cas de renoncement moins de dix jours ouvrés avant le début de l’action, 30 % du prix reste dû. En cas d’abandon en cours de formation, seules les heures réalisées sont facturées au titre de la formation ; les sommes dues au titre du dédit ne sont pas imputables sur les fonds de la formation professionnelle.</p>
        ${signBlock(d, c)}${foot(c.o)}</article>`;
    }
    if (d.type === 'convocation') {
      return h`<article class="doc">${head(c.o, 'Convocation', d.id, d.createdAt)}
        <p>Bonjour ${c.person.firstName} ${c.person.lastName},</p><p style="margin-top:8px">Nous avons le plaisir de confirmer votre participation à la formation <strong>${c.p.title}</strong>.</p>
        <table style="margin-top:12px"><tbody><tr><th>Première journée</th><td>${F.date(c.s.start, 'long')}, accueil à ${F.clock('08:45')}</td></tr><tr><th>Horaires</th><td>${F.clock('09:00')} – ${F.clock('12:30')} et ${F.clock('14:00')} – ${F.clock('17:30')}</td></tr><tr><th>Lieu</th><td>${place(c)}</td></tr><tr><th>Dates</th><td>du ${F.date(c.s.start)} au ${F.date(c.s.end)} (${c.p.durationDays} jours)</td></tr><tr><th>Votre contact</th><td>${TR.sel.name('staff', c.s.managerId)}, gestionnaire de formation</td></tr></tbody></table>
        <h3>À préparer</h3><p>Activez votre compte Microsoft 365 reçu par e-mail : il donne accès à la plateforme pédagogique, aux supports et à l’émargement sur téléphone. Munissez-vous d’une pièce d’identité le premier jour.</p>
        <h3>Accessibilité</h3><p>${c.e.accessibility ? c.e.accessibility + '. ' : ''}Si vous avez besoin d’un aménagement, contactez notre référente handicap : laure.fontaine@institut-demo.example.</p>
        <h3>Pièces jointes</h3><p>Programme détaillé · Règlement intérieur · Plan d’accès · Livret d’accueil</p>${foot(c.o)}</article>`;
    }
    if (d.type === 'certificat_realisation') {
      var hrs = TR.sel.hours(c.e);
      return h`<article class="doc">${head(c.o, 'Certificat de réalisation', d.id, d.createdAt)}
        <p>Je soussignée, <strong>Hélène Roussel</strong>, représentante légale du dispensateur de l’action concourant au développement des compétences <strong>${c.o.name}</strong>, atteste que :</p>
        <p style="margin:12px 0;font-size:15px"><strong>${c.person.name}</strong>${c.company ? h`, salarié(e) de l’entreprise ${c.company.name},` : ''}</p>
        <p>a suivi l’action <strong>${c.p.title}</strong>.</p>
        <table style="margin-top:12px"><tbody><tr><th>Nature de l’action</th><td>Action de formation</td></tr><tr><th>Dates</th><td>du ${F.date(c.s.start)} au ${F.date(c.s.end)}</td></tr><tr><th>Durée prévue</th><td>${F.hours(c.p.durationHours)}</td></tr><tr><th>Durée effectivement suivie</th><td>${F.hours(hrs.planned ? Math.min(c.p.durationHours, Math.round(c.p.durationHours * (hrs.rate || 1))) : c.p.durationHours)} (source : émargements numériques)</td></tr></tbody></table>
        <p style="margin-top:12px" class="small muted">Sans préjudice des délais imposés par les règles fiscales, comptables ou commerciales, l’organisme s’engage à conserver l’ensemble des pièces justificatives ayant permis d’établir le présent certificat pendant trois ans à compter de la fin de l’année du dernier paiement.</p>
        <div class="doc__sign"><div class="doc__signbox"><strong>Pour l’organisme</strong><br>Hélène Roussel<br><span class="mono">Signé électroniquement le ${F.date(d.createdAt)}</span></div><div></div></div>${foot(c.o)}</article>`;
    }
    if (d.type === 'attestation_fin') {
      return h`<article class="doc">${head(c.o, 'Attestation de fin de formation', d.id, d.createdAt)}
        <p><strong>${c.person.name}</strong> a suivi la formation <strong>${c.p.title}</strong> du ${F.date(c.s.start)} au ${F.date(c.s.end)} (${F.hours(c.p.durationHours)}).</p>
        <h3>Objectifs de la formation</h3><ul>${c.p.objectives.map(function (o) { return h`<li>${o}</li>`; })}</ul>
        <h3>Résultat de l’évaluation des acquis</h3><p>${c.e.result === 'valide' ? 'Acquis validés' + (c.e.mention && c.e.mention !== 'Sans mention' ? ', mention ' + c.e.mention : '') : c.e.result === 'ajourne' ? 'Acquis partiellement validés (ajourné)' : 'Objectifs atteints (évaluation par mises en situation et questionnaire final)'}.</p>
        <div class="doc__sign"><div class="doc__signbox"><strong>Pour l’organisme</strong><br>Hélène Roussel<br><span class="mono">Signé électroniquement le ${F.date(d.createdAt)}</span></div><div></div></div>${foot(c.o)}</article>`;
    }
    return h`<article class="doc">${head(c.o, R.docTypes[d.type] || d.type, d.id, d.createdAt)}<p>${d.title}</p>${foot(c.o)}</article>`;
  };

  /* ---------- Facture ---------- */
  X.invoice = function (i) {
    var o = org(i.entityId), s = TR.get('sessions', i.sessionId), state = TR.sel.invoiceState(i), b2b = i.payerType !== 'personnel' && i.payerType !== 'cpf';
    var comp = i.companyId ? TR.get('companies', i.companyId) : null, person = i.personId ? TR.get('people', i.personId) : null;
    return h`<article class="doc">${state === 'payee' ? h`<div class="doc__stamp">Payée</div>` : ''}${head(o, i.status === 'prevue' ? 'Échéance prévue' : 'Facture', i.id, i.issueDate)}
      <div class="doc__sign" style="margin-top:0"><div><div class="small muted">Adressée à</div><strong>${i.payerLabel}</strong><br>${i.payerType === 'opco' || i.payerType === 'fdfp' || i.payerType === 'transitions_pro' ? h`Pour le compte de ${comp ? comp.name : person ? person.name : '—'}` : comp ? comp.city : person ? person.city : ''}<br><span class="small muted">${R.meta('funding', i.payerType).label}</span></div>
      <div><div class="small muted">Références</div>Session ${s.id}<br>Échéance : ${i.stepLabel}<br>Payable avant le <strong>${F.date(i.dueDate)}</strong></div></div>
      <table style="margin-top:16px"><thead><tr><th>Désignation</th><th class="right">Montant${i.vatRate ? ' HT' : ''}</th></tr></thead><tbody>${i.lines.map(function (l) { return h`<tr><td>${l.label}</td><td class="right">${F.money(l.amount, i.currency, { cents: true })}</td></tr>`; })}
      <tr><td class="right"><strong>Total${i.vatRate ? ' hors taxes' : ''}</strong></td><td class="right"><strong>${F.money(i.subtotal, i.currency, { cents: true })}</strong></td></tr>
      ${i.vatRate ? h`<tr><td class="right">TVA ${F.pct(i.vatRate)}</td><td class="right">${F.money(i.vat, i.currency, { cents: true })}</td></tr><tr><td class="right"><strong>Total TTC</strong></td><td class="right"><strong>${F.money(i.total, i.currency, { cents: true })}</strong></td></tr>` : h`<tr><td colspan="2" class="small muted">${o.entity.vatNote}</td></tr>`}
      ${i.paid ? h`<tr><td class="right">Déjà réglé</td><td class="right">− ${F.money(i.paid, i.currency, { cents: true })}</td></tr><tr><td class="right"><strong>Reste à payer</strong></td><td class="right"><strong>${F.money(TR.sel.due(i), i.currency, { cents: true })}</strong></td></tr>` : ''}</tbody></table>
      ${i.payments.length ? h`<h3>Règlements</h3><table><tbody>${i.payments.map(function (p) { return h`<tr><td>${F.date(p.date)}</td><td>${p.method}</td><td class="right">${F.money(p.amount, i.currency, { cents: true })}</td></tr>`; })}</tbody></table>` : ''}
      <h3>Règlement</h3><p>Virement sur le compte <span class="mono">${o.iban}</span> en rappelant le numéro ${i.id}, ou paiement en ligne (carte${o.entity.id === 'CI' ? ', mobile money' : ', prélèvement SEPA'}).</p>
      ${foot(o, b2b && o.entity.id === 'FR' ? 'En cas de retard de paiement : pénalités au taux de trois fois le taux d’intérêt légal et indemnité forfaitaire pour frais de recouvrement de 40 €. Pas d’escompte pour paiement anticipé.' : '')}</article>`;
  };

  /* ---------- Devis ---------- */
  X.quote = function (q) {
    var op = TR.get('opportunities', q.opportunityId), s = op.sessionId ? TR.get('sessions', op.sessionId) : null, p = TR.get('programmes', op.programmeId), o = org(s ? s.entityId : op.siteId === 'ABJ' ? 'CI' : 'FR');
    var unit = q.amount / Math.max(1, q.seats), vat = o.entity.vatRate;
    return h`<article class="doc">${q.status === 'accepte' ? h`<div class="doc__stamp">Accepté</div>` : ''}${head(o, 'Devis', q.id, q.date)}
      <p>À l’attention de <strong>${TR.sel.name('people', op.personId)}</strong>${op.companyId ? h`, ${TR.sel.name('companies', op.companyId)}` : ''}</p>
      <table style="margin-top:12px"><thead><tr><th>Formation</th><th class="right">Places</th><th class="right">Prix unitaire</th><th class="right">Total</th></tr></thead><tbody><tr><td><strong>${p.title}</strong><br><span class="small muted">${s ? s.id + ' · ' + F.range(s.start, s.end) + ' · ' + s.modality : 'Dates à convenir'} · ${p.durationDays} jours (${p.durationHours} h)</span></td><td class="right">${q.seats}</td><td class="right">${F.money(unit, q.currency)}</td><td class="right">${F.money(q.amount, q.currency)}</td></tr>
      ${vat ? h`<tr><td colspan="3" class="right">TVA ${F.pct(vat)}</td><td class="right">${F.money(q.amount * vat, q.currency)}</td></tr><tr><td colspan="3" class="right"><strong>Total TTC</strong></td><td class="right"><strong>${F.money(q.amount * (1 + vat), q.currency)}</strong></td></tr>` : h`<tr><td colspan="4" class="small muted">${o.entity.vatNote}</td></tr>`}</tbody></table>
      <p style="margin-top:10px">Devis valable jusqu’au ${F.date(q.validUntil)}. Le programme détaillé et les conditions générales de vente sont joints.</p>${foot(o)}</article>`;
  };

  /* ---------- Certificat, diplôme, attestation de compétences ---------- */
  X.certificate = function (c) {
    var p = TR.get('programmes', c.programmeId), s = TR.get('sessions', c.sessionId), e = TR.get('enrolments', c.enrolmentId), o = org(s.entityId);
    return h`<article class="doc" style="text-align:center;border:6px double #101a33;padding:44px 48px"><div class="doc__org" style="font-size:17px">${o.name}</div>
      <div style="letter-spacing:.16em;text-transform:uppercase;font-size:12px;margin:18px 0 6px;color:#8a6100">${c.type === 'diplome' ? 'Diplôme' : c.type === 'certificat' ? 'Certificat' : 'Attestation de compétences'}</div>
      <h2 style="font-size:26px">${p.title}</h2>${p.level ? h`<div class="muted" style="margin-top:4px">${p.level}</div>` : ''}
      <p style="margin-top:20px">décerné à</p><div style="font-family:var(--font-display);font-size:24px;font-weight:700;margin:6px 0 4px">${TR.sel.name('people', c.personId)}</div>
      <p class="muted">Session du ${F.date(s.start)} au ${F.date(s.end)}${e && e.mention && e.mention !== 'Sans mention' ? h` · mention ${e.mention}` : ''}</p>
      <div class="row" style="justify-content:center;gap:28px;margin-top:26px;text-align:left">${ui.qr(c.code)}<div><div class="small muted">Code de vérification</div><div class="mono" style="font-size:16px;font-weight:500">${c.code}</div><div class="small muted" style="margin-top:6px">Délivré le ${F.date(c.issuedAt, 'long')}</div><div class="small muted">Authenticité vérifiable en ligne, sans compte.</div></div></div>${foot(o)}</article>`;
  };

  /* ---------- Feuille d'émargement ---------- */
  X.sheet = function (sc) {
    var s = TR.get('sessions', sc.sessionId), p = TR.get('programmes', s.programmeId), o = org(s.entityId), att = TR.sel.attendanceOf(sc.id), roster = TR.sortBy(TR.sel.roster(sc), function (e) { return TR.sel.person(e.personId).lastName; });
    return h`<article class="doc">${sc.closed ? h`<div class="doc__stamp">Clôturée</div>` : ''}${head(o, 'Feuille d’émargement', sc.id, sc.date)}
      <table><tbody><tr><th>Formation</th><td>${p.title} — ${s.label}</td></tr><tr><th>Séance</th><td>${sc.title}</td></tr><tr><th>Créneau</th><td>${F.date(sc.date, 'long')}, ${sc.start.replace(':', ' h ')} – ${sc.end.replace(':', ' h ')} (${F.hours(sc.hours)})</td></tr><tr><th>Lieu</th><td>${TR.sel.roomLabel(sc.roomId)}</td></tr><tr><th>Formateur</th><td>${TR.sel.name('trainers', sc.trainerId)}</td></tr></tbody></table>
      <table style="margin-top:12px"><thead><tr><th>Apprenant</th><th>État</th><th>Signature</th><th>Mode</th></tr></thead><tbody>${roster.map(function (e) {
        var a = att[e.id];
        return h`<tr><td>${TR.sel.name('people', e.personId)}</td><td>${a ? R.label('attendance', a.status) : '—'}</td><td class="mono">${a && a.signedAt ? F.dateTime(a.signedAt) : ''}</td><td>${a && a.method ? a.method : ''}</td></tr>`;
      })}</tbody></table>
      <p class="small muted" style="margin-top:10px">Chaque signature est horodatée et liée au compte de l’apprenant ; la feuille est scellée à la clôture et conservée avec sa piste d’audit.</p>${foot(o)}</article>`;
  };

  /* ---------- Visionneuse ---------- */
  function viewer(title, body, extra, text) {
    ui.modal({ title: title, size: 'lg', body: body, foot: h`${extra || ''}${TR.framed ? '' : ui.btn('Imprimer', 'doc.print', null, { icon: 'print' })}${ui.btn('Fermer', 'modal.close')}` });
  }
  X.open = function (id) {
    var d = TR.get('documents', id);
    if (!d) return;
    viewer(d.title, h`<div class="row row--wrap" style="margin-bottom:12px">${ui.status('doc', d.status)}<span class="small muted">Classé dans ${d.storage}</span></div>${X.body(d)}`, d.status === 'a_signer' ? ui.btn('Signer électroniquement', 'doc.sign', { id: d.id }, { tone: 'primary', icon: 'sign' }) : d.status === 'genere' ? ui.btn('Envoyer', 'doc.send', { id: d.id }, { tone: 'primary', icon: 'send' }) : '');
  };
  X.openInvoice = function (id) { var i = TR.get('invoices', id); if (i) viewer((i.status === 'prevue' ? 'Échéance ' : 'Facture ') + i.id, X.invoice(i)); };
  X.openQuote = function (id) { var q = TR.get('quotes', id); if (q) viewer('Devis ' + q.id, X.quote(q)); };
  X.openCertificate = function (id) { var c = TR.get('certificates', id); if (c) viewer(c.title, X.certificate(c)); };
  X.openSheet = function (id) { var sc = TR.get('seances', id); if (sc) viewer('Feuille d’émargement', X.sheet(sc)); };

  /* ---------- Signature électronique ---------- */
  var pad = null;
  X.sign = function (id) {
    var d = TR.get('documents', id);
    if (!d || d.status === 'signe') return;
    var c = ctxOf(d), signer = c.company ? TR.sel.name('people', (c.company.contactIds || [])[0]) : c.person.name;
    ui.modal({
      title: 'Signer : ' + R.docTypes[d.type], size: 'lg',
      body: h`<form data-submit="doc.sign.confirm" data-id="${d.id}" class="stack"><div style="max-height:260px;overflow:auto;border:1px solid var(--line);border-radius:8px">${X.body(d)}</div>
        <div class="form-grid">${ui.field('Signataire', ui.input('name', signer === '—' ? c.person.name : signer, { required: true }), c.company ? 'Représentant habilité de ' + c.company.name : 'Le stagiaire')}${ui.field('Code reçu par SMS', ui.input('otp', '482 915', { required: true }), 'Simulé pour la démonstration')}</div>
        <div class="field"><span class="field__label">Signature manuscrite (facultative) — tracez à la souris ou au doigt</span><canvas class="sigpad" id="sigpad"></canvas></div>
        ${ui.check('agree', 'J’ai lu le document et j’accepte de le signer électroniquement.', true)}
        <div class="row" style="justify-content:flex-end">${ui.btn('Effacer le tracé', 'doc.sign.clear')}${ui.btn('Signer le document', null, null, { tone: 'primary', icon: 'sign', submit: true })}</div></form>`,
      onMount: function (el) { pad = ui.sigpad(el.querySelector('#sigpad')); }
    });
  };
  TR.on('doc.open', function (d) { X.open(d.id); });
  TR.on('doc.sign', function (d) { X.sign(d.id); });
  TR.on('doc.send', function (d) { TR.ops.doc.send(d.id); ui.closeModal(); ui.toast('Document envoyé', { tone: 'good' }); });
  TR.on('doc.sign.clear', function () { if (pad) pad.clear(); });
  TR.on('doc.print', function () { document.body.classList.add('print-doc'); window.print(); setTimeout(function () { document.body.classList.remove('print-doc'); }, 400); });
  TR.on('invoice.open', function (d) { X.openInvoice(d.id); });
  TR.on('quote.open', function (d) { X.openQuote(d.id); });
  TR.on('cert.open', function (d) { X.openCertificate(d.id); });
  TR.on('sheet.open', function (d) { X.openSheet(d.id); });
  TR.onSubmit('doc.sign.confirm', function (v, data) {
    if (!v.agree) return ui.toast('Cochez la case d’acceptation pour signer', { tone: 'bad' });
    var sig = pad && !pad.isEmpty() ? pad.data() : null;
    pad = null;
    ui.closeModal();
    TR.ops.doc.sign(data.id, { name: v.name, signature: sig });
    ui.toast('Document signé', { tone: 'good', text: 'Preuve de signature horodatée et archivée.' });
  });
})();
