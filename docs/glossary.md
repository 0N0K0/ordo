# Glossaire

Les mots exacts du domaine, les mêmes dans l’interface, la documentation et le code : pour chaque terme, le mot de l’interface (français), le nom dans le code (anglais : modèle Prisma, type GraphQL, identifiants), une définition courte et les mots à ne pas employer pour lui. Les règles de formulation (« Libellé » ou « Nom », accords, messages) sont dans [Nommage](business-rules/cross-cutting/naming.md#mots-employés) ; la forme de chaque notion dans [Modèle de données](data-model.md). Les écarts relevés entre l’interface, la documentation et le code sont dans [Écarts relevés](discrepancies.md#mots-du-domaine).

Un mot qui change entre PRO et PERSO le dit (« relation » / « proche ») : la variante est voulue, donnée par des fonctions du web (`relationWords`, `relationNoun`, `teamWords`, `schedulesTitle`).

## Transversal

| Interface | Code | Définition | À ne pas employer |
| --- | --- | --- | --- |
| Espace | `Workspace`, `WorkspaceKind` (`PRO` / `PERSO`) | Espace de travail séparé, professionnel ou personnel ; toutes les données lui appartiennent. | « compte » (c’est l’utilisateur) |
| Mon compte, utilisateur | `User` | Personne qui se connecte. | — |
| Projet, sous-projet | `Project` (`parentId`) | Projet de l’espace, en arbre. | — |
| Client | `Client` (`ClientKind` : `COMPANY` / `INDIVIDUAL`) | Société ou particulier facturé (PRO). | « tiers » (c’est un payeur qui n’est pas un client) |
| Service (d’un client) | `ClientService` | Département ou agence d’un client. | — |
| Contact | `ClientContact` | Personne chez un client. | — |
| Contributeur | `Contributor` | Personne de l’équipe (PRO) ou du foyer (PERSO), assignable ; l’utilisateur y est « Prénom (moi) ». | « utilisateur », « membre » |
| Membre | `Contributor` (`teamMember`) | Contributeur qui fait partie de l’équipe ou du foyer, dans la trésorerie. | — |
| Équipe / Foyer | `teamWords` (web) | L’ensemble des contributeurs, « Équipe » en PRO, « Foyer » en PERSO. | — |
| Relation (PRO) / Proche (PERSO) | `TreasuryRelation` | Personne hors de l’équipe ou du foyer (ami, famille, partenaire). | « contact » (c’est la personne d’un client) |
| Bénéficiaires | `beneficiaryIds`, `beneficiaryRelationIds` ; `memberIds`, `relationIds` d’un produit ou d’un élément d’achats | Pour qui est un élément (contributeurs et relations), ligne de trésorerie comprise ; aussi le titre du groupe d’un produit ou d’un élément d’achats. | « Pour », « membre », « Parties prenantes » pour un produit ou un élément (le groupe des tâches, routines et évènements, assignés compris) |
| Assignés | `assigneeIds`, `assignees` | Qui fait une tâche, une routine, un évènement. | « participants » |
| Commentaire | `Comment` | Texte markdown écrit sur un élément. | « note » (c’est un champ de l’élément) |
| Pièce jointe | `Attachment` | Fichier joint à un texte, un mail ou un document. | — |
| Lieu, zone | `Place` (`parentId`) | Adresse enregistrée et ses zones. | — |
| Catégorie, sous-catégorie | `Category` (`parentId`) | Élément de la liste unique « Catégories » de l’espace, en arbre, partagée par les évènements, les tâches, les routines, les projets, les listes, la trésorerie et les achats ; les catégories de la trésorerie se combinent sur un mouvement (« Équipement + Informatique »). | « étiquette », « tag », « label » (pour une tâche) |
| Fusionner (une catégorie) | `mergeCategories` | Faire d’une catégorie une autre déjà là : ce qui l’a passe à la gardée, ses sous-catégories aussi, la gardée devient utilisable pour ce pour quoi l’une ou l’autre l’était, elle est supprimée. | « regrouper », « remplacer » |
| Utilisable pour | `forEvents` … `forShopping`, `CategoryUsage` | Fonctionnalités dont les éléments peuvent recevoir une catégorie ; une sous-catégorie n’a que ceux de sa parente. | — |
| Libellé | `label` | Texte qui identifie un élément qui n’est pas une personne. | « Nom », « Titre » |
| Nom | `name` | Nom d’une personne physique ou morale. | « Libellé » |
| Archiver / Restaurer | `archivedAt`, `setArchived` | Retirer un élément des listes sans le supprimer. | — |
| Brouillon / Actif | `draft`, `setDraft` | Élément préparé qui ne compte encore nulle part (brouillon), ou qui compte (actif). | « Ébauche » |
| Supprimer | `delete…` | Effacer pour de bon, après confirmation. | — |
| Dupliquer | `duplicate…` | Enregistrer une copie, au même libellé, puis l’ouvrir. | « Cloner », « Copier » |
| Paramètres | `settingsPath` | Réglages d’un domaine ou de l’espace. | « Réglages » pour une page |

## Activités

| Interface | Code | Définition | À ne pas employer |
| --- | --- | --- | --- |
| Tâche, sous-tâche | `Task` (`parentId`) | Travail à faire, fermé une fois fait ou annulé. | « issue » (le mot de GitHub) |
| ID d'import | `importRef` (tâche) | ID de la ligne d'une tâche dans le dernier tableau importé dans son projet ; sert à la retrouver au prochain import. | « référence », « numéro » (c'est `number`) |
| Statut | `TaskStatus` (`TaskStatusCategory`) | Étape d’une tâche, de catégorie fixe (à faire, en cours, terminé, annulé). | — |
| Priorité, Type | `TaskPriority`, `TaskType` | Listes de réglages des tâches et des routines. | — |
| Catégorie (d’une tâche) | `Category` (`categoryIds` ; colonne `categories` du tableau des tâches, champ `CATEGORIES` des règles, regroupement `categories` des graphiques) | Catégorie utilisable pour les tâches (plusieurs par tâche), synchronisée avec les labels GitHub. | « étiquette », « tag », « label » |
| Jalon | `Milestone` | Étape datée d’un projet. | — |
| Sprint | `Sprint` | Période où sont planifiées des tâches. | « itération » (le mot de GitHub) |
| Suppression de commentaire en attente sur GitHub | `GithubPendingCommentDeletion` (`githubPendingCommentDeletions`) | Commentaire de tâche supprimé dans Ordo et pas encore sur GitHub, réessayé à chaque synchronisation. | — |
| Correspondance (d’une liaison GitHub) | `GithubStatusOption`, `GithubPriorityOption`, `GithubTypeOption` (`statusOptions`, `priorityOptions`, `typeOptions`) | Option du tableau GitHub (ou type d’issue) associée à un statut, une priorité ou un type d’Ordo. | — |
| Ouverture / Échéance | `minDate` (`opensOn` d’une routine) / `deadline` | Jour dès lequel une tâche ou une occurrence peut être faite / jour où elle doit l’être. | « À partir du » |
| Bloque / Dépend de | `TaskBlock` (`blocks` / `blockedBy`) | Les deux sens d’un même lien : une tâche en bloque une autre, qui dépend d’elle. | — |
| Relative à | `TaskRelation` | Lien entre deux tâches, sans ordre. | — |
| Vue | `TaskView` | Filtres, tris, colonnes et regroupement d’un tableau, gardés en onglet. | — |
| Automatisation, règle | `TaskAutomation` | « Quand … alors … » appliqué aux tâches de l’espace ; la liste des automatisations s’appelle « Règles ». | — |
| Routine, sous-routine | `Routine` (`parentId`) | Tâche qui se répète, cochée à chaque occurrence. | « tâche récurrente » |
| Moment | `moments` | Heure du jour d’une routine, cochée à part. | « créneau » (c’est un horaire prévu de l’agenda) |
| Cocher, Faite | `RoutineCheck`, `setDone` | Occurrence d’une routine faite ; l’action se dit « Marquer comme faite ». | « Cocher comme faite » |
| Dépend de | `RoutineDependency` | Routine à faire avant une autre. | « bloque » pour les routines |
| Occurrence | `occurrence…`, `occurrenceDate` | Un des jours (ou moments) d’un élément répété. | — |
| Répétition, règle | `recurrence`, `Recurrence` | Comment un élément se répète (fréquence, jours, fin). | « récurrence » dans l’interface |
| Cas | `cases`, `ScheduleCase` | Jours et horaires d’un créneau, d’une routine ou des horaires d’une tâche. | — |
| Exception | `exceptions` | Occurrence supprimée, annulée ou modifiée à part de la règle. | — |
| Horaires | `hours` (tâche), `weekdayHours` (évènement), heures d’un créneau un jour | Jours et heures où un élément se fait. | — |
| Évènement, évènement répété | `CalendarEvent` | Moment de l’agenda, unique ou répété (« Évènement répété », « Répété » dans son résumé). | « événement », « récurrent » |
| Agenda | page `calendar` | La page et la vue des évènements, créneaux, tâches et routines. | — |
| Calendrier | `Calendar` | Ensemble d’évènements de l’espace, affiché ou masqué dans l’agenda. | « agenda » pour lui |
| Créneau (PERSO) / Créneau de travail (PRO) | `WorkSchedule` | Horaire prévu de l’agenda. | « plage » (une heure de début et de fin d’un cas) |
| Éphéméride | `WorkSchedule` (`ephemeris`) | Créneau d’une autre nature (vacances, jours fériés, anniversaires). | — |
| Type de créneau / Type d’éphémérides | `ScheduleType` | Regroupe des créneaux ou des éphémérides (couleur, affichage, indisponible). | « catégorie » |
| Condition de créneaux | `slotCondition`, `SlotCondition` | Créneaux où une tâche ou une routine se fait, ou non. | — |
| Chrono, temps passé | `TimeEntry`, `Timer` (web) | Temps mesuré ou saisi sur un projet, des tâches, des routines. | « minuteur » |
| Alarme | `Alarm` | Sonne à une heure tant que l’app est ouverte. | — |
| Rappel | `reminders` | Sonnerie liée à une tâche, une routine, un évènement ou un anniversaire. | « alarme » pour lui |
| Sonnerie | `ringtone` (son), `AlarmRing` (sonnerie en cours) | Le son choisi ; une sonnerie en cours d’une alarme ou d’un rappel. | — |
| Appareil | `PushSubscription` | Navigateur qui reçoit les notifications push. | — |
| Minuteur | `Countdown` | Compte à rebours qui sonne à sa fin. | « chrono », « timer » |
| Minuteur enregistré | `SavedCountdown` | Minuteur de l’espace prêt à relancer. | — |
| Temps mort | `deadTimes` | Attente d’une tâche ou d’une routine, lancée en minuteur. | — |

## Économat

| Interface | Code | Définition | À ne pas employer |
| --- | --- | --- | --- |
| Produit | `ShoppingProduct` | Ce qu’on achète, parmi les produits de l’espace (onglet « Produits » de l’inventaire) ; « À renouveler régulièrement » (manquant : marqué à la main, ou selon son stock s’il est suivi en stock) ou « Occasionnel » (manquant seulement marqué à la main, jamais selon son stock) ; tout ce qui est en stock est un produit. | « article », « référence », « catalogue » (c’est celui de la facturation) |
| Renouvellement | `renewal` (`REGULAR`, `OCCASIONAL`) | « À renouveler régulièrement » ou « Occasionnel ». | — |
| Occasionnel | `OCCASIONAL` | Produit acheté quand une liste en demande (la pâte feuilletée) : « Manque » seulement coché à la main, jamais selon son stock ; un achat décoché ne le recoche pas. | « ponctuel » |
| Seuil de stock | `stockThreshold` | Quantité en stock d’un produit, tous emplacements confondus, sous laquelle il manque. | — |
| Liste d’achats | `ShoppingList` | Liste d’éléments à acheter ; achetée en magasin, payée par un mouvement de trésorerie (ses éléments achetés qui ne sont dans aucune commande) ; « Payée » quand chacun de ses éléments qui comptent a un payeur, « Partiellement payée » quand certains seulement (`shoppingListPayment`). Un produit peut y avoir plusieurs éléments au même endroit (une autre date, après un achat, revenu d'une commande, plusieurs commandes) ; un ajout reprend son élément pas encore acheté. | « liste de courses » ; « liste » seule là où une liste (réutilisable) peut se lire aussi ; « Payée » pour une liste dont une seule commande est payée |
| Occurrences de routines (d’une liste d’achats) | `ShoppingListRoutine`, `routineOccurrences` | Occurrences de routines pour lesquelles une liste d’achats est faite (« Achats de Noël » pour le « Noël » de cette année), chacune par sa routine et le jour qui l’identifie ; elles mettent la liste dans le projet de leur routine. | — |
| Élément | `ShoppingItem`, `ListItem`, `ChecklistItem` | Ligne d’une liste d’achats, d’une liste ou d’une liste à cocher. | « article » |
| Quantité (d’un élément d’une liste d’achats) | `ShoppingItem.quantity` (lue, jamais saisie) | Ce qu’un élément est à acheter, lu, jamais enregistré : sa quantité tapée à la main, sinon sa quantité calculée ; une fois acheté, ce qui a été acheté. | « à acheter », « quantité voulue » |
| Quantité calculée | `computedQuantity` (lue) | Ce que demandent les listes d’un élément moins le stock d’un produit suivi en stock. | « besoin » (c’est ce que demande une liste) |
| Quantité tapée à la main, « modifiée » | `ShoppingItem.typedQuantity` (saisie : `typedQuantity`) | Quantité tapée sur un élément à la place de la quantité calculée ; vidée, la calculée revient. Marquée « Quantité modifiée à la main ». | « supplément », « quantité voulue » |
| Déjà en stock | `covered` | Élément d’une liste d’achats que le stock couvre : sans quantité tapée à la main, rien à acheter alors qu’une de ses listes demande quelque chose. | « couvert » à l’écran |
| Magasin | `ShoppingStore` | Où un produit s’achète. | — |
| Conservation | `ShoppingStorage` | Mode de conservation d’un produit périssable. | — |
| Unité | `ShoppingUnit` | Unité de quantité (« kg », « boîte »). | — |
| Commande | `ShoppingOrder` | Commande passée à un magasin (sur son site, par téléphone, à son comptoir) : d’éléments d’une liste d’achats, ou de ses propres produits ; payée par un mouvement de trésorerie, apportée par ses livraisons. | « commande à distance » |
| Livraison | `ShoppingDelivery` | Colis ou retrait d’une commande, avec ses éléments, son lieu et sa période attendue ; son état est lu : « À venir », « En retard », « Livrée le … » ; un retrait : « À retirer avant le … », « Retirée le … ». | — |
| Réceptionnée | `ShoppingDelivery.receivedAt` | Livraison reçue (« Livrée le … », « Retirée le … ») : ses éléments reçus comme prévu, sauf les manquants. | — |
| Manquant | `ShoppingItem.missingFromDelivery` | Élément qu’une livraison n’a pas apporté : pas acheté, à racheter, ce qu’il veut intact. | « Manque » (c’est un produit à racheter) |
| Périmé, bientôt périmé | `expiryStatus` (web) | Lot dont la date est passée (« Périmé ») ou tombe dans les 3 jours, aujourd’hui compris (« Bientôt périmé ») ; carte « Bientôt périmés ». | « expiré », « obsolète » |
| Remplacé par | `ShoppingItem.replacementId` | Produit reçu à la place de celui d’un élément acheté : son stock reçoit l’achat. | « substitut » |
| Retour, Renvoyer | `ShoppingItem.returnedAt`, `returnedQuantity` | Élément acheté renvoyé au magasin (« Renvoyer… » : l’action) : la quantité renvoyée ressort du stock, il n’est pas remis à acheter. | « remboursement » pour lui (c’est le mouvement de trésorerie) |
| Rétablir l’achat | `cancelShoppingItemReturn` | Effacer le retour d’un élément : ce qu’il avait sorti du stock y revient. | « Annuler le retour » |
| Remboursement | `ShoppingItem.refundEntryId` | Mouvement de trésorerie qui rembourse un retour, lié à lui. | — |
| Inventaire | page `stock` | La page du stock. | — |
| Emplacement | `StockLocation` | Où les choses sont rangées, en arbre. | « lieu » (c’est un lieu enregistré) |
| Lot | `StockLot` | Quantité d’un produit à un emplacement, avec sa date limite : une ligne de l’onglet « Stock ». | « comptage » (le stock s’entre lot par lot) |
| Ligne du stock | `StockLine` | Un produit à un emplacement, avec ses lots. | « article » (tout ce qui est en stock est un produit) |
| Mouvement (de stock) | `StockMovement` | Changement d’une quantité du stock. | — |
| Liste | `List` | Liste réutilisable : produits, éléments et autres listes utilisés ou achetés ensemble (recette, valise, courses de la semaine), ajoutée à une liste d’achats ou faite liste à cocher. « Liste » seule la nomme ; la liste d’achats et la liste à cocher gardent leur nom entier là où on pourrait les confondre avec elle. Dans le code aussi : `List`, et `listId` ne nomme qu’elle (champs, colonnes, arguments, variables) ; une liste d’achats est `shoppingListId` (`ShoppingItem.shoppingListId`, `ShoppingOrder.shoppingListId`, arguments de `addShoppingItem`, `addShoppingProducts`, `createShoppingOrder`, `shoppingOrders`, et `shoppingListId` à côté de `listId` dans `addListToShoppingList` et `removeListFromShoppingList`), une liste à cocher `checklistId` (`ChecklistItem.checklistId`, argument de `addChecklistItem`). | « fiche », « référence » |
| Portions | `List.portions` | Nombre de portions pour lequel une liste est faite ; demandée pour un autre nombre, elle est multipliée d’autant. | « parts », « couverts » |
| Liste à cocher | `Checklist` | Liste faite des listes d’une routine, d’un évènement ou d’une tâche. | « checklist » |

## Finances

| Interface | Code | Définition | À ne pas employer |
| --- | --- | --- | --- |
| Document comptable | `AccountingDocument` | Devis, facture, facture d’acompte ou avoir. | — |
| Devis / Facture / Facture d’acompte / Avoir | `QUOTE` / `INVOICE` / `DEPOSIT_INVOICE` / `CREDIT_NOTE` | Types de documents comptables. | — |
| Brouillon / Définitif / Modèle | `DRAFT` / `FINAL` / `TEMPLATE` | États d’un document comptable. | — |
| Ligne | `AccountingLine` | Ligne d’un document comptable. | — |
| Suivi, statut de suivi | `DocumentStatus` | Statut d’un document définitif (« Envoyé », « Payée »). | « statut » seul quand il peut se confondre avec l’état |
| Relance | `DocumentReminder` | Relance d’une facture impayée. | « rappel » |
| Facture récurrente | `RecurringInvoice` | Facture émise depuis un modèle selon une répétition. | « échéancier » |
| Catalogue, article | `CatalogItem` | Article ou prestation (ou débours) qui préremplit une ligne. | « produit » |
| Article ou prestation | `ITEM` (`LineKind`, nature d’un `CatalogItem`) | Type d’une ligne (et nature d’un article du catalogue) qui facture un article ou une prestation, avec TVA ; à côté de « Débours », « Texte », « Déjà facturé ». | « produit », « service », « article » ou « prestation » seul |
| Document importé | `ImportedDocument` | Devis ou facture émis hors d’Ordo. | — |
| Société | `CompanyProfile` | L’entreprise de l’utilisateur, imprimée sur les documents. | — |
| Mode de règlement | `paymentMethods` (document, et sa valeur par défaut dans la société) | Ce qui est proposé au client pour payer, imprimé sur un devis ou une facture : un texte libre (« Virement bancaire ou chèque », suggestions `PAYMENT_METHOD_PRESETS`). Pas un « Moyen de paiement » : rien ne les lie. | « moyen de paiement » pour lui |
| Mouvement | `TreasuryEntry` | Argent entré ou sorti d’un compte, réel ou prévu. | « écriture », « opération », « transaction » |
| Réel / Prévu, prévision | `ACTUAL` / `FORECAST` | État d’un mouvement. | — |
| Entrées / Sorties | `IN` / `OUT` | Sens d’un mouvement ou d’un budget (le signe de son montant) ; une catégorie n’en a pas. | « recettes », « dépenses » |
| Répartition, ligne | `TreasuryEntryLine` | Part d’un mouvement par bénéficiaire, catégories et contexte. | — |
| Mettre dans une répartition | `moveEntriesIntoSplit` | Faire de mouvements des lignes de la répartition d’un mouvement réel ou, de prévisions simples, d’une prévision non répétée, puis les supprimer. | « fusionner », « déplacer » |
| Copier (dans une répartition) | `copy` | Faire des copies de mouvements des lignes d’une répartition, les mouvements gardés tels quels. | — |
| Part (d’une occurrence) | `realizedPart`, `PendingParts` | Une ligne d’une prévision décomposée, ou ce que ses lignes laissent : ce qui se réalise séparément. | — |
| Compensation | `compensationPrefill` | Mouvement de montant opposé lié à un autre (ou à une ligne ; à un mouvement décomposé, ligne à ligne et non réparti à non réparti par sa répartition en miroir), pour qu’ils se compensent (remboursement de frais…). | — |
| Grouper | `groupEntries` | Faire de mouvements les lignes d’un nouveau mouvement. | « fusionner » |
| Pointer, pointé | `pointed`, `pointedOccurrences`, `pointTreasuryItems` | Cocher un mouvement (réel ou prévu) ou une ligne retrouvé sur un relevé : de la banque, ou de la carte à débit différé pour les achats de ses lignes ; une prévision répétée se pointe occurrence par occurrence. « Dépointer » le décoche. | « rapprocher », « valider » |
| Règlement | `TreasuryAllocation` | Part d’un mouvement réel qui paie une facture ou rembourse un avoir. | — |
| Opération (d’un relevé) | ligne d’un relevé à importer | Ligne d’un relevé bancaire, avant d’être un mouvement. | « mouvement » pour elle |
| Compte | `TreasuryAccount` | Compte bancaire ou caisse. | — |
| Compte d’encaissement | `collectionAccountId` (document, document importé) | Compte sur lequel une facture ou un avoir doit être encaissé (ou remboursé). | « compte de paiement » |
| Compte d’encaissement par défaut | `defaultCollection` (compte) | Compte que prennent les nouvelles factures et les nouveaux avoirs. | — |
| Compte du badge | `navBadge` (compte) | Compte dont le badge de « Trésorerie » dans le menu montre le solde du jour. | — |
| Catégorie | `Category` (`forTreasury`) | Catégorie utilisable pour la trésorerie : des mouvements, des lignes et des budgets, en un seul arbre pour les entrées comme les sorties ; chacun en a plusieurs, qui se combinent (« Équipement + Informatique »). Détail d’une catégorie (graphiques) : une part par combinaison de ses autres catégories. | — |
| Moyen de paiement | `TreasuryPaymentMethod` (`methodId` d’un mouvement) | Ce par quoi un mouvement a été payé ou encaissé (virement, carte, chèque…) : un paramètre de la trésorerie, en entrée et / ou en sortie, choisi sur un mouvement et sur le paiement enregistré depuis une facture. Pas le « Mode de règlement » d’un document. | « mode de paiement », « mode de règlement » pour lui |
| Tiers | `TreasuryCounterparty` | Payeur ou bénéficiaire qui n’est pas un client. | « contrepartie » dans l’interface |
| Carte à débit différé | `TreasuryCard` (`cardId` d’un mouvement) | Carte rattachée à un compte, avec son moyen de paiement et son jour de prélèvement : ses mouvements (achats, prévisions) sont prélevés sur le compte une fois par mois, en un total. Un paramètre de la trésorerie. | « carte » seule quand elle peut se confondre avec le moyen de paiement « Carte » |
| Mois de prélèvement | `debitMonth` (mouvement, exception d’une occurrence) | Mois où la carte prélève un mouvement fait avec elle ; une prévision répétée : le mois même ou le mois suivant de chaque occurrence. | « mois de débit » |
| Prélèvement de la carte | `CardDebit`, `CARD_DEBIT` (ligne du prévisionnel), `TreasuryCardDebitDone` (prélèvement effectué) | Ligne calculée, non modifiable, d’une carte pour un mois : le total de ses mouvements réels et des occurrences encore attendues de ses prévisions de ce mois ; prévue à son jour de prélèvement tant que le mois n’est pas coché « Prélèvement effectué », réelle ensuite, au jour coché. Seule elle compte dans le solde du compte. | « relevé de la carte » pour elle |
| Budget | `TreasuryBudget` | Montant prévu d’un mois (signé : sorties permises ou entrées attendues) pour un bénéficiaire, un contexte et un ensemble de catégories ; il compte les mouvements qui ont exactement ces catégories. | — |
| Hors budget | `budgeted: false`, `OUTSIDE` | Ce qu’aucun budget ne couvre (aucun budget de son mois, bénéficiaire, contexte et ensemble de catégories). | — |
| Global | `TOTAL` | Dans les graphiques des budgets : tous les budgets et tous les mouvements, chacun une fois (hors budget compris). | « total » |
| Écart | `gap` | Réel + prévu − budget, dans un graphique des budgets. | « différence » |
| Consommé | `used` | Part du budget atteinte : (réel + prévu) / budget, en % (l’« Avancement » de l’onglet « Budgets »). | — |
| Contexte | `TreasuryContext` | Type d’éphémérides qui sert de contexte au budget (« Vacances »). | — |

## Ressources

| Interface | Code | Définition | À ne pas employer |
| --- | --- | --- | --- |
| Tableau de bord | `Dashboard` | Tableau de graphiques. | — |
| Graphique | `DashboardChart` | Graphique d’un tableau de bord. | « diagramme » |
| Documents (bibliothèque) | `LibraryDocument`, `DocumentFolder` | Documents de l’espace, fichiers ou liens, en dossiers. | — |
| Boîte mail | `MailAccount` | Boîte lue en IMAP et envoyant en SMTP. | « compte mail » |
| Mail lié, Lier à un projet | `MailMessage` (`linkMail`, `unlinkMail`) | Copie d’un mail liée à un projet ; « Détacher » la retire. | « rattacher », « rattaché » pour un mail |
| Dossier de recherche | `MailSearch` | Mails qui répondent à des critères, gardés dans Ordo. | — |
| Drapeau | `MailLabel` | Marque posée sur des mails (pas une catégorie). | « étiquette », « catégorie », « libellé » |
| Envoi programmé | `ScheduledMail` | Mail envoyé plus tard, à son heure. | « mail programmé » |
