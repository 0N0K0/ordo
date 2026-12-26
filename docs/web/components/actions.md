# Actions : boutons, menus, pliage

Briques communes des actions de l'interface : le bouton d'action à priorités, le bouton icône, le menu « … », les boutons de retrait et d'ajout de ligne, le pliage. Source : `apps/web/src/components/actions/`.

Ces briques sont imposées par les règles eslint (voir [Conventions](../app.md#conventions)) : `Button` avec `variant`, `ActionIcon`, `Menu`, les icônes « trois points » et les chevrons écrits à la main sont interdits hors de ce dossier.

## Vue d'ensemble

| Rôle                                                     | Brique          |
| -------------------------------------------------------- | --------------- |
| Bouton avec icône et libellé (page, section, formulaire) | `ActionButton`  |
| Bouton icône seul, avec infobulle                        | `IconAction`    |
| Menu « … » ou menu attaché à une cible                   | `ActionsMenu`   |
| Actions côte à côte en icônes (carte, élément de liste)  | `InlineActions` |
| Retirer / supprimer une ligne ou un élément d'un champ   | `RemoveButton`  |
| Ajouter une ligne à une liste de formulaire              | `AddItemButton` |
| Plier une ligne (bouton icône)                           | `FoldButton`    |
| Plier une section (toute la ligne cliquable)             | `FoldHeading`   |
| Rangée d'actions sans titre, à droite                    | `ActionsRow`    |
| « Dupliquer » dans un formulaire ou une barre d'outils    | `DuplicateButton` |
| Crayon d'une section modifiée en place dans un panneau   | `EditToggle`    |
| « Enregistrer » de champs qui ne valent qu’ensemble       | `GroupSaveButton` |

## `DuplicateButton.tsx`

`DuplicateButton({ item, duplicate, done, open?, hint?, iconOnly?, size? })` : bouton « Dupliquer » : la copie est enregistrée tout de suite (`duplicateItems` de `selection-actions`), annoncée par un toast, puis ouverte (même libellé) ; le bouton attend pendant ce temps (`useAsyncAction`). « Dupliquer » est le seul mot et le seul comportement de copie de l'app, sans « Annuler » dans le toast. `iconOnly` : icône seule (`IconAction`) avec son infobulle. Les menus et les sélections prennent `duplicateRowsAction`. eslint interdit « Dupliquer » écrit ailleurs, « Cloner » et les formulaires de copie (attributs `copy` / `copyOf`). Utilisé par `DocumentEditor` (le panneau d'un évènement prend `duplicateRowsAction` dans son menu).

## `GroupSaveButton.tsx`

`GroupSaveButton({ group })` : « Enregistrer » (disquette, `ActionButton` plein) des champs qui ne valent qu’ensemble dans un panneau enregistré champ par champ (`together` de `useFieldSave`, voir [Hooks](../hooks.md#use-field-savets)) : juste sous eux, à droite (enfant de leur `Stack` ou de leur `PanelGroup`), rien sur un nouvel élément ni en lecture seule (`group.active`). Désactivé tant qu’aucun champ du groupe n’a changé ou que l’un est invalide (refusé par le schéma, ou une erreur dessous), il attend pendant l’enregistrement du groupe (`groupSaveState` de `lib/form`). Imposé par eslint dans les panneaux de détail (liste `DETAIL_PANELS`) : pas de `commit(…, { withGroup })` (clé écrite ou chaîne) dans un `onBlur` ou un `onCommit`, pas d’« Enregistrer » écrit à la main dans un `ActionButton` ou un `Button` (texte, chaîne ou gabarit). Utilisé par `MailAccountForm` (la connexion), `ImportedDocumentForm` (les totaux), `EntryForm` (les documents réglés), `DocumentEditor` (les conditions de règlement avec l’échéance).

## `EditToggle.tsx`

`EditToggle({ editing, onChange, what })` : crayon d'une section modifiée en place dans un panneau de détail enregistré champ par champ : « Modifier {what} » ouvre son éditeur ; pendant la modification, une coche « Terminer la modification de {what} » revient à l'affichage (ce qui a été tapé est déjà enregistré, en quittant l'éditeur). Utilisé par `TaskDescription` (« la description ») et `TaskLinks` (« les liens »).

## `ActionButton.tsx`

### `ActionButton`

Bouton d'action d'une page, d'une vue ou d'une section, le même partout. Utilisé dans presque toutes les features (~100 fichiers).

- `priority` : `'primary'` (défaut, plein) pour ajouter un élément, valider une action ou soumettre un formulaire ; `'secondary'` (clair, `light`) pour toute autre action (« Annuler », « Exporter », « Filtrer », un menu, une page) ; `'tertiary'` (discret `subtle`, taille forcée `xs`) pour les petites actions d'une section ou d'un formulaire (« Ajouter une ligne », « Valeurs par défaut », « Retirer »). Le plein est réservé à ces trois cas ; tout autre bouton est clair. Un oui / non modifiable dans une cellule de tableau ou une ligne de liste (fait, payé, acheté, manque…) est un bouton d'état (`StateButton`, `aria-pressed`, voir [Tableaux de données](data-table.md#statebuttontsx)) ; un réglage ou l'activation d'un élément (alarme active, abonnement), dans un formulaire, un réglage ou une barre d'outils, reste un interrupteur (`StateSwitch`) ; un choix de mode est un choix segmenté.
- `danger` : action destructive. Rouge plein quelle que soit la priorité (ni clair ni contour) ; en `tertiary`, texte rouge discret.
- `icon` : obligatoire, icône avant le libellé : tout bouton d'action a une icône et un libellé (« Supprimer » avec sa corbeille, sans points de suspension).
- `to` (lien interne, `react-router`), `href` (fichier ou page externe), `download` (télécharge `href`, sous ce nom si chaîne).
- `menu` : autres façons de la même action (`RowMenuEntry[]`). Sans `onClick` / `to` / `href`, le bouton ouvre lui-même le menu (avec un `MenuCaret`) ; sinon le menu est attaché par un second bouton caret (`Button.Group`, libellé caché « Autres façons « X » »).
- `menuName` : nom de l'action dans les libellés cachés du menu quand le libellé n'est pas du texte.
- `hint` : infobulle, affichée aussi quand le bouton est désactivé (via `ActionTooltip`).
- `after` : contenu après le libellé (compte d'un filtre, date d'un choix). Quand le bouton est la cible d'un menu ou d'une popover (`aria-haspopup` posé par la cible), un `MenuCaret` est ajouté après : tout bouton qui ouvre un menu ou un panneau a sa flèche, « Filtrer » et « Trier » compris.
- Les autres props de Mantine `Button` (sauf `variant`, `color`, `leftSection`, `rightSection`) et du `<button>` passent.

Composant interne : `ActionButtonBody` (le bouton sans son infobulle).

## `IconAction.tsx`

### `IconAction`

Bouton fait d'une icône seule, le même partout : un bouton icône seul garde son infobulle, l'action en infobulle, l'action et l'élément en libellé caché (« Modifier « Urgent » »). ~40 fichiers.

- `label` : l'action (infobulle). `item` : l'élément concerné (libellé caché « label « item » »). `aria-label` : libellé caché quand l'élément n'est pas un nom (« Fermer le mail »).
- `hint` : infobulle à la place du libellé (raison d'une désactivation, raccourci).
- `indicator` : nombre en pastille sur le coin (`Indicator`), rien à 0.
- `expanded` : bouton qui ouvre quelque chose (panneau, recherche) ; ouvert = `light` et `aria-expanded`, fermé = `subtle`.
- `variant` : par défaut `subtle` gris ; `light` (couleur primaire) à côté de boutons.
- `type` : `'button'` par défaut, `'submit'` dans un formulaire.
- Accepte les props de lien (`component`, `to`, `href`, `download`, `target`, `rel`).

## `ActionTooltip.tsx`

### `ActionTooltip`

Infobulle d'un bouton qui s'affiche aussi quand il est désactivé : le bouton est enveloppé dans un `span` (`cursor: not-allowed` s'il est désactivé). Props : `label`, `disabled`, `wrapped` (toujours envelopper : un `Switch` dont la racine ne prend pas de ref). Utilisé par `ActionButton`, `IconAction` (donc `StateButton`), `StateSwitch`.

## `ActionsMenu.tsx`

### Types

- `RowAction` : action d'un menu ou d'une ligne. Champs : `label`, `icon` (facultatif pour une entrée cochée), `checked` (choix d'un menu d'options : coche, sinon alignement ; avec icône, la coche va après le libellé), `checkedLabel` (nom de la coche lu par les lecteurs d’écran, dans le nom de l’entrée : « Zone choisie » ; sans lui, la coche n’est pas lue), `description` (seconde ligne atténuée), `indent` (profondeur dans un arbre), `keepOpen` (le menu reste ouvert après elle : plusieurs entrées cochées à la suite, les zones d’un lieu), `onClick`, `to`, `href`, `download`, `disabled`, `hint` (attribut `title`), `danger` (rouge, en dernier après un séparateur), `inMenu` (toujours dans le menu « … », jamais en bouton : « Archiver » / « Restaurer » : « Archiver » n'est jamais un bouton), `loading` (en cours, quelque chose est vérifié avant d'agir : son bouton tourne ; gardée dans le menu « … », c'est le bouton de ce menu qui tourne, l'entrée désactivée pendant ce temps).
- `RowMenuEntry` : `RowAction`, titre de section `{ section: string }`, `'divider'`, ou une valeur fausse (`null`, `false`, `undefined`, `''`) pour une entrée non proposée.

### `ActionsMenu`

Menu des actions de quelque chose (ligne, en-tête de page), le même partout. ~45 fichiers.

- Entrées (`RowMenuEntry`) : une action (`RowAction`), un séparateur (`'divider'`), un titre de section (`{ section }`, ses actions le suivent ; ex. le menu « Achats » d'une tâche), ou rien (non proposée).
- Mise en forme des entrées (`menuEntries`, interne) : les entrées fausses retirées ; les actions destructives regroupées à la fin après un séparateur ; pas de séparateur en bout ni deux de suite ; pas de titre de section sans action sous lui. Sans entrée, rien n'est rendu.
- Sujet (`ActionsSubject`) : `name` (cité : « Actions de « X » ») ou `about` (décrit : « Actions de la barre latérale ») : le nom est toujours entre guillemets.
- `target` : bouton ouvrant le menu ; par défaut un `ActionIcon` à trois points verticaux, pour tous les menus.
- `variant` du bouton par défaut : `subtle` (ligne, liste) ou `light` (à côté de boutons).
- `disabled` : inutilisable pour l'instant (un enregistrement de l'élément en cours) : le bouton par défaut désactivé, le menu fermé (le menu « … » du panneau d'un jour d'un créneau).
- `inRow` : dans une ligne cliquable ou glissable, les clics et appuis restent dans le menu. `nested` : à l'intérieur d'un autre bouton (un onglet), le bouton est rendu en `span`.
- `size`, `loading` (le bouton tourne), `position` (défaut `bottom-end`), `opened` / `onChange` (contrôlé), `hover` (ouverture au survol, menus de la barre du haut), `keepOpen` (reste ouvert après un choix), `width`, `maxHeight` (défile au-delà), `withinPortal` (défaut vrai ; faux dans une bulle, qu’un clic dans un portail fermerait). Un arbre d’entrées cochées (les lieux enregistrés d’un champ d’adresse : un lieu, ses zones) est un `ActionsMenu` : `indent`, `description`, `checked` et `checkedLabel`, `keepOpen` ; avec `maxHeight`, tout le menu défile, son titre de section compris ; `Menu` de Mantine n’est importé que par `ActionsMenu` (garde eslint, sauf la bibliothèque à réécrire).

### `InlineActions`

Actions côte à côte en icônes (`IconAction`, rouges si destructives) pour une carte ou un élément de liste ; les actions `inMenu` vont dans un `ActionsMenu` « … » après elles, dont le bouton tourne tant que l'une d'elles est `loading`. Séparateurs et titres ignorés. Utilisé dans la facturation, la trésorerie, les espaces, les réglages, les mails, les tâches.

Fonction interne : `isAction(entry)`.

## `actions-subject.ts`

- `ActionsSubject` (interface) : `{ name?: string | null; about?: string }`.
- `subjectText(subject)` : texte du sujet dans un libellé caché : `« name »` cité, sinon `about`.
- `actionIconProps(action, subject)` : props d'`IconAction` pour une `RowAction` (libellé, `item` ou `aria-label`, `hint`, rouge si `danger`, désactivation, chargement `loading`, clic, lien). Utilisé par `InlineActions` et les actions de ligne de `data-table`.

## `link-props.ts`

- `EXTERNAL_LINK` : `{ target: '_blank', rel: 'noopener noreferrer' }`, les props de tout lien vers une page externe ou un fichier dans un nouvel onglet. Imposé par eslint (`rel`, `target="_blank"` interdits ailleurs).
- `linkProps(action)` : props d'un élément qui ouvre une action : `Link` + `to`, ou `a` + `href` (avec `download`, sinon `EXTERNAL_LINK`).

## `MenuCaret.tsx`

### `MenuCaret`

Flèche vers le bas d'un bouton qui ouvre un menu ou un panneau, sur tous ces boutons (« Filtrer » et « Trier » compris). Prop `size` (défaut 12, 10 dans un badge). La cible du menu pose `aria-haspopup` et `aria-expanded`.

## `RemoveButton.tsx`

### `RemoveButton`

Bouton de retrait : corbeille rouge pour une ligne de formulaire ou de liste ; croix grise (`variant="field"`) pour un élément à l'intérieur d'un champ (puce, pièce jointe, lien dans un badge). Props : `label` (« Retirer », « Supprimer »), `item`, `aria-label`, `disabled`, `onClick`, et les props d'`ActionIcon` sauf `variant` / `color`. ~25 fichiers.

## `AddItemButton.tsx`

### `AddItemButton`

Bouton d'ajout d'un élément à une liste de formulaire (numéro, ligne, cas, pause…), le même partout : `ActionButton` `tertiary`, icône « + » (ou `icon`), libellé précis (« Ajouter une ligne »), aligné à gauche sous la liste. Props : `children`, `onClick`, `icon`, `disabled`.

## `ActionsRow.tsx`

### `ActionsRow`

Rangée d'actions sans titre (sous une liste, au-dessus d'une liste vide), toujours alignée à droite. Utilisé par les tableaux de bord, les achats, les projets.

## Pliage

### `fold-label.ts`

- `foldAction(expanded)` : « Réduire » si déplié, « Développer » sinon, partout. Seul endroit où ces mots sont écrits (eslint interdit « Déplier » / « Replier » et les libellés écrits à la main).
- `foldLabel(expanded, about)` : libellé caché quand l'élément n'est pas un nom : « Réduire les lots de « X » ».

### `FoldChevron.tsx`

`FoldChevron` : chevron droit qui tourne vers le bas une fois déplié (`data-expanded`, transition `--onoko-transition`, `FoldChevron.module.css`). Seul chevron de pliage (eslint interdit les rotations et alternances de `Caret*Icon` écrites à la main).

### `FoldButton.tsx`

`FoldButton` : bouton icône de pliage d'une ligne, d'un groupe ou d'une branche (`IconAction` + `FoldChevron`), infobulle « Développer » / « Réduire », `aria-expanded`. Props : `expanded`, `onToggle`, `item`, `about`, `inRow` (clics et appuis gardés du parent), `size` (défaut `sm`). Utilisé par l'arbre des projets, les mails, `tree`, `data-table`, l'agenda.

### `FoldHeading.tsx`

`FoldHeading` : en-tête d'une section, d'un groupe ou d'une liste qui se plie, toute la ligne cliquable, partout (groupes de tableau compris) : chevron, `icon`, titre, compte (`CountBadge` gris `xs`, la taille des compteurs de groupe), `aside` à droite. Props : `expanded`, `onToggle`, `children`, `count`, `icon`, `aside`, `inline` (petit bouton dans une cellule, « détails (3) »), `about`, `radius` (défaut `sm`), `summary` (après le titre, « Alarmes · 15 min avant, à 08:00 +2 », sur une ligne coupée par « … », en entier dans une infobulle au survol et au focus clavier, et pour les lecteurs d'écran par un texte caché ; `fold-summary.ts`) ; les autres props vont au bouton. Le clic ne remonte pas. Styles : `FoldHeading.module.css`. Imposé par eslint pour tout bouton `aria-expanded` sans `aria-haspopup` et tout en-tête au-dessus d'un `Collapse`.

## `occurrence-entries.tsx`, `OccurrenceButton.tsx`

Actions d'une occurrence d'une répétition, les mêmes mots partout (évènements, routines, créneaux, éphémérides) : « Annuler » (elle reste affichée, barrée, avec ses commentaires ; agenda-croix), « Rétablir » (flèche de retour), « Supprimer » (l’occurrence supprimée, ou celle-ci et les suivantes ; corbeille, rouge).

- `OccurrenceAction` (type) : `cancel`, `restore`, `delete` ; `OCCURRENCE_ACTIONS` : leurs mots et icônes.
- `occurrenceEntry(action, onClick, disabled?)` : entrée du menu « … » (`RowMenuEntry`). Utilisé par `useEventMenu`.
- `OccurrenceButton({ action, onClick, loading?, disabled? })` : bouton d'un panneau sans menu (« Supprimer » en rouge ; « Annuler » se rétablit) ; `disabled` : pendant un enregistrement de son panneau. Utilisé par `RoutineOccurrenceForm`, `SlotEditForm`, `RoutineMoveForm`.

Garde eslint : « Annuler l’évènement », « Annuler cette occurrence », « Annuler l’occurrence » (texte d'un bouton) écrits à la main sont refusés.

## `move-entries.tsx`

`moveEntries(index, count, move)` : entrées « Monter » / « Descendre » d'un élément d'une liste ordonnée, désactivées aux extrémités. Utilisé dans la facturation, les espaces et les tableaux de bord.


### `fold-summary.ts`

- `FoldSummary` (type) : ce que tient un groupe réduit : ses valeurs (les vides ignorées) ou le nombre de ses personnes ou éléments.
- `foldSummary(summary)` : `{ text, full }` : 2 valeurs au plus puis « +N » (constante interne `SHOWN_VALUES`), ou le nombre seul ; la liste entière pour l'infobulle ; `null` pour un groupe vide. Utilisé par `FoldHeading`.
- `summaryLabels(items, ids)` : libellés des éléments choisis, dans l'ordre choisi (résumé d'un « Classement »).

## `archive-entries.tsx`

Archiver ou restaurer depuis un menu, dit avec son annulation (le calcul de l'archivage : [lib/archive](../lib.md#archivage-archivets)).

- `archiveWithUndo(mutation, { ids, archived, label, feminine, cascade })` : archive ou restaure, puis toast avec « Annuler » ; échec en toast d'erreur.
- `archiveEntry(element, mutation, id, onDone?)` : entrée « Archiver » / « Restaurer » du menu « … » d'un élément (icône archive ou flèche de retour, `inMenu: true` : « Archiver » n'est jamais un bouton, toujours dans le menu « … »), message « Liste « Courses » archivée. » (type puis libellé) avec annulation ; sur un brouillon (`element.draft`), « Archiver » désactivé, « Rendez-le actif pour l’archiver. » en infobulle (`draftArchiveHint`). Imposé par eslint (« Archiver » écrit à la main interdit). ~23 fichiers.

## Brouillons (`DraftButton.tsx`, `draft-entries.tsx`)

L'état « Brouillon » / « Actif » à l'écran, le même pour les sept sortes d'éléments qui peuvent être des brouillons (le calcul : [lib/drafts](../lib.md#brouillons-draftsts) ; les règles : [Brouillons](../../business-rules/cross-cutting/drafts.md#à-lécran)). Testé par `apps/web/test/drafts.test.ts` et `apps/web/test/render/draft-button.test.tsx`.

- `DraftButton({ kind, item, type, feminine?, readOnly?, size? })` : bouton d'état « Brouillon » / « Actif » (`StateButton`) de l'en-tête du panneau ou de la page d'un élément : crayon gris pour un brouillon, coche bleue pour un actif, nommé d'après son état (`aria-pressed`), infobulle « Rendre actif » / « Mettre en brouillon » ; un clic change l'état (`draftRowsAction` : toast avec « Annuler », refus de l'API en toast d'erreur). Un refus prévu par l'API (`useDraftRefusal`) le désactive, son message en infobulle. `readOnly` : archivé, ou en lecture seule par un parent archivé (`archivedAbove`). Utilisé par `TaskPanel`, `RoutineForm`, `EntryForm` (une prévision), `BudgetForm`, `RecurringForm`, `ShoppingListPage`, `ListPage`.
- `draftStates(feminine?)` : états du bouton et du filtre (`YesNoStates`) : « Brouillon » / « Actif » (« Active »), icônes, ce que fait un clic. Utilisé par `DraftButton`, `draftColumn`.
- `draftRowsAction(rows, mutation, { label, feminine?, clear? })` : « Mettre en brouillon » / « Rendre actif » des lignes cochées ou d'un élément (`SelectionAction`) : les archivées laissées de côté (lecture seule), en brouillon sauf si toutes les autres le sont, sinon actives ; seules celles dont l'état change sont envoyées (`leaveRefused`) : celles que l'API refuse sont laissées, le toast le dit avec la raison (« 3 prévisions mises en brouillon, 1 laissée : … », `draftedMessage` `left`), toutes refusées : le refus en toast d'erreur ; l'« Annuler » du toast remet seulement celles qui ont changé dans l'état d'avant (rendues actives, celles qui n'étaient pas brouillons avec leur parent, `draftByCascade` de la ligne, sont remises brouillons pour elles-mêmes : `ownDrafts`) ; `label` : ce qui change, un texte (un élément) ou une fonction du nombre changé (« 3 tâches ») ; désactivé sans ligne. Utilisé par `DraftButton` et les barres de sélection des sept tableaux.
- `newDraftEntry(onClick, label = « Nouveau brouillon »)` : entrée « Nouveau brouillon » du menu d'un bouton « Nouveau … » (`ActionButton` `menu`) : le même formulaire, l'élément créé en brouillon (« Nouvelle prévision en brouillon » pour le bouton « Nouveau mouvement », « Rendre récurrente en brouillon » pour une facture) ; imposé par eslint (« Nouveau brouillon » écrit à la main interdit). Utilisé par `TaskBoard`, `RoutinesPanel`, `TreasuryPage`, `BudgetsPanel`, `DocumentEditor`, `ShoppingListsPanel`, `ListsTable`.

