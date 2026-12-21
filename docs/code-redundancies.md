# Redondances du code

Ce qui reste en double ou contourne une brique commune dans le code. Les briques communes et leur rôle sont décrits dans [Code web](web/app.md) et [Code partagé](shared/cross-cutting/core.md) ; les écarts entre le code et les règles sont dans [Écarts relevés](discrepancies.md). Une entrée est retirée quand le code est corrigé.

Vérifier : `npm run dup` (jscpd, `.jscpd.json`) ne doit trouver aucune copie ; les gardes eslint sont dans `apps/web/eslint.config.js`, `apps/api/eslint.config.js` et `packages/shared/eslint-rules.js`. Chemins depuis `apps/web/src` (web) et `apps/api/src` (API).

## Petits doublons

- **Mutations de la bibliothèque :** les créations de la bibliothèque (`graphql/modules/library.ts`) rendent encore un identifiant, pas l’élément créé (`reloaded`) ; elle sera réécrite.
