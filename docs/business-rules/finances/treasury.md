# Règles de la trésorerie

Règles appliquées par l’API pour la trésorerie : comptes, mouvements, lignes de répartition, pointage, catégories, sens, moyens de paiement, tiers, prévisions, prévisionnel, budgets, équipe, relations, contextes, prêts, import de relevé, liens et relevé PDF. Sources : `apps/api/src/services/treasury/**`, `apps/api/src/graphql/modules/treasury.ts`, `apps/api/src/routes/treasury.ts` et les schémas de `packages/shared/src/accounting/treasury.ts`. Ce que voit l’utilisateur : [Trésorerie](../../features/finances/treasury.md).

Les messages d’erreur sont cités tels quels ; leur forme (champ, `BAD_USER_INPUT`, « introuvable ») est décrite dans [Erreurs](../cross-cutting/errors.md). L’archivage générique (« Élément archivé : restaurez-le pour le modifier. ») est décrit dans [Archivage](../cross-cutting/archiving.md). Toutes les données sont propres à l’espace de travail ([Espaces et accès](../cross-cutting/workspaces-and-access.md)).

## Montants et sens

Source : `packages/shared/src/accounting/treasury.ts`.

- Un montant est signé : positif = entrée (argent reçu), négatif = sortie. Le sens est déduit du signe par `directionOf` : `IN` si strictement positif, `OUT` sinon (0 compris).
- Montant d’un compte ou d’un mouvement : nombre requis (« Montant attendu. »), entre −99 999 999 et 99 999 999 (« Montant trop grand. »).
- Un mouvement, une opération importée ou une valeur de ligne ne peut pas être nul : « Le montant ne peut pas être nul. », « Montant nul. » (import), « La valeur ne peut pas être nulle. » (ligne).
- Les calculs se font en centimes (`toCents`, `lineCents`, `splitAmounts`) ; l’API stocke des décimaux et renvoie des euros.
- Les sens existants : `TREASURY_DIRECTIONS = ['IN', 'OUT']` : celui d’un mouvement (le signe de son montant), celui d’un budget (le signe de son montant). Les catégories n’ont pas de sens.
- Affichage des montants (couleurs, signes, totaux) : voir [Trésorerie](../../features/finances/treasury.md#montants-à-lécran).

## Comptes

Sources : `apps/api/src/services/treasury/treasury.ts`, schéma `treasuryAccountSchema`.

| Champ            | Règle                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------- |
| `label`          | Requis, 250 caractères au plus (« Le libellé est requis. », « 250 caractères maximum. ») ; unique dans l'espace, archivés compris (« Un compte porte déjà ce libellé. », contrainte de la base ; des comptes qui partageaient un libellé portent un numéro, « Compte courant (2) »). |
| `openingBalance` | Montant (voir plus haut).                                                                    |
| `openingDate`    | Jour valide, requis.                                                                         |
| couleur, image   | Comme toute liste de paramètres (`TREASURY_ACCOUNT`, [Nommage](../cross-cutting/naming.md)). |

- Création : en dernière position (`nextPositionIn`).
- Modification (`updateTreasuryAccount`) : refusée sur un compte archivé (« Élément archivé… ») ; seuls les champs changés sont envoyés (`TreasuryAccountPatch`), vérifiés comme le compte entier, seuls eux écrits.
- Suppression : refusée s’il a des mouvements : « Ce compte a des mouvements : archivez-le plutôt. », ou si des documents (d’Ordo ou importés) l’ont comme compte d’encaissement, quel que soit leur état : « Des documents ont ce compte d’encaissement : archivez-le plutôt. » (la base refuse aussi : `onDelete: Restrict` ; champ `collectionCount` d’un compte).
- Solde d’un compte à un jour (`accountBalance` ; `accountBalances` pour plusieurs comptes en une requête) : 0 avant sa date d’ouverture ; sinon solde d’ouverture + somme des mouvements **réels** datés de la date d’ouverture à ce jour inclus. Les mouvements archivés comptent (argent réel), les prévisions non. Le champ GraphQL `balance` donne le solde d’aujourd’hui (heure de Paris).
- Archivage : liste de paramètres `TREASURY_ACCOUNT` (date `archivedAt`), par la mutation générique seulement (voir [Archivage](../cross-cutting/archiving.md)) ; écran : voir [Paramètres de la trésorerie](../../features/finances/treasury.md#paramètres-de-la-trésorerie-barre-latérale).
- Liste `treasuryAccounts` : non archivés d’abord, puis par position.
- Rôles d’un compte (`services/treasury/treasury-account-roles.ts`), chacun tenu par un compte au plus dans l’espace (index uniques partiels `TreasuryAccount_navBadge_key`, `TreasuryAccount_defaultCollection_key`) : `navBadge`, le compte du badge du menu (aucun : tous les comptes ouverts) ; `defaultCollection`, le compte d’encaissement par défaut des nouvelles factures et des nouveaux avoirs (voir [Facturation](accounting.md#valeurs-par-défaut-dun-nouveau-document)). `setAccountRole(role, accountId)` (mutations `setTreasuryBadgeAccount`, `setDefaultCollectionAccount`) : le compte qui l’avait le perd, dans la même transaction ; compte cherché dans l’espace (« Compte introuvable. ») et refusé s’il est archivé (« Élément archivé… »), les deux sous `accountId` ; `null` : aucun. Lecture (`accountWithRole`, champs `navBadge` et `defaultCollection` d’un compte) : un compte archivé qui a un rôle est lu comme aucun (restauré, il le retrouve) ; supprimé, son rôle part avec lui. Écrans : [Accès et espaces](../../features/finances/treasury.md#accès-et-espaces), [Paramètres de la facturation](../../features/cross-cutting/settings.md#facturation---paramètres-de-la-facturation-).
- Un compte archivé n’est plus compté dans le solde global ni dans le prévisionnel de tous les comptes (seulement dans celui de ce compte, demandé par son `accountId`) ; il ne peut pas être donné à un nouveau mouvement (voir [Éléments archivés](#éléments-archivés-donnés-à-un-mouvement)) ni recevoir un import.

## Mouvements

Sources : `apps/api/src/services/treasury/treasury.ts`, schéma `treasuryEntrySchema`.

### Champs

| Champ                                      | Règle                                                                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accountId`                                | Requis (« Le compte est requis. »), doit exister (« Compte » introuvable).                                                                                     |
| `status`                                   | `ACTUAL` (réel) ou `FORECAST` (prévu).                                                                                                                         |
| `date`                                     | Date d’exécution, jour valide. C’est elle qui compte pour le solde.                                                                                            |
| `valueDate`                                | Jour ou null ; null = la date d’exécution (enregistrée telle quelle). Information seulement.                                                                   |
| `label`                                    | Requis, 250 caractères (`TEXT_MAX`).                                                                                                              |
| `amount`                                   | Signé, non nul.                                                                                                                                                |
| `categoryIds`                              | Catégories, un ensemble (aucune : vide ; doublons retirés, 50 au plus : « 50 catégories maximum. ») ; de n’importe quel sens. Chacune doit exister (« Catégorie » introuvable, sous le champ) et ne pas être nouvellement archivée.   |
| `contextId`                                | Facultatif (aucun : « Quotidien ») ; un contexte de l’espace (« Contexte » introuvable, sous le champ), non nouvellement archivé (`assertContextsActive`).                       |
| `methodId`                                 | Facultatif ; doit servir ce sens : « Ce moyen de paiement ne sert pas aux entrées. » / « Ce moyen de paiement ne sert pas aux sorties. »                       |
| `clientId` / `counterpartyId`              | Émetteur ou destinataire : un client ou un tiers, pas les deux (« Choisissez un client ou un tiers, pas les deux. » ; la base aussi : `TreasuryEntry_client_or_counterparty_check`). Chacun doit exister.                     |
| `projectId`                                | Facultatif, doit exister.                                                                                                                                      |
| `note`                                     | Facultative, markdown, 65 536 caractères (« Texte trop long. ») ; blanche → null.                                                                              |
| `url`                                      | Facultative, http ou https (« Lien invalide (http ou https). ») ; vide = null.                                                                                 |
| `recurrence`                               | Règle de répétition, son rythme seul ([Dates](../cross-cutting/dates.md)) ; seulement pour une prévision : « Seul un mouvement prévu peut se répéter. »        |
| `exceptions`                               | Prévision : exceptions de sa répétition, rangées à part (`itemExceptionsSchema`, `repetitionData`), un jour ou une période : supprimée, annulée (aucun montant attendu), modifiée (`amount` : un autre montant), avec un motif ; omises : celles rangées ; aucune sans répétition. Ses occurrences réalisées n’y sont jamais (voir `realizedForecastId`)          |
| `realizedForecastId` / `realizedDate`      | Mouvement réel seulement, jamais envoyés : la prévision répétée dont il réalise une occurrence et le jour de la règle de cette occurrence (posés par [Réaliser une prévision](#réaliser-une-prévision)). Lecture seule ; la prévision supprimée, il ne garde rien (`SetNull`). Un mouvement dupliqué ne les reprend pas. Avec `realizedPart` (`WHOLE` : toute l’occurrence ; `LINE` : une ligne de la prévision, `realizedLineId` ; `REST` : ce que ses lignes laissent ; `realizedWithRest` : il solde aussi ce que ses lignes laissent, payé sans écart), voir [Réaliser une part](#réaliser-une-prévision-part-par-part). |
| `pointed`                                  | Mouvement réel seulement, jamais envoyé avec le mouvement : pointé sur le relevé de son compte, changé par [Pointer](#pointage) seul. Faux à la création (import d’un relevé, prévision réalisée, « Dupliquer » compris). |
| `allocations`                              | Documents réglés (voir plus bas) ; 50 au plus (« 50 documents maximum. ») ; seulement pour un mouvement réel : « Seul un mouvement réel règle des documents. » |
| `linkedEntryIds`                           | Mouvements liés, 50 au plus (« 50 mouvements liés maximum. »).                                                                                                 |
| `linkedLineIds`                            | Lignes d’autres mouvements liées au mouvement (à tout le mouvement ; décomposé, à son non réparti), 50 au plus (« 50 liens maximum. »)  ; jamais une de ses propres lignes (« Une ligne ne se lie pas à son propre mouvement : liez l’une de ses lignes. ») ; doivent exister (« Ligne liée » introuvable) ; omis : celles qu’il a. Donné, il remplace ces liens (`linkedByLines`). Sert à la compensation d’une ligne ([Créer une compensation](../../features/finances/treasury.md#actions-sur-les-mouvements)). Le même lien se fait aussi depuis la ligne (`linkedEntryIds` de la ligne) ; « Délier » dans la barre de la répartition d’un mouvement décomposé l’envoie sans la ligne retirée. |
| `libraryDocumentIds`, `projectResourceIds` | Pièces justificatives (documents de la bibliothèque, documents de projet), 50 au plus chacun ; doivent exister (« Document », « Document du projet »).         |
| `lines`                                    | Répartition, 500 lignes au plus (« 500 lignes maximum. »).                                                                                                       |

### Mouvement décomposé

Un mouvement qui a des lignes porte ses catégories, son contexte, son projet, ses liens et ses pièces sur ses lignes : renseigner `categoryIds`, `contextId`, `projectId`, `linkedEntryIds` ou des pièces sur le mouvement est refusé avec « Décomposé : à préciser sur les lignes. » ; `linkedLineIds` reste accepté : les lignes d’autres mouvements liées à son non réparti.

### Création, modification, suppression

- Création (`createEntry`) : le mouvement, ses règlements, ses lignes, ses pièces et ses liens sont créés ensemble ; puis le statut de paiement des documents réglés est recalculé (`syncPaymentStatus`, voir [Facturation](accounting.md)).
- Modification (`updateTreasuryEntry`, `updateEntry`) : seuls les champs changés sont envoyés (`TreasuryEntryPatch` ; sa répartition, `lines`, est un seul champ, remplacé en entier ; ses catégories, `categoryIds`, un seul champ aussi, remplacé en entier ; son sens est le signe de `amount` et des montants de ses lignes) ; l’API repart du mouvement tel qu’enregistré avec ces champs, le vérifie comme le mouvement entier (son schéma, les mêmes refus) mais ne relit la base que pour les champs donnés (ou le montant, dont le signe règle moyen de paiement et documents réglés), n’écrit que ce que ces champs touchent et rend le mouvement enregistré :
  - refusée si le mouvement est archivé ;
  - un mouvement ne peut pas être lié à lui-même : « Un mouvement ne peut pas être lié à lui-même. » ;
  - dans une transaction, ce que les champs donnés touchent est remplacé : catégories remplacées (`categoryIds`), règlements supprimés puis recréés (`allocations`), pièces remplacées (`libraryDocumentIds`, `projectResourceIds`), liens remplacés (`linkedEntryIds`), répétition réécrite (statut, règle, exceptions ou date d’exécution) ;
  - un lien n’est gardé qu’une fois, du côté enregistré : la liste envoyée (qui contient les liens dans les deux sens) devient les liens du mouvement, et les liens que d’autres mouvements avaient vers lui sont effacés ;
  - ses lignes données, les lignes d’autres mouvements liées au mouvement restent liées : décomposé, à son non réparti (l’écran, à sa première répartition, les passe sur sa première ligne : voir « Répartir » dans [Trésorerie](../../features/finances/treasury.md)) ;
  - lignes données : celles dont l’`id` est renvoyé sont mises à jour en place, les autres supprimées, les nouvelles créées (voir [Lignes](#lignes-de-répartition)) ;
  - règlements donnés : les documents réglés avant et après sont recalculés.
  - ce qui n’est plus tel qu’il a été pointé est dépointé, dans la même transaction (`unpointedBy`, voir [Pointage](#pointage)) ;
  - devenu prévu, ni lui ni ses lignes ne réalisent plus d’occurrence (`realizedForecastId` et `realizedDate` effacés) ; une prévision qui n’est plus répétée (devenue réelle, ou sans répétition) n’a plus d’occurrence réalisée (les mouvements et les lignes qui la réalisaient ne réalisent plus rien) ;
  - une prévision répétée ne prend aucune nouvelle exception sur un jour qu’un mouvement réel (ou une ligne d’un mouvement réel) réalise (celle que ce jour avait reste) : « Le 5 nov. 2026 a déjà une exception : changez-la ou choisissez d’autres jours. » (champ `exceptions`, `exceptionTakenRefusal`).
- Suppression (`deleteEntry`) : ses lignes et règlements sont supprimés en cascade, ses liens retirés ; les documents qu’il réglait redeviennent dus (`syncPaymentStatus`). Un mouvement réel qui réalisait une occurrence d’une prévision supprimé, l’occurrence est de nouveau attendue ; une prévision supprimée, les mouvements qui réalisaient ses occurrences restent, sans lien. Un mouvement archivé reste supprimable (règle commune, voir [Archivage](../cross-cutting/archiving.md#archiver-ou-supprimer)).
- Archivage / restauration : mutation générique, type `TREASURY_ENTRY`. Archivé, il reste compté partout (soldes, prévisionnel, budgets, relevés) mais n’est plus modifiable.

### Documents réglés (allocations)

- Chaque règlement vise exactement un document : un document Ordo (`documentId`) ou un document importé (`importedDocumentId`) : « Choisissez un document. » (la base le tient aussi : `TreasuryAllocation_one_document_check`)
- Montant positif (« Montant positif attendu. »), 99 999 999 au plus.
- Le document doit exister, ne pas être un devis et, pour un document Ordo, être validé (`FINAL`) ; sinon « Document » introuvable.
- Une entrée règle des factures, une sortie rembourse des avoirs : « Une entrée règle des factures, une sortie rembourse des avoirs. »
- La somme réglée ne dépasse pas la valeur absolue du mouvement : « Les documents réglés dépassent le montant du mouvement. »
- Un document Ordo réglé ne peut plus être supprimé (`onDelete: Restrict` sur le règlement) ; un document importé supprimé emporte ses règlements (`Cascade`).

### Éléments archivés donnés à un mouvement

`assertNoNewArchived` (et, pour les catégories du mouvement, `activeIds` quand elles sont données) : un compte, une catégorie, un moyen de paiement, un tiers, un projet, un client, un contexte, une relation ou un document réglé **archivé** est refusé s’il est nouvellement donné au mouvement (ou à une ligne, ou à un règlement). Ceux que le mouvement avait déjà restent valides. Une catégorie, un contexte, un projet ou un tiers déjà présent sur le mouvement ou sur l’une de ses lignes reste accepté partout dans le mouvement. Ce qu’apportent des mouvements mis dans une répartition (ou une prévision réalisée) reste accepté, archivé ou non : c’était déjà le leur.

## Lignes de répartition

Sources : `treasury.ts` (`assertLines`, `saveLines`), schéma `treasuryEntryLineSchema`, `splitAmounts`.

| Champ                              | Règle                                                                                                                                                                                                                                   |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                               | Ligne gardée (ses liens restent) ; doit appartenir au mouvement modifié, sinon « Ligne » introuvable. Absent : nouvelle ligne.                                                                                                          |
| `label`                            | Facultatif, 250 caractères (`TEXT_MAX`).                                                                                                                                                                                                |
| `mode`                             | `AMOUNT` (montant signé) ou `PERCENT` (pourcentage signé du montant du mouvement).                                                                                                                                                      |
| `value`                            | Non nulle ; au plus 99 999 999 en montant (« Montant trop grand. »), 1 000 en pourcentage (« 1 000 % au plus. »).                                                                                                                       |
| `memberId` / `relationId`          | Pour un membre ou une relation, pas les deux : « Un membre ou une relation, pas les deux. » (la base aussi : `TreasuryEntryLine_member_or_relation_check`). Aucun des deux : l’utilisateur de l’app (« Moi »). Doivent exister (« Membre », « Relation »).                                              |
| `loan`                             | Prêt ; seulement avec une relation : « Un prêt se fait avec une relation. »                                                                                                                                                             |
| `date`                             | Jour propre de la ligne (achat payé par carte à débit différé) ; absent : le jour du mouvement.                                                                                                                                         |
| `categoryIds`                      | Catégories de la ligne, un ensemble (aucune : vide ; doublons retirés, 50 au plus), de n’importe quel sens ; doivent exister (« Catégorie »).                                                                                         |
| `contextId`                        | Facultatif (aucun : « Quotidien »), doit exister (« Contexte »).                                                                                                                                                                        |
| `projectId`                        | Facultatif, doit exister.                                                                                                                                                                                                               |
| `counterpartyId`                   | Tiers de la ligne (le commerçant d’un achat payé par carte à débit différé), facultatif ; doit exister (« Tiers » introuvable) et ne pas être nouvellement archivé ; un tiers supprimé laisse la ligne sans tiers (`SetNull`).          |
| `url`                              | Lien de la ligne, comme celui d’un mouvement : http ou https (« Lien invalide (http ou https). ») ; vide = null.                                                                                                                        |
| `pointed`                          | Ligne d’un mouvement réel seulement, jamais envoyé avec la ligne : pointée sur un relevé (l’achat sur le relevé de la carte à débit différé), à part de son mouvement ; changé par [Pointer](#pointage) seul. Une ligne gardée garde son pointage, une nouvelle ligne n’est pas pointée. |
| `realizedForecastId` / `realizedDate` | Jamais envoyés, lecture seule : la prévision répétée dont la ligne réalise une occurrence et le jour de la règle de cette occurrence (posés par [Réaliser une prévision](#réaliser-une-prévision) dans un mouvement réel ou par [Mettre dans une répartition](#mettre-dans-une-répartition)) ; une ligne gardée les garde ; la prévision supprimée, elle ne garde rien (`SetNull`). Avec `realizedPart` et `realizedLineId`, comme un mouvement. |
| pièces                             | 50 au plus de chaque sorte (« 50 documents maximum. »).                                                                                                                                                                                 |
| `linkedLineIds` / `linkedEntryIds` | Lignes liées : 500 au plus (« 500 liens maximum. », autant que de lignes d’une répartition, toutes pouvant viser la même) ; mouvements liés : 50 au plus (« 50 liens maximum. »).                                                                                                                                                                                              |

- Montant d’une ligne en centimes : `lineCents` = sa valeur, ou le pourcentage du montant du mouvement (`percentOf`). Ce que les lignes laissent est le « non réparti » (`remainder` de `splitAmounts`) ; il n’a ni catégorie ni bénéficiaire propre et compte comme celui de l’utilisateur.
- Ordre : la position de la ligne est son rang dans la liste envoyée.
- Liens d’une ligne : vers d’autres lignes (de son mouvement aussi : deux lignes d’un même mouvement peuvent être liées), ou vers d’autres mouvements : un mouvement sans lignes en entier, un mouvement décomposé par son **non réparti** (ce que ses lignes laissent ; le lien ne compense rien quand elles ne laissent rien). Refus : « Une ligne ne se lie pas à elle-même. », « Une ligne ne se lie pas à son propre mouvement : liez l’une de ses lignes. », « Ligne liée » / « Mouvement lié » introuvables. Une ligne retirée emporte les liens que les autres lignes du mouvement avaient vers elle.
- Une entrée et une sortie liées d’un même mouvement se compensent comme celles de deux mouvements : les graphiques, les totaux de la page Mouvements et la note du relevé PDF comptent les lignes une par une ([Liens entre mouvements](#liens-entre-mouvements)).
- Au niveau du mouvement, un mouvement décomposé ne peut pas être lié à un autre mouvement (ni l’un à lui, ni lui à l’un) : « Un mouvement décomposé se lie par ses lignes. » ; seules des lignes se lient à son non réparti.
- Mise à jour d’une ligne gardée : ses pièces et liens sont remplacés par ceux envoyés et les liens que d’autres lignes avaient vers elle sont effacés (le lien est gardé une fois, depuis la ligne enregistrée). Les liens entre lignes d’un même mouvement sont écrits une fois toutes ses lignes enregistrées, une fois chacun, qu’une seule des deux ou les deux les donnent (`saveLines`) : l’écran envoie un lien entre deux lignes d’un mouvement des deux côtés, ou d’aucun pour le retirer (`symmetricLinks`).
- Une ligne supprimée (retirée de la répartition, ou avec son mouvement) qui réalisait une occurrence : l’occurrence est de nouveau attendue.
- Suppression en cascade avec le mouvement. Un membre, une relation, un contexte, un projet ou un tiers supprimé laisse la ligne sans cette valeur (`SetNull`) ; une catégorie supprimée est retirée de ses catégories, les autres restent.

## Pointage

Sources : `apps/api/src/services/treasury/treasury-pointing.ts` (`setPointed`, `unpointedBy`), schéma `treasuryPointingSchema`, mutation `pointTreasuryItems(entryIds, lineIds, pointed)`. Écran : [Colonne « Pointé »](../../features/finances/treasury.md#colonnes-des-mouvements).

- Pointer, c’est cocher un mouvement réel retrouvé sur le relevé de son compte, ou une ligne d’un mouvement réel retrouvée sur un relevé (les achats d’une carte à débit différé sur le relevé de la carte). Le pointage d’un mouvement et ceux de ses lignes sont indépendants : le prélèvement de la carte pointé sur le relevé de la banque, chaque achat pointé sur le relevé de la carte.
- `pointTreasuryItems` pointe (`pointed: true`) ou dépointe des mouvements (`entryIds`) et des lignes (`lineIds`), chacun une fois, au moins un en tout (« Choisissez au moins un mouvement ou une ligne. ») ; tout ou rien. Refus : un mouvement inconnu (« Mouvement » introuvable, sous `entryIds`), une ligne inconnue (« Ligne » introuvable, sous `lineIds`), une prévision (« Seul un mouvement réel se pointe. »), une ligne d’une prévision (« Seule une ligne d’un mouvement réel se pointe. »), un mouvement archivé ou une ligne d’un mouvement archivé (« Élément archivé… »). Elle rend les mouvements changés (ceux donnés et ceux des lignes données).
- Une prévision n’est jamais pointée : la base le refuse (`TreasuryEntry_pointed_actual_check`) ; un mouvement passé en prévu est dépointé, et ses lignes.
- Une modification qui change ce qui figure sur un relevé dépointe, dans la même transaction (`updateEntry`, `unpointedBy`) : le mouvement dont le compte, la date d’exécution ou le montant change ; une ligne gardée dont le montant (en centimes : une ligne en pourcentage suit le montant de son mouvement) ou le jour (le sien, sinon celui du mouvement) change. Le reste (libellé, catégories, unité d’une ligne sans changer son montant…) ne dépointe rien.
- Ce qui est créé n’est pas pointé : un mouvement saisi, dupliqué, importé d’un relevé ([Import](#import-de-relevé-bancaire)) ou né d’une prévision réalisée ; les lignes créées par une prévision réalisée dans un mouvement.
- Mettre dans une répartition, grouper, copier : voir [Mettre dans une répartition](#mettre-dans-une-répartition).
- Aucun solde pointé n’est calculé.

## Liens entre mouvements

- Les liens sont réciproques à l’affichage : `linkedEntries` d’un mouvement = ses liens + ceux qui le visent, triés par date ; `linkedLines` d’une ligne idem ; `linkedByLines` = lignes d’autres mouvements liées au mouvement (à tout le mouvement ; décomposé, à son non réparti ; données par la ligne, ou par le mouvement : `linkedLineIds`). Un mouvement lié à une ligne (`linkedEntries` d’une ligne) donne aussi son non réparti quand il est décomposé (`remainder`, signé ; aucun : non décomposé).
- Compensation (`offsetLinkedMovements`, `packages/shared/src/accounting/treasury.ts`) : dans chaque groupe de mouvements liés (directement ou par d’autres) d’une même période, le plus petit des totaux d’entrées et de sorties est retiré des deux, au prorata de chaque mouvement. Une entrée liée à une sortie de même montant et de même période comptent toutes deux zéro ; les mouvements non liés gardent leur montant.
- Elle se fait part par part (`linkedEntryParts`, même fichier), pour les graphiques, les totaux de la page Mouvements et le relevé PDF : une part par ligne d’un mouvement décomposé (à son jour propre s’il en a un) et une pour ce que ses lignes laissent s’il n’est pas nul ; un mouvement sans lignes, une part entière. Tous les liens comptent : mouvement à mouvement, ligne à ligne (de deux mouvements ou d’un même mouvement), ligne à mouvement (un mouvement sans lignes en entier ; un décomposé, sa part non répartie seule ; rien s’il n’en laisse pas). Un lien vers un mouvement hors de ceux comptés (hors des lignes affichées, de la période) ne compense rien. Les totaux de la page Mouvements et la note du relevé (`linkedEntryTotals`) comptent aussi part par part : entrées = ce qui reste des parts positives, sorties = ce qui reste des parts négatives ; une ligne de sens opposé à son mouvement compte donc dans l’autre sens (« Courses » −100 € avec un Avoir +5 € : entrées 5 €, sorties 105 €), et deux lignes liées d’un même mouvement se compensent dans ces totaux. Le montant compensé est ce que perdent les entrées (les sorties perdent autant), jamais négatif. Exemples : la compensation en miroir de « Courses » −100 € (Pour Paul −60 €, Avoir +5 €, −45 € non répartis) compense tout, ses lignes liées et son non réparti (sa ligne « Courses » +45 € est liée au non réparti de « Courses ») : entrées 0 €, sorties 0 €, 110 € compensés. Seuls les Avoirs liés (+5 € et −5 €) : entrées 105 €, sorties 105 €, 5 € compensés.
- Compensation d’un mouvement décomposé (« Créer une compensation », `compensationPrefill` et `mirrorLines`, `apps/web/src/features/treasury/lib/compensation.ts`) : il ne se lie pas en entier ; sa compensation est décomposée en miroir, envoyée avec sa création (`lines`) : une ligne par ligne (une ligne de 0 €, ou d’un pourcentage arrondi à 0 centime, n’est pas reprise), en montant, de son montant opposé (un pourcentage appliqué au montant du mouvement : `splitAmounts`), avec son libellé, son bénéficiaire (membre ou relation, et son prêt : le miroir d’un prêt est son remboursement), ses catégories, son contexte, son projet et son tiers, liée à elle (`linkedLineIds` de la ligne) ; ce qui en est archivé n’est pas repris (une nouvelle ligne ne peut pas le prendre ; sans sa relation, pas de prêt) ; ni son jour propre, ni son lien, ni ses pièces, ni ses autres liens, ni son pointage. Ce que ses lignes laissent (non réparti), s’il n’est pas nul, devient une ligne opposée de son libellé, sans catégorie, liée au mouvement (`linkedEntryIds` de la ligne : à son non réparti), sauf si la répartition passait 500 lignes (il reste alors non réparti : même montant, sans lien). La compensation elle-même n’a ni catégories ni liens (décomposée, elle les porte sur ses lignes). Aucune ligne à refléter (toutes à 0 €) : la compensation n’est pas décomposée, et sans lien (un mouvement décomposé ne se lie pas à un autre mouvement). Une prévision simple réalisée en partie ne garde que ses parts non réalisées (son montant diminué d’autant) : sa compensation en est le miroir entier, toutes ses lignes et tout son montant tels qu’ils sont, comme pour un mouvement non décomposé. Exemple : « Courses » −100 € = Pour Paul −60 € + Avoir +5 €, −45 € non répartis : « Compensation : Courses » +100 € = Pour Paul +60 € (liée à Pour Paul) + Avoir −5 € (liée à Avoir) + Courses +45 € (liée à « Courses › Non réparti »). Prévision réalisée ensuite : ses lignes et leurs liens passent au mouvement réel ([Réaliser une prévision part par part](#réaliser-une-prévision-part-par-part)).
- Recherche de mouvements à lier (`treasuryEntrySearch`) : libellé contenant le texte (insensible à la casse), plus récents d’abord, 20 par défaut, 50 au plus.

## Prévisions

### Réaliser une prévision

Source : `realizeForecast` (`treasury.ts`), mutation `realizeTreasuryForecast(id, occurrence, date, amount, intoEntryId?)`.

- La prévision doit exister et être `FORECAST` (sinon « Prévision » introuvable) et ne pas être archivée.
- Un mouvement réel est créé avec la date et le montant donnés (signé par le client), et les champs de la prévision : compte, libellé, catégories, contexte, moyen, client, tiers, projet, note, lien. Une prévision décomposée se réalise toujours par ses parts (voir [Réaliser une prévision part par part](#réaliser-une-prévision-part-par-part) : toutes ses parts, c’est toute l’occurrence) ; les pièces du mouvement entier ne sont pas reprises ; aucun document réglé. Liens : une prévision simple (supprimée) donne ses liens au mouvement réel (ses mouvements liés, les lignes d’autres mouvements liées à elle, et les liens de ses lignes à ses lignes) : une compensation saisie en prévision garde son lien une fois réalisée ; une prévision répétée garde les siens.
- Les éléments archivés que la prévision avait déjà restent acceptés.
- Prévision répétée : seule une occurrence encore attendue se réalise (ni supprimée, ni annulée, ni déjà réalisée, un jour de sa règle) : sinon « Cette occurrence n’est pas attendue. » (champ `occurrence`, `NOT_EXPECTED`).
- Prévision répétée (`realizationOf`) : elle reste ; le mouvement réel garde la prévision et le jour de la règle réalisé (`realizedForecastId`, `realizedDate` = `occurrence`). Ses occurrences réalisées se lisent depuis ces mouvements et depuis les lignes de mouvements réels qui en réalisent (`realizations` et `lineRealizations`, lus ensemble : `REALIZATIONS`), jamais parmi ses exceptions : une occurrence réalisée a eu lieu, elle compte dans « N fois » (la série ne s’allonge pas) et n’est plus attendue (prévisionnel, solde et courbe, budgets, import d’un relevé). La prévision n’est pas modifiée : l’exception « modifiée » que ce jour avait (la sienne, ou celle d’une période qui le couvre) reste ; le jour réalisé l’emporte sur elle tant que le mouvement réel existe (ni attendu, ni compté). Pour défaire : supprimer le mouvement réel (ou le passer en prévu) ; l’occurrence est de nouveau attendue telle que ses exceptions la donnent (une modifiée avec son autre montant).
- Un jour réalisé qui n’est plus un jour de la règle (la règle a changé depuis : premier jour, rythme, « Celle-ci et les suivantes ») garde son lien ; il n’empêche rien (aucune occurrence ce jour-là) et se lit « réalisée (hors de la règle) » parmi les exceptions.
- Prévision simple : elle est supprimée ; le mouvement réel ne garde aucun lien vers elle.

### Réaliser une prévision part par part

Source : `realizeForecast` avec `parts` (`ChosenParts`), `realizeParts` (`treasury.ts`) ; mutation `realizeTreasuryForecast(…, partLineIds?, partRest?)` ; `pendingParts`, `forecastOccurrences` (`packages/shared/src/accounting/treasury.ts`).

- Les parts d’une occurrence d’une prévision décomposée sont ses lignes et ce qu’elles laissent (le non réparti, s’il n’est pas nul), leurs montants ceux de `splitAmounts` sur le montant de l’occurrence (une « modifiée » : les pourcentages de son autre montant, les montants fixes, le reste la différence). Exemple : « Loyer + charges » −900 € = Loyer −800 € + Charges −100 €.
- On peut en réaliser une partie (`partLineIds`, `partRest`) ; sans eux, toutes celles encore attendues. Une part déjà réalisée ou absente est refusée : « Choisissez des parts encore attendues. ».
- Une prévision décomposée se réalise toujours ainsi, même toutes ses parts à la fois : chaque part réalisée garde son lien (`realizedPart` `LINE` avec `realizedLineId`, ou `REST`). Montants, quand le montant réel diffère de l’attendu : une part en montant garde le sien ; une part en pourcentage prend son pourcentage de l’occurrence telle que payée (son montant décalé de l’écart entre le montant réel et ce qu’attendaient les parts réalisées : toutes réalisées, le montant réel ; un pourcentage de montant nul reste un pourcentage) ; l’écart va au non réparti s’il est réalisé avec elles (une ligne « Non réparti » de cet écart ; écart nul : le non réparti est soldé quand même, porté par la dernière part réalisée, `realizedWithRest`, sans ligne de 0 € : l’occurrence n’attend plus rien, une prévision simple est supprimée ; supprimer ce qui le porte le rend de nouveau attendu), sinon il n’est pas réparti : nouveau mouvement, son non réparti (sans catégorie) ; dans un mouvement, une ligne de plus en montant, du libellé de la prévision, sans catégorie ni lien (aucune si l’écart est nul). Exemples : Loyer −800 € et Charges −100 € (montants), réel −950 € : Loyer −800 €, Charges −100 €, −50 € non réparti ; Loyer −800 € et non réparti −100 €, réel −950 € : Loyer −800 €, non réparti −150 €. L’import d’un relevé suit la même règle. Une part prend les champs de sa ligne, sauf sa date propre (c’est le jour réalisé qui compte : une ligne datée de janvier ne fait pas compter en janvier l’occurrence de juin). Dans un mouvement réel (`intoEntryId`) : une ligne par part (ce que les lignes laissent : une ligne du libellé de la prévision, sans catégorie). Sinon un nouveau mouvement réel : une seule part sans bénéficiaire, un mouvement de ses champs (son libellé, sinon celui de la prévision ; ses catégories, son contexte, son projet, son tiers, sinon celui de la prévision, son lien, ses pièces) ; sinon un mouvement décomposé de ces parts.
- Une occurrence est réalisée quand toutes ses parts le sont ; jusque-là la prévision n’attend que les parts non réalisées (prévisionnel et ses contextes, solde et courbe, budgets avec les catégories et le contexte de chaque part, import d’un relevé) : `forecastOccurrences` rend le montant encore attendu et les parts (`pending`).
- Supprimer ce qui réalise une part (la ligne, le mouvement) la rend de nouveau attendue.
- Une ligne de la prévision supprimée depuis : sa part reste réalisée (`realizedLineId` vidé par la base, `realizedPart` `LINE` gardé) ; ce qu’elle attendait, gardé à la réalisation (`realizedExpected`), n’est plus attendu (sans cela, il passerait dans ce que les lignes laissent et serait attendu deux fois) : il est retiré de ce que les lignes laissent jusqu’à 0, jamais au-delà (la prévision diminuée depuis n’attend pas d’argent dans l’autre sens).
- Une prévision simple dont les liens relient ses propres lignes : réalisée, ces liens relient les lignes créées (dans un mouvement réel comme dans un nouveau mouvement, import compris).
- Prévision répétée : elle reste, ses liens aussi. Prévision simple : elle garde ses parts non réalisées : ses lignes réalisées en sont retirées (leurs liens vont avec elles), son non réparti réalisé, les lignes liées à lui vont avec lui (à la ligne qui le réalise, ou à celle qui le solde sans ligne propre, `realizedWithRest`, ou au nouveau mouvement quand il en est la seule part) et ne sont plus liées à la prévision, son montant diminué d’autant, ses lignes en pourcentage deviennent des montants (elles gardent le leur) ; toutes réalisées, ou ce qui reste valant 0 € (un montant ne peut pas être nul), elle est supprimée (ses liens vont au mouvement réel, voir au-dessus).
- L’import d’un relevé réalise d’un coup toutes les parts encore attendues (`realizeForecast` sans `parts`).
- Le tout dans une transaction. Une occurrence réalisée sans lien (données plus anciennes) reste une occurrence supprimée.
- Dans un mouvement réel (`intoEntryId`, `realizeIntoSplit` de `treasury-moves.ts`) : au lieu d’un nouveau mouvement, la prévision devient des lignes de la répartition de ce mouvement, comme un mouvement qu’on y met ([Mettre dans une répartition](#mettre-dans-une-répartition) : non décomposée, une ligne de son libellé, du montant donné, datée du jour donné s’il n’est pas celui du mouvement ; décomposée, une ligne par part, le montant donné partagé entre elles) ; ses champs (catégories, contexte, projet, tiers, lien) et ceux de ses lignes suivent, ses pièces du mouvement entier ne sont pas reprises ; ses liens : ceux d’une prévision simple vont aux lignes créées (ceux du mouvement entier à la première, ceux d’une ligne à la sienne ; un lien vers le mouvement qui la prend ou l’une de ses lignes est retiré, comme dans [Mettre dans une répartition](#mettre-dans-une-répartition)), une prévision répétée garde les siens ; sa description suit celle du mouvement (« Libellé : description »). Prévision répétée : la ligne créée garde la prévision et le jour de la règle (`realizedForecastId`, `realizedDate`, toute l’occurrence) ; une décomposée, chaque ligne la part qu’elle réalise (voir [Réaliser une prévision part par part](#réaliser-une-prévision-part-par-part)) : l’occurrence est réalisée tant que toutes ses parts le sont. Prévision simple : supprimée. Le mouvement doit exister, être réel et non archivé : « Choisissez un mouvement réel. », « Élément archivé… ». Mêmes refus qu’au-dessus (`NOT_EXPECTED`…) ; 500 lignes au plus (« 500 lignes maximum. »). La mutation rend le mouvement réel qui la prend.

### Mettre dans une répartition

Source : `moveEntriesIntoSplit` (`apps/api/src/services/treasury/treasury-moves.ts`), schéma `moveIntoSplitSchema`, mutation `moveTreasuryEntriesIntoSplit(entryIds, targetId, copy?)`. Cas d’usage : les achats par carte à débit différé saisis un par un, puis le prélèvement mensuel de la carte : les achats deviennent des lignes de sa répartition, pour ne pas compter deux fois.

- Mouvement qui les prend (`targetId`) : existant, non archivé, pas parmi ceux déplacés : « Choisissez un mouvement réel. » (introuvable), « Élément archivé… », « Choisissez un mouvement qui n’est pas parmi ceux déplacés. » (vérifié d’abord). Ce qu’il peut être (`splitTargetKind`) : des mouvements réels parmi ceux déplacés, seulement un mouvement **réel** : « Un mouvement réel ne va que dans un mouvement réel. » (une prévision, répétée ou non ; un mélange de mouvements réels et de prévisions simples aussi) ; seulement des prévisions simples, un mouvement réel ou une **prévision non répétée** (« Choisissez un mouvement réel ou une prévision non répétée. » pour une prévision répétée) : elle prend leurs lignes, à leurs dates, comme un mouvement réel (une prévision simple ne réalise aucune occurrence et n’est pas pointée : ses lignes ne portent ni l’une ni l’autre). Des mouvements réels et des prévisions simples ensemble vont dans un mouvement réel. Sans lignes avec des catégories, un contexte ou un projet à lui : ce qu’il garde (son montant moins celui des lignes qui arrivent) devient une ligne de plus, la première, de son libellé, avec ses catégories, son contexte et son projet, en montant ; rien n’est donné aux lignes qui arrivent ; ce reste peut être de l’autre sens (−500 € qui reçoit −600 € : une ligne de +100 €) ; nul, il est refusé : « Le reste de « X » serait nul : ses catégories, son contexte ou son projet n’auraient plus de ligne. Retirez-les d’abord. » (copie comprise ; aussi pour une prévision réalisée dans ce mouvement).
- Mouvements déplacés (`entryIds`, au moins un : « Choisissez au moins un mouvement. », chacun une fois) : existants (« Mouvement » introuvable), non archivés, pas une prévision répétée : « Une prévision répétée se réalise par « Réaliser ». » (une prévision simple peut être déplacée). Ils sont pris par date, puis par création.
- Chaque mouvement devient des lignes (`movedLines`), en montants (`AMOUNT`), après les lignes du mouvement qui les prend :
  - non décomposé : une ligne de son libellé et de son montant signé, avec ses catégories, son contexte, son projet, son tiers, son lien, ses pièces, ses liens et l’occurrence qu’il réalise ;
  - décomposé : une ligne par ligne, de son montant (les pourcentages appliqués à son montant : `splitAmounts`), avec ses propres champs (bénéficiaire, prêt, catégories, contexte, projet, pièces, liens, occurrence réalisée) ; sans libellé, tiers ou lien propres, ceux du mouvement ; puis ce qu’elles laissent (non réparti, s’il n’est pas nul) en une ligne de son libellé, sans catégorie, contexte ni projet ; une ligne de montant nul n’est pas reprise ; l’occurrence qu’il réalise va à sa première ligne qui n’en réalise pas ;
  - date : la date propre de la ligne, sinon la date du mouvement si elle n’est pas celle du mouvement qui les prend (sinon aucune) ;
  - pointage : chaque ligne garde celui de ce qu’elle remplace (un mouvement non décomposé : le sien ; une ligne : la sienne ; ce qu’elles laissent : celui du mouvement). Le mouvement qui les prend garde le sien ; la ligne de ce qu’il garde (au-dessus) n’est pas pointée.
- Un mouvement qui les prend sans lignes devient décomposé : les nouvelles lignes gardent exactement leurs propres valeurs ; ses pièces et ses liens, qu’un mouvement décomposé porte sur ses lignes, passent sur la première (`withOwnParts`) : la sienne quand il en a une (au-dessus), sinon la première qui arrive ; les lignes d’autres mouvements liées à lui vont à la sienne quand il en a une, sinon restent sur lui, liées à son non réparti (sa part à lui). Un mouvement qui les prend déjà décomposé garde les lignes liées à son non réparti (qui diminue d’autant ; s’il n’en reste rien, elles ne compensent plus rien).
- Un mouvement décomposé qui réalise une occurrence alors que chacune de ses lignes en réalise déjà une est refusé (une ligne n’en réalise qu’une) : « « X » réalise une prévision et chacune de ses lignes aussi : réalisez-la autrement, ou retirez l’une de ces réalisations. ».
- Une ligne en pourcentage dont le montant arrondi est nul est gardée, en pourcentage du mouvement qui la prend, de la même part (`relativePercent` : 4 décimales, au moins 0,0001 % de son signe) : une valeur ne peut pas être nulle. Ce minimum peut donner un centime sur un très gros montant.
- Liens (`resolvedLinks`) : les liens d’un mouvement ou d’une ligne déplacés, dans les deux sens, restent avec la ligne qui le remplace (les liens au mouvement entier aussi : ceux d’un mouvement sans lignes, sur sa ligne ; ceux d’un mouvement décomposé, liés à son non réparti, sur la ligne de son non réparti ; s’il n’en laisse pas, ils sont retirés, comme les liens d’autres lignes déplacées avec lui vers ce mouvement : ils ne compensaient rien) ; un lien vers un autre mouvement (ou une ligne) déplacé avec lui va à la ligne qui le remplace, et un lien vers une ligne du mouvement qui les prend reste : des lignes d’un même mouvement peuvent être liées ; seul un lien vers le mouvement qui les prend, en entier, est retiré (une ligne ne se lie pas à son propre mouvement).
- Vont au mouvement qui les prend : les documents réglés (même sens : « Une entrée règle des factures, une sortie rembourse des avoirs. » ; leur somme avec les siens ne dépasse pas son montant : « Les documents réglés dépassent le montant du mouvement. » ; leur statut de paiement recalculé, `syncPaymentStatus`), la description (« Libellé : description » de chacun, à la ligne, après la sienne ; 65 536 caractères au plus : « Texte trop long. »), les commentaires, les listes d’achats. Le moyen de paiement et le client sont perdus (une ligne n’en a pas ; l’écran les liste).
- 500 lignes au plus : « 500 lignes maximum. ».
- Puis les mouvements déplacés sont supprimés. Le tout dans une transaction (`inTransaction`), tout ou rien : un refus ne change rien. La mutation rend le mouvement qui les prend.
- Copier (`copy`) : les mouvements restent tels quels ; leurs copies deviennent les lignes, comme ci-dessus, avec ce que reprend « Dupliquer » (`copiedSource`) : libellé, montant (un décomposé : ses lignes et ce qu’elles laissent), date, catégories, contexte, projet, tiers, lien, pièces ; ni liens, ni occurrence réalisée, ni documents réglés, ni description, ni commentaires, ni listes d’achats, ni pointage (les lignes copiées ne sont pas pointées, les mouvements copiés gardent le leur). Le mouvement qui les prend peut alors être réel ou une prévision non répétée, quels que soient les mouvements copiés : « Choisissez un mouvement réel ou une prévision non répétée. ». Les mouvements copiés peuvent être archivés ou des prévisions répétées (une ligne de leur montant de base).

### Grouper

Source : `groupEntries` (`treasury-moves.ts`), schéma `groupEntriesSchema`, mutation `groupTreasuryEntries(entryIds, accountId, date, label, amount, copy?)`.

- Au moins deux mouvements : « Choisissez au moins deux mouvements. » ; mêmes refus que pour [Mettre dans une répartition](#mettre-dans-une-répartition) (existants, non archivés, pas une prévision répétée ; copiés : archivés et répétés acceptés).
- Un nouveau mouvement, non pointé, est créé (compte requis, existant et non archivé ; date ; libellé requis ; montant signé non nul), puis les mouvements y sont mis comme dans [Mettre dans une répartition](#mettre-dans-une-répartition), dans la même transaction.
- Son statut : réel si tous sont réels, prévu si tous sont des prévisions (simples, ou répétées copiées) ; un mélange est refusé, copie comprise : « Groupez des mouvements réels, ou des prévisions simples. ». Un groupe de prévisions prend ses lignes bien qu’il ne soit pas réel.
- Copier (`copy`) : les mouvements restent, leurs copies sont les lignes (comme dans [Mettre dans une répartition](#mettre-dans-une-répartition)).
- La mutation rend le nouveau mouvement.

### Liste des prévisions

`forecastEntries` : toutes les prévisions (une répétée apparaît une fois) et les mouvements réels datés après aujourd’hui, par date croissante.

## Prévisionnel

Source : `treasuryProjection(today, from, until, accountId?)` (`treasury.ts`) ; la requête GraphQL `treasuryProjection(from, until, accountId?, perAccount?)` prend aujourd’hui à Paris côté API (`parisToday()`), comme le champ `overdue` des documents et les factures à relancer : badges, liste et prévisionnel lisent toujours le même jour. Écran : voir [Onglet « Prévisionnel »](../../features/finances/treasury.md#onglet--prévisionnel-).

### Comptes comptés

- Sans `accountId` : les comptes **non archivés**, par position ; tous les documents et toutes les factures récurrentes.
- Avec `accountId` : ce compte seul, archivé ou non (un id inconnu : aucun compte, solde 0). Ses mouvements et prévisions, et les documents (`INVOICE`, `CREDIT_NOTE`, `IMPORTED`) et factures récurrentes (`RECURRING_INVOICE`, par leur modèle) dont c’est le compte d’encaissement ; ceux sans compte d’encaissement, ou d’un autre compte, ne sont pas repris.
- `accountId` d’un mouvement attendu : son compte, ou le compte d’encaissement d’un document ou du modèle d’une récurrente (aucun : `null`). Un mouvement attendu compte dans la courbe de ce compte et dans celle de tous les comptes ; sans compte compté (aucun, ou archivé), dans celle de tous les comptes seulement.

### Mouvements attendus (`items`)

Seuls les comptes comptés sont pris en compte.

| Origine (`kind`)          | Ce qui est repris                                                                                                                                                                                                                                         | Date attendue                                                       | Montant                           |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------- |
| `FORECAST`                | Prévisions des comptes ouverts. Répétée : ses occurrences encore attendues de son premier jour à `until` (`forecastOccurrences` avec `overdue`, `expectedOccurrences` : une passée, ni annulée ni réalisée, est en retard ; une annulée ou réalisée par un mouvement réel (ou une ligne d’un mouvement réel) n’est pas reprise ; une modifiée compte pour son autre montant, celui de son exception). Simple : sa date si elle est au plus `until`.                                                                      | Sa date ; passée : aujourd’hui (`overdue`).                         | Celui de la prévision.            |
| `ACTUAL`                  | Mouvements réels datés après aujourd’hui et au plus `until`.                                                                                                                                                                                              | Sa date.                                                            | Le sien.                          |
| `INVOICE` / `CREDIT_NOTE` | Documents Ordo validés encore dus (`documentBalances`, solde > 0). Libellé « Facture N — client » / « Avoir N — client », le nom du client coupé pour tenir en 250 caractères (`fitName`).                                                                | Le jour où il est payable (`payableOn` : échéance, sinon date d’émission) ; passé : aujourd’hui. `overdue` : une facture en retard selon la règle de la facturation (`isInvoiceLate`, voir [Retard](accounting.md#retard)) ; un avoir passé est attendu aujourd’hui (`overdue`) sans être en retard. | Reste dû ; négatif pour un avoir. |
| `IMPORTED`                | Documents importés non soldés (`importedBalances`). Libellé avec « (importé) ».                                                                                                                                                                           | Idem.                                                               | Idem.                             |
| `RECURRING_INVOICE`       | Factures récurrentes actives, non archivées, avec une prochaine date : leurs factures pas encore émises, de `nextDate` à `until` (celles à émettre des dates passées comprises : aucune n’est émise automatiquement) (`recurringPayments` : sauf les annulées ; une modifiée à son autre jour d’émission), payées après le même délai que leur modèle (échéance − émission du modèle), celles payées après `until` écartées. Libellé « [nom] — client », coupé à 250 caractères. | Date de paiement ; passée : aujourd’hui (jamais en retard).        | Total TTC du modèle.              |

- `parts` : le montant par contexte, comme le comptent les budgets (`entryParts`) : un mouvement non décomposé dans son contexte, un décomposé ligne par ligne dans le contexte de chacune (un pourcentage du montant de l’occurrence) et ce qu’elles laissent sans contexte ; un document ou une facture récurrente sans contexte (« Quotidien »). Les graphiques le lisent pour les mouvements attendus.
- `occurrenceDate` : le jour de la règle d’une occurrence d’une prévision ou d’une facture récurrente (celui où s’écrit son exception) ; `null` pour les autres.
- `payerName` : client ou tiers du mouvement, client du document (ou nom de client saisi sur un importé).
- `archived` : le mouvement ou le document est archivé ; il compte quand même (argent réel) ; écran : voir [Actions du prévisionnel](../../features/finances/treasury.md#actions-du-prévisionnel).
- Tri : par date attendue, puis montant décroissant.
- Sommes à encaisser (`receivablesOf`, `apps/web/src/features/treasury/lib/receivables.ts`), lues sur ces mouvements : « À encaisser » = somme des montants positifs des `INVOICE` et `IMPORTED` ; « En retard » = les mouvements attendus en retard de montant positif, hors `FORECAST` : les factures en retard (une seule règle, voir [Retard](accounting.md#retard)) ; une facture récurrente n’est jamais en retard. Les tuiles du tableau de bord de la trésorerie (compte choisi), celles du tableau de bord de la facturation et la tuile « À encaisser » de l’accueil (tous les comptes, sur la période par défaut : `useReceivables`) les montrent ; c’est le seul calcul de ces sommes.

### Solde et courbe

- `balance` : somme des soldes d’aujourd’hui des comptes comptés.
- `series` (un point par jour) :
  - passé, de `from` (ou aujourd’hui si `from` est après) jusqu’à aujourd’hui (ou `until` s’il est avant) : solde réel jour par jour (`forecast: false`). Un mouvement daté avant l’ouverture de son compte n’est pas compté ; un compte ouvert pendant la période ajoute son solde d’ouverture ce jour-là ;
  - si `until` est avant aujourd’hui, pas de partie prévue ;
  - sinon, à partir d’aujourd’hui : solde du jour + mouvements attendus aujourd’hui (dont les retards), puis jour par jour jusqu’à `until` (`forecast: true`). Aujourd’hui a donc un point réel et un point prévu.
- `accounts` (seulement avec `perAccount`, sinon vide : l’accueil, les tableaux de bord et les budgets n’en ont pas besoin) : pour chaque compte compté, dans le même ordre, `{ accountId, balance, series }` : son solde d’aujourd’hui et sa courbe, calculée comme `series` avec ses seuls mouvements réels et ses seuls mouvements attendus, documents encaissés sur lui compris (mêmes jours). La somme des courbes des comptes vaut `series` jusqu’à aujourd’hui ; ensuite `series` compte en plus les mouvements attendus sans compte (documents et récurrentes sans compte d’encaissement, ou encaissés sur un compte archivé). Les deux sont faites par `balanceSeries`.

## Catégories

Sources : `apps/api/src/services/treasury/treasury-settings.ts`, schéma `treasuryCategorySchema`, arbre générique `treeListService` ([Ordre](../cross-cutting/ordering.md)).

- Les catégories forment **un seul arbre**, sans sens : une même catégorie sert aux entrées comme aux sorties (un remboursement garde la catégorie de l’achat). Un mouvement, une ligne, un budget ou un réglage des factures en a **plusieurs** (un ensemble) : elles se combinent comme un groupe (« Équipement + Informatique », « Abonnement + Informatique »).
- Champs : `label` (requis, 250 caractères), `color` (facultative ; vide l’efface, omise la laisse), `parentId`.
- Modification (`updateTreasuryCategory`) : seuls les champs changés sont envoyés (`TreasuryCategoryPatch` : un parent omis la laisse où elle est, un parent `null` la met à la racine ; une couleur `null` ou vide l’efface), vérifiés comme la catégorie entière (`treeListService`).
- Le parent doit exister (« Catégorie parente ») ; une catégorie ne peut pas être rangée sous elle-même : « Un élément ne peut pas être rangé sous lui-même ni sous l’un de ses sous-éléments. »
- Rien n’est rangé sous une catégorie archivée (une catégorie déjà dessous y reste).
- Création : dernière parmi ses sœurs (même parent). Changement de parent : elle passe en dernier. Déplacement (`moveTreasuryCategory`) : sous une autre catégorie, ou à la racine, à un rang (dernier sans rang).
- Suppression (`deleteCategory`, en une transaction) : ses sous-catégories remontent à son parent ; elle est retirée des mouvements, des lignes, des budgets et des réglages des factures qui l’ont (leurs autres catégories restent) ; un budget dont elle était la seule catégorie est supprimé.
- Liste : par position ; `entryCount`, `lineCount`, `budgetCount` = nombre de mouvements, de lignes et de budgets qui l’ont ; `soleBudgetCount` = budgets dont elle est la seule catégorie (supprimés avec elle ; `soleBudgetCounts`, calculé pour toutes les catégories d’une requête en une fois).
- Archivage : liste de paramètres `TREASURY_CATEGORY`.
- Total d’une catégorie (graphiques, rapports) : chaque mouvement ou ligne qui l’a compte en entier, signé (une entrée ajoute, une sortie retire) ; un mouvement de plusieurs catégories compte donc dans chacune. Détail d’une catégorie dans un graphique : voir [Tableaux de bord](../resources/dashboards.md).
- Migration `20261207191000_treasury_category_sets` (données modifiées) : chaque catégorie d’un mouvement, d’une ligne, d’un budget ou des réglages des factures est devenue un ensemble d’une catégorie ; les deux arbres (entrées, sorties) n’en font plus qu’un, parents gardés ; deux catégories d’un même parent et d’un même libellé, l’une d’entrée et l’autre de sortie, sont renommées « X (entrée) » et « X (sortie) » ; les sœurs sont renumérotées, celles d’entrée d’abord ; le montant d’un budget d’une catégorie de sortie est devenu négatif.

### Catégories des factures et avoirs

`setInvoiceCategories` (`treasury-settings.ts`, mutation `setInvoiceTreasuryCategories(invoiceCategoryIds?, creditNoteCategoryIds?)`), stockées sur le profil de l’entreprise (`CompanyProfile.invoiceCategories`, `creditNoteCategories`), lues par `invoiceCategories()` (`services/accounting/company.ts`) :

- catégories des règlements de factures, catégories des remboursements d’avoirs : chacune un ensemble (vide : aucune, hors budget) ;
- seul l’ensemble donné est vérifié et écrit (l’autre, omis, ne change pas) ; chaque catégorie doit exister (« Catégorie » introuvable) ; une catégorie archivée ne peut pas être nouvellement choisie, mais celles déjà choisies restent ;
- elles servent au rapport de budgets (ce qui est attendu des factures et avoirs) et à `recordDocumentPayment`.

## Moyens de paiement

Source : `treasury-settings.ts`, schéma `treasuryPaymentMethodSchema`.

- Champs : `label` (requis, 250), `incoming`, `outgoing` ; au moins un sens : « Choisissez au moins un sens. »
- Création en dernière position. Modification refusée s’il est archivé ; seuls les champs changés sont envoyés (`TreasuryPaymentMethodPatch`), vérifiés comme le moyen entier, seuls eux écrits.
- Retirer un sens utilisé est refusé (vérifié quand ce sens est retiré) : « Des entrées utilisent ce moyen de paiement. » (entrées = montant > 0), « Des sorties utilisent ce moyen de paiement. »
- Suppression : ses mouvements le perdent (`SetNull`).
- `assertMethodFor(methodId, incoming)` : vérifie qu’un moyen sert le sens d’un mouvement (utilisé aussi par les règlements de documents).

## Tiers

Source : `treasury-settings.ts`, schéma `treasuryCounterpartySchema`.

- Émetteur ou destinataire qui n’est pas un client. Champs : `name` (nom de personne, requis, 250 caractères : « Le nom est requis. »), `note` (texte multiligne, 4 000).
- Création en dernière position ; modification refusée s’il est archivé (seuls les champs changés sont envoyés, `TreasuryCounterpartyPatch`, vérifiés comme le tiers entier, seuls eux écrits) ; suppression : ses mouvements perdent leur émetteur ou destinataire.
- Liste : non archivés d’abord, puis position et nom.
- Archivage : liste de paramètres `TREASURY_COUNTERPARTY` (date `archivedAt`), par la mutation générique seulement (voir [Archivage](../cross-cutting/archiving.md)) ; écran : voir [Paramètres de la trésorerie](../../features/finances/treasury.md#paramètres-de-la-trésorerie-barre-latérale).

## Équipe ou foyer (membres)

Source : `apps/api/src/services/treasury/treasury-team.ts`.

- Un membre est un contributeur marqué `teamMember`, ou l’utilisateur de l’app (« Moi », toujours membre). Liste : « Moi » d’abord, puis par nom.
- Ajouter (`addTreasuryMember`) : un contributeur existant (doit exister, « Contributeur »), ou un nouveau contributeur créé avec ce nom (nom de personne valide, identifiant libre généré).
- Un contributeur est lié à un membre, une relation ou un contact, un seul : « Ce contributeur est la relation « X » : il ne peut pas aussi être membre. », « Ce contributeur est le contact « Prénom Nom · Client » : il ne peut pas aussi être membre. »
- Retirer (`removeTreasuryMember`) : il reste contributeur (tâches, projets, lignes passées gardés), sans coordonnées ; « Moi » ne peut pas être retiré : « Vous êtes toujours membre de votre équipe ou de votre foyer. »
- Coordonnées et date de naissance du membre (`updateTreasuryMember`) : modifiées dans sa fiche, seulement pour un membre (voir [Personnes](../cross-cutting/people.md#membres-de-léquipe-ou-du-foyer)).
- Ajouter, retirer un membre ou changer sa date de naissance passe par la confirmation d'un anniversaire cité (`confirmLoss`).
- Transformer en relation (`memberToRelation`, mutation `turnTreasuryMemberIntoRelation`), en une transaction : une relation de son nom est créée, liée à son contributeur, qui n’est plus membre et reste le même (tâches, projets, agenda, conditions qui le citent) ; ses coordonnées, sa date de naissance et ses rappels passent à la relation (sa ligne n’en garde pas) ; ses lignes et ses budgets deviennent ceux de la relation (`memberId` → `relationId`). Refusé pour « Moi » (« Vous êtes toujours membre de votre équipe ou de votre foyer. »), pour un contributeur qui n’est pas membre (« Ce contributeur n’est pas membre de l’équipe ou du foyer. »), pour un membre archivé (« Élément archivé… ») et quand une relation porte déjà son nom (« Une relation porte déjà ce nom. », vérifié avant, et par la contrainte d’unicité si une relation de ce nom est enregistrée entre-temps : rien n’est alors changé). Son anniversaire reste le même (celui du contributeur est celui de la relation) : aucune occurrence ne disparaît ; la confirmation d’un anniversaire cité (`confirmLoss`) est tout de même vérifiée.
- Voir aussi [Personnes](../cross-cutting/people.md).

## Relations

Source : `treasury-team.ts`, schéma `treasuryRelationSchema`.

- Personne hors de l’équipe ou du foyer (amis, famille, partenaires…) pour qui une ligne ou un budget peut être. Champs : `name` (nom de personne), `note` (texte multiligne, 4 000), `contributorId` facultatif, et ses coordonnées et sa date de naissance (omis : inchangés ; voir [Personnes](../cross-cutting/people.md#coordonnées-date-de-naissance-anniversaire)).
- Le contributeur lié ne peut être ni membre (« Ce contributeur est membre : il n’est pas une relation. ») ni lié à un contact (« Ce contributeur est le contact « Prénom Nom · Client » : il ne peut pas aussi être une relation. ») ; ses coordonnées et son anniversaire sont ceux de la relation.
- Unicité dans l’espace : le nom (« Une relation porte déjà ce nom. ») et le contributeur (« Ce contributeur est déjà une relation. »).
- Création (`createTreasuryRelation`) ; modification (`updateTreasuryRelation`) refusée si elle est archivée : seuls les champs changés sont envoyés (`TreasuryRelationPatch`), vérifiés comme la relation entière, le contributeur vérifié seulement quand il est donné, seuls eux écrits ; la relation enregistrée est rendue. La confirmation d’un anniversaire cité (`confirmLoss`) n’est demandée que quand sa date de naissance ou son contributeur change.
- Suppression (`deleteRelation`), en une transaction : ses budgets sont supprimés (`Cascade`), ses lignes deviennent celles de l’utilisateur (`SetNull`) et perdent « Prêt » (`loan` remis à faux avant la suppression : un prêt se fait toujours avec une relation, contrainte `TreasuryEntryLine_loan_relation_check`).
- Liste : par nom ; `lineCount`, `budgetCount`.
- Archivage : type `TREASURY_RELATION` ; la relation et son contributeur sont archivés et restaurés ensemble (voir [Archivage](../cross-cutting/archiving.md#personnes-liées)).
- Transformer en membre (`relationToMember`, mutation `turnTreasuryRelationIntoMember`), en une transaction : son contributeur (qui garde son propre nom, même différent du sien), ou un nouveau créé à son nom quand elle n’en a pas (comme un nouveau membre), devient membre et prend ses coordonnées, sa date de naissance et ses rappels ; ses lignes deviennent celles du membre (`relationId` → `memberId`) et **ne sont plus des prêts** (`loan` à faux : elles comptent alors dans les budgets) ; ses budgets deviennent ceux du membre ; les évènements auxquels elle participe, les tâches, routines et évènements dont elle est bénéficiaire, les produits, éléments d'achats, de fiche et articles de stock qui sont pour elle ont le contributeur à sa place (une seule fois là où le contributeur y était déjà) ; les conditions de créneaux qui citent son anniversaire citent celui du contributeur (voir [Personnes](../cross-cutting/people.md#coordonnées-date-de-naissance-anniversaire)). Puis la relation est supprimée, avec sa description et ses commentaires (un membre n’en a pas). Une relation archivée est refusée (« Élément archivé : restaurez-le pour le modifier. ») : la restaurer d’abord. Son anniversaire reste le même : aucune occurrence ne disparaît ; la confirmation d’un anniversaire cité (`confirmLoss`) est tout de même vérifiée.
- Liste : `loanLineCount` (ses lignes de prêt) et `commentCount` (ses commentaires), ce qu’une transformation en membre perd.

## Contextes et leurs périodes (éphémérides)

Source : `treasury-team.ts` (`saveContext`), `treasury-contexts.ts`, schéma `treasuryContextSchema`.

- Un contexte **est** un type d’éphémérides de l’agenda dont « Sert de contexte au budget » est coché (`ScheduleType.budgetContext`, voir [Agenda](../activities/calendar.md#éphémérides)) : son libellé, sa couleur, son image, sa position et son archivage sont ceux du type. Ses éphémérides en sont les périodes. Pas d’arbre. Un mouvement non décomposé ou une ligne sans contexte est du « Quotidien » (`EVERYDAY_CONTEXT`) ; un mouvement décomposé a ses contextes sur ses lignes.
- Mouvements, lignes et budgets nomment une ligne `TreasuryContext` de leur espace, liée au type (`scheduleTypeId`, une seule par espace et par type) : il y en a une dans l’espace du type, et une dans chaque espace de l’utilisateur quand « Partagé entre espaces » est coché (`sharedContext` ; même accès que les conditions de créneaux qui citent un autre espace, voir l’entrée multi-utilisateur de [Écarts](../../discrepancies.md)). Un nouvel espace reçoit les contextes partagés (`addSharedContexts`). Ces lignes suivent le type à chaque enregistrement (`syncKindContexts`).
- Retirer « Sert de contexte au budget » ou « Partagé entre espaces » est refusé tant qu’un mouvement, une ligne ou un budget d’un espace qui perdrait le contexte l’a : « Ce contexte a N mouvements, N lignes et N budgets dans l’espace « X » : il le reste (archivez plutôt le type). » (`assertKindContextsKept`).
- Création depuis la trésorerie (`saveTreasuryContext` sans id, depuis la liste « Contextes » ou un champ de ligne) : un type d’éphémérides avec « Sert de contexte au budget », `label` requis (250 caractères), `color` requise, affichage par défaut ; libellé unique parmi les types de l’espace : « Un type porte déjà ce libellé. ». Modification (`saveTreasuryContext` avec id) : celle du type, refusée pour un contexte partagé par un autre espace (« Ce contexte est partagé par un autre espace : modifiez-le dans son agenda. ») et pour un type archivé.
- Un contexte archivé (son type) n’est plus choisi, celui déjà sur la ligne ou le budget reste (« Élément archivé », `assertContextsActive`) ; un contexte inconnu de l’espace : « Contexte » introuvable.
- Suppression depuis la liste « Contextes » de la trésorerie : elle retire seulement « Sert de contexte au budget » (et « Partagé entre espaces ») du type, par la même modification que son formulaire (`updateScheduleType`) : le type et ses éphémérides restent, et elle est refusée de la même façon tant qu’un mouvement, une ligne ou un budget a le contexte (`assertKindContextsKept`). Supprimer le type lui-même (réglages de l’agenda) supprime son contexte : ses éphémérides restent, sans type ; les mouvements et les lignes qui avaient le contexte n’en ont plus (`SetNull`), ses budgets sont supprimés (`TreasuryBudget.context` en `onDelete: Cascade`), dans tous les espaces s’il était partagé.
- Un contexte n’est jamais donné automatiquement : c’est l’utilisateur qui le choisit, mouvement par mouvement ou ligne par ligne. Deux copies de son choix ne sont pas des attributions automatiques : un mouvement décomposé pour la première fois copie le sien sur ses lignes qui n’en ont pas, comme ses catégories (c’est l’écran qui le fait) ; un mouvement réel qui réalise une prévision copie le contexte de la prévision (et ses lignes, ceux de ses lignes). Ce qui n’en a pas (un mouvement ou une ligne sans contexte, le non réparti, les attendus des factures et avoirs) compte en « Quotidien », dans le rapport des budgets comme dans les graphiques. Les éphémérides d’un contexte ne servent qu’à l’agenda.
- Changer ou supprimer une éphéméride ne modifie pas les lignes déjà enregistrées.
- Migration `20261120180000_ephemerides` (données modifiées) : chaque contexte est devenu un type d’éphémérides « Sert de contexte au budget » de son espace (son libellé, suivi de « (contexte) » si un type de l’espace l’avait déjà ; sa couleur, son image, son archivage, placé après les types existants), la ligne du contexte (même id) liée à ce type ; chaque période planifiée est devenue une éphéméride journée entière de ce type, tous les jours de son premier à son dernier, au libellé du contexte, sa note devenant le premier commentaire de l’éphéméride ; les contextes sans période sont des types sans éphéméride ; la table des périodes est supprimée.

## Budgets

Source : `apps/api/src/services/treasury/treasury-budgets.ts`, schéma `treasuryBudgetSchema`, `budgetMonths`.

### Champs

| Champ                     | Règle                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `month`                   | Premier mois, `YYYY-MM` (« Mois invalide. ») ; stocké au 1er du mois.                                                                                        |
| `memberId` / `relationId` | Un membre ou une relation, pas les deux (« Un membre ou une relation, pas les deux. » ; la base aussi : `TreasuryBudget_member_or_relation_check`) ; aucun : l’utilisateur. Avec une relation, le membre est mis à null. |
| `contextId`               | Aucun : « Quotidien ».                                                                                                                                       |
| `categoryIds`             | Au moins une : « Choisissez au moins une catégorie. » ; doublons retirés, 50 au plus. Le budget compte les mouvements qui ont **exactement** ces catégories (le même ensemble). |
| `amount`                  | Signé : négatif = sorties permises, positif = entrées attendues (le sens du budget) ; non nul (« Le montant ne peut pas être nul. »), 99 999 999 au plus en valeur absolue (« Montant trop grand. »). |
| `repeatEvery`             | Tous les n mois, entier de 1 à 24 ; null : ce mois seulement.                                                                                                |
| `repeatUntil`             | Dernier mois inclus (`YYYY-MM`) ou null (sans fin) ; ignoré sans répétition ; doit suivre le premier mois : « La fin doit suivre le début. »                 |

- Une catégorie, relation ou un contexte archivé est refusé, sauf si c’est déjà celui du budget. Les catégories et le membre doivent exister.
- `createTreasuryBudget` crée un budget ; `updateTreasuryBudget` modifie un budget **et toutes ses répétitions** (une seule ligne en base) : seuls les champs changés sont envoyés (`TreasuryBudgetPatch` ; ses catégories, `categoryIds`, un seul champ, remplacé en entier), vérifiés comme le budget entier (`checkedPatch`), les catégories, le membre, la relation ou le contexte relus seulement quand ils sont donnés ; seules leurs colonnes sont écrites (le membre avec la relation, la répétition avec sa fin) et le budget enregistré est rendu ; modification refusée s’il est archivé.
- Suppression : le budget et ses répétitions.
- Mois couverts dans une période (`budgetMonths`) : sans répétition, son mois s’il est dans la période ; sinon chaque n mois à partir du premier, jusqu’à `repeatUntil` ou la fin de la période.

### Rapport (`treasuryBudgetReport(from, to)`)

- Budgets pris : non archivés, de premier mois au plus `to`. Plusieurs budgets de même clé (mois, bénéficiaire, contexte, ensemble de catégories, quel qu’en soit l’ordre : `categorySetKey`) s’additionnent.
- Mouvements pris : réels datés dans la période ; réels hors période ayant des lignes datées dans la période (carte à débit différé) ; prévisions datées au plus la fin de la période (répétées : leurs occurrences encore attendues dans la période, `forecastOccurrences` : ni annulées ni réalisées par un mouvement réel ou une ligne d’un mouvement réel, qui compte en réel, une modifiée pour son autre montant, réparti par ses lignes ; simples : seulement si elles sont dans la période). Les mouvements archivés comptent.
- Chaque ligne d’un mouvement compte pour sa relation, sinon son membre, sinon l’utilisateur, dans son contexte et avec ses catégories, au mois de sa date propre (mouvement réel seulement) ou du mouvement. **Les lignes de prêt ne comptent pas** (ce n’est pas une dépense).
- Le mouvement entier sans lignes compte pour l’utilisateur, dans son contexte (aucun : « Quotidien »), avec ses catégories ; le non réparti d’un mouvement décomposé, pour l’utilisateur, sans contexte (« Quotidien ») ni catégorie.
- Une part compte, en entier et signée, dans le budget de son mois, bénéficiaire et contexte dont l’ensemble de catégories est **exactement** le sien, quel qu’en soit l’ordre (même clé `categorySetKey`) : une part « Équipement + Informatique + Maison » ne compte ni dans le budget « Équipement + Informatique » ni dans le budget « Équipement », une part « Équipement » ne compte pas dans le budget « Équipement + Informatique » ; « Équipement » et « Équipement + Informatique » sont deux budgets distincts. Une sous-catégorie ne vaut pas sa parente (aucun repli sur une catégorie parente). Entrées et sorties s’ajoutent ensemble : un remboursement diminue la dépense, et le budget se compare à ce net. Sans budget de son ensemble, elle est « hors budget » (`budgeted: false`), sous la clé de son propre ensemble de catégories (vide sans catégorie).
- Un mois avant le mois en cours n’a que son réel : ce qui en était encore attendu (une prévision ou une occurrence non réalisée) n’y compte plus ; le mois en cours et les suivants ont leur réel et leur prévu. Cette règle vaut pour l’onglet « Budgets » comme pour les graphiques.
- Ce qui est attendu des factures et avoirs (lignes du prévisionnel hors `FORECAST` / `ACTUAL`, à partir d’aujourd’hui) compte en prévu pour l’utilisateur, sans contexte (« Quotidien »), avec les catégories des factures (montant positif) ou des avoirs (négatif) réglées dans les paramètres. Seulement si aujourd’hui est au plus la fin de la période.
- Une part compte dans une seule ligne du rapport (un budget, ou hors budget) : les lignes s’additionnent, le rapport a des totaux.
- Lignes renvoyées : `categoryIds` (triées), `budget` (signé comme les budgets : négatif pour des sorties permises), `actual` et `forecast` (sommes signées), triées par mois puis budgets avant hors budget. Les budgets archivés ne comptent pas : leurs mouvements sont hors budget.
- Écran : voir [Onglet « Budgets »](../../features/finances/treasury.md#onglet--budgets-) et [Montants à l’écran](../../features/finances/treasury.md#montants-à-lécran).

### Graphiques des budgets (`budgetChart(from, to)`, requête `treasuryBudgetChart`)

Lignes lues par la source « Budgets » des graphiques ([Tableaux de bord](../resources/dashboards.md#budgets-budget-recordsts)), tirées du rapport (`budgetComparison`, la même lecture que `treasuryBudgetReport` : mêmes budgets, mêmes parts, même règle d’ensemble exact, prêts exclus) :

- `BUDGET` : chaque ligne de budget du rapport, avec son sens (`direction`) : celui de son budget (`OUT` négatif, `IN` positif, `directionOf` : sortie à 0). Une part qu’il compte va dans son sens : un remboursement de 50 € dans un budget de sorties de 500 € diminue la dépense, dans « Sorties ».
- `OUTSIDE` : ce qu’aucun budget ne couvre, par mois, bénéficiaire, contexte et sens : seules ces parts prennent leur propre signe.
- `TOTAL` : par mois, bénéficiaire, contexte et sens, les budgets de ce sens plus le hors budget de ce sens (chaque budget et chaque part une fois) : les lignes s’additionnent exactement.
- Les mois passés sont ceux du rapport : leur réel seulement.
- Sans premier mois (`from` absent : « Toute la période » d’un graphique), le premier mois est celui du premier budget non archivé, mouvement ou ligne datée (`firstBudgetMonth`), le dernier mois demandé s’il n’y en a pas.
- Ordre : budgets, puis hors budget, puis totaux.

## Prêts

Source : `apps/api/src/services/treasury/treasury-loans.ts`.

- Une ligne est un prêt quand elle est marquée `loan` avec une relation, dans un mouvement **réel**.
- Une sortie vers la relation lui prête (ou lui rembourse ce qu’on lui doit) ; une entrée venant d’elle est un emprunt (ou un remboursement de ce qu’elle devait).
- Par relation : `out` = somme des sorties, `in` = somme des entrées, `balance` = −(somme des lignes) : positif = la relation doit, négatif = on lui doit. Chaque ligne : date propre ou du mouvement, libellé « mouvement › ligne », montant signé.
- Tri : par valeur absolue du solde décroissante ; lignes par date.

## Import de relevé bancaire

Sources : `apps/api/src/services/treasury/treasury-import.ts`, `statementMappingSchema`, `statementImportSchema`, `readStatement`, `parseCsv`.

### Mapping des colonnes

| Champ          | Règle                                                                    |
| -------------- | ------------------------------------------------------------------------ |
| `separator`    | `;`, `,` ou tabulation.                                                  |
| `encoding`     | `utf-8` ou `windows-1252`.                                               |
| `skipRows`     | 0 à 50 lignes ignorées au début.                                         |
| `dateColumn`   | Index (à partir de 0).                                                   |
| `dateFormat`   | `DD/MM/YYYY`, `DD/MM/YY`, `YYYY-MM-DD`, `DD-MM-YYYY`.                    |
| `labelColumns` | 1 à 4 colonnes jointes par « — » : « Choisissez la colonne du libellé. » |
| `amountColumn` | Une colonne signée, ou null avec `debitColumn` / `creditColumn`.         |

Lecture (`readStatement`, partagée, faite côté web) :

- CSV avec cellules entre guillemets (séparateurs, sauts de ligne et guillemets doublés acceptés) ; lignes vides ignorées.
- Date : séparateurs `/`, `.` ou `-` ; année sur 2 chiffres = 20xx ; date réelle exigée.
- Montant : espaces, espaces insécables et « € » retirés, « + » initial retiré ; le dernier « , » ou « . » suivi d’au plus 2 chiffres est la marque décimale ; arrondi à 2 décimales. Débit / crédit : crédit − |débit|.
- Libellé : espaces multiples réduits, coupé à 250 caractères.
- Les lignes sans date, libellé ou montant valides (ou montant nul) sont ignorées (en-têtes, totaux…).

### Import (`importTreasuryStatement`)

- 1 à 2 000 opérations (« Aucune opération à importer. », « 2 000 opérations au plus. ») ; chaque opération : date, libellé (1 à 250 caractères), montant non nul, prévision réalisée facultative (`forecastId`, `occurrence`).
- Le compte doit être actif (non archivé). Le mapping, s’il est donné, est gardé sur le compte (`csvMapping`) pour ses prochains relevés.
- Opération avec prévision : la prévision est réalisée ([Réaliser une prévision](#réaliser-une-prévision) : date et montant de l’opération, à l’occurrence donnée, sinon à la date), le mouvement créé passe sur le compte importé et sa note reçoit « Relevé : [libellé bancaire] » à la suite de la note de la prévision.
- Sinon : nouveau mouvement réel (date d’exécution et de valeur = date de l’opération, libellé, montant), sans catégorie, à catégoriser ou répartir ensuite.
- Aucun mouvement importé n’est pointé (ni créé, ni né d’une prévision réalisée) : il se pointe ensuite ([Pointage](#pointage)).
- Tout ou rien (une transaction, `inTransaction`, deux minutes au plus) : une opération refusée (une prévision réalisée ailleurs depuis l'aperçu…) annule tout l'import, rien n'est créé ni réalisé ; le relevé peut être importé de nouveau sans doublon ; un import trop long est annulé de même (« L’import a pris trop de temps : rien n’a été importé. »).
- Résultat : `{ created, realized }`.
- La détection des doublons et des prévisions à réaliser est faite par l’écran, pas par l’API : voir [Import d’un relevé bancaire](../../features/finances/treasury.md#import-dun-relevé-bancaire-csv).

## Relevé PDF

Source : `apps/api/src/services/treasury/treasury-pdf.ts` (`linkableEntry` : un mouvement lu avec ses liens et ses lignes, pour `linkedEntryTotals`), route `GET /api/treasury/statement.pdf?from=&to=&accountId=` (`apps/api/src/routes/treasury.ts`, erreur générique « Relevé impossible. »).

- Paramètres : `from` (« Date de début invalide. »), `to` (« Date de fin invalide. »), la fin suit le début, dix ans au plus (« Dix ans au plus. ») ; `accountId` facultatif (tous les comptes, archivés compris).
- Compte inconnu : « Compte » introuvable ; aucun compte : « Aucun compte. »
- A4 paysage ; nom du fichier « Relevé trésorerie du [from] au [to] » (plusieurs comptes) ou « Relevé [compte] du … » ; titre « Relevé des mouvements », sous-titre : émetteur (entreprise, ou nom de l’espace en PERSO), « Tous les comptes » ou le compte, période. Titre en 16 pt gras, sous-titre en 10 pt gris, comme tous les PDF d’export (`writeHeading`, `services/core/pdf-report.ts`).
- Quatre chiffres : solde la veille du début, entrées, sorties, solde à la fin. Note : nombre de mouvements réels, « les prévisions ne sont pas incluses », et, s’il y en a, « Comptées ligne par ligne, X d’entrées et de sorties liées se compensent (entrées nettes Y, sorties nettes Z). » ([Liens entre mouvements](#liens-entre-mouvements) : part par part, chaque ligne d’un mouvement décomposé à part). Les chiffres, les colonnes « Débit » / « Crédit » et les totaux par mois et de la période restent ceux des mouvements entiers.
- Colonnes : « Exécution », « Valeur », « Libellé », « Émetteur / destinataire » (d’un mouvement décomposé : ceux de ses lignes, l’un sous l’autre, le sien pour une ligne qui n’en a pas et pour le non réparti : `splitPayers`), « Catégories » (chemins, l’un sous l’autre, triés), « Moyen », « Compte » (plusieurs comptes), « Débit », « Crédit », « Solde » (orange si négatif, la couleur des sorties).
- Sous le libellé : « Contexte : X » (mouvement non décomposé qui en a un), « Règle [documents] », « Lié à : … », « Pièces : … », et « Avant l’ouverture du compte : hors solde » pour un mouvement daté avant l’ouverture de son compte (non compté dans le solde courant).
- Mouvements décomposés : une ligne grisée par ligne (« ↳ libellé · pour X · contexte · projet P · prêt · le JJ/MM »), puis « Non réparti » s’il en reste.
- Sur plusieurs mois : bandeau par mois avec ses entrées et sorties. Un compte ouvert pendant la période ajoute une ligne « JJ/MM — Ouverture du compte X » et son solde d’ouverture. Vide : « Aucun mouvement sur la période. »
- Total : « Total de la période · Débit X · Crédit Y » et « Solde au JJ/MM : Z ».
- Couleurs comme à l’écran : débit (sortie) en orange, crédit (entrée) en vert ; les colonnes « Débit » / « Crédit » d’un relevé disent le sens, sans signe.

## Pièces justificatives

- Un mouvement (non décomposé) ou une ligne peut citer des documents de la bibliothèque et des documents de projet ([Fichiers et pièces jointes](../cross-cutting/files-and-attachments.md)).
- Options proposées (`documentOptions`, la même requête que les documents des tâches, routines et évènements : [Documents liés](../cross-cutting/files-and-attachments.md#documents-liés-aux-tâches-routines-et-évènements)) : bibliothèque par titre, puis documents de projet par projet et position ; chaque document : source (`LIBRARY` / `PROJECT`), sorte (`FILE` / `LINK`), URL, lieu (dossier, « Documents » par défaut, ou projet).

## Règlements depuis un document

Source : `recordPayment` (`apps/api/src/services/accounting/document-tracking.ts`), mutation `recordDocumentPayment` déclarée dans `graphql/modules/treasury.ts`. Détail dans [Facturation](accounting.md).

- Seul un document validé (facture ou avoir), non archivé, peut être réglé : « Seul un document validé (facture ou avoir) peut être réglé. »
- Compte actif, moyen non archivé et du bon sens.
- Crée un mouvement réel : libellé « Règlement N — client » ou « Remboursement N — client » (nom du client coupé pour tenir en 250 caractères, `fitName`), montant négatif pour un avoir, catégories des factures / avoirs des paramètres (celles non archivées : une archivée est laissée de côté, sans refus), sinon la catégorie nommée « Ventes » (facture) ou « Remboursements clients » (avoir) si elle existe, ou à défaut « Ventes (entrée) » / « Remboursements clients (sortie) » (nom donné par la fusion des arbres) ; la plus ancienne, libellés comparés sans la casse (`usualPaymentCategory`) ; client et projet du document, même archivés ; un règlement du montant.
- Puis le statut de suivi du document est recalculé.

## Autres éléments du module GraphQL

- `treasuryEntry(id)` : un mouvement (réel ou prévu), pour l’ouvrir depuis un lien ; `null` s’il n’existe plus. Champs d’un mouvement liés à la réalisation : `realizedForecast` (la prévision réalisée, comme un mouvement lié), `realizedDate`, `realizations` (prévision : `{ id, date, occurrence, lineId, entryLabel, part, partLineId, partLabel, partExpected, partWithRest }` de chaque mouvement réel, ou ligne d’un mouvement réel, qui réalise une de ses occurrences, par jour de la règle : `id` le mouvement réel, `date` son jour ou celui de la ligne, `lineId` la ligne, aucune pour le mouvement entier). Une ligne a aussi `counterpartyId`, `url`, `realizedForecast`, `realizedDate`, `realizedPart` et `realizedPartLabel` (comme un mouvement : la part en mots, « Non réparti », « Ligne supprimée » ; aucune : toute l’occurrence).

`apps/api/src/graphql/modules/treasury.ts` déclare aussi des champs et mutations de la facturation : statuts de suivi (`documentStatuses`, `createDocumentStatus`…), envoi, acceptation de devis, relances (`overdueInvoices`, `sendDocumentReminders`…), soldes `paid` / `credited` / `balance` / `overdue` des documents (d’Ordo et importés). Ils sont décrits dans [Facturation](accounting.md). Les soldes des documents sont calculés une fois par requête (cache par contexte).
