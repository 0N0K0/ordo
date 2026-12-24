# Brouillons

Règles communes de l’état « Brouillon » : ce qui peut être un brouillon, la mutation commune, les cascades des tâches et des routines, et le lien avec l’archivage. Sources : `apps/api/src/services/core/drafts.ts`, `apps/api/src/services/core/draft-rules.ts`, `apps/api/src/services/workspaces/drafts.ts`, `apps/api/src/graphql/modules/drafts.ts`, `apps/api/src/services/core/archive.ts` (`cascadeState`, `archiveTree`, `refuseArchivedTreeItem`), `apps/api/src/services/github/sync.ts` (reflet sur GitHub).

Voir aussi : [Archivage](archiving.md), [GitHub](github.md#brouillons), [Erreurs](errors.md).

## Principe

- Un brouillon est un élément préparé qui ne compte encore nulle part. Il porte `draft` (vrai) ; un élément actif, `draft` faux. Toutes les lignes d’avant les brouillons sont actives.
- Peuvent être des brouillons : les tâches, les routines, les prévisions de trésorerie (pas les mouvements réels), les budgets de trésorerie, les factures récurrentes, les listes d’achats et les listes. Champ GraphQL `draft` sur `Task`, `Routine`, `TreasuryEntry`, `TreasuryBudget`, `RecurringInvoice`, `ShoppingList`, `List`.
- Un brouillon est vérifié comme un élément actif à chaque enregistrement (champs obligatoires compris).
- Un brouillon passe à l’état actif, et inversement, seulement par la mutation commune `setDraft`, jamais par un champ d’un formulaire d’enregistrement. À la création, l’argument `draft` des mutations de création des sept types crée l’élément en brouillon (`createTask`, `createRoutine`, `createTreasuryEntry`, `createTreasuryBudget`, `createRecurringInvoice`, `createShoppingList`, `createList` ; omis : actif).
- La base tient ce qu’est un brouillon : jamais archivé (`<Table>_draft_not_archived_check` sur les sept tables) ; sur un mouvement de trésorerie, une prévision seulement (`TreasuryEntry_draft_forecast_check`) ; sur une tâche ou une routine, un brouillon par cascade est un brouillon (`Task_draft_by_cascade_check`, `Routine_draft_by_cascade_check`).
- Lire sans les brouillons : la condition commune `NOT_DRAFT` (`{ draft: false }`, `services/core/draft-rules.ts`, réexportée par `services/core/drafts.ts`), mise dans le `where` d’une lecture ou sous une relation (`{ routine: NOT_DRAFT }`). Une garde eslint refuse un `draft: false` écrit à la main dans l’API.
- Refuser un brouillon : `refuseDrafts(kind, ids, { message, field? })` (`services/core/drafts.ts`, BAD_USER_INPUT sous le champ donné, sinon un toast), le message propre à chaque cas ; `refuseDraftsArchived` le prend pour l’archivage.

## Mutation commune `setDraft`

`setDraft(kind, ids, draft)` met en brouillon ou rend actifs plusieurs éléments d’un même type en une fois, et les rend tels qu’enregistrés (`[DraftItem!]!`, union des sept types), dans l’ordre donné.

- Types (`DRAFTABLE`, enum `DraftableKind`) : `TASK`, `ROUTINE`, `TREASURY_ENTRY`, `TREASURY_BUDGET`, `RECURRING_INVOICE`, `SHOPPING_LIST`, `LIST`.
- Tous les ids doivent exister (« Élément introuvable. ») ; un id répété compte une fois ; un élément déjà dans l’état demandé ne change pas. Tout ou rien : un refus sur l’un des éléments laisse les autres comme ils étaient (une transaction).
- Un élément archivé est en lecture seule : « Élément archivé : restaurez-le pour le modifier. » (`ARCHIVED_MESSAGE`), de même qu’un brouillon en lecture seule par un parent archivé (voir [Archivage](#archivage)).
- Un mouvement réel ne devient pas un brouillon : « Seule une prévision peut être un brouillon. » (`FORECAST_DRAFT_MESSAGE`, `assertEntriesDraftable`) ; refusé aussi à la création d’un mouvement réel en brouillon et au passage d’une prévision en brouillon à l’état réel (`updateTreasuryEntry`, erreur sous « Statut »).
- Une tâche déjà issue GitHub (sur un tableau ou sortie de son arbre avec son issue, `isGithubIssue`) ne repasse pas en brouillon, ni elle, ni par une parente mise en brouillon (ses sous-tâches actives suivraient) : « Une tâche déjà issue GitHub ne repasse pas en brouillon. » (`GITHUB_ISSUE_DRAFT_MESSAGE`, `services/github/links.ts`, `assertTasksDraftable`) : GitHub ne refait jamais un brouillon d’une issue. Voir [GitHub](#github).
- Qui écrit : le moteur (`draftElements`, `services/core/drafts.ts`) lit les éléments et décide lesquels changent ; chaque domaine écrit ses lignes (`<DOMAINE>_DRAFT_WRITES` : une `DraftWrite` par type, `prisma.<modèle>.updateMany(draftedRows(ids, draft))`, ou les `CascadeRows` des tâches et des routines, `TASK_CASCADE_ROWS`, `ROUTINE_CASCADE_ROWS`) et vérifie les siens (`DraftChecks`). `setDraft` (`services/workspaces/drafts.ts`) les assemble (`DRAFT_WRITES`, un type manquant est une erreur de typage).

## Cascades des tâches et des routines

Même mécanique que l’archivage (`cascadeState`, que `cascadeArchive` partage ; `draftTree`), avec l’indicateur `draftByCascade` :

- Mettre en brouillon une tâche (une routine) met en brouillon ses sous-tâches (sous-routines) actives (`draftByCascade` vrai) ; les archivées restent archivées.
- La rendre active rend actives celles mises en brouillon avec elle, pas celles en brouillon pour elles-mêmes, ni ce qui est en brouillon avec ces dernières (`draftedAlong`).
- Sous un parent en brouillon, une sous-tâche ou une sous-routine n’est pas rendue active seule, ni créée active, ni déplacée active sous lui (modification ou déplacement), ni restaurée : « Le parent est un brouillon : rendez-le actif d’abord. » (`DRAFT_PARENT_MESSAGE`, `assertParentAllows`, `refuseUnderDraft`). Un brouillon va sous tout parent. L’annulation (« undo ») et la synchronisation GitHub ne sont pas soumises à ce refus.
- Une tâche ou une routine en brouillon par cascade déplacée hors de son parent en brouillon (au premier niveau, ou sous un parent actif) devient brouillon pour elle-même (`draftsOffTheirParent`) ; de même quand elle remonte d’un niveau à la suppression de sa parente (`lifted` de `TASK_TREE_ROWS`, `ROUTINE_TREE_ROWS`) ou perd sa parente laissée dans un autre projet (transfert, `moveTaskTrees`) : sous un parent actif ou au premier niveau, brouillon pour elle-même ; sous un parent en brouillon, brouillon avec lui.
- Une sélection : mise en brouillon, un élément sous un autre de la sélection suit celui-ci (`topmostIds`) ; rendue active, chaque élément de la sélection l’est, du haut vers le bas (un brouillon pour lui-même sous un autre de la sélection aussi).
- Une copie d’une tâche en brouillon est un brouillon (avec ses sous-tâches copiées, `duplicateTask`) ; une routine copiée est dans l’état que demande sa création (argument `draft` de `createRoutine`), ses sous-routines copiées sont des brouillons quand leur source l’est pour elle-même, ou quand la routine sous laquelle elles sont copiées en est un (`copySubRoutines`).
- Une tâche transformée en routine, ou l’inverse, garde son état : un brouillon donne un brouillon (pour lui-même : il n’a pas de parent).

## Archivage

- Un brouillon n’est pas archivé : « Brouillon : rendez-le actif pour l’archiver. » (`DRAFT_ARCHIVED_MESSAGE`), par `setArchived` (`refuseDraftsArchived`) comme par l’archivage d’une tâche ou d’une routine (`archiveTree`) ; dans un archivage groupé (`bulkSetTasksArchived`, `bulkSetRoutinesArchived`), un brouillon de la sélection refuse le tout avant tout changement.
- Un élément archivé, en lecture seule, ne passe pas en brouillon.
- Archiver un parent (une tâche, une routine) laisse ses brouillons hors de l’archivage : ils restent des brouillons non archivés, en lecture seule par leur parent archivé comme tout sous-élément (« Élément archivé : restaurez-le pour le modifier. », `refuseArchivedTreeItem`, appelé par `findActive` et `assertNoneArchived` : modification, déplacement, changement d’une occurrence, fermeture, modifications en masse, transfert, liens entre tâches, copie, choix comme parent), et de nouveau modifiables une fois le parent restauré.
- Archiver un projet n’archive pas ses tâches : ses tâches en brouillon restent comme elles sont.

## GitHub

Une tâche d’un arbre de projets lié à un tableau GitHub peut être un brouillon ; le tableau en est le reflet exact (règles : [GitHub](github.md#brouillons)) :

- Liaison avec dépôt : une tâche en brouillon est un brouillon du tableau (sans issue), une tâche active une issue ; rendue active, son brouillon du tableau devient une issue (l’item reste) ; un brouillon créé sur GitHub arrive en tâche en brouillon, et devient active quand il est converti en issue sur GitHub.
- Liaison sans dépôt : une tâche en brouillon n’est pas sur le tableau (son brouillon du tableau est supprimé quand elle passe en brouillon) ; rendue active, elle y entre en brouillon du tableau ; un brouillon créé sur GitHub reste une tâche active.
- Rendre active une tâche dont le brouillon a été converti en issue sur GitHub se fait par la synchronisation (`activateTasksOfIssues`, `draftTree` avec `bySync`), comme toute écriture de la synchronisation, sans le refus sous un brouillon ni la lecture seule par un parent archivé.

## Où un brouillon ne compte pas : finances et achats

Les brouillons restent dans leurs listes et tableaux (prévisionnel, budgets définis, factures récurrentes, listes d’achats, listes) ; ailleurs, ils ne comptent pas :

| Brouillon | Ne compte pas dans | Refusé |
| --- | --- | --- |
| Prévision | Solde prévu et courbes du prévisionnel (`items` la garde avec `draft` vrai), rapport et graphiques des budgets, mouvements attendus des graphiques de trésorerie, totaux du prévisionnel (web), propositions de l’import d’un relevé. Voir [Prévision en brouillon](../finances/treasury.md#prévision-en-brouillon). | La réaliser : « Prévision en brouillon : rendez-la active pour la réaliser. » (`DRAFT_REALIZED_MESSAGE`) ; la mettre dans une répartition, la grouper, la copier dans une répartition ou y mettre d’autres mouvements : « Prévision en brouillon : rendez-la active pour la mettre dans une répartition. » (`DRAFT_MOVED_MESSAGE`). |
| Budget | Rapport des budgets (ses mouvements hors budget), graphiques des budgets, totaux des budgets définis (web). Voir [Budget en brouillon](../finances/treasury.md#budget-en-brouillon). | — |
| Facture récurrente | « À émettre » (`hasIssueDue`, `toIssue`), prévisionnel de trésorerie. Voir [Facture récurrente en brouillon](../finances/accounting.md#facture-récurrente-en-brouillon). | « Émettre » : « Facture récurrente en brouillon : rendez-la active pour l’émettre. » (`DRAFT_ISSUE`). |
| Liste d’achats | Livraisons de l’agenda et de « Ma journée », listes en cours de l’accueil. Ses éléments ne pèsent sur aucun autre besoin (chaque liste d’achats compte le stock pour elle seule) ni sur « Manque ». Voir [Achats](../supplies/shopping.md#brouillons). | L’acheter (éléments cochés, reçus, mis en stock), la commander, la payer : « Liste d’achats en brouillon : rendez-la active pour l’acheter, la commander ou la payer. » (`DRAFT_SHOPPING_LIST_MESSAGE`). |
| Liste | Listes à cocher faites ou refaites (une liste attachée puis mise en brouillon est laissée de côté). Voir [Listes](../supplies/lists.md#brouillons). | L’ajouter à une liste d’achats, à une commande, à une liste à cocher, à une nouvelle liste d’achats, ou l’attacher à une routine, un évènement ou une tâche : « Liste en brouillon : rendez-la active pour l’ajouter. » (`DRAFT_LIST_MESSAGE`). |

## Où une tâche ou une routine en brouillon ne compte pas

Une tâche ou une routine en brouillon reste dans les requêtes de liste (`tasks`, `routines`) et dans son tableau. Ailleurs, elle ne compte pas :

- **Agenda et « Ma journée »** : une routine en brouillon n’a aucune occurrence (`routineOccurrences`), donc ni bloc, ni moment du jour, ni moment en retard (`routineDayEntries`) ; une tâche en brouillon n’a pas de jour (`taskDaySpan`) : ni dans l’agenda, ni dans « Ma journée », ni dans la charge du jour, ni dans la pastille du menu ni dans les cartes de l’accueil. Exemple : une routine « Préparer le bilan » en brouillon n’apparaît qu’au tableau des routines.
- **Routine parente** : une sous-routine en brouillon ne fait pas de sa parente un groupe et ne compte pas dans son avancement (`routineGroupIds`, `hasSubRoutines`) : une routine dont toutes les sous-routines sont en brouillon ou archivées est une routine ordinaire : cochée, en retard, ses rappels sonnent, et ses coches d’avant sa première sous-routine se lisent de nouveau (comme quand ses sous-routines sont archivées).
- **Exceptions** : une routine en brouillon n’a pas d’occurrence à reporter (« Reporter au lendemain » compris), changer ou annuler depuis son menu ou la barre de sélection (`movableOccurrence`) ; ses exceptions se préparent dans son formulaire.
- **Coches** : une routine en brouillon ne se coche pas (pas de bouton de coche, ni dans la barre de sélection) : « Brouillon : rendez-le actif pour le cocher. » (`DRAFT_TICK_MESSAGE`, `setRoutineDone`) ; dans une coche groupée (`bulkSetRoutinesDone`), elle est laissée de côté, comme une archivée.
- **« Faisable maintenant »** : jamais (`taskDoability`, colonne « Faisable maintenant » des routines). Une tâche en brouillon bloque toujours ses dépendants : une tâche bloquée par un brouillon ouvert reste bloquée.
- **Rappels** : aucun, dans l’app (`taskRings`, `routineRings`) comme hors de l’app (`ringOutsideTheApp`).
- **Automatisations** : une tâche en brouillon ne déclenche aucune règle et n’en reçoit aucune ; une sous-tâche en brouillon ne compte pas dans « Sous-tâches toutes fermées ». Passer en brouillon ou rendre active (`setDraft`) ne déclenche aucune règle : une tâche rendue active n’est pas « créée ».
- **Avancement** : les sous-tâches en brouillon ne comptent pas dans l’avancement d’une tâche (colonne « Avancement », panneau, export), ni les tâches en brouillon dans celui d’un jalon ou d’un sprint.
- **Tableaux de bord** : aucune tâche en brouillon dans les graphiques.
- **Totaux** : le pied du tableau et les pieds de groupe des tâches et des routines n’additionnent pas les brouillons (option `uncounted` de `useDataView`), à l’écran comme à l’export ; le nombre de lignes d’un groupe les compte (elles y sont affichées).
- **Filtres enregistrés** : ils ne comptent rien ; un brouillon reste dans les lignes que filtre une vue de son tableau.

## À l’écran

Les mêmes briques pour les sept sortes (code : [Actions](../../web/components/actions.md#brouillons-draftbuttontsx-draft-entriestsx)) :

- **Bouton d’état** « Brouillon » / « Actif » (« Active ») dans l’en-tête du panneau ou de la page de l’élément (`DraftButton`) : un crayon gris pour un brouillon, une coche bleue pour un élément actif (un état neutre) ; son nom est l’état actuel, son infobulle dit ce que fait un clic : « Rendre actif » (« Rendre active ») ou « Mettre en brouillon ». Un clic change l’état aussitôt, avec un toast « Tâche « Bilan » mise en brouillon. » et « Annuler » ; un refus de l’API s’affiche en toast d’erreur (« Une tâche déjà issue GitHub ne repasse pas en brouillon. », « Le parent est un brouillon : rendez-le actif d’abord. »). Désactivé sur un élément archivé, ou en lecture seule par un parent archivé (une tâche, une routine). Une prévision seulement : pas de bouton sur un mouvement réel. Où : le panneau d’une tâche, d’une routine, d’une prévision, d’un budget, d’une facture récurrente ; la page d’une liste d’achats, d’une liste.
- **Badge** « Brouillon » après le libellé d’un brouillon (`DraftBadge`), dans son tableau (tâches, routines, prévisionnel, budgets définis après le mois, factures récurrentes, listes d’achats, listes) et dans les liens vers une tâche (sous-tâches, « Dépend de », tâches d’une liste d’achats).
- **Filtre** « Brouillon » / « Actif » : la colonne « Brouillon » de chaque tableau (`draftColumn`, masquée par défaut), qui filtre et groupe ; les brouillons sont affichés par défaut, aucune vue ne les écarte.
- **« Nouveau brouillon »** : une entrée du menu du bouton « Nouveau … » (sa flèche) ; « Nouveau … » crée l’élément actif, « Nouveau brouillon » ouvre le même formulaire, l’élément créé en brouillon (titre « Nouvelle tâche en brouillon »…, `draftTitle`). Sur la trésorerie, « Nouvelle prévision en brouillon » (seule une prévision peut l’être) ; une facture récurrente : « Rendre récurrente en brouillon », entrée du menu de « Rendre récurrente » d’une facture. Une sous-tâche ou une sous-routine créée sous une parente en brouillon est créée en brouillon.
- **Sélection** : « Mettre en brouillon » / « Rendre actif » dans la barre de sélection des sept tableaux : en brouillon sauf si toutes les lignes cochées le sont, alors actives ; les lignes archivées cochées sont laissées de côté (en lecture seule) ; seules celles dont l’état change sont envoyées, et « Annuler » remet celles-là ; le toast compte celles qui ont changé.
- **Archivage** : « Archiver » est désactivé sur un brouillon, « Rendez-le actif pour l’archiver. » en infobulle (« Rendez-la active… », « Rendez-les actifs pour les archiver. » sur une sélection qui en compte un).
- **Copie** : la copie d’un brouillon (« Dupliquer ») est un brouillon : tâches, routines, prévisions, budgets.
- **Actions refusées, non proposées** : une prévision en brouillon n’a ni « Réaliser » (son action principale devient « Modifier la prévision ») ni « Mettre dans une répartition… », et n’est jamais proposée comme le mouvement qui en prend d’autres dans sa répartition (`linkCandidates`) ; une prévision en brouillon ne peut pas être passée à « Réel » dans son formulaire (option désactivée) ; une liste d’achats en brouillon n’a pas de « Mode collecte » (désactivé : « Liste d’achats en brouillon : rendez-la active pour l’acheter, la commander ou la payer. ») ; une liste en brouillon n’a pas « Ajouter à une liste d’achats… » (désactivé : « Liste en brouillon : rendez-la active pour l’ajouter. »).
