/* Trame — données de démonstration. Tout est fictif (personnes, entreprises, montants) et généré de façon
   déterministe à partir de la date du jour : les sessions « en cours », les échéances et les relances
   sont toujours d'actualité au moment de la présentation. */
(function () {
  'use strict';
  var TR = window.TR, D = TR.d, R = TR.rules;

  var FN_FR_F = ['Camille', 'Inès', 'Clémence', 'Sophie', 'Élodie', 'Juliette', 'Nadia', 'Hélène', 'Laure', 'Pauline', 'Margaux', 'Céline', 'Yasmine', 'Agathe', 'Mathilde', 'Anaïs', 'Lucie', 'Charlotte'];
  var FN_FR_M = ['Julien', 'Thomas', 'Nicolas', 'Antoine', 'Mathieu', 'Hugo', 'Romain', 'Olivier', 'Étienne', 'Maxime', 'Karim', 'Didier', 'Aurélien', 'Bastien', 'Cédric', 'Vincent', 'Samuel', 'Florian'];
  var FN_CI_F = ['Aïcha', 'Mariam', 'Awa', 'Fatou', 'Adjoua', 'Rokia', 'Salimata', 'Aminata', 'Affoué', 'Akissi', 'Bintou', 'Christelle', 'Grâce', 'Nafissatou'];
  var FN_CI_M = ['Koffi', 'Ibrahim', 'Yao', 'Moussa', 'Kouadio', 'Seydou', 'Bakary', 'Lassina', 'Franck', 'Serge', 'Souleymane', 'Arnaud', 'Désiré', 'Mamadou'];
  var LN_FR = ['Lemoine', 'Garnier', 'Roussel', 'Marchand', 'Perrin', 'Fontaine', 'Chevalier', 'Renaud', 'Besson', 'Lacroix', 'Vasseur', 'Hamel', 'Maillard', 'Poirier', 'Barbier', 'Delmas', 'Girard', 'Leblanc', 'Morel', 'Caron', 'Brunet', 'Collin', 'Aubert', 'Rey', 'Picard', 'Gaillard', 'Benoît', 'Mallet'];
  var LN_CI = ['Kouassi', 'Traoré', 'Koné', 'Bamba', 'Ouattara', "N’Guessan", 'Diabaté', 'Yao', 'Coulibaly', 'Touré', 'Konan', 'Soro', 'Diallo', 'Aka', 'Cissé', 'Brou', 'Fofana', 'Assi', 'Sangaré', 'Kouamé', 'Gnagne', 'Dosso'];
  var JOBS = [['Responsable commercial', 'Responsable commerciale'], ['Directeur marketing', 'Directrice marketing'], ['Contrôleur de gestion', 'Contrôleuse de gestion'], ['Chef de projet', 'Cheffe de projet'], ['Responsable RH', 'Responsable RH'], ['Directeur de site', 'Directrice de site'], ['Ingénieur d’affaires', 'Ingénieure d’affaires'], ['Responsable financier', 'Responsable financière'], ['Manager de proximité', 'Manager de proximité'], ['Directeur des opérations', 'Directrice des opérations'], ['Chef de produit', 'Cheffe de produit'], ['Responsable logistique', 'Responsable logistique'], ['Consultant senior', 'Consultante senior'], ['Directeur régional', 'Directrice régionale'], ['Responsable qualité', 'Responsable qualité'], ['Chef de service', 'Cheffe de service'], ['Responsable achats', 'Responsable achats'], ['Directeur d’agence', 'Directrice d’agence']];
  var HR_JOBS = [['Responsable formation', 'Responsable formation'], ['Directeur des ressources humaines', 'Directrice des ressources humaines'], ['Chargé de développement RH', 'Chargée de développement RH'], ['Responsable développement des talents', 'Responsable développement des talents'], ['DRH', 'DRH']];
  var CITIES_FR = ['Paris', 'Boulogne-Billancourt', 'Versailles', 'Lyon', 'Villeurbanne', 'Nanterre', 'Massy', 'Lille', 'Nantes', 'Grenoble', 'Saint-Étienne', 'Montreuil'];
  var CITIES_CI = ['Abidjan', 'Abidjan', 'Abidjan', 'Yamoussoukro', 'Bouaké', 'San-Pédro', 'Grand-Bassam'];
  var DOMAINS = ['Stratégie', 'Finance', 'Leadership', 'Marketing', 'Digital & IA', 'Contrôle de gestion', 'Ressources humaines', 'Droit des affaires', 'RSE', 'Gestion de projet', 'Recherche', 'Négociation'];
  var COMMENTS_POS = [
    'Intervenant très clair, beaucoup de cas concrets directement applicables.',
    'Très bon équilibre entre apports théoriques et mises en situation.',
    'Le groupe était riche, les échanges entre pairs valent autant que le cours.',
    'Organisation impeccable, convocation et supports reçus à temps.',
    'J’ai pu appliquer la méthode dès la semaine suivante avec mon équipe.',
    'Formation dense mais bien rythmée, je la recommande.',
    'Les études de cas africaines étaient particulièrement pertinentes.',
    'Supports de qualité, disponibles sur la plateforme avant la séance.'
  ];
  var COMMENTS_NEG = [
    'Le rythme était trop soutenu le deuxième jour, manque de temps pour les exercices.',
    'La salle était trop petite pour le groupe et la visio coupait régulièrement.',
    'Supports reçus tardivement, difficile de préparer la séance.',
    'Contenu trop généraliste par rapport au programme annoncé.',
    'J’aurais souhaité davantage d’accompagnement individuel sur mon projet.'
  ];

  function slug(s) { return TR.norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function round50(x) { return Math.round(x / 50) * 50; }

  var isOff = R.isOff, nextOpen = R.nextOpen;

  function build(schema) {
    var rnd = TR.prng(20270113);
    var T = D.today();
    var db = {
      meta: { schema: schema, seededOn: T, seq: {} },
      settings: { productName: 'Trame', tenantName: 'Institut Démo Executive Education', tenantShort: 'ID', accent: 'outremer' },
      ctx: { space: 'bo', role: 'direction', siteId: 'all' },
      entities: [], sites: [], rooms: [], staff: [], programmes: [], sessions: [], seances: [], people: [], companies: [],
      trainers: [], opportunities: [], quotes: [], enrolments: [], documents: [], attendance: [], evalForms: [], evalResponses: [],
      certificates: [], invoices: [], tasks: [], automations: [], automationRuns: [], events: [], complaints: [], actions: [], integrations: []
    };
    function nid(prefix, width) { db.meta.seq[prefix] = (db.meta.seq[prefix] || 0) + 1; return prefix + pad(db.meta.seq[prefix], width || 4); }
    function clampPast(iso) { return iso > T ? D.add(T, -rnd.int(0, 6)) : iso; }

    /* ---------- Structure : entités, sites, salles, équipe ---------- */
    db.entities = [
      { id: 'FR', name: 'Institut Démo Executive Education SAS', country: 'France', currency: 'EUR', vatRate: 0, vatNote: 'Exonération de TVA — article 261-4-4° a du CGI', invoicePrefix: 'FAC', nda: '11 75 00000 75' },
      { id: 'CI', name: "Institut Démo Executive Education Côte d’Ivoire SARL", country: "Côte d’Ivoire", currency: 'XOF', vatRate: 0.18, vatNote: 'TVA 18 %', invoicePrefix: 'FCI', nda: 'Agrément FDFP (démo)' }
    ];
    db.sites = [
      { id: 'PAR', name: 'Paris', label: 'Paris — siège', entityId: 'FR', city: 'Paris 15e', country: 'France' },
      { id: 'LYO', name: 'Lyon', label: 'Lyon', entityId: 'FR', city: 'Lyon 3e', country: 'France' },
      { id: 'ABJ', name: 'Abidjan', label: 'Abidjan', entityId: 'CI', city: 'Abidjan — Plateau', country: "Côte d’Ivoire" }
    ];
    db.rooms = [
      { id: 'PAR-1', siteId: 'PAR', name: 'Amphi Seine', capacity: 60, equip: ['Captation vidéo', 'Visio hybride'] },
      { id: 'PAR-2', siteId: 'PAR', name: 'Salle Vaugirard', capacity: 28, equip: ['Écran interactif', 'Visio hybride'] },
      { id: 'PAR-3', siteId: 'PAR', name: 'Salle Convention', capacity: 20, equip: ['Écran interactif'] },
      { id: 'PAR-4', siteId: 'PAR', name: 'Salle Brancion', capacity: 16, equip: ['Écran interactif'] },
      { id: 'PAR-5', siteId: 'PAR', name: 'Studio 5', capacity: 10, equip: ['Studio d’enregistrement'] },
      { id: 'LYO-1', siteId: 'LYO', name: 'Salle Bellecour', capacity: 22, equip: ['Écran interactif', 'Visio hybride'] },
      { id: 'LYO-2', siteId: 'LYO', name: 'Salle Confluence', capacity: 16, equip: ['Écran interactif'] },
      { id: 'LYO-3', siteId: 'LYO', name: 'Salle Fourvière', capacity: 12, equip: [] },
      { id: 'ABJ-1', siteId: 'ABJ', name: 'Salle Ébrié', capacity: 30, equip: ['Visio hybride', 'Groupe électrogène'] },
      { id: 'ABJ-2', siteId: 'ABJ', name: 'Salle Plateau', capacity: 20, equip: ['Écran interactif'] },
      { id: 'ABJ-3', siteId: 'ABJ', name: 'Salle Cocody', capacity: 14, equip: [] },
      { id: 'VISIO', siteId: null, name: 'Classe virtuelle Teams', capacity: 80, virtual: true, equip: ['Microsoft Teams'] },
      { id: 'EXT', siteId: null, name: 'Lieu extérieur (client ou hôtel)', capacity: 200, external: true, equip: [] }
    ];
    db.staff = [
      { id: 'S-01', name: 'Hélène Roussel', role: 'Direction', title: 'Directrice générale', siteId: 'PAR' },
      { id: 'S-02', name: 'Marc Besson', role: 'Direction', title: 'Directeur des opérations', siteId: 'PAR' },
      { id: 'S-03', name: 'Camille Perrin', role: 'Conseiller formation', title: 'Conseillère formation', siteId: 'PAR' },
      { id: 'S-04', name: 'Karim Hamel', role: 'Conseiller formation', title: 'Conseiller formation grands comptes', siteId: 'PAR' },
      { id: 'S-05', name: 'Élodie Vasseur', role: 'Conseiller formation', title: 'Conseillère formation', siteId: 'LYO' },
      { id: 'S-06', name: 'Awa Koné', role: 'Conseiller formation', title: 'Conseillère formation', siteId: 'ABJ' },
      { id: 'S-07', name: "Serge N’Guessan", role: 'Conseiller formation', title: 'Responsable développement Afrique de l’Ouest', siteId: 'ABJ' },
      { id: 'S-08', name: 'Nadia Delmas', role: 'Gestionnaire de formation', title: 'Gestionnaire de formation', siteId: 'PAR' },
      { id: 'S-09', name: 'Thomas Girard', role: 'Gestionnaire de formation', title: 'Gestionnaire de formation', siteId: 'PAR' },
      { id: 'S-10', name: 'Pauline Morel', role: 'Gestionnaire de formation', title: 'Gestionnaire de formation', siteId: 'LYO' },
      { id: 'S-11', name: 'Rokia Diabaté', role: 'Gestionnaire de formation', title: 'Gestionnaire de formation', siteId: 'ABJ' },
      { id: 'S-12', name: 'Olivier Lacroix', role: 'Finance', title: 'Responsable administratif et financier', siteId: 'PAR' },
      { id: 'S-13', name: 'Franck Aka', role: 'Finance', title: 'Comptable', siteId: 'ABJ' },
      { id: 'S-14', name: 'Laure Fontaine', role: 'Qualité', title: 'Responsable qualité et certification', siteId: 'PAR' }
    ];
    db.staff.forEach(function (s) { s.email = slug(s.name.split(' ')[0]) + '.' + slug(s.name.split(' ').slice(1).join(' ')) + '@institut-demo.example'; });
    function staffOf(role, siteId) {
      var l = db.staff.filter(function (s) { return s.role === role && s.siteId === siteId; });
      if (!l.length) l = db.staff.filter(function (s) { return s.role === role; });
      return l;
    }

    /* ---------- Personnes ---------- */
    var usedNames = {};
    function makeName(ci) {
      for (var tries = 0; tries < 30; tries++) {
        var female = rnd.chance(0.48);
        var local = ci ? rnd.chance(0.9) : rnd.chance(0.14);
        var fn = rnd.pick(local ? (female ? FN_CI_F : FN_CI_M) : (female ? FN_FR_F : FN_FR_M));
        var ln = rnd.pick(local ? LN_CI : LN_FR);
        if (fn !== ln && !usedNames[fn + ' ' + ln]) { usedNames[fn + ' ' + ln] = 1; return { fn: fn, ln: ln, female: female }; }
      }
      var n2 = { fn: rnd.pick(FN_FR_F), ln: rnd.pick(LN_FR) + '-' + rnd.pick(LN_CI), female: true };
      usedNames[n2.fn + ' ' + n2.ln] = 1;
      return n2;
    }
    function phone(ci) {
      var p = function () { return pad(rnd.int(0, 99), 2); };
      return ci ? '+225 07 ' + p() + ' ' + p() + ' ' + p() + ' ' + p() : '06 ' + p() + ' ' + p() + ' ' + p() + ' ' + p();
    }
    function makePerson(o) { // o : { siteId, companyId, kinds, createdAt, source, jobs, jobIndex }
      var ci = o.siteId === 'ABJ', nm = makeName(ci), comp = o.companyId ? db.companies.filter(function (c) { return c.id === o.companyId; })[0] : null;
      var p = {
        id: nid('P-', 4), firstName: nm.fn, lastName: nm.ln, name: nm.fn + ' ' + nm.ln,
        email: slug(nm.fn) + '.' + slug(nm.ln) + '@' + (comp ? slug(comp.name) : 'courriel') + '.example',
        phone: phone(ci), city: comp ? comp.city.split(' — ')[0] : rnd.pick(ci ? CITIES_CI : CITIES_FR), country: ci ? "Côte d’Ivoire" : 'France',
        jobTitle: (o.jobs ? o.jobs[o.jobIndex % o.jobs.length] : rnd.pick(JOBS))[nm.female ? 1 : 0], companyId: o.companyId || null, kinds: o.kinds || ['prospect'],
        createdAt: o.createdAt || T, source: o.source || rnd.pick(R.oppSources), siteId: o.siteId,
        m365: null, moodle: false, consent: true
      };
      db.people.push(p);
      return p;
    }

    /* ---------- Entreprises ---------- */
    [
      ['Orbis Industrie', 'Industrie', 'ETI', 'Massy', 'PAR', 'OPCO 2i', true],
      ['Maison Verdier', 'Luxe et distribution', 'PME', 'Paris 8e', 'PAR', 'L’Opcommerce', false],
      ['Néréa Assurances', 'Assurance', 'Grande entreprise', 'Lyon 3e', 'LYO', 'Atlas', true],
      ['Groupe Altaïr Santé', 'Santé', 'ETI', 'Paris 13e', 'PAR', 'OPCO Santé', false],
      ['Sodélec Énergie', 'Énergie', 'Grande entreprise', 'Nanterre', 'PAR', 'OPCO 2i', true],
      ['Cabinet Halévy & Associés', 'Conseil', 'PME', 'Paris 9e', 'PAR', 'Atlas', false],
      ['Transports Marceau', 'Transport et logistique', 'ETI', 'Vénissieux', 'LYO', 'OPCO Mobilités', false],
      ['Lumio Retail', 'Distribution', 'ETI', 'Lille', 'PAR', 'L’Opcommerce', false],
      ['Crédit Rhodanien', 'Banque', 'Grande entreprise', 'Lyon 2e', 'LYO', 'Atlas', true],
      ['Aéroparts Atlantique', 'Aéronautique', 'ETI', 'Toulouse', 'PAR', 'OPCO 2i', false],
      ['Clinique des Tilleuls', 'Santé', 'PME', 'Villeurbanne', 'LYO', 'OPCO Santé', false],
      ['Hexa Conseil', 'Conseil', 'PME', 'Paris 2e', 'PAR', 'Atlas', false],
      ['Biotechnia', 'Biotechnologies', 'PME', 'Lyon 7e', 'LYO', 'OPCO 2i', false],
      ['Mutuelle Saint-Clair', 'Mutuelle', 'ETI', 'Paris 14e', 'PAR', 'Atlas', false],
      ['Imprimerie Garance', 'Industrie graphique', 'PME', 'Saint-Étienne', 'LYO', 'OPCO EP', false],
      ['Eurofret Logistique', 'Transport et logistique', 'ETI', 'Roissy-en-France', 'PAR', 'OPCO Mobilités', false],
      ['Pharma Céladon', 'Pharmacie', 'ETI', 'Lyon 8e', 'LYO', 'OPCO 2i', false],
      ['Ateliers Brossard', 'Bâtiment', 'PME', 'Nantes', 'PAR', 'Constructys', false],
      ['Banque du Littoral', 'Banque', 'Grande entreprise', 'Abidjan — Plateau', 'ABJ', null, true],
      ['Kaona Télécom', 'Télécommunications', 'Grande entreprise', 'Abidjan — Marcory', 'ABJ', null, false],
      ["Cacao d’Ébrié Export", 'Agro-industrie', 'ETI', 'San-Pédro', 'ABJ', null, false],
      ['Sahel Logistique', 'Transport et logistique', 'ETI', 'Abidjan — Treichville', 'ABJ', null, false],
      ['Akwaba Distribution', 'Distribution', 'ETI', 'Abidjan — Yopougon', 'ABJ', null, false],
      ['Lagune Énergie', 'Énergie', 'Grande entreprise', 'Abidjan — Plateau', 'ABJ', null, true],
      ['Port Service Abidjan', 'Services portuaires', 'ETI', 'Abidjan — Vridi', 'ABJ', null, false],
      ['AgroNord', 'Agro-industrie', 'PME', 'Korhogo', 'ABJ', null, false],
      ['Assurances Baobab', 'Assurance', 'ETI', 'Abidjan — Cocody', 'ABJ', null, false],
      ['Minière du Bandama', 'Mines', 'Grande entreprise', 'Yamoussoukro', 'ABJ', null, false]
    ].forEach(function (c) {
      var owners = staffOf('Conseiller formation', c[4]);
      db.companies.push({
        id: nid('C-', 3), name: c[0], sector: c[1], size: c[2], city: c[3], country: c[4] === 'ABJ' ? "Côte d’Ivoire" : 'France',
        siteId: c[4], opco: c[5], frameworkAgreement: c[6], ownerId: rnd.pick(owners).id, type: 'prospect',
        createdAt: D.add(T, -rnd.int(200, 1400)), employees: c[2] === 'PME' ? rnd.int(60, 240) : c[2] === 'ETI' ? rnd.int(300, 3500) : rnd.int(5000, 22000)
      });
    });
    db.companies.forEach(function (c) {
      var n = c.size === 'PME' ? 1 : 2;
      c.contactIds = [];
      for (var i = 0; i < n; i++) c.contactIds.push(makePerson({ siteId: c.siteId, companyId: c.id, kinds: ['contact'], jobs: HR_JOBS, jobIndex: i + c.name.length, createdAt: c.createdAt, source: 'Partenaire' }).id);
    });
    function companyByName(n) { return db.companies.filter(function (c) { return c.name === n; })[0]; }

    /* ---------- Formateurs ---------- */
    for (var ti = 0; ti < 38; ti++) {
      var tSite = ti % 5 === 0 ? 'ABJ' : ti % 4 === 1 ? 'LYO' : 'PAR';
      var tn = makeName(tSite === 'ABJ');
      var dom = [DOMAINS[ti % DOMAINS.length]];
      if (rnd.chance(0.55)) { var d2 = rnd.pick(DOMAINS); if (dom.indexOf(d2) === -1) dom.push(d2); }
      var status = rnd.chance(0.55) ? 'Prestataire' : rnd.chance(0.67) ? 'Vacataire' : 'Salarié';
      var ci = tSite === 'ABJ';
      db.trainers.push({
        id: nid('T-', 3), firstName: tn.fn, lastName: tn.ln, name: tn.fn + ' ' + tn.ln,
        email: slug(tn.fn) + '.' + slug(tn.ln) + '@intervenants.example', phone: phone(ci),
        expertise: dom, status: status, siteId: tSite, siteIds: tSite === 'PAR' && rnd.chance(0.35) ? ['PAR', 'LYO'] : [tSite],
        remote: rnd.chance(0.7), currency: ci ? 'XOF' : 'EUR',
        dayRate: ci ? rnd.int(6, 14) * 50000 : rnd.int(14, 36) * 50,
        since: D.add(T, -rnd.int(120, 3200)),
        docs: {
          cv: true, diplomes: rnd.chance(0.92),
          contrat: rnd.chance(0.86) ? 'signé' : 'à signer',
          attestationSociale: status === 'Prestataire' ? D.add(T, rnd.chance(0.82) ? rnd.int(10, 170) : -rnd.int(5, 60)) : null
        },
        unavailable: [],
        bio: 'Intervient en ' + dom.join(' et ').toLowerCase() + ' depuis ' + rnd.int(4, 22) + ' ans, auprès de comités de direction et de managers.'
      });
    }
    function trainersFor(domains, siteId, n) {
      var pool = db.trainers.filter(function (t) {
        var okDom = t.expertise.some(function (e) { return domains.indexOf(e) !== -1; });
        var okSite = siteId === 'VISIO' ? t.remote : t.siteIds.indexOf(siteId) !== -1;
        return okDom && okSite;
      });
      if (pool.length < n) pool = pool.concat(db.trainers.filter(function (t) { return pool.indexOf(t) === -1 && (siteId === 'VISIO' ? t.remote : t.siteIds.indexOf(siteId) !== -1); }));
      if (pool.length < n) pool = pool.concat(db.trainers.filter(function (t) { return pool.indexOf(t) === -1; }));
      return rnd.shuffle(pool.slice(0, Math.max(n + 3, 6))).slice(0, n);
    }

    /* ---------- Catalogue ---------- */
    function prog(o) {
      o.durationHours = o.durationHours || o.durationDays * 7;
      o.lmsCourse = 'LMS-' + o.id;
      db.programmes.push(o);
    }
    prog({ id: 'EMBA', title: 'Executive MBA', family: 'Diplômant', domain: 'Management général', level: 'Titre RNCP de niveau 7', durationDays: 52, months: 18, modality: 'Mixte', priceEUR: 32000, priceXOF: 14500000, cpf: true, rhythm: { gap: 28, len: 3 }, domains: ['Stratégie', 'Finance', 'Leadership', 'Marketing', 'Digital & IA'],
      audience: 'Cadres dirigeants et managers confirmés, 8 ans d’expérience minimum.', prerequisites: 'Bac+4 ou validation des acquis, entretien de motivation.',
      objectives: ['Élaborer et piloter une stratégie d’entreprise', 'Décider à partir des données financières', 'Conduire une transformation et mobiliser les équipes', 'Diriger un centre de profit'],
      modules: ['Stratégie d’entreprise et modèles d’affaires', 'Finance d’entreprise et création de valeur', 'Leadership et transformation', 'Marketing stratégique et expérience client', 'Pilotage de la performance', 'Droit des affaires et gouvernance', 'Innovation, données et IA', 'Séminaire international', 'Projet stratégique de fin d’études'] });
    prog({ id: 'MBADIA', title: 'MBA Digital et intelligence artificielle', family: 'Diplômant', domain: 'Digital', level: 'Titre RNCP de niveau 7', durationDays: 40, months: 12, modality: 'À distance', priceEUR: 14500, cpf: true, rhythm: { gap: 21, len: 2 }, domains: ['Digital & IA', 'Marketing', 'Gestion de projet'],
      audience: 'Managers et chefs de projet engagés dans la transformation numérique.', prerequisites: 'Bac+3 et 3 ans d’expérience.',
      objectives: ['Définir une stratégie digitale', 'Déployer des cas d’usage d’IA générative', 'Piloter un produit numérique', 'Maîtriser les risques cyber et réglementaires'],
      modules: ['Stratégie digitale', 'Données et IA générative pour décideurs', 'Marketing digital et croissance', 'Produit et agilité', 'Cybersécurité et conformité', 'Conduite du changement', 'Projet de synthèse'] });
    prog({ id: 'CDG', title: 'Cycle Contrôle de gestion', family: 'Certifiant', domain: 'Finance et contrôle de gestion', level: 'Titre RNCP de niveau 7', durationDays: 30, months: 9, modality: 'Présentiel', priceEUR: 9800, priceXOF: 4900000, cpf: true, rhythm: { gap: 28, len: 3 }, domains: ['Contrôle de gestion', 'Finance'],
      audience: 'Contrôleurs de gestion, responsables financiers, managers opérationnels.', prerequisites: 'Bac+3 ou 5 ans d’expérience en gestion.',
      objectives: ['Construire un système de coûts', 'Élaborer budgets et prévisions', 'Concevoir des tableaux de bord', 'Jouer un rôle de partenaire des opérationnels'],
      modules: ['Comptabilité de gestion et calcul des coûts', 'Budgets et prévisions', 'Tableaux de bord et indicateurs', 'Contrôle de gestion des activités de service', 'Systèmes d’information décisionnels', 'Mémoire professionnel'] });
    prog({ id: 'DBA', title: 'Doctorate of Business Administration', family: 'Diplômant', domain: 'Recherche appliquée', level: 'Diplôme d’établissement', durationDays: 45, months: 36, modality: 'Mixte', priceEUR: 27000, cpf: false, rhythm: { gap: 42, len: 2 }, domains: ['Recherche', 'Stratégie'],
      audience: 'Dirigeants et consultants souhaitant produire une recherche appliquée.', prerequisites: 'Master ou MBA, projet de recherche validé par le comité scientifique.',
      objectives: ['Formuler une problématique de recherche', 'Maîtriser les méthodes qualitatives et quantitatives', 'Rédiger et soutenir une thèse professionnelle'],
      modules: ['Épistémologie et design de recherche', 'Méthodes qualitatives', 'Méthodes quantitatives', 'Revue de littérature', 'Séminaires de thèse', 'Soutenance'] });
    prog({ id: 'VAE', title: 'VAE Manager marketing et stratégie commerciale', family: 'VAE', domain: 'Marketing et commercial', level: 'Titre RNCP de niveau 7', durationDays: 8, durationHours: 24, months: 12, modality: 'À distance', priceEUR: 4200, cpf: true, rhythm: { gap: 30, len: 1 }, vae: true, domains: ['Marketing', 'Négociation'],
      audience: 'Professionnels justifiant d’au moins un an d’expérience en lien avec la certification.', prerequisites: 'Recevabilité prononcée.',
      objectives: ['Formaliser son expérience au regard du référentiel', 'Rédiger le dossier de validation', 'Préparer l’entretien avec le jury'],
      modules: ['Recevabilité et cadrage', 'Accompagnement méthodologique', 'Ateliers d’écriture du dossier', 'Préparation au jury'] });
    prog({ id: 'MGP', title: 'Cycle Management général', family: 'Certifiant', domain: 'Management général', level: 'Certificat d’établissement', durationDays: 18, months: 6, modality: 'Présentiel', priceEUR: 7900, priceXOF: 3900000, cpf: false, rhythm: { gap: 28, len: 3 }, domains: ['Stratégie', 'Leadership', 'Finance', 'Marketing'],
      audience: 'Managers appelés à prendre une direction d’unité ou de filiale.', prerequisites: '5 ans d’expérience managériale.',
      objectives: ['Comprendre les leviers de la stratégie', 'Lire les états financiers', 'Animer et faire grandir une équipe', 'Décider dans l’incertitude'],
      modules: ['Fondamentaux de la stratégie', 'Finance pour dirigeants', 'Management des équipes', 'Marketing et développement commercial', 'Pilotage et décision', 'Projet d’application'] });
    prog({ id: 'RHS', title: 'Cycle Piloter la fonction RH', family: 'Certifiant', domain: 'Ressources humaines', level: 'Certificat d’établissement', durationDays: 12, months: 4, modality: 'Présentiel', priceEUR: 5600, cpf: false, rhythm: { gap: 21, len: 2 }, domains: ['Ressources humaines', 'Droit des affaires'],
      audience: 'Responsables RH et managers prenant une fonction RH.', prerequisites: 'Expérience en ressources humaines ou en management.',
      objectives: ['Aligner la politique RH sur la stratégie', 'Sécuriser les pratiques au regard du droit social', 'Piloter les compétences et la rémunération'],
      modules: ['Stratégie RH et gestion des compétences', 'Droit social', 'Rémunération et avantages', 'Développement des compétences', 'Données RH et SIRH', 'Dialogue social'] });
    prog({ id: 'FNF', title: 'Finance pour non-financiers', family: 'Formation courte', domain: 'Finance et contrôle de gestion', level: null, durationDays: 3, modality: 'Présentiel', priceEUR: 2150, priceXOF: 950000, cpf: false, domains: ['Finance', 'Contrôle de gestion'],
      audience: 'Managers et chefs de projet sans formation financière.', prerequisites: 'Aucun.',
      objectives: ['Lire un bilan et un compte de résultat', 'Comprendre trésorerie et besoin en fonds de roulement', 'Évaluer la rentabilité d’un investissement'],
      modules: ['Lire un bilan et un compte de résultat', 'Trésorerie et besoin en fonds de roulement', 'Rentabilité d’un investissement'] });
    prog({ id: 'LEAD', title: 'Leadership et management d’équipe', family: 'Formation courte', domain: 'Management général', level: null, durationDays: 4, modality: 'Présentiel', priceEUR: 2890, priceXOF: 1250000, cpf: false, domains: ['Leadership'],
      audience: 'Managers de proximité et responsables d’équipe.', prerequisites: 'Encadrer une équipe ou être en prise de poste.',
      objectives: ['Adapter sa posture de leader', 'Mener des entretiens de feedback', 'Déléguer et responsabiliser', 'Accompagner le changement'],
      modules: ['Postures de leadership', 'Feedback et entretiens', 'Déléguer et responsabiliser', 'Conduire le changement'] });
    prog({ id: 'TDIG', title: 'Piloter la transformation digitale', family: 'Formation courte', domain: 'Digital', level: null, durationDays: 5, modality: 'Mixte', priceEUR: 3400, cpf: false, domains: ['Digital & IA', 'Gestion de projet'],
      audience: 'Dirigeants et responsables de la transformation.', prerequisites: 'Aucun.',
      objectives: ['Évaluer la maturité numérique', 'Bâtir une feuille de route', 'Mettre en place une gouvernance'],
      modules: ['Diagnostic de maturité', 'Feuille de route', 'Données et IA', 'Gouvernance', 'Plan de transformation'] });
    prog({ id: 'NEGO', title: 'Négociation commerciale complexe', family: 'Formation courte', domain: 'Marketing et commercial', level: null, durationDays: 2, modality: 'Présentiel', priceEUR: 1590, priceXOF: 700000, cpf: false, domains: ['Négociation', 'Marketing'],
      audience: 'Commerciaux grands comptes et acheteurs.', prerequisites: 'Pratique de la négociation.',
      objectives: ['Préparer une négociation à forts enjeux', 'Traiter objections et blocages'],
      modules: ['Préparer une négociation complexe', 'Tactiques et traitement des objections'] });
    prog({ id: 'RSE', title: 'Stratégie RSE et rapport de durabilité', family: 'Formation courte', domain: 'RSE', level: null, durationDays: 3, modality: 'Mixte', priceEUR: 2300, cpf: false, domains: ['RSE', 'Stratégie'],
      audience: 'Directions générales, financières et RSE.', prerequisites: 'Aucun.',
      objectives: ['Comprendre le cadre CSRD et la double matérialité', 'Choisir ses indicateurs', 'Construire une feuille de route'],
      modules: ['Cadre CSRD et double matérialité', 'Indicateurs extra-financiers', 'Feuille de route RSE'] });
    prog({ id: 'GPRO', title: 'Gestion de projet et agilité', family: 'Formation courte', domain: 'Gestion de projet', level: null, durationDays: 3, modality: 'Présentiel', priceEUR: 1950, priceXOF: 850000, cpf: false, domains: ['Gestion de projet'],
      audience: 'Chefs de projet et managers.', prerequisites: 'Aucun.',
      objectives: ['Cadrer et planifier un projet', 'Choisir entre approches prédictives et agiles', 'Piloter les risques'],
      modules: ['Cadrage et planification', 'Méthodes agiles', 'Risques et pilotage'] });
    prog({ id: 'INTRA', title: 'Parcours sur mesure intra-entreprise', family: 'Sur mesure', domain: 'Management général', level: null, durationDays: 10, months: 3, modality: 'Présentiel', priceEUR: 42000, priceXOF: 18500000, cpf: false, rhythm: { gap: 21, len: 2 }, intra: true, domains: ['Leadership', 'Stratégie', 'Gestion de projet'],
      audience: 'Population définie avec l’entreprise cliente.', prerequisites: 'Définis lors du diagnostic.',
      objectives: ['Répondre à un enjeu de transformation propre à l’entreprise', 'Créer un langage managérial commun'],
      modules: ['Diagnostic et co-conception', 'Ateliers managériaux', 'Co-développement', 'Restitution et plan d’action'] });
    function progOf(id) { return db.programmes.filter(function (p) { return p.id === id; })[0]; }

    /* ---------- Sessions ---------- */
    var sessionSpecs = [
      { p: 'EMBA', site: 'PAR', s: -400, e: 150, cap: 28, label: 'Promotion 2025' },
      { p: 'EMBA', site: 'PAR', s: -90, e: 450, cap: 28, label: 'Promotion 2026' },
      { p: 'EMBA', site: 'ABJ', s: -60, e: 480, cap: 24, label: 'Promotion Abidjan 2026' },
      { p: 'EMBA', site: 'PAR', s: 75, e: 620, cap: 28, label: 'Promotion 2027' },
      { p: 'MBADIA', site: 'PAR', s: -200, e: 165, cap: 40, label: 'Cohorte A' },
      { p: 'MBADIA', site: 'PAR', s: 40, e: 400, cap: 40, label: 'Cohorte B' },
      { p: 'CDG', site: 'PAR', s: -150, e: 120, cap: 20, label: 'Promotion Paris' },
      { p: 'CDG', site: 'LYO', s: 30, e: 300, cap: 16, label: 'Promotion Lyon' },
      { p: 'DBA', site: 'PAR', s: -300, e: 800, cap: 14, label: 'Cohorte 4' },
      { p: 'VAE', site: 'PAR', s: -120, e: 240, cap: 12, label: 'Groupe d’accompagnement 2' },
      { p: 'MGP', site: 'PAR', s: -100, e: 80, cap: 20, label: 'Session d’automne' },
      { p: 'MGP', site: 'ABJ', s: -20, e: 160, cap: 20, label: 'Session Abidjan' },
      { p: 'MGP', site: 'LYO', s: 55, e: 235, cap: 16, label: 'Session de printemps' },
      { p: 'RHS', site: 'PAR', s: -80, e: 40, cap: 16, label: 'Session 2' },
      { p: 'FNF', site: 'PAR', s: -45, cap: 14 },
      { p: 'FNF', site: 'LYO', s: 9, cap: 12 },
      { p: 'FNF', site: 'ABJ', s: 24, cap: 16 },
      { p: 'LEAD', site: 'PAR', s: -12, cap: 14 },
      { p: 'LEAD', site: 'PAR', s: 16, cap: 14 },
      { p: 'LEAD', site: 'ABJ', s: -3, cap: 16 },
      { p: 'TDIG', site: 'PAR', s: 3, cap: 16 },
      { p: 'NEGO', site: 'LYO', s: -30, cap: 12, weak: true },
      { p: 'NEGO', site: 'PAR', s: 20, cap: 12 },
      { p: 'RSE', site: 'PAR', s: 34, cap: 16 },
      { p: 'RSE', site: 'PAR', s: -70, cap: 16, distance: true },
      { p: 'GPRO', site: 'PAR', s: -1, cap: 14 },
      { p: 'GPRO', site: 'ABJ', s: 45, cap: 16 },
      { p: 'INTRA', site: 'ABJ', s: -25, e: 65, cap: 18, label: 'Parcours Managers de proximité', intra: 'Banque du Littoral' },
      { p: 'INTRA', site: 'PAR', s: 12, e: 100, cap: 16, label: 'Académie des managers', intra: 'Orbis Industrie' },
      { p: 'INTRA', site: 'LYO', s: -200, e: -110, cap: 15, label: 'Parcours Dirigeants de réseau', intra: 'Néréa Assurances' },
      { p: 'FNF', site: 'PAR', s: -125, cap: 14 },
      { p: 'LEAD', site: 'LYO', s: -96, cap: 12 },
      { p: 'GPRO', site: 'PAR', s: -62, cap: 14 },
      { p: 'TDIG', site: 'PAR', s: -110, cap: 16 },
      { p: 'NEGO', site: 'ABJ', s: -52, cap: 14 },
      { p: 'RHS', site: 'LYO', s: -230, e: -105, cap: 14, label: 'Session 1' },
      { p: 'CDG', site: 'PAR', s: -420, e: -150, cap: 20, label: 'Promotion 2025' }
    ];
    var yearSeq = {};
    sessionSpecs.forEach(function (sp, si) {
      var p = progOf(sp.p), start, end, days = [];
      if (sp.e == null) { // formation courte : jours ouvrés consécutifs
        start = nextOpen(D.add(T, sp.s));
        var d = start;
        for (var k = 0; k < p.durationDays; k++) {
          if (days.length && D.diff(d, days[days.length - 1]) > 4) { days = []; k = 0; start = d; } // pas de session à cheval sur une fermeture
          days.push(d); d = nextOpen(D.add(d, 1));
        }
        end = days[days.length - 1];
      } else { // parcours long : regroupements réguliers
        start = nextOpen(D.add(T, sp.s)); end = nextOpen(D.add(T, sp.e));
        var len = p.rhythm.len, wd = (len === 3 ? 2 : len === 2 ? (si % 2 ? 0 : 3) : (si % 4));
        for (var b = 0; days.length < p.durationDays; b++) {
          var bs = D.add(D.monday(D.add(start, b * p.rhythm.gap)), wd);
          if (bs > end) break;
          for (var i = 0; i < len && days.length < p.durationDays; i++) { var dd = D.add(bs, i); if (dd >= start && dd <= end && !isOff(dd)) days.push(dd); }
        }
      }
      if (days.length) { start = days[0]; if (sp.e != null && end < days[days.length - 1]) end = days[days.length - 1]; }
      var yy = String(D.year(start)).slice(2);
      yearSeq[yy] = (yearSeq[yy] || 0) + 1;
      var site = sp.site, distance = p.modality === 'À distance' || sp.distance;
      var ent = site === 'ABJ' ? 'CI' : 'FR', cur = ent === 'CI' ? 'XOF' : 'EUR';
      var price = cur === 'XOF' ? (p.priceXOF || TR.fmt.fromEur(p.priceEUR * 0.7, 'XOF')) : p.priceEUR;
      var comp = sp.intra ? companyByName(sp.intra) : null;
      var tr = trainersFor(p.domains, distance ? 'VISIO' : site, p.durationDays > 5 ? rnd.int(3, 4) : rnd.int(1, 2));
      db.sessions.push({
        id: 'SES-' + yy + '-' + pad(yearSeq[yy], 3), programmeId: p.id, siteId: site, entityId: ent, currency: cur,
        label: sp.label || (p.durationDays <= 5 ? 'Session ' + TR.cal.FR.MOIS_LONG[D.toDate(start).getMonth()] : 'Session'),
        start: start, end: end, capacity: sp.cap, minSize: Math.max(4, Math.round(sp.cap * 0.4)), price: price,
        modality: distance ? 'À distance' : p.modality, distance: distance, intraCompanyId: comp ? comp.id : null,
        managerId: rnd.pick(staffOf('Gestionnaire de formation', site)).id, trainerIds: tr.map(function (t) { return t.id; }), leadTrainerId: tr[0].id,
        status: end < T ? 'terminee' : start <= T ? 'en_cours' : 'planifiee', _days: days, _weak: !!sp.weak
      });
    });

    /* ---------- Inscriptions et financements ---------- */
    function fundingFor(price, cur, p, company, person, session) {
      var r = rnd(), f = [];
      if (session.intraCompanyId) return [{ type: 'entreprise', label: company.name, companyId: company.id, amount: price }];
      if (company) {
        if (cur === 'EUR') {
          if (r < 0.5 || !company.opco) f.push({ type: 'entreprise', label: company.name, companyId: company.id, amount: price });
          else {
            var part = round50(price * rnd.pick([0.4, 0.5, 0.6, 0.7]));
            f.push({ type: 'opco', label: company.opco, companyId: company.id, amount: part });
            f.push({ type: 'entreprise', label: company.name, companyId: company.id, amount: price - part });
          }
        } else if (r < 0.4) {
          var half = Math.round(price / 2 / 1000) * 1000;
          f.push({ type: 'fdfp', label: 'FDFP', companyId: company.id, amount: half });
          f.push({ type: 'entreprise', label: company.name, companyId: company.id, amount: price - half });
        } else f.push({ type: 'entreprise', label: company.name, companyId: company.id, amount: price });
        return f;
      }
      if (cur === 'EUR' && p.cpf && r < 0.55) {
        var cpf = Math.min(price, rnd.pick([1500, 2500, 3500, 5000]));
        f.push({ type: 'cpf', label: 'CPF — Caisse des Dépôts', companyId: null, amount: cpf });
        if (price - cpf > 0) f.push({ type: 'personnel', label: person.name, companyId: null, amount: price - cpf });
      } else if (cur === 'EUR' && p.durationDays > 5 && r < 0.63) f.push({ type: 'transitions_pro', label: 'Transitions Pro', companyId: null, amount: price });
      else f.push({ type: 'personnel', label: person.name, companyId: null, amount: price });
      return f;
    }
    db.sessions.forEach(function (s) {
      var p = progOf(s.programmeId), toStart = D.diff(s.start, T);
      var fill = s.status !== 'planifiee' ? 0.62 + rnd() * 0.38 : toStart > 45 ? 0.15 + rnd() * 0.35 : toStart > 15 ? 0.4 + rnd() * 0.4 : 0.6 + rnd() * 0.35;
      if (s.programmeId === 'TDIG') fill = 0.94; // une session presque complète à montrer
      var n = Math.max(3, Math.round(s.capacity * fill));
      var intra = s.intraCompanyId ? db.companies.filter(function (c) { return c.id === s.intraCompanyId; })[0] : null;
      var comps = db.companies.filter(function (c) { return s.siteId === 'ABJ' ? c.siteId === 'ABJ' : c.siteId !== 'ABJ'; });
      for (var i = 0; i < n; i++) {
        var company = intra || (rnd.chance(p.vae ? 0.15 : 0.62) ? rnd.pick(comps) : null);
        var created = clampPast(D.add(s.start, -rnd.int(18, 110)));
        var person = makePerson({ siteId: s.siteId, companyId: company ? company.id : null, kinds: ['apprenant'], createdAt: created });
        if (company) company.type = 'client';
        var st, r = rnd();
        if (s.status === 'terminee') st = r < 0.93 ? 'termine' : r < 0.97 ? 'abandon' : 'annule';
        else if (s.status === 'en_cours') st = r < 0.95 ? 'en_formation' : 'abandon';
        else st = intra ? (r < 0.8 ? 'inscrit' : 'admis') : r < 0.55 ? 'inscrit' : r < 0.7 ? 'admis' : r < 0.86 ? 'dossier_incomplet' : 'preinscrit';
        var price = intra ? Math.round(s.price / n / (s.currency === 'XOF' ? 1000 : 1)) * (s.currency === 'XOF' ? 1000 : 1) : s.price;
        if (!intra && company && company.frameworkAgreement) price = Math.round(price * 0.9 / (s.currency === 'XOF' ? 1000 : 10)) * (s.currency === 'XOF' ? 1000 : 10);
        var pieces = {};
        R.requiredPieces(p).forEach(function (pc) { pieces[pc.id] = true; });
        if (st === 'admis') pieces.convention = false;
        if (st === 'dossier_incomplet') { pieces.convention = false; pieces[rnd.pick(['identite', 'cv', 'financement', 'positionnement'])] = false; if (rnd.chance(0.5)) pieces.financement = false; }
        if (st === 'preinscrit') { pieces.convention = false; pieces.financement = false; pieces.positionnement = false; pieces.reglement = false; if (rnd.chance(0.6)) pieces.cv = false; }
        var seat = R.seatStatuses.indexOf(st) !== -1 || st === 'abandon';
        var e = {
          id: nid('INS-', 5), personId: person.id, sessionId: s.id, programmeId: p.id, siteId: s.siteId, companyId: company ? company.id : null,
          opportunityId: null, status: st, createdAt: created, validatedAt: seat && st !== 'admis' ? clampPast(D.add(created, rnd.int(3, 14))) : null,
          price: price, currency: s.currency, funding: fundingFor(price, s.currency, p, company, person, s), pieces: pieces,
          result: null, mention: null, accessibility: rnd.chance(0.03) ? 'Aménagement demandé : supports adaptés et temps majoré' : null
        };
        if (seat && st !== 'admis') { person.m365 = 'actif'; person.moodle = true; person.kinds = st === 'termine' ? ['apprenant', 'alumni'] : ['apprenant']; }
        db.enrolments.push(e);
      }
    });
    function seatCount(sessionId) { return db.enrolments.filter(function (e) { return e.sessionId === sessionId && R.seatStatuses.indexOf(e.status) !== -1; }).length; }
    db.sessions.forEach(function (s) { if (s.status === 'planifiee' && seatCount(s.id) >= s.minSize) s.status = 'confirmee'; });

    /* ---------- Séances (fenêtre de −70 à +90 jours) ---------- */
    var roomBusy = {}, trainerBusy = {};
    db.sessions.forEach(function (s) {
      var p = progOf(s.programmeId), head = Math.max(seatCount(s.id), 4), rooms = db.rooms.filter(function (r) { return r.siteId === s.siteId; });
      rooms = TR.sortBy(rooms, function (r) { return r.capacity; });
      var n = 0, block = -1, prev = null, trainer = null, done = 0;
      s.daysTotal = s._days.length;
      s._days.forEach(function (day, di) {
        if (day < T) done++;
        if (!prev || D.diff(day, prev) > 3) { block++; trainer = null; }
        prev = day;
        if (day < D.add(T, -70) || day > D.add(T, 90)) return;
        var slots = p.vae ? ['AM'] : ['AM', 'PM'];
        slots.forEach(function (slot) {
          var key = day + '|' + slot;
          if (!trainer || trainerBusy[trainer + '|' + key]) {
            var cands = s.trainerIds.filter(function (id) { return !trainerBusy[id + '|' + key]; });
            trainer = cands.length ? cands[block % cands.length] : s.trainerIds[block % s.trainerIds.length];
          }
          var roomId;
          if (s.distance) roomId = 'VISIO';
          else if (s.intraCompanyId && rnd.chance(0.5)) roomId = 'EXT';
          else {
            var free = rooms.filter(function (r) { return r.capacity >= head && !roomBusy[r.id + '|' + key]; });
            if (!free.length) free = rooms.filter(function (r) { return !roomBusy[r.id + '|' + key]; });
            roomId = free.length ? free[0].id : 'EXT';
          }
          if (roomId !== 'VISIO' && roomId !== 'EXT') roomBusy[roomId + '|' + key] = s.id;
          trainerBusy[trainer + '|' + key] = s.id;
          n++;
          var sl = R.slots[slot];
          db.seances.push({
            id: s.id + '-S' + pad(n, 2), sessionId: s.id, date: day, slot: slot, start: p.vae ? '18:00' : sl.start, end: p.vae ? '21:00' : sl.end, hours: p.vae ? 3 : sl.hours,
            title: p.modules[Math.min(p.modules.length - 1, Math.floor(di / Math.max(1, s._days.length / p.modules.length)))],
            trainerId: trainer, roomId: roomId, mode: s.distance ? 'distanciel' : 'presentiel', closed: day < D.add(T, -1)
          });
        });
      });
      s.daysDone = done;
    });
    // Deux conflits volontaires dans les prochains jours, pour montrer la détection sur le planning.
    (function () {
      var soon = db.seances.filter(function (x) { return x.date >= T && x.date <= D.add(T, 21) && x.roomId !== 'VISIO' && x.roomId !== 'EXT'; });
      var bySlot = TR.groupBy(soon, function (x) { return x.date + '|' + x.slot + '|' + x.roomId.split('-')[0]; });
      var madeRoom = false, madeTrainer = false;
      Object.keys(bySlot).sort().forEach(function (k) {
        var l = bySlot[k].filter(function (x, i, a) { return a.findIndex(function (y) { return y.sessionId === x.sessionId; }) === i; });
        if (l.length < 2) return;
        if (!madeRoom) { l[1].roomId = l[0].roomId; madeRoom = k; return; }
        if (!madeTrainer && k.split('|')[0] !== madeRoom.split('|')[0]) { l[1].trainerId = l[0].trainerId; madeTrainer = true; }
      });
    })();

    /* ---------- Présences ---------- */
    var bySession = TR.groupBy(db.enrolments, function (e) { return e.sessionId; });
    db.seances.forEach(function (sc) {
      if (sc.date > T) return;
      var list = (bySession[sc.sessionId] || []).filter(function (e) { return e.status === 'en_formation' || e.status === 'termine' || e.status === 'abandon'; });
      list.forEach(function (e) {
        if (e.status === 'abandon' && rnd.chance(0.6)) { db.attendance.push({ id: sc.id + ':' + e.id, seanceId: sc.id, enrolmentId: e.id, status: 'absent', signedAt: null, method: null }); return; }
        if (sc.date === T && (sc.slot === 'PM' || rnd.chance(0.35))) return; // séances du jour : émargement en cours
        var r = rnd(), st = r < 0.91 ? 'present' : r < 0.93 ? 'retard' : r < 0.96 ? 'excuse' : 'absent';
        var signed = st === 'present' || st === 'retard';
        db.attendance.push({
          id: sc.id + ':' + e.id, seanceId: sc.id, enrolmentId: e.id, status: st,
          signedAt: signed ? sc.date + 'T' + (sc.slot === 'AM' ? '09:' + pad(rnd.int(st === 'retard' ? 20 : 0, st === 'retard' ? 55 : 12), 2) : '14:' + pad(rnd.int(st === 'retard' ? 20 : 0, st === 'retard' ? 50 : 10), 2)) : null,
          method: signed ? (sc.mode === 'distanciel' ? 'visio' : rnd.chance(0.72) ? 'smartphone' : 'tablette') : null
        });
      });
    });

    /* ---------- Documents du dossier ---------- */
    db.enrolments.forEach(function (e) {
      var s = db.sessions.filter(function (x) { return x.id === e.sessionId; })[0], p = progOf(e.programmeId);
      var person = db.people.filter(function (x) { return x.id === e.personId; })[0];
      var base = { enrolmentId: e.id, sessionId: s.id, personId: e.personId, companyId: e.companyId, storage: 'Dossiers/' + s.id + '/' + person.lastName.toUpperCase() + ' ' + person.firstName };
      function doc(type, status, date, extra) {
        var d = Object.assign({ id: nid('DOC-', 5), type: type, title: R.docTypes[type] + ' — ' + p.title, status: status, createdAt: date, sentAt: status !== 'genere' ? date : null, signedAt: null, signedBy: null, signature: null }, base, extra || {});
        db.documents.push(d);
        return d;
      }
      var kind = e.companyId ? 'convention' : 'contrat';
      if (e.status === 'admis') doc(kind, 'a_signer', clampPast(D.add(e.createdAt, rnd.int(2, 9))));
      if (e.validatedAt) doc(kind, 'signe', e.validatedAt, { signedAt: e.validatedAt + 'T' + pad(rnd.int(8, 18), 2) + ':' + pad(rnd.int(0, 59), 2), signedBy: e.companyId ? 'Représentant de l’entreprise' : person.name });
      if (e.validatedAt && D.diff(s.start, T) <= 21) doc('convocation', 'envoye', clampPast(D.add(s.start, -21)));
      if (e.status === 'termine') {
        doc('certificat_realisation', 'envoye', clampPast(D.add(s.end, 2)));
        doc('attestation_fin', 'envoye', clampPast(D.add(s.end, 2)));
      }
    });

    /* ---------- Évaluations ---------- */
    db.sessions.forEach(function (s) {
      var p = progOf(s.programmeId), list = (bySession[s.id] || []);
      var q = s._weak ? 3.05 : 4.05 + rnd() * 0.75;
      function form(kind, title, sentAt, rate, statuses) {
        var closed = D.diff(T, sentAt) > 14;
        var f = { id: nid('EV-', 4), sessionId: s.id, kind: kind, title: title, sentAt: sentAt, dueAt: D.add(sentAt, 14), status: closed ? 'clos' : 'envoye' };
        db.evalForms.push(f);
        list.filter(function (e) { return statuses.indexOf(e.status) !== -1; }).forEach(function (e) {
          if (!rnd.chance(closed ? rate : rate * 0.55)) return;
          var sc = {}, tot = 0;
          R.evalQuestions.forEach(function (qq) {
            var v = TR.clamp(Math.round(q + (rnd() - 0.5) * 1.9 + (qq.id === 'organisation' && s._weak ? -0.5 : 0)), 1, 5);
            sc[qq.id] = v; tot += v;
          });
          var avg = tot / R.evalQuestions.length;
          db.evalResponses.push({
            id: nid('ER-', 5), formId: f.id, sessionId: s.id, enrolmentId: e.id, at: D.add(sentAt, rnd.int(0, Math.min(13, Math.max(0, D.diff(T, sentAt))))),
            scores: sc, avg: Math.round(avg * 100) / 100, nps: TR.clamp(Math.round(avg * 2 + (rnd() - 0.5) * 2.4), 0, 10),
            comment: rnd.chance(0.4) ? (avg >= 3.6 ? rnd.pick(COMMENTS_POS) : rnd.pick(COMMENTS_NEG)) : ''
          });
        });
      }
      if (s.status === 'terminee') {
        form('chaud', 'Évaluation à chaud', D.add(s.end, 1) > T ? T : D.add(s.end, 1), 0.84, ['termine']);
        if (D.diff(T, s.end) > 90) form('froid', 'Évaluation à froid (3 mois)', D.add(s.end, 90), 0.46, ['termine']);
      } else if (s.status === 'en_cours' && p.durationDays > 5 && D.diff(T, s.start) > 60) {
        form('chaud', 'Bilan intermédiaire', D.add(s.start, 60), 0.72, ['en_formation']);
      }
    });

    /* ---------- Résultats et certificats ---------- */
    function code() { var a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', c = ''; for (var i = 0; i < 8; i++) c += a.charAt(rnd.int(0, a.length - 1)) + (i === 3 ? '-' : ''); return 'TR-' + c; }
    db.enrolments.forEach(function (e) {
      if (e.status !== 'termine') return;
      var s = db.sessions.filter(function (x) { return x.id === e.sessionId; })[0], p = progOf(e.programmeId);
      var certifying = p.family === 'Diplômant' || p.family === 'Certifiant';
      if (certifying) {
        e.result = rnd.chance(0.88) ? 'valide' : 'ajourne';
        e.mention = e.result === 'valide' ? rnd.pick(['Sans mention', 'Assez bien', 'Bien', 'Bien', 'Très bien']) : null;
        if (e.result !== 'valide') return;
      }
      db.certificates.push({
        id: nid('CERT-', 4), enrolmentId: e.id, personId: e.personId, sessionId: s.id, programmeId: p.id,
        type: p.family === 'Diplômant' ? 'diplome' : certifying ? 'certificat' : 'attestation',
        title: (p.family === 'Diplômant' ? 'Diplôme' : certifying ? 'Certificat' : 'Attestation de compétences') + ' — ' + p.title,
        issuedAt: clampPast(D.add(s.end, certifying ? 20 : 2)), code: code(), status: 'emis', badge: true
      });
    });

    /* ---------- Factures ---------- */
    var groups = {};
    db.enrolments.forEach(function (e) {
      if (e.status === 'preinscrit' || e.status === 'dossier_incomplet' || e.status === 'annule') return;
      var s = db.sessions.filter(function (x) { return x.id === e.sessionId; })[0], p = progOf(e.programmeId);
      var person = db.people.filter(function (x) { return x.id === e.personId; })[0];
      e.funding.forEach(function (f) {
        R.schedule(f.type, s, p, e.validatedAt || e.createdAt).forEach(function (step, k) {
          if (e.status === 'abandon' && step.date > T) return;
          var payerKey = f.type === 'personnel' || f.type === 'cpf' || f.type === 'transitions_pro' ? e.personId : (f.label + '|' + (f.companyId || ''));
          var key = [s.id, f.type, payerKey, k].join('#');
          var g = groups[key] || (groups[key] = { session: s, programme: p, type: f.type, label: f.label, companyId: f.companyId, date: step.date, stepLabel: step.label, lines: [] });
          var amt = Math.round(f.amount * step.pct * 100) / 100;
          g.lines.push({ enrolmentId: e.id, personId: e.personId, label: p.title + ' — ' + person.name + ' · ' + step.label, amount: amt });
        });
      });
    });
    var invs = Object.keys(groups).map(function (k) { return groups[k]; });
    invs = TR.sortBy(invs, function (g) { return g.date; });
    invs.forEach(function (g) {
      var s = g.session, ent = db.entities.filter(function (x) { return x.id === s.entityId; })[0];
      var subtotal = Math.round(TR.sum(g.lines, function (l) { return l.amount; }) * 100) / 100;
      var vat = Math.round(subtotal * ent.vatRate * 100) / 100, total = subtotal + vat;
      var planned = g.date > T, terms = R.paymentTerms(g.type), due = D.add(g.date, terms);
      var inv = {
        id: planned ? nid('ECH-', 5) : nid(ent.invoicePrefix + '-' + D.year(g.date) + '-', 4),
        entityId: ent.id, siteId: s.siteId, sessionId: s.id, programmeId: g.programme.id,
        payerType: g.type, payerLabel: g.label, companyId: g.companyId || null, personId: g.lines.length === 1 ? g.lines[0].personId : null,
        issueDate: g.date, dueDate: due, currency: ent.currency, lines: g.lines, stepLabel: g.stepLabel,
        subtotal: subtotal, vatRate: ent.vatRate, vat: vat, total: total, status: planned ? 'prevue' : 'emise', paid: 0, payments: [], reminders: 0,
        eInvoice: planned ? null : (g.type === 'entreprise' || g.type === 'opco') && ent.id === 'FR' ? 'transmise' : null
      };
      if (!planned) {
        var late = D.diff(T, due), r = rnd(), method = g.type === 'personnel' ? (ent.id === 'CI' ? rnd.pick(['Mobile money', 'Mobile money', 'Virement']) : rnd.pick(['Carte bancaire en ligne', 'Prélèvement SEPA', 'Virement'])) : g.type === 'cpf' ? 'Virement Caisse des Dépôts' : g.type === 'opco' ? 'Virement (subrogation)' : 'Virement';
        var payDate = clampPast(D.add(g.date, rnd.int(4, terms + 6)));
        if (late > 10 ? r < 0.9 : late >= 0 ? r < 0.58 : r < 0.3) { inv.paid = total; inv.status = 'payee'; inv.payments.push({ date: payDate, amount: total, method: method }); }
        else if (late > 10 && r < 0.935) { var part = Math.round(total * 0.5); inv.paid = part; inv.status = 'partielle'; inv.payments.push({ date: payDate, amount: part, method: method }); inv.reminders = 1; }
        else if (late > 0) inv.reminders = late > 30 ? 3 : late > 15 ? 2 : late > 7 ? 1 : 0;
      }
      db.invoices.push(inv);
    });

    /* ---------- Opportunités ---------- */
    function owner(siteId) { return rnd.pick(staffOf('Conseiller formation', siteId)).id; }
    // Gagnées : reconstituées à partir des inscriptions récentes.
    var wonGroups = {};
    db.enrolments.forEach(function (e) {
      if (D.diff(T, e.createdAt) > 150 || e.status === 'annule') return;
      var key = e.companyId ? e.sessionId + '|' + e.companyId : e.id;
      (wonGroups[key] = wonGroups[key] || []).push(e);
    });
    Object.keys(wonGroups).forEach(function (k) {
      var l = wonGroups[k], e0 = l[0], s = db.sessions.filter(function (x) { return x.id === e0.sessionId; })[0], p = progOf(e0.programmeId);
      var comp = e0.companyId ? db.companies.filter(function (c) { return c.id === e0.companyId; })[0] : null;
      var contact = comp ? comp.contactIds[0] : e0.personId;
      var created = TR.sortBy(l, function (x) { return x.createdAt; })[0].createdAt;
      var o = {
        id: nid('OPP-', 4), title: p.title + (comp ? ' — ' + comp.name : ''), personId: contact, companyId: comp ? comp.id : null, programmeId: p.id, sessionId: s.id, siteId: s.siteId,
        ownerId: comp ? comp.ownerId : owner(s.siteId), stage: 'gagne', amount: TR.sum(l, function (x) { return x.price; }), currency: s.currency, seats: l.length,
        source: db.people.filter(function (x) { return x.id === e0.personId; })[0].source, createdAt: clampPast(D.add(created, -rnd.int(6, 40))), closeDate: created,
        type: s.intraCompanyId ? 'Intra' : comp ? 'B2B' : 'B2C', nextStep: null, nextStepDate: null, lostReason: null
      };
      db.opportunities.push(o);
      l.forEach(function (x) { x.opportunityId = o.id; });
    });
    // Ouvertes et perdues.
    var upcoming = db.sessions.filter(function (s) { return s.start > T && !s.intraCompanyId; });
    var nextSteps = { nouveau: ['Premier appel de qualification', 'Répondre à la demande d’information', 'Envoyer la brochure et proposer un échange'], qualifie: ['Entretien de positionnement', 'Étudier le financement avec le candidat', 'Rendez-vous avec la direction des ressources humaines'], proposition: ['Relancer sur le devis envoyé', 'Présenter la proposition au comité de direction', 'Ajuster le calendrier proposé'], negociation: ['Finaliser les conditions tarifaires', 'Obtenir l’accord de prise en charge', 'Signature de la convention'] };
    function openOpp(stage, i) {
      var s = rnd.pick(upcoming), p = progOf(s.programmeId), b2b = rnd.chance(0.5);
      var comps = db.companies.filter(function (c) { return s.siteId === 'ABJ' ? c.siteId === 'ABJ' : c.siteId !== 'ABJ'; });
      var comp = b2b ? rnd.pick(comps) : null, seats = b2b ? rnd.int(2, 9) : 1;
      var created = D.add(T, -rnd.int(stage === 'nouveau' ? 0 : 4, stage === 'nouveau' ? 9 : 58));
      var src = stage === 'nouveau' && rnd.chance(0.6) ? 'Site web' : rnd.pick(R.oppSources);
      var contactId = comp ? rnd.pick(comp.contactIds) : null;
      var person = comp ? db.people.filter(function (x) { return x.id === contactId; })[0] : makePerson({ siteId: s.siteId, kinds: ['prospect'], createdAt: created, source: src });
      var lost = stage === 'perdu';
      db.opportunities.push({
        id: nid('OPP-', 4), title: p.title + (comp ? ' — ' + comp.name : ''), personId: person.id, companyId: comp ? comp.id : null, programmeId: p.id, sessionId: s.id, siteId: s.siteId,
        ownerId: comp ? comp.ownerId : owner(s.siteId), stage: stage, amount: seats * s.price, currency: s.currency, seats: seats, source: src, createdAt: created,
        closeDate: lost ? clampPast(D.add(created, rnd.int(5, 40))) : D.add(T, rnd.int(5, 45)), type: comp ? 'B2B' : 'B2C',
        nextStep: lost ? null : rnd.pick(nextSteps[stage]), nextStepDate: lost ? null : D.add(T, rnd.int(i % 5 === 0 ? -4 : 0, 12)), lostReason: lost ? rnd.pick(R.lostReasons) : null
      });
    }
    [['nouveau', 13], ['qualifie', 12], ['proposition', 11], ['negociation', 8], ['perdu', 250]].forEach(function (x) { for (var i = 0; i < x[1]; i++) openOpp(x[0], i); });
    // Devis des opportunités avancées.
    db.opportunities.forEach(function (o) {
      if (o.stage === 'nouveau' || o.stage === 'qualifie' || (o.stage === 'gagne' && o.type === 'B2C') || (o.stage === 'perdu' && rnd.chance(0.5))) return;
      var date = clampPast(D.add(o.createdAt, rnd.int(2, 10)));
      db.quotes.push({ id: nid('DEV-' + D.year(date) + '-', 4), opportunityId: o.id, date: date, validUntil: D.add(date, 30), amount: o.amount, currency: o.currency, seats: o.seats, status: o.stage === 'gagne' ? 'accepte' : o.stage === 'perdu' ? 'refuse' : 'envoye' });
    });

    /* ---------- Tâches ---------- */
    db.opportunities.forEach(function (o) {
      if (!o.nextStep) return;
      db.tasks.push({ id: nid('TSK-', 4), title: o.nextStep + ' — ' + o.title, dueDate: o.nextStepDate, ownerId: o.ownerId, done: false, kind: 'Commercial', refType: 'opportunities', refId: o.id, siteId: o.siteId });
    });
    db.enrolments.forEach(function (e) {
      if (e.status !== 'dossier_incomplet' && e.status !== 'admis') return;
      var s = db.sessions.filter(function (x) { return x.id === e.sessionId; })[0], person = db.people.filter(function (x) { return x.id === e.personId; })[0];
      db.tasks.push({ id: nid('TSK-', 4), title: (e.status === 'admis' ? 'Relancer la signature de la convention — ' : 'Relancer les pièces manquantes — ') + person.name, dueDate: D.add(T, rnd.int(-2, 6)), ownerId: s.managerId, done: false, kind: 'Scolarité', refType: 'enrolments', refId: e.id, siteId: e.siteId });
    });

    /* ---------- Qualité : réclamations et actions d'amélioration ---------- */
    var weak = db.sessions.filter(function (s) { return s._weak; })[0], q = db.staff.filter(function (s) { return s.role === 'Qualité'; })[0];
    var endedRecently = db.sessions.filter(function (s) { return s.status === 'terminee'; });
    [
      { s: weak, origin: 'Apprenant', subject: 'Salle trop petite et visioconférence instable pendant la session', severity: 'Majeure', status: 'en_cours', d: -24, ind: 17 },
      { s: weak, origin: 'Entreprise', subject: 'Contenu jugé trop généraliste par rapport au programme vendu', severity: 'Majeure', status: 'ouverte', d: -20, ind: 6 },
      { s: endedRecently[0], origin: 'Apprenant', subject: 'Supports transmis après la première journée', severity: 'Mineure', status: 'close', d: -60, ind: 19 },
      { s: endedRecently[1] || weak, origin: 'Formateur', subject: 'Liste des participants reçue la veille de la session', severity: 'Mineure', status: 'close', d: -85, ind: 18 },
      { s: db.sessions[2], origin: 'Apprenant', subject: 'Demande d’aménagement non prise en compte lors de la première séance', severity: 'Majeure', status: 'en_cours', d: -9, ind: 26 },
      { s: db.sessions[4], origin: 'Apprenant', subject: 'Délai de réponse trop long sur une question de financement', severity: 'Mineure', status: 'ouverte', d: -4, ind: 31 }
    ].forEach(function (c) {
      db.complaints.push({ id: nid('REC-', 3), date: D.add(T, c.d), sessionId: c.s.id, origin: c.origin, subject: c.subject, severity: c.severity, status: c.status, ownerId: q.id, indicator: c.ind, closedAt: c.status === 'close' ? D.add(T, c.d + 12) : null });
    });
    [
      ['Réserver une salle de 20 places minimum pour toute session de plus de 10 inscrits', 'Réclamation', 17, 10, 'en_cours'],
      ['Revoir le déroulé du module avec l’intervenant et valider les cas pratiques', 'Évaluation à chaud', 6, 21, 'a_faire'],
      ['Envoyer automatiquement les supports 3 jours avant chaque séance', 'Réclamation', 19, -30, 'termine'],
      ['Transmettre la liste des participants aux formateurs à J-7', 'Réclamation', 18, -50, 'termine'],
      ['Former les gestionnaires au recueil des besoins d’aménagement', 'Audit interne', 26, 30, 'en_cours'],
      ['Publier les taux de réussite 2026 sur le site', 'Veille réglementaire', 2, 45, 'a_faire'],
      ['Mettre à jour la procédure de traitement des réclamations (délai cible : 5 jours ouvrés)', 'Audit interne', 31, 14, 'en_cours'],
      ['Planifier l’audit de surveillance et constituer le dossier de preuves', 'Certification', 32, 60, 'a_faire'],
      ['Renouveler les attestations sociales des prestataires arrivant à échéance', 'Contrôle interne', 27, 7, 'a_faire']
    ].forEach(function (a) {
      db.actions.push({ id: nid('ACT-', 3), title: a[0], origin: a[1], indicator: a[2], dueDate: D.add(T, a[3]), status: a[4], ownerId: q.id });
    });

    /* ---------- Automatisations (remplacent les flux Power Automate dispersés) ---------- */
    db.automations = [
      { id: 'AUTO-01', name: 'Nouveau contact depuis le site web', trigger: 'lead.created', triggerLabel: 'Un formulaire du site est envoyé', enabled: true,
        actions: [
          { op: 'crm.dedupe', system: 'CRM', label: 'Rechercher un contact existant (e-mail, téléphone)' },
          { op: 'crm.assign', system: 'CRM', label: 'Attribuer au conseiller du site concerné' },
          { op: 'mail.send', system: 'Messagerie', label: 'Envoyer l’accusé de réception avec la brochure' },
          { op: 'task.create', system: 'CRM', label: 'Créer une tâche de rappel à J+2' }
        ] },
      { id: 'AUTO-02', name: 'Convention ou contrat signé', trigger: 'document.signed', triggerLabel: 'Un document est signé électroniquement', enabled: true,
        actions: [
          { op: 'doc.archive', system: 'Documents', label: 'Archiver le document signé dans le dossier' },
          { op: 'enrol.check', system: 'Scolarité', label: 'Vérifier les pièces du dossier' },
          { op: 'enrol.validate', system: 'Scolarité', label: 'Valider l’inscription si le dossier est complet' },
          { op: 'teams.notify', system: 'Teams', label: 'Prévenir le gestionnaire de formation' }
        ] },
      { id: 'AUTO-03', name: 'Inscription validée', trigger: 'enrolment.validated', triggerLabel: 'Une inscription passe au statut « Inscrit »', enabled: true,
        actions: [
          { op: 'm365.account', system: 'Microsoft 365', label: 'Créer le compte et attribuer la licence' },
          { op: 'lms.enrol', system: 'LMS', label: 'Inscrire au cours et au groupe de la session' },
          { op: 'doc.folder', system: 'Documents', label: 'Créer le dossier de l’apprenant' },
          { op: 'doc.convocation', system: 'Scolarité', label: 'Générer et envoyer la convocation' },
          { op: 'invoice.schedule', system: 'Finance', label: 'Créer l’échéancier de facturation' }
        ] },
      { id: 'AUTO-04', name: 'Séance clôturée', trigger: 'seance.closed', triggerLabel: 'Une feuille d’émargement est clôturée', enabled: true,
        actions: [
          { op: 'attendance.lock', system: 'Scolarité', label: 'Verrouiller la feuille d’émargement' },
          { op: 'attendance.alert', system: 'Messagerie', label: 'Signaler les absences non justifiées à l’apprenant et au financeur' },
          { op: 'hours.update', system: 'Scolarité', label: 'Mettre à jour les heures réalisées' }
        ] },
      { id: 'AUTO-05', name: 'Fin de session', trigger: 'session.completed', triggerLabel: 'La dernière séance d’une session est clôturée', enabled: true,
        actions: [
          { op: 'eval.send', system: 'Qualité', label: 'Envoyer l’évaluation à chaud' },
          { op: 'doc.certificates', system: 'Scolarité', label: 'Générer certificats de réalisation et attestations' },
          { op: 'eval.plan', system: 'Qualité', label: 'Programmer l’évaluation à froid à 3 mois' },
          { op: 'invoice.balance', system: 'Finance', label: 'Émettre les factures de solde' }
        ] },
      { id: 'AUTO-06', name: 'Facture en retard', trigger: 'invoice.overdue', triggerLabel: 'Une échéance est dépassée', enabled: true,
        actions: [
          { op: 'mail.reminder', system: 'Messagerie', label: 'Envoyer la relance (J+7, J+15, J+30)' },
          { op: 'task.create', system: 'Finance', label: 'Créer une tâche d’appel à la troisième relance' }
        ] },
      { id: 'AUTO-07', name: 'Évaluation défavorable', trigger: 'eval.submitted', triggerLabel: 'Une évaluation est reçue avec une moyenne inférieure à 3 sur 5', enabled: true,
        actions: [
          { op: 'quality.complaint', system: 'Qualité', label: 'Ouvrir une réclamation' },
          { op: 'teams.notify', system: 'Teams', label: 'Alerter la responsable qualité et le responsable pédagogique' }
        ] },
      { id: 'AUTO-08', name: 'Seuil d’ouverture non atteint', trigger: 'session.atRisk', triggerLabel: 'À J-21, moins de participants que le minimum', enabled: true,
        actions: [
          { op: 'teams.notify', system: 'Teams', label: 'Alerter le conseiller et la direction' },
          { op: 'task.create', system: 'CRM', label: 'Créer une tâche de relance des opportunités ouvertes' }
        ] }
    ];
    // Historique d'exécutions récent, reconstitué à partir des données.
    function run(ruleId, at, subject) {
      var rule = db.automations.filter(function (a) { return a.id === ruleId; })[0];
      db.automationRuns.push({ id: nid('RUN-', 5), ruleId: ruleId, at: at, subject: subject, steps: rule.actions.map(function (a) { return { label: a.label, system: a.system, status: 'ok', detail: '' }; }), durationMs: rnd.int(900, 4200) });
    }
    db.opportunities.forEach(function (o) { if (o.source === 'Site web' && D.diff(T, o.createdAt) <= 9) run('AUTO-01', o.createdAt + 'T' + pad(rnd.int(8, 19), 2) + ':' + pad(rnd.int(0, 59), 2), o.title); });
    db.enrolments.forEach(function (e) {
      if (!e.validatedAt || D.diff(T, e.validatedAt) > 9) return;
      var person = db.people.filter(function (x) { return x.id === e.personId; })[0], hh = pad(rnd.int(9, 17), 2), mm = rnd.int(0, 50);
      run('AUTO-02', e.validatedAt + 'T' + hh + ':' + pad(mm, 2), person.name);
      run('AUTO-03', e.validatedAt + 'T' + hh + ':' + pad(mm + 1, 2), person.name);
    });
    db.sessions.forEach(function (s) { if (s.status === 'terminee' && D.diff(T, s.end) <= 16) run('AUTO-05', D.add(s.end, 0) + 'T18:05', progOf(s.programmeId).title + ' · ' + s.id); });
    db.invoices.forEach(function (i) { if (i.reminders > 0 && R.invoiceState(i, T) === 'en_retard' && db.automationRuns.length < 60) run('AUTO-06', D.add(T, -rnd.int(0, 6)) + 'T07:30', i.id + ' · ' + i.payerLabel); });
    db.automationRuns = TR.sortBy(db.automationRuns, function (r) { return r.at; }, true);
    db.automations.forEach(function (a) {
      var mine = db.automationRuns.filter(function (r) { return r.ruleId === a.id; });
      a.runs = mine.length + rnd.int(40, 420); a.lastRun = mine.length ? mine[0].at : D.add(T, -rnd.int(1, 12)) + 'T08:00';
    });

    /* ---------- Connecteurs ---------- */
    db.integrations = [
      { id: 'entra', name: 'Microsoft Entra ID', category: 'Identité', role: 'Connexion unique et création des comptes', status: 'connecte', detail: 'OpenID Connect + provisionnement SCIM', metric: db.people.filter(function (p) { return p.m365; }).length + ' comptes synchronisés' },
      { id: 'outlook', name: 'Outlook et Exchange', category: 'Microsoft 365', role: 'E-mails transactionnels et agendas des formateurs', status: 'connecte', detail: 'Microsoft Graph', metric: db.seances.length + ' séances dans les agendas' },
      { id: 'teams', name: 'Microsoft Teams', category: 'Microsoft 365', role: 'Classes virtuelles et notifications aux équipes', status: 'connecte', detail: 'Microsoft Graph', metric: db.seances.filter(function (x) { return x.mode === 'distanciel'; }).length + ' classes virtuelles planifiées' },
      { id: 'sharepoint', name: 'SharePoint et OneDrive', category: 'Microsoft 365', role: 'Archivage des dossiers et des documents signés', status: 'connecte', detail: 'Microsoft Graph', metric: db.documents.length + ' documents archivés' },
      { id: 'lms', name: 'Moodle', category: 'Pédagogie', role: 'Inscriptions aux cours, achèvement et notes', status: 'connecte', detail: 'Services web Moodle + LTI 1.3', metric: db.people.filter(function (p) { return p.moodle; }).length + ' apprenants inscrits' },
      { id: 'signature', name: 'Signature électronique', category: 'Documents', role: 'Conventions, contrats, feuilles d’émargement', status: 'connecte', detail: 'Niveau avancé eIDAS, horodatage qualifié', metric: db.documents.filter(function (d) { return d.status === 'signe'; }).length + ' signatures' },
      { id: 'compta', name: 'Logiciel comptable', category: 'Finance', role: 'Export des écritures de vente et des encaissements', status: 'connecte', detail: 'Fichier des écritures comptables (FEC), export quotidien', metric: db.invoices.filter(function (i) { return i.status !== 'prevue'; }).length + ' factures exportées' },
      { id: 'efacture', name: 'Plateforme de facturation électronique', category: 'Finance', role: 'Émission et réception des factures entre entreprises en France', status: 'connecte', detail: 'Format Factur-X', metric: db.invoices.filter(function (i) { return i.eInvoice; }).length + ' factures transmises' },
      { id: 'paiement', name: 'Paiement en ligne', category: 'Finance', role: 'Carte bancaire et prélèvement SEPA', status: 'connecte', detail: 'Lien de paiement sur chaque facture', metric: '' },
      { id: 'mobilemoney', name: 'Mobile money', category: 'Finance', role: 'Encaissements en Côte d’Ivoire', status: 'connecte', detail: 'Agrégateur de paiement, rapprochement automatique', metric: '' },
      { id: 'cpf', name: 'Mon Compte Formation', category: 'Financement', role: 'Suivi des dossiers CPF et déclaration du service fait', status: 'a_configurer', detail: 'Import des dossiers depuis l’espace des organismes de formation', metric: '' },
      { id: 'examens', name: 'Surveillance d’examens en ligne', category: 'Pédagogie', role: 'Sessions d’examen à distance et récupération des résultats', status: 'a_configurer', detail: 'Connecteur de l’outil retenu par l’établissement', metric: '' },
      { id: 'bi', name: 'Power BI', category: 'Pilotage', role: 'Jeux de données pour les tableaux de bord du groupe', status: 'connecte', detail: 'Point d’accès en lecture seule', metric: '' },
      { id: 'site', name: 'Site web', category: 'CRM', role: 'Formulaires de contact, de brochure et de candidature', status: 'connecte', detail: 'Formulaires intégrés et API', metric: db.opportunities.filter(function (o) { return o.source === 'Site web'; }).length + ' contacts reçus' }
    ];

    /* ---------- Personas des portails ---------- */
    var emba = db.sessions.filter(function (s) { return s.programmeId === 'EMBA' && s.status === 'en_cours' && s.siteId === 'PAR'; }).pop();
    var learner = db.enrolments.filter(function (e) { return e.sessionId === emba.id && e.status === 'en_formation' && e.companyId; })[0] || db.enrolments.filter(function (e) { return e.status === 'en_formation'; })[0];
    var loads = TR.groupBy(db.seances.filter(function (x) { return x.date >= T; }), function (x) { return x.trainerId; });
    var busiest = Object.keys(loads).sort(function (a, b) { return loads[b].length - loads[a].length; })[0];
    db.ctx.apprenantId = learner.personId;
    db.ctx.formateurId = busiest || db.trainers[0].id;
    db.ctx.entrepriseId = companyByName('Orbis Industrie').id;

    db.sessions.forEach(function (s) { delete s._days; delete s._weak; });
    return db;
  }

  TR.seed = { build: build };
})();
