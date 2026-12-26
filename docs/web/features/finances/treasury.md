# Code web de la trésorerie

Tous les fichiers de `apps/web/src/features/treasury/` (api, pages, components, hooks, lib) et chacun de leurs exports, avec leur rôle et où ils servent. Fonctionnalités : [Trésorerie](../../../features/finances/treasury.md) ; règles API : [Règles de la trésorerie](../../../business-rules/finances/treasury.md).

Briques partagées les plus utilisées ici : `DataTable`, `useDataView`, cellules éditables et édition en masse ([Tables de données](../../components/data-table.md)), `SettingsList` / `SettingsItemForm` ([Paramètres](../../components/settings.md)), `openFormPanel` / `SidePanel` ([Panneaux](../../components/panels.md)), `SignedAmount` / `signedText` ([Montants](../../components/money.md)), clés de personnes ([Personnes](../../components/people.md)), archivage (`lib/archive`, [Lib](../../lib.md)).

## Arborescence

```text
features/treasury/
  api/index.ts              api/entry-cache.ts
  pages/TreasuryPage.tsx
  components/
    AccountSelectField.tsx    AccountsSettings.tsx    BadgeAccountSetting.tsx
    BalanceChart.tsx
    BudgetsPanel.tsx          CardDebitLink.tsx       CardsPanel.tsx
    CardsSettings.tsx
    DirectionBadge.tsx
    EntriesPanel.tsx          EntryForm.tsx           EntryLinesTable.tsx
    EntryPicker.tsx           EntryPicker.module.css
    EntryUrl.tsx              LoansPanel.tsx          SettingsPanel.tsx
    SplitMoveDialogs.tsx      StatementForm.tsx       StatementImport.tsx
    SupportingDocumentsSelect.tsx
    TeamPanel.tsx             TreasuryEntryPanel.tsx  TreasuryItemForms.tsx
    TreasuryDashboard.tsx
    entry-cells.tsx           entry-links.tsx
  hooks/
    use-shown-accounts.ts     use-receivables.ts
    use-delete-entries.ts     use-link-candidates.ts  use-settings-items.tsx
    use-split-moves.tsx       use-pointing.tsx        use-team-conversion.tsx
  lib/
    account-balances.ts       cards.ts
    categories.ts             direction.ts            entry-columns.tsx
    entry-env.ts              entry-values.ts         lines.ts
    open-forecast-exceptions.tsx                      open-treasury-entry.tsx
    realizations.ts           split-moves.ts          compensation.ts
    payers.ts                 pointing.ts             line-choices.ts
    open-compensation.tsx     team-conversion.ts      receivables.ts
```

## api

### `api/index.ts`

Requêtes et mutations GraphQL de la trésorerie (TanStack Query, `execute`). Toutes les clés sont sous la clé de la facturation : un règlement change des documents, et les documents changent le prévisionnel.

Types (déduits des requêtes générées) :

| Export                                                                                                                                                | Rôle                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `TreasuryAccount`                                                                                                                                     | Compte (`treasuryAccounts`) : libellé, couleur, image, solde et date d’ouverture, archivé, `csvMapping`, `entryCount`, `balance`.       |
| `TreasuryEntry`                                                                                                                                       | Mouvement (fragment `TreasuryEntryFields`) : champs (`pointed` et `pointedOccurrences` compris), lignes (avec pièces, liens, `pointed`, `pointedOccurrences`), `linkedEntries`, `linkedByLines`, règlements, pièces. |
| `ForecastEntry`                                                                                                                                       | Mouvement de `forecastEntries` (même fragment).                                                                                         |
| `TreasuryProjection`, `ProjectionItem`                                                                                                                | Prévisionnel (`balance`, `series`, `items`) et un mouvement attendu (avec ses `parts` par contexte).                                                                    |
| `TreasurySettings`                                                                                                                                    | Résultat de `TreasurySettings` : catégories, moyens, tiers, membres, contextes (`scheduleTypeId`, `workspaceLabel`), relations.                                    |
| `TreasuryCategory`, `TreasuryPaymentMethod`, `TreasuryCounterparty`, `TreasuryMember`, `TreasuryContext`, `TreasuryRelation` | Éléments des paramètres.                                                                                                                |
| `TreasuryCounterpartyItem`                                                                                                                            | Tiers avec `label` = son nom (pour les listes de paramètres).                                                                           |
| `TreasuryEntryLine`                                                                                                                                   | Ligne d’un mouvement.                                                                                                                   |
| `TreasuryCard`, `TreasuryCardDebit` | Carte à débit différé (`treasuryCards` : libellé, couleur, image, position, archivée, `accountId`, `methodId`, `debitDay`, `entryCount`) ; prélèvement d’une carte pour un mois (fragment `TreasuryCardDebitFields` : `label`, `month`, `day`, `doneOn`, `date`, `status`, `amount`, `archived`, `entries` par id, `occurrences`). |
| `TreasuryBudget`, `BudgetReportRow`, `BudgetChartRow`                                                                                                 | Budget défini, ligne du rapport, ligne des graphiques des budgets (`kind`, `direction`). |
| `RelationValues`                                                                                                                                      | Valeurs d’une relation : nom, note, contributeur et ses coordonnées (`RelationForm`, `createRelation`, `updateRelation`, `relationTouchedKeys`). |
| `RelationLoans`                                                                                                                                       | Prêts d’une relation.                                                                                                                   |
| `Pointing`                                                                                                                                            | Variables de `point` : `entryIds`, `lineIds`, `occurrences`, `lineOccurrences`, `pointed`, `holderIds` (les mouvements changés, pour l’affichage immédiat).                 |

Constantes et fonctions :

| Export                                                    | Rôle                                                                                                                                                                                                                                                                                                                                                                          | Utilisé par                                                                                   |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `treasuryKey`                                             | Clé racine `[...accountingQueryKey, 'treasury']`.                                                                                                                                                                                                                                                                                                                             | Archivage des mouvements / budgets / relations ; `features/shopping/api`.                     |
| `treasurySettingsKey`                                     | Clé des paramètres.                                                                                                                                                                                                                                                                                                                                                           | `features/beneficiaries/hooks/use-beneficiaries.ts`.                                          |
| `counterpartyItems(counterparties)`                       | Tiers en éléments de liste (nom comme libellé).                                                                                                                                                                                                                                                                                                                               | `SettingsPanel`.                                                                              |
| `useTreasuryAccounts(enabled?)`                           | Comptes avec leur solde du jour, leurs rôles (`navBadge`, `defaultCollection`) et le nombre de documents qui l’ont comme compte d’encaissement (`collectionCount`).                                                                                                                                                                                                                                                                                                                                              | Page, formulaires, `NavBadges`, `PaymentForm` (facturation), tableaux de bord.                |
| `useTreasuryEntries({ from, to, accountId }, enabled?)`   | Mouvements entre deux dates, plus récents d’abord.                                                                                                                                                                                                                                                                                                                            | `EntriesPanel` (tout, 1900–2999), `StatementImport` (doublons), tableaux de bord.             |
| `useInvoiceTreasuryCategories()`                          | Catégories des règlements de factures et remboursements d’avoirs.                                                                                                                                                                                                                                                                                                             | `SettingsPanel`.                                                                              |
| `treasurySettingsQuery`                                   | Requête des paramètres (`queryKey`, `queryFn` ; ses catégories, `treasuryCategories`, alias de la requête commune `categories` avec `treasuryEntryCount`, `treasuryLineCount`, `treasuryBudgetCount`, passées par `categoriesShownFor` : celles non utilisables pour la trésorerie lues comme archivées), aussi chargée à la demande (`ensureQueryData` : une relation ouverte depuis son anniversaire). | `useTreasurySettings`, `usePersonOpener` (agenda). |
| `useTreasurySettings()`                                   | Paramètres complets.                                                                                                                                                                                                                                                                                                                                                          | Presque tous les composants ; agenda, contributeurs, achats, bénéficiaires, tableaux de bord. |
| `useTreasuryEntrySearch(text)`                            | Recherche par libellé (au moins 2 caractères, 20 résultats ; avec la répétition et l’archivage de chacun, pour proposer les prévisions non répétées et écarter les archivés du mouvement qui en prend d’autres).                                                                                                                                                                                                                                                                                                                  | `useLinkCandidates`, `EntryPicker`.                          |
| `useTreasuryEntry(id)`                                    | Un mouvement (réel ou prévu, `treasuryEntry`), ouvert depuis un lien ; `null` s’il n’existe plus. Clé sous `treasuryKey` : rechargé après chaque mutation. | `TreasuryEntryPanel`. |
| `useForecastEntries()`                                    | Prévisions et mouvements réels futurs.                                                                                                                                                                                                                                                                                                                                        | Page, `StatementImport`.                                                                      |
| `useTreasuryProjection({ today, from, until, accountId?, perAccount? }, enabled?)` | Prévisionnel (aujourd’hui de l’API ; `today` ne sert qu’à la clé de la requête, relue un nouveau jour) ; d’un compte (`accountId` : ses mouvements et les documents encaissés sur lui) ou de tous les comptes ouverts ; le solde et la courbe de chaque compte (`accounts`) seulement avec `perAccount` (l’API ne les calcule pas sinon). Les données d’avant restent affichées pendant le chargement des suivantes (`placeholderData: keepPreviousData`). `TreasuryPage` demande `until` = au moins aujourd’hui + 365 jours, le compte choisi, et `perAccount` sous « Tous les comptes ». | Page, accueil, tableaux de bord.                                                              |
| `BalancePoint` (type)                                     | Point d’une courbe du solde (`date`, `balance`, `forecast`). | `BalanceChart`. |
| `useTreasuryMutations()`                                  | Mutations : `setInvoiceCategories`, `setBadgeAccount` (compte du badge du menu, `null` : tous), `setDefaultCollectionAccount` (compte d’encaissement par défaut, `null` : aucun), `createAccount`, `updateAccount`, `deleteAccount`, `createCard`, `updateCard` (les champs changés, `TreasuryCardPatch`), `deleteCard`, `setCardDebitDone` (`{ cardId, month, date }`, `date` null : décoché), `createEntry`, `updateEntry`, `deleteEntry`, `createMethod`, `updateMethod`, `deleteMethod`, `createCounterparty`, `updateCounterparty`, `deleteCounterparty`, `realize` (un nouveau mouvement réel, ou des lignes d’un mouvement réel : `intoEntryId`), `moveIntoSplit` (`moveTreasuryEntriesIntoSplit`) et `group` (`groupTreasuryEntries`), `point` (`pointTreasuryItems`, variables `Pointing` : mouvements et lignes pointés ou dépointés, `holderIds` les mouvements qui les portent ; seulement les éléments dont le pointage change ; affiché aussitôt par `optimistic` et, sur une erreur, ses seuls éléments remis à l’inverse par `rollback` (un autre pointage enregistré entre-temps reste ; interne `showPointing`), les mouvements rendus écrits, rien d’autre rechargé), chacun avec `copy` (les mouvements gardés, copiés), ces deux-là invalidant aussi les achats (`shoppingKey`) et les commentaires (`commentsKey`) : leurs listes d’achats et commentaires vont au mouvement qui les prend (`MOVED_ENTRY_KEYS` interne). Chacune invalide `accountingQueryKey`, sauf `updateEntry` (dans la file du mouvement, `entryQueue`, avec ses lignes : formulaire, cellules, répartition) : un patch (`TreasuryEntryPatch`, `entryPatch`), le mouvement rendu écrit dans les requêtes qui le tiennent (listes d’une période, prévisions, recherche, un mouvement : `TREASURY_ENTRY_KEYS`, `writeEntry` interne, `writeInLists`), seules les requêtes que touchent les champs envoyés rechargées (`entryTouchedKeys` de `lib/touched-keys`) ; ce que l’enregistrement a dépointé (comparé au mouvement entier du cache, `cachedEntry`, `unpointedItems`) est dit par un toast (`unpointedText`) avec « Annuler », qui le pointe de nouveau par `point` (`mutateAsync`, son échec dit dans un toast même si le tableau n’est plus affiché ; sans revérifier qu’il n’a pas changé depuis) ; les enregistrements répondus à moins de 400 ms d’intervalle (une sélection en masse) font un seul toast (`mergedUnpointed` ; internes `writeChangedEntry`, `tellUnpointed`, `UNPOINTED_WAIT_MS`). Les mises à jour de compte, moyen et tiers prennent un patch (`TreasuryAccountPatch`, `TreasuryPaymentMethodPatch`, `TreasuryCounterpartyPatch`). | Partout dans la feature.                                                                      |
| `useEntryLineMutations(entryId)` | Enregistrement des lignes d’une répartition, ligne par ligne et champ par champ (`addTreasuryEntryLine`, `updateTreasuryEntryLine` avec `TreasuryEntryLinePatch`, `removeTreasuryEntryLine`), l’un après l’autre (`queue` par mouvement : deux changements rapides ne s’écrasent jamais) : `add` (`{ input, linked }`, la ligne affichée une fois enregistrée), `update` (`LineChange` : `{ lineId, input, lists?, linked }`, affiché aussitôt, ses seuls champs remis sur une erreur, `withLineFields` ; ses liens et pièces envoyés comme ce qui est ajouté et retiré, `lists`), `remove` (`{ lineId, linked }`, retirée aussitôt, remise à sa place sur une erreur, `withLineBack`) ; la file est celle du mouvement (`entryQueue`), partagée avec `useTreasuryMutations().updateEntry`. Chacune rend le mouvement enregistré, écrit dans le cache (`writeChangedEntry` : ce qu’elle a dépointé est dit ; ses autres lignes aussi : un lien entre deux de ses lignes se voit des deux côtés) ; ce qu’une ligne touche en plus est rechargé en arrière-plan (`lineTouchedKeys`, `lineSetTouchedKeys` ; `linked` : la ligne montrée par d’autres mouvements, `lineLinked`), jamais les comptes ni les documents. Une file qui échoue en dernier après un enregistrement réussi montre ce dernier enregistré (voir `useInvalidatingMutation`). | `EntryLinesTable`. |
| `LineChange` (type) | Changement de champs d’une ligne envoyé : `lineId`, `input` (les champs changés, `linePatch`), `lists` (liens et pièces ajoutés et retirés, `lineListChanges`), `linked` (`lineLinked`). | `EntryLinesTable`. |
| `useTreasuryTeamMutations()`                              | `addMember`, `removeMember`, `updateMember` (détails d’un membre, `updateTreasuryMember` : le contributeur rendu écrit par `writeContributor`, ses adresses et téléphones seuls ne rechargent rien), `createRelation`, `updateRelation` (les champs changés, `TreasuryRelationPatch` : la relation rendue écrite dans les paramètres ; ce que touchent ses champs rechargé : `relationTouchedKeys`), `deleteRelation`, `memberToRelation` (`turnTreasuryMemberIntoRelation`, rend la relation créée) et `relationToMember` (`turnTreasuryRelationIntoMember`, rend le membre ; recharge aussi l’agenda, les achats, le stock et les listes : ses évènements, bénéficiaires et personnes des achats passent au membre), tous dans `withLossConfirmation` (anniversaire cité par des routines ; `createRelation` et `updateRelation` avec `linkLossDialog` : les coordonnées gardées d’un contributeur « Aucun » qu’elle a déjà, effacées) et rechargeant les tâches (contributeurs : leurs coordonnées liées, anniversaires), l’arbre des projets, les routines et les tâches faisables, `saveContext` (création d’un type d’éphémérides contexte, ou modification de son type ; recharge aussi l’agenda).                                                                                                                                                     | `TeamPanel`.                                                                                  |
| `useTreasuryBudgets(from, to)`                            | Budgets définis et rapport d’une période de mois (garde les données précédentes pendant le chargement).                                                                                                                                                                                                                                                                         | `BudgetsPanel`.                                                                               |
| `useTreasuryBudgetChart(from, to, enabled?)` | Lignes des graphiques des budgets d’une période de mois (requête `treasuryBudgetChart` ; `from` null : depuis le premier budget ou mouvement), sous leur propre clé `treasuryBudgetChartKey` (rechargées par les budgets et les mouvements changés), les précédentes gardées pendant le chargement d’une autre période. Utilisé par `useChartData` (tableaux de bord). |
| `withBudgetWritten(data, budget)` | Requête des budgets du cache avec un budget enregistré écrit dedans ; une autre donnée sous la clé (aucune), inchangée. Utilisé par `useTreasuryBudgetMutations().update`. |
| `useTreasuryBudgetMutations()`                            | `create`, `update` (les champs changés, `TreasuryBudgetPatch` ; le budget rendu écrit dans les budgets chargés par `withBudgetWritten`, ce que touchent ses champs rechargé : `budgetTouchedKeys`), `remove`.                                                                                                                                                                                                                                                                                                                                  | `BudgetsPanel`.                                                                               |
| `useTreasuryCards()` | Cartes à débit différé (clé `treasuryCardsKey`). | `CardsSettings`, `useCardItems`, `EntryForm`, `TreasuryPage`, `CardsPanel`, `TreasuryColumnDefaults`. |
| `useTreasuryCardDebits({ toMonth, done? })` | Prélèvements des cartes par carte puis mois (`treasuryCardDebits`, clé `[...treasuryCardDebitsKey, variables]`) : de tous les mois jusqu’à `toMonth`, ou seulement ceux cochés « Prélèvement effectué » à un jour de `done` (`{ from, to }`). Leurs mouvements par id : ils se lisent dans les listes de mouvements du cache. | `CardsPanel`, `EntriesPanel`. |
| `useTreasuryLoans(until)`                                 | Prêts par relation (réels, et prévus jusqu’à `until`, clé `[...treasuryLoansKey, until]`).                                                                                                                                                                                                                                                                                                                                                           | `LoansPanel`.                                                                                 |
| `useImportStatement()`                                    | Import d’un relevé ; renvoie `{ created, realized }`.                                                                                                                                                                                                                                                                                                                         | `StatementImport`.                                                                            |

Internes : `pointItems` (la requête de `point`), `updateEntryRequest` (la requête de `updateEntry`), `usePointMutation` (`point`, aussi pour `useEntryLineMutations`), `changeCachedEntry` (un mouvement du cache changé dans chaque requête qui le tient), `writeChangedEntry`, `tellUnpointed`, fragments `TreasuryEntryFields` (avec `cardId`, `debitMonth`), `TreasuryCardDebitFields`, `TreasuryRelationFields`, `TreasuryBudgetFields` (les pièces par le fragment `LinkedDocumentFields` de `features/documents/api`), documents GraphQL (`AccountsDocument`, `EntriesDocument`, `ForecastEntriesDocument`, `ProjectionDocument`, `SettingsDocument`, `EntrySearchDocument`, `InvoiceCategoriesDocument`, `BudgetsDocument`, `LoansDocument` et une constante par mutation), `useTreasuryMutation` (mutation qui invalide `accountingQueryKey` via `useInvalidatingMutation`), `AccountValues`.

### `api/entry-cache.ts`

- `cachedEntry(queryClient, id)` : un mouvement entier tel que le cache le tient : dans les listes d’une période ou les prévisions, sinon le mouvement ouvert seul ; jamais les quelques champs d’une recherche (internes `WHOLE_ENTRY_LISTS`, `isWhole`). `updateEntry` (ce qu’il a dépointé), `point` (`showPointing`), `useEntryLineMutations`. Testé par `apps/web/test/treasury-pointing.test.ts`.
- `heldEntry(held, id)` : un mouvement entier tel que des données gardées avant un changement le donnaient (`rollback` de `useInvalidatingMutation`), dans une liste ou seul.
- `withLineFields(entry, lineId, fields)` : le mouvement avec des champs d’une de ses lignes changés, ceux qu’une ligne du cache montre (libellé, unité, valeur, bénéficiaire, prêt, jour, catégories, contexte, projet, tiers, lien ; ses pièces et liens se voient une fois enregistrés ; interne `SHOWN_LINE_FIELDS`).
- `withLineBack(entry, held, lineId)` : le mouvement avec une de ses lignes remise à sa place, telle que le mouvement gardé avant la donnait (inchangé si elle y est déjà).
- `entryQueue(entryId)` : la file des enregistrements d’un mouvement (`queue` de `useInvalidatingMutation`, `taggedKey('treasury-entry', id)`) : ses lignes (`useEntryLineMutations`) et le mouvement lui-même (`updateEntry` : formulaire, cellules, répartition entière) passent l’un après l’autre.
Utilisés par `useEntryLineMutations` (et `entryQueue` par `updateEntry`) ; testés par `apps/web/test/entry-line-saves.test.ts`.

## pages

### `pages/TreasuryPage.tsx`

| Élément                                     | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TreasuryPage` (export)                     | Page `/treasury` (route dans `app/router.tsx`) : en-tête (avec « Nouveau compte » sans compte ; sinon le sélecteur « Compte », `itemSelectProps` des comptes de `useShownAccounts` (`shownItems` : dans leur couleur, aussi pour l’environnement des mouvements et les panneaux), paramètre d’URL `account` lu par `chosenAccountId`, gardé au changement d’onglet), état vide sans compte, onglets `PageTabs` (`dashboard` par défaut : `TreasuryDashboard` ; `forecast`, `entries`, `budgets`, `loans`), « Nouveau mouvement » + « Nouvelle prévision » (un seul bouton, `newEntry`) dans la barre des tableaux « Prévisionnel » et « Mouvements » (`bar.actions`, `EntriesPanel` `actions`) et barre de paramètres `PageSettings` avec `SettingsPanel`. Contient la table du prévisionnel (`useTreasuryProjection` sur `defaultProjectionPeriod` : la même requête que le tableau de bord à son ouverture ; sans les mouvements sur une carte à débit différé, qui ne changent pas le solde : la ligne du prélèvement de leur carte y est, `movesAccount`) : vue `treasury-forecast`, « Somme » de « Montant » en entrées et sorties (`sumParts` de `forecastColumns` : `forecastTotals`, écrit par `inOutParts`), édition en place et en masse des prévisions (chaque entrée une fois), lignes dépliées (`EntryLinesTable`), actions de ligne (une occurrence d’une facture récurrente : `useRecurringOccurrenceMenu` de la facturation, la récurrente lue dans `useRecurringInvoices`) et de sélection. |
| `NO_ACCOUNTS`                               | Liste vide stable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `RealizeForm` | Dans `components/RealizeForm.tsx`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ACCOUNT_PARAM` | Paramètre d’URL du compte choisi (`account`), dans `lib/cards.ts`. |
| `Dialog`                                    | Formulaire ouvert : mouvement (nouveau, modifié, copié ; `prefill` : les valeurs de départ, la carte et le mois depuis l’onglet des cartes) ou réalisation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `TREASURY_TABS`, `TREASURY_TABS_WITH_CARDS` | Onglets de la page ; avec « Cartes à débit différé » (`CARDS_TAB`) après « Mouvements » dès qu’une carte existe (`cardsTabShown`), le bouton « Nouveau mouvement » de son tableau sur la première carte non archivée (du compte choisi s’il en a une), au mois courant (`cardPrefill`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `TREASURY_MOVED_TABS`                       | Anciens onglets `settings` et `accounts` redirigés vers la barre de paramètres (`usePageTab`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Le prélèvement d’une carte (`CARD_DEBIT`) du prévisionnel : libellé `CardDebitLink`, ligne en lecture seule (`readOnly` de `DataTable` : ni case, ni modification, ni menu, ni pointage) ; les mouvements sur une carte n’y sont pas (`movesAccount`).

Fonctions internes de `TreasuryPage` : `forecastOf` (mouvement d’une ligne), `forecastKey` (clé unique par origine, document, échéance, rang), `unfold` (déplie une répartition), `saveForecasts` / `forecastBulk` / `forecastSave` (enregistrement en place et en masse, prévisions archivées ignorées), `openDialog` (titre et taille du panneau : `lg` pour un mouvement).

## components

### `components/AccountsSettings.tsx`

### `components/AccountSelectField.tsx`

- `AccountSelectField({ label, description?, placeholder, value, save, done, readOnly? })` : champ d’un compte de trésorerie enregistré dès le choix (un seul champ) : comptes de `useShownAccounts` avec leur avatar dans leur couleur, un archivé seulement s’il est la valeur, vide : `placeholder` ; le choix s’affiche aussitôt pendant l’enregistrement (puis la valeur enregistrée), toast `done` ; un refus va sous le champ (`formFailureMessage`) et la valeur revient. Seul champ d’un compte de ce genre : `BadgeAccountSetting`, `DefaultCollectionSetting` (`CompanySettings`), `DocumentEditor`, `ImportedDocumentForm`.

### `components/BadgeAccountSetting.tsx`

- `BadgeAccountSetting` : section « Badge du menu » des paramètres, champ « Compte du badge » (`AccountSelectField`, compte du rôle `navBadge` lu par `accountWithRole`, vide : « Tous les comptes », `setBadgeAccount`, toast « Compte du badge enregistré. ») ; rien sans compte ouvert. Utilisé par `SettingsPanel`.

### `components/TreasuryDashboard.tsx`

| Élément | Rôle |
| ------- | ---- |
| `TreasuryDashboard({ accounts, accountId, colors })` (export) | Onglet « Tableau de bord » de `TreasuryPage` : 4 tuiles `AmountTile` (2 en PERSO ; squelette au premier chargement ; tuiles et graphique estompés par `Refreshing` tant que ce sont les données d’avant, `isPlaceholderData` ; le solde de chaque compte sous « Solde aujourd’hui » ; « À encaisser » et « En retard » par `receivablesOf` ; les 4 tuiles en `failed` quand la projection n’a pas pu être lue, sans données d’avant), section « Évolution du solde » (`BalanceChart`, `PeriodNav`, sélecteur mois / année `PeriodPicker`, échelle ; période gardée tant que l’onglet est ouvert, demandée par `projectionPeriod`), puis `DashboardBoard section="TREASURY" title="Trésorerie"`. |
| `AccountBalanceLines({ balances })` | Solde de chaque compte, l’un sous l’autre (`StackedValues`) : pastille de sa couleur (couleur CSS de `useShownAccounts`), libellé, solde (orange si négatif). |

### `components/BalanceChart.tsx`

- `BalanceChart({ series, accounts?, labels?, from, last })` : graphique « Évolution du solde » (`AreaChart` Mantine en escalier, ligne rouge à 0), ses courbes faites par `balanceChart` : « Réel » puis « Prévu », ou, avec `accounts`, une courbe par compte et le « Total » plus épais (`areaProps`), aucune remplie, chacune affichée ou masquée par sa puce (`Chip.Group`, « Courbes affichées ») ; toutes masquées : `EmptyState` à la hauteur du graphique (`CHART_HEIGHT`). Infobulle `ChartTooltip` avec une valeur par courbe (`oneValuePerCurve`). Utilisé par `TreasuryDashboard`.

### `components/AccountsSettings.tsx`

- `AccountsSettings` : liste de paramètres « Comptes » (`SettingsList` + `useAccountItems`), avatar dans la couleur du compte (`avatarColor`, couleurs de `useShownAccounts`), badges solde du jour / ouverture, suppression via `deleteAccount`, refus locaux « A des mouvements : archivez-le », « Des documents l’ont comme compte d’encaissement : archivez-le » (`collectionCount`). Utilisé par `SettingsPanel`.

### `components/CardsSettings.tsx`

- `CardsSettings` : liste de paramètres « Cartes à débit différé » (`SettingsList` + `useCardItems`), badge « compte · moyen de paiement · le jour », suppression via `deleteCard`, refus local « A N mouvements : archivez-la » (`entryCount`). Utilisé par `SettingsPanel`.

### `components/BudgetsPanel.tsx`

| Élément                                     | Rôle                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BudgetsPanel` (export)                     | Onglet « Budgets » : mois choisi, rapport « Budgets de [mois] » (vue `treasury-budget-report`, barres `Progress`), « Hors budget » (vue `treasury-budget-outside`, action « Créer le budget »), « Budgets définis » (vue `treasury-budgets`, « Nouveau budget » dans sa barre, son état vide sous elle, édition en place et en masse, commentaires, archivage, suppression). |
| `REPEAT_MODES`                              | Choix de répétition du formulaire : `ONCE`, `MONTHS`, `YEAR`.                                                                                                                                                                                                                                                     |
| `REPEAT_CHOICES`                            | Choix de répétition d’une cellule (une fois, 1, 2, 3, 6, 12 mois).                                                                                                                                                                                                                                                |
| `monthLabel(month)`                         | Mois en mots (titres des sections).                                                                                                                                                                                                                                                                       |
| `MonthCell`                                 | Cellule de mois (`MonthField` discret), effaçable si `nullable`, `minMonth`.                                                                                                                                                                                                                                |
| `BudgetValues`                              | Valeurs d’un budget (formulaire et cellules) : catégories (`categoryIds`), sens (`direction`) et montant positif tel que tapé (une cellule donne le montant signé).                                                                                                                                              |
| `budgetKeyOf(row)`                          | Clé d’une ligne de rapport (bénéficiaire, contexte, ensemble de catégories : `categorySetKey`).                                                                                                                                                                                                                   |
| `budgetValues(budget)`                      | Valeurs d’un budget enregistré (son sens et son montant positif lus du signe).                                                                                                                                                                                                                                    |
| `BudgetForm({ budget, defaults, onDone })`  | Formulaire de budget (mois, montant, sens, catégories créables, bénéficiaire, contexte, répétition, fin) et commentaires `BUDGET`. « Moi » est envoyé sans membre ; le montant signé par le sens, envoyé quand l’un ou l’autre change ; le sens n’est pas un champ du budget (`budgetChanges`, interne, aussi pour les cellules : sans répétition, `repeatUntil` vidé ; `budgetInput`, interne : un budget entier, création et copie). Nouveau : « Créer » ; existant : enregistré champ par champ, les champs changés seulement (`useFieldSave`, montant et « Tous les » en les quittant, `SaveStatus`, budget du cache suivi par `useCachedItem` (`budgetsOf`), archivé en lecture seule). Disposition `DetailLayout` : en-tête, son nom (fixe, `budgetName` des catégories choisies) ; principal, sens, montant, catégories, puis les commentaires ; côté, « Bénéficiaires » (membre ou relation), « Classement » (contexte), « Périodes » (mois, répétition, fin).                                                                                                                                                  |
| `Dialog`                                    | Budget modifié, ou valeurs d’un nouveau (« Dupliquer » : copie enregistrée par `create` puis ouverte telle que l’API la rend).                                                                                                                                                                                                                                                                      |

Fonctions internes de `BudgetsPanel` : `deleteBudgets` (action « Supprimer » avec risques), `saveBudget` (cellule : les champs changés seulement, `budgetChanges`), `openBudget`, `nameOf` (`budgetName` d’un budget), `whoKey`, `whoChoices`, `keyContent` (catégories l’une sous l’autre, `StackedLines`), `whoText`, `contextText`, `keyColumns`. Les montants du rapport sont lus tels quels, signés : budget, réel, prévu, restant (`leftOf`), avancement (`usedRatio`).

### `components/CardDebitLink.tsx`

- `CardDebitLink({ cardId, month, label, accountId })` : libellé du prélèvement d’une carte, « Prélèvement de la carte X (mars 2027) », en lien vers sa période dans l’onglet des cartes (`cardPeriodSearch`, compte choisi gardé). Le prévisionnel de `TreasuryPage`, `EntriesPanel`.

### `components/CardsPanel.tsx`

| Élément | Rôle |
| --- | --- |
| `CardsPanel({ accounts, accountId, cards, onEdit, onNew, onRealize, onDuplicate, actions? })` (export) | Onglet « Cartes à débit différé » : vue `treasury-cards` (vue de départ « Toutes », groupée par carte : `CARD_VIEWS`), en arbre (`parentKey`) : chaque prélèvement (`useTreasuryCardDebits` jusqu’au mois de fin du prévisionnel, des cartes du compte choisi) et dessous ses mouvements réels et les occurrences encore attendues de ses prévisions (`cardRows`, mouvements lus dans `useTreasuryEntries` de tous les mouvements, la requête de « Mouvements » ; occurrences grisées : `isDone`). Prélèvement en lecture seule (`readOnly`) : bouton d’état « Prélèvement effectué » (coché aujourd’hui, `setCardDebitDone`), « Prélevé le » modifiable (vidé : décoché), menu « Nouveau mouvement » / « Nouvelle prévision » sur sa carte et son mois (`cardPrefill`, `onNew` ; pas sur une carte archivée). Mouvement : cellules partagées (`entryFieldCells`), libellé, montant (un réel ou une prévision simple), répartition dépliable (`EntryLinesTable`), enregistrements en place et en masse une fois par mouvement (`saveRows`, `saveEntriesOnce`) ; menu comme au prévisionnel : « Réaliser » (`occurrenceItem`) et « Modifier la prévision », ou « Modifier le mouvement » ; « Dupliquer » (pas sur une carte archivée), « Répartir », « Archiver » / « Restaurer », « Supprimer » (une occurrence : `occurrenceEntry`). Un lien vers une période (`?card=…&month=…`, `useParamsRequest` de `PERIOD_PARAMS`) met le filtre de la vue sur sa carte et son mois (`periodFilter`), une fois les vues lues. Internes : `ALL_ENTRIES`, `CardsPanelProps`. Utilisé par `TreasuryPage`. |

### `components/DirectionBadge.tsx`

- `DirectionBadge({ direction, plural? })` : badge « Entrée » (vert) / « Sortie » (rouge), « Entrées » / « Sorties » au pluriel ; rien pour un autre sens. Utilisé par `SettingsPanel` (moyens de paiement).

### `components/EntriesPanel.tsx`

| Élément                                                    | Rôle                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EntriesPanel({ accounts, accountId, onEdit, onDuplicate, actions? })` (export) | `accountId` : seuls les mouvements de ce compte (le compte choisi sur la page ; `null` : tous ; tous restent chargés une fois, filtrés ici), et le compte proposé d’abord par l’export PDF ; `onDuplicate` : `DuplicateOptions` de `useEntryDuplicate` ; `actions` : boutons de la barre du tableau (« Nouveau mouvement » de la page). Onglet « Mouvements » : vue `treasury-entries` des mouvements réels, vues de départ, colonne de commentaires `TREASURY_ENTRY`, édition en place et en masse, répartitions dépliées, totaux compensés (`linkedEntryTotals`, de `@ordo/shared`, sur les lignes affichées ; au pied du tableau et de chaque groupe, la « Somme » de « Montant » par `sumParts` d’`entryColumns`, écrite par `inOutParts` de `components/money/money-totals`), export PDF (`StatementForm`), import (`StatementImport`), « Mettre dans une répartition… » (ligne et sélection) et « Grouper » (sélection, la répartition du mouvement créé dépliée) par `useSplitMoves` (archivés : copiés seulement), « Créer une compensation » (`compensationEntry` ; décomposé : en miroir), archivage, suppression ; « Pointé » : `StateButton` (`POINTED_STATES`) enregistré seul par `usePointing` (la sélection de la colonne en un enregistrement : `bulkSaver` à part), « Pointer » / « Dépointer » dans la barre de sélection (archivés ignorés). |
| (cartes) | Les mouvements sur une carte n’y sont pas : à leur place, les prélèvements cochés « Prélèvement effectué » (`useTreasuryCardDebits` avec `ALL_DEBITS_DONE`), en lignes `debitEntry` au jour coché (un jour à venir aussi, comme un mouvement réel daté plus tard), du compte filtré ; en lecture seule (`readOnly`, `isDebitEntry` : ni case, ni modification en place ou en masse, ni pointage (cellule vide), ni menu, ni détails), libellé `CardDebitLink`. |
| `EntriesPanelProps`                                        | Comptes, compte affiché, ouverture du formulaire, duplication, actions de la barre.                                                                                                                                                                                                                                          |
| `ACTIONS_WIDTH`                                            | Largeur de la colonne d’actions (`ROW_ACTIONS_WIDTH`).                                                                                                                                                                                                                                  |
| `ENTRY_VIEWS`                                              | Vues créées la première fois : « Ce mois-ci », « Cette année », « Tous ».                                                                                                                                                                                                               |

### `components/EntryForm.tsx`

| Élément                                                  | Rôle                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EntryForm({ entry?, status?, prefill?, onDone })` (export) | `prefill` (`EntryPrefill`) : un nouveau mouvement déjà rempli et lié (« Créer une compensation » : ses valeurs, et les liens montrés, mouvements et lignes, retirables ; d’un mouvement décomposé : ses lignes en miroir, dites par un texte (`mirrorText`), créées avec lui ; son sens changé : `directionChange`). Formulaire de mouvement ou de prévision (voir [Formulaire de mouvement](../../../features/finances/treasury.md#formulaire-de-mouvement)) : `useAppForm` + `treasuryEntrySchema`, pièces, liens, répétition (`RuleRepetition` sans jours de semaine, ses occurrences réalisées parmi ses exceptions en lecture seule : `realizedLines`, ses exceptions par `openForecastExceptions`, enregistrée une fois un choix fait, un nombre quitté ou les exceptions appliquées : `recurrence` dans `ON_BLUR`), la prévision dont un réel réalise une occurrence (`RealizedForecastLink`, lecture seule), règlements de documents (PRO, réel), commentaires. Nouveau : `entryPayload`. Existant : les champs changés seulement (`entryPatch`, le sens lu dans les valeurs enregistrées avec les champs changés : exception écrite de la garde eslint du `save`). Nouveau : « Ajouter » ; existant : enregistré champ par champ (`useFieldSave` avec `ON_BLUR` : libellé, montant, description, lien, répétition ; `changeTogether` pour le statut et le sens, qui envoient avec eux les règlements vidés (`commit` avec `withGroup`) ; les documents réglés et leurs montants (`SETTLED`, `together`) ensemble par leur « Enregistrer » (`GroupSaveButton` sous eux), avec le montant et le libellé qu’ils donnent à un mouvement vide (`derive` : `settledDocumentFill`, pris dès le choix d’un document sur un nouveau mouvement) ; sa répartition envoyée seulement quand son sens change ; mouvement du cache suivi par `useCachedItem` sur `treasuryKey` (`entriesOf`) ; archivé en lecture seule ; erreur de la répartition par `nestedErrors`). Disposition `DetailLayout` : en-tête, le libellé ; principal, d’abord le compte et la date d’exécution (ils le désignent), « Sur une carte » (cartes non archivées, celle du mouvement gardée ; absent sans carte) et son « Mois de prélèvement » (`MonthField` ; une prévision répétée : « Prélevée le mois même » / « le mois suivant », gardé quand sa date change, le mois même quand une répétition est donnée à un autre décalage : `debitShift`, `shiftedDebitMonth`) — la carte, son compte, son moyen de paiement et le mois envoyés ensemble (`changeTogether` de `cardChange`), le compte et le moyen alors en lecture seule (« Celui de la carte. ») —, puis réel ou prévu, sens et montant, description (`FormDescription`), lien, répétition, la prévision réalisée, « Factures réglées » / « Avoirs remboursés » (leur « Enregistrer » dessous), « Mouvements liés », puis les commentaires ; côté, « Dates » (valeur), « Règlement » (moyen de paiement), « Parties prenantes » (émetteur ou destinataire), « Classement » (catégories, contexte, projet) et « Ressources » (pièces justificatives) ; ces deux derniers absents d’un mouvement décomposé. Utilisé par `TreasuryPage` et `TreasuryEntryPanel`. |
| `DOCUMENT_KEY`, `IMPORTED_KEY`                           | Préfixes `doc:` / `imp:` d’un document réglé dans le choix.                                                                                                                                                                                                                                                                     |
| `settledKey(id, imported)`                               | Clé d’un document.                                                                                                                                                                                                                                                                                                              |
| `allocationKey(allocation)`, `allocationOfKey(key)`      | Règlement ↔ clé.                                                                                                                                                                                                                                                                                                                |
| `LinkedSummary`                                          | Mouvement lié tel que montré.                                                                                                                                                                                                                                                                                                   |
| `entryLink(entry)`                                       | Mouvement lié en `LineLink` (son badge).                                                                                                                                                                                                                                                                                        |
| `EntryFormProps`                                         | Props.                                                                                                                                                                                                                                                                                                                          |

Internes : `settleOption` (option d’un document avec son reste dû), `settleable` (documents réglables), `settledFill` (`settledDocumentFill` avec les noms des documents réglables), `handleSubmit`.

### `components/EntryPicker.tsx`

- `EntryPicker({ intro, label?, onPick, onCancel? })` : un mouvement de trésorerie (réel ou prévu) cherché par son libellé (`useTreasuryEntrySearch`, 2 caractères au moins, saisie retardée de 250 ms ; squelettes pendant la recherche, « Aucun mouvement trouvé. ») et choisi en un clic (`onPick(entry)` : son id, libellé, jour, montant) ; avec `onCancel`, seul dans son panneau (« Annuler »), sinon une partie d'un formulaire. La touche Entrée de sa recherche n'envoie pas le formulaire où il est. Classe `.row` (`EntryPicker.module.css`) pour un résultat. Le seul choix d'un mouvement hors de la trésorerie (garde eslint `NO_ENTRY_SEARCH` : `useTreasuryEntrySearch` importé hors de la trésorerie est refusé). Utilisé par `features/shopping/components/entry-action.tsx` (le mouvement qui paie une liste ou une commande) et `features/shopping/components/ReturnForm.tsx` (le remboursement d'un retour).

### `components/EntryLinesTable.tsx`

| Élément                                          | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EntryLinesTable({ entry, env, amount?, occurrence? })` (export) | Répartition d’un mouvement, dépliée sous lui, en table (vue `treasury-entry-lines`) : seul endroit où ses lignes s’ajoutent (ligne d’ajout, `linesChange`), se modifient en place et en masse, se retirent (menu de la ligne, confirmation), se compensent (menu d’une ligne enregistrée : `compensationEntry`) et se répartissent à parts égales (`equalShares`) ; sélections créables (relation, catégorie, contexte, tiers : `CounterpartyCell`) ; « Lien » (texte modifiable et `EntryUrl`) ; une ligne qui réalise une occurrence d’une prévision la montre sous son libellé (`RealizedForecastLink`) ; chaque ajout, modification (une cellule, ou la sélection de sa colonne : une enregistrement par ligne) ou retrait enregistre cette ligne seule, ses champs changés seulement (`useEntryLineMutations`, `linePatch`, `linePayload`), sauf les premières lignes d’un mouvement non décomposé (`linesChange` : ses catégories, son contexte, son projet, ses pièces et ses liens passent sur sa première ligne) les parts égales (elles remplacent ses lignes) et « Délier » du non réparti, enregistrés avec le mouvement dans la même file (`useTreasuryMutations().updateEntry`, `entryPatch`) ; liens et pièces envoyés comme ce qui est ajouté et retiré (`lineListChanges`) ; et sauf « Pointé » (`StateButton`, `POINTED_STATES`, enregistré seul par `usePointing` ; vide pour une ligne d’une prévision ou non enregistrée ; « Pointer » / « Dépointer » dans la barre de sélection : `pointable`, interne) ; « Ajouter une ligne » toujours active (ce qui reste à répartir quand il en reste, sinon 0) ; « Non réparti » dans la barre (dans la couleur d’avertissement, `FEEDBACK_COLORS.warning`, suivi de « — dépasse de 12,00 € », quand la répartition enregistrée dépasse le montant, permis : `splitOverrun`, `splitOverText` ; puis « Appliquer au mouvement », `ActionButton` discret : le total de la répartition devient le montant du mouvement, son montant seul enregistré dans la même file (`splitTotalAmount`, `entryPatch`), toast avec « Annuler » (`notifyWithUndo`) qui remet l’ancien montant seul, signé par le sens que le mouvement a alors (`useLiveSource`) ; grisé avec la raison en infobulle quand il n’y en a pas, ou sous une occurrence « modifiée » d’une prévision (`amount`, le montant de l’occurrence donné par `TreasuryPage`, `occurrenceAmountOf`, qui n’est pas celui de la série : les montants des lignes, « Non réparti » et ce qui dépasse y sont comptés, comme `pendingParts` ; ce que prend une ligne ajoutée et la part gardée quand une ligne change d’unité restent ceux de la série, où elles s’enregistrent ; le bouton grisé y est montré tant qu’il reste un non réparti ; testé par `apps/web/test/render/occurrence-split.test.tsx`) ; absent quand il n’y a rien à appliquer ; avec « Non réparti lié à : » et ses badges, « Délier » chacun, `remainderLinks`) ; état vide pour un mouvement non décomposé (avec « Parts égales entre les membres », la ligne d'ajout sous lui). Ses colonnes (`lineColumns`) et ses choix (`lineChoices`) sont construits une fois pour la table, pas à chaque rendu ni pour chaque ligne. Utilisé par `TreasuryPage` et `EntriesPanel`. « Somme » de « Montant » : entrées et sorties (`sumParts` : `inOutSum`). `occurrence` : le jour de la règle de l’occurrence d’une prévision répétée sous laquelle elle est dépliée (le prévisionnel) : le pointage de ses lignes est celui de leur part dans cette occurrence (`pointedLine`, `linePointable`).
- `useDeleteForecastOccurrence()` : `(entry, day) => Promise<void>` : « Supprimer » depuis une occurrence d’une prévision (`occurrenceEntry`, son jour `occurrenceDate`) : répétée, la question commune (`askOccurrenceDeletion` : « Cette occurrence », « Celle-ci et les suivantes », « Toutes les occurrences » ; les deux premières avec un toast « Annuler » qui remet la règle d’avant, `undoableRepetitionSave`) ; « Toutes », ou rien avant : `forecasts` (`runAction`) ; non répétée ou archivée : supprimée entière. Enregistré par `useEntryCellSave`. Garde eslint : pas de `Table` de Mantine dans `features/treasury` hors de `TeamPanel` (tout tableau est un `DataTable`). |
| `lineKey(row)`                                   | Clé : id ou rang.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ME`                                             | Clé de « Moi » (`ME_KEY`).                                                                                                                      |

Internes : `saveLines`, `saveLine` (avec `bulkSaver`, `applyDiff` pour les pièces et les liens).

### `components/EntryUrl.tsx`

- `EntryUrl({ url, label })` : bouton « Ouvrir le lien » (nouvel onglet) vers la page web d’un mouvement ; rien sans lien. Utilisé dans les libellés du prévisionnel et des mouvements.

### `components/LoansPanel.tsx`

| Élément                     | Rôle                                                                                                                                      |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `LoansPanel` (export)       | Onglet « Prêts » : totaux « On vous doit » / « Vous devez » (soldes réels), prévus jusqu’à la fin du prévisionnel (`defaultProjectionPeriod`), table en arbre (vue `treasury-loans`, `parentKey`), commentaires `RELATION`. |
| `BalanceBadge({ balance })` | « Soldé », « Vous doit X », « Vous lui devez X ».                                                                                         |

### `components/SettingsPanel.tsx`

| Élément                                   | Rôle                                                                                                                                                                                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SettingsPanel` (export)                  | Contenu de la barre « Paramètres de la trésorerie » : `AccountsSettings`, `BadgeAccountSetting`, `TeamPanel` (contextes), catégories (un seul arbre), « Factures et avoirs » (PRO), moyens de paiement, `CardsSettings`, tiers, puis en dernier `TreasuryColumnDefaults`. Squelette pendant le chargement. |
| `entries(count)`                          | « N mouvements ».                                                                                                                                                                                                                |
| `CategoryList({ categories })`            | `CategoriesSettings` des catégories utilisables pour la trésorerie, pour les entrées comme les sorties (`storageKey` `treasury-categories`) ; usage = mouvements + lignes + budgets qui l’ont (`treasuryEntryCount` + `treasuryLineCount` + `treasuryBudgetCount`) ; la confirmation de suppression est celle de toutes les catégories (`CategoryDeleteMessage` : ses mouvements, lignes et budgets parmi tout ce qui l’a). |
| `MethodList({ methods })`                 | Liste des moyens de paiement, badges de sens.                                                                                                                                                                                    |
| `CounterpartyList({ counterparties })`    | Liste des tiers, message de suppression adapté au nombre de mouvements.                                                                                                                                                          |
| `InvoiceCategories({ categories })`       | Choix des catégories des factures et des avoirs, plusieurs chacune (`BatchMultiSelect` en arbre) ; chaque champ envoie son seul ensemble (`setInvoiceCategories`, toast « Catégories enregistrées. »).                             |

### `components/StatementForm.tsx`

- `StatementForm({ accounts, accountId, onDone })` : export du relevé PDF (période `usePeriodRange`, défaut `lastMonth`, compte facultatif) via `fetchDownload('/api/treasury/statement.pdf?…')`. Utilisé par `EntriesPanel`.
- `StatementFormProps`.

### `components/StatementImport.tsx`

| Élément                                          | Rôle                                                                                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `StatementImport({ accounts, onDone })` (export) | Import CSV en trois étapes (`file`, `columns`, `preview`) ; utilise `parseCsv`, `readStatement`, `statementMappingSchema`, `forecastOccurrences` de `@ordo/shared` (une prévision : ses occurrences encore attendues près du relevé, ni annulées ni réalisées (`occurringOf`), chacune avec le montant de ses parts encore attendues, celui de son exception modifiée compris), `realizesText` pour « Réalise la prévision « … » du … ». Utilisé par `EntriesPanel`. |
| `DUPLICATE_DAYS` (3), `FORECAST_DAYS` (7)        | Écart de jours pour un doublon et pour une prévision de même montant.                                                                                                                       |
| `readText(file, encoding)`                       | Texte du fichier ; UTF-8 sauf caractère de remplacement, alors Windows-1252.                                                                                                                |
| `guessMapping(text, encoding)`                   | Mapping deviné : séparateur le plus fréquent, ligne d’en-tête, colonnes par nom.                                                                                                            |
| `PreviewRow`                                     | Opération de l’aperçu : doublon éventuel, prévision proposée.                                                                                                                               |
| `PREVIEW_COLUMNS`                                | Colonnes de l’aperçu (date, libellé, montant).                                                                                                                                              |
| `StatementImportProps`                           | Props.                                                                                                                                                                                      |

Internes : `load`, `remap` (relit le fichier si l’encodage change), `submit`, `ticked`, vues `statement-import-file` et `statement-import-preview`.

### `components/SupportingDocumentsSelect.tsx`

- `SupportingDocumentsSelect({ data, value, onChange, error })` : multi-choix « Pièces justificatives » (`BatchMultiSelect`, clés `lib:` / `res:` de `documentKeys` / `documentIdsOfKeys`, [Code web : documents liés](../cross-cutting/documents.md)). Utilisé par `EntryForm`.
- `SupportingDocumentsSelectProps`.

### `components/TeamPanel.tsx`

| Élément                                               | Rôle                                                                                                                                                         | Utilisé par                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| `TeamMembers` (export)                                | Section « Équipe » / « Foyer » : membres (noms et avatars à jour des contributeurs), « Modifier » / « Voir » (`openMemberForm`, « Moi » compris), archivage, « Retirer », « Transformer en proche » / « en relation » (`useTeamConversion().member`), ajout d’un contributeur lié à rien (`link` `NONE`) ou d’un nouveau membre ; actions de chaque membre en icônes avec infobulle (`InlineActions`), comme les autres listes. | `features/projects/pages/SettingsPage.tsx`. |
| `ContextForm({ label?, onDone })` (export)  | Nouveau contexte (libellé, couleur), « Créer » ; rend l’id créé (un contexte se modifie dans `SettingsList`).                                                                                                  | `EntryLinesTable` (création à la volée).    |
| `Contexts`                                            | « Contextes » : `SettingsList` des types d’éphémérides « Sert de contexte au budget » (`SCHEDULE_TYPE`, `useScheduleTypeItems({ ephemeris: true, budgetContext: true })` ; usage par type : `entryCount` + `lineCount` + `budgetCount` de son contexte ; « Supprimer » décoche « Sert de contexte au budget » par son `update`, comme le formulaire, `reversibleDelete` : le type et ses éphémérides restent), bouton « Périodes » (`openSchedulesManager(perso, true)` : le tableau des créneaux et éphémérides filtré sur les éphémérides), et « Contextes partagés par d’autres espaces » (lecture seule, `workspaceLabel`) | `TeamPanel`.                                |
| `TeamPanel` (export)                                  | Contextes (leurs périodes : éphémérides), barre de paramètres.                                                                                                          | `SettingsPanel`.                            |
| `TeamRelations` (export)                              | Section « Relations » / « Proches » : liste, usages, modification, « Transformer en membre » (`useTeamConversion().relation`), archivage (son contributeur archivé et restauré avec elle, contributeurs rechargés), suppression.                                                                   | `features/projects/pages/SettingsPage.tsx`. |
| `openRelationForm(relation, perso)` (`components/open-relation.tsx`) | Ouvre le panneau d’une relation (« Modifier la relation » / « le proche ») ou d’une nouvelle. | `TeamRelations`, `usePersonOpener` (agenda), `ContributorLinkField`. |
| `openMemberForm(member)` (`components/open-member.tsx`) | Ouvre la fiche d’un membre (« Modifier le membre », « Membre » archivé). | `TeamMembers`, `usePersonOpener` (agenda), `ContributorLinkField`. |

### `components/MemberForm.tsx`

| Élément | Rôle | Utilisé par |
| --- | --- | --- |
| `MemberForm({ member })` (export) | Fiche d’un membre (« Moi » compris) : ses détails `PersonDetailsFields` (schéma `personDetailsSchema`), seul endroit où ils se modifient ; enregistrée champ par champ (`useFieldSave`, `updateMember`), membre du cache suivi ; archivé : lecture seule. Disposition `DetailLayout` : en-tête, son avatar (`PersonAvatar`) et son nom (fixes) ; principal, adresses mail et téléphones (`part="contact"`) ; côté, « Anniversaire » (`part="birthday"`). | `openMemberForm`. |

### `components/RelationForm.tsx`

| Élément | Rôle | Utilisé par |
| --- | --- | --- |
| `RelationForm({ relation?, name?, onDone })` (export) | Relation (nom, contributeur lié à rien d’autre ou déjà le sien, description multiligne : `Textarea`, 4 000 caractères, et ses détails `PersonDetailsFields` : date de naissance, rappels d’anniversaire, adresses mail, téléphones) ; nouvelle : « Ajouter » ; existante : enregistrée champ par champ, les champs changés seulement (`relationChanges` interne : vides en `null` ; nom, description, date, adresses mail et téléphones en les quittant, le contributeur avec le nom qu’il donne, relation du cache suivie, archivée en lecture seule). Disposition `DetailLayout` : en-tête, le nom ; principal, contributeur et description ; côté, « Coordonnées » (`PersonDetailsFields` `part="contact"` : adresses mail, téléphones) et « Anniversaire » (`part="birthday"` : date de naissance, rappels). Internes : `relationValues`, `relationChanges`. | `openRelationForm`, `EntryLinesTable`. |

### `components/TreasuryItemForms.tsx`

- `AccountItemForm({ onDone })` : formulaire de nouveau compte (`SettingsItemForm` + `useAccountItems`), pour le premier compte depuis la page.

### `components/entry-cells.tsx`

Cellules des tables de mouvements.

| Export                                                | Rôle                                                                                                                                          |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `PayerCell({ entry, env, label, save })`              | Émetteur / destinataire modifiable (clients et tiers).                                                                                        |
| `CounterpartyCell({ value, env, label, onSave })`     | Tiers modifiable d’une ligne (tiers non archivés, plus le sien ; création à la volée, `useCounterpartyCreator`). Utilisé par `EntryLinesTable`. |
| `ContextCell({ value, env, label, onSave })`          | Contexte modifiable d’un mouvement non décomposé ou d’une ligne (vide : « Quotidien » ; création à la volée, `ContextForm` dans le panneau). Utilisé par `entryFieldCells` et `EntryLinesTable`. |
| `ProjectCell({ value, env, label, onSave })`          | Projet modifiable (arbre).                                                                                                                    |
| `DocumentsCell({ documents, env, label, onSave })`    | Pièces d’un mouvement ou d’une ligne : `DocumentsPicker` ([Code web : documents liés](../cross-cutting/documents.md)) parmi `env.documents`, bouton « Choisir les pièces justificatives ». |
| `LinksCell({ links, entryId, lineId?, lines, remainders?, label, onSave })` | Badges des liens (délier ; « Mouvement › Non réparti · montant » pour le non réparti d’un décomposé), popover de recherche pour lier (d’une ligne, `lineId` : les autres lignes de son mouvement aussi, et le non réparti des décomposés, `remainders` ; d’un mouvement : les lignes des décomposés, liées au mouvement entier, `entryLinks`).                                                                                    |
| `SettledCell({ entry })`                              | Badges des documents réglés (lien vers un document Ordo, cyan pour un importé).                                                               |
| `RealizedForecastLink({ entry })`                     | La prévision dont un mouvement réel (ou une ligne d’un mouvement réel) réalise une occurrence, en lecture seule : « Réalise la prévision « Loyer » du 5 nov. 2026 » (`realizedForecastText`), bouton discret (`ActionButton` tertiaire, infobulle « Ouvrir la prévision ») qui l’ouvre (`openTreasuryEntry`) ; rien sinon. Formulaire de mouvement, colonne « Prévision réalisée » d’`EntriesPanel` et libellé d’une ligne d’`EntryLinesTable`. |
| `RecurrenceCell({ entry, save })`                     | Répétition d’une prévision (`RepetitionField`) : sa règle en mots, changée dans sa modale (« Modifier » : `RuleEditor` sans jours de semaine), la synthèse de ses exceptions dessous avec ses occurrences réalisées (`realizedLines`), dont « Modifier les exceptions » ouvre la même modale que son formulaire (`onEditExceptions` : `openForecastExceptions` avec `realized`). |
| `DetailsToggle({ opened, count, label, onToggle })`   | Bouton discret « détails » qui déplie la répartition (`FoldHeading`).                                                                         |

### `components/entry-links.tsx`

| Export                                                                              | Rôle                                                                                                               |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `EntryLinkSelect({ entryId, lineId?, links, lines?, remainders?, withAccount?, into?, onLink, ...selectProps })` | Recherche d’une ligne ou d’un mouvement à lier (filtrée par le serveur, au moins 2 caractères), vidée après choix ; `remainders` (une ligne liée) : le non réparti des mouvements décomposés aussi (« Mouvement › Non réparti ») ; `into` (`SplitTargetKind`) : des mouvements en entier, décomposés compris (le mouvement qui en prend d’autres dans sa répartition), réels (`actual`) ou aussi les prévisions non répétées (`notRepeated`). |
| `LinkBadge({ link, onUnlink?, variant?, size?, children?, withTooltip? })`          | Badge d’un lien, rouge (sortie) ou vert (entrée), croix « Délier ».                                                |
| `SplitTargetField({ value, onChange, exclude, label, kind? })` | `kind` (`SplitTargetKind` de `@ordo/shared`, défaut `actual`) : les mouvements proposés. Choix requis du mouvement réel (ou, copiés ou que des prévisions simples, d’une prévision non répétée) qui prend d’autres mouvements (ou une prévision réalisée) dans sa répartition : le choisi en badge (sa croix le retire, avec son compte), sinon `EntryLinkSelect` `into` ; `exclude` : les mouvements déplacés. |

Utilisés par `EntryForm`, `LinksCell`, `SplitMoveDialogs`, `RealizeForm`. Interfaces internes : `EntryLinkSelectProps`, `LinkBadgeProps`, `SplitTargetFieldProps`.

### `components/RealizeForm.tsx`

- `RealizeForm({ item, forecast?, onDone })` : formulaire « Réaliser la prévision » : pour une prévision décomposée, ses parts encore attendues (`expectedParts`) en cases cochées (seules celles encore attendues comptent, une part réalisée ailleurs depuis est écartée), le montant suivant leur somme ; « Nouveau mouvement » / « Ligne d’un mouvement » (`SegmentedControl`, `REALIZE_INTO_OPTIONS` interne ; le second avec `SplitTargetField`, requis), date réelle et montant ; mutation `realize` (`intoEntryId` ; `partLineIds` et `partRest` quand toutes les parts ne sont pas cochées) (une action faite une fois : reste un formulaire). Utilisé par `TreasuryPage`.

### `components/SplitMoveDialogs.tsx`

| Export | Rôle |
| ------ | ---- |
| `MoveIntoSplitDialog({ entries, onDone })` | Contenu de « Mettre dans une répartition » : ce que deviennent les mouvements, « Garder les mouvements (copier) », « Mouvement réel » (`SplitTargetField`, `kind` de `splitTargetKind` ; copiés ou que des prévisions simples : « Mouvement », `notRepeated`), puis les boutons (désactivés sans mouvement choisi) ; mutation `moveIntoSplit` (`copy`), toast `movedIntoText`. |
| `GroupEntriesDialog({ entries, accounts, onDone })` | Contenu de « Grouper les mouvements » : ce que deviennent les mouvements, « Garder les mouvements (copier) », « Libellé » (`LabelField`), « Compte », « Date d’exécution », sens et « Montant » (défauts : `groupDefaults`), puis « Grouper » ; mutation `group` (`copy`), toast `groupedText`, `onDone` reçoit le mouvement créé. |

Internes : `LostOnMove` (« Perdus (une ligne n’en a pas) : » et la liste), `MoveOutcome` (le texte commun aux deux : déplacés, `DestructiveRisks` et `LostOnMove` ; copiés, ce qui est copié), `useCopyChoice` (la case, cochée et figée pour des mouvements `copyOnly` ; `onToggle` : le mouvement choisi est vidé à chaque changement), `MoveActions` (copiés : `FormActions`, « Annuler » puis l’action ; déplacés : `DestructiveActions`, l’action en rouge puis « Annuler » ; prop `kept` : la garde eslint interdit une prop `copy`), leurs interfaces de props. Utilisés par `useSplitMoves`.

### `components/TreasuryColumnDefaults.tsx`

- `TreasuryColumnDefaults()` : les `ColumnDefaults` des tableaux de la trésorerie, dans cet ordre : `treasury-forecast` (« Prévisionnel », `forecastColumns`), `treasury-entries` (« Mouvements », `entryTableColumns`), `treasury-cards` (« Cartes à débit différé », `cardColumns`, dès qu’une carte existe), `treasury-entry-lines` (« Répartition d’un mouvement », `lineColumns`), `treasury-budget-report` (« Budgets du mois »), `treasury-budget-outside` (« Hors budget »), `treasury-budgets` (« Budgets définis », colonnes `useBudgetColumns`), `treasury-loans` (« Prêts », `loanColumns`). Internes : `NO_ACCOUNTS`, `NO_BUDGETS`, `NO_COMMENTS`, `NO_ENTRY`. Utilisé par `SettingsPanel`.

## hooks

### `hooks/use-receivables.ts`

- `useReceivables(enabled?)` : `receivablesOf` de tous les comptes ouverts, sur la projection demandée comme la page Trésorerie à son ouverture (`defaultProjectionPeriod`, `perAccount`), avec `isPending` et `isError` (la projection n’a pas pu être lue, sans données d’avant) ; `enabled` à faux, rien n’est lu (accueil d’un espace PERSO). Utilisé par `AccountingDashboard` (facturation) et `HomePage` (tuile « À encaisser » de l’accueil).

### `hooks/use-shown-accounts.ts`

- `useShownAccounts()` : les comptes (`useTreasuryAccounts`), chacun avec sa couleur de partout en `shownColor` (`accountColors` avec le thème, `withAccountColors` ; `color` reste celle enregistrée), et la couleur de chacun (`colors`) ; `isPending`. Seul appelant de `accountColors` (garde eslint). `TreasuryPage`, `AccountsSettings`, `AccountSelectField`, `EntryForm`, `PaymentForm` (facturation).

### `hooks/use-budget-columns.ts`

- `useBudgetColumns(budgets)`, `budgetColumns(settings, budgetComments)` (les mêmes, sans hook : construites par le hook et par les tests) : colonnes des trois tableaux de l’onglet « Budgets » (`reportColumns` : bénéficiaire, contexte, catégories (`categoriesColumn`), montant du budget, réel, prévu, restant (chacun avec son total : une part compte dans un seul budget, celui de son ensemble exact de catégories), avancement ; `outsideColumns` : la clé, réel, prévu ; `definedColumns` : à partir de, montant, la clé, répétition, jusqu’à, commentaires ; les montants signés tels quels, par `amountColumn`, interne) et ce que leurs cellules lisent aussi (`paths`, `memberName`, `me`, `contextName`, `relationName`, `leftOf` (restant, signé comme le budget), `usedRatio` (part du budget utilisée, net), `whoKey`, `whoChoices`). Utilisé par `BudgetsPanel` et `TreasuryColumnDefaults`.
- `KeyRow` : clé d’un budget ou d’une ligne du rapport (bénéficiaire, contexte, ensemble de catégories `categoryIds`).
- `repeatLabel(every)` (répétition en mots, « Tous les 3 mois »…). Utilisé aussi par `BudgetsPanel` ; les mois des cellules sont écrits par `monthText` (`components/data-table/table/month-column`).

### `hooks/use-delete-entries.ts`

- `useDeleteEntries()` : actions « Supprimer » avec confirmation (`deleteItemsAction`) : `movements(rows, clear?)` (risques : documents de nouveau dus, liens retirés) et `forecasts(rows, clear?, note?)` (« et toutes ses répétitions »). Utilisé par `TreasuryPage` et `EntriesPanel`.

### `hooks/use-link-candidates.ts`

- `useLinkCandidates(search, options)` : candidats à lier (`linkCandidates`) parmi ceux trouvés par `useTreasuryEntrySearch`. Utilisé par `EntryLinkSelect`.

### `hooks/use-split-moves.tsx`

- `useSplitMoves(accounts, onGrouped?)` : actions de ligne et de sélection (`SelectionAction`, `danger` : leur propre fenêtre, `openModal`) : `moveInto(rows, clear?)` « Mettre dans une répartition… » (`MoveIntoSplitDialog`) et `group(rows, clear?)` « Grouper » (`GroupEntriesDialog`, désactivé sous deux mouvements ; `onGrouped` reçoit le mouvement créé). Utilisé par `EntriesPanel` et `TreasuryPage` (ligne d’un mouvement réel à venir ou d’une prévision non répétée).

### `hooks/use-pointing.tsx`

| Export | Rôle |
| ------ | ---- |
| `usePointing()` | Pointage de mouvements, d’occurrences de prévisions répétées et de lignes : `save(items, pointed)` (un bouton d’état, ou la sélection de sa colonne : `point` avec ceux dont le pointage change seulement, affiché aussitôt, toast d’erreur ; rien d’envoyé sans élément) et `action(items, noun, clear?)`, l’action de la barre de sélection (`switchRowsAction` : « Pointer », ou « Dépointer » quand tous le sont ; seuls ceux dont le pointage change ; toast `pointedText` avec « Annuler » qui les remet ; désactivée sans élément). `usePointedRows`. |
| `usePointedRows(view, pointableOf, labelOf)` | « Pointé » des lignes d’un tableau, le seul pour tous : `cell(row)` (son bouton d’état `POINTED_STATES` ; un clic le pointe seul, la sélection de sa colonne toutes en un enregistrement, `bulkSaver` ; aucun quand `pointableOf` ne rend rien : archivé, ligne non enregistrée, document) et `action(rows, noun, clear?)` (« Pointer » / « Dépointer » des lignes cochées qui se pointent). `EntriesPanel`, `EntryLinesTable`, `TreasuryPage` (prévisionnel). |
| `pointingOf(items, pointed)` | Variables `Pointing` d’éléments : mouvements, lignes, occurrences, parts de lignes dans une occurrence, mouvements qui les portent. |

### `hooks/use-team-conversion.tsx`

`useTeamConversion()` : `member(member)` « Transformer en proche » / « Transformer en relation » (aucune pour « Moi » ni pour un membre archivé) et `relation(relation)` « Transformer en membre » (aucune pour une relation archivée), entrées des menus de `TeamMembers` et `TeamRelations` (`ArrowsLeftRightIcon`) : `confirmDestructive` qui dit ce qui passe d’une fiche à l’autre (lignes, budgets, coordonnées, anniversaire ; évènements, bénéficiaires et achats pour un membre) ; un membre devenu relation ne perd rien (`reversible`, « Cette personne reste le même contributeur », toast « Paul est maintenant un proche. » avec « Annuler », qui le refait membre : `notifyWithUndo`) ; une relation devenue membre perd ce que liste `relationToMemberLosses` (avec le nom de son contributeur, `relationMemberName` sur les contributeurs de `useTaskContext` ; liée à un contributeur, l’entrée n’apparaît qu’une fois les contributeurs chargés) : sans perte `reversible`, sinon irréversible ; son toast (`done`), qui nomme le membre par le nom de son contributeur, n’a jamais « Annuler ». Mutations `memberToRelation` / `relationToMember` (occurrences perdues confirmées par `withLossConfirmation`).

### `hooks/use-settings-items.tsx`

Définitions de listes de paramètres et créateurs à la volée. Les cinq listes prennent un patch (`itemMutations` : seuls les champs changés envoyés).

| Export                            | Rôle                                                                                                                                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `useAccountItems()`               | Comptes (`TREASURY_ACCOUNT`) : couleur facultative, champs « Solde d’ouverture » (enregistré en le quittant : `extra.onBlur`) et « Au ». |
| `useMethodItems()`                | Moyens de paiement (`TREASURY_PAYMENT_METHOD`) : cases « Pour les entrées » / « Pour les sorties ».                                    |
| `useCardItems()` | Cartes à débit différé (`TREASURY_CARD`, `treasuryCardSchema`) : couleur facultative, « Compte prélevé » et « Moyen de paiement » (non archivés, celui de la carte gardé), « Jour de prélèvement » (`CountInput` de 1 à 31, enregistré en le quittant). |
| `useCounterpartyItems()`          | Tiers (`TREASURY_COUNTERPARTY`) : champ « Nom », description (enregistrée en la quittant : `extra.onBlur`).                            |
| `useCategoryCreator(categories)`  | Créateur de catégorie pour un `BatchMultiSelect` ou une cellule à plusieurs choix (`onCreate`) : « Nouvelle catégorie » (`useCategoryItems('TREASURY')` : créée utilisable pour la trésorerie), parent parmi les catégories non archivées. |
| `useEntryCreators(direction)`     | Créateurs de moyen de paiement (servant le sens) et de tiers.                                                                          |
| `useCounterpartyCreator()`        | Créateur de tiers (« Nouveau tiers ») : celui de `useEntryCreators` et de `CounterpartyCell`.                                           |

Internes : `AccountExtra`, `MethodExtra`, `CardExtra`, `CounterpartyExtra`, `COUNTERPARTY_FORM_SCHEMA` (nom dans le champ libellé), `Creator`. Utilisés par `AccountsSettings`, `TreasuryItemForms`, `SettingsPanel`, `EntryForm`, `EntryLinesTable`, `BudgetsPanel`.

## lib

### `lib/start-footers.ts`

Pied de départ des nouvelles vues (option `startFooter` de `useDataView`, voir [Tableau de données](../../components/data-table.md#les-vues-enregistrées)) : `AMOUNT_START_FOOTER` (« Somme » de « Montant » : `EntriesPanel`, le prévisionnel de `TreasuryPage`, `CardsPanel`, `EntryLinesTable`, les budgets définis de `BudgetsPanel`), `BUDGET_REPORT_START_FOOTER` (« Montant du budget », « Montant réel », « Montant prévu », « Montant restant »), `BUDGET_OUTSIDE_START_FOOTER` (« Montant réel », « Montant prévu ») : budgets du mois et hors budget de `BudgetsPanel` ; `LOANS_START_FOOTER` (« Solde réel », « Solde prévu », « Solde total », « Sorti vers elle », « Reçu d’elle » : `LoansPanel`).

### `lib/cards.ts`

Logique des cartes à débit différé à l’écran ; testée par `apps/web/test/treasury-cards.test.ts`.

| Export | Rôle |
| --- | --- |
| `CARDS_TAB`, `CARD_PARAM`, `DEBIT_MONTH_PARAM` | Onglet `cards` ; paramètres `card` et `month` du lien vers une période. |
| `CardOfEntry`, `CardDebitOf`, `CardRow`, `DebitAsEntry` (types) | Carte lue par ses mouvements (compte, moyen) ; prélèvement lu par ses lignes ; ligne de l’onglet (`debit`, ou `entry` sous lui : `occurrence` null pour un mouvement réel) ; prélèvement en ligne des mouvements. |
| `cardsTabShown(cards)` | L’onglet des cartes se montre dès qu’une carte existe (archivées comprises). `TreasuryPage`, `TreasuryColumnDefaults`. |
| `cardChange(card, values)` | Mis sur une carte : son compte, son moyen et un mois de prélèvement (le sien, sinon celui de sa date) ; retiré : `cardId` et `debitMonth` vidés, compte et moyen gardés. `EntryForm`. |
| `debitShift(values)`, `shiftedDebitMonth(date, shift)` | Mois entre la date et le mois de prélèvement (0 : le mois même, 1 : le suivant) ; mois de prélèvement décalé d’autant. `EntryForm`, `RecurrenceCell`, `openForecastExceptions`. |
| `cardPrefill(card, month)` | Valeurs de départ d’un nouveau mouvement sur une carte et un mois. `CardsPanel`, `TreasuryPage`. |
| `cardPeriodSearch(cardId, month, accountId)`, `periodFilter(cardId, month)` | Lien vers la période d’une carte ; filtre de la vue sur sa carte et son mois. `CardDebitLink`, `CardsPanel`. |
| `debitKey(debit)`, `cardRows(debits, entries)` | Clé d’un prélèvement ; lignes de l’onglet (chaque prélèvement puis ses mouvements par jour). `CardsPanel`. |
| `occurrenceItem(row, today)` | Occurrence encore attendue en mouvement attendu (`ProjectionItem`), pour « Réaliser ». `CardsPanel`. |
| `debitEntry(debit, accountLabel)`, `isDebitEntry(entry)` | Prélèvement coché en ligne des mouvements de son compte (au jour coché, de son total, id qui n’est jamais celui d’un mouvement) ; si une ligne en est un. `EntriesPanel`. |

### `lib/receivables.ts`

| Export | Rôle |
| ------ | ---- |
| `Receivables` | `receivable` (à encaisser), `late` (mouvements attendus en retard), `lateTotal`. |
| `receivablesOf(items)` | Sommes à encaisser des mouvements attendus de la projection : « À encaisser » (montants positifs des `INVOICE` et `IMPORTED`), « En retard » (en retard, positifs, hors `FORECAST` et `CARD_DEBIT`). Utilisé par `TreasuryDashboard` et `useReceivables`. Testé par `apps/web/test/treasury-receivables.test.ts`. |
| `projectionPeriod(scale, first, today)` | Période demandée à la projection pour un mois, un trimestre ou une année affichés : `from` (premier jour), `last` (dernier jour), `until` (le dernier jour ou un an après aujourd’hui, le plus tard). Utilisé par `TreasuryDashboard`. |
| `defaultProjectionPeriod(today)` | La période par défaut : le mois courant. Utilisé par `TreasuryPage` (onglet « Prévisionnel ») et `useReceivables`, pour lire la même requête que le tableau de bord. |

### `lib/account-balances.ts`

| Élément | Rôle |
| ------- | ---- |
| `accountColors(accounts, theme)` | Couleur CSS de chaque compte, la même partout : la sienne, sinon pour un compte ouvert `paletteColor` de son rang parmi les ouverts (`getThemeColor` : une pastille ne lit pas les couleurs du thème) ; un archivé sans couleur n’en a pas. Appelée par `useShownAccounts` seulement (garde eslint). |
| `withAccountColors(accounts, colors)` | Les comptes avec la couleur sous laquelle ils s’affichent (`shownColor`), leur `color` gardée telle qu’enregistrée. `useShownAccounts`. |
| `shownItems(accounts)` | Les comptes pour les briques d’affichage qui lisent `color` (sélecteurs, puces des colonnes) : `color` = `shownColor` ; jamais donnés au formulaire d’un compte. `TreasuryPage`, `AccountSelectField`, `EntryForm`, `PaymentForm`. |
| `chosenAccountId(accounts, id)` | Compte de l’adresse s’il est dans la liste (archivé compris), sinon `null` (tous). `TreasuryPage`. |
| `accountWithRole(accounts, role)` | Compte ouvert qui a un rôle (`navBadge`, `defaultCollection`), sinon `null` (un archivé est lu comme aucun). `BadgeAccountSetting`, `DefaultCollectionSetting`, `badgeBalance`, `paymentAccountId`. |
| `badgeBalance(accounts)` | Solde du badge du menu : du compte du badge s’il est ouvert, sinon de tous les comptes ouverts ; `null` sans compte ouvert. `TreasuryNavBadge`. |
| `paymentAccountId(accounts, collectionAccountId)` | Compte proposé pour un paiement : le compte d’encaissement du document, sinon celui par défaut, sinon le premier (ouverts seulement). `PaymentForm`. |
| `balanceChart({ series, accounts?, labels?, from, last })` | Lignes (une par jour, réel et prévu se rejoignent aujourd’hui) et courbes (`BalanceLine`) du graphique, et sa légende : « Réel » / « Prévu » (`REAL_LOOK`, `FORECAST_LOOK`), ou une courbe par compte (pleine, puis pointillée « (prévu) ») et « Total » (`TOTAL_KEY`, `TOTAL_COLOR`). `BalanceChart`. |
| `oneValuePerCurve(values, lines)` | Valeurs de l’infobulle d’un jour : une par courbe, la réelle quand le jour a les deux (aujourd’hui). `BalanceChart`. |
| `BalanceLine` | Courbe : clé, libellé, couleur, pointillée, entrée de légende, courbe dont elle est une partie (`curve`). |
| `TOTAL_KEY`, `TOTAL_COLOR` | Clé du total dans la légende ; sa couleur, celle du texte (`var(--mantine-color-text)`, lisible en clair comme en sombre). |

### `lib/contexts.ts`

| Export                                       | Rôle                                                                                                                                                                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contextColumn(contexts, idsOf, options?)`   | Colonne « Contexte » d’un tableau de la trésorerie (mouvements, lignes, budgets) : contextes l’un sous l’autre (null : « Quotidien »), filtre à plusieurs choix (« Quotidien » = `ME_KEY`), groupable, modifiable en masse. Utilisé par `entry-columns`, `treasury-columns` (lignes), `use-budget-columns`. |

### `lib/categories.ts`

| Export                                                    | Rôle                                                                           | Utilisé hors feature                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------ |
| `categoryPaths`, `categoryTree`                           | Ré-exports de `components/tree/category-tree` : chemins complets par id, catégories dans l’ordre de l’arbre. | Tableaux de bord.                    |
| `categoryOptions(categories, exclude?, keep?)`            | Options d’un select en arbre (un seul arbre) ; archivées non proposées sauf valeurs actuelles. | Tableaux de bord (filtres).          |
| `categoryChoices(categories)`                             | Choix d’un filtre de colonne, dans l’ordre de l’arbre, archivées marquées.     | —                                    |
| `categorySetItems(paths, ids)`, `categorySetPaths(paths, ids)` | Catégories d’un ensemble (chacune une fois, inconnues retirées) avec leur chemin, triées par chemin : ce qu’une cellule liste, l’une sous l’autre. | `dashboards/lib/finance-records.ts`. |
| `budgetName(paths, ids)` | Nom d’un budget : les chemins de ses catégories, triés, joints par « + » ; « Budget » sans aucune connue. | `BudgetsPanel` (ses lignes, le titre de `BudgetForm`). |
| `categoriesColumn(categories, paths, idsOf, options?)`   | Colonne « Catégories » d’un tableau de la trésorerie (mouvements, lignes, budgets) : valeurs l’une sous l’autre (`multiValues`), filtre à plusieurs choix (une ligne qui a l’une des catégories choisies), regroupement en arbre (`categoryGroups` ; une ligne dans chacun de ses groupes, « Sans catégorie »), modifiable en masse. | — |

### `lib/line-choices.ts`

- `lineChoices(settings, perso)` : choix des cellules des lignes d’une répartition, construits une fois pour sa table (type `LineChoices`) : `whom(relationId)` (bénéficiaires : membres, relations non archivées), `categories(categoryIds)` (props du select en arbre, `treeSelectProps` de `categoryOptions`) ; les mêmes listes pour toutes les lignes, construites de nouveau seulement pour une ligne qui a une relation ou une catégorie archivée (proposée à elle seule). Utilisé par `EntryLinesTable`.

### `lib/direction.ts`

| Export              | Rôle                                                                              |
| ------------------- | --------------------------------------------------------------------------------- |
| `DIRECTION_LABELS`  | « Entrée » / « Sortie ».                                                          |
| `DIRECTION_PLURALS` | « Entrées » / « Sorties » ; utilisé aussi par les tableaux de bord. |
| `IN_OUT_NAMES` | Noms des entrées, des sorties et du solde (« Solde ») d’une « Somme » de montants signés (`InOutNames`), ses parties dans les exports. Utilisé par `forecastColumns`, `entryColumns`, `lineColumns`. |
| `DIRECTION_COLORS`  | Vert pour une entrée, orange pour une sortie.                                     |
| `DIRECTION_OPTIONS` | Choix d’un contrôle segmenté (formulaire de mouvement).                           |
| `signedAmount(typed, direction)` | Montant saisi relativement à un sens (l’autre montant d’une occurrence « modifiée »), gardé signé par lui, comme l’API le lit (`null` : aucun). Utilisé par `openForecastExceptions`. Testé par `apps/web/test/forecast-exception-amounts.test.ts`. |

### `lib/treasury-columns.ts`

Colonnes des tableaux de la trésorerie, lues par leur tableau et par `TreasuryColumnDefaults`.

| Élément | Rôle |
| --- | --- |
| `ForecastRow` | Ligne du prévisionnel : `{ item, index }`. |
| `cardColumns(cards, entryOf, env)` | Colonnes de l’onglet des cartes : « Carte » (choix `itemChoices`, groupable), « Mois de prélèvement » (`monthColumn`, visible), « Date » (d’un prélèvement : son jour en théorie), « Libellé », « État » (`entryStatusColumn`), colonnes partagées (`entryFieldColumns` avec « Répétition »), « Montant » (sa somme : les mouvements seuls, jamais les prélèvements), « Prélèvement effectué » (`booleanColumn` des états `CARD_DEBIT_DONE_STATES`, non groupable : l’arbre garderait les mouvements hors de leur prélèvement), « Prélevé le ». Interne `NamedCard`. `CardsPanel`, `TreasuryColumnDefaults`. |
| `CARD_DEBIT_DONE_STATES` | États « Prélevé » / « À prélever » d’un prélèvement de carte (colonne et bouton d’état). |
| `pointedColumn(value)` | Colonne « Pointé » (`booleanColumn` des états `POINTED_STATES`, filtre et groupes « Pointé » / « Non pointé », modifiable en masse ; vide quand `value` rend null), la même pour les mouvements, le prévisionnel et la répartition. |
| `forecastPointable(row, entry)` | Une ligne du prévisionnel en élément à pointer (`entryPointable` : une prévision, l’occurrence de la ligne d’une répétée, un mouvement à venir) ; aucun pour un document ou une facture récurrente. `forecastColumns`, `TreasuryPage`. |
| `forecastColumns(entryOf, env)` | Colonnes du prévisionnel : « Mois », « Date d’exécution », « Libellé », « Origine » (`stateColumn` ; internes `FORECAST_ORIGINS`, origines dans leur ordre avec libellé et couleur, « Importé » par `IMPORTED_LOOK` de la facturation, et `forecastOrigin`, « Prévision » pour une origine inconnue), « En retard », colonnes partagées (avec « Répétition »), « Montant » (sa « Somme » : entrées puis sorties, `sumParts` par `forecastTotals`), « Pointé » (`pointedColumn` par `forecastPointable`). `TreasuryPage`. |
| `entryColumns(env, unpointable?)` | Colonnes des mouvements (`unpointable` : lignes sans pointage, « Pointé » vide aussi pour le filtre, le tri et les groupes : le prélèvement d’une carte) : « Mois », « Date d’exécution », « Libellé », colonnes partagées, « Documents réglés », « Prévision réalisée » (masquée par défaut, `realizedForecastText`, filtre booléen), « Montant » (sa « Somme » : entrées puis sorties, mouvements liés compensés, `sumParts` par `linkedEntryTotals`), « Pointé » (`pointedColumn`). |
| `entryTableColumns(env, comments, unpointable?)` | `entryColumns` et les commentaires des mouvements. `EntriesPanel`. |
| `LineRow` | Ligne de la répartition : rang, valeurs, montant signé, pièces, pointage enregistré (`pointed`, `pointedLine` ; null : ligne non enregistrée, ou d’une prévision répétée hors d’une occurrence). |
| `whomKey(line)` | Clé du bénéficiaire (`m:`, `r:` ou « Moi », `ME_KEY`). |
| `lineColumns(env)` | Colonnes de la répartition : « Libellé », « Bénéficiaire », « Catégories » (`categoriesColumn`), « Contexte », « Unité », « Valeur », « Montant » (sa « Somme » : entrées, sorties et solde, `inOutSum`), « Pointé » (`pointedColumn` ; vide quand `pointed` est null), « Prêt », « Date », « Tiers » (filtre à choix, groupable), « Lien » (masquée par défaut), « Projet », « Pièces justificatives », « Relative à un autre mouvement ». `LineRow` porte aussi l’occurrence réalisée de la ligne enregistrée (`realized`). `EntryLinesTable`. |
| `LOAN_STATES` | États de « Prêt » (colonne et bouton d'état) : « Avancé » / « Définitif », triangle orange / coche verte, « Marquer comme prêt (avancé) » / « Marquer comme définitif ». Utilisé par `EntryLinesTable`. |
| `LoanRow` | Ligne des prêts : relation ou ligne de prêt. |
| `loanColumns(words)` | Colonnes « Relation / ligne » (ou « Proche / ligne »), « Solde réel », « Solde prévu », « Solde total » (interne `loanBalanceColumn`), « Sorti vers elle », « Reçu d’elle », « État » (`entryStatusColumn`), « Date », « Montant ». `LoansPanel`, `TreasuryColumnDefaults`. |
| `entryStatusColumn(value)`, `EntryStatus` | Colonne « État » d’une ligne (mouvement ou ligne de répartition) : « Réel » / « Prévu » en badge (`stateColumn`, noms de `REAL_LOOK` / `FORECAST_LOOK`), filtrable et groupable ; vide quand `value` rend null. `loanColumns`. |

### `lib/forecast-totals.ts`

`forecastTotals(rows, entryOf)` : entrées et sorties de lignes du prévisionnel, mouvements liés compensés comme dans les mouvements (`linkedEntryTotals`) pour une prévision ou un mouvement à venir compté une fois et entier (sans répartition, ou au montant de son mouvement : toutes ses parts encore attendues ; interne `linkable`), au montant et au jour de sa ligne ; les autres lignes par leurs parts encore attendues que donne la projection (`item.parts` : chaque ligne d’une répartition dans son sens, ce qu’elles laissent ; un document entier), sans compensation (`inOutTotals`) : factures, avoirs, importés, factures récurrentes, occurrences d’une prévision répétée comptées plusieurs fois, occurrence répartie dont des parts sont réalisées ou changée. Utilisé par `TreasuryPage` (résumé des groupes). Tests : `apps/web/test/forecast-totals.test.ts`.

### `lib/pointing.ts`

Logique pure du pointage (testée par `apps/web/test/treasury-pointing.test.ts`).

| Export | Rôle |
| ------ | ---- |
| `POINTED_STATES` | États de « Pointé » (colonne et bouton d’état) : « Pointé » / « Non pointé », coche verte / rond gris vide, « Pointer » / « Dépointer ». `treasury-columns`, `usePointedRows`. |
| `PointableItem` | Élément à pointer : son mouvement (`entryId`), sa ligne (`lineId`, aucune : le mouvement), le jour de la règle d’une occurrence d’une prévision répétée (`day`, aucun : en entier), son pointage. |
| `entryPointable(entry, day?)` | Un mouvement en élément à pointer : un mouvement réel ou une prévision simple en entier ; une prévision répétée, son occurrence du jour donné (aucun jour : rien). `EntriesPanel`, `forecastPointable`. |
| `linePointable(entry, lineId, pointed, occurrence)` | Une ligne de la répartition en élément à pointer (d’une prévision répétée : sa part dans l’occurrence montrée) ; aucun quand elle ne se pointe pas. `EntryLinesTable`. |
| `pointedLine(entry, line, occurrence)` | Pointage d’une ligne dans la répartition : le sien ; d’une prévision répétée, celui de sa part dans l’occurrence montrée (null : non enregistrée, ou sans occurrence). `EntryLinesTable`. |
| `PointedEntry`, `PointedItems`, `PointedOccurrence`, `PointedLineOccurrence` | Un mouvement tel que son pointage se lit (le sien, ses occurrences pointées, ceux de ses lignes et leurs parts dans ses occurrences) ; mouvements (`entryIds`), lignes (`lineIds`), occurrences (`occurrences`, `{ entryId, day }`) et parts de lignes (`lineOccurrences`, `{ lineId, day }`) pointés ensemble. |
| `withPointing(entry, items, pointed)` | Le mouvement avec le pointage de ses éléments donnés changé (lui, ses occurrences, ses lignes et leurs parts) ; lui-même si aucun ne change. `point` (affiché aussitôt, et remis à l’inverse sur une erreur). |
| `Unpointed`, `NOTHING_UNPOINTED`, `unpointedItems(before, after)` | Ce qu’un enregistrement a dépointé : le mouvement, ses occurrences, ses lignes et leurs parts pointés avant et plus après ; seuls ceux qui se pointent de nouveau tels qu’ils sont (une prévision répétée : ses occurrences ; sinon le mouvement et ses lignes) parmi les éléments, tous parmi les noms ; le mouvement qui les porte (`holderIds`) ; leurs noms tels que le toast les dit (« « Pain » » ; une ligne : son libellé, sinon celui du mouvement ; une occurrence : « « Loyer » du 5 déc. 2026 »). `updateEntry`. |
| `mergedUnpointed(first, next)` | Ce que plusieurs enregistrements ont dépointé, ensemble (un toast). `updateEntry`. |
| `unpointedText(unpointed)` | Jusqu’à trois, par leurs noms : « « Pain » n’est plus pointé. », « « Pain » et « Glace » ne sont plus pointés. » ; au-delà, comptés : « 20 mouvements ne sont plus pointés. », « 4 lignes ne sont plus pointées. », « 2 mouvements et 3 lignes ne sont plus pointés. » (une occurrence compte comme un mouvement, une part de ligne comme une ligne). `updateEntry`. |
| `pointedText(count, noun, pointed)` | « 3 mouvements pointés. », « 1 ligne dépointée. ». `usePointing`. |

### `lib/team-conversion.ts`

| Export | Rôle |
| ------ | ---- |
| `relationMemberName(relation, contributorNames)` | Nom du membre que devient une relation : celui de son contributeur (jamais renommé), le sien sans contributeur ; `null` tant que son contributeur n’est pas connu (contributeurs pas encore chargés : l’entrée « Transformer en membre » est cachée). `useTeamConversion`. Testé par `apps/web/test/team-conversion.test.ts`. |
| `relationToMemberLosses(relation, contributorName?)` | Ce que perd une relation devenue membre, une phrase chacun : « Le nom « Mamie » sera remplacé par « Jeanne Dupont ». » (son contributeur a un autre nom), « 2 lignes de prêt ne seront plus des prêts (elles comptent alors dans les budgets). » (`loanLineCount`), « Sa description sera retirée : « … ». », « 1 commentaire sera supprimé. » (`commentCount`) ; vide quand rien n’est perdu. `useTeamConversion`. Testé par `apps/web/test/team-conversion.test.ts`. |

### `lib/payers.ts`

| Export | Rôle |
| ------ | ---- |
| `payerGroups(clients, counterparties)` | Groupes « Clients » puis « Tiers » (clés `client:` / `tiers:`). |
| `payerKey(entry)`, `payerOfKey(key)` | Émetteur ↔ clé. |
| `entryPayerKeys(entry)` | Clés des émetteurs ou destinataires d’un mouvement (`splitPayers`) : le sien ; décomposé, ceux de ses lignes (le sien pour une ligne qui n’en a pas et pour ce qu’elles laissent). Colonne « Émetteur / destinataire » (`entryFieldColumns`). Testé par `apps/web/test/entry-payers.test.ts`. |

Fonctions pures (testables sans navigateur). Utilisées par `entry-env`, `entry-columns`, `entry-cells`, `EntryForm`.

### `lib/entry-env.ts`

| Export                                                | Rôle                                                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AnyEntry`                                            | `TreasuryEntry` ou `ForecastEntry`.                                                                                                               |
| `EntrySave`                                           | Enregistrement d’une cellule (même changement en masse, ou calculé par mouvement).                                                                |
| `EntryDocument`                                       | Pièce d’un mouvement ou d’une ligne.                                                                                                              |
| `Choice`                                              | Option de select (avec `archived`).                                                                                                               |
| `EntryEnv`                                            | Ce que les tables nomment et proposent : paramètres, comptes, chemins de catégories, émetteurs, projets, pièces, noms des personnes et contextes ; `archived` : ids des catégories, contextes, relations, tiers et projets archivés (`archivedIds` ; ce qu’une ligne miroir ne reprend pas). |
| `entryLinks(entry)`                                   | Liens d’un mouvement en `LineLink` (`linkedEntryLink` pour les mouvements liés).                                                                  |
| `linkedLabels(entry)`                                 | Libellés liés au mouvement et à ses lignes (décomposé : aussi ceux des lignes liées à son non réparti).                                            |
| `lineLinked(entry, line, splitChanged?)` | Une ligne montrée par d’autres mouvements, rechargés quand elle change (`lineTouchedKeys`) : liée, ou le non réparti de son mouvement lié, réalisant une occurrence d’une prévision (`realizedForecast`), ou part d’une prévision réalisée (`realizations[].partLineId`) ; une ligne ajoutée ou retirée (`splitChanged`), aussi quand son mouvement réalise une prévision ou a des occurrences réalisées. Utilisé par `EntryLinesTable`. Testé par `apps/web/test/entry-line-saves.test.ts`. |
| `remainderLinks(entry)` | Lignes d’autres mouvements liées au non réparti d’un mouvement décomposé, en `LineLink` (aucune sinon). Barre de `EntryLinesTable` (« Non réparti lié à : », « Délier » : `linkedLineIds` sans elle) ; testé par `apps/web/test/entry-values-links.test.ts`. |
| `saveEntriesOnce(rows, entryOf, changeFor, save)` | Enregistre les mouvements de lignes d’un tableau, chacun une fois (une prévision répétée a plusieurs lignes) ; lignes sans mouvement, mouvements archivés et changements vides ignorés. Le prévisionnel de `TreasuryPage` (`saveForecasts`), `CardsPanel` (`saveRows`). |
| `lineLinkLabels(entry)`, `remainderLinkLabels(entry)` | Libellés liés à ses lignes (`linkedEntryName` : « Courses › Non réparti » pour le non réparti d’un décomposé) ; ceux des lignes liées au non réparti d’un mouvement décomposé (aucun sinon). Cellule « Mouvements liés » d’un décomposé (`entryFieldCells`). |
| `recurrenceText(entry)`                               | Règle de répétition en mots (`describeRecurrence`).                                                                                               |

Internes : `PayerSource`, `DocumentSource`.

### `lib/entry-values.ts`

| Export                                            | Rôle                                                                                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `EntryValues`                                     | Valeurs du formulaire de mouvement : montant positif + `direction`, catégories, contexte (`contextId`), carte et mois de prélèvement (`cardId`, `debitMonth` ; gardés par une copie), lignes relatives au sens ; `linkedLineIds` facultatif (les lignes d’autres mouvements liées à un nouveau mouvement : une compensation d’une ligne ; absent : inchangées).                                                                            |
| `entryValues(entry, { status, copy, accountId })` | Valeurs d’un mouvement (ou d’un nouveau, à aujourd’hui) ; une copie n’a ni règlements ni ids de lignes ; les montants des lignes deviennent relatifs au sens ; un mouvement décomposé n’a pas de `linkedLineIds` (les lignes liées à son non réparti se lient depuis leur côté ; une copie, « Dupliquer », ne les envoie donc pas).            |
| `linesChange(values, lines, linked)`              | Changement d’un mouvement dont les lignes sont remplacées : aux premières lignes, catégories et contexte (sur une ligne qui n’en a pas) et projet passent sur elles, pièces et liens sur la première. |

### `lib/entry-patch.ts`

Logique pure de l’enregistrement d’un mouvement (testée sans navigateur).

| Export                          | Rôle                                                                                                                                                                                                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entryPayload(input)`           | Entrée de la mutation : montant, lignes en montant et autres montants des occurrences « modifiées » (`exceptionsSignedBy`) signés par le sens, pas de répétition pour un réel, pas de règlement pour une prévision, `links` retiré des lignes. Utilisé par la création, la duplication et `entryPatch`.                                 |
| `entryPatch(changes, previous)` | Patch d’un mouvement depuis les champs changés de ses valeurs (et ses valeurs telles qu’enregistrées avant, auxquelles ils s’ajoutent) : les seuls champs de son entrée qu’ils donnent (le sens donne le montant et, décomposé, les lignes signés de nouveau, toutes changeant de sens avec lui ; une prévision dont une occurrence « modifiée » a un autre montant, ses exceptions aussi, d’où que vienne le changement : formulaire, cellule, modification en masse ; le statut, la répétition et les règlements ; la répétition, sa règle et ses exceptions à part ; interne `PAYLOAD_FIELDS`). Utilisé par `EntryForm` et `useEntryCellSave`. |
| `directionChange(direction, method)` | Changement du sens dans le formulaire : plus de règlement, le moyen gardé s’il va dans ce sens ; ses lignes et les autres montants de ses occurrences « modifiées » changent de sens avec lui à l’enregistrement (`entryPatch`, `entryPayload`). Utilisé par `EntryForm`. Testé par `apps/web/test/compensation.test.ts` et `apps/web/test/forecast-exception-amounts.test.ts`. |
| `settledDocumentFill(values, nameOf, incoming)` | Ce que les documents réglés donnent à un mouvement vide, enregistré avec eux : son montant (la somme réglée) s’il n’en a pas, son libellé (« Règlement … » / « Remboursement … » et le nom du premier) s’il n’en a pas. Utilisé par `EntryForm`. Testé par `apps/web/test/field-group.test.ts`. |
| `linePayload(line, direction)` | Entrée d’une ligne depuis ses valeurs : sa valeur en montant signée par le sens de son mouvement (un pourcentage l’est par le montant), ses liens affichés (`links`) retirés. Utilisé par `entryPayload` et `EntryLinesTable` (ligne ajoutée). |
| `lineListChanges(changes, shown)` | Changement d’une ligne dont les liens et les pièces (`linkedLineIds`, `linkedEntryIds`, `libraryDocumentIds`, `projectResourceIds`) sont dits comme ce qui est ajouté et retiré par rapport à la ligne affichée (type `LineListChanges`, interne `LINE_LISTS`) : appliqué à la ligne enregistrée, un changement fait avant la réponse d’un autre ne le défait jamais ; ses autres champs laissés. Utilisé par `EntryLinesTable`. Testé par `apps/web/test/entry-line-saves.test.ts`. |
| `linePatch(changes, previous, direction)` | Patch d’une ligne depuis les champs changés de ses valeurs : ces champs seulement (`linePayload` de la ligne changée), jamais son id ni ses liens affichés ; son unité changée, sa valeur avec (son signe suit son unité). Utilisé par `EntryLinesTable`. Testé par `apps/web/test/entry-line-saves.test.ts`. |
| `exceptionsSignedBy(rule, direction)` | Règle d’une prévision dont l’autre montant de chaque occurrence « modifiée » est signé par son sens (`signedAmount` ; la même règle quand aucune n’a de montant). Utilisé par `entryPayload`. Testé par `apps/web/test/forecast-exception-amounts.test.ts`. |

### `lib/touched-keys.ts`

Requêtes que recharge une modification, en plus de l’élément écrit depuis la réponse (logique pure, testée sans navigateur ; clés de `api/query-keys`).

| Export                                 | Rôle                                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `entryTouchedKeys(input)`              | Un mouvement : son libellé, le prévisionnel, les prêts (ses lignes de prêt) et les mouvements qui le montrent en lien (`TREASURY_ENTRY_KEYS`) ; son payeur, le prévisionnel et les paramètres (mouvements d’un tiers comptés) ; son moyen, les paramètres et les documents ouverts (leurs paiements le montrent) ; projet, note, lien, date de valeur et pièces, rien ; les autres, toute la comptabilité. Utilisé par `updateEntry`. |
| `lineTouchedKeys(input, linked)` | Une ligne d’une répartition (jamais les comptes ni les documents : le montant du mouvement ne change pas) : son unité, sa valeur ou son jour, ce que suit son argent (prévisionnel, budgets, graphiques des budgets, prêts, prélèvements des cartes) ; son bénéficiaire, son prêt, ses catégories ou son contexte, la même chose et les paramètres (lignes d’une relation, d’une catégorie, d’un contexte comptées) ; son libellé, les prêts ; son projet, son tiers, son lien, ses pièces, rien ; ses liens vers d’autres mouvements, les mouvements et ce que suit son argent. `linked` (la ligne, ou le non réparti de son mouvement, liés à d’autres mouvements) : son libellé ou son montant recharge aussi les mouvements (ils la montrent). Utilisé par `useEntryLineMutations().update`. |
| `lineSetTouchedKeys(linked)` | Une ligne ajoutée ou retirée : ce que suit son argent, les paramètres et, liée, les mouvements. Utilisé par `useEntryLineMutations` (`add`, `remove`). Les deux testés par `apps/web/test/entry-line-saves.test.ts`. |
| `budgetTouchedKeys(input)`             | Un budget : les budgets et leur comparaison, et les lignes des graphiques des budgets (`treasuryBudgetChartKey`) ; son membre, sa relation ou ses catégories, les paramètres aussi (budgets d’une relation ou d’une catégorie comptés). Utilisé par `useTreasuryBudgetMutations().update`.                                                                                                                        |
| `relationTouchedKeys(input, people)`   | Une relation : note, adresses, téléphones, rien ; son nom, les anniversaires et les prêts ; sa date de naissance ou son contributeur, ce que suit une personne (`people`). Utilisé par `updateRelation`.                                                                                                   |

### `lib/realizations.ts`

| Export | Rôle |
| --- | --- |
| `realizedText(occurrence, date, inRule, lineOf?, part?)` | « Le 5 nov. 2026 : réalisée (mouvement du 6 nov. 2026) » (`periodInWords`) ; par une ligne (`lineOf` : le libellé de son mouvement) : « … : réalisée (ligne de « Carte » du 6 déc. 2026) » ; hors de la règle : « … : réalisée (hors de la règle) (mouvement du 6 nov. 2026) » ; une part (`part` : son libellé, `partLabel`, et s’il en reste d’attendues) : « … : réalisée en partie (Loyer : ligne de « Carte » du 5 déc. 2026) ». |
| `realizedLines(entry, rule, start, open)` | Occurrences d’une prévision réalisées par des mouvements réels ou des lignes de mouvements réels (`realizations`), en lignes de ses exceptions (`ExceptionEntry`) : `realizedText` (hors de la règle : `isRuleDay`), lecture seule, `opens` « Ouvrir le mouvement » (`open` : `openTreasuryEntry`) ; `dayFree` quand la règle a déjà une exception ce jour-là (gardée à côté). `EntryForm`, `RecurrenceCell`. |
| `realizesText(label, day, part?)` | « Réalise la prévision « Loyer » du 5 nov. 2026 », le même partout ; une part : « Réalise la prévision « Loyer + charges » (Loyer) du 5 déc. 2026 ». `realizedForecastText` (avec `realizedPartLabel`), `StatementImport`. |
| `occurringOf(entry)` | Une prévision comme la lit `forecastOccurrences` : sa règle, ses lignes (les parts d’une occurrence), les parts réalisées de ses occurrences (`realizations` : `part`, `partLineId`, `partExpected`, `partWithRest` : une part de plus, `REST`). `StatementImport`, `realizedLines`, `expectedParts`. |
| `REST_PART`, `ExpectedPart`, `expectedParts(forecast, occurrence)` | Parts d’une occurrence encore attendues (ses lignes non réalisées, puis « Non réparti » s’il en reste), en centimes ; aucune pour une prévision sans lignes. `RealizeForm`. |
| `occurrenceAmountOf(entry, occurrence)` | Montant signé d’une occurrence d’une prévision avant toute part réalisée : celui de son exception « modifiée » (`changedAmountOn`), sinon celui de la prévision (une prévision simple : `occurrence` null). `TreasuryPage` (la répartition dépliée sous une occurrence) ; testé par `apps/web/test/realized-occurrences.test.ts`. |
| `occurrenceAmounts(entry, item)`, `OccurrenceAmounts` | Montant qu’une ligne du prévisionnel montre pour une prévision : celui de son occurrence (`occurrenceAmountOf`), modifiable en place quand l’occurrence n’a pas de montant propre (`editable` : pas d’exception « modifiée » avec un montant, `changedAmountOn`, même égal à celui de la série ; une occurrence « modifiée » se change depuis son menu), et ce qui reste attendu quand une part est réalisée (`remaining`, null sinon). Cellule « Montant » de `TreasuryPage` ; testé par `apps/web/test/realized-occurrences.test.ts`. |
| `realizedForecastText(entry)` | `realizesText` de la prévision qu’un mouvement réel (ou une ligne d’un mouvement réel) réalise, `null` sans prévision réalisée. `RealizedForecastLink`, colonne « Prévision réalisée ». |

### `components/TreasuryEntryPanel.tsx`

- `TreasuryEntryPanel({ id, onDone })` : contenu du panneau d’un mouvement ouvert depuis un lien : `useTreasuryEntry`, `DetailSkeleton` pendant le chargement, `EmptyState` « Ce mouvement n’existe plus. » s’il a été supprimé, `ErrorAlert` « Le mouvement n’a pas pu être chargé. » si le chargement échoue, sinon `EntryForm`. Utilisé par `openTreasuryEntry`.

### `lib/split-moves.ts`

| Export | Rôle |
| ------ | ---- |
| `MovedEntry` | Ce qui est lu d’un mouvement mis dans une répartition ou groupé (son statut compris : `splitTargetKind`). |
| `lostOnMove(entries)` | Ce que perd chaque mouvement devenu lignes : « « Courses » : moyen de paiement « Carte », client « Martin » » (rien pour celui qui ne perd rien). |
| `movedIntoText(entries, target, copy?)` | Toast « « Livre » mis dans la répartition de « Carte ». » / « 3 mouvements mis dans la répartition de « Carte ». » ; copiés : « copié » / « copiés ». |
| `groupedText(count, label, copy?)` | Toast « 3 mouvements groupés dans « Carte ». » ; copiés : « 3 mouvements copiés dans « Carte ». ». |
| `copyOnly(entries)` | Des mouvements archivés ou une prévision répétée parmi eux : ils ne peuvent qu’être copiés. |
| `groupDefaults(entries)` | Défauts d’un groupe : le compte commun (sinon aucun), la date la plus récente, la somme des montants (en centimes). |

Utilisés par `SplitMoveDialogs` ; testés par `apps/web/test/split-moves.test.ts`.

### `lib/compensation.ts`

| Export | Rôle |
| ------ | ---- |
| `EntryPrefill` | Ce qu’un nouveau mouvement reçoit en plus de ses valeurs vides : des champs (`values`) et les liens montrés déjà faits (`links`). |
| `CompensatedLine` | Ligne compensée : id, libellé, montant signé calculé, catégories. |
| `compensationPrefill(entry, line, today, archived?)` | Une compensation : prévision, montant opposé, « Compensation : … » (`clipText`), même compte, mêmes catégories, aujourd’hui, liée au mouvement (`linkedEntryIds`) ou à la ligne (`linkedLineIds`) ; un mouvement décomposé en entier : ses lignes en miroir (`mirrorLines`, sans ce qui est archivé : `archived`), son non réparti compris, ni catégories ni liens à elle ; aucune ligne à refléter (toutes à 0 €) : une compensation non décomposée, sans lien ; rien d’autre. Testé par `apps/web/test/compensation.test.ts`. |
| `mirrorLines(entry, archived)` | Lignes de la compensation d’un mouvement décomposé (valeurs relatives à son sens, `LineValues`) : une par ligne non nulle (un pourcentage arrondi à 0 centime non plus), en montant opposé (`splitAmounts`), libellé, bénéficiaire, prêt, catégories, contexte, projet et tiers gardés sauf archivés (ids de `archived` ; sans sa relation, pas de prêt), liée à elle (`linkedLineIds` et le lien montré) ; puis le non réparti opposé, du libellé du mouvement, lié au mouvement (`linkedEntryIds` : à son non réparti ; lien montré « Mouvement › Non réparti », `linkedEntryLink`), tant que la limite de lignes (`TREASURY_LINES_MAX`) le permet. Testé par `apps/web/test/compensation.test.ts`. |
| `mirrorText(values)` | Texte du formulaire d’une compensation en miroir : ses lignes, et ce qu’elles laissent non réparti une fois son montant changé (« ; non réparti : −20,00 € »), dit pendant la saisie. Utilisé par `EntryForm`. Testé par `apps/web/test/compensation.test.ts`. |

### `lib/lines.ts`

| Export                                            | Rôle                                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `LineValues`                                      | Ligne éditée (valeur relative au sens du mouvement, `links` affichés ; son tiers `counterpartyId` et son lien `url`, vide : aucun). |
| `LineLink`                                        | Ligne d’un autre mouvement ou mouvement lié (`kind`, libellés, date, montant signé ; un décomposé : son non réparti, `label` « Non réparti »). |
| `newSplitLine(fields)`                            | Nouvelle ligne (défauts : montant, 0, sans bénéficiaire).                                   |
| `equalShares(members, contextId)`                 | Lignes à parts égales : une en % par membre, la dernière prend l’arrondi.                   |
| `describeLink(link)`                              | « 12 mars 2026 · Courses › Glace · −4,50 € ».                                               |
| `shortLink(link)`                                 | Texte court d’un badge de lien (libellés coupés à 20 caractères) : « Courses › Non réparti · −45,00 € ». `LinksCell`, barre de `EntryLinesTable`. |
| `REMAINDER_LABEL`, `linkedEntryLink(linked)`, `linkedEntryName(linked)` | « Non réparti » ; un mouvement lié en `LineLink` : sans lignes, en entier ; décomposé (`remainder` donné), « Mouvement › Non réparti » de ce montant ; son nom dans une liste (« Courses » ou « Courses › Non réparti »). `entryValues`, `entryLinks`, `EntryForm`, `mirrorLines`. |
| `splitOverText(cents)`                            | « dépasse de 12,00 € » : ce qu’une répartition dépasse du montant de son mouvement (`splitOverrun`), dit dans la barre de `EntryLinesTable`, permis. Testé par `apps/web/test/split-overrun.test.ts`. |
| `valueInMode(mode, share, entryAmount)`           | Valeur dans une autre unité en gardant la part (0 pour un mouvement de 0).                  |
| `LinkCandidate`                                   | Lien trouvé, avec le compte de son mouvement.                                               |
| `FoundEntry`, `LinkCandidateOptions`, `linkCandidates(found, { entryId, lineId?, links, lines?, remainders?, into? })` | Candidats à lier parmi les mouvements trouvés : pas le mouvement édité (pour une ligne éditée, `lineId`, les autres lignes de son mouvement, pas son non réparti), pas déjà liés ; un mouvement décomposé par ses lignes (si permis), puis, avec `remainders`, par son non réparti s’il n’est pas nul (`kind` `entry`, `label` « Non réparti », son montant), sinon en entier ; `into` : chacun en entier, jamais un archivé, les mouvements réels (`actual`) ou aussi les prévisions non répétées (`notRepeated` : copiés, ou que des prévisions simples déplacées, `splitTargetKind`) ; sans `into`, les archivés restent proposés. `useLinkCandidates` ; testé par `apps/web/test/link-candidates.test.ts`. |
| `linkKey(link)`                                   | `line:<id>` ou `entry:<id>`.                                                                |
## `components/`

### `components/open-compensation.tsx`

- `openCompensation(entry, archived, line?)` : « Nouvelle prévision » dans le panneau latéral (`EntryForm` avec `prefill` ; `archived` : `EntryEnv.archived`). `compensationEntry(entry, env, line?)` : l’entrée « Créer une compensation » (icône balance) d’un menu de ligne. Utilisés par `EntriesPanel`, `TreasuryPage` (mouvement, prévision non répétée ; décomposé : en miroir) et `EntryLinesTable` (ligne enregistrée).

### `components/open-treasury-entry.tsx`

- `openTreasuryEntry(id)` : ouvre un mouvement connu par son id dans le panneau latéral (« Modifier le mouvement », `lg`, `TreasuryEntryPanel`) : le mouvement réel d’une occurrence réalisée, ou la prévision qu’il réalise. Utilisé par `realizedLines` et `RealizedForecastLink`.

### `components/open-forecast-exceptions.tsx`

- `openForecastExceptions({ rule, start, amount, direction, debitShift?, realized?, onApply })` : la modale des exceptions d’une prévision répétée (`openRuleExceptions`) : supprimées, annulées (rien d’attendu ce jour-là) ou modifiées avec un autre « Montant » (`AmountInput`, positif, celui de la prévision au départ, saisi dans son sens et gardé signé par lui : `signedAmount` ; laissé tel quel, rien ne change : l’exception est retirée en l’appliquant) et, sur une carte (`debitShift` : mois entre une occurrence et son prélèvement), pour une occurrence d’un jour, un « Mois de prélèvement » (`MonthField`, celui que donne la prévision au départ : `shiftedDebitMonth` ; vidé, celui-là de nouveau) ; ses occurrences réalisées (`realized`, `realizedLines`) parmi elles (`others`), en lecture seule, leur jour pris. Constante interne `FORECAST_EXCEPTION_KINDS`. Utilisé par `EntryForm` et `RecurrenceCell`.

### `components/entry-columns.tsx`

| Export                                                                     | Rôle                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entryFieldColumns(entryOf, env, { payerName, recurrence?, allEntries? })` | Colonnes partagées des tables de mouvements : « Compte », « Date de valeur », « Mois de valeur », « Émetteur / destinataire », « Catégories », « Moyen de paiement », « Projet », « Pièces justificatives », « Mouvements liés », et « Répétition » sur demande. |
| `entryFieldCells(entry, env, save, labelOf)`                               | Cellules modifiables de ces colonnes (« Catégories » : `EditableMultiSelect` en arbre, en masse les catégories ajoutées ajoutées à chaque mouvement et celles retirées retirées, `applyDiff`) ; un mouvement décomposé montre catégories, projets, pièces et liens de ses lignes en lecture seule (« Sur les lignes ») ; un mouvement sur une carte, son compte et son moyen de paiement (ceux de la carte) en lecture seule ; en masse, ce qui ne convient pas (décomposé, moyen de paiement de l’autre sens) est ignoré. |

Colonne « Contexte » (visible, `contextColumn`) : le contexte du mouvement, ou ceux de ses lignes (décomposé, lecture seule « Sur les lignes ») ; cellule `ContextCell`, en masse donné à chaque mouvement non décomposé.

Internes : `NONE` (valeur « Aucun » d’un filtre), `entryRefs` (catégories ou projets du mouvement ou de ses lignes), `entryContexts` (son contexte ou ceux de ses lignes ; null : « Quotidien »), `allDocuments`. Utilisés par `TreasuryPage`, `EntriesPanel` et `CardsPanel`.

## `hooks/`

### `hooks/use-entry-env.ts`

| Export                                                | Rôle                                                                                                                                              |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useEntryEnv(accounts)`                               | Construit l’`EntryEnv` (paramètres, arbre des projets, pièces : `useDocumentOptions` et `documentGroups` de `features/documents`).                |

### `hooks/use-entry-duplicate.ts`

| Export                                            | Rôle                                                                                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useEntryDuplicate(open)` | « Dupliquer » d’un mouvement ou d’une prévision : copie au même libellé enregistrée par `createEntry` (`entryValues` en copie + `entryPayload` de `lib/entry-patch`), puis `open` sur elle, retrouvée par son identifiant dans les listes du cache (`cachedItem` : une prévision telle que sa liste la tient). Utilisé par `TreasuryPage` et `EntriesPanel`. |

### `hooks/use-entry-cell-save.ts`

| Export                                            | Rôle                                                                                                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useEntryCellSave()`                              | Enregistre un changement de cellule : les champs changés seulement (`entryPatch`, `updateEntry`, erreurs en toast) ; `done` : le toast de réussite, ou ses propres rappels (`SaveCallbacks` : un toast avec « Annuler », `undoableRepetitionSave`).                                                                  |

