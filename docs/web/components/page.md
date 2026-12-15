# Structure des pages : en-têtes, sections, tuiles

En-têtes de page et de détail, titres de section, légendes, lien de retour, navigation entre périodes, tuiles de chiffres clés, réglages et jour d’une page. Source : `apps/web/src/components/page/`.

## En-têtes

### `PageHeader`

En-tête de toute page : son titre (`PageTitle`), une description facultative en dessous, puis ses actions à droite (`ActionButton`, les principales en dernier). Props : `title`, `description`, `actions`. ~19 fichiers.

### `PageTitle`

Titre d'une page (`h1`, taille `h2`) affiché sur téléphone seulement : à partir de la tablette (48em), l'en-tête de l'application l'affiche après l'espace de travail (`HeaderTitle`, voir [App](../app.md)). Styles : `PageTitle.module.css`.

### `DetailHeader`

En-tête de la page (ou du panneau) d'un élément, le même partout (retour, libellé en h3, badges, actions ; « Archiver » et « Supprimer » dans le menu « … ») : document de facturation, document importé, liste, liste d'achats, projet, client (les panneaux d’une tâche, d’une routine, d’un évènement, d’un produit ou d’un élément des achats, d’une commande et d’une livraison prennent `DetailLayout`, voir [Panneaux](panels.md#detaillayouttsx)). Props :

- `back` : `{ to, label }`, lien de retour au-dessus (`BackLink`) ;
- `page` : un `PageHeader` entre le retour et le nom ;
- `avatar` : image de l'élément avant le nom ;
- `title` : nom (taille `h3`) ; `order` : niveau du titre, 1 sur une page sans `PageHeader`, 2 sinon (défaut 2) ;
- `badges` (état, archivé…), `subtitle` (lignes sous le nom) ;
- `actions` : boutons à droite, avant le menu ;
- `menu` : menu « … » (`ActionsSubject` + `items`) ; « Archiver » y va toujours ; bouton `light` de la taille d'un champ (`input-sm`, ou `input-xs` avec `compact`, pour un en-tête de boutons `xs` dans un panneau).

### `SectionHeader`

En-tête d'une section de page ou de panneau latéral : titre (`h2` taille `h4`), sous-titre (petite ligne atténuée qui distingue deux sections de même titre : « Utilisables pour les listes ») et description à gauche, actions toujours à droite (« Nouveau… » d'abord). Sans titre : la description seule introduit la section (panneau d'un onglet). Props : `title`, `subtitle`, `description`, `actions`.

### `SubSection`

Petite section d'un panneau ou d'une page (propriété d'une tâche, détail d'un projet, alarmes d'une tâche) : titre en `Caption`, action facultative à droite (« Nouvelle alarme »), puis le contenu. Props : `title`, `action`, `gap` (4), `children`.

### `Caption`

Légende en petites capitales atténuées, graisse 600, la même partout (titre de section, groupe de liste, chiffre clé). Props de `Text`. Imposée par eslint (`Text tt="uppercase"` interdit ailleurs).

## Navigation

### `BackLink`

Retour d'une page de détail, au-dessus du titre comme un fil d'Ariane : « ← Facturation », petit lien texte vers sa liste, le seul retour de ces pages (pas de bouton retour en double). Props : `to`, `children`. Utilisé par `DetailHeader` et `DetailNotFound`.

### `DayNav`

Navigation entre jours, la même partout où une page montre un jour (« Ma journée ») : `PeriodNav` avec « Jour précédent » / « Jour suivant », le jour dans un `DateField` (jour de la semaine écrit, centré), aujourd'hui en heure de Paris. Props : `day`, `onChange`. Garde ESLint : le texte « Jour précédent » écrit ailleurs est refusé (`no-restricted-syntax`).

### `PeriodNav`

Navigation entre périodes (agenda, graphique de la trésorerie, cartes des graphiques des tableaux de bord, « Ma journée » par `DayNav`), la même partout : « Aujourd'hui » (`secondary`, désactivé si la période du jour est affichée), puis flèche précédente, la période affichée (nom ou sélecteur), flèche suivante (désactivée avec `last`). Props : `children`, `onPrevious`, `onNext`, `onToday`, `current`, `last`, `labels` (défaut « Période précédente » / « Période suivante »), `todayHint` (infobulle de « Aujourd'hui » : ce vers quoi il revient), `compact` (dans une carte : « Aujourd'hui » en icône seule nommée par `todayHint`, flèches plus petites), `item` (élément dont la période change, un graphique : son nom dans les libellés cachés des boutons).

### `PeriodPicker`

Période affichée au milieu d'un `PeriodNav`, choisie depuis lui : son nom en petit bouton discret (« Choisir la période (…) ») qui ouvre un sélecteur de mois (un trimestre par l'un de ses mois), d'année ou de jour (aujourd'hui en heure de Paris mis en avant), fermé dès qu'une valeur est choisie. Props : `label`, `scale` (`month`, `quarter`, `year`, `day`), `day` (jour montré), `onChange(day)` (premier jour du mois ou de l'année choisis, ou le jour), `caption` (ce qu'est le jour choisi, au-dessus du sélecteur), `compact` (sans largeur minimale, nom coupé à 12rem et entier en infobulle), `item` (son nom dans le libellé caché : « Choisir la période de « X » (…) »). Utilisé par `TreasuryDashboard` (« Évolution du solde ») et `ChartPeriodNav` (tableaux de bord). Garde ESLint : `MonthPicker`, `YearPicker` et `DatePicker` de `@mantine/dates` importés ailleurs sont refusés (`no-restricted-imports`).

## Chiffres clés

### `StatTile`

Chiffre clé (accueil, tableaux de bord de la trésorerie et de la facturation ; un montant : `AmountTile` de [money](money.md)) : légende (`Caption`), valeur en gras (couleur `valueColor`, rouge sous zéro par exemple), détail en dessous (`hint`, couleur `hintColor`, défaut atténué) ; lien vers sa page avec `to` (survol : `StatTile.module.css`). `loading` : squelette de titre. `failed` : le chiffre n’a pas pu être lu : « — » et « Chargement impossible » en couleur d’erreur, jamais une fausse valeur (un 0). Hauteur stable (ligne de détail réservée même vide). `details` : contenu sous le détail (le solde de chaque compte sous « Solde aujourd’hui » de la trésorerie).

## Réglages et jour d’une page

Contextes posés par la mise en page de l’app (`AppLayout`, [App](../app.md#réglages-de-page)), lus par les pages et par l’en-tête.

- `page-settings.ts` :
  - `SETTINGS_PARAM` (`settings`) : paramètre de l'adresse qui ouvre les réglages de la page (lu par `settingsPath` de `app/pages`, `ProjectPage`, `TreasuryPage`, `AccountingPage`, `MailPage`) ;
  - `PageSettingsContext` : contexte `{ title, setTitle, container }` (titre des réglages de la page affichée, `null` sans réglages ; élément où la page dessine ses réglages) ;
  - `useSettingsOpened()` : `{ opened, setOpened }`, ouvert si `?settings=1` (fermé par défaut, un lien peut l'ouvrir : `settingsPath`) ;
  - `usePageSettings()` : lit le contexte.
- `page-add.ts` (le jour où la page affichée ajoute, contexte posé dans `AppLayout`) :
  - `AddDay` (type) : `{ day, hiddenCalendarIds }`, le jour affiché et les calendriers que la page masque ;
  - `PageAddContext` : contexte `{ addDay, setAddDay }` (`null` sur une page sans jour) ;
  - `usePageAddDay()` : le jour de la page affichée, lu par `QuickActions` (en-tête de l'app) ;
  - `useProvideAddDay(addDay)` : la page le pose tant qu'elle est affichée (retiré en la quittant ; nul tant que ses données chargent). Utilisé par `MyDayPage`.
- `PageSettings` : composant qu'une page rend pour déclarer ses réglages : pose le titre (retiré au démontage) et, quand ils sont ouverts, dessine `children` dans l'aside des réglages (`SettingsAside` de `app/layout`) par un portail, dans `InDialogContext` (les boutons de leurs formulaires restent en bas de l'aside pendant qu'il défile, `DialogFooter`) ; les réglages restent dans l'arbre de la page (son état, ses données). Utilisé par ~15 pages (projets, trésorerie, tâches, stock, achats, listes, routines, chronos, alarmes, mails, facturation…). Voir [Fonctionnalités : réglages](../../features/cross-cutting/settings.md).
