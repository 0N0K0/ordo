# Code web de la facturation

Tous les fichiers de `apps/web/src/features/accounting/` (api, pages, components, lib) et ce qu’ils exportent, avec leur rôle et leurs principaux utilisateurs. Les écrans sont décrits dans [Facturation](../../../features/finances/accounting.md), les règles de l’API dans [Règles métier de la facturation](../../../business-rules/finances/accounting.md).

## Utilisateurs hors du dossier

| Fichier                                                         | Ce qu’il utilise                                                                                                               |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `app/router.tsx`                                                | `AccountingPage`, `DocumentPage`, `ImportedDocumentPage` (dans `ProOnly`).                                                     |
| `app/layout/QuickActions.tsx`                                   | `openNewDocument` (action rapide « Devis »).                                                                                   |
| `features/projects/pages/ClientPage.tsx`                        | `ClientBillingSection`, `ProjectBillingPanel`.                                                                                 |
| `features/projects/pages/ProjectPage.tsx`                       | `ProjectBillingPanel`, `ProjectResourcesPanel`.                                                                                |
| `features/tasks/api/index.ts`, `features/treasury/api/index.ts` | `accountingQueryKey` (invalidation).                                                                                           |
| `features/treasury/components/EntryForm.tsx`                    | `useAccountingDocuments`, `useImportedDocuments`.                                                                              |
| `features/home/**`                                              | `useBillingSummary`, `useOverdueInvoices`, types `BillingSummary`, `AccountingDocumentSummary`, `ImportedDocument`. |
| `features/dashboards/**`                                        | `useAccountingDocuments`, `useImportedDocuments`, `useDocumentStatuses`, `DOCUMENT_TYPE_LABELS`, types.                        |
| `features/time/components/TimeLog.tsx`                          | `DRAFT_NAME`.                                                                                                                  |
| `features/treasury/pages/TreasuryPage.tsx`                      | `useRecurringInvoices`, `useRecurringOccurrenceMenu` (actions d’une occurrence d’une facture récurrente dans le prévisionnel). |

Briques de la trésorerie utilisées ici : `AccountSelectField` (compte d’encaissement d’un document, d’un importé, par défaut), `useShownAccounts` et `paymentAccountId` (`PaymentForm`), `accountWithRole` (`CompanySettings`) ; voir [Code web de la trésorerie](treasury.md).

## api

Requêtes et mutations GraphQL (via `execute` de `api/graphql-client` et TanStack Query). Toutes les clés commencent par `accountingQueryKey` ; les mutations passent par `useAccountingMutation`, qui invalide toute la facturation (voir [API web](../../api.md)).

### `api/index.ts`

Société, numérotation et fiche de facturation des clients. Fragment `CompanyProfileFields` ; documents `CompanyProfile`, `DocumentSequences`, `ClientBilling`, `UpdateCompanyProfile`, `SetCompanyLogo`, `SetDocumentSequence`, `UpdateClientDetails`, `CreateClientService`, `UpdateClientService`, `DeleteClientService`, `CreateClientContact`, `UpdateClientContact`, `DeleteClientContact`.

| Export                                                                                                                    | Rôle                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `CompanyProfile` (type)                                                                                                   | Profil de la société (fragment).                                                                                       |
| `ClientBilling`, `ClientService`, `ClientContact` (types)                                                                 | Fiche de facturation d’un client, un service, un contact.                                                              |
| `AccountingDocumentType`, `ClientContactInput`, `ClientDetailsInput`, `ClientServiceInput`, `CompanyProfileInput` (types) | Réexportés.                                                                                                            |
| `accountingQueryKey`                                                                                                      | `['accounting']`, racine de toutes les clés.                                                                           |
| `useCompanyProfile()`                                                                                                     | Profil de la société. Utilisé par `CompanySettings`, `CatalogItemForm`, `DocumentEditor`.                              |
| `useDocumentSequences(year)`                                                                                              | Numérotation d’une année. `NumberingSettings`.                                                                         |
| `useClientBilling(id)`                                                                                                    | Coordonnées, services et contacts d’un client (avec `archived`, du client et de chaque contact). `ClientBillingSection`, `ClientPartyForms`, `DocumentEditor` (contacts archivés non proposés, sauf celui du document). |
| `useClientContacts(enabled?)`, `AnyClientContact` (type) | Tous les contacts de tous les clients (`clientContacts`, archivés et clients archivés compris, avec `archived` et `client { id name archived }`) : ceux auxquels un contributeur peut être lié (pas en PERSO). `ContributorLinkField`. |
| `useAccountingMutation(mutationFn)`                                                                                       | Mutation qui invalide `accountingQueryKey` (`useInvalidatingMutation`). Base de toutes les mutations du dossier.       |
| `useCompanyMutations()`                                                                                                   | `update` (les champs changés, `CompanyProfilePatch` ; le profil rendu écrit, seules les pages de documents ouvertes rechargées : un brouillon montre la société), `setLogo`, `setSequence`. |
| `useClientPartyMutations()`                                                                                               | `updateDetails`, `createService`, `updateService`, `deleteService`, `createContact`, `updateContact`, `deleteContact` ; les mises à jour envoient les champs changés (`ClientDetailsPatch`, `ClientServicePatch`, `ClientContactPatch`), écrivent l’élément rendu dans la facturation du client (fragments `ClientDetailsFields`, `ClientServiceFields`, `ClientContactFields`) et rechargent les pages de documents ouvertes ; le nom, l’email ou les téléphones d’un contact rechargent aussi les contacts de tous les clients et les tâches (le contributeur lié montre l’email et les téléphones du contact) ; `deleteContact` recharge la facturation et les tâches. |

### `api/documents.ts`

Documents d’Ordo, récurrentes, documents importés et ressources de projet. Fragments `AccountingDocumentListFields` (listes) et `AccountingDocumentFields` (page : lignes, temps, documents liés, paiements, relances…), `ImportedDocumentFields`, `RecurringInvoiceFields`.

| Export                                                  | Rôle                                                                                                                                                                                                             |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AccountingDocument` (type)                             | Document complet (page).                                                                                                                                                                                         |
| `AccountingDocumentSummary` (type)                      | Document des listes.                                                                                                                                                                                             |
| `RecurringInvoice` (type)                               | Facture récurrente avec son modèle ; `toIssue` : des factures à émettre (sa prochaine date due).                                                                                                                                                                              |
| `ProjectResource` (type)                                | Fichier ou lien d’un projet.                                                                                                                                                                                     |
| `ImportedDocument`, `ImportedDocumentInput` (types)     | Document importé.                                                                                                                                                                                                |
| `RecurringSettings` (interface), `RecurringChanges` (type)  | `label`, `recurrence`, `exceptions`, `startDate`, `active` ; `RecurringChanges` : ceux changés seulement (`update`, input `RecurringInvoiceChanges`). |
| `useLatestDocumentDate(type, documentId, enabled?)`     | Date du dernier document du type (borne de la date d’un brouillon). `DocumentEditor`.                                                                                                                            |
| `useDeductibleDeposits(clientId, documentId, enabled?)` | Acomptes du client restant à déduire ; inactif sans client. `DeductDepositMenu`.                                                                                                                                 |
| `useAccountingDocuments(filter?, enabled?)`             | Documents (hors modèles), filtrés par `clientId` ou `projectId`.                                                                                                                                                 |
| `useAccountingDocument(id)`                             | Un document. `DocumentEditor`.                                                                                                                                                                                   |
| `fetchNewDocumentDefaults(variables)`                   | Valeurs par défaut d’un nouveau document (requête `newDocumentDefaults`). `NewDocumentForm`.                                                                                                                     |
| `useRecurringInvoices()`                                | Factures récurrentes. `RecurringList`, `DocumentEditor`, `TreasuryPage`.                                                                                                                                                         |
| `useProjectResources(projectId)`                        | Ressources d’un projet. `ProjectResourcesPanel`.                                                                                                                                                                 |
| `useDocumentMutations()`                                | `create`, `update` (les champs changés, `AccountingDocumentPatch` ; le document rendu, fragment `AccountingDocumentFields`, écrit dans sa page et dans les listes, `writeInLists` ; seules les requêtes que touchent les champs envoyés rechargées, `documentTouchedKeys`), `remove` (ne recharge pas le document supprimé), `finalize`, `createFrom`, `createDeposit`, `duplicate`, `addAttachments`, `removeAttachment`, `setProject`, `setCollectionAccount` (compte d’encaissement, définitifs compris ; `null` : aucun). |
| `useRecurringMutations()`                               | `create` (`draft` : créée en brouillon), `update` (les champs changés seulement ; la récurrente rendue, fragment `RecurringInvoiceFields`, écrite dans leur liste, son libellé seul ne recharge que la trésorerie, dont les lignes prévues portent son nom ; tout autre champ recharge toute la facturation), `issue` (`{ id, issueDate }` : les factures de sa prochaine date due créées en brouillon, mutation `issueRecurringInvoice`, qui rend leurs `id` et `issueDate` ; recharge toute la facturation, trésorerie comprise), `remove`.                                                                                                                                                                                    |
| `useProjectResourceMutations()`                         | `addLink`, `addFiles`, `update` (les champs changés seulement), `remove`, `move`.                                                                                                                                                               |
| `useImportedDocument(id)`                               | Un document importé (null s’il est introuvable). `ImportedDocumentPage`.                                                                                                                                         |
| `useImportedDocuments(filter?, enabled?)`               | Documents importés, filtrés par client ou projet.                                                                                                                                                                |
| `useImportedDocumentMutations()`                        | `create`, `update` (les champs changés, `ImportedDocumentPatch` ; le document rendu écrit dans ses listes et sa page ; ce que touchent ses champs rechargé : `importedTouchedKeys`), `remove`, `setStatus`, `markSent`, `setProject`, `setCollectionAccount` (compte d’encaissement ; `null` : aucun).                                                                                                                                             |

### `api/catalog.ts`

| Export                  | Rôle                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- |
| `CatalogItem` (type)    | Article du catalogue.                                                                                           |
| `useCatalogItems()`     | Catalogue (clé `[...accountingQueryKey, 'catalog']`). `CatalogPanel`, `DocumentLinesEditor`, `TimeBillingForm`. |
| `useCatalogMutations()` | `create`, `update`, `remove` ; invalident seulement le catalogue (`useCatalogMutation`, interne), sauf `update` : les champs changés (`CatalogItemPatch`), l’article rendu (fragment `CatalogItemFields`) écrit parmi les produits, rien rechargé. |

### `api/tracking.ts`

Statuts, factures à relancer et suivi. Documents `DocumentStatuses`, `OverdueInvoices`, `SendDocumentReminders`, `CreateDocumentStatus`, `UpdateDocumentStatus`, `DeleteDocumentStatus`, `SetDocumentTrackingStatus`, `MarkDocumentSent`, `AcceptQuote`, `RemoveSignedQuote`, `AddDocumentReminder`, `DeleteDocumentReminder`, `RecordDocumentPayment`.

| Export                              | Rôle                                                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `DocumentStatus` (type)             | Statut de suivi.                                                                                                      |
| `OverdueInvoice` (type)             | Facture à relancer (envoyée, encore due, en retard de plus de 15 jours). |
| `useDocumentStatuses()`             | Statuts des deux portées. `TrackingPanel`, `StatusMenu`, `DocumentStatusSettings`, tableaux de bord.                  |
| `useOverdueInvoices(today)`         | Factures à relancer (`reminderRefusal`, aujourd’hui de l’API ; `today` ne sert qu’à la clé de la requête), dans l’ordre de l’API (`byPayableDay`), archivées retirées. `AccountingPage`, `OverdueInvoicesPanel`, accueil (`BillingCard`). |
| `useDocumentStatusMutations(scope)` | `create`, `update`, `remove`, au format du gestionnaire de listes (`SettingsList`).                                   |
| `useTrackingMutations()`            | `setStatus`, `markSent`, `accept`, `removeSigned`, `addReminder`, `sendReminders`, `deleteReminder`, `recordPayment`. |

## pages

### `pages/AccountingPage.tsx`

| Élément                                                       | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AccountingPage` (export)                                     | Page `/accounting` : en-tête, onglets (`PageTabs`, `usePageTab`) : « Tableau de bord » (`dashboard`, par défaut : `AccountingDashboard`), par type, « À envoyer » (« Nouveau document », `newDocumentMenu`, dans la barre de leur tableau : `actions` de `DocumentsTable`), « À relancer », « Récurrentes », « Catalogue » ; paramètres (`PageSettings`, `SettingsTabs` via `useSettingsTab`) « Export ZIP », « Suivi », « Ma société ». Convertit l’ancien paramètre `settingsTab`, redirige l’ancien onglet `tracking`. Calcule les documents « À envoyer » et les années proposées au ZIP. |
| `SETTINGS_TABS`, `PAGE_TABS`, `ACCOUNTING_MOVED_TABS`         | Onglets des paramètres (`zip`, `statuses`, `company`, `columns` en dernier : `AccountingColumnDefaults`), tous les onglets (ceux par type : `DOCUMENT_TABS`), anciens onglets déplacés.                                                                                                                                                                                                                                                                                                                                                                     |
| `RecurringList`                                               | Tableau des récurrentes : libellé et état modifiables en place et en lot (`bulkSaver` ; l’état par `ChipChoiceCell` sur `RECURRING_STATES`), archivage, suppression (`useDeleteRecurringInvoices`), chaque cellule n’envoie que son champ, badge « À émettre » (`toIssue`), « Modifier la planification » en action principale, ou « Émettre » (`useIssueRecurringEntry`) quand elle est à émettre, « Modifier la planification » en tête du menu, « Ouvrir le modèle » ; une récurrente en brouillon porte le badge « Brouillon » (`DraftBadge`), son « Archiver » désactivé ; « Mettre en brouillon » / « Rendre active » dans la barre de sélection (`draftRowsAction`).                                                                                                                                                                                                                                                                |

### `pages/DocumentPage.tsx`

| Export         | Rôle                                                                        |
| -------------- | --------------------------------------------------------------------------- |
| `DocumentPage` | Page `/accounting/:id` : lit l’id de l’adresse et affiche `DocumentEditor`. |

### `pages/ImportedDocumentPage.tsx`

| Export                 | Rôle                                                                                                                                                                                                                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ImportedDocumentPage` | Page `/accounting/imported/:id` : `DetailHeader` (badge « Importé », télécharger, « Modifier » via `openImportForm`, archiver), aperçu du fichier (`FilePreview`, `viewableKind`) ou état vide, section « Suivi » (`StatusMenu` + `chooseTrackingStatus`, `DocumentBalanceBadge`), « Informations », commentaires (`IMPORTED_DOCUMENT`). |

## components

### `components/DocumentEditor.tsx`

| Élément                                      | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DocumentEditor({ id })` (export)            | Charge le document ; squelette, erreur, introuvable (`DetailNotFound`) ; remonte `Editor` quand l’état change (clé `id-status`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `Editor({ document })`                       | Éditeur : formulaire `useAppForm` avec `accountingDocumentInputSchema`, enregistré champ par champ (`useFieldSave` avec `ON_BLUR` : textes, lignes, remise, acompte en les quittant (montant et type ensemble, le type aussitôt s’il change, jamais sans son montant : `withSavedDiscounts` dans `toSaved`) ; `toSaved` retire les lignes vierges, `withoutBlankLines`, qui ne bloquent rien ; les champs changés seulement par `update`, les lignes un seul champ ; lecture seule si définitif ou archivé ; `SaveStatus` en tête de la colonne principale ; `settled` avant l’aperçu et la validation ; temps passé, acompte déduit : `commit` de plusieurs champs ensemble ; les conditions de règlement, qui donnent l’échéance d’une facture, par leur « Enregistrer » : `together` et `derive` (`dueDateForTerms`) de `useFieldSave`, `GroupSaveButton` sous le champ, l’échéance posée et envoyée avec elles), totaux en direct (`computeTotals`) d’un brouillon ou d’un modèle, ceux figés à la validation d’un définitif (`frozenTotals` de l’API), actions d’en-tête (aperçu, PDF, acquittée, envoyer, valider, supprimer, acompte, facturer, avoir, rendre récurrente, dupliquer ; des `ActionButton` sans couleur propre, comme ailleurs, « Supprimer » en `danger`), bandeaux, aperçu / détails d’un définitif, sections « Client et dates », « Contenu », « Conditions et mentions », colonne « Suivi », « Totaux », pièces jointes, documents liés, commentaires (`DOCUMENT`). Fonctions internes : `confirmFinalize`, `confirmDelete`, `preview`, `openDocumentMail` (mail ou relance, `documentMailOptions` + `useMailComposer`), `createFrom`, `openTimeBilling`. Colonne latérale : section « Encaissement » (pas sur un devis) avec `AccountSelectField` (`setCollectionAccount`), modifiable sur un définitif, lecture seule archivé. |
| `documentValues(document)`                   | Valeurs du formulaire d’un document stocké (aussi `saved`, le document du cache suivi).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `TotalRow`                                   | Ligne du tableau des totaux (montant en centimes).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `AttachmentsSection({ document, readOnly })` | Section « Pièces jointes » : joindre, ouvrir, retirer (`confirmRemoveAttachment`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

### `components/DocumentLinesEditor.tsx` (+ `DocumentLinesEditor.module.css`)

| Élément                          | Rôle                                                                                                                                                                                                                                                                                                                              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DocumentLinesEditor` (export)   | Lignes d’un document : liste de `LineRow`, ajout d’article, débours, texte, depuis le catalogue (articles non archivés), `extraActions` (temps passé, acompte). Props : `lines`, `totals`, `onChange`, `readOnly`, `vatApplicable`, `currency`, `errors` (chemins `lines.N.label`), `extraActions`, `onCommit` (les lignes peuvent être enregistrées : une ligne quittée, une ligne déplacée, retirée ou ajoutée du catalogue). Utilisé par `DocumentEditor`. |
| `newDocumentLine(kind, vatRate)` | Ligne vierge (débours : forfait, TVA 0).                                                                                                                                                                                                                                                                                          |
| `LineRow`                        | Une ligne (`onLeave` quand le focus la quitte) : badge du type (« Acompte » si liée), libellé, menu (description, déplacer, retirer), quantité, unité, prix, TVA, remise, total, description markdown (`MarkdownEditor` / `MarkdownView`).                                                                                                                             |
| `useLineKeys(count)`             | Clés stables des lignes (sans id) à travers déplacements et retraits.                                                                                                                                                                                                                                                             |
| CSS `.line` / `.kind`            | Fond des lignes texte, bord orange des déductions ; badge non rétréci.                                                                                                                                                                                                                                                            |

### `lib/document-totals.ts`

- `documentBalance(document)` : ce qui reste à payer d’un document ; aucun pour un devis (rien ne s’y paie) ni pour un document sans reste calculé (un brouillon) : cellule vide, « est vide ». Valeur, tri et filtre de « Reste dû » (`useDocumentColumns`).
- `documentTotalValue(types)` : ce qu’un document ajoute aux totaux d’une colonne de montant de son tableau (`totalValue`) : un tableau d’un seul type, ses montants tels quels ; de plusieurs types, ce qui est dû : devis laissés de côté, avoirs en négatif. Utilisé par `useDocumentColumns`. Tests : `apps/web/test/column-total.test.ts`.

### `components/DocumentsTable.tsx`

| Élément                                                                                     | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DocumentsTable` (export)                                                                   | Tableau des documents d’Ordo et importés (`DataTable`, `useDataView`) : colonnes, vues (`first`, par défaut `DOCUMENT_VIEWS`), totaux du pied et de chaque groupe (valeurs de total `documentTotalValue`, devise `currency`), statut et projet modifiables en place et en lot, pièces jointes, commentaires, actions de ligne et de sélection. Props : `tableKey`, `projectId`, `title`, `documents`, `imported`, `showType`, `showClient`, `empty`, `first`, `actions` (boutons de la barre du tableau : « Nouveau document »). Utilisé par `AccountingPage`, `ProjectBillingPanel`. |
| `Row` (`DocumentRow`), `rowKey`                                                                             | Ligne étiquetée `ordo` / `imported` et sa clé (`taggedKey`).                                                                                                                                                                                                                                                                                                                                                        |
| `DOCUMENT_VIEWS`                                                                            | « Cette année », « L’année dernière », « Tous ».                                                                                                                                                                                                                                                                                                                                                                    |
| `StatusChoice`, `scopeOf(type)`                                                             | Statut choisi avec sa portée ; portée d’un type.                                                                                                                                                                                                                                                                                                                                                                    |
| `ImportedTracking`                                                                          | Cellule statut d’un importé : `StatusMenu`, `DocumentBalanceBadge` et `OverdueBadge` (son champ `overdue`).                                                                                                                                                                                                                                                                                                                                               |
| `OrdoActions`                                                                               | Actions d’un document d’Ordo : paiement / remboursement (`openPaymentDialog`), dupliquer (`duplicateRowsAction`, copie en brouillon ouverte), PDF, archiver.                                                                                                                                                                                                                                                                                                            |
| `setTracking`, `deleteImported`, `ordoCells`, `importedCells` (internes à `DocumentsTable`) | Statut sur plusieurs lignes (envoi via `openSentDialog`), suppression d’importés, cellules propres à chaque origine.                                                                                                                                                                                                                                                                                                |

### `components/AccountingDashboard.tsx`

- `AccountingDashboard()` : onglet « Tableau de bord » de `AccountingPage` : 4 tuiles `AmountTile` — « Facturé cette année » (`yearNet`) et « Devis en attente » (`pendingQuotesNet`, nombre de `pendingQuotes`) de `useBillingSummary`, « À encaisser » et « En retard » de `useReceivables` (trésorerie ; « Chargement impossible » si la projection n’a pas pu être lue, `failed`) — puis `DashboardBoard section="ACCOUNTING" title="Facturation"`.

### `components/AccountingColumnDefaults.tsx`

- `AccountingColumnDefaults()` : onglet « Colonnes » des paramètres de la facturation : `ColumnDefaults` des tableaux des documents par type (`DOCUMENT_TABS`, `documentsTableKey`), `documents-to-send` (« À envoyer »), `overdue-invoices` (« À relancer »), `recurring-invoices` (« Récurrentes »), `catalog` (« Catalogue »), `time-billing` (« Temps à facturer »), puis `ProjectDocumentsColumnDefaults`. Utilisé par `AccountingPage`.
- `ProjectDocumentsColumnDefaults()` : `ColumnDefaults` du tableau `project-documents` (« Documents d’un projet ou d’un client »). Utilisé par `AccountingColumnDefaults` et l’onglet « Facturation » des paramètres d’un projet.
- Internes : `NO_ROWS`, `NO_COMMENTS`.

### `components/TrackingPanel.tsx`

| Élément                                                         | Rôle                                                                                                                                                                                                      |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TrackingPanel({ document, onRemind, remindPending })` (export) | Section « Suivi » d’un définitif : statut, retard, envoi, acceptation et devis signé, payé / reste dû / paiements, relances. Ouvre ses formulaires dans le panneau latéral ; retirer le devis signé et supprimer une relance passent par `confirmDestructive`. Utilisé par `DocumentEditor`. |
| `AcceptForm`                                                    | Date d’acceptation et devis signé (`accept`).                                                                                                                                                             |
| `ReminderForm`                                                  | Note d’une relance hors Ordo (`addReminder`) : `Textarea` limité à `PLAIN_TEXT_MAX` (4 000).                                                                                                              |
| `Dialog` (type)                                                 | `payment`, `accept`, `reminder`, `sent`.                                                                                                                                                                  |

### `components/TrackingBadge.tsx`

| Export                                                       | Rôle                                                                                                                                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `StatusMenu({ type, current, onSelect, pending, readOnly })` | Badge du statut avec menu des statuts non archivés de la portée (l’actuel gardé) ; badge seul en lecture seule ou sans statut (« Sans statut »). Utilisé par `DocumentsTable`, `ImportedDocumentPage`. |
| `TrackingBadge({ document, editable, onSelect })`            | Statut d’un document (brouillon : `DraftBadge` de `components/feedback`, ou statut modifiable via `DocumentStatusMenu`) et `OverdueBadge`.                                                                                   |
| `OverdueBadge({ type })` | Badge orange d’un document en retard (son champ `overdue`) : « Expiré » (devis) ou « En retard ». `TrackingBadge`, `ImportedTracking` (`DocumentsTable`). |

Interne : `DocumentStatusMenu` (statut d’un document d’Ordo, par défaut via `chooseTrackingStatus`), type `TrackedDocument`.

### `components/DocumentBalanceBadge.tsx`

| Export                                              | Rôle                                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `DocumentBalanceBadge({ balance, currency, size })` | « Reste … » en orange ou « Réglé » en vert. `DocumentsTable`, `ImportedDocumentPage`. |

### `components/document-cells.tsx`

| Export                                                       | Rôle                                                                                    |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `DocumentProjectCell({ document, projects, label, onSave })` | Projet modifiable en place (`EditableSelect`), lecture seule si archivé.                |
| `DocumentAttachmentsCell(props)`                             | Pièces jointes d’un document d’Ordo (ouvrir, retirer, joindre) ou fichier d’un importé. |

Les deux sont utilisés par `DocumentsTable`.

### `components/NewDocumentForm.tsx`

| Export                                                   | Rôle                                                                                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `NewDocumentForm({ type, clientId, projectId, onDone })` | Client et projet, puis création du brouillon avec `fetchNewDocumentDefaults` et ouverture (`useAsyncAction`). Ouvert par `openNewDocument`. |

### `components/DepositInvoiceForm.tsx`

| Élément                                                                       | Rôle                                                                                                                                    |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `DepositInvoiceForm({ quoteId, importedQuoteId, clientId, onDone })` (export) | Facture d’acompte depuis un devis d’Ordo ou importé, pourcentage et aperçu de la ligne (montant : `percentOf` du total HT en centimes, comme l’API) ; crée puis ouvre. Ouvert par `openDepositForm`. |
| `QuoteChoice`, `DepositInvoiceFormProps`                                      | Devis proposé (valeur `ordo:<id>` / `imported:<id>`), props.                                                                            |

### `components/DeductDepositMenu.tsx`

| Export                                                                               | Rôle                                                                                                                                                                            |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DeductDepositMenu({ clientId, documentId, lines, currency, vatApplicable, onAdd })` | Bouton « Déduire un acompte » et menu des acomptes restant à déduire (moins les lignes en cours) ; ajoute une ligne de déduction par taux. Rien sans acompte ; absent du modèle d’une facture récurrente (un acompte ne se déduit qu’une fois). `DocumentEditor`. |

### `components/DiscountInput.tsx`

| Export                 | Rôle                                                                                                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Discount` (interface) | `value`, `type` (tous deux null sans remise), de `lib/discount`.                                                                                                                                                                                                                             |
| `DiscountInput`        | Montant (`AmountInput`) et choix % / devise (`SegmentedControl`) d’une remise ou d’un acompte ; 0 retire la remise ; % par défaut ; le type choisi reste pendant la saisie du montant (vidé puis retapé : `typedDiscount`), et reste dans le formulaire tant qu’il n’y a pas de montant (jamais envoyé sans lui : `withSavedDiscounts`). Props : `value`, `type`, `currency`, `typeLabel`, `onChange`, et celles d’un champ numérique. `DocumentEditor`, `DocumentLinesEditor`. |

### `components/TimeBillingForm.tsx`

| Élément                    | Rôle                                                                                                                                                                                                                                               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TimeBillingForm` (export) | Temps terminé non facturé d’un projet sur une période, à cocher, transformé en lignes (`timeLines`) : regroupement, unité, prix (ou tarif du catalogue), heures par jour, arrondi, TVA ; au pied, toujours visible (`FormActions`), ce qu’ajoute « Ajouter les lignes » (temps, durée, lignes, montant HT, `secondary`) à côté de lui. `onAdd(lines, time, period)`. Ouvert par `DocumentEditor`. |
| `TimeBillingFormProps`     | Props.                                                                                                                                                                                                                                             |

### `components/PaymentForm.tsx`

| Élément                                      | Rôle                                                                                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `PayableDocument` (interface, export)        | `id`, `type`, `balance`, `paymentMethods`, `collectionAccountId`.                                                                      |
| `PaymentForm({ document, onDone })` (export) | Attend comptes et réglages de trésorerie (squelette), filtre les moyens du bon sens. Utilisé par `openPaymentDialog`, `TrackingPanel`. |
| `PaymentFields`                              | Formulaire (`documentPaymentSchema`) : compte (d’abord celui de `paymentAccountId` : le compte d’encaissement du document, sinon celui par défaut, sinon le premier ; comptes de `useShownAccounts`, dans leur couleur), date, montant, moyen (non archivés seulement, `itemSelectProps` ; présélectionné : le premier moyen non archivé nommé dans les conditions de règlement) ; message sans compte. |

### `components/SentForm.tsx`

| Export                                            | Rôle                                                                                                      |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `SentForm({ sentAt, sentVia, onSubmit, onDone })` | Moyen (Chorus Pro par défaut) et date d’envoi (pas après aujourd’hui). `openSentDialog`, `TrackingPanel`. |

### `components/RecurringForm.tsx`

| Élément                                                     | Rôle                                                                                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `RecurringForm({ documentId, recurring, draft?, onDone })` (export) | Planification (`draft` : la nouvelle créée en brouillon ; existante, son bouton d’état « Brouillon » / « Active » en tête, `DraftButton`) : libellé, première facture, répétition (`RuleRepetition` sans hebdomadaire ni « Ne se répète pas » ; ses exceptions par `openRecurringExceptions`), l'interrupteur « En pause » (le champ `active` à l'envers) ; nouvelle : « Créer » ; existante : enregistrée champ par champ, chaque fois le champ changé seulement (sa répétition avec ses exceptions, `ruleApart`) (`useFieldSave`, libellé en le quittant, répétition une fois un choix fait, un nombre quitté ou les exceptions appliquées, `SaveStatus`, récurrente du cache `useRecurringInvoices` suivie, archivée en lecture seule). Disposition `DetailLayout` : en-tête, le libellé ; principal, la répétition ; côté, « Planification » (première facture, « En pause »). Ouvert par `openRecurringForm`. |
| `recurringValues(recurring?)`                               | Valeurs du formulaire (aussi `saved`). |
| `FORM_SCHEMA`                                               | `recurringInvoiceSchema` avec une répétition obligatoire (« Choisissez une répétition. »).                                                                               |

### `components/ImportedDocumentForm.tsx`

| Export                                       | Rôle                                                                                                                                                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ImportedDocumentForm({ document, onDone })` | Import ou modification d’un document importé (`importedDocumentSchema`) : type, numéro, dates, devise, client ou nom, projet, totaux (TTC recalculé), fichier, description, « Déjà réglée hors trésorerie », et pour un existant qui n’est pas un devis « Compte d’encaissement » (`AccountSelectField`, `setCollectionAccount`, enregistré seul). Nouveau : « Importer » ; existant : enregistré champ par champ, les champs changés seulement (`useFieldSave` avec `ON_BLUR` : les textes ; les trois totaux `TOTALS` ensemble par leur « Enregistrer », `together` et `GroupSaveButton` sous eux, jamais en quittant l’un d’eux ; `importedPatch` interne : le nom libre du client renvoyé quand son client change, lu dans les valeurs enregistrées avec les champs changés, exception écrite de la garde eslint du `save` ; le fichier choisi envoyé à part, `SaveStatus`, document du cache suivi par `useCachedItem` sur `[...accountingQueryKey, 'imported']`, archivé en lecture seule). Disposition `DetailLayout` : en-tête, le numéro (champ « Numéro ») et ce qu’est un import ; principal, type, objet, client ou nom, projet, fichier, description (`FormDescription`) ; côté, les groupes « Dates » (date, échéance ou validité), « Totaux » (devise, totaux et leur « Enregistrer ») et, sauf un devis, « Encaissement » (« Déjà réglée hors trésorerie », compte d’encaissement). Ouvert par `openImportForm`. |
| `importedValues(document?)`, `importedInput(values)`, `importedOf(data)` | Valeurs du formulaire (aussi `saved`), entrée de l’API (sans le fichier, nom libre seulement sans client), documents importés des données d’une requête. |

### `components/DocumentsZipForm.tsx`

| Élément                                              | Rôle                                                                                                                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DocumentsZipForm({ onDone, year, years })` (export) | Période (`usePeriodRange`, `PeriodRangeFields`, année civile), types, importés ; télécharge `/api/accounting/documents/zip` (`fetchDownload`). `AccountingPage`. |
| `TYPES`, `ZipPeriod`, `ZIP_PERIODS`                  | Types, périodes proposées.                                                                                                                                       |

### `components/OverdueInvoicesPanel.tsx`

| Élément                             | Rôle                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OverdueInvoicesPanel()` (export)   | Onglet « À relancer » : tableau, sélection (`leading` ; sans adresse, pas sélectionnable), envoi et jour payable (`payableOn`), état vide avec `REMINDER_DELAY_DAYS`, choix de la boîte mail, « Non relancées depuis 7 jours », confirmation puis `sendReminders` avec bilan. `AccountingPage`. |
| `REMIND_AFTER_DAYS`                 | 7 jours sans relance.                                                                                                                                                             |
| `daysSinceReminder(invoice, today)` | Jours depuis la dernière relance.                                                                                                                                                 |

### `components/CatalogPanel.tsx`

| Élément                             | Rôle                                                                                                                                                                                   |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CatalogPanel()` (export)           | Onglet « Catalogue » : tableau modifiable en place et en lot (nature par `ChipChoiceCell` sur `CATALOG_KINDS`, pastille « Débours » du libellé par `ItemBadge` du même état), « Afficher les archivés » (`useArchivedToggle`), nouvel article, archivage, suppression, commentaires. `AccountingPage`. |
| `CatalogItemForm({ item, onDone })` | Formulaire d’un article (`catalogItemSchema`) et ses commentaires (`CATALOG_ITEM`) ; nouveau : « Ajouter » ; existant : enregistré champ par champ, les champs changés seulement (`useFieldSave`, libellé, description et prix en les quittant, `SaveStatus`, article du cache suivi, archivé en lecture seule). Disposition `DetailLayout` : en-tête, le libellé ; principal, la nature, la description (`FormDescription`), puis les commentaires ; côté, « Quantité et prix » (unité, prix unitaire, TVA). `catalogValues(item?, vatApplicable?)` donne ses valeurs.                                                                                                    |

### `components/CompanySettings.tsx`

| Élément                      | Rôle                                                                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `CompanySettings()` (export) | Onglet « Ma société » : profil (`CompanyForm`), `DefaultCollectionSetting` et `NumberingSettings`. `AccountingPage`.             |
| `DefaultCollectionSetting()` | Section « Encaissement » : « Compte d’encaissement par défaut » (`AccountSelectField`, rôle `defaultCollection` lu par `accountWithRole`, `setDefaultCollectionAccount`). |
| `companyValues(profile)`     | Valeurs du formulaire.                                                                                                           |
| `CompanyForm({ profile })`   | Profil (`companyProfileSchema`) : identité et logo, adresse (`AddressFields` de [components/address](../../components/address.md), par `fieldProps`), coordonnées, TVA, RIB, conditions par défaut ; enregistré champ par champ, les champs changés seulement (`useFieldSave` avec `ON_BLUR`, `SaveStatus`), sans bouton. |
| `NumberingSettings()`        | Prochain numéro de chaque type pour une année, aperçu (`documentNumber`), avertissement sous le tableau quand un numéro laisse un trou après ceux déjà attribués de l’année (interne `sequenceGap`), « Enregistrer » par type : la seule exception voulue à l’enregistrement champ par champ, un compteur de numéros se change par une validation délibérée, pas en tapant.                                        |

### `components/DocumentStatusSettings.tsx`

| Élément                              | Rôle                                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DocumentStatusSettings()` (export)  | Onglet « Suivi » : statuts des devis et des factures. `AccountingPage`.                                                                          |
| `DESCRIPTIONS`                       | Textes d’aide par portée.                                                                                                                        |
| `ScopeStatuses({ scope, statuses })` | `SettingsList` (`DOCUMENT_STATUS`) avec champ « Catégorie » et nombre de documents par statut (voir [Paramètres](../../components/settings.md)). |

### `components/ClientBillingSection.tsx`

| Élément                                       | Rôle                                                                                                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ClientBillingSection({ clientId, readOnly? })` (export) | Section « Facturation » d’un client : carte du client, contacts sans service, cartes des services ; interrupteur « Afficher les archivés » (contacts archivés masqués par défaut, `useArchivedToggle`), boutons « Coordonnées », « Nouveau service », « Nouveau contact ». `readOnly` (client archivé) : panneaux en lecture seule (« Voir »), ni ajout ni suppression ; donné aux panneaux comme source suivie (`useLiveSource`, interface interne `RowReadOnly` de `ContactRow` / `ServiceCard`) : un panneau ouvert passe en lecture seule quand le client est archivé ailleurs. `ClientPage`. |
| `ContactInfo`                                 | Adresse (`addressLines`, `countryName` de [lib](../../lib.md#texte-liens-ensembles)), email et téléphones (`ContactLines`), site (lien seulement en http(s)).                                                                                        |
| `ContactRow`                                  | Un contact : « Modifier » / « Voir » (`openContactForm`), « Archiver » / « Restaurer » (`archiveEntry`, `useSlotSourceArchiving('CLIENT_CONTACT')` : son contributeur le suit, une confirmation de perte ; pas sur un client archivé), supprimer (confirmation ; aussi un contact archivé, pas sur un client archivé) ; archivé : badge, lecture seule. |
| `ServiceCard`                                 | Un service et ses contacts (ceux montrés) ; ajouter un contact, modifier, supprimer.                                                                                                                |

### `components/ClientPartyForms.tsx`

| Élément                                                              | Rôle                                                                                          |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `ClientDetailsForm({ client, readOnly? })` (export)                     | Coordonnées de facturation (`clientDetailsSchema`), champs selon professionnel / particulier ; enregistrées champ par champ, les champs changés seulement (`useFieldSave` avec `DETAILS_ON_BLUR`, adresse et téléphones par `fieldProps`, erreurs par `nestedErrors`, client du cache `useClientBilling` suivi), sans bouton. Disposition `DetailLayout` : en-tête, le nom du client (fixe, modifié dans `ClientForm`, lu dans l’arbre des projets `useProjectTree` pour suivre son changement) ; principal, professionnel ou particulier, prénom et nom (particulier), adresse de facturation ; côté, « Coordonnées » (email, site internet, téléphones) et « Identifiants » (professionnel : TVA, code d’activité, SIREN, SIRET). |
| `ClientServiceForm({ clientId, service, onDone, readOnly? })` (export)          | Service (`clientServiceSchema`) ; nouveau : « Ajouter » ; existant : enregistré champ par champ (même façon). Disposition `DetailLayout` : en-tête, « Libellé du service » ; principal, l’adresse ; côté, « Coordonnées » (email, téléphones ; `ContactGroup` interne, le même pour un contact).                                                              |
| `ClientContactForm({ client, contact, serviceId, onDone, readOnly? })` (export) | Contact (`clientContactSchema`), service facultatif ; nouveau : « Ajouter » ; existant : enregistré champ par champ (le service dès qu’il change) ; lecture seule si le contact ou son client est archivé (cache `useClientBilling`), ou par `readOnly`. Disposition `DetailLayout` : en-tête, son nom (fixe, lu de ses champs ; « Nouveau contact » tant qu’il est vide) ; principal, prénom, nom, fonction, service ; côté, « Coordonnées » (email, téléphones). |
| `ContactPanel({ clientId, contactId, onDone })` (export) | Panneau d’un contact existant, son client chargé (`useClientBilling`, `FormSkeleton` en attendant) ; rien si le contact n’existe plus. `openContactForm`. |
| `detailsValues(client)`, `serviceValues(service?)`, `contactValues(contact?, serviceId?)` | Valeurs des formulaires (aussi `saved`). |
| `DetailsValues`, `ServiceValues`, `ContactValues`, `PartyPanelProps`                    | Valeurs des formulaires ; `readOnly` (client archivé) : `LiveSource<boolean>` lue par `useLiveValue`, suivie le panneau ouvert.                                                                      |

Utilisés par `ClientBillingSection` et `openContactForm`.

### `components/ProjectBillingPanel.tsx`

| Export                                                     | Rôle                                                                                                                                                                                      |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProjectBillingPanel({ clientId, projectId, projectIds })` | « Documents comptables » d’un projet, ou d’un client et de ses projets (`projectIds` : filtre local) ; « Nouveau document » préremplissant client et projet, dans la barre du tableau. `ProjectPage`, `ClientPage`. |

### `components/ProjectResourcesPanel.tsx`

| Élément                                         | Rôle                                                                                                                          |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `ProjectResourcesPanel({ projectId })` (export) | Ressources d’un projet : ajout de fichiers et de liens, déplacement, modification, suppression (confirmation). `ProjectPage`. |
| `linkIcon(url)`                                 | Icône Figma, GitHub, GitLab ou lien.                                                                                          |
| `ResourceForm({ projectId, resource, onDone })` | Libellé, adresse (liens), note multiligne (`Textarea`, 4 000 caractères) (`projectLinkSchema`) ; nouveau lien : « Ajouter » ; ressource existante : enregistrée champ par champ, chaque champ en le quittant, celui-là seulement (`useFieldSave`, ressource du cache suivie). Disposition `DetailLayout` : en-tête, le libellé et « Enregistré » ; principal, la note ; côté, « Lien » (l’adresse, d’un lien seulement). `resourceValues(resource?)` donne ses valeurs. |

## hooks

### `hooks/use-document-columns.tsx`

- `useDocumentColumns(rows, { showType?, showClient? })`, `documentColumns({ rows, projectLabels, projects })` (sans les commentaires ni le choix du type et du client, sans hook : construites par le hook et par les tests) : colonnes d’un tableau de documents (numéro, type et client seulement là où ils varient, date, mois, échéance, mois d’échéance, projet, objet, statut, origine (`stateColumn`, interne `DOCUMENT_ORIGINS` : « Ordo » bleu, « Importé » `IMPORTED_LOOK`)…, commentaires des documents d’Ordo et importés) ; sans ligne (paramètres) : aucun client ni statut proposé. Utilisé par `DocumentsTable` et `AccountingColumnDefaults`.
- `DocumentRow` : ligne étiquetée `ordo` / `imported`.
- `trackingText(row)` : statut en texte (« Brouillon » pour un brouillon). Aussi lu par `DocumentsTable`.
- Interne : `documentColumns({ rows, projectLabels, projects })`.

### `hooks/use-delete-recurring-invoices.ts`

- `useDeleteRecurringInvoices()` : `(rows, clear?) => SelectionAction` : « Supprimer » de factures récurrentes (`deleteItemsAction`), la même confirmation sur une ligne, une sélection et depuis une occurrence du prévisionnel (« Toutes les occurrences ») : « … et son modèle seront supprimés définitivement ; les factures déjà émises sont conservées. ». Utilisé par `RecurringList` et `useRecurringOccurrenceMenu`.

### `hooks/use-issue-recurring-entry.tsx`

- `useIssueRecurringEntry()` : `(recurring, issueDay?) => RowAction | null` : « Émettre » d’une récurrente à émettre (`toIssue`) : les factures de sa prochaine date créées en brouillon (`useRecurringMutations().issue`), toast « Facture du 1 nov. créée en brouillon. » (« 2 factures du 1 nov. créées en brouillon. » pour deux occurrences le même jour), avec « , datée du 15 nov. » (« datées ») quand les brouillons sont datés après leur occurrence (`issuedText`, interne : dates `fmt.dayShort`) ; avec `issueDay` (la date d’émission d’une occurrence), seulement si c’est sa prochaine date ; null sinon. Utilisé par `RecurringList` et `useRecurringOccurrenceMenu`.

### `hooks/use-recurring-occurrence-menu.tsx`

- `useRecurringOccurrenceMenu()` : `(recurring, date) => { primary, items }` : actions d’une occurrence d’une facture récurrente (une ligne du prévisionnel, `date` : son jour de la règle, `occurrenceDate`) : « Modifier la planification » (principale, `openRecurringForm`), ou « Émettre » en principale (`useIssueRecurringEntry` avec sa date d’émission : son jour, ou celui de son exception modifiée), « Modifier la planification » en tête du menu ; menu « Modifier la date » et « Annuler » (cette occurrence seule : son exception, modifiée ou annulée, ouverte dans la modale des exceptions, sa carte développée, `openRecurringExceptions` avec `opened` ; toasts « Occurrence du … modifiée. », « Occurrence du … annulée. », avec « Annuler » qui remet la répétition d’avant, `undoableRepetitionSave`), « Ouvrir le modèle », « Supprimer » (`askOccurrenceDeletion`, « Toutes » : `useDeleteRecurringInvoices`). Chaque changement n’envoie que sa répétition (`ruleApart`). Utilisé par `TreasuryPage`.

## lib

### `hooks/use-billing-summary.ts`

- `useBillingSummary(today, enabled?)` : `{ summary, isError }` : `billingSummary` des documents (`useAccountingDocuments`) et des importés (`useImportedDocuments`), `null` pendant le chargement ; `isError` quand l’une des deux lectures a échoué sans données d’avant (tuiles et cartes en `failed`) ; `enabled` à faux, rien n’est lu (accueil d’un espace PERSO). Utilisé par `HomePage` (accueil) et `AccountingDashboard`.

### `lib/start-footers.ts`

Pied de départ des nouvelles vues (option `startFooter` de `useDataView`, voir [Tableau de données](../../components/data-table.md#les-vues-enregistrées)) : `DOCUMENTS_START_FOOTER` (« Somme » de « Total HT », « Total TTC », « Reste dû » : `DocumentsTable`, toutes ses vues), `OVERDUE_INVOICES_START_FOOTER` (« Reste dû » : `OverdueInvoicesPanel`), `RECURRING_INVOICES_START_FOOTER` (« Montant » : `AccountingPage`, factures récurrentes), `TIME_BILLING_START_FOOTER` (« Durée » : `TimeBillingForm`, temps à facturer). Seules les colonnes affichées dans une nouvelle vue gardent leur total (« Reste dû », masqué par défaut, seulement s’il est affiché dans « Colonnes des nouvelles vues »).

### `lib/billing-summary.ts`

| Export | Rôle |
| --- | --- |
| `BillingSummary` | CA HT du mois et de l’année, devis en attente (et total HT), brouillons. Utilisé par `useBillingSummary`, `BillingCard` et `QuotesCard` (accueil). |
| `billingSummary(documents, today, imported?)` | Calcul du résumé : archivés exclus ; brouillons comptés à part ; devis en attente = catégorie de suivi `SENT` ; avoirs en négatif ; documents importés (hors devis) comptés dans le CA ; devis triés du plus ancien envoi. Les sommes à encaisser sont celles de la trésorerie (`receivablesOf`). Utilisé par `useBillingSummary`. |

### `lib/labels.ts`

| Export                                                                | Rôle                                                                                                 |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `DOCUMENT_TYPE_LABELS`, `documentName`, `documentTitle`, `DRAFT_NAME` | Réexportés de `@ordo/shared` (voir [Partagé : facturation](../../../shared/finances/accounting.md)). |
| `isFeminineDocumentType(type)`                                        | Type au féminin (factures) pour les messages d’archivage.                                            |
| `IMPORTED_LOOK`                                                       | Pastille d’un document importé : « Importé », cyan ; « Origine » des documents et du prévisionnel de la trésorerie. |
| `CLIENT_KIND_LABELS`                                                  | « Professionnel », « Particulier ».                                                                  |
| `LINE_KIND_LABELS`                                                    | Type d’une ligne : « Article ou prestation » (`ITEM`), « Débours », « Texte », « Déjà facturé » ; les mêmes mots pour la nature d’un article du catalogue (`CATALOG_KINDS`). `DocumentLinesEditor`, `CATALOG_KINDS`. |
| `NEW_DOCUMENT_TITLES`                                                 | « Nouveau devis », « Nouvelle facture »…                                                             |
| `THE_DOCUMENT_TYPE`                                                   | « Le devis », « La facture »…                                                                        |
| `EMPTY_DOCUMENTS`                                                     | Messages vides par type.                                                                             |
| `vatRateOptions(current)`                                             | Options de TVA : taux usuels plus le taux actuel.                                                    |
| `DOCUMENT_TABS`                                                       | Onglets des documents par type de la page : « Devis », « Factures », « Acomptes », « Avoirs ». `AccountingPage`, `AccountingColumnDefaults`. |
| `documentsTableKey(type)`                                             | Tableau des documents d’un type (`documents-quote`, `documents-credit-note`…). `AccountingPage`, `AccountingColumnDefaults`. |

### `lib/discount.ts`

Logique pure d’une remise ou d’un acompte, testée par `apps/web/test/discount-type.test.ts`.

- `Discount` (interface) : `value`, `type` (tous deux null sans remise).
- `typedDiscount(typed, type)` : la remise pendant la saisie de son montant : une valeur au-dessus de 0 prend le type choisi (% d’abord) ; vidée pendant la saisie, elle garde son type (jamais changé pendant la frappe). Utilisé par `DiscountInput`.
- `withSavedDiscounts(values)` : les valeurs d’un document telles qu’enregistrées : un type d’acompte ou de remise générale sans sa valeur vaut aucun (null), donc n’est jamais envoyé seul, quelle que soit la voie (changement, champ quitté, Entrée, panneau fermé) ; le formulaire garde le type choisi. Utilisé par `DocumentEditor` (`toSaved`). La remise d’une ligne n’en a pas besoin : vidée, elle garde son type, enregistré avec la ligne (`lines`), que l’API garde sans valeur (`linesData`) : il ne repasse pas en %. Un document déjà enregistré avec un type d’acompte ou de remise générale sans montant reçoit, à la prochaine fermeture du panneau, une seule écriture qui remet ce type à `null` (sans effet sur les totaux).

### `lib/document-patch.ts`

Logique pure, testée sans navigateur (clés de `api/query-keys`).

- `documentTouchedKeys(input)` : requêtes que recharge un patch de document en plus du document écrit depuis la réponse : ses textes, mentions, service, contact, acompte et jours de prestation, rien ; le temps qu’il facture, les temps et la facturation ; les autres (client, projet, dates, lignes, remise, TVA), la facturation (ce qui est dû, la trésorerie). Utilisé par `useDocumentMutations().update`.
- `importedTouchedKeys(input)` : de même pour un document importé : sa note, rien ; son numéro, son objet et le nom libre de son client, le prévisionnel et les mouvements qui le règlent (`TREASURY_ENTRY_KEYS` : leurs règlements le montrent) ; les autres, la facturation. Utilisé par `useImportedDocumentMutations().update`.

### `lib/time-lines.ts`

| Export                        | Rôle                                                                                                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `TimeGrouping` (type)         | `TOTAL`, `DAY`, `TASK`, `ENTRY`.                                                                                            |
| `BillableTime` (interface)    | Temps à facturer : jour (à Paris, `parisDay`), secondes, description, tâches.                                               |
| `timeLines(entries, options)` | Lignes facturant du temps : temps regroupés (en tout, par jour, par tâche — un temps à plusieurs tâches est partagé à parts égales —, par temps), en heures (arrondi au quart d’heure supérieur en option) ou en jours (heures par jour), à 5 décimales (`roundNumber`) ; les descriptions deviennent une liste markdown sans doublon. Règles du temps facturé : [Règles](../../../business-rules/finances/accounting.md#temps-facturé). `TimeBillingForm`. |

Internes : `TimeLineOptions`, `quantityOf` (heures ou jours, arrondi au quart d’heure), `doneList` (descriptions en liste markdown).

### `lib/remove-attachment.ts`

| Export                                                      | Rôle                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `confirmRemoveAttachment(attachment, documentName, remove)` | Confirmation destructive puis retrait d’une pièce jointe, avec toast. `DocumentEditor`, `DocumentAttachmentsCell`. |

## Briques partagées réutilisées

Le dossier s’appuie sur les briques communes plutôt que sur des variantes : `DataTable`, `useDataView`, `bulkSaver`, `RowActions`, `EditableCells` ([Tableau de données](../../components/data-table.md)), `openFormPanel`, `openModal` ([Panneaux](../../components/panels.md)), `confirmDestructive`, `FormActions` ([Dialogues](../../components/dialogs.md)), `ActionButton`, `IconAction`, `InlineActions`, `ActionsMenu` ([Actions](../../components/actions.md)), `EmptyState`, `NoticeAlert`, `ArchivedBadge`, squelettes ([Retours](../../components/feedback.md)), `AmountInput`, `QuantityInput`, `date-range` ([Champs](../../components/inputs.md)), `MarkdownEditor`, `MarkdownView` ([Markdown](../../components/markdown.md)), `SettingsSection`, `SettingsList` ([Paramètres](../../components/settings.md)), `useAppForm` ([Hooks](../../hooks.md)), `formCallbacks`, `lib/archive`, `lib/format` ([Bibliothèque web](../../lib.md)), les toasts (`components/feedback/notify`, [Retours](../../components/feedback.md#toasts-notifytsx)).
## `components/`

### `components/payment-dialog.tsx`

| Export                        | Rôle                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------- |
| `openPaymentDialog(document)` | Ouvre `PaymentForm` (« Paiement de … » / « Remboursement de … »). `DocumentsTable`. |

### `components/new-document.tsx`

| Export                           | Rôle                                                                                           |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| `openDepositForm(preset?)`       | Ouvre `DepositInvoiceForm` dans le panneau latéral.                                            |
| `openNewDocument(type, preset?)` | Ouvre `NewDocumentForm` (ou `openDepositForm` pour un acompte).                                |
| `newDocumentMenu(preset?)`       | Entrées du menu « Nouveau document » : un type chacun, puis « Importer un document existant ». |

### `components/accounting-columns.tsx`

Colonnes des tableaux de la facturation qui ne dépendent pas des données, lues par leur tableau et par `AccountingColumnDefaults`.

| Export | Rôle |
| --- | --- |
| `OVERDUE_COLUMNS` | Colonnes facture, client, envoi, reste dû, dernière relance, destinataire. `OverdueInvoicesPanel`. |
| `catalogColumns(comments)` | Article, nature (`stateColumn`), unité, prix HT, TVA, commentaires (interne `CATALOG_COLUMNS`). `CatalogPanel`. |
| `CATALOG_KINDS` | Natures d’un article avec leur pastille (`ColumnState`), nommées par `LINE_KIND_LABELS` : « Article ou prestation » (bleu), « Débours » (violet). Colonne « Nature », sa cellule `ChipChoiceCell`, la pastille « Débours » du libellé et le choix de la nature dans le formulaire (`CatalogPanel`). |
| `workOf(entry)` | Tâches et description d’un temps en un texte (tri, export de la colonne « Temps ») ; la cellule de `TimeBillingForm` les montre l’une sous l’autre (`StackedLines`). |
| `BILLING_COLUMNS` | Colonnes « Jour », « Temps », « Durée ». `TimeBillingForm`. |
| `repetitionText(item)` | Phrase de la répétition d’une récurrente (`describeRecurrence`). `AccountingPage`. |
| `RECURRING_COLUMNS` | Colonnes des récurrentes : libellé, client, répétition, prochaine, brouillon (`draftColumn`), état (`stateColumn`), émises, montant. `AccountingPage`. |
| `RECURRING_STATES` | États d’une récurrente avec leur pastille (`ColumnState`) : « En cours » (vert), « En pause » (gris), à part de l’état brouillon (« Brouillon » / « Active »). Colonne « État » et sa cellule `ChipChoiceCell` (`AccountingPage`). |

### `components/open-recurring-exceptions.tsx`

- `openRecurringExceptions({ rule, start, onApply, opened? })` : la modale des exceptions d’une facture récurrente (`openRuleExceptions`) : supprimées, annulées (aucune facture émise) ou modifiées (sa facture émise un autre jour : « Facture le », `DateField` à partir d’aujourd’hui ; « modifiée » sur un seul jour, jamais proposée sur une période, `movedOnDayOnly` ; une période déjà modifiée se montre, sa carte dit qu’elle ne change pas de jour, et change de sorte) ; ouverte depuis une occurrence (`opened`), sa carte développée. Internes `RECURRING_INVOICE_EXCEPTION_KINDS`, `changeFields`. Utilisé par `RecurringForm` et `useRecurringOccurrenceMenu`.

### `components/imported-form.tsx`

| Export                      | Rôle                                                   |
| --------------------------- | ------------------------------------------------------ |
| `openImportForm(document?)` | Ouvre `ImportedDocumentForm` (import ou modification). |

### `components/open-contact.tsx`

| Export                                        | Rôle                                                                                                                                                       |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openContactForm(clientId, contactId, readOnly)` | Ouvre le panneau d’un contact (`ContactPanel`, « Modifier le contact », « Contact » s’il ou son client est archivé). `ContactRow`, `ContributorLinkField` (« Ouvrir la fiche »). |

### `components/sent-dialog.tsx`

| Export                                              | Rôle                                                                                                                                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `openSentDialog(options)`                           | Ouvre `SentForm` avec un titre et une sauvegarde.                                                                                                                                                             |
| `chooseTrackingStatus(document, status, mutations)` | Applique un statut ; un statut « Envoyé » demande d’abord quand et comment. Fonctionne avec les mutations d’Ordo ou des importés (type interne `TrackingMutations`). `TrackingBadge`, `ImportedDocumentPage`. |

### `components/recurring-form.tsx`

| Export                       | Rôle                                                                               |
| ---------------------------- | ---------------------------------------------------------------------------------- |
| `openRecurringForm(options)` | Ouvre `RecurringForm` (« Rendre la facture récurrente » / « Facture récurrente » ; `draft` : « Rendre la facture récurrente en brouillon », depuis l’entrée « Rendre récurrente en brouillon » du menu du bouton « Rendre récurrente » de `DocumentEditor`). |

### `components/document-pdf.tsx`

| Élément                                  | Rôle                                                                                                                                          |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `pdfUrl(id, download?, paid?)` (export)  | Adresse du PDF (`/api/accounting/documents/:id/pdf`, `?download=1`, `?paid=1`).                                                               |
| `openPdfPreview(id, title)` (export)     | Ouvre le PDF régénéré (horodatage dans l’adresse) dans le lecteur de fichiers.                                                                |
| `documentMailOptions(document)` (export) | Options du rédacteur : destinataire, objet, texte (ou mail de relance via `reminderMail`), PDF et pièces jointes, `onSent`. `DocumentEditor`. |
| `fetchFile(url, name)`                   | Télécharge un fichier d’Ordo comme `File`.                                                                                                    |
| `DocumentMail`, `PHRASES`                | Ce que le mail demande ; libellés et articles par type.                                                                                       |

