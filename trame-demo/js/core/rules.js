/* Trame — règles métier et référentiels partagés (libellés, tons, pièces exigées, échéanciers).
   Aucun accès à l'état ici : uniquement des constantes et des fonctions pures, utilisées par les données
   de démonstration, les opérations et tous les écrans, afin que chaque statut porte partout le même nom. */
(function () {
  'use strict';
  var TR = window.TR, D = TR.d;
  var R = (TR.rules = {});

  /* tone : neutral | info | accent | good | warn | bad (classes .pill--…) */
  R.oppStages = [
    { id: 'nouveau', label: 'Nouveau', tone: 'neutral', prob: 0.1 },
    { id: 'qualifie', label: 'Qualifié', tone: 'info', prob: 0.3 },
    { id: 'proposition', label: 'Proposition envoyée', tone: 'accent', prob: 0.55 },
    { id: 'negociation', label: 'Négociation', tone: 'warn', prob: 0.75 },
    { id: 'gagne', label: 'Gagné', tone: 'good', prob: 1 },
    { id: 'perdu', label: 'Perdu', tone: 'bad', prob: 0 }
  ];
  R.oppOpenStages = ['nouveau', 'qualifie', 'proposition', 'negociation'];
  R.oppSources = ['Site web', 'Recommandation', 'LinkedIn', 'Salon professionnel', 'Appel entrant', 'Partenaire', 'Ancien participant'];
  R.lostReasons = ['Budget reporté', 'Concurrent retenu', 'Financement refusé', 'Dates incompatibles', 'Sans réponse'];

  R.enrolStatuses = [
    { id: 'preinscrit', label: 'Pré-inscrit', tone: 'neutral', seat: false },
    { id: 'dossier_incomplet', label: 'Dossier incomplet', tone: 'warn', seat: false },
    { id: 'admis', label: 'Admis, signature en attente', tone: 'accent', seat: true },
    { id: 'inscrit', label: 'Inscrit', tone: 'good', seat: true },
    { id: 'en_formation', label: 'En formation', tone: 'info', seat: true },
    { id: 'termine', label: 'Terminé', tone: 'neutral', seat: true },
    { id: 'abandon', label: 'Abandon', tone: 'bad', seat: false },
    { id: 'annule', label: 'Annulé', tone: 'bad', seat: false }
  ];
  R.sessionStatuses = [
    { id: 'planifiee', label: 'Planifiée', tone: 'neutral' },
    { id: 'confirmee', label: 'Confirmée', tone: 'good' },
    { id: 'en_cours', label: 'En cours', tone: 'info' },
    { id: 'terminee', label: 'Terminée', tone: 'neutral' },
    { id: 'annulee', label: 'Annulée', tone: 'bad' }
  ];
  R.invoiceStatuses = [
    { id: 'prevue', label: 'Échéance prévue', tone: 'neutral' },
    { id: 'brouillon', label: 'Brouillon', tone: 'neutral' },
    { id: 'emise', label: 'Émise', tone: 'info' },
    { id: 'partielle', label: 'Payée en partie', tone: 'warn' },
    { id: 'en_retard', label: 'En retard', tone: 'bad' },
    { id: 'payee', label: 'Payée', tone: 'good' },
    { id: 'annulee', label: 'Annulée', tone: 'neutral' }
  ];
  R.docStatuses = [
    { id: 'genere', label: 'Généré', tone: 'neutral' },
    { id: 'envoye', label: 'Envoyé', tone: 'info' },
    { id: 'a_signer', label: 'À signer', tone: 'warn' },
    { id: 'signe', label: 'Signé', tone: 'good' },
    { id: 'archive', label: 'Archivé', tone: 'neutral' }
  ];
  R.attendanceStatuses = [
    { id: 'present', label: 'Présent', tone: 'good' },
    { id: 'retard', label: 'Retard', tone: 'warn' },
    { id: 'excuse', label: 'Absence justifiée', tone: 'info' },
    { id: 'absent', label: 'Absent', tone: 'bad' }
  ];
  R.fundingTypes = [
    { id: 'entreprise', label: 'Entreprise', short: 'Entreprise' },
    { id: 'opco', label: 'OPCO (plan de développement des compétences)', short: 'OPCO' },
    { id: 'cpf', label: 'CPF — Mon Compte Formation', short: 'CPF' },
    { id: 'transitions_pro', label: 'Transitions Pro (projet de transition professionnelle)', short: 'Transitions Pro' },
    { id: 'fdfp', label: "FDFP (Côte d'Ivoire)", short: 'FDFP' },
    { id: 'personnel', label: 'Financement personnel', short: 'Personnel' }
  ];
  R.docTypes = {
    devis: 'Devis',
    convention: 'Convention de formation',
    contrat: 'Contrat de formation professionnelle',
    convocation: 'Convocation',
    programme: 'Programme de formation',
    reglement: 'Règlement intérieur',
    feuille_emargement: "Feuille d’émargement",
    certificat_realisation: 'Certificat de réalisation',
    attestation_fin: 'Attestation de fin de formation',
    facture: 'Facture',
    diplome: 'Diplôme',
    releve: 'Relevé de notes'
  };
  R.systems = {
    CRM: { label: 'CRM', tone: 'accent' },
    Scolarité: { label: 'Scolarité', tone: 'info' },
    Finance: { label: 'Finance', tone: 'good' },
    Qualité: { label: 'Qualité', tone: 'warn' },
    Pédagogie: { label: 'Pédagogie', tone: 'neutral' },
    Automatisation: { label: 'Automatisation', tone: 'thread' }
  };

  function byId(list) { var m = {}; list.forEach(function (x) { m[x.id] = x; }); return m; }
  var maps = {
    opp: byId(R.oppStages), enrol: byId(R.enrolStatuses), session: byId(R.sessionStatuses),
    invoice: byId(R.invoiceStatuses), doc: byId(R.docStatuses), attendance: byId(R.attendanceStatuses), funding: byId(R.fundingTypes)
  };
  /* R.meta('enrol', 'inscrit') -> { id, label, tone, … } ; renvoie un repli lisible si l'identifiant est inconnu. */
  R.meta = function (kind, id) { return (maps[kind] && maps[kind][id]) || { id: id, label: id || '—', tone: 'neutral' }; };
  R.label = function (kind, id) { return R.meta(kind, id).label; };

  /* Statuts qui occupent une place dans la session. */
  R.seatStatuses = ['admis', 'inscrit', 'en_formation', 'termine'];
  R.pendingStatuses = ['preinscrit', 'dossier_incomplet'];
  R.holdsSeat = function (e) { return R.seatStatuses.indexOf(e.status) !== -1; };

  /* ---------- Pièces du dossier d'inscription ---------- */
  R.pieces = [
    { id: 'identite', label: "Pièce d’identité", who: 'Apprenant' },
    { id: 'cv', label: 'CV à jour', who: 'Apprenant' },
    { id: 'diplome', label: 'Copie du dernier diplôme', who: 'Apprenant', onlyLong: true },
    { id: 'positionnement', label: 'Test de positionnement', who: 'Apprenant' },
    { id: 'financement', label: 'Accord de financement', who: 'Financeur' },
    { id: 'reglement', label: 'Règlement intérieur accepté', who: 'Apprenant' },
    { id: 'convention', label: 'Convention ou contrat signé', who: 'Signataire' }
  ];
  R.requiredPieces = function (programme) {
    var isLong = programme && programme.durationDays > 5;
    return R.pieces.filter(function (p) { return !p.onlyLong || isLong; });
  };
  R.dossier = function (enrolment, programme) {
    var req = R.requiredPieces(programme), pieces = enrolment.pieces || {};
    var missing = req.filter(function (p) { return !pieces[p.id]; });
    return { total: req.length, done: req.length - missing.length, missing: missing, complete: missing.length === 0, required: req };
  };

  /* ---------- Échéancier de facturation ----------
     Renvoie [{ pct, date, label }] pour une part de financement d'une inscription.
     - Formation courte (≤ 5 jours) : une facture au démarrage (financeur privé) ou au service fait (CPF, OPCO, FDFP).
     - Parcours long : 30 % à l'inscription, 40 % à mi-parcours, 30 % un mois avant la fin (financeur privé) ;
       50 % à mi-parcours et 50 % à la fin pour les financeurs publics ou paritaires. */
  R.afterService = { opco: true, cpf: true, fdfp: true, transitions_pro: true };
  R.schedule = function (fundingType, session, programme, baseDate) {
    var isShort = programme.durationDays <= 5;
    var mid = D.add(session.start, Math.round(D.diff(session.end, session.start) / 2));
    if (R.afterService[fundingType]) {
      if (isShort) return [{ pct: 1, date: session.end, label: 'Solde au service fait' }];
      return [
        { pct: 0.5, date: mid, label: 'Première échéance (mi-parcours)' },
        { pct: 0.5, date: session.end, label: 'Solde au service fait' }
      ];
    }
    if (isShort) return [{ pct: 1, date: session.start, label: 'Facture de formation' }];
    var first = baseDate || D.add(session.start, -30);
    return [
      { pct: 0.3, date: first, label: "Acompte à l’inscription" },
      { pct: 0.4, date: mid, label: 'Échéance de mi-parcours' },
      { pct: 0.3, date: D.add(session.end, -30), label: 'Solde' }
    ];
  };
  R.paymentTerms = function (fundingType) { return fundingType === 'personnel' ? 30 : 45; };

  /* Statut d'une facture tel qu'il doit s'afficher aujourd'hui (le retard se calcule, il ne se stocke pas). */
  R.invoiceState = function (inv, today) {
    if (inv.status === 'prevue' || inv.status === 'brouillon' || inv.status === 'annulee' || inv.status === 'payee') return inv.status;
    if ((inv.paid || 0) >= inv.total - 0.005) return 'payee';
    if (inv.dueDate < (today || D.today())) return 'en_retard';
    return (inv.paid || 0) > 0 ? 'partielle' : 'emise';
  };

  /* ---------- Jours sans formation : week-ends, jours fériés, fermeture de fin d'année ---------- */
  var easterCache = {};
  function easterMonday(y) {
    if (easterCache[y]) return easterCache[y];
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    var h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return (easterCache[y] = D.add(D.toIso(new Date(y, month - 1, day)), 1));
  }
  var FIXED_OFF = { '01-01': 1, '05-01': 1, '05-08': 1, '07-14': 1, '08-15': 1, '11-01': 1, '11-11': 1, '12-25': 1 };
  R.isOff = function (iso) {
    if (D.isWeekend(iso)) return true;
    var md = iso.slice(5);
    if (FIXED_OFF[md] || md >= '12-24' || md <= '01-01') return true;
    var em = easterMonday(D.year(iso));
    return iso === em || iso === D.add(em, 38) || iso === D.add(em, 49); // lundi de Pâques, Ascension, lundi de Pentecôte
  };
  R.nextOpen = function (iso) { var x = iso; while (R.isOff(x)) x = D.add(x, 1); return x; };

  /* ---------- Créneaux de séance ---------- */
  R.slots = {
    AM: { id: 'AM', label: 'Matin', start: '09:00', end: '12:30', hours: 3.5 },
    PM: { id: 'PM', label: 'Après-midi', start: '14:00', end: '17:30', hours: 3.5 }
  };

  /* ---------- Référentiel national qualité (Qualiopi) : 7 critères, 32 indicateurs ----------
     scope : 'tous' | 'certifiant' (formations certifiantes) | 'alternance' | 'cfa' (non applicable ici). */
  R.qualiopi = [
    { n: 1, title: "Conditions d’information du public sur les prestations, les délais d’accès et les résultats obtenus", indicators: [
      { n: 1, label: 'Information accessible sur les prestations (prérequis, objectifs, durée, modalités, tarifs, contacts, accessibilité)', scope: 'tous' },
      { n: 2, label: 'Indicateurs de résultats diffusés', scope: 'tous' },
      { n: 3, label: "Taux d’obtention des certifications, blocs de compétences, équivalences, passerelles et débouchés", scope: 'certifiant' }
    ] },
    { n: 2, title: 'Identification précise des objectifs et adaptation des prestations aux publics lors de la conception', indicators: [
      { n: 4, label: 'Analyse du besoin du bénéficiaire avec l’entreprise ou le financeur', scope: 'tous' },
      { n: 5, label: 'Objectifs opérationnels et évaluables de la prestation', scope: 'tous' },
      { n: 6, label: 'Contenus et modalités de mise en œuvre adaptés aux objectifs et aux publics', scope: 'tous' },
      { n: 7, label: 'Adéquation des contenus aux exigences de la certification visée', scope: 'certifiant' },
      { n: 8, label: "Procédures de positionnement et d’évaluation des acquis à l’entrée", scope: 'tous' }
    ] },
    { n: 3, title: "Adaptation aux publics des prestations et des modalités d’accueil, d’accompagnement, de suivi et d’évaluation", indicators: [
      { n: 9, label: 'Information des publics sur les conditions de déroulement', scope: 'tous' },
      { n: 10, label: "Adaptation de la prestation, de l’accompagnement et du suivi", scope: 'tous' },
      { n: 11, label: "Évaluation de l’atteinte des objectifs par les bénéficiaires", scope: 'tous' },
      { n: 12, label: "Engagement des bénéficiaires et prévention des ruptures de parcours", scope: 'tous' },
      { n: 13, label: 'Articulation des apprentissages entre le centre et l’entreprise', scope: 'alternance' },
      { n: 14, label: 'Accompagnement socio-professionnel, éducatif et citoyen', scope: 'cfa' },
      { n: 15, label: "Information des apprentis sur leurs droits, devoirs et règles de santé et sécurité", scope: 'cfa' },
      { n: 16, label: 'Conditions de présentation des bénéficiaires à la certification', scope: 'certifiant' }
    ] },
    { n: 4, title: "Adéquation des moyens pédagogiques, techniques et d’encadrement", indicators: [
      { n: 17, label: 'Moyens humains et techniques adaptés, environnement approprié', scope: 'tous' },
      { n: 18, label: 'Coordination des intervenants internes et externes', scope: 'tous' },
      { n: 19, label: 'Ressources pédagogiques mises à disposition et appropriation par les bénéficiaires', scope: 'tous' },
      { n: 20, label: 'Personnels dédiés (mobilité, référent handicap, conseil de perfectionnement)', scope: 'cfa' }
    ] },
    { n: 5, title: 'Qualification et développement des compétences des personnels', indicators: [
      { n: 21, label: 'Compétences des intervenants internes et externes adaptées aux prestations', scope: 'tous' },
      { n: 22, label: 'Développement des compétences des salariés', scope: 'tous' }
    ] },
    { n: 6, title: 'Inscription et investissement dans l’environnement professionnel', indicators: [
      { n: 23, label: 'Veille légale et réglementaire', scope: 'tous' },
      { n: 24, label: 'Veille sur les emplois, les métiers et les compétences', scope: 'tous' },
      { n: 25, label: 'Veille sur les innovations pédagogiques et technologiques', scope: 'tous' },
      { n: 26, label: 'Accueil et accompagnement des personnes en situation de handicap', scope: 'tous' },
      { n: 27, label: 'Sous-traitance et portage salarial conformes au référentiel', scope: 'tous' },
      { n: 28, label: 'Réseau de partenaires socio-économiques (formations en situation de travail)', scope: 'alternance' },
      { n: 29, label: "Insertion professionnelle ou poursuite d’études", scope: 'cfa' }
    ] },
    { n: 7, title: 'Recueil et prise en compte des appréciations et des réclamations', indicators: [
      { n: 30, label: 'Recueil des appréciations des parties prenantes', scope: 'tous' },
      { n: 31, label: 'Traitement des difficultés, des réclamations et des aléas', scope: 'tous' },
      { n: 32, label: "Mesures d’amélioration issues de l’analyse des appréciations et des réclamations", scope: 'tous' }
    ] }
  ];

  /* Questions des évaluations de satisfaction (notes de 1 à 5). */
  R.evalQuestions = [
    { id: 'contenu', label: 'Qualité du contenu' },
    { id: 'animation', label: "Qualité de l’animation" },
    { id: 'organisation', label: 'Organisation et accueil' },
    { id: 'supports', label: 'Supports et ressources' },
    { id: 'objectifs', label: 'Atteinte des objectifs' }
  ];
})();
