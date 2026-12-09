# Code web : personnes

Tous les fichiers de `apps/web/src/features/people/` : la liste des contributeurs des paramètres, le panneau d’un contributeur, le choix de ce dont viennent ses coordonnées et les options des sélections de personnes selon l’espace. Les contributeurs servent aux tâches, routines, évènements, à la trésorerie et aux achats ; leurs requêtes et mutations (`useContributorMutations`, type `Contributor`) et le contexte qui les tient (`useTaskContext`) sont dans [Code web — Tâches](../activities/tasks.md). Règles : [Personnes](../../../business-rules/cross-cutting/people.md). Briques communes des personnes (selects, clés, libellés, lignes) : [Composants › personnes](../../components/people.md). Partagé : `contributorFormSchema`, `suggestHandle` ([Code partagé, transversal](../../../shared/cross-cutting/core.md#people--personnes--coordonnées-dates-de-naissance-anniversaires)).

## `components/`

### `components/ContributorsManager.tsx`

- `ContributorsManager({ contributors, usage })` : section « Contributeurs » des paramètres généraux : badges « Moi », puis selon son lien (`link`) « Membre », « Relation » / « Proche » ou « Contact » (infobulle `linkName`), archivé ; modifier, archiver, supprimer (confirmation). `usage` : nombre de tâches assignées par contributeur. Utilisé par `features/projects/pages/SettingsPage.tsx`.

### `components/ContributorForm.tsx`

- `ContributorForm({ contributor?, defaultProjectIds?, onDone })` : formulaire d’un nouveau contributeur (« Ajouter » ; identifiant proposé par `suggestHandle` tant qu’il n’est pas touché) ou panneau d’un contributeur existant enregistré champ par champ (`useFieldSave` : nom et identifiant en les quittant, image et projets dès qu’ils changent, seuls les champs changés envoyés ; `SaveStatus` ; le contributeur de `useTaskContext` (tâches) suivi ; archivé : lecture seule) : nom, identifiant, image (`IconField`, `formIconProps` : `avatar` / `removeAvatar`), son lien (`ContributorLinkField`, valeur `link`, enregistrée dès qu’elle est choisie), projets (valeur du formulaire ; pas de projets pour « Moi »). Ouvert par `useContributorForm`.

### `components/ContributorLinkField.tsx`

- `ContributorLinkField({ value, onChange, contributor?, errors })` : « Coordonnées et anniversaire » d’un contributeur (`LabeledField`) : `SegmentedControl` « Membre », « Relation » / « Proche », « Contact » (PRO), « Aucun » (désactivé pour « Moi ») ; membre et aucun envoyés aussitôt, une relation ou un contact une fois choisi dans sa liste (`Select`, relations libres de `useTreasurySettings`, contacts libres de `useClientContacts` groupés par client ; archivés non proposés sauf l’actuel ; erreurs `link.relationId`, `link.contactId`, `link`) ; dessous, en lecture seule, la provenance, la date de naissance en mots (`birthDateInWords`, « 3 mars 1990 ») et les coordonnées (`ContactLines`) de ce à quoi il est lié (« Aucun » : celles gardées sur sa ligne, `keptDetails`, listées par `lostDetailsText`), et « Ouvrir la fiche » (`ActionButton` tertiaire) qui ouvre la fiche où elles se modifient : `openMemberForm`, `openRelationForm`, `openContactForm` (rien pour un nouveau membre ni pour « Aucun », ni pendant un choix). Utilisé par `ContributorForm`.

## `lib/`

### `lib/link-loss.ts`

- `LinkLoss` : ce que perd un changement du lien d'un contributeur, tel que l'API l'envoie (`lost` de `CONFIRMATION_REQUIRED`) : les occurrences (`LostOnDelete`) et les coordonnées que porte sa ligne (un membre, ou un contributeur « Aucun » qui les a gardées) quand il est lié à une relation ou à un contact (`details`, `LostPersonDetails`).
- `lostDetailsText(details)` : des coordonnées listées (celles perdues, celles gardées par un contributeur « Aucun » dans `ContributorLinkField`) (« date de naissance 3 mars 1990 ; 2 rappels d’anniversaire ; paul@x.fr »).
- `linkLossDialog(lost)` : la question de `withLossConfirmation` pour ce changement : « Coordonnées effacées » (coordonnées perdues, puis les occurrences s'il y en a, bouton « Effacer et lier ») ; sans coordonnées perdues, « Occurrences supprimées » (`occurrencesLost`). Utilisé par `useContributorMutations().update` (tâches).

## `hooks/`

### `hooks/use-contributor-form.tsx`

- `useContributorForm()` : ouvre `ContributorForm` dans le panneau (« Nouveau contributeur » / « Modifier le contributeur »), avec des projets par défaut. Utilisé par `ContributorsManager` et `ProjectContributors` (tâches).

### `hooks/use-people-options.ts`

- `usePeopleOptions()` : `peopleOptions` ([Composants › personnes](../../components/people.md#people-optionsts)) avec le type de l'espace actif (`useActiveWorkspace`) : « Relations » en pro, « Proches » en perso. Utilisé par `useBeneficiaries`, `usePeople` (achats) et les cellules des personnes des tâches (`context-cells`).
