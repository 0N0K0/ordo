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

## Petits doublons

- **Libellés d'erreur des personnes :** la même recherche dit « Membre » (`services/treasury/treasury-budgets.ts:61`, `services/treasury/treasury.ts:108`) ou « Contributeur » (`services/treasury/treasury-team.ts:41, 60, 76`, `services/people/contributor-links.ts:86`) ; les assignés disent « Assigné » (`services/tasks/tasks.ts:141`, `services/routines/routines.ts:700`), mais « Contributeur » pour les évènements (`services/calendar/calendar-events.ts:264`) et les contributeurs d'un projet (`services/people/contributors.ts:150`).
- **Mutations qui ne rendent pas l’élément :** rendent encore son identifiant les créations des listes (`createList`, `addListItem`, `addListChild`, `duplicateList`, `addChecklistItem`, `graphql/modules/lists.ts`), des routines (`graphql/modules/routines.ts`), de l’agenda (`graphql/modules/calendar.ts`, et `updateCalendarEvent`), des documents comptables (`graphql/modules/accounting-documents.ts`), des achats (`graphql/modules/shopping.ts`, `orders.ts`, `stock.ts`), du catalogue (`catalog.ts`), `createSprint` (`tasks.ts`) et `savePlace` (`geo.ts`) ; rendent `true` les modifications d’un compte, d’un moyen de paiement, d’un tiers (`graphql/modules/treasury.ts`), d’un statut de suivi, `renameDashboard` (`dashboards.ts`), `updatePlace` (`geo.ts`), `updateStockLocation` et `updateStockLot` (`stock.ts`), `updateShoppingPurchase` (`orders.ts`), `updateListItem` et `updateChecklistItem` (`lists.ts`), `updateProjectResource` (`projects.ts`). Les mutations `set*` qui changent un état ou un réglage (archivage, acheté, compte du badge…) n’ont pas à rendre l’élément ; la bibliothèque est à part (elle sera réécrite).
- **Colonne « Projet » :** les tableaux dont chaque ligne a son propre projet prennent `projectColumn` (`features/projects/lib/project-column.ts`) ; trois l’écrivent encore à la main, chacun avec sa source : les temps (filtre par lignée de projets, `features/time/hooks/use-time-columns.tsx`), les lignes de trésorerie (options données par l’environnement, `features/treasury/lib/treasury-columns.ts`, `features/treasury/components/entry-columns.tsx`) et les documents comptables (`features/accounting/hooks/use-document-columns.tsx`).
- **Lecture d’une couleur `#rrggbb` :** écrite quatre fois : `tint` et `shade` (`services/calendar/calendar-pdf.ts`), `grayed` et `hexColor` (`features/calendar/lib/calendar-pdf.ts`) ; aucune brique couleur dans `@ordo/shared`. La couleur d’aujourd’hui du PDF de l’agenda est aussi écrite deux fois, de deux façons (`COLORS.today` et `tint('#fab005', 0.08)`, `services/calendar/calendar-pdf.ts`).
