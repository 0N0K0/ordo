# Écarts relevés

Écarts entre le code, l’interface et la documentation, relevés en écrivant la documentation de référence. Les pages de référence décrivent le comportement actuel sans le juger ; cette page liste ce qui semble incohérent, incomplet ou à confirmer. Chaque point renvoie à la page qui décrit le comportement.

## Incohérences entre le web et l’API

- **Page d'une ancienne version dans la bibliothèque de documents :** ses formulaires affichent le refus « Cette page date d’avant une mise à jour : rechargez-la. » sous leurs champs, sans le toast commun ni son bouton « Recharger » (`formFailureMessage` non utilisé : la bibliothèque sera réécrite). Voir [Erreurs](business-rules/cross-cutting/errors.md#page-dune-ancienne-version).
- **Règlement depuis un document :** `recordPayment` (`services/accounting/document-tracking.ts`) crée le mouvement sans les refus de `createEntry` (`assertNoNewArchived`, `services/treasury/treasury.ts`) : catégories réglées archivées acceptées, projet et client archivés du document recopiés. Règles : [Trésorerie](business-rules/finances/treasury.md).
- **Moyen de paiement archivé proposé :** le formulaire de paiement filtre les moyens par sens seulement et peut présélectionner par nom un moyen archivé (`features/accounting/components/PaymentForm.tsx`), que l’API refuse ensuite (`services/accounting/document-tracking.ts`).
- **Factures récurrentes hebdomadaires :** « pas d’hebdomadaire » n’est tenu que par le formulaire (`RecurringForm.tsx`, `weekly={false}`) ; `recurringInvoiceSchema` accepte toute répétition (`packages/shared/src/accounting/accounting-documents.ts`, `services/accounting/recurring-invoices.ts`).
- **Référence archivée :** sur un produit d’une référence archivée, l’API accepte « Manquant » (`services/shopping/shopping.ts`), le déplacement, les réglages de stock (`services/shopping/stock.ts`, `setProductStock`), l’ajout à une liste ou à une fiche (`services/shopping/sheets.ts`) et les commentaires (`services/core/comments.ts`) ; seul `updateProduct` refuse. Le web met la référence en lecture seule (`features/shopping/components/BaseList.tsx`). Règles : [Achats](business-rules/supplies/shopping.md).
- **« Ajouter au stock » depuis une liste archivée :** proposé sur un élément et sur une sélection (`features/shopping/pages/ShoppingListPage.tsx`), accepté par l’API sans regarder l’archivage de la liste (`services/shopping/stock.ts`). Règles : [Stock](business-rules/supplies/stock.md), [Achats](business-rules/supplies/shopping.md) (« Archivé = lecture seule »).
- **Multiplicateur d’une fiche :** 0,25 au moins à l’écran (`features/sheets/components/MultiplierInput.tsx`), tout nombre positif pour l’API (`sheetMultiplierSchema`, `packages/shared/src/shopping/sheets.ts`).
- **Tableaux de bord d’un projet archivé :** l’API refuse d’y créer un tableau mais accepte de le renommer, le déplacer et d’en créer, modifier, dupliquer, transférer ou supprimer les graphiques (`services/dashboards/dashboards.ts`) ; le web ne verrouille rien (`ProjectPage.tsx` ne passe pas l’archivage à `DashboardBoard`, « Nouveau tableau de bord » actif puis refusé). Les ressources du projet, elles, refusent tout (`services/projects/project-resources.ts`). Règles : [Archivage](business-rules/cross-cutting/archiving.md).
- **Graphiques :** le schéma accepte un sprint, des clients, des statuts ou des boîtes inconnus ou archivés, rien n’est vérifié par le service (`services/dashboards/dashboards.ts`, `packages/shared/src/dashboards/dashboards.ts`) ; la source « Facturation » est acceptée dans un espace personnel (pas de `requirePro`), seul le web la masque. Règles : [Tableaux de bord](features/resources/dashboards.md).
- **Favori d’un projet ou d’un client archivé :** le web masque l’étoile (`EntityHeader.tsx`, `EntityMenu.tsx` ; [Projets](features/cross-cutting/projects.md) « ni favori »), l’API l’accepte (`setProjectFavorite`, `services/projects/projects.ts` ; `setClientFavorite`, `services/projects/clients.ts`), et les règles métier le donnent comme voulu ([Projets](business-rules/cross-cutting/projects.md)).
- **Jalon ou sprint d’un projet archivé :** sa suppression est acceptée (`deleteMilestone`, `services/tasks/milestones.ts` ; `deleteSprint`, `services/tasks/sprints.ts`) et le retire aux tâches archivées, alors que sa création, sa modification et son déplacement sont refusés. Règles : [Archivage](business-rules/cross-cutting/archiving.md) (un sous-élément d’un élément archivé ne se supprime pas).
- **Tâche d’une alarme :** `parseAlarm` accepte une tâche archivée nouvellement choisie et une tâche hors de l’arborescence du projet de l’alarme (`assertExists` sans `keep`, `services/tasks/alarms.ts`). Règles : [Archivage](business-rules/cross-cutting/archiving.md), [Alarmes](business-rules/activities/alarms.md).
- **« Dupliquer » un évènement :** recréé depuis le web (`use-event-menu.tsx`, `duplicateRowsAction` puis `createCalendarEvent`, sans `copyOf`) : l’API ne peut pas refuser la copie d’un évènement archivé, et ses minuteurs enregistrés sont recopiés par une seconde mutation, hors de la même transaction. Une tâche se copie dans l’API (`duplicateTask`), une routine aussi (`createRoutine(input, copyOf)`).
- **Espace professionnel passé en personnel :** `updateWorkspace` ne compte que les clients, documents et documents importés (`services/workspaces/workspaces.ts`) : un espace qui a des articles du catalogue ou une fiche société devient personnel, ces données restent, cachées, dans un espace qui les refuse (`requirePro`, `services/accounting/catalog.ts`, `company.ts`). Règles : [Espaces et accès](business-rules/cross-cutting/workspaces-and-access.md).

## Valeur égale à celle du parent

- **Chemins sans la règle « valeur égale à celle du parent = héritée »** : la copie d’une tâche (`duplicateTask`, `apps/api/src/services/tasks/tasks.ts` : les copies gardent la liste des champs hérités de leur source), la synchronisation GitHub (`apps/api/src/services/github/sync.ts`, écritures directes), l’import de tâches (`services/tasks/task-import.ts`, par `createTask` : appliquée) et les transformations tâche ↔ routine (`services/routines/conversion.ts`) n’appellent pas `inheritEqualTaskValues` / `inheritEqualRoutineValues` ; une sous-tâche dont seules les sous-tâches changent d’héritage n’est pas renvoyée à jour dans la réponse de sa modification (le cache web des sous-tâches attend une relecture). Voir [Tâches](business-rules/activities/tasks.md#héritage).

## Routines changées ensemble

- **Sous-routines à projet propre comptées comme déplacées :** quand le projet d’une routine change, ses sous-routines qui en héritent le suivent en gardant leurs liens avec toutes les routines de son arborescence de parentes (`followInheritedProject`, `subtreeIds`), y compris les sous-routines qui ont leur propre projet et ne bougent pas : un lien d’une sous-routine qui suit vers l’une d’elles, d’une autre arborescence de projets, n’est pas coupé (`apps/api/src/services/routines/routines.ts`). Voir [Routines](business-rules/activities/routines.md#héritage).

## Formulaires de données hors de la disposition commune

Règle : tout formulaire de données suit `DetailLayout` (en-tête, contenu principal, côté en groupes titrés), voir [Application web](web/app.md#formulaires-et-modales). Aujourd'hui seuls les panneaux d'une tâche, d'une routine et d'un évènement la suivent. Ne la suivent pas encore, par domaine (à reprendre avec chaque chantier) :

- **Économat** : listes d'achats, produits et articles, livraisons et commandes (`features/shopping`), stock (`features/stock`), fiches et listes à cocher (`features/sheets`).
- **Finances** : documents comptables, clients et contacts, catalogue, échéanciers (`features/accounting`) ; mouvements, lignes, budgets, comptes, relations (`features/treasury`).
- **Ressources** : mails et dossiers de recherche (`features/mail`), tableaux de bord (`features/dashboards`) ; la bibliothèque (`features/library`) sera refaite.
- **Activités, en dehors des trois panneaux** : alarmes (`AlarmForm`), minuteurs (`CountdownForm`), temps passés (`features/time`), créneaux et éphémérides (`features/calendar`, panneaux d'un créneau et d'une occurrence), personnes (contributeurs, membres, proches), projets (`ProjectForm`), espaces (`features/workspaces`).

## Exceptions des évènements

- **Sans tests :** l'aller-retour des exceptions des évènements (rétablir, modifier, avec commentaires, temps et liens de routines) n'a pas de test (il passe par la base) : il n'est vérifié que par relecture.

## Début des cas

- **Occurrence qui dure plusieurs jours :** un ancien cas (créneau, éphéméride, cas de routine) avec une période dont la dernière occurrence la dépassait s’arrêtait à la fin de la période ; lu avec la fin dans sa règle, elle va jusqu’à son dernier jour. Pour une routine, cette dernière occurrence a donc un autre jour dû : ses coches, commentaires et exceptions, rangés par l’ancien jour dû (la fin de la période), ne la retrouvent plus (rare : un ancien cas avec une période et des occurrences de plusieurs jours). De même, une occurrence commencée avant la période d’un ancien cas et qui y entrait se montre maintenant depuis son premier jour, avant la période. Le « Début » d’un cas de la plus ancienne forme (`pattern`) est un jour technique (un lundi, un 1er du mois ou de l’année, souvent avant la période) : avant le début de la période, ni le résumé ni le champ « Début » (vide, « Dès le début ») ne le montrent, mais il reste enregistré tant que le champ n’est pas changé. Voir [Dates](business-rules/cross-cutting/dates.md#répétition-par-cas).

## Répétitions en semaines paires / impaires

- **Passage de l’année :** les limites d’une règle par une durée (ou des horaires de plus d’une semaine) comptent deux semaines d’écart entre deux semaines de même parité ; les semaines 53 et 1, impaires toutes deux, se suivent : une occurrence de plus de 7 jours en semaines impaires peut y chevaucher la suivante. Voir [Dates](business-rules/cross-cutting/dates.md#répétitions).

## Plages par jours

- **Coupure au milieu d'une occurrence de plusieurs jours :** « Celle-ci et les suivantes » sur un créneau d'un autre jour que le premier d'une occurrence mensuelle ou annuelle de plusieurs jours (le 15 pendant 3 jours, une plage le 2e jour, déplacée du 16 au 17) : la partie d'avant garde cette occurrence et la suite la recommence, une plage s'y montre deux fois. Voir [Dates](business-rules/cross-cutting/dates.md#plages-par-jours).

## Exceptions encore dans la règle

- **Répétition d'une sélection de routines :** « Modifier la répétition » sur plusieurs routines (cellule du tableau) donne à chacune la répétition (son rythme, ses cas, ses moments), pas les occurrences supprimées : elles sont propres à chaque routine, la fenêtre ne montre pas leur liste dans ce cas (une seule routine : la liste reste).

## Comportements à confirmer

- **Commentaires d’une copie gardée :** un mail d’un projet lu depuis sa copie gardée dans Ordo (boîte retirée ou archivée, mail parti du serveur) montre ses commentaires en lecture seule (`KeptMailReader.tsx`) : l’ajout d’un commentaire de mail vérifie le mail sur son serveur (`assertMailAt`, `services/mail/reader.ts`), ce qu’une copie ne permet pas. Les permettre sur une copie changerait cette règle ([Mails](business-rules/resources/mail.md#commentaires-sur-un-mail)).
- **Liste à cocher supprimée avec son propriétaire :** une tâche, une routine ou un évènement supprimé (cascade), ou une occurrence disparue (`checklist.deleteMany`, `services/core/occurrence-rows.ts`), emporte sa liste à cocher sans rendre au stock ce que ses éléments cochés avaient sorti (la consommation reste, sans lien) ; « Retirer » un élément et « Refaire » la liste, eux, le rendent ([Fiches](business-rules/supplies/sheets.md)).
- **Markdown des documents imprimés :** le PDF d’un document (`accounting-pdf.ts`, `markdownBlocks`) imprime un bloc de code avec ses « ``` » et ses lignes fusionnées, et laisse « @nom » et « #12 » en texte brut ; le Factur-X (`factur-x.ts`) reprend la description d’une ligne en markdown brut. Voir [Règles de la facturation](business-rules/finances/accounting.md).
- **Réglages qui envoient l’élément entier :** tous les formulaires enregistrés champ par champ (`useFieldSave`) n’envoient que le champ changé ([UX](ux.md#où-se-trouvent-les-formulaires), garde eslint sur leur `save`), sauf le panneau d’un évènement d’une série (`EventForm` : « Cette occurrence », « Celle-ci et les suivantes », « Toutes » enregistrent l’évènement entier pour leur portée, exception écrite). Hors de `useFieldSave`, des réglages enregistrés à chaque changement envoient encore l’ensemble : les catégories des factures dans la trésorerie (`SettingsPanel`, `setInvoiceCategories` : les deux catégories), le type par défaut des créneaux (`ScheduleSettings`, `saveDefaultKind` : libellé, couleur et affichage), les réglages de « Ma journée » (`useSaveMyDaySettings`, un jeu de réglages enregistré entier, en file). Côté API, les listes de réglages en arbre (`treeListService`) vérifient l’élément entier et le réécrivent entier (ses colonnes, ses références d’une catégorie d’achats), même pour un seul champ donné. Envoient aussi la ligne entière pour un seul champ : un article du stock (`updateStockItem`, `StockTable.tsx`), les réglages de stock d’un produit (`setProductStock`, `BaseList.tsx`), un élément de fiche (`updateSheetItem`, `SheetPage.tsx`) et de liste à cocher (`updateChecklistItem`, `ChecklistPanel.tsx`), le type et le libellé d’un espace, toujours ensemble (`WorkspaceInput`, `WorkspacesManager.tsx`), un évènement unique depuis la cellule d’évènement des tâches et le panneau « Rappels » (`event-cells.tsx`, `ReminderItemPanel.tsx`, `CalendarPage.tsx`, portée ALL au lieu de `patchCalendarEvent`).
- **Groupes envoyés à chaque modification :** des champs qui ne valent qu'ensemble partent encore à chaque modification de l'un d'eux, sans bouton « Enregistrer » ([UX](ux.md#où-se-trouvent-les-formulaires)) : la connexion d'une boîte mail (`MailAccountForm` : ses champs changés seulement, à chaque champ quitté, une fois son mot de passe retapé), le total HT et la TVA d'un document importé (`ImportedDocumentForm`), le document choisi avec son montant et son libellé d'un mouvement (`EntryForm`), les conditions de règlement avec l'échéance d'un devis ou d'une facture (`DocumentEditor`).
- **Nuits enchaînées :** les blocs d’une période sont placés depuis sa veille seulement ; une nuit de l’avant-veille qui décalerait le bloc de nuit de la veille n’est pas vue (« Ma journée », vue jour, premier jour de la semaine), la charge du jour peut alors différer de celle d’une semaine qui contient ces jours. Cas rare.
- **Sans tests :** `dayBlockTasks`, `taskDaysRange`, `dayBlockRoutines` (web : éléments à placer en blocs, clés, jours des tâches et leur plage, jours lus, routines parentes, occurrences annulées ou archivées), `useDaysAheadSource`, `DayBlocksProvider` et `useDayBlocks` (calcul partagé, lectures fusionnées) ne sont vérifiés que par relecture.

- **Exceptions qui se chevauchent enregistrées avant la règle d'une exception par jour :** un jour dans une période (un jour supprimé seul depuis l'agenda dans une période de congés d'un créneau, par exemple) se lit comme avant (le jour suit sa propre exception), mais l'élément est refusé à son prochain enregistrement (« Le … a déjà une exception : changez-la ou choisissez d’autres jours. ») tant que l'une des deux n'est pas changée ; la migration `20261201120000_exception_reasons_and_event_periods` ne les coupe pas, sa requête de contrôle les compte. Voir [Dates](business-rules/cross-cutting/dates.md#répétitions). _à décider : les couper par une migration, ou les laisser corriger à la main_

- **Libellé fixe** : la garde eslint ne voit que le texte « Libellé » (pas « Nom » ni un libellé calculé).


- **Personnes liées dans des états différents :** un contributeur et sa relation déjà enregistrés l'un archivé, l'autre non, le restent (aucune migration ne les aligne) ; le prochain archivage ou la prochaine restauration de l'un met l'autre dans le même état. Voir [Archivage](business-rules/cross-cutting/archiving.md#personnes-liées). _passer, rien n'est archivé pour l'instant en prod_
- **Durée « Jusqu’à un jour » sans numéro de jour :** une durée enregistrée sans jour (données anciennes, `day` vide) affiche 1 dans le champ (`DurationFields`), alors que le calcul prend le jour du premier jour de l’occurrence (`spanEnd`) et que son libellé reste vide (« jusqu’au »). Voir [Dates](business-rules/cross-cutting/dates.md#répétitions). _à corriger_
- **Ancien évènement dont la fin est avant le début :** l’API refuse aujourd’hui une fin avant le début (`calendarEventInputSchema`), mais un évènement enregistré avant ainsi garde sa fin. L’agenda le dessine sur 1 heure depuis son début (FullCalendar ignore une fin avant le début et prend sa durée par défaut), alors que sa carte et son panneau disent « 10:00 – 09:00 », qu’il n’occupe personne (de son début à sa fin, rien) et que ses rappels « avant la fin » sonnent avant son début. Le PDF de l’agenda ne l’imprime pas en semaine ni en jour (le web ramène sa fin à son début, l’API écarte une durée nulle, `drawTimeGrid`), mais l’imprime dans le mois ; de même pour un ancien évènement de durée nulle. Voir [Agenda](business-rules/activities/calendar.md). _à décider : le lire comme fini à son début (ou une heure après), partout de la même façon_
- **Espace « Pro » créé automatiquement :** `requestedWorkspace` le crée sans `setUpWorkspace` ni `addSharedContexts` (`services/workspaces/workspaces.ts`) : ni statuts de suivi, ni unités par défaut, ni contextes partagés ; cette création peut venir d’une requête anonyme (le middleware passe avant l’authentification, `apps/api/src/index.ts`). Règles : [Espaces](business-rules/cross-cutting/workspaces.md) (mise en place à la création).

## Écarts relevés par les tests

Chacun est gardé par un test marqué `it.fails` (voir [Tests](README.md#tests)) : corrigé, ce test échoue et se remet en test ordinaire.

Aucun pour l’instant.

## Documentation à mettre à jour ou à compléter

- **Unicité des libellés dans les arbres :** aucune contrainte dans le schéma pour les projets, fiches, listes, catégories et emplacements (les comptes de trésorerie en ont une) ; à confirmer arbre par arbre (les tâches, évènements et routines n’ont pas de libellé unique ; les calendriers en ont un, tenu par le service seulement : voir [Contrainte tenue par le service seulement](#contrainte-tenue-par-le-service-seulement)). Voir [Noms et libellés](business-rules/cross-cutting/naming.md). _pas d'unicité pour les emplacements ; projets, fiches, listes et catégories à voir plus tard_
- **Partage multi-utilisateur :** aucun rôle ni permission par espace dans le code actuel ; prévu sur la branche `multi-user-sharing`. Voir [Espaces et accès](business-rules/cross-cutting/workspaces-and-access.md). À limiter alors aux espaces de l'utilisateur connecté : les lectures d'autres espaces par `unscopedPrisma` qui prennent aujourd'hui « tout espace autre que l'espace courant » — `foreignScheduleKinds` et `otherWorkspaceSchedules` (`services/calendar/work-schedules.ts`), `assertConditionSchedules` et `loadSlotsOn` (`services/calendar/slot-conditions.ts`), et `settleScheduleChange` (`services/routines/routines.ts`), qui lit et règle les routines des autres espaces par `runInWorkspace`. De même les contextes du budget partagés entre espaces (`syncKindContexts`, `addSharedContexts`, `assertKindContextsKept` dans `services/treasury/treasury-contexts.ts`, qui prennent « tous les espaces »), et `contextEphemerides` (`services/treasury/treasury-team.ts`), qui lit les éphémérides d'un type d'un autre espace. Les sonneries hors de l'app (`services/tasks/outside-rings.ts`) sont poussées à tous les utilisateurs pour tous les espaces : à limiter aux espaces de chacun. Les minuteurs (`services/tasks/countdowns.ts`, `startCountdown`) enregistrent l'espace (`workspaceId`) et le lien (`path`) envoyés sans les vérifier côté serveur (espace de l'utilisateur, chemin de l'app). Le « Moi » des conditions des règles d'automatisation des tâches est celui du premier utilisateur (`firstUserContributorId`) : à revoir (l'utilisateur qui agit, ou l'auteur de la règle).
- **Modèles hors espace :** [Espaces](business-rules/cross-cutting/workspaces.md) en cite 5 (`Workspace`, `User`, `Session`, `AuthToken`, `RateLimit`), le code et [Espaces et accès](business-rules/cross-cutting/workspaces-and-access.md) 8, avec `AlarmRing`, `Countdown` et `PushSubscription` (`apps/api/src/db.ts`).
- **SQL brut sur d’autres espaces :** [Espaces et accès](business-rules/cross-cutting/workspaces-and-access.md) et le commentaire de `apps/api/src/db.ts` disent que le SQL brut filtre par `currentWorkspaceId()` ; `archivedUnsubscribed` (`services/calendar/calendars.ts`) supprime volontairement les abonnements des autres espaces, sans filtre.
- **`Routine.moves` :** [Modèle de données](data-model.md) et le commentaire du schéma Prisma décrivent `[{ from, to }]` ; la colonne tient les exceptions sous la forme commune ([Dates](business-rules/cross-cutting/dates.md)), et la règle commune (« un JSON `exceptions` à côté ») ne dit pas que la colonne des routines s’appelle `moves`.
- **Critères d’un dossier de recherche :** [Modèle de données](data-model.md) et le commentaire Prisma de `MailSearch.criteria` donnent `{ accountIds, scope, state, labelIds, unread, text }`, sans `folder`, `from`, `to`, `subject`, `body`, `since`, `until`, `attachments`, `projectId` ; le commentaire de `EMPTY_MAIL_SEARCH` dit « to do » pour `state: 'all'` (`packages/shared/src/mail/mail.ts`).
- **`SettingsListKind` :** [Réglages](web/components/settings.md) liste `TREASURY_CONTEXT`, qui n’existe pas, et oublie `TASK_AUTOMATION` (`apps/api/schema.graphql`).
- **Liste des panneaux de détail :** la constante eslint porte une lettre de décision (`D22_PANELS`, `apps/web/eslint.config.js`, citée par [Utilitaires](web/lib.md)) ; elle et la page contiennent `PeriodForm`, qui n’existe plus.
- **Historique dans la doc :** « Déplacé de `features/routines/components`. `SlotRuleInput` (…) est supprimé. » ([Agenda](web/features/activities/calendar.md)), « Remplace `sprintDateHint`. » ([Tâches](web/features/activities/tasks.md)).
- **Relevé PDF :** « Solde (rouge si négatif) » ([Trésorerie](business-rules/finances/treasury.md)), imprimé en orange (`COLORS.out`, `services/treasury/treasury-pdf.ts`).
- **« Temps à y consacrer » d’une routine :** n’existe plus dans son panneau (la durée d’un moment le tient, `RoutineForm.tsx`), encore cité par [Routines](web/features/activities/routines.md), [Alarmes](features/activities/alarms.md) et [Alarmes](business-rules/activities/alarms.md).
- **Noms disparus :** `UpdateAlarm` (`PatchAlarm`), `withChange` / `withoutChange` (`withException` / `withoutException`), `endAt` ([Alarmes](web/features/activities/alarms.md)) ; `dayBlockItems` (`dayBlockTasks`, `dayBlockRoutines` ; [Partagé : tâches](shared/activities/tasks.md)) ; `saveTreasuryRelation` (`createTreasuryRelation`, `updateTreasuryRelation` ; [Routines](business-rules/activities/routines.md)) ; l’interne `shortText` de `RoutineMoveForm` ([Routines](web/features/activities/routines.md)).
- **« Ouverture » après l’« Échéance » :** « possible par l’API seule » ([Alarmes](business-rules/activities/alarms.md)), alors que l’API refuse une « Échéance » avant l’« Ouverture » (`endAfter('minDate', 'deadline')`, `assertOwnDays` ; [Tâches](business-rules/activities/tasks.md)) : ce n’est possible que par des dates suivies (héritées ou de repli).
- **Exports partagés non décrits :** `savedCountdownSchema`, `savedCountdownFormSchema`, `SavedCountdownInput`, `SAVED_COUNTDOWN_LINKS_MAX`, `savedCountdownLinksSchema`, `SavedCountdownTarget`, `SAVED_COUNTDOWN_TARGETS` (`packages/shared/src/dates/countdowns.ts`), `limitKey`, `RepetitionLimitField` (`dates/repetition-limits.ts`), `DURATION_MAX_SECONDS` (`tasks/time.ts`), absents de [Partagé : dates](shared/cross-cutting/dates.md) et [Partagé : tâches](shared/activities/tasks.md).
- **« Utilisé par » faux :** `useSetSavedCountdownLinks` (par `use-event-menu.tsx`, pas `EventForm` ; [Minuteurs](web/features/activities/countdowns.md)), `useWorkSchedules` (par `use-ring-sources.ts`, pas `AlarmCenter` ; [Agenda](web/features/activities/calendar.md)), `followRings` (par `lib/ringing.tsx`, pas `AlarmCenter` ; [Alarmes](web/features/activities/alarms.md)).
- **Rappels d’une tâche :** le commentaire du schéma Prisma (`Task.reminders`) dit `[{ before: null, at }]` sonnés chaque jour ; le schéma partagé et la règle acceptent aussi « N jours avant » ([Alarmes](business-rules/activities/alarms.md)).
- **Suppression d’un client :** le refus d’un client qui a des documents (`CLIENT_WITH_DOCUMENTS`, `services/projects/clients.ts`, [Facturation](business-rules/finances/accounting.md)) n’est pas dans [Projets](business-rules/cross-cutting/projects.md).
- **Champ « Référence » d’un produit :** décrit comme « référence (produit) » dans [Achats](web/features/supplies/shopping.md), alors que c’est la référence (`baseListId`).

## Expérience utilisateur

Écarts aux [règles d’expérience utilisateur](ux.md), relevés sans audit complet :

- Téléphone : les écrans sont peu adaptés aux petits écrans (densité, panneaux, tableaux).
- Clavier : pas de raccourcis pour les actions fréquentes, pas de recherche rapide accessible de partout, pas de navigation au clavier dans les tableaux (flèches, Entrée, Échap, Espace).
- Formulaires très simples (alarmes, minuteurs, listes de réglages) encore ouverts dans le panneau latéral, pas modifiés sur place.
- Aperçu d’un évènement en lecture (modale) pas encore fait : un clic ouvre le panneau.
- Rédaction d’un mail dans le panneau latéral (verrouillé), pas comme dans une messagerie connue : viser une fenêtre de rédaction flottante en bas à droite, réductible, agrandissable, plusieurs à la fois, la boîte restant accessible derrière.
- **Suppressions sans confirmation :** « Retirer » un élément d’une liste à cocher (sa coche et son lien au stock perdus, `ChecklistPanel.tsx`), « Retirer de la liste » un élément venu d’une référence (achat, prix, date, livraison, fiches d’origine perdus, `ShoppingListPage.tsx`), « Supprimer » le devis signé (fichier effacé, `TrackingPanel.tsx`, alors que les pièces jointes du même document passent par `confirmRemoveAttachment`), supprimer une relance (`TrackingPanel.tsx`). Règle : [UX](ux.md).
- **Confirmations incomplètes :** supprimer un projet ou un client avec ses projets (`DeleteDialogs.tsx`) ne parle que des tâches, pas des jalons, sprints, lien GitHub, vues, tableaux de bord, ressources, mails liés, temps non rattachés ([Projets](business-rules/cross-cutting/projects.md)) ; le client avec ses projets dit deux fois « Cette action est irréversible. » (deux `DestructiveRisks`).
- **« Réceptionnée » d’une livraison :** oui / non modifiable dans une liste, en `IconAction` nommée par l’action (`OrderPanel.tsx`), au lieu du bouton d’état commun (`StateButton`).
- **Envois programmés d’une boîte archivée :** « Envoyer maintenant » proposé, puis l’envoi passe en échec sans dire pourquoi ; « À : — » sans destinataire (`ScheduledMailsList.tsx`). Règles : [UX](ux.md).
- **Aperçu d’un fichier en modale :** PDF et images ouverts par `openModal` (`features/files/lib/open-file.tsx`), hors des deux exceptions de [UX](ux.md).
- **Alarmes modifiées à deux endroits :** sur place dans leur carte sur la page Alarmes (`AlarmList.tsx`), dans le panneau latéral depuis la cellule « Alarmes » des tâches et la carte chrono de l’accueil (`useAlarmForm`, `extra-cells.tsx`, `ChronoCard.tsx`).
- **Occurrence d’une alarme :** « Modifier » ne propose jamais « Celle-ci et les suivantes » (`use-alarm-occurrence-menu.tsx`, [Alarmes](features/activities/alarms.md)), sans raison écrite, contre la même question partout ([UX](ux.md)).
- **Étoile de la vue par défaut :** l’étoile pleine marque aussi la « Vue par défaut » (`components/data-table/views/ViewTabs.tsx`) ; [UX](ux.md) la réserve au favori.
- **Actions qui défilent avec le contenu :** le pied d’un formulaire et la barre d’un tableau restent visibles ([UX](ux.md#toujours-visible-replié-au-besoin)), sauf : « Enregistrer » d’un document de la bibliothèque, au-dessus de ses commentaires, et ses trois ajouts dans l’en-tête de la page au lieu de la barre de son tableau (`features/library/components/LibraryForms.tsx`, `features/library/pages/LibraryPage.tsx` : la bibliothèque est à réécrire) ; le lien vers l’élément, au bas du panneau d’un rappel (`ReminderItemPanel.tsx`) ; les réponses d’une question dans le corps de sa modale, seul « Annuler » au pied (`components/dialogs/ChoiceList.tsx`).

## Modèle de données

Écarts aux règles du modèle de données ([Modèle de données](data-model.md#règles-du-modèle)).

### Une notion à deux endroits

- **Commentaires des tâches à part :** les commentaires d’une tâche sont dans `TaskComment`, ceux des autres éléments dans `Comment` (`services/tasks/tasks.ts`, `services/core/comments.ts`).
- **Colonnes qui ne servent plus :** `Workspace.birthdayDayDisplay`, `birthdayDayBar`, `birthdayMonthDisplay`, `ShoppingUnit.color` (`apps/api/prisma/schema.prisma`).
- **Totaux d’un document définitif :** stockés (`totalGross`, lus par les soldes et le suivi, `document-tracking.ts`) et recalculés depuis les lignes par le PDF, le Factur-X, les acomptes et le « déjà facturé » (`documentTotals`) : un changement de `computeTotals` ferait différer le PDF d’une facture émise de son montant et de son solde.
- **Coordonnées d’un contributeur lié :** sa date de naissance, ses rappels d’anniversaire, ses emails et téléphones restent stockés, inutilisés, à côté de la relation ou du contact qui les tient (`Contributor`, `schema.prisma`) ; [Modèle de données](data-model.md) ne le dit pas.
- **Contributeurs rangés dans les tâches :** `handleSchema`, `suggestHandle`, `contributorFormSchema` (`packages/shared/src/tasks/tasks.ts`) et `ContributorForm`, `ContributorsManager`, `ContributorLinkField` (`features/tasks/components/`), alors que les personnes sont à `services/people` ([Modèle de données](data-model.md)) et servent aux routines, évènements, trésorerie et achats.
- **Facturation et trésorerie mêlées :** `packages/shared/src/accounting/treasury.ts` tient aussi les statuts de suivi, `documentPaymentSchema`, `reminderMail` et `sendRemindersSchema` (facturation) ; pas de dossier `packages/shared/src/treasury`, alors que l’API a `services/treasury`.

### Notion écrite hors des services de son domaine

Chaque entrée nomme la notion, son domaine, puis les fichiers d’un autre domaine (ou hors des services) qui l’écrivent.

- **Espace** (`services/workspaces`) : `services/calendar/work-schedules.ts` (réglages des créneaux sans type).
- **Utilisateur** (`services/core/auth.ts`) : `services/tasks/alarm-rings.ts` (`ringSettings`), `cli/create-user.ts` (`prisma.user.create`, hors des services).
- **Session** (`services/core/auth.ts`) : `auth/session.ts`, hors des services.
- **Client** (`services/projects`) : `services/accounting/client-parties.ts`.
- **Contact client** (`services/accounting/client-parties.ts`) : `services/projects/clients.ts`.
- **Contributeur** (`services/projects/contributors.ts`) : `services/github/links-admin.ts`, `services/people/contributor-links.ts`, `services/treasury/treasury-team.ts`, `services/workspaces/workspaces.ts`.
- **Relation** (`services/treasury/treasury-team.ts`) : `services/people/contributor-links.ts`.
- **Tâche** (`services/tasks`) : `services/github/sync.ts`, `services/github/links-admin.ts`, `services/routines/conversion.ts`.
- **Commentaire d’une tâche** (`services/tasks`) : `services/github/sync.ts`, `services/github/links-admin.ts`, `services/routines/conversion.ts`.
- **Commentaire** (`services/core/comments.ts`) : `services/routines/conversion.ts`.
- **Jalon, sprint** (`services/tasks`) : `services/github/sync.ts`, `services/github/iterations.ts`, `services/github/links-admin.ts`.
- **Alarme** (`services/tasks/alarms.ts`) : `services/routines/conversion.ts`.
- **Temps passé** (`services/tasks/time-entries.ts`) : `services/accounting/accounting-documents.ts`.
- **Lien d’un évènement à une routine** (`services/calendar/calendar-events.ts`) : `services/routines/conversion.ts`, `services/core/occurrence-rows.ts`.
- **Lien de fiche, liste à cocher** (`services/shopping/sheets.ts`) : `services/routines/conversion.ts`, `services/core/occurrence-rows.ts` (listes à cocher).
- **Fiche société** (`services/accounting/company.ts`) : `services/treasury/treasury-settings.ts`.
- **Document comptable** (`services/accounting`) : `services/workspaces/workspaces.ts` (suppression d’un espace).
- **Mouvement** (`services/treasury`) : `services/accounting/document-tracking.ts`, `services/workspaces/workspaces.ts` (suppression d’un espace).
- **Ligne d’un mouvement** (`services/treasury/treasury.ts`) : `services/shopping/shopping.ts`.
- **Unité d’achats** (`services/shopping`) : `services/workspaces/workspaces.ts` (unités par défaut).
- **Pièce jointe** (`services/core/attachments.ts`) : `services/mail/linked.ts`, `services/library/library.ts` (à réécrire).
- **Étiquettes de tâches :** créées par la synchronisation GitHub (`prisma.taskTag.create`, `services/github/sync.ts`), écrites par `services/tasks/task-labels.ts`.
- **Règlements :** supprimés par `deleteWorkspace` (`tx.treasuryAllocation.deleteMany()`, `services/workspaces/workspaces.ts`), écrits par `services/treasury`.

### Identifiant d’une autre ligne dans du JSON (ou sans clé étrangère)

- **Condition de créneaux :** `Task.slotCondition` et `Routine.slotCondition` citent des créneaux et des types par leur identifiant (`packages/shared/src/calendar/slot-conditions.ts`, `services/calendar/slot-conditions.ts`).
- **Vues enregistrées :** les filtres de `TaskView.config` gardent les identifiants des valeurs choisies (statuts, personnes, projets…) (`services/tasks/task-views.ts`).
- **Graphiques :** les filtres de `DashboardChart.config` gardent des identifiants (`clientIds`, `accountIds`…) (`packages/shared/src/dashboards/dashboards.ts`).
- **Automatisations :** `TaskAutomation.trigger`, `condition` et `actions` gardent les identifiants des valeurs (statut, priorité, personnes…) (`packages/shared/src/tasks/task-automations.ts`).
- **« Ma journée » :** `UserWorkspaceSettings.myDay` garde `hiddenCalendarIds` et `hiddenScheduleIds` (`myDaySettingsSchema`, `packages/shared/src/calendar/my-day-settings.ts`, sur `packages/shared/src/calendar/calendar-views.ts`).
- **Dossiers de recherche :** `MailSearch.criteria` garde `accountIds` et `labelIds` (`packages/shared/src/mail/mail.ts`).
- **Liaison GitHub :** `GithubProjectLink.statusOptions`, `priorityOptions` et `typeOptions` sont rangés par identifiant de statut, de priorité ou de type d’Ordo (`services/github/links-admin.ts`).
- **Sources des fiches :** `ShoppingItem.sheetSources` et `ChecklistItem.sources` gardent `sheetId` (`services/shopping/sheets.ts`).
- **Créneaux d’une routine, ancienne forme :** `Routine.scheduleIds` et `excludedScheduleIds`, listes d’identifiants sans clé étrangère (`services/routines/routine-occurrences.ts`).
- **Minuteurs :** `Countdown.taskId`, `routineId`, `eventId`, `sheetId` et `workspaceId` sont des identifiants sans clé étrangère (`services/tasks/countdowns.ts`).
- **`MailMark.labelIds` :** liste d’ids de drapeaux sans clé étrangère, nettoyée à la main à la suppression d’un drapeau (`services/mail/organize.ts`).
- **`MailSearch.criteria.projectId` :** id de projet dans le JSON des critères (`packages/shared/src/mail/mail.ts`), en plus de `accountIds` et `labelIds`.
- **`AlarmRing.workspaceId` :** sans clé étrangère (`schema.prisma`), comme `Countdown.workspaceId`.
- **`TaskStatusChange.statusId` :** sans clé étrangère, gardé après la suppression du statut (`schema.prisma`) : écart, ou exception à écrire dans [Modèle de données](data-model.md).

### Position au lieu d’un identifiant

- **Coche d’un moment de routine :** `RoutineCheck.slot` est le rang du moment dans le cas du jour ; ajouter, retirer ou déplacer un moment fait changer de moment les coches déjà faites (`services/routines/routines.ts`, `setDone`).

### Ancienne forme lue au lieu d’une migration

- **Créneaux suivis par une routine :** `Routine.scheduleIds` / `excludedScheduleIds` sont lus comme sa condition de créneaux quand elle n’en a pas (`storedCondition`, `storedRhythm`, `services/routines/routine-occurrences.ts`) ; `scheduleId` / `scheduleAnchor` (créneau suivi) sont aussi l’ancienne forme, gardée et lue (`ROUTINE_ANCHORS`, `packages/shared/src/routines/routines.ts`).
- **Fenêtre d’une routine :** `Routine.fromTime` / `dueTime` sont lus comme son moment unique quand elle n’a pas de moments (`packages/shared/src/routines/routine-inheritance.ts`, `routines.ts`).
- **« Ouverture » d’une routine :** les anciennes valeurs texte `"DD"` et `"MM-DD"` de `opensOn` sont encore lues (`readOpens`, `packages/shared/src/routines/routines.ts`).
- **Cas d’une routine avec leur propre fin :** un cas gardé avec `until` est lu et converti, réécrit seulement au prochain enregistrement (`readRoutineCases`, `packages/shared/src/routines/routines.ts`).
- **Moment d’une routine avec une seule heure :** lu comme 30 minutes depuis elle ou jusqu’à elle (`routineSlotSchema`, `packages/shared/src/routines/routines.ts`).
- **Commentaires sans occurrence :** les commentaires de routines et d’évènements écrits avant les occurrences sont rangés à leur occurrence à la lecture (`placeLegacyComments`, `services/core/comments.ts`, appelé par `services/routines/routines.ts` et `services/calendar/calendar-events.ts`).
- **Vues de tableaux :** les anciennes colonnes de libellé et valeurs de filtre sont converties à la lecture (`legacyLabelColumn`, `withFilterValues`, `packages/shared/src/tables/table-layout.ts`).
- **Cas de la plus ancienne forme (`pattern`) :** encore lus (voir [Début des cas](#début-des-cas)).
- **Filtres des graphiques :** les anciens champs et opérateurs des filtres de tâches (`in`, `inTree`, `notIn`, sprints relatifs ; `packages/shared/src/dashboards/task-filter-translation.ts`) sont traduits à la lecture, et [Tableaux de bord](business-rules/resources/dashboards.md) le décrit comme une règle.

### Contrainte tenue par le service seulement

- **Cible d’un commentaire :** « exactement une cible » n’est pas une contrainte de la base : seul le service, qui n’en écrit qu’une, la tient (`Comment`, `services/core/comments.ts`).
- **Cible d’un lien de fiche et d’une liste à cocher :** une seule parmi routine, évènement et tâche, vérifiée par le service (`SheetLink`, `Checklist`, `services/shopping/sheets.ts`).
- **Document d’un règlement :** facture ou document importé, l’un des deux, vérifié par le schéma partagé seulement (`treasuryAllocationSchema`, `packages/shared/src/accounting/treasury.ts` ; `TreasuryAllocation`).
- **Paire d’un lien symétrique :** « relative à » rangé une fois, la plus petite d’abord (`orderedPair`, `services/core/relations.ts`), sans contrainte de la base (`TaskRelation`, `RoutineRelation`).
- **Libellé unique d’un calendrier :** vérifié par le service, sans index (`assertLabelFree`, `services/calendar/calendars.ts`).
- **Libellé unique d’un lieu de premier niveau :** `@@unique([workspaceId, parentId, label])` ne le tient pas (`parentId` nul), vérifié par le service (`services/core/geo.ts`).
- **« L’un ou l’autre » de la trésorerie :** client ou tiers d’un mouvement, membre ou relation d’une ligne et d’un budget, prêt avec une relation seulement, règlement sur un mouvement réel seulement : tenus par zod (`packages/shared/src/accounting/treasury.ts`), aucune contrainte `CHECK` en base ([Modèle de données](data-model.md)).
- **Budget sans catégorie :** un budget a au moins une catégorie (`treasuryBudgetSchema`), ce que la base ne peut pas dire d’une table de liaison (`_TreasuryBudgetCategories`) : seul le service le tient, et supprime le budget dont la seule catégorie est supprimée (`deleteCategory`, `services/treasury/treasury-settings.ts`).
- **Origine d’un mouvement de stock :** une au plus parmi `shoppingItemId`, `sheetId`, `checklistItemId`, `countId` (`StockMovement`, `MoveSource` de `services/shopping/stock.ts`).
- **Un lien par contributeur :** membre, relation ou contact, un seul (`assertNoOtherLink`, `services/people/contributor-links.ts`) ; le schéma permet `teamMember` avec `contactId`, ou avec une relation ([Modèle de données](data-model.md)).
- **Un abonnement aux créneaux sans type :** `@@unique([workspaceId, sourceWorkspaceId, typeId])` ne bloque pas les doublons à `typeId` nul, le service le vérifie (`services/calendar/work-schedules.ts`) ; un index unique partiel le tiendrait, comme `Checklist_eventId_single_key`.
- **Lien d’un élément vers lui-même :** `TaskBlock`, `TaskRelation`, `RoutineDependency`, `RoutineRelation` ; refusé par le service seulement (`services/tasks/tasks.ts`, `services/routines/routines.ts`).

## Mots du domaine

Un même concept nommé de deux façons ([Glossaire](glossary.md)).

- **« événement » :** l’interface et l’API disent « évènement » ; 35 « événement » restent dans 12 pages de la documentation (`docs/shared/activities/calendar.md`, `docs/shared/activities/tasks.md`, `docs/shared/cross-cutting/core.md`, `docs/shared/cross-cutting/dates.md`, `docs/shared/cross-cutting/tables.md`, `docs/shared/supplies/shopping.md`, `docs/business-rules/cross-cutting/people.md`, `docs/business-rules/cross-cutting/dates.md`, `docs/business-rules/cross-cutting/files-and-attachments.md`, `docs/business-rules/resources/mail.md`, `docs/features/finances/treasury.md`, `docs/web/components/data-table.md`).
- **« agenda » pour un calendrier :** l’interface dit « Calendrier » pour `Calendar` (« Agenda » est la page) ; la documentation dit parfois « agenda » pour lui (`docs/business-rules/cross-cutting/workspaces.md`, `docs/business-rules/activities/alarms.md`, `docs/shared/activities/calendar.md`).
- **« récurrent » / « répété » pour un évènement :** « Évènement récurrent » (`features/tasks/components/event-cells.tsx`, `components/recurrence/scope-title.ts`, `features/calendar/hooks/use-event-form.tsx`) mais « Répété » (`features/calendar/components/EventForm.tsx`) ; la documentation dit « répétition ». (« Récurrente » de la trésorerie, `features/treasury/lib/treasury-columns.ts`, est l’origine « facture récurrente » : pas un écart.)
- **Routine faite :** « Cocher comme faite » (`features/routines/components/RoutineTick.tsx`) et « Marquer comme faite » (`features/alarms/lib/ring-routines.tsx`, `components/data-table/table/data-table.ts`).
- **« Pour » / « Bénéficiaires » :** la documentation dit « Pour » pour les produits, éléments et articles (`docs/business-rules/cross-cutting/people.md`), l’interface « Bénéficiaires » ; l’export des achats dit encore « Pour » (`features/shopping/lib/export.ts`).
- **« Équipe » / « Foyer » écrits à la main :** la variante PRO / PERSO n’est pas donnée par une fonction commune (`features/tasks/components/ContributorLinkField.tsx`, `features/treasury/components/TeamPanel.tsx`, `features/projects/pages/SettingsPage.tsx`).
- **Personne d’une ligne de trésorerie :** le mot est « Bénéficiaire » (colonne de `features/treasury/components/EntryLinesTable.tsx`) ; l’aide « Répartissez-le par membre… » (`EntryLinesTable.tsx`, `EntryForm.tsx`) est à renommer.
- **« article » pour un élément :** la documentation dit « article » pour un élément d’achats ou de fiche (`docs/business-rules/cross-cutting/people.md`, `archiving.md`, `docs/shared/supplies/shopping.md`) ; l’interface dit « élément » et réserve « article » au stock et au catalogue.
- **« courses » / « achats » :** l’interface dit « Liste d’achats » ; la documentation dit aussi « liste de courses », « catégories de courses », « unités de courses » (`docs/business-rules/cross-cutting/naming.md`, `ordering.md`, `people.md`, `workspaces-and-access.md`).
- **« liste type » au lieu de « Référence » :** le mot retenu est « Référence » (`features/shopping/components/BaseLists.tsx`) ; le message « La liste type est requise. » (`packages/shared/src/shopping/shopping.ts`) est à renommer, comme « Références (listes types) » de la documentation (`docs/features/supplies/shopping.md`, `docs/business-rules/supplies/shopping.md`).
- **« diagramme » au lieu de « graphique » :** le mot retenu est « graphique » ; l’interface des tableaux de bord est à renommer (« diagramme » dans `features/dashboards/components/ChartEditor.tsx`, `DashboardBoard.tsx`, `DatasetsEditor.tsx`), comme le titre « Diagrammes » de [Tableaux de bord](business-rules/resources/dashboards.md).
- **« Nom » pour un libellé :** une automatisation (`features/tasks/hooks/use-task-automation-items.tsx`), un minuteur et un minuteur enregistré (`features/countdowns/components/CountdownForm.tsx`, `hooks/use-saved-countdowns.tsx`), un dossier de mails (`features/mail/components/MailFolders.tsx`) ; [Nommage](business-rules/cross-cutting/naming.md#libellé-ou-nom) réserve « Nom » aux personnes.
- **« Inventaire » pour un comptage :** « Inventaire » est la page du stock (`app/pages.ts`) et « Compter » l’action ; l’interface d’un comptage (`StockCount`) est à renommer : « Faire l’inventaire » (`features/stock/components/StockTable.tsx`), onglet « Inventaires » (`features/stock/pages/StockPage.tsx`).
- **« Réglages » / « Paramètres » :** l’interface dit « Paramètres », sauf « Réglages » de la liaison GitHub (`features/github/components/ProjectGithubPanel.tsx`) ; la documentation dit aussi « Réglages de l’agenda » (`docs/features/cross-cutting/settings.md`).
- **`timer` dans le code :** nomme le chrono (`startTimer`, `useRunningTimers`, `features/time`), mais le schéma appelle aussi le minuteur « timer » (`Countdown`, `SavedCountdown`, `apps/api/prisma/schema.prisma`).
- **`schedule` / `slot` dans le code :** un créneau s’appelle `WorkSchedule`, `schedule` ou `slot` selon les fichiers, et `slot` nomme aussi une occurrence d’un créneau et le moment d’une routine (`RoutineCheck.slot`) (`packages/shared/src/calendar/slot-conditions.ts`, `work-schedules.ts`).
- **« échéancier » :** absent de l’interface (« Factures récurrentes »), employé par la documentation pour les factures récurrentes et pour le plan de facturation d’un devis (`BILLING_SCHEDULE_PRESETS`, `docs/shared/finances/accounting.md`).
- **Type de créneau :** « Type de créneau » (`features/calendar/components/WorkSchedulesManager.tsx`) et « type de créneaux » (`features/calendar/hooks/use-schedule-conversion.tsx`).
- **« Compte mail » / « Boîte mail » :** l’interface dit « Boîte mail » (`features/mail/components/MailAccountsManager.tsx`), [Nommage](business-rules/cross-cutting/naming.md) « Compte mail ».
- **Moyen de paiement :** « Mode de règlement » d’un document comptable (`paymentMethods`, `features/accounting/components/DocumentEditor.tsx`) et « Moyen de paiement » de la trésorerie (`TreasuryPaymentMethod`) : deux notions proches, deux mots.
- **« participants » :** la documentation des personnes dit « participants » pour les assignés d’un évènement (`docs/business-rules/cross-cutting/people.md`), l’interface « Assignés ».
- **« Référence » pour un produit :** le stock et les fiches appellent « Référence » le produit (`ShoppingProduct`) : colonnes (`use-stock-columns.tsx`, `use-sheet-columns.tsx`), textes (`StockItemForm.tsx`, `StockTable.tsx`, `SheetUseForm.tsx`) et pages [Stock](features/supplies/stock.md), [Stock](business-rules/supplies/stock.md), [Fiches](features/supplies/sheets.md) ; le [Glossaire](glossary.md) réserve « Référence » à `ShoppingBaseList`.
- **État d’un élément de liste à cocher :** « Fait » (colonne), « faits » (en-tête), « Collecté » / « À collecter » (états et groupes) (`use-sheet-columns.tsx`, `ChecklistPanel.tsx`).
- **Type `ITEM` d’une ligne :** « Article » (`DocumentLinesEditor.tsx`), « Prestation » (`accounting-columns.tsx`), « Produit ou service » (`CatalogPanel.tsx`, « produit » évité par le [Glossaire](glossary.md)).
- **« Mail lié » / « rattaché » :** le [Glossaire](glossary.md) dit « Mail lié », l’interface et [Mails](business-rules/resources/mail.md) « rattacher », « rattaché » (`LinkToProject.tsx`, `ProjectMailsPanel.tsx`, `MailComposer.tsx`).
- **`mailMessageId` :** l’en-tête Message-ID (texte) sur `Comment`, une clé étrangère vers `MailMessage.id` sur `Attachment` (`schema.prisma`).
- **« Diagramme », « mail programmé » :** « Diagramme introuvable. » (`services/dashboards/dashboards.ts`) et « diagramme » dans [Tableaux de bord](features/resources/dashboards.md), [Tableaux de bord](web/features/resources/dashboards.md), [Partagé : tableaux de bord](shared/resources/dashboards.md), [Application](web/app.md), [Champs](web/components/inputs.md), [Trésorerie](business-rules/finances/treasury.md), [Archivage](business-rules/cross-cutting/archiving.md) ; « mail programmé » dans [Partagé : mails](shared/resources/mail.md).
- **Boucles et arbre :** « Ce lien créerait un blocage circulaire. » (tâches) et « Ces dépendances forment une boucle. » (routines) ; « placée sous l’une de ses sous-tâches » (tâches), « rangée sous elle-même » (routines, listes), « placée sous elle-même ou sous l’une de ses sous-catégories » (catégories de l’agenda) (`services/tasks/tasks.ts`, `services/routines/routines.ts`, `services/calendar/calendar-categories.ts`).
- **Exceptions d’une routine :** `Routine.moves`, `removeRoutineMove`, `useRoutineMove` ; `exceptions` ailleurs (alarmes, créneaux, éphémérides) et dans le [Glossaire](glossary.md).

## Sens des dépendances

Écarts au sens des dépendances ([Architecture](architecture.md#sens-des-dépendances)).

- **Brique commune qui lit une feature :** `api/query-client.ts` importe `features/auth/api` (exception déclarée dans `apps/web/eslint.config.js`).
- **Brique commune qui lit une feature :** `lib/week.ts` importe `features/workspaces/api` (exception déclarée).
- **Brique commune qui lit une feature :** `components/people/people-options.ts` importe `features/workspaces/api` (exception déclarée).
- **Brique commune qui lit une feature :** `components/markdown/MarkdownRenderer.tsx` importe `features/files/components/FileLink` (exception déclarée).
- **Brique commune qui lit `app/` :** `components/feedback/PageMessage.tsx` importe `app/pages` ; la règle n’est donc pas ajoutée à eslint.
- **Page importée par une autre feature :** `features/projects/pages/ProjectPage.tsx` importe `RoutinesPanel` de `features/routines/pages/RoutinesPage` et `ListsPanel` de `features/shopping/pages/ShoppingPage` ; la règle n’est donc pas ajoutée à eslint.
- **Briques communes rangées dans `app/` :** `app/layout/PageSettings`, `page-add` et `page-settings` servent à une douzaine de features, au lieu d’être dans `components/`.
- **Hooks communs dans des fichiers de `lib/` :** `useArchivedToggle`, `useSetArchived`… (`apps/web/src/lib/archive.tsx`) et `useAppForm`, `useFieldSave` (`apps/web/src/lib/form.ts`) sont écrits à côté de leurs fonctions, hors de `src/hooks/`.
- **`services/core` qui dépend d’un domaine :** `services/core/occurrence-rows.ts` importe `services/tasks/time-entries` ; la règle n’est donc pas ajoutée à eslint.
- **`services/core` qui dépend d’un domaine :** `services/core/pdf-report.ts` importe `services/workspaces/current-workspace`.
- **Composant rangé dans `pages/` :** `features/auth/pages/AuthLayout.tsx` n’est pas une page ; les pages de connexion l’importent (`LoginPage.tsx`, `ResetPasswordPage.tsx`, `ForgotPasswordPage.tsx`…).
- **Styles d’une page importés hors d’elle :** `CalendarPage.module.css` par `features/calendar/components/TypicalWeeksPanel.tsx` et `features/calendar/lib/calendar-events.ts` ; `MailPage.module.css` par `features/mail/components/MailListItem.tsx`, `MailListPane.tsx` et `ProjectMailsPanel.tsx`.
- **Écriture en base hors des services :** `cli/create-user.ts` (`prisma.user.create`) et `auth/session.ts` (sessions) ; la règle `NO_WRITE_OUTSIDE_SERVICES` ne couvre donc pas encore `src/cli/` ni `src/auth/`.
- **Calculs d’argent dans la facturation :** le partage des achats prend `round2` et `toCents` dans `accounting/accounting-documents` (`packages/shared/src/shopping/shopping.ts`), au lieu de `core`.
- **Rangement des dossiers web :** `source-filters.tsx` (composant en kebab-case, `features/dashboards/components/`), `useChartData` dans `features/dashboards/lib/chart-data.ts`, `guards.tsx` (`RequireAuth`, `RequireGuest`) dans `features/auth/pages/` et `ProOnly.tsx` dans `features/workspaces/pages/` (pas des pages) ; une trentaine de `features/*/lib/*.tsx` ouvrent une modale ou un panneau ou rendent du JSX (`files/lib/open-file.tsx`, `mail/lib/open-search-form.tsx`, `projects/lib/fold-entries.tsx`, `accounting/lib/payment-dialog.tsx`, `treasury/lib/open-member.tsx`…), contre [Architecture](architecture.md) (`lib/` = calcul pur).
- **Couches de l’authentification :** `services/core/auth.ts` importe `src/auth/{crypto,rate-limit,session}` et `src/mail/{mailer,templates}`, deux couches absentes du schéma de [Architecture](architecture.md).
