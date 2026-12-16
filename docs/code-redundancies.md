# Redondances du code

Ce qui reste en double ou contourne une brique commune dans le code. Les briques communes et leur rôle sont décrits dans [Code web](web/app.md) et [Code partagé](shared/cross-cutting/core.md) ; les écarts entre le code et les règles sont dans [Écarts relevés](discrepancies.md). Une entrée est retirée quand le code est corrigé.

Vérifier : `npm run dup` (jscpd, `.jscpd.json`) ne doit trouver aucune copie ; les gardes eslint sont dans `apps/web/eslint.config.js`, `apps/api/eslint.config.js` et `packages/shared/eslint-rules.js`. Chemins depuis `apps/web/src` (web) et `apps/api/src` (API).

## Petits doublons

- **Créations qui rendent `true` :** `addProjectLink` et `addProjectFiles` (`graphql/modules/projects.ts`), `addToStock` et `addStockPurchase` (`stock.ts`), `addDocumentReminder` (`treasury.ts`), `saveGithubLink` (`github.ts`) ne rendent pas l’élément créé (`reloaded`). La bibliothèque est à part (elle sera réécrite).
- **Colonne « Projet » :** les tableaux dont chaque ligne a son propre projet prennent `projectColumn` (`features/projects/lib/project-column.ts`) ; trois l’écrivent encore à la main, chacun avec sa source : les temps (filtre par lignée de projets, `features/time/hooks/use-time-columns.tsx`), les lignes de trésorerie (options données par l’environnement, `features/treasury/lib/treasury-columns.ts`, `features/treasury/components/entry-columns.tsx`) et les documents comptables (`features/accounting/hooks/use-document-columns.tsx`).
