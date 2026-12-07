# Redondances du code

Ce qui reste en double ou contourne une brique commune dans le code. Les briques communes et leur rôle sont décrits dans [Code web](web/app.md) et [Code partagé](shared/cross-cutting/core.md) ; les écarts entre le code et les règles sont dans [Écarts relevés](discrepancies.md). Une entrée est retirée quand le code est corrigé.

Vérifier : `npm run dup` (jscpd, `.jscpd.json`) ne doit pas trouver plus de copies qu'aujourd'hui (3) ; les gardes eslint sont dans `apps/web/eslint.config.js` et `packages/shared/eslint-rules.js`. Chemins depuis `apps/web/src` (web) et `apps/api/src` (API).

## Copies trouvées par `npm run dup`

Trois copies, toutes en CSS :

- `components/feedback/Skeletons.module.css:24-29` et `features/geo/components/PlaceMap.module.css:8-13` ;
- `components/filters/FilterBuilder.module.css:10-19` et `components/markdown/MarkdownEditor.module.css:2-11` ;
- `features/geo/components/PlacesManager.module.css:7-14` et `:54-61`.

## Contournements des briques

- **`DraftBadge` :** l'en-tête d'un document refait le badge à la main (`Badge` et `DRAFT_NAME`, à côté de « Définitif » / « Modèle ») (`features/accounting/components/DocumentEditor.tsx:349-351`).
- **`ActionsMenu` :** le menu des lieux enregistrés (`features/geo/components/AddressInput.tsx:145`) est un arbre avec coches, trop particulier pour la brique ; laissé à part.

## Petits doublons

- **Libellés d'erreur des personnes :** la même recherche dit « Membre » (`services/treasury/treasury-budgets.ts:61`, `services/treasury/treasury.ts:108`) ou « Contributeur » (`services/treasury/treasury-team.ts:41, 60, 76`, `services/people/contributor-links.ts:86`) ; les assignés disent « Assigné » (`services/tasks/tasks.ts:141`, `services/routines/routines.ts:700`), mais « Contributeur » pour les évènements (`services/calendar/calendar-events.ts:264`) et les contributeurs d'un projet (`services/projects/contributors.ts:150`).
- **API inégale :** des mutations renvoient un id au lieu de l'objet : réglages et lignes de trésorerie (`addTreasuryMember`, `createTreasuryBudget`, `createTreasuryRelation`, `saveTreasuryContext`…, `graphql/modules/treasury.ts`) et `createMailSearch` (`graphql/modules/mail.ts:490`), `createDashboard`, `createDashboardChart`, `duplicateDashboardChart`, `transferDashboardChart` (`graphql/modules/dashboards.ts`), `scheduleMail` (`graphql/modules/mail.ts`) ; `treasuryStatementPdf` renvoie `{ filename, content }` sans le type `ReportFile` (`services/treasury/treasury-pdf.ts:70`), que `calendarPdf` utilise.
- **Passage à la version déployée :** `reloadApp` (`lib/reload-app.ts`) et le secours d’une version cassée au chargement (`public/boot-rescue.js`) cherchent tous deux la nouvelle version du service worker, attendent qu’elle soit installée puis lui passent la main (`SKIP_WAITING`) avant de recharger ; le second est un script classique chargé avant l’application, qui ne peut pas importer le premier.
- **Lecture d’une couleur `#rrggbb` :** écrite quatre fois : `tint` et `shade` (`services/calendar/calendar-pdf.ts`), `grayed` et `hexColor` (`features/calendar/lib/calendar-pdf.ts`) ; aucune brique couleur dans `@ordo/shared`. La couleur d’aujourd’hui du PDF de l’agenda est aussi écrite deux fois, de deux façons (`COLORS.today` et `tint('#fab005', 0.08)`, `services/calendar/calendar-pdf.ts`).
- **Échappement HTML :** `escapeHtml` (`features/mail/lib/mail-format.ts`) recopie `escapeText` (`packages/shared/src/core/text.ts`).
- **Grille de cartes déplaçables :** `SortableGrid` (avec `drag-handle.ts`) reste dans `features/home`, et `DashboardBoard.tsx` refait le même assemblage (`SortableArea layout="grid"`, `SimpleGrid`, `useSortableItem`).
- **Montant d’une facture d’acompte :** l’aperçu calcule `Math.round(totalNet * rate)` en euros (`DepositInvoiceForm.tsx`), l’API `percentOf` en centimes, une ligne par taux (`services/accounting/accounting-documents.ts`) : l’aperçu peut différer du montant créé.
- **Parts d’une fiche :** additionnées trois fois avec des règles différentes (`summedRows`, `addSheetToChecklist`, `addSheetToShoppingList`, `services/shopping/sheets.ts`).
- **Effets d’un achat :** `setDeliveryReceived` (`services/shopping/stock.ts`) recopie une partie de `setItemPurchased` (`services/shopping/shopping.ts`).
