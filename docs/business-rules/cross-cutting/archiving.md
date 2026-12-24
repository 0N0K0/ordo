# Archivage

Règles communes d'archivage et de restauration : ce qui peut être archivé, ce qu'implique l'état archivé (lecture seule), les cascades et le choix de valeurs archivées dans les formulaires. Sources : `apps/api/src/services/core/archive.ts`, `apps/api/src/services/workspaces/archive.ts`, `apps/api/src/graphql/modules/archive.ts`, `apps/api/src/services/projects/clients.ts`, `apps/api/src/services/projects/projects.ts`, `apps/api/src/services/tasks/tasks.ts`, `apps/api/src/services/routines/routines.ts`, `apps/api/src/services/people/contributor-links.ts` (`linkedPeople`, `assertPeopleArchivable`).

Voir aussi : [Brouillons](drafts.md) (un brouillon n’est pas archivé, archiver un parent laisse ses brouillons), [Erreurs](errors.md), [Nommage](naming.md), [tables](../../shared/cross-cutting/tables.md) (option « archivés » des vues).

## Principe

- Un élément archivé porte une date `archivedAt` (non nulle). Il est **masqué par défaut** dans les listes et **en lecture seule** : champ GraphQL `archived` (« Archived: hidden by default, read only. »).
- Une vue d'un tableau peut demander aussi les archivés (`includeArchived`).
- Archiver et restaurer passent seulement par l'action d'archivage (`setArchived` ou la mutation propre du domaine), jamais par un champ d'un formulaire d'enregistrement.
- Écran (interrupteur « Afficher les archivés », « Archiver » / « Restaurer » dans le menu « … ») : voir [Règles d’expérience utilisateur](../../ux.md#annuler-plutôt-que-confirmer).
- Archiver ne supprime rien ; restaurer remet `archivedAt` à `null`.

## Mutation générique `setArchived`

`setArchived(kind, ids, archived)` archive ou restaure plusieurs éléments d'un même type en une fois.

- Tous les ids doivent exister (« Élément introuvable. ») ; un id répété compte une fois.
- Archiver garde la date des éléments déjà archivés (seuls les actifs reçoivent la date du jour).
- Types concernés (`ARCHIVABLE`) : les éléments principaux `MILESTONE`, `SPRINT`, `DASHBOARD`, `CALENDAR_EVENT`, `WORK_SCHEDULE`, `ACCOUNTING_DOCUMENT`, `RECURRING_INVOICE`, `IMPORTED_DOCUMENT`, `TREASURY_ENTRY`, `TREASURY_BUDGET`, `TREASURY_RELATION`, `SHOPPING_LIST`, `SHOPPING_ORDER` (une commande sans liste : celle d'une liste suit sa liste, « Une commande d’une liste d’achats suit sa liste : archivez la liste d’achats. »), `SHOPPING_PRODUCT`, `LIST`, `CONTRIBUTOR`, `CLIENT_CONTACT`, `MAIL_ACCOUNT`, `CATALOG_ITEM`, et toutes les listes de réglages (`SETTINGS_LISTS`) : `CATEGORY` (les [catégories](categories.md), toutes fonctionnalités), `PROJECT_STATUS`, `TASK_STATUS`, `TASK_PRIORITY`, `TASK_TYPE`, `DOCUMENT_STATUS`, `SHOPPING_STORE`, `SHOPPING_UNIT`, `SHOPPING_STORAGE`, `MAIL_LABEL`, `CALENDAR`, `SCHEDULE_TYPE`, `TREASURY_ACCOUNT`, `TREASURY_PAYMENT_METHOD`, `TREASURY_COUNTERPARTY`, `STOCK_LOCATION`, `SAVED_COUNTDOWN`, `TASK_AUTOMATION`, `PLACE`. Un contexte de trésorerie n’a pas d’archivage propre : c’est celui de son type d’éphémérides (`SCHEDULE_TYPE`).
- Un élément en lecture seule par son parent archivé n’est ni archivé ni restauré (« Élément archivé : restaurez-le pour le modifier. », `LOCKED_BY` vérifié par `assertParentsActive` sur les éléments dont l’état change) : un évènement d’un calendrier archivé (`CALENDAR_EVENT`), un tableau de bord, un jalon ou un sprint d’un projet archivé (`DASHBOARD`, `MILESTONE`, `SPRINT`).
- Les personnes vont avec ce à quoi elles sont liées (`along`, `linkedPeople`) : archiver ou restaurer un contributeur (`CONTRIBUTOR`) archive ou restaure aussi sa relation ou son contact ; une relation (`TREASURY_RELATION`) ou un contact (`CLIENT_CONTACT`), son contributeur. « Moi » n'est pas archivé, un contact d'un client archivé n'est pas restauré. Voir [Personnes liées](#personnes-liées).
- `confirmLoss` : archiver ou restaurer un créneau (`WORK_SCHEDULE`), un type de créneau (`SCHEDULE_TYPE`), un contributeur (`CONTRIBUTOR`), une relation (`TREASURY_RELATION`) ou un contact (`CLIENT_CONTACT`, par son contributeur) change ce que donnent les conditions de créneaux (un archivé n'y compte plus) : les occurrences de routines qui disparaissent perdent leurs commentaires, listes à cocher et liens avec des évènements une fois confirmé, sinon `CONFIRMATION_REQUIRED` et rien ne change (`archiveEdit`, `settleScheduleChange`, vérifié sur les seuls éléments dont l'état change, personnes liées comprises, après l'existence ; une seule confirmation pour le tout). Voir [Routines](../activities/routines.md#créneaux-de-lagenda-conditionwindows-windowsallowed).
- `writes` : écritures enregistrées dans la même transaction que l'archivage, d'après les éléments dont l'état change : archiver un calendrier (`CALENDAR`) ou un type de créneau (`SCHEDULE_TYPE`) supprime les abonnements des autres espaces à lui (`archivedUnsubscribed`), définitivement (le restaurer ne les rend pas). Les abonnements d’un type partent avec leurs propres réglages (couleur, affichage, « Indisponible ici ») : restaurer le type ne les rend pas, l’autre espace s’abonne de nouveau et les règle de nouveau ; entre-temps, ces horaires ne bloquent plus ses tâches, ses routines ni ses rappels, et aucune occurrence n’est perdue par là. Le web relit le nombre d’abonnements sur le serveur juste avant de décider (`subscriberCount`, un abonnement pris entre-temps compte), puis confirme d’abord un tel archivage quand des abonnements existent (confirmation destructive).
- Les **clients**, **projets**, **tâches** et **routines** ont leurs propres mutations, à cause de leurs cascades.
- Un brouillon n’est pas archivé : « Brouillon : rendez-le actif pour l’archiver. » (`refuseDraftsArchived`, voir [Brouillons](drafts.md#archivage)).
- Qui écrit : le moteur (`archiveElements`, `services/core/archive.ts`) lit les éléments, décide lesquels changent et quand (existence, personnes liées, parents archivés, `settle`, transaction) ; chaque domaine écrit ses lignes (`<DOMAINE>_ARCHIVE_WRITES` : une `ArchiveWrite` par type, `prisma.<modèle>.updateMany(archivedRows(ids, archivedAt))`, ou `archivedOnTheirOwn` pour les contributeurs et les contacts, qui remet aussi `archivedByCascade` à faux : archivés ou restaurés ici, ils le sont pour eux-mêmes ; plusieurs requêtes passées dans l’ordre, dans la même transaction : les catégories verrouillées d’abord, `categoriesLock`, dans l’ordre des autres changements de l’arbre ; un archivage en cascade d’un autre type vers des catégories, s’il en vient un, devra verrouiller les catégories avant d’écrire ses propres lignes, sinon deux écritures peuvent s’attendre l’une l’autre). `setArchived` (`services/workspaces/archive.ts`) assemble ces écritures (`ARCHIVE_WRITES`, un type manquant est une erreur de typage) et appelle le moteur. De même, l’archivage en cascade (`cascadeArchive`, `archiveTree`) reçoit l’écriture des lignes de son domaine (`CascadeRows` : `PROJECT_CASCADE_ROWS`, `TASK_CASCADE_ROWS`, `ROUTINE_CASCADE_ROWS`) ; `cascadeArchive` passe par `cascadeState`, la cascade d’un état (`TreeState` : archivé, brouillon), que les [brouillons](drafts.md#cascades-des-tâches-et-des-routines) partagent.

## Lecture seule

Toute modification d'un élément archivé, ou d'un sous-élément d'un élément archivé, est refusée en `BAD_USER_INPUT` : « Élément archivé : restaurez-le pour le modifier. » (`ARCHIVED_MESSAGE`), le seul message d'archivé, rattaché au champ refusé (sauf pour un élément archivé d'un autre espace, qui ne se restaure pas d'ici : voir [Erreurs](errors.md#messages)).

- `findActive(model, id, what)` : charge l'élément (« X introuvable. ») puis refuse s'il est archivé, ou s’il est un brouillon sous un parent archivé (`refuseArchivedTreeItem`, voir [Brouillons](drafts.md#archivage)).
- `refuseArchived(record, field?, named?)` : refuse un élément déjà chargé ; `named` nomme l’élément avant le message quand ce n’est pas celui sur lequel l’utilisateur agit (une sous-catégorie atteinte par une [fusion](categories.md#fusion) : « Catégorie « Nourriture › Fruits » : Élément archivé… », `archivedError(field?, named?)`).
- `refuseForeignArchived(record, what)` : refuse un élément archivé d'un autre espace déjà chargé, avec son message propre (`FOREIGN_ARCHIVED_MESSAGES` : « Ce calendrier est archivé. », « Ce type est archivé. ») ; voir [Erreurs](errors.md#messages).
- `assertActive(model, id, what, options)` : existence et non-archivage en une requête.
- `assertParentsActive(model, ids, parent, options)` : refuse des éléments en lecture seule par leur parent archivé (relation `parent` : un évènement dans son calendrier, un jalon ou un sprint dans son projet), ceux de `keep` acceptés ; un élément absent n’est pas vérifié.
- La couleur et l'image d'un élément de réglages archivé ne changent pas (`setSettingsItemLook`).
- Les listes à cocher d'une routine, d'un évènement ou d'une tâche archivés (voir [Listes](../supplies/lists.md#listes-à-cocher)), et leurs listes rattachées.
- Les listes de libellés (`createLabelService`, dont la modification ne change que les champs envoyés : `presentFields`, aucune valeur par défaut ajoutée pour un champ omis ; un `null` laisse un champ inchangé, sauf pour un champ facultatif déclaré `clearable`, qu’il vide : la sonnerie d’un minuteur enregistré, la condition d’une automatisation des tâches ; `stored` donne la valeur à enregistrer, une colonne JSON vidée par exemple) et les arbres de réglages (`treeListService`) refusent la modification d'un élément archivé ; un élément archivé ne reçoit pas de nouvel enfant (ceux déjà présents restent).
- Commentaires : on ne commente pas, ne modifie pas et ne supprime pas un commentaire d'un élément archivé, ni d'un élément contenu dans un élément archivé (élément de liste dans une liste archivée, élément de liste d’achats dans une liste d’achats archivée, élément d’une commande sans liste d’achats archivée) (`apps/api/src/services/core/comments.ts`).
- Les sous-éléments verrouillés par leur parent : périodes d'un contexte de trésorerie archivé (ni ajout, ni modification, ni suppression).
- La lecture seule vaut pour les utilisateurs. La synchronisation GitHub n'y est pas soumise : une tâche archivée liée à un item reste synchronisée dans les deux sens (champs, état, parent, liens « bloquée par » et « relative à », commentaires, parent archivé accepté) ; l'archivage d'une tâche et celui de son item sur le tableau se suivent dans les deux sens (cascades habituelles) ; une tâche dont l'item quitte le tableau est archivée par elle, avec un commentaire (voir [GitHub](github.md#étapes)).
- Les mails n'y sont pas soumis non plus : un projet archivé reçoit encore les copies ajoutées sans l'utilisateur, celles du suivi des conversations (une réponse à un mail qu'il garde) et celles d'un mail envoyé dans une conversation qu'il garde, pour que la conversation reste entière à sa restauration ; seul le projet choisi à l'écriture d'un mail est refusé archivé (voir [Mails](../resources/mail.md#liaison-aux-projets)). L'utilisateur, lui, n'y rattache ni n'y détache aucun mail, n'en commente aucun et n'écrit aucun mail depuis lui ; les actions sur un mail dans sa boîte (supprimer, lu / non lu, « traité », drapeaux, spam) restent permises depuis son onglet « Mails », le mail appartenant à la boîte, pas au projet.
- Un contact archivé n'est pas modifié (il reste supprimable) ; un contact d'un client archivé n'est ni modifié ni supprimé.
- Le favori d’un projet ou d’un client archivé ne change pas (ni ajouté, ni retiré).
- Les sous-éléments d’un projet archivé : ses ressources, ses tableaux de bord et leurs graphiques (ni renommés, déplacés, archivés, restaurés ou supprimés ; aucun graphique créé, modifié, dupliqué, transféré ou supprimé), ses jalons et ses sprints (ni créés, modifiés, déplacés, archivés, restaurés ni supprimés).
- Un produit archivé : ni modifié, « Manquant », réglé pour le stock, ajouté à une liste d’achats ou à une liste, nouvellement choisi pour un élément de liste, ni commenté ; son stock est en lecture seule (ni mise en stock, déplacement ou date d'un lot, mouvement, achat ni consommation) ; il reste supprimable (`activeProducts`, `assertProductsActive`, voir [Achats](../supplies/shopping.md)).
- Une liste d’achats archivée : rien de ses éléments n’entre dans le stock par « Ajouter au stock » (voir [Stock](../supplies/stock.md)).

## Valeur archivée choisie dans un formulaire

Une valeur archivée ne peut plus être **nouvellement** choisie, mais les valeurs déjà présentes restent valides.

- `assertNotArchived(target, id, { keep, field })`, `assertNoneArchived(target, ids, { keep, field })`, `activeIds(model, ids, what, { keep, field, missingField })` : les ids de `keep` (valeurs actuelles du champ) sont acceptés même archivés ; l'erreur est rattachée à `field`. Pour les tâches et les routines, `assertNoneArchived` refuse aussi un brouillon en lecture seule par une parente archivée (`refuseArchivedTreeItem`, voir [Brouillons](drafts.md#archivage)).
- S'applique partout : catégories (de même pour une catégorie non utilisable pour la fonctionnalité, voir [Catégories](categories.md)), statuts, priorités, types, calendriers, créneaux, contributeurs (assignés, bénéficiaires), relations, contacts (documents, lien d'un contributeur), projets et clients archivés, routines préalables, parents d'arbre, etc.
- Annuler une action (« undo ») qui rend des valeurs anciennes accepte les valeurs archivées (paramètre `restoring` de certains services, ex. routines).

## Cascades

Les projets, tâches, routines, contacts et contributeurs utilisent un indicateur `archivedByCascade` pour distinguer un élément archivé avec son parent (ou son client) d'un élément archivé seul ; archivé ou restauré seul, il le perd.

### Client

- Archiver un client archive, dans la même transaction, ses projets actifs, ses contacts actifs et les contributeurs actifs liés à ses contacts (`archivedByCascade = true`).
- Restaurer un client restaure les projets, les contacts et les contributeurs archivés avec lui, pas ceux archivés seuls.
- Tant que le client est archivé, ses contacts ne sont pas restaurés seuls, ni par leur contributeur : « Restaurez d’abord le client. » (`BAD_USER_INPUT`, `assertPeopleArchivable`).
- Aucune confirmation de perte : un contributeur lié à un contact n'a pas d'anniversaire, aucune condition de créneaux ne change.
- Supprimer un client : les contributeurs de ses contacts archivés avec lui restent archivés, seuls (et sans lien).

### Personnes liées

- Un contributeur et ce à quoi il est lié (sa relation ou son contact, voir [Lien d'un contributeur](people.md#lien-dun-contributeur)) sont archivés et restaurés ensemble, dans les deux sens : archiver ou restaurer l'un archive ou restaure l'autre, dans la même transaction.
- Un membre est son propre contributeur (une seule ligne) : rien d'autre ne le suit. « Moi » est toujours membre : aucune relation ni aucun contact ne lui est lié.
- « Moi » n'est jamais archivé : « Vous ne pouvez pas vous archiver. » (`BAD_USER_INPUT`), vérifié sur tous les éléments dont l'état change, personnes liées comprises (`assertPeopleArchivable`) ; l'archivage d'un client n'emporte jamais « Moi » (`userId` exclu de la cascade).
- Un client n'est pas une personne : archiver un contact ou son contributeur n'archive pas le client ; restaurer un contact (ou son contributeur) d'un client archivé est refusé : « Restaurez d’abord le client. ».
- Ces refus sont vérifiés avant la confirmation de perte : refusé, rien ne change.

### Projet

- Archiver un projet archive tous ses sous-projets actifs (cascade).
- Restaurer un projet restaure ses sous-projets archivés avec lui, ainsi que ses ancêtres archivés **seuls** : les autres sous-projets de ces ancêtres, archivés avec eux, restent alors archivés « par eux-mêmes » (`archivedByCascade` remis à faux).
- Restaurer un projet dont le client est archivé restaure aussi le client (seul) ; les autres projets archivés avec ce client restent archivés par eux-mêmes.

### Tâche

- Même mécanique que les projets (`archiveTree`, sur `cascadeArchive`) : sous-tâches actives archivées avec la tâche, restauration des sous-tâches archivées avec elle et des ancêtres archivés seuls. Ses sous-tâches en brouillon restent hors de l’archivage, en lecture seule par elle ; une tâche en brouillon n’est pas archivée, une tâche restaurée sous un brouillon est refusée (voir [Brouillons](drafts.md#archivage)).

### Routine

- Archivage groupé `bulkSetRoutinesArchived(ids, archived)` : chaque id doit exister, un id répété compte une fois, la date des déjà archivées est gardée.
- Même mécanique que les tâches (`archiveTree`) : archiver une routine archive ses sous-routines actives, la restaurer restaure celles archivées avec elle et ses parentes archivées seules. Une routine sélectionnée sous une autre sélectionnée suit celle-ci (`topmostIds`).
- Une routine archivée n'a plus d'occurrence due ni à venir ; ses occurrences ouvertes avant le jour de l'archivage restent, archivées, en lecture seule, même dues ce jour-là ou après (aucune qui s'ouvre à partir de ce jour) ; la restaurer lui rend toutes ses occurrences (`archivedOn`). Archivée parce qu'une suppression « celle-ci et les suivantes » ne lui laisse rien, elle l'est avec ses sous-routines.

### Évènement

- `setArchived(CALENDAR_EVENT)` archive toute la série ; comme pour une routine, seules ses occurrences commencées avant le jour de l'archivage restent, archivées, même finies ce jour-là ou après ; aucune qui commence ensuite. Restauré, il retrouve toutes ses occurrences.
- Les modifications groupées sont refusées si la sélection contient une routine archivée.

## Effets de l'archivage ailleurs

- Factures et acomptes encore dus (d’Ordo ou importés) : l’archivage est refusé (« Facture non réglée : elle ne peut pas être archivée. ») ; archivés, ils ne pourraient plus recevoir leur paiement (voir [Facturation](../finances/accounting.md#archivage)).
- Factures récurrentes archivées : n'ont rien à émettre ; l'archivage est refusé tant qu'une récurrente de la sélection a des factures à émettre (« Émettez ou annulez d’abord les factures à émettre. ») ; à la restauration, elles repartent d'aujourd'hui, sans rattraper les dates tombées pendant l'archivage (voir [Comptabilité](../finances/accounting.md#factures-récurrentes)).
- Boîtes mail archivées : leurs envois programmés attendent la restauration ; le suivi des conversations les ignore.
- Calendriers archivés : jamais affichés ni proposés dans un autre espace ; leurs abonnements sont supprimés à l'archivage, pour de bon (voir [Règles de l’agenda](../activities/calendar.md#abonnements-aux-calendriers-dautres-espaces)).
- Types de créneaux archivés : de même, plus proposés à l’abonnement dans un autre espace, leurs abonnements supprimés à l’archivage, pour de bon (voir [Règles de l’agenda](../activities/calendar.md#abonnements-aux-types-de-créneaux-dautres-espaces)).
- Contributeurs archivés : ne sont plus rattachés automatiquement aux projets de leurs tâches.
- `firstActive(model, where)` : premier élément actif d'une liste dans son ordre manuel, sinon le premier archivé (ex. agenda par défaut).

## Archiver ou supprimer

La suppression est distincte : elle est définitive et suit les règles de suppression de chaque domaine (voir les pages métier) et les cascades de la base (voir [Ordre](ordering.md) pour les arbres et les pages de domaine). Écran (confirmation destructive) : voir [Règles d’expérience utilisateur](../../ux.md#annuler-plutôt-que-confirmer).

- Un élément archivé **reste supprimable** : la suppression n'est pas une modification (tableaux de bord, évènements, mouvements de trésorerie, listes d’achats, produits, listes, jalons, sprints, etc.). Les règles de suppression propres au domaine s'appliquent toujours (un document définitif ne se supprime jamais, un compte qui a des mouvements non plus…).
- Un **sous-élément** d'un élément archivé, lui, ne se supprime pas : c'est une modification de l'élément archivé (élément d'une liste d’achats archivée, élément d'une liste archivée, ressource, tableau de bord, jalon ou sprint d'un projet archivé, graphique d'un tableau archivé, brouillon d'une boîte archivée, élément d'une liste à cocher d'un propriétaire archivé, contact d'un client archivé…).

### Filtres enregistrés

Les filtres enregistrés gardent les identifiants des valeurs choisies dans leur JSON : vues des tableaux et de l’agenda (`TaskView.config`), graphiques (`DashboardChart.config`), réglages de « Ma journée » (`UserWorkspaceSettings.myDay` : calendriers et créneaux masqués, filtres), dossiers de recherche de mails (`MailSearch.criteria` : `accountIds`, `labelIds`).

- **Élément supprimé** : son identifiant est retiré de ces JSON de l’espace, dans la transaction de la suppression (`forgetFilterValues`, `deletingFilterValues`, `services/workspaces/saved-filters.ts`) : retiré d’une liste, ou le champ qui le porte retiré (sa valeur par défaut s’applique alors), qu’il y soit seul ou dans une clé mêlant les sortes (« r:<id> », « birthday:relation:<id> »). Un texte qui le contient sans être lui (un mot cherché) reste : les identifiants sont des textes aléatoires uniques (cuid), qu’un texte tapé n’égale jamais.
- **Filtre devenu vide** : une condition dont toutes les valeurs sont retirées reste, sans valeur ; elle ne filtre plus, comme une condition vidée à la main (un compte vidé d’un graphique : tous les comptes ; une boîte vidée d’un dossier de recherche : toutes les boîtes). Chaque domaine garde lisible ce qu’il réécrit : un dossier de recherche dans un dossier d’une boîte supprimée cherche dans les boîtes de réception, ses autres critères gardés ; un graphique qui ne se validerait plus sans son sprint (burndown) ou sans sa catégorie détaillée (« Détail d’une catégorie ») les garde, et ne dessine rien pour eux, plutôt que d’être relu avec la configuration par défaut de sa section.
- **Suppressions concernées** : statuts, priorités et types des tâches, statuts des projets et des documents, sprints (supprimés ou fusionnés), jalons, projets (avec leurs sous-projets, jalons et sprints), clients (avec leurs projets s’ils partent avec lui), contributeurs, relations (avec leurs budgets), catégories, calendriers, créneaux, types de créneaux (avec leurs contextes du budget et les budgets de ces contextes), boîtes mail et drapeaux, comptes, moyens de paiement, tiers et budgets de la trésorerie (les budgets supprimés avec leur seule catégorie compris), magasins, modes de conservation, unités, produits, lieux (avec leurs zones), emplacements du stock, listes et listes d’achats, tâches et routines (transformées l’une en l’autre comprises). La fusion d’une catégorie remplace son identifiant par celui de la catégorie gardée, par la même réécriture (`replaceFilterIds`, [Catégories](categories.md#fusion)).
- **Relation transformée en membre** (`relationToMember`) : son identifiant est remplacé par celui de son contributeur, dans la forme de chaque colonne de personnes (`memberFilterValue`, `PEOPLE_FILTER_FIELDS` de `@ordo/shared`) : « m:<id> » pour « Pour qui » d’une ligne ou d’un budget et les personnes d’un achat, « c:<id> » pour les bénéficiaires, l’identifiant seul pour les assignés ; une colonne qui ne tient pas de membre le perd. Une référence à son anniversaire devient celle de l’anniversaire du contributeur.
- Les filtres enregistrés des autres espaces ne changent pas (un calendrier d’un autre espace masqué dans une vue y reste cité après sa suppression), sauf pour les lignes de ces espaces que la suppression ou le changement retire elles-mêmes : les contextes du budget d’un type de créneau supprimé, ou qui n’est plus partagé (ou plus un contexte), et les budgets de ces contextes, sont retirés des filtres de leur espace (`deleteKindWithContexts`, `syncKindContexts`, `services/treasury/treasury-contexts.ts`).
- Les réécritures d’un espace (suppressions, relation transformée en membre, fusion de catégories) passent l’une après l’autre (verrou `LOCKS.savedFilters`, `lockSavedFilters`, pris avant une suppression qui supprime elle-même des lignes de filtres, comme un projet et ses vues) ; les lignes de ces JSON sont relues verrouillées (`FOR UPDATE`, dans l’ordre de leurs identifiants : `lockedFilterRows`, `services/core/saved-filters.ts`) jusqu’à la fin de la transaction ; chacune écrit les lignes par le domaine de leur table (`SavedFilterRows` : sa table, sa colonne, son écriture), et seulement celles dont le JSON tient l’un des identifiants concernés (`holdsAnyId` de `services/core/json.ts` : le JSON parcouru une fois, chaque texte et chacun de ses mots cherchés dans l’ensemble des identifiants). Un enregistrement fait au même moment attend : les réglages de « Ma journée » et un dossier de recherche sont relus verrouillés à leur enregistrement, qui garde donc les deux changements ; une vue ou un graphique écrit la configuration envoyée par la page (une page restée ouverte qui renvoie ensuite tout son filtre peut y remettre l’identifiant, sans effet).
- Les identifiants d’éléments supprimés avant cette règle restent dans les filtres où ils étaient (aucune migration ne les retire : reconnaître un identifiant orphelin demande de chercher chaque texte dans toutes les tables qu’un filtre peut citer, et la forme d’un membre dépend de la colonne).
