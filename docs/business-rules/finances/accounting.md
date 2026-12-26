# Règles métier de la facturation

Règles appliquées par l’API et les schémas partagés pour les documents comptables (devis, factures, factures d’acompte, avoirs), leur numérotation, leurs statuts, leur suivi (envoi, acceptation, paiements, relances), les factures récurrentes, les documents importés, le catalogue, la fiche de facturation des clients, le profil de la société, le PDF, le Factur-X et l’export ZIP. Sources : `apps/api/src/services/accounting/**`, `apps/api/src/graphql/modules/accounting*.ts`, `apps/api/src/graphql/modules/catalog.ts`, la partie facturation de `apps/api/src/graphql/modules/treasury.ts`, `apps/api/src/routes/accounting.ts` et `packages/shared/src/accounting/**`. Les écrans sont décrits dans [Facturation](../../features/finances/accounting.md).

## Portée

- Toutes les données appartiennent à un espace de travail (`workspaceId`) ; voir [Espaces et accès](../cross-cutting/workspaces-and-access.md).
- La facturation n’existe que dans un espace PRO. `requirePro` refuse avec « Indisponible dans un espace personnel (facturation). » (ou « (société) », « (catalogue) ») : création de document (`createDocument`, `createFromDocument`, `createDepositInvoice`), récurrente, import, statut et envoi d’un importé, numérotation, profil et logo de la société, création d’article (`apps/api/src/services/workspaces/workspaces.ts`).
- Les statuts de suivi par défaut ne sont créés que dans un espace PRO (requête `documentStatuses`).
- Les erreurs suivent le format commun (`BAD_USER_INPUT`, erreurs de champ, `NOT_FOUND`) : voir [Erreurs](../cross-cutting/errors.md).

## Types et états

| Type              | Code              | Préfixe | Nom                   |
| ----------------- | ----------------- | ------- | --------------------- |
| Devis             | `QUOTE`           | `D`     | « Devis »             |
| Facture           | `INVOICE`         | `F`     | « Facture »           |
| Facture d’acompte | `DEPOSIT_INVOICE` | `FA`    | « Facture d’acompte » |
| Avoir             | `CREDIT_NOTE`     | `A`     | « Avoir »             |

`INVOICE_TYPES` = facture et facture d’acompte (`isInvoice`) : les types qui se paient, se relancent et s’acquittent (`packages/shared/src/accounting/accounting.ts`).

États (`ACCOUNTING_DOCUMENT_STATUSES`) :

- `DRAFT` : brouillon modifiable, sans numéro ;
- `FINAL` : numéroté et définitif, plus modifiable (corrigé par un avoir) ; seule exception : la migration `20261119150000_text_sizes` a raccourci ses textes trop longs à la taille de leur sorte (libellé, lignes, mode de règlement 250 ; conditions de règlement, intérêts de retard, mention de TVA 500), société figée comme vendeur comprise ;
- `TEMPLATE` : modèle d’une facture récurrente, jamais numéroté, exclu des listes (`accountingDocuments` et `derived` l’excluent).

Nom d’un document (`documentName`) : son numéro, sinon son libellé (modèle), sinon « Brouillon » (`DRAFT_NAME`). Titre (`documentTitle`) : « Facture F2600042 », « Facture Brouillon ».

## Champs d’un document

Schéma `accountingDocumentInputSchema` (`packages/shared/src/accounting/accounting-documents.ts`) :

| Champ                                                                                | Règle                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clientId`                                                                           | Obligatoire (« Le client est requis. »).                                                                                                                                                                   |
| `serviceId`, `contactId`, `projectId`                                                | Facultatifs.                                                                                                                                                                                               |
| `issueDate`                                                                          | Jour obligatoire (« La date est requise. »).                                                                                                                                                               |
| `dueDate`                                                                            | Facultatif ; pas avant la date (« L’échéance doit suivre la date du document. »).                                                                                                                          |
| `serviceStart`, `serviceEnd`                                                         | Facultatifs ; la fin suit le début (message commun `END_AFTER_START`).                                                                                                                                     |
| `label`                                                                              | 250 caractères (`TEXT_MAX`).                                                                                                                                                                              |
| `introduction`, `conclusion`                                                         | Markdown, 65 536 caractères (« Texte trop long. ») ; blanc → null.                                                                                                                                         |
| `referenceLabel` / `referenceValue`                                                  | 250 caractères chacun.                                                                                                                                                                                     |
| `paymentTerms`, `paymentMethods`, `lateInterest`, `billingSchedule`, `otherMentions` | Conditions de règlement et intérêts de retard : mentions légales, 500 caractères (`LEGAL_TEXT_MAX`) ; mode de règlement et mode de facturation 250 ; `otherMentions` : texte multiligne, 4 000 caractères. |
| `depositType` / `depositValue`                                                       | `PERCENT` ou `AMOUNT` ; valeur ≥ 0 (« L’acompte ne peut pas être négatif. »), au plus 100 en % (« 100 % maximum. »).                                                                                       |
| `globalDiscountType` / `globalDiscountValue`                                         | Idem, au plus 100 en %.                                                                                                                                                                                    |
| `showBankDetails`, `vatApplicable`                                                   | Booléens.                                                                                                                                                                                                  |
| `lines`                                                                              | 500 lignes au plus (« 500 lignes maximum. »).                                                                                                                                                              |
| `timeEntryIds`                                                                       | 5 000 au plus ; omis : le temps facturé ne change pas.                                                                                                                                                     |

Une ligne (`accountingLineSchema`) :

- `kind` : `ITEM` (article), `DISBURSEMENT` (débours, hors TVA et sans marge), `TEXT` (texte libre), `DEDUCTION` (déjà facturé) ;
- `label` : 250 caractères, obligatoire sauf pour un texte (« Le libellé est requis. ») ;
- `description` : markdown, 65 536 caractères (« Texte trop long. »), blanc → null ;
- `quantity` : de −999 999 à 999 999 (« Quantité attendue. ») ;
- `unit` : `UNIT`, `HOUR`, `DAY`, `MONTH`, `FLAT`, `DEPOSIT` (« Unité », « Heure », « Jour », « Mois », « Forfait », « Acompte ») ;
- `unitPrice` : de −99 999 999 à 99 999 999 (« Montant attendu. », « Montant trop grand. ») ;
- `vatRate` : 0 à 100 (« Taux invalide. ») ;
- remise : valeur ≥ 0 (« La remise ne peut pas être négative. »), au plus 100 en % ;
- `deductedDocumentId` : seulement gardé sur une déduction (`linesData`).

Une ligne **vierge**, laissée telle qu’ajoutée (sans libellé, description, prix, remise ni déduction, quantité 1 ; son type, son unité et sa TVA ne sont que des défauts : `isBlankLine`), est ignorée : pas d’erreur « Le libellé est requis. », elle n’est pas enregistrée (retirée par l’API à la création et à la modification, `withoutBlankLines` ; l’éditeur aussi : voir [Code web de la facturation](../../web/features/finances/accounting.md#componentsdocumenteditortsx)) et ne retient pas les autres lignes. Une ligne commencée mais invalide garde son erreur dessous et retient l’enregistrement des lignes.

Stockage : quantité, prix unitaire, remises (d’une ligne, générale), acompte demandé et taux à 5 décimales (`NUMBER_DECIMALS`), totaux 2 décimales (calculés en centimes ; ceux d’un document importé, saisis au centime par l’écran, sont enregistrés tels qu’envoyés, dans des colonnes à 4 décimales, sans arrondi de l’API) ; la devise est `EUR` par défaut (schéma Prisma).

## Lignes et totaux

`computeTotals` (partagé, utilisé par l’éditeur, l’API et le PDF), en centimes :

1. Une ligne texte vaut 0.
2. Brut d’une ligne (`lineGross`) = quantité × prix unitaire, chacun avec ses 5 décimales, calculé exactement (sur des entiers, jamais sur des nombres à virgule flottante) puis arrondi au centime, une moitié loin de zéro (1 000 × 0,12345 € = 123,45 € ; 3 × 0,33333 € = 1,00 € ; 1 × 1,005 € = 1,01 € ; 3 × 0,725 € = 2,18 €) : l’arrondi se fait par ligne, une fois multipliée, jamais sur le prix ni la quantité.
3. Taux retenu = taux de la ligne si la TVA s’applique au document, sinon 0.
4. Déduction : son brut est retiré de la base de son taux ; son net vaut −brut.
5. Débours : ajouté aux débours, hors TVA.
6. Article : remise de ligne (pourcentage arrondi, ou montant), jamais plus que le brut ; le net s’ajoute à la base de son taux.
7. Remise générale sur la somme des articles nets (`itemsNet`), jamais plus que cette somme, répartie sur les taux au prorata de leurs bases, le dernier taux (du plus fort au plus faible) prenant le reste.
8. TVA par taux = pourcentage arrondi de la base (après remise et déductions) ; les taux de base et de TVA nulles ne sont pas listés.
9. `totalNet` = articles nets − remise générale − déductions ; `totalGross` = `totalNet` + TVA + débours.

Les totaux HT, TVA et TTC d’un brouillon ou d’un modèle sont recalculés et stockés à chaque enregistrement (`documentData`). À la validation, tous les totaux sont **figés** : ceux du document (HT, TVA, TTC, articles nets, remise générale, déductions, débours, TVA par taux) et les montants de chaque ligne (brut, remise, net) sont enregistrés, et tout ce qui lit les totaux d’un document définitif (PDF, Factur-X, éditeur, acomptes, « déjà facturé » d’un devis, soldes) lit ceux-là (`documentTotals` ; champ GraphQL `frozenTotals`, en centimes, nul pour un brouillon ou un modèle) : un changement du calcul ne change jamais un document émis. Une facture émise ne change jamais : un document définitif enregistré avant le calcul exact des lignes (montant d’une ligne exact sur les 5 décimales, `lineGross`) garde ses totaux HT, TVA et TTC tels qu’ils étaient (son montant dû, son solde), même quand ils sont à un centime de ses lignes figées (une ligne 1 × 1,005 € : 1,00 € alors, 1,01 € aujourd’hui) ; la migration `20261216100000_frozen_document_totals`, qui a figé les lignes et la TVA par taux des documents définitifs avec le calcul actuel, n’a pas touché ces totaux. Les totaux d’un brouillon ou d’un modèle sont calculés depuis ses lignes à chaque lecture. Un acompte de devis n’est gardé que si sa valeur et son type sont donnés.

Taux usuels proposés (`VAT_RATES`) : 20, 10, 5,5, 2,1, 0.

## Valeurs par défaut d’un nouveau document

`defaultFields` (`apps/api/src/services/accounting/accounting-documents.ts`), à partir du profil de la société :

- échéance : devis = date + validité des devis (`quoteValidityDays`) ; avoir = aucune ; facture = date donnée par les conditions (`dueDateForTerms`), sinon date + `paymentDays` ;
- conditions de règlement et intérêts de retard : ceux de la société, sauf pour un avoir (aucun) ;
- mode de règlement, autres mentions, libellé de la référence, TVA applicable : ceux de la société ;
- RIB affiché sauf sur un devis ;
- aucune ligne, aucune remise, aucun acompte.

À la création, la mention d’exonération de TVA de la société est copiée sur le document (`vatExemptionText`).

Compte d’encaissement (`createDocument`) : un devis n’en a pas ; une facture, une facture d’acompte ou un avoir prend le compte d’encaissement par défaut (rôle `defaultCollection` d’un compte ouvert, voir [Comptes](treasury.md#comptes) ; aucun : aucun), sauf quand il est copié : un avoir fait depuis une facture prend celui de la facture, même archivé (comme ses autres champs repris : il se rembourse là où la facture s’encaisse) ; une copie (« Dupliquer »), le modèle d’une récurrente et une facture émise d’une récurrente prennent celui de leur document ou de leur modèle tant qu’il est ouvert, sinon le compte d’encaissement par défaut (`copiedCollectionAccount`).

### Échéance déduite des conditions

`dueDateForTerms` (partagé) compare les conditions sans casse ni accents :

- « À réception » ou « Comptant » (`paidOnReceipt`) : échéance = date du document, imprimée « À réception » ;
- « À N jours » : date + N jours ;
- « À N jours fin de mois » : dernier jour du mois de date + N jours ;
- autre texte : pas d’échéance déduite.

Propositions : `PAYMENT_TERMS_PRESETS`, `PAYMENT_METHOD_PRESETS`, `LATE_INTEREST_PRESETS`, `BILLING_SCHEDULE_PRESETS` ; tout autre texte est accepté.

## Création, modification, suppression

`apps/api/src/services/accounting/accounting-documents.ts` :

- Une facture d’acompte ne se crée pas directement : « Une facture d’acompte s’établit à partir d’un devis. » (mutation `createAccountingDocument`).
- Client, service, contact, projet (`assertParties`) : un client, un contact ou un projet archivé est refusé, sauf s’il est déjà celui du document (ou copié d’un document source) ; « Ce service n’appartient pas au client. », « Ce contact n’appartient pas au client. ».
- Déductions (`assertDeductions`) : chaque acompte déduit doit exister (« Facture d’acompte » introuvable), être une facture d’acompte définitive (« Seule une facture d’acompte validée peut être déduite. ») du même client (« Cette facture d’acompte est celle d’un autre client. ») ; le modèle d’une facture récurrente ne déduit pas d’acompte (« Une facture récurrente ne déduit pas d’acompte : il ne se déduit qu’une fois. », `TEMPLATE_DEDUCTION`, quand ses lignes changent) ; une facture émise d’un modèle n’en reprend aucune déduction. Ce qui reste d’un acompte n’est vérifié qu’à la validation : deux brouillons peuvent déduire le même acompte.
- Chronologie (`assertChronology`) : un brouillon ne peut pas être daté avant le dernier document définitif du même type, documents importés compris : « La date ne peut pas précéder celle de la dernière facture (12/10/2026). » (« le dernier devis », « la dernière facture d’acompte », « le dernier avoir »). Un modèle de récurrente n’est pas contrôlé. La requête `latestDocumentDate` donne cette date au formulaire.
- Modification (`updateDocument`) : brouillons et modèles seulement (« Un document définitif ne peut plus être modifié : corrigez-le par un avoir. ») ; refusée sur un document archivé, et sur le modèle d’une récurrente archivée. Seuls les champs changés sont envoyés (`updateAccountingDocument`, `AccountingDocumentPatch` ; les lignes sont un seul champ) ; l’API repart du document tel qu’enregistré avec ces champs et le vérifie comme le document entier (son schéma), mais ne fait les contrôles qui lisent la base que pour les champs donnés : client, service, contact et projet (`assertParties`) quand l’un d’eux est donné ; déductions quand les lignes ou le client le sont ; chronologie quand la date l’est (elle est de toute façon vérifiée à la validation) ; temps facturé quand il l’est. Elle n’écrit que les colonnes de ces champs (l’acompte, sa valeur et son type ensemble) ; les lignes, données, sont toutes remplacées ; les totaux ne sont recalculés et écrits que quand les lignes, la remise globale ou l’application de la TVA changent. Elle rend le document enregistré.
- Suppression (`deleteDocument`) : brouillons seulement (« Seuls les brouillons peuvent être supprimés. ») et pas si d’autres documents ont été créés à partir de lui (« D’autres documents ont été créés à partir de ce brouillon. »). Lignes et pièces jointes sont supprimées avec lui (cascade). Un document définitif ne se supprime jamais ; il s’archive.
- Duplication (`duplicateDocument`) : copie en brouillon du même type, datée du jour donné, sans échéance ; une facture d’acompte garde son devis d’origine ; refusée sur un archivé.
- Projet (`setDocumentProject`) : changeable sur un brouillon comme sur un définitif (le projet n’est pas imprimé) ; refusé si archivé ; projet archivé refusé sauf s’il est déjà le sien.
- Compte d’encaissement (`collectionAccountId`, `setDocumentCollectionAccount`, mutation `setAccountingDocumentCollectionAccount`) : le compte de trésorerie sur lequel une facture, une facture d’acompte ou un avoir doit être encaissé (ou remboursé). Exception au verrou d’un document définitif, comme le projet et les pièces jointes : il n’est pas imprimé et ne change rien au document légal, il se change donc sur un brouillon, sur le modèle d’une récurrente et sur un définitif. Un seul champ écrit ; refusé sur un devis (« Un devis n’est pas encaissé : seules les factures et les avoirs ont un compte d’encaissement. », sous `accountId`) et sur un archivé ; compte cherché dans l’espace (« Compte introuvable. »), un compte archivé refusé sauf s’il est déjà le sien ; `null` : aucun. Voir [Prévisionnel](treasury.md#prévisionnel).
- Pièces jointes (`addDocumentAttachments`, `removeDocumentAttachment`) : sur brouillons et définitifs (elles ne font pas partie du document), pas sur un archivé ; l’ajout rend les pièces jointes créées, dans leur ordre. Voir [Fichiers et pièces jointes](../cross-cutting/files-and-attachments.md).

## Temps facturé

`assertBillableTime` :

- seule une facture facture du temps (« Seule une facture peut facturer du temps. ») ; un modèle non plus (« Un modèle de facture récurrente ne facture pas de temps. ») ;
- chaque temps doit exister (« Temps » introuvable) et être terminé (« Arrêtez le chrono avant de facturer son temps. ») ;
- pas déjà facturé ailleurs (« Une partie de ce temps est déjà facturée (« F2600042 »). ») ;
- à l’enregistrement, les temps donnés sont liés au document et ceux retirés détachés (dans une transaction). Supprimer le document détache ses temps (`onDelete: SetNull`).

Écran : voir [Facturer le temps passé](../../features/finances/accounting.md#facturer-le-temps-passé) ; le calcul des lignes : [`timeLines`](../../web/features/finances/accounting.md#libtime-linests).

## Validation et numérotation

`finalizeDocument` (mutation `finalizeAccountingDocument`, qui rend le document validé tel qu’enregistré, son numéro compris) :

- seul un brouillon se valide (« Seul un brouillon peut être validé. »), pas un archivé ;
- le nom de la société est requis (« Renseignez le nom de votre société (Paramètres › Société) avant de valider. ») ;
- au moins une ligne chiffrée (« Le document n’a aucune ligne chiffrée. ») ;
- total TTC positif ou nul (« Le total ne peut pas être négatif : établissez plutôt un avoir. ») ;
- une facture (ou une facture d’acompte) ne déduit pas plus que ce qui reste de chaque acompte, par taux (celui que compte le document : aucun sans TVA), une fois comptées les déductions des documents définitifs (`assertDeductedLeft`, `deductibleDeposits` avec `finalOnly` : un autre brouillon ne la bloque pas ; vérifié dans la transaction de la validation, les acomptes déduits verrouillés : deux documents validés en même temps ne déduisent pas deux fois le même acompte ; un devis n’est pas vérifié) : « L’acompte F2600012 n’a plus que 200,00 € HT à déduire. » (« … au taux de 20 % de TVA. » quand il reste à plusieurs taux), « L’acompte F2600012 est déjà déduit en entier. » (`DEDUCTED_TOO_MUCH`), ou, quand il ne reste qu’à un autre taux, « L’acompte F2600012 n’a rien à déduire au taux de 20 % de TVA. » (`DEDUCTED_RATE_ABSENT`) ; un avoir rend ses déductions, il n’est pas vérifié ;
- dans une transaction, la ligne `DocumentSequence` (espace, type, année de la date du document) est créée si besoin puis verrouillée (`FOR UPDATE`) : deux validations n’obtiennent jamais le même numéro ; la chronologie est revérifiée sous le verrou ;
- compteur = max(prochain numéro enregistré, plus grand compteur déjà attribué + 1) ; au-delà de 99 999 : « Numérotation épuisée pour cette année. » ;
- numéro (`documentNumber`) : préfixe + année sur deux chiffres + compteur sur cinq chiffres (« F2600042 ») ; unique par espace ;
- le vendeur (profil de la société sans les catégories de trésorerie) et l’acheteur (client, adresse du service s’il en a une, service, contact) sont figés (`sellerSnapshot`, `buyerSnapshot`) ;
- les totaux du document et les montants de ses lignes sont figés (voir [Lignes et totaux](#lignes-et-totaux)), depuis le brouillon relu sous son verrou (`FOR UPDATE`) : un enregistrement du brouillon pendant la validation la fait refuser (« Une autre modification passait en même temps : rien n’a été enregistré, réessayez. », `CONFLICT`), un enregistrement qui arrive après elle est refusé comme sur tout document définitif ;
- le statut de suivi devient le premier statut « À envoyer » de sa portée ; `finalizedAt` est daté ;
- un avoir validé recalcule le statut de paiement de sa facture et le sien (`syncPaymentStatus`).

Compteur déjà attribué (`usedCounter`) : plus grand compteur des documents d’Ordo du type et de l’année, et des documents importés du même type dont le numéro suit le même format (« F26 » + 5 chiffres) : Ordo continue après eux.

Réglage (`setSequenceStart`, mutation `setDocumentSequence`) : prochain numéro entier de 1 à 99 999 (« Numéro invalide (1 à 99 999). »), jamais en dessous des numéros attribués (« Les numéros jusqu’à N sont déjà attribués. »). Un numéro plus grand que le suivant laisse un trou dans la numérotation de l’année : il est accepté (la reprise d’une numérotation commencée ailleurs), l’écran avertit dès que des numéros de l’année sont déjà attribués. `documentSequences(year)` renvoie pour chaque type le prochain numéro (au moins le minimum) et ce minimum (`apps/api/src/services/accounting/company.ts`).

## Documents créés à partir d’un autre

`createFromDocument` (mutation `createDocumentFrom`) :

- la source doit être définitive (« Validez d’abord le document d’origine. ») et non archivée ;
- seuls : devis → facture ou facture d’acompte, facture ou acompte → avoir (« Ce document ne peut pas être créé à partir de celui-ci. ») ;
- client, service, contact, projet, période de prestation, référence, TVA, remise générale sont copiés (client et projet gardés même archivés) ; date = celle donnée ;
- facture depuis un devis : lignes du devis sans ses déductions, plus une déduction « Déjà facturé : F… » par document et par taux pour ce qui a déjà été facturé sur le devis (factures et acomptes définitifs moins leurs avoirs définitifs) ; une déduction d’acompte est liée à son acompte ; conditions, mode de règlement et intérêts de retard du devis repris, échéance recalculée ;
- avoir : lignes de la facture, objet « Avoir sur la facture F… », conditions par défaut d’un avoir ; ses lignes restent modifiables et son total n’est pas plafonné à celui de la facture (un geste commercial), seul ce qui est dû au client l’est ([Paiements et soldes](#paiements-et-soldes)).
- « Dupliquer » (`duplicateDocument`) : copie en brouillon du même type, sans ses déductions d’acompte (un acompte ne se déduit qu’une fois, `withoutDeductions`) ; le modèle d’une facture récurrente est copié de même.

Montant déjà facturé sur un devis (`invoicedAmounts`, champ `invoicedNet`, calculé en une requête pour tous les devis d'une liste) : somme HT des factures et acomptes définitifs issus du devis moins leurs avoirs définitifs.

## Factures d’acompte

`createDepositInvoice` (mutation `createDepositInvoice`) :

- pourcentage strictement positif et au plus 100 (« Pourcentage d’acompte invalide (plus de 0 et jusqu’à 100 %). ») ; 30 % par défaut via `createDocumentFrom` ;
- depuis un devis d’Ordo : définitif (« Une facture d’acompte s’établit à partir d’un devis validé. »), non archivé ; une ligne « Acompte de 30 % pour le devis D2600004 de 5 100,00 € HT du 12/10/2026 » (unité « Acompte ») au pourcentage du total HT ; un devis à plusieurs taux donne une ligne par taux, dont la somme est le pourcentage de ses bases positives (`percentSplit` : le plus gros taux prend l’arrondi), le montant que l’écran annonce, sauf si une base est négative (« Part soumise à la TVA à 20 % ») ; conditions du devis reprises ; objet du devis ou « Acompte — devis D… » ;
- depuis un devis importé : il doit être un devis (« Une facture d’acompte s’établit à partir d’un devis. ») rattaché à un client (« Rattachez d’abord le devis importé à un client. »), non archivé ; une seule ligne au taux usuel le plus proche de TVA/HT (`VAT_RATES` : 20, 10, 5,5, 2,1, 0, ceux que l’éditeur propose) ; TVA applicable si le devis a de la TVA ; lien `importedSourceId`.

Acomptes à déduire (`deductibleDeposits`, requête `deductibleDeposits`) : acomptes définitifs du client, par taux, moins leurs avoirs définitifs et les déductions des autres documents (brouillons compris, le document en cours exclu) ; une déduction portée par un avoir définitif rend son montant ; seuls les restes positifs sont proposés, du plus ancien au plus récent.

## Statuts de suivi

`apps/api/src/services/accounting/document-statuses.ts`, constantes dans `packages/shared/src/accounting/document-tracking.ts` :

- portées : `QUOTE` (devis) et `INVOICE` (factures, acomptes et avoirs) (`scopeOf`) ;
- catégories : devis `TO_SEND`, `SENT`, `ACCEPTED`, `REFUSED` ; factures `TO_SEND`, `SENT`, `PAID`, `CREDIT_DUE` (`STATUS_CATEGORIES_BY_SCOPE`) ; une catégorie d’une autre portée est refusée (« Catégorie invalide pour ce type de document. ») ;
- chaque catégorie de chaque portée a toujours un statut : `ensureDocumentStatuses` crée ceux qui manquent (libellé de la catégorie, numéroté « (2) »… si pris ; couleurs par défaut), à chaque lecture des statuts dans un espace PRO ;
- les changements automatiques donnent le premier statut actif de la catégorie (`statusOf`), sinon un archivé, sinon le statut par défaut recréé ;
- libellé et couleur suivent `labelFormSchema` ; libellé unique (« Un statut porte déjà ce libellé. ») ; voir [Nommage](../cross-cutting/naming.md) ;
- le dernier statut d’une catégorie ne peut ni changer de catégorie ni être supprimé (« C’est le dernier statut de sa catégorie : il est nécessaire au suivi automatique. ») ;
- supprimer un statut donne à ses documents (d’Ordo et importés) le premier autre statut actif de la même catégorie, sinon le premier archivé ;
- un statut archivé reste celui de ses documents mais n’est plus donné (voir [Archivage](../cross-cutting/archiving.md)).

## Suivi automatique

| Évènement               | Effet                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| Validation              | Statut « À envoyer ».                                                                                        |
| Envoi noté (`markSent`) | Statut « Envoyé » choisi, sinon le premier « Envoyé » si le document était « À envoyer » (ou sans statut).   |
| Acceptation d’un devis  | Statut « Accepté », date d’acceptation.                                                                      |
| Paiement, avoir validé  | `syncPaymentStatus` (ci-dessous).                                                                            |
| Statut changé à la main | Quitter « Accepté » efface la date d’acceptation ; passer à « Accepté » la met à aujourd’hui si elle manque. |

`syncPaymentStatus` (factures, acomptes et avoirs définitifs, et documents liés par un avoir) :

- statut « Avoir à créer » : inchangé tant qu’aucun avoir définitif n’existe ; ensuite « Payée » si le reste dû est nul ou négatif, sinon « Envoyée » (ou « À envoyer » sans envoi) ;
- reste dû ≤ 0 et pas « Payée » : « Payée » ;
- reste dû > 0 et « Payée » ou sans statut : « Envoyée » (ou « À envoyer ») ;
- autres statuts choisis à la main : gardés.

## Envoi, acceptation, relances

`apps/api/src/services/accounting/document-tracking.ts` :

- Le suivi ne concerne que les documents définitifs (« Le suivi ne concerne que les documents validés. », « Seul un document validé peut être envoyé. ») non archivés.
- Statut donné à la main : de la portée du document (sinon « Statut » introuvable) ; un statut archivé est refusé sauf s’il est déjà le sien.
- Envoi (`sendingData`) : moyen parmi `MAIL`, `CHORUS`, `POST`, `HAND`, `OTHER` (« Moyen d’envoi inconnu. ») ; date pas dans le futur (« La date d’envoi ne peut pas être dans le futur. ») ; sans date ou aujourd’hui : maintenant ; un jour passé est enregistré à midi UTC. Le statut donné doit être de catégorie « Envoyé » (« Ce statut n’est pas un statut d’envoi. »). L’envoi d’un mail depuis l’éditeur note `MAIL`.
- Acceptation (`acceptQuote`) : devis seulement (« Seul un devis peut être accepté. ») ; le devis signé remplace le précédent (l’ancien fichier est supprimé). Rend le devis tel qu’enregistré. `removeSignedQuote` retire le fichier.
- Relance notée (`addReminder`) : factures et acomptes seulement (« Seule une facture peut être relancée. ») ; note multiligne de 4 000 caractères au plus (« 4 000 caractères maximum. »), refusée plutôt que coupée ; vide → null. Rend la relance notée. Supprimer une relance est refusé sur un document archivé.

Destinataire (`billingRecipient` ; `billingRecipients` pour une liste, champ `billingEmail`) : email du contact, sinon du service, sinon du client.

Factures à relancer (requête `overdueInvoices`, sans argument : aujourd’hui à Paris côté API ; `remindableInvoiceIds` de `services/accounting/document-tracking.ts`, qui ne lit que les factures encore dues et envoyées) : factures et acomptes d’Ordo définitifs **qu’on peut relancer** (`reminderRefusal`, `packages/shared/src/accounting/accounting.ts`) : envoyés (`sentAt`), encore dus, et en retard de plus de `REMINDER_DELAY_DAYS` (15) jours : le jour où ils sont payables (`payableOn`) plus 15 jours est avant aujourd’hui (payable le 1er : relançable dès le 17). Triés de la première payable à la dernière, puis par numéro (`byPayableDay`). Une facture en retard depuis 15 jours ou moins, jamais envoyée, ou importée (Ordo ne l’a pas émise) n’y est pas ; elle reste « En retard » (voir [Retard](#retard)). `dueDays` (même fichier) lit les dates d’un document stocké en jours pour `isInvoiceLate` et `reminderRefusal`, aussi pour le prévisionnel. Écran : voir [Relances](../../features/finances/accounting.md#relances).

Relance groupée (`sendReminders`, `apps/api/src/services/accounting/reminders.ts`) :

- boîte d’envoi requise (« Choisissez la boîte d’envoi. »), de 1 à 100 factures (« Aucune facture choisie. », « 100 factures maximum à la fois. ») ;
- un mail par facture avec son PDF et la signature de la boîte ; texte de `reminderMail` (objet « Relance — Facture F… — Société », montant, échéance, reste dû) ;
- un résultat par id demandé : un id d’un document importé est refusé « Facture importée : elle se relance hors d’Ordo. », un id inconnu « Facture introuvable. » ;
- une facture est sautée et signalée : « Ce n’est pas une facture validée. », message d’archivage, les refus de `reminderRefusal` (« Pas encore envoyée. », « Déjà réglée. », « Pas encore à relancer : 15 jours après l’échéance. »), « Aucune adresse mail pour ce client. », ou l’erreur d’envoi (« Envoi impossible. ») ;
- chaque relance envoyée est notée « Relance par mail (groupée) ».

## Retard

Une seule règle du retard d’une facture, pour toute l’application (`isInvoiceLate`, `packages/shared/src/accounting/accounting.ts`) : une facture ou une facture d’acompte, d’Ordo ou importée, est **en retard** quand il en reste un montant dû (reste dû > 0 : ni réglée, ni trop payée) et que le jour où elle est payable est passé (avant aujourd’hui, jour de Paris). Ce jour (`payableOn`) est son échéance, sinon (sans échéance) sa date d’émission : elle est alors payable à réception. Un avoir ou un devis n’est jamais en retard.

- Reste dû : `documentBalances` pour un document d’Ordo (avoirs définitifs déduits, voir [Paiements et soldes](#paiements-et-soldes)), `importedBalances` pour un importé (TTC moins ses règlements, 0 une fois « réglé » ; ses avoirs importés ne le réduisent pas).
- Utilisée par : le champ `overdue` d’un document d’Ordo et d’un importé (badge « En retard » de leur tableau, alerte du suivi), le prévisionnel de la trésorerie (mouvements attendus `INVOICE` et `IMPORTED` en retard, « En retard » de ses tableaux de bord et de la tuile « À encaisser » de l’accueil, voir [Trésorerie](treasury.md#prévisionnel)), les graphiques des tableaux de bord (état « En retard »).
- Une facture en retard ne se relance qu’une fois en retard de plus de `REMINDER_DELAY_DAYS` (15) jours, si elle a été envoyée (voir les factures à relancer, ci-dessus).
- Devis (champ `overdue`, « Expiré ») : définitif, statut « À envoyer » ou « Envoyé », date de validité (`dueDate`) passée.

## Paiements et soldes

`documentBalances` (montants en centimes) :

- facture ou acompte : payé = somme de ses affectations de trésorerie ; crédité = TTC de ses avoirs définitifs ; reste dû = TTC − crédité − payé + remboursé sur ses avoirs (négatif : trop-perçu) ;
- avoir : remboursé = ses affectations ; dû au client = son TTC moins ce qui est remboursé, limité, s’il annule une facture, à ce qui rend cette facture trop payée.

Documents importés (`importedBalances`) : TTC − affectations, 0 s’ils sont réglés hors trésorerie. Les soldes sont calculés une fois par requête GraphQL (cache par contexte).

Paiement (`recordPayment`, schéma `documentPaymentSchema`) :

- compte requis (« Le compte est requis. ») ; l’écran propose le compte d’encaissement du document s’il est ouvert, sinon le compte d’encaissement par défaut, sinon le premier compte ouvert ; date, montant positif (« Montant positif attendu. ») d’au plus 99 999 999, moyen facultatif (l’écran ne propose que les moyens non archivés du bon sens et présélectionne le premier d’entre eux nommé dans les conditions de règlement du document) ;
- seul un document définitif qui n’est pas un devis (« Seul un document validé (facture ou avoir) peut être réglé. »), non archivé ;
- compte actif, moyen non archivé et du bon sens (entrée pour une facture, sortie pour un avoir : « Ce moyen de paiement ne sert pas aux entrées. » / « … aux sorties. ») ;
- crée, par la trésorerie (`createPaymentEntry`, `services/treasury/payment-entries.ts`), un mouvement réel daté du jour du paiement (valeur et opération), libellé « Règlement F… — Client » (ou « Remboursement A… — Client »), montant positif (négatif pour un remboursement), client et projet du document, même archivés (ce sont les siens : un paiement n’est jamais refusé pour eux), affecté au document ;
- catégories : celles réglées pour les paiements de factures ou les remboursements d’avoirs (profil de la société, mutation `setInvoiceTreasuryCategories`) qui ne sont pas archivées et sont utilisables pour la trésorerie (une autre n’est pas mise sur le mouvement, sans refus : le mouvement peut n’en avoir aucune), sinon la catégorie « Ventes » (facture) ou « Remboursements clients » (avoir) la plus ancienne non archivée et utilisable pour la trésorerie si elle existe, à défaut « Ventes (entrée) » / « Remboursements clients (sortie) » ;
- puis `syncPaymentStatus`, dans la même transaction que le mouvement : un échec n’en laisse aucun des deux. Voir [Trésorerie](treasury.md).

## Factures récurrentes

`apps/api/src/services/accounting/recurring-invoices.ts`, schéma `recurringInvoiceSchema` :

- planification : `label` obligatoire (250), `recurrence` (règle partagée, son rythme seul, voir [Dates](../cross-cutting/dates.md) ; mensuelle ou annuelle seulement, `RECURRING_INVOICE_FREQUENCIES` : une quotidienne ou hebdomadaire est refusée, « Une facture récurrente se répète chaque mois ou chaque année. » sous sa fréquence ; une modification qui ne change pas la répétition ne la vérifie pas), `exceptions` (rangées à part, `repetitionData`, un jour ou une période, avec un motif : supprimée ou annulée, rien n'est à émettre ces jours-là ; modifiée (un jour seulement), sa facture émise à un autre jour (`startDate`), son montant celui du modèle ; omises : celles rangées ; elles comptent pour la prochaine date d'émission, l'émission et le prévisionnel), `startDate` (premier jour), `active` ;
- seule une facture peut devenir récurrente (« Seule une facture peut être rendue récurrente. »), non archivée ; elle est copiée comme modèle (`TEMPLATE`), la facture elle-même ne change pas ;
- aucune facture n’est émise automatiquement : ni par une tâche de fond, ni à la création ou à la modification d’une récurrente ; une facture à émettre l’est à la main (« Émettre »), en brouillon, puis validée comme toute facture ;
- date d’émission d’une occurrence : son jour, ou l’autre jour de son exception modifiée (`issuedOccurrences` : une occurrence d’un autre jour de la règle déplacée là comprise) ; prochaine date (`nextDate`, `nextIssueDate`) : la première date d’émission pas encore émise d’une occurrence qui a lieu (une annulée ou supprimée n’est jamais à émettre), à partir du début à la création, cherchée sur environ 800 jours ; les occurrences dont la date d’émission est avant elle sont émises ; aucune : récurrente terminée (`nextDate` null) ;
- à émettre (`hasIssueDue`, champ `toIssue`) : une récurrente active (pas en pause), ni archivée ni en brouillon, dont la prochaine date est aujourd’hui (Paris) ou passée ; les dates passées non émises restent toutes à émettre, chacune à sa date, jusqu’à leur émission, ou leur suppression ou annulation par une exception ; une récurrente archivée, en pause ou en brouillon n’a rien à émettre ;
- pause et archivage (`ISSUE_DUE_FIRST`) : refusés tant que la récurrente a des factures à émettre (« Émettez ou annulez d’abord les factures à émettre. » ; archivage : `settleRecurringArchive` dans `setArchived`, toute la sélection refusée) ; à la reprise (« En pause » éteint) ou à la restauration, elle repart d’aujourd’hui (`restartedNextDate` : sa première date d’émission à partir d’aujourd’hui, ou de sa prochaine date si elle est après) : les dates tombées pendant la pause ou l’archivage ne sont pas à émettre ;
- émission (`issueRecurringInvoice(id, issueDate)`, mutation `issueRecurringInvoice`) : seulement la prochaine date d’émission, si elle est due (sinon « Cette facture n’est pas la prochaine à émettre. » ; en pause : « Une facture récurrente en pause n’émet rien : réactivez-la d’abord. » ; en brouillon : « Facture récurrente en brouillon : rendez-la active pour l’émettre. » (`DRAFT_ISSUE`) ; archivée : refusé) ; une facture en brouillon par occurrence émise ce jour-là (deux occurrences le même jour : deux factures), depuis le modèle ; les dates s’émettent dans l’ordre seulement, la plus ancienne d’abord ; la date de la facture est la date d’émission, ou celle de la dernière facture définitive ou importée si elle est après (`latestIssueDate` : un brouillon n’est jamais daté avant elle, voir la chronologie ci-dessus), l’échéance du modèle est décalée d’autant ; l’occurrence émise reste celle de sa date d’émission ; client et projet gardés même archivés ; la prochaine date passe à la suivante (`nextIssueDate`) avant la création des factures, si elle n’a pas déjà bougé (deux clics en même temps n’émettent qu’une fois), et y revient si la création échoue (les brouillons déjà créés supprimés ; sauf si elle a changé entre-temps) ;
- modification (`updateRecurringInvoice`, input `RecurringInvoiceChanges`, rend la récurrente enregistrée) : seuls les champs envoyés changent, les autres gardés ; refusés (`movedIssueRefusal`) : une occurrence modifiée à un jour avant la première facture, ou, nouvelle ou son jour changé, avant aujourd’hui (« Une facture déplacée est émise à partir d’aujourd’hui, et pas avant la première facture. » ; à la création : avant la première facture seulement), ou sur un jour dont les factures sont déjà émises (« Les factures de ce jour sont déjà émises : choisissez un autre jour. ») ; une occurrence dont la facture est déjà émise ne se déplace plus, et son déplacement ne se change ni ne se retire (« Cette facture est déjà émise : elle ne se déplace plus. ») ; la prochaine date n’est recalculée que si la répétition, ses exceptions ou la première date changent (`nextIssueAfterChange`) : la première date d’émission à partir de la prochaine date enregistrée quand elle est passée (les factures à émettre le restent), sinon d’aujourd’hui (ou de la première date si elle est après ; de demain quand des factures sont déjà émises aujourd’hui : les factures d’un jour s’émettent ensemble), sans les occurrences déjà émises ; mettre la première date plus tôt, ou prolonger une récurrente terminée, n’ajoute donc aucune date passée à émettre ; la mise en pause ne la change pas ;
- modifier une récurrente archivée est refusé ; le modèle se modifie comme un brouillon (refusé si la récurrente est archivée) ;
- suppression : le modèle est supprimé avec la récurrente (cascade) ; les factures émises sont gardées (`recurringId` mis à null).

### Facture récurrente en brouillon

Une facture récurrente peut être un brouillon (`draft` ; `createRecurringInvoice(documentId, input, draft)`, `setDraft(RECURRING_INVOICE, …)`), à part de sa pause (`active`) ; elle n’est pas archivée. En brouillon, elle n’a rien à émettre (ni « À émettre », ni « Émettre » : `DRAFT_ISSUE`) et ses factures à venir ne sont pas dans le prévisionnel de trésorerie, comme en pause ; rendue active, ses dates d’émission passées non émises sont de nouveau à émettre (sa prochaine date ne change pas). Comme la pause, la mise en brouillon est refusée tant qu’elle a des factures à émettre : « Émettez ou annulez d’abord les factures à émettre. » (`ISSUE_DUE_FIRST`, `assertRecurringDraftable`) ; son bouton « Brouillon » est alors désactivé avec ce message. Brouillon et pause restent deux états : la pause arrête une récurrente en cours (interrupteur « En pause » de son panneau, le champ `active` à l’envers ; colonne « État » : « En cours » / « En pause », pour ne pas se confondre avec « Brouillon » / « Active »), le brouillon la prépare avant qu’elle compte. Voir [Brouillons](../cross-cutting/drafts.md).

## Documents importés

`apps/api/src/services/accounting/imported-documents.ts`, schéma `importedDocumentSchema` :

- `type` (les quatre types), `number` obligatoire (250, « Le numéro est requis. »), `issueDate` obligatoire, `dueDate` après la date ;
- client d’Ordo ou nom libre (250) requis (« Choisissez un client ou saisissez son nom. ») ; client et projet archivés refusés sauf s’ils sont déjà les siens ;
- `label` (250), `note` (markdown, 65 536), totaux HT, TVA, TTC (de −99 999 999 à 99 999 999), devise ISO à trois lettres (« Devise invalide. ») ;
- `settled` : réglé ou remboursé hors trésorerie, plus attendu ;
- numéro unique par type dans l’espace (« Un document importé de ce type porte déjà ce numéro. »), jamais celui d’un document d’Ordo (« Ce numéro est déjà celui d’un document d’Ordo. », `NUMBER_GIVEN_BY_ORDO`, à l’import et quand le numéro change) ;
- modification (`updateImportedDocument`, `ImportedDocumentPatch`) : seuls les champs changés sont envoyés, vérifiés comme le document entier (client et projet relus seulement quand ils sont donnés), seuls eux écrits ; le document enregistré est rendu ;
- fichier facultatif ; en modification, un nouveau fichier remplace l’ancien (supprimé après coup ; en cas d’échec, le nouveau est supprimé) ; supprimer le document supprime son fichier ;
- modification, projet, statut et envoi refusés sur un importé archivé ;
- statut donné à la main ou effacé (de la portée du document, pas un statut archivé sauf le sien) ; envoi noté comme pour un document d’Ordo, avec un statut « Envoyé » obligatoire ; aucun suivi automatique (les paiements ne sont pas suivis par Ordo, hors affectations de trésorerie) ;
- un numéro importé au format d’Ordo fait avancer la numérotation, et sa date compte pour la chronologie ;
- compte d’encaissement (`collectionAccountId`, `setImportedCollectionAccount`, mutation `setImportedDocumentCollectionAccount`) : comme celui d’un document d’Ordo (un seul champ, refusé sur un devis et sur un archivé, compte archivé refusé sauf s’il est déjà le sien) ; un importé qui n’est pas un devis prend à l’import le compte d’encaissement par défaut ; quand son type change (`collectionAfterType`), un devis perd son compte, un devis devenu facture ou avoir sans compte prend le compte par défaut.

## Catalogue

`apps/api/src/services/accounting/catalog.ts`, schéma `catalogItemSchema` :

- `kind` : `ITEM` ou `DISBURSEMENT` ; `label` obligatoire (250) ; `description` markdown (65 536) ; unité ; prix ; TVA 0 à 100 ;
- un débours est toujours enregistré à TVA 0 ;
- modifier un article archivé est refusé (restaurer d’abord) ; seuls les champs changés sont envoyés (`updateCatalogItem`, `CatalogItemPatch`), vérifiés comme l’article entier, seuls eux écrits (son taux avec son type : un débours n’en a pas), l’article enregistré rendu ;
- supprimer un article ne change pas les documents (les lignes sont des copies) ;
- liste triée par libellé ; un article archivé n’est plus proposé.

## Clients : coordonnées, services, contacts

`apps/api/src/services/accounting/client-parties.ts`, schémas de `packages/shared/src/accounting/accounting.ts` :

- type `COMPANY` ou `INDIVIDUAL` ; un particulier perd TVA, SIREN, SIRET et code d’activité ; un professionnel perd prénom et nom ;
- adresse : jusqu’à 4 lignes de 250 caractères, code postal 20, ville 250, région 250, pays ISO à deux lettres (« Pays invalide. ») ; vide = pas d’adresse (`hasAddress`) ;
- téléphones : 10 au plus, libellé 250, numéro de 3 à 30 caractères (« Numéro invalide. ») ;
- email (« Adresse email invalide. ») et site http(s) (« Adresse invalide (http ou https). ») ; vides → null ;
- SIREN 9 chiffres avec clé de Luhn (« SIREN invalide (9 chiffres). »), SIRET 14 chiffres avec clé de Luhn sauf établissements de La Poste (`356000000…`) (« SIRET invalide (14 chiffres). ») ; espaces retirés ;
- le SIREN ou le SIRET d’un client société (`COMPANY`, « Professionnel » ; un particulier n’en a pas, rien n’est exigé pour lui) est une mention obligatoire de tous les documents comptables (devis, factures, factures d’acompte, avoirs) : au moins le SIREN, ou le SIRET ; la validation d’un document pour un client société qui n’a ni l’un ni l’autre est refusée (« Ajoutez le SIREN ou le SIRET du client (sa fiche) avant de valider. », `finalizeDocument`) ; un document émis ne se modifie pas (une mention manquante se corrige par un avoir puis un nouveau document) ;
- service : libellé obligatoire (250), adresse, email, téléphones ; position en fin de liste ;
- contact : prénom obligatoire (« Le prénom est requis. »), nom (règle des noms de personne), email, fonction (250), téléphones, service facultatif du même client ;
- modifications (`updateClientDetails` de `services/projects/clients.ts`, le service des clients ; `updateClientService`, `updateClientContact`, `ClientDetailsPatch`, `ClientServicePatch`, `ClientContactPatch`) : seuls les champs changés sont envoyés, vérifiés comme les coordonnées, le service ou le contact entiers (le service d’un contact relu seulement quand il est donné), seuls eux écrits (le type d’un client avec les noms ou identifiants qu’il retire), l’élément enregistré rendu ;
- toute modification est refusée sur un client archivé ou un contact archivé ; un contact archivé reste supprimable, pas un contact d’un client archivé ; supprimer un service garde ses contacts (rattachés au client) ; un contact ou un service supprimé est retiré des documents (`SetNull`) ;
- un client ayant des documents ne peut pas être supprimé (relation `Restrict` du schéma).
- un contact peut être aussi un contributeur (un au plus, `Contributor.contactId`, choisi dans la fiche du contributeur) : le contributeur a alors son adresse et ses téléphones, sans anniversaire (voir [Personnes](../cross-cutting/people.md#lien-dun-contributeur)) ; le contact lui-même ne change pas ; supprimé, le contributeur reste, sans lien.
- archivage d’un contact (`setArchived(CLIENT_CONTACT)` ; écran : voir [Clients : section « Facturation »](../../features/finances/accounting.md#clients--section--facturation-)) : en lecture seule jusqu’à sa restauration, plus proposé comme nouveau choix (contact d’un document, lien d’un contributeur ; celui déjà choisi reste) ; archivé et restauré avec son contributeur, dans les deux sens, jamais avec le client ; tant que le client est archivé, le contact n'est pas restauré, ni par son contributeur : « Restaurez d’abord le client. ». Archiver un client archive ses contacts actifs et leurs contributeurs ; le restaurer restaure ceux archivés avec lui (voir [Archivage](../cross-cutting/archiving.md#client)).
- Suppression d’un client qui a des documents comptables : refusée avant tout changement (« Ce client a des documents comptables : archivez-le plutôt. », `deleteClient`) ; ses documents le gardent (leur acheteur, leurs numéros).

## Profil de la société

`apps/api/src/services/accounting/company.ts`, schéma `companyProfileSchema` :

- une ligne par espace, créée vide au premier accès ;
- modification (`updateCompanyProfile`, `CompanyProfilePatch`) : seuls les champs changés sont envoyés, vérifiés comme le profil entier, seuls eux écrits ; le profil enregistré est rendu ;
- `name` obligatoire (« Le nom de la société est requis. ») ; `contact` 250, forme juridique 250, capital 250, immatriculation 500 (mention légale, `LEGAL_TEXT_MAX`), SIREN, SIRET, code d’activité 20, TVA 20 ;
- `vatApplicable` ; `vatExemptionText` obligatoire (« La mention est requise. », 500 : mention légale), par défaut « TVA non applicable, art. 293 B du CGI » ;
- IBAN contrôlé (ISO 13616, modulo 97 : « IBAN invalide. »), BIC 8 ou 11 caractères (« BIC invalide (8 ou 11 caractères). ») ; espaces retirés, majuscules ;
- conditions de règlement et intérêts de retard : 500 caractères chacun (mentions légales), mode de règlement 250 ;
- défauts : conditions « À 30 jours », `paymentDays` 30 (0 à 365), mode « Virement bancaire », intérêts « Trois fois le taux d’intérêt légal », autres mentions « Pas d’escompte pour paiement anticipé. », libellé de référence « Référence dossier » (obligatoire, 250), validité des devis 30 jours (1 à 365) ;
- logo : PNG ou JPEG seulement (« Logo en PNG ou JPEG uniquement. ») ; l’ancien logo est supprimé, sauf s’il est celui d’un document définitif : un document validé garde le logo de la société à sa validation (`AccountingDocument.logoId`) ;
- catégories de trésorerie des paiements de factures et des remboursements d’avoirs : réglées depuis la trésorerie, absentes des documents imprimés.

## PDF

`apps/api/src/services/accounting/accounting-pdf.ts`, route `GET /api/accounting/documents/:id/pdf` (`?download=1` pour télécharger, `?paid=1` pour l’acquittée ; « PDF impossible. » en cas d’échec) :

- PDF/A-3b, A4 ; titre = titre du document (+ « acquittée ») ;
- brouillon et modèle : vendeur et acheteur actuels, filigrane « PROVISOIRE », « Provisoire » à la place du numéro ; définitif : vendeur et acheteur figés à la validation ;
- en-tête : logo (ignoré s’il est illisible), nom, forme juridique et capital (« SASU au capital de 1 000 € »), immatriculation (« RCS Lyon 912 345 678 »), SIRET (sinon SIREN), code APE, TVA, adresse, « Contact : » ; à droite : type, « N° … », « Date », « Valable jusqu’au » (devis) ou « Échéance » (« À réception » si payable à réception), « Prestation », « Devis » ou « Facture d’origine », référence ; acheteur placé dans la fenêtre d’enveloppe (nom, SIRET sinon SIREN, service, « À l’attention de … », adresse ; pays omis pour la France), TVA dessous ;
- objet, introduction (markdown imprimé par `markdownBlocks`, `services/core/printed-markdown.ts` : titres, listes, blocs de code et paragraphes, marques retirées ; un lien avec son adresse, un lien de l'app, fichier joint ou tâche, avec son texte seul ; une mention « @nom » et une référence tapée « #12 » en texte seul, telles qu'écrites ; un bloc de code entre barrières (trois « ` » ou « ~ » ou plus ; fermé seulement par une barrière du même caractère, au moins aussi longue, sans rien après) avec ses lignes telles qu'écrites, retrait compris, ses barrières omises, en retrait ; la description d'une ligne de même), tableau des lignes avec en-tête répété : « Désignation », « Qté », « Unité », « PU HT », « Remise » (si une ligne en a), « TVA » (si applicable), « Total HT » (« Total ») : quantité, prix unitaire, remise en % et taux avec leurs décimales (5 au plus, sans zéros inutiles ; un prix garde ses centimes : « 0,12345 € », `formatPrice`), montants et totaux au centime ; une valeur trop longue pour sa colonne (« 999 999,12345 ») est écrite plus petite, jamais sur deux lignes ; débours notés « Débours, hors TVA » ;
- totaux : « Sous-total HT », « Remise (x %) », « Déjà facturé », « Total HT », « TVA x % sur … », « Débours », « Total TTC » (« Net à payer » sans TVA, « Total de l’avoir ») ; sans TVA, la mention d’exonération (sinon « TVA non applicable ») ;
- acquittée : section « Facture acquittée » avec « Réglée le … (moyen) » par paiement et « Pour acquit, le … » ; seulement pour une facture ou un acompte définitif (« Seule une facture validée peut être acquittée. ») entièrement réglé (« La facture n’est pas entièrement réglée : enregistrez d’abord son règlement. ») ;
- conclusion, puis « Conditions » : « Mode de facturation » (devis), « Conditions de règlement », « Mode de règlement », « Acompte à la commande » (devis), « Intérêts de retard », « Indemnité forfaitaire pour frais de recouvrement en cas de retard : 40 € » (client professionnel, sauf avoir), autres mentions ; « Coordonnées bancaires » (titulaire, banque, IBAN, BIC) si le RIB est affiché et l’IBAN connu ;
- devis : bloc « Bon pour accord » (« À ____, le __ / __ / ____ », « Signature et cachet ») ;
- pied de page : « Facture N° … du … » (ou « provisoire ») et « page / total » ;

## Factur-X

`apps/api/src/services/accounting/factur-x.ts` :

- factures (380), acomptes (386) et avoirs (381) définitifs embarquent `factur-x.xml` (UN/CEFACT CII D16B, profil EN 16931, relation « Alternative ») et les métadonnées XMP ; pas les devis ni les brouillons ;
- la description d'une ligne en texte brut (`markdownText`, la même lecture que le PDF : un bloc par ligne, une liste avec ses marques « • », « 1. », « [x] », un bloc de code avec ses lignes) ;
- unités UN/ECE : `C62`, `HUR`, `DAY`, `MON`, `LS` ;
- prix unitaires, quantités et taux à 5 décimales au plus, sans zéros inutiles ; montants au centime ;
- catégories de TVA : standard `S`, taux zéro `Z`, exonéré `E` (franchise `VATEX-FR-FRANCHISE` avec la mention, débours `VATEX-EU-79-C`) ;
- les montants déjà facturés sont des lignes négatives ; la remise générale est une remise de document par taux, comme répartie par les totaux ; seul un avoir référence un document précédent, sa facture d’origine (`InvoiceReferencedDocument`) ; une facture ou un acompte issu d’un devis ne cite pas le devis.

## Export ZIP

`apps/api/src/services/accounting/accounting-zip.ts`, route `GET /api/accounting/documents/zip?from=&to=&types=&imported=1` (« Archive impossible. ») :

- dates réelles (« Période invalide. »), début avant fin (`END_AFTER_START`), au moins un type (« Choisissez au moins un type de document. ») ;
- documents définitifs dont la date tombe dans la période (bornes comprises), en PDF avec Factur-X, un dossier par type (« Devis », « Factures », « Factures d’acompte », « Avoirs ») ;
- avec `imported`, fichiers des documents importés de la période (« F… (importé).pdf ») ;
- aucun fichier : « Aucun document sur cette période. » ; nom « Documents comptables du … au ….zip ».

## Archivage

Documents d’Ordo (`ACCOUNTING_DOCUMENT`), récurrentes (`RECURRING_INVOICE`), documents importés (`IMPORTED_DOCUMENT`), articles (`CATALOG_ITEM`) et statuts (`DOCUMENT_STATUS`) s’archivent par la mutation générique (voir [Archivage](../cross-cutting/archiving.md)). Archivé : lecture seule (« Élément archivé : restaurez-le pour le modifier. »), rien ne peut en être créé (facture, avoir, acompte, duplication, récurrente), mais un définitif archivé garde son numéro et son PDF. Une facture ou un acompte encore dû (d’Ordo, définitif, ou importé ; `assertSettledBeforeArchive`, `services/accounting/document-tracking.ts`) ne s’archive pas : archivé, il ne pourrait plus recevoir son paiement ; refus « Facture non réglée : elle ne peut pas être archivée. » (plusieurs : « N factures non réglées ne peuvent pas être archivées : F…, F…. »). La restauration n’est jamais refusée. Une facture déjà archivée encore due reste comptée par la trésorerie (« À encaisser », « En retard »). Les commentaires des documents, importés et articles suivent les règles de [Commentaires](../cross-cutting/comments.md).
