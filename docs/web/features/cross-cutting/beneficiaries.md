# Code web : bénéficiaires

Tous les fichiers de `apps/web/src/features/beneficiaries/` : le champ et la cellule « Bénéficiaires », le hook qui construit les personnes proposées, et le calcul des modifications groupées. Fonctionnalités : [Bénéficiaires](../../../features/cross-cutting/beneficiaries.md).

Les valeurs des selects de personnes sont des clés `contributor:<id>` / `relation:<id>` construites par `components/people/people-keys` (`personKey`, `peopleKeys`, `idsOfKind`) ; voir [Composants › personnes](../../components/people.md).

## `components/`

### `components/BeneficiariesSelect.tsx`

| Élément                                                             | Rôle                                                                                                                                                                                                                                 | Utilisé par                                                                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `BeneficiariesSelect({ value, onChange, label?, description?, placeholder?, contributors?, disabled? })` | Champ de formulaire « Bénéficiaires » sur `PeopleSelect` : options de `useBeneficiaries(value, contributors)` et leur dessin (`renderOption` : avatar et identifiant des contributeurs), aide « Pour qui c’est : contributeurs ou <relations / proches>. » (`relationNoun(perso, true)`), texte « Personne en particulier ». Avec `label`, `placeholder` et `contributors` (ceux d’un projet), le même champ choisit d’autres personnes des deux sortes : « Assignés » d’un évènement (`contributorIds`, `relationIds`). | `TaskCreateForm`, `TaskPanel`, `RoutineForm`, `EventForm` (« Assignés » et « Bénéficiaires ») ; aussi importé par `inline-cells`, `event-cells`, `routine-cells` |
| `BeneficiariesCell({ value, label, readOnly?, onSave })`            | Cellule de tableau sur `EditableMultiSelect`, enregistrée à la fermeture de la liste ; options dessinées comme celles du champ (`renderOption`).                                                                                                                                                | `inline-cells` (tâches), `event-cells`, `routine-cells`                                                                      |
| `BENEFICIARIES_LABEL` (interne)                                     | Libellé « Bénéficiaires ».                                                                                                                                                                                                           | —                                                                                                                            |

## `hooks/`

### `hooks/use-beneficiaries.ts`

| Export                             | Rôle                                                                                                                                                                                                                                                                                                                         | Utilisé par                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `Beneficiaries`                    | `{ beneficiaryIds, beneficiaryRelationIds }` (contributeurs, relations).                                                                                                                                                                                                                                                     | partout                                                  |
| `beneficiaryKeys(value)`           | Valeurs du select (`contributor:<id>`, `relation:<id>`).                                                                                                                                                                                                                                                                     | `task-columns`, `routine-columns`                        |
| `beneficiariesOf(keys)`            | Bénéficiaires depuis des valeurs du select.                                                                                                                                                                                                                                                                                  | `BeneficiariesSelect`                                    |
| `useBeneficiaries(chosen?, offered?)` | `{ options, renderOption, names, choices }` : options groupées (`usePeopleOptions`) — contributeurs du contexte des tâches (ou ceux de `offered` : ceux d’un projet) non archivés, relations de la trésorerie (`useTreasurySettings`) non archivées et sans contributeur, les choisis toujours gardés ; `renderOption` : leur dessin, celui des assignés (`personOptionRenderer`) : un contributeur avec son avatar et son identifiant, une relation avec ses initiales ; `names(value)` ; `choices` des filtres de colonne (tous, archivés signalés). | `BeneficiariesSelect`, `RoutinesPage`, `shopping-format` |
| `beneficiaryNames(value, context)` | Noms hors composant (tri, export, recherche) : contributeurs du contexte (« Prénom (moi) » via `personName`), relations lues dans le cache (`treasurySettingsKey`).                                                                                                                                                          | `task-rows`, `tasks/lib/export` (dont les assignés d’un évènement, `eventAssigneeNames`) |

`useRelationChoices()` : choix des relations du filtre « Assignés » là où des évènements sont filtrés (`relationChoices` sur `useTreasurySettings`). Utilisé par `useTaskColumns` et `useCalendarFilters`.

Interne : `namesOf(value, contributorName, relationName)` (contributeurs d’abord, inconnus ignorés).

## `lib/`

### `lib/relation-choices.ts`

- `relationChoices(relations)` : choix des relations dans un filtre de colonne de personnes (bénéficiaires, assignés d’un évènement) : celles sans contributeur, par leur clé « r:<id> », archivées signalées. Utilisé par `useBeneficiaries` (`choices`), `useRelationChoices` et `EventPeopleCell`.
- `withRelationChoices(columns, choices, { offered })` : relations du filtre « Assignés » du tableau des tâches : proposées là où des évènements sont filtrés (`offered` : le tableau des tâches qui liste des évènements, la section « Évènements » de l’agenda) ; ailleurs (règles d’automatisation, graphiques, section « Tâches » de l’agenda, accueil…) gardées seulement pour nommer une valeur déjà choisie dans un filtre enregistré, jamais proposées (comme une valeur archivée) ; celles déjà là remplacées. Utilisé par `useTaskColumns` et `useCalendarFilters`.
- `eventAssigneeKeys(contributors, relationIds)` : valeurs du filtre « Assignés » d’un évènement : ses contributeurs (« Moi » ajouté par l’appelant), puis ses relations par leur clé, comme les bénéficiaires. Utilisé par `taskColumns` (filtre et groupes « Assignés »).

### `lib/beneficiaries-diff.ts`

`beneficiariesDiff(target, before, after)` : bénéficiaires d’une ligne d’une sélection après la modification d’une cellule : ajouts et retraits appliqués par `applyDiff` (`components/data-table/selection/bulk-edit`). Utilisé par `inline-cells`, `event-cells`, `routine-cells`.
