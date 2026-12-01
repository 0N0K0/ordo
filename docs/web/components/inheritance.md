# Héritage : champs hérités d’un parent

Briques qui montrent et changent ce qu’une sous-tâche ou une sous-routine prend de son parent, en direct, les mêmes dans les tableaux, les panneaux et les formulaires. Source : `apps/web/src/components/inheritance/`. Règles : [Tâches](../../business-rules/activities/tasks.md#héritage), [Routines](../../business-rules/activities/routines.md#héritage).

## `inheritance.ts`

- `FieldOriginValue`, `InheritingRow` : origine d’un champ telle que l’API la donne (`inheritance { field state source sourceId }`), élément qui peut hériter (`parentId`, `inheritedFields`, `inheritance`).
- `INHERITANCE_WORDS` : textes communs : « Vider », « Rétablir l’héritage », « Vidé exprès », « Hérité de … » (« En partie hérité de … : répétition, moments » pour un groupe de champs).
- `originOf(item, field)` : origine d’un champ ; `null` sans parent (rien n’est montré). Garde eslint (web) : pas de `….inheritance.find(…)` à la main.
- `ownedFields(item, fields)` : élément du cache une fois que des champs ont reçu une valeur (affichage immédiat, avant la réponse de l’API) : retirés de sa liste, propres.
- `inheritedRow(item, columns)` : ligne d’un écran, chaque champ hérité avec sa valeur suivie (`effective` de l’API, par `inheritedView` du partagé). Utilisée par `taskRow` et `routineRow` au chargement des données : cellules, panneaux, filtres, tris, groupes et exports lisent la valeur suivie. Garde eslint (web) : pas de `….effective.…` lu à la main (ni déstructuré).

## `InheritedField.tsx`

- `InheritedFieldState` : `origin` (`null` sans parent), `onClear?` (« Vider »), `onInherit?` (« Rétablir l’héritage »), `parts?` (champs hérités d’un groupe quand ils ne le sont pas tous).
- `InheritanceNote({ origin, from, onClear?, onInherit?, parts?, about?, readOnly? })` : la ligne sous un champ hérité, la même pour `InheritedField` et pour chaque bout d’un `PeriodField` : « Hérité de … » avec « Vider », ou « Vidé exprès » avec « Rétablir l’héritage » ; `about` la précède (« Ouverture : Hérité de … ») ; rien quand il n’y a rien à dire.
- `InheritedField({ origin, from, onClear?, onInherit?, parts?, compact?, readOnly?, children })` : un champ qui peut venir du parent. Hérité : valeur grisée (texte atténué en italique, pastilles et avatars estompés : `InheritedField.module.css`), « Hérité de « #12 … » » dessous avec « Vider » ; vidé exprès : « Vidé exprès » avec « Rétablir l’héritage » ; propre : « Rétablir l’héritage ». `compact` (cellule d’un tableau) : grisé, la mention en infobulle, sans action. Taper ou choisir une valeur la rend propre (le champ l’enregistre comme d’habitude).
- `HeirsMark({ mention, children })` : une valeur d’un parent que ses sous-éléments héritent, dans une cellule : la valeur telle quelle (toujours modifiable), et dessous `mention` en petit texte atténué après une petite icône d’arbre (`TreeViewIcon`). Utilisé par `inheritedCells`.

## `inherited-cells.tsx`

- `InheritedByHeirs` : `fields` (champs qu’au moins un sous-élément non archivé hérite), `mention` (« Hérité par ses sous-routines »).
- `inheritedCells(cells, item, fields, from, heirs?)` : cellules d’une ligne, chaque colonne d’un champ hérité enveloppée dans `InheritedField` compact ; avec `heirs`, chaque colonne d’un champ que ses sous-éléments héritent marquée par `HeirsMark`. Utilisée par `TaskBoard` et `RoutinesPage` (`heirs` : une routine parente, les champs de son « quand »).

## `form-inheritance.ts`

- `formInheritance({ values, columns, parent, list, apply, required?, empty? })` : héritage des champs d’un formulaire de sous-élément (nouvelle sous-tâche, nouvelle sous-routine, panneau d’une routine enregistré en entier). Un champ est hérité tant qu’il est dans la liste et a les valeurs du parent ; une autre valeur le rend propre. Donne `field(field)` (état et actions pour `InheritedField`), `group(fields, labels)` (le « Quand » d’une routine), `inheritedFields(values)` (liste envoyée à l’API, avec les champs de la liste que le formulaire ne montre pas, gardés tels quels : les exceptions d’une routine) et `adopt(parent, fields?)` (nouveau parent choisi : ses valeurs reprises ; un champ donné que le formulaire ne montre pas hérite aussi). « Rétablir l’héritage » et `adopt` reprennent les valeurs du parent telles quelles, une valeur vide (`null`) comprise ; seule une clé que le parent ne donne pas est vidée. « Vider » met chaque clé à sa valeur vide : celle de `empty` (les clés sans texte : un identifiant, une heure, à `null`), sinon selon sa valeur (liste : `[]`, texte : `''`, autre : `null`).

## `InheritanceForm.tsx`, `inheritance-action.tsx`

- `InheritanceForm({ fields, about, onApply, onDone })` : formulaire « Héritage » du panneau latéral : pour chaque champ, « Inchangé », « Rétablir l’héritage » ou « Vider » (sauf `required`) ; « Appliquer » (`useAsyncAction`).
- `InheritableFieldOption` : champ offert (`field`, `label`, `required?`).
- `inheritanceRowsAction({ fields, about, withParent, onApply, onDone? })` : action « Héritage… » des lignes cochées et du menu « … » d’une ligne (désactivée sans sous-élément). Utilisée par `useTaskRowsActions` et `useRoutineRowsActions`.
