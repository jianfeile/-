# Trame — démonstration

Plateforme unifiée pour un organisme de formation continue et une école de management : du premier contact au diplôme, sur une seule base. Ce dépôt contient une **démonstration** : une application web statique, sans serveur, avec des données entièrement fictives.

- Ouvrir `index.html` dans un navigateur suffit (aucune installation, aucune dépendance).
- `node tools/build.js` produit `dist/index.html`, un fichier unique autonome.
- Les données sont générées à chaque installation à partir d'une graine fixe, **relativement à la date du jour** : la démonstration est toujours « à jour ». Les saisies sont conservées dans le navigateur (`localStorage`) et se remettent à zéro depuis le pied du menu.

Personnes, entreprises, montants et organisme sont inventés. Aucun e-mail n'est envoyé, aucun service extérieur n'est appelé.

## Ce que la démonstration montre

| Espace | Écrans |
| --- | --- |
| Back-office | Pilotage · Opportunités · Comptes et contacts · Catalogue · Sessions · Planning · Inscriptions · Documents · Présences · Évaluations · Certifications · Qualité · Facturation · Formateurs · Automatisations · Connecteurs · Paramètres |
| Portails | Apprenant · Formateur · Entreprise |
| Public | Site web (catalogue et formulaire de demande) |

Le fil conducteur : une demande saisie sur le site devient une opportunité, puis un devis, un dossier d'inscription, une convention signée, un compte, une convocation, des émargements, des évaluations, un certificat et des factures — sans ressaisie, chaque étape laissant une trace dans le **fil du dossier**.

## Architecture

```
index.html            gabarit, ordre de chargement des scripts
css/trame.css         système visuel (jetons, composants)
css/modules/*.css     styles propres à un module (facultatif, classes préfixées)
js/core/i18n.js       langues fr / en / zh : traduction du DOM, dictionnaires TR.i18n.add / addPatterns, TR.i18n.t
js/i18n/*.js          dictionnaires (glossaire partagé, socle, groupe-a/b/c) ; tools/i18n/glossaire.md = terminologie
js/core/util.js       TR.html (gabarits échappés), dates TR.d, formats TR.fmt, hasard à graine TR.prng
js/core/store.js      base en mémoire TR.db, lecture/écriture, persistance, synchronisation entre onglets
js/core/rules.js      règles métier TR.rules : statuts, pièces, financements, échéanciers, jours ouvrés, référentiel qualité
js/core/seed.js       jeu de données fictif déterministe
js/core/sel.js        sélecteurs TR.sel : tout ce qui se calcule (remplissage, conflits, finance, alertes, fil, recherche)
js/core/ops.js        opérations TR.ops : toute écriture passe ici (journal, e-mails simulés, automatisations TR.auto)
js/core/ui.js         composants TR.ui : boutons, cartes, tableaux, formulaires, fenêtres, notifications, signature
js/core/app.js        routes, gabarit (menu, barre du haut), délégation d'événements
js/core/docs.js       documents imprimables : convention, contrat, convocation, certificat, facture, devis, feuille d'émargement
js/modules/*.js       un fichier par domaine fonctionnel ; chaque fichier enregistre ses écrans
```

Scripts classiques (pas de modules ES, pas d'étape de compilation) : tout vit sous l'objet global `TR`.

## Contrat d'un module

Un module est une fonction immédiatement invoquée qui enregistre des écrans, des actions et des formulaires. `js/modules/cockpit.js` et `js/modules/crm.js` servent de modèles.

```js
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  TR.route('sessions', {
    title: 'Sessions', space: 'bo',
    nav: { group: 'Scolarité', label: 'Sessions', icon: 'sessions', order: 20, badge: function () { return 3; } },
    render: function () { return h`${ui.pageHead({ eyebrow: 'Scolarité', title: 'Sessions' })}…`; }
  });
  TR.route('session', { title: 'Session', space: 'bo', parent: 'sessions', render: function (id) { … } });

  TR.on('session.confirm', function (data, el, ev) { O.session.confirm(data.id); });          // <button data-action="session.confirm" data-id="…">
  TR.onSubmit('session.create', function (values, data, form) { … ui.closeModal(); });        // <form data-submit="session.create">
  TR.onInput('session.note', function (value, data, el) { … });                               // <input data-input="session.note">
})();
```

Règles :

1. **Adresses** : `#page` ou `#page--IDENTIFIANT` (lettres, chiffres, tirets). `ui.href(page, id)`, `ui.link`, `ui.linkBtn`, `TR.go(page, id)`.
2. **Affichage pur** : `render` renvoie du HTML via `` TR.html`…` `` (toute valeur interpolée est échappée ; `TR.raw` pour du HTML déjà sûr) et ne modifie jamais les données. L'application ré-affiche l'écran après chaque action, soumission ou écriture.
3. **Écritures** : uniquement par `TR.ops` (journal, e-mails simulés, automatisations) ; à défaut `TR.insert / TR.update / TR.remove`, suivis de `O.log(système, texte, références)` pour laisser une trace dans le fil.
4. **Calculs** : dans `TR.sel`. Un module n'additionne pas lui-même des factures ou des présences si un sélecteur existe.
5. **État d'écran** (onglet, filtre, recherche) : `var vs = TR.vs('page', { tab: 'liste', q: '' })`, modifié par `ui.tabs / ui.seg / ui.search / ui.filter`. Il ne survit pas au rechargement, c'est voulu.
6. **Fenêtres et messages** : `ui.modal`, `ui.confirm`, `ui.toast`. Jamais `alert`, `confirm`, `prompt`, `window.print`, `window.open` ni téléchargement : la page doit fonctionner dans un cadre isolé. Un export s'affiche dans une fenêtre avec `ui.copy(texte, libellé)`.
7. **Périmètre** : respecter le site choisi dans la barre du haut (`S.inScope(objet)`, `S.cur()` pour la devise, `S.conv(montant, devise)` pour consolider).
8. **Aucun bouton factice** : tout ce qui est cliquable produit un effet réel sur les données ou ouvre un vrai contenu.
9. **Textes** : français, vouvoiement, apostrophe typographique (’), pas d'anglicisme, pas de jargon technique à l'écran. Tout texte visible doit pouvoir être traduit par `js/core/i18n.js` (voir « Langues ») : pas de texte français dans un attribut `data-*` ni dans une image.
10. **Styles** : composants de `css/trame.css`. Les compléments d'un module vont dans `css/modules/<module>.css`, avec des classes préfixées (`.pl-…` pour le planning, etc.).

## Langues (français, anglais, chinois simplifié)

Les écrans s'écrivent toujours en français ; `js/core/i18n.js` traduit le DOM quand la langue n'est pas `fr` (sélecteur FR · EN · 中文 dans la barre du haut, choix conservé dans `localStorage` sous `trame.lang`). Un lien `index.html?lang=en` (ou `zh`) ouvre directement dans la langue voulue. Dates et nombres suivent la langue (`TR.cal`, `TR.fmt`) ; montants `€12,000` en anglais et en chinois.

- **Dictionnaires** : `TR.i18n.add('en', { 'Texte français': 'English text' })`, clé = texte français exact. Les nombres, dates, montants, codes (`SES-26-001`), e-mails et noms propres de la base sont remplacés par `{0}`, `{1}`… : `'Il reste {0} places': '{0} places left'`.
- **Phrases dynamiques** : `TR.i18n.addPatterns('en', [[/^Relance envoyée à (.+)$/, 'Reminder sent to $1']])` (`$tN` = capture traduite, ou une fonction). `TR.i18n.keep([...])` laisse des marques telles quelles. Les textes composés (`A · B`, `A — B`, `A : B`, `A, B`) sont traduits morceau par morceau.
- **Hors DOM** : `TR.i18n.t('Texte français')`. Ne jamais traduire dans `render` : écrire en français et laisser la couche faire. Les textes enregistrés dans les données restent en français (`TR.cal.FR` pour les noms de mois).
- **Outils** : `node tools/i18n-harvest.js` (catalogue des textes à traduire → `tools/i18n/catalog.json` et `tools/i18n/parts/*.json`) ; `node tools/i18n-check.js [--lang en|zh] [--routes a,b] [--shots dossier] [--fr]` (manques, français résiduel, erreurs de console ; code de sortie 1 s'il en reste).

## Données

Tables de `TR.db` : `entities`, `sites`, `rooms`, `staff`, `programmes`, `sessions`, `seances`, `people`, `companies`, `trainers`, `opportunities`, `quotes`, `enrolments`, `documents`, `attendance`, `evalForms`, `evalResponses`, `certificates`, `invoices`, `tasks`, `automations`, `automationRuns`, `events` (le fil), `outbox` (e-mails simulés), `complaints`, `actions`, `integrations`, plus `settings`, `ctx` (espace, rôle, site courant) et `meta`.

Lecture : `TR.get(table, id)`, `TR.all(table)`, `TR.where(table, fn)`, `TR.find(table, fn)`, `TR.count(table, fn)`.
Les libellés et couleurs des statuts viennent de `TR.rules.meta(kind, id)` (`ui.status(kind, id)` pour la pastille).

## Vérifications

```
node tools/check.js      intégrité du jeu de données (références, sommes, statuts, déterminisme)
node tools/e2e.js        parcours de bout en bout dans un navigateur sans interface (Playwright)
```

## Limites assumées de la démonstration

Pas de serveur ni d'authentification ; les connecteurs (Microsoft 365, plateforme pédagogique, signature électronique, comptabilité, paiement, portails de financeurs) sont **simulés** : l'écran montre ce que la plateforme leur envoie et ce qu'elle en reçoit, mais rien ne sort du navigateur.
