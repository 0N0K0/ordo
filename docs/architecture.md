# Architecture

Où vit chaque sorte de code d’Ordo, qui peut importer qui, et où va une nouvelle brique. Les notions et leur forme sont dans [Modèle de données](data-model.md), les mots dans [Glossaire](glossary.md) ; le rôle de chaque fichier du web et du code partagé dans les pages `web/` et `shared/` (index : [Documentation d’Ordo](README.md)).

## Les trois paquets

| Paquet | Rôle | Dépend de |
| --- | --- | --- |
| `packages/shared` (`@ordo/shared`) | Ce que le web et l’API calculent de la même façon : schémas de validation (zod), constantes, messages, calculs purs (dates, répétitions, créneaux, « Ma journée », noms, arbres…). | `zod`, `@zxcvbn-ts/*` ; rien d’autre |
| `apps/api` | Serveur : base de données (Prisma, PostgreSQL), règles métier, schéma GraphQL, routes HTTP (fichiers, exports, PDF), tâches de fond, mails. | `@ordo/shared` |
| `apps/web` | Interface (React, Mantine, TanStack) : pages, formulaires, tableaux, présentation. | `@ordo/shared`, l’API par GraphQL et HTTP seulement |

Le web ne voit de l’API que son schéma : `apps/api/schema.graphql` (écrit par `npm run schema:print -w apps/api`) d’où `npm run codegen` génère les types de `apps/web/src/graphql` ; il appelle l’API par `apiFetch` (`api/api-fetch`), qui envoie la version de la page.

## Où vit chaque sorte de logique

| Sorte de logique | Où | Exemple |
| --- | --- | --- |
| Règle métier qui écrit ou refuse (validation qui lit la base, archivage, cascade, droits, numérotation) | API, `apps/api/src/services/<domaine>/` | refuser une tâche dans un projet archivé |
| Règle métier calculée des deux côtés (validation d’une saisie, calcul d’occurrences, de totaux, de noms) | `packages/shared/src/<domaine>/`, appelée par le service et par le web | jours d’une répétition, schéma d’une tâche |
| Brique commune de l’API (archivage, ordre, pièces jointes, JSON, erreurs, recherche d’une ligne) | `apps/api/src/services/core/` | `assertNotArchived`, `moveBefore`, `toJson` |
| Écriture en base | un service du domaine de la notion ; jamais un resolver GraphQL, une route, la ligne de commande ni `auth/` | `createTask` dans `services/tasks/tasks.ts` |
| Schéma GraphQL : types, champs, arguments, appel du service | `apps/api/src/graphql/` (`modules/<domaine>.ts` ; briques des champs dans `graphql/*.ts`) | `graphql/modules/tasks.ts` |
| Erreurs données au client | `apps/api/src/graphql/errors.ts` (lu aussi par les services) | `fieldError`, `notFound` |
| Routes HTTP (fichiers, PDF, exports, ICS) | `apps/api/src/routes/` (briques : `routes/http.ts`) | téléchargement d’une pièce jointe |
| Tâches de fond | services de leur domaine | départ des envois programmés à leur heure (`services/mail/scheduled.ts`) |
| Compte, connexion, sessions (création du compte, mots de passe, adresse, cookie de session) | `apps/api/src/services/account/` | `createAccount`, `login`, `getSession` |
| Hachages, jetons, limites de tentatives | `apps/api/src/auth/` (`crypto.ts`, `rate-limit.ts`) | `hashPassword`, `loginLimiter` |
| Mails envoyés par l’app (envoi, gabarits) | `apps/api/src/mail/` | mail de réinitialisation du mot de passe |
| Accès à la base, espace de la requête | `apps/api/src/db.ts`, `apps/api/src/workspace-context.ts` | `workspaceId` ajouté à chaque requête |
| Ligne de commande | `apps/api/src/cli/` | création d’un utilisateur, import de tâches |
| Requêtes et mutations du web, cache | `apps/web/src/features/<feature>/api/` | `useTasksData` |
| Présentation : pages, composants, formulaires, colonnes | `apps/web/src/features/<feature>/{pages,components,hooks}/` | `TaskPanel` |
| Calcul pur propre à l’affichage d’une fonctionnalité | `apps/web/src/features/<feature>/lib/` | colonnes d’un tableau |
| Brique commune de l’interface | `apps/web/src/components/<groupe>/`, `apps/web/src/lib/` | `DataTable`, `fmt` |
| Démarrage, routes, registre des pages, thème, mise en page | `apps/web/src/app/` | `router.tsx`, `pages.ts` |

Une règle métier ne vit jamais seulement dans le web : si le web l’applique, l’API (ou le code partagé qu’elle appelle) l’applique aussi ; une règle tenue par l’interface seule est un écart ([Écarts relevés](discrepancies.md)).

## Sens des dépendances

Les flèches vont toujours dans le même sens ; chaque sens marqué « eslint » est vérifié par `npm run lint`.

### Entre les paquets

- `packages/shared` n’importe ni les apps, ni leurs bibliothèques (React, Mantine, TanStack, Prisma, Express, GraphQL), ni les modules de Node : il tourne dans le navigateur et sur le serveur. **eslint** : `no-restricted-imports` de `packages/shared/eslint.config.js` (fichiers de `src/`).
- `apps/api` n’importe pas le code du web. **eslint** : `NO_WEB_CODE`, `apps/api/eslint.config.js`.
- `apps/web` n’importe pas le code de l’API : il passe par GraphQL (types générés) et HTTP. **eslint** : `NO_API_CODE`, `apps/web/eslint.config.js`.
- Le web et l’API importent `@ordo/shared` par son entrée (`@ordo/shared`, ou `@ordo/shared/password-strength`, le seul autre chemin exporté par son `package.json`).

### Dans l’API

```text
cli/, routes/, graphql/modules/  →  services/<domaine>/  →  services/core/  →  db.ts, generated/prisma
                                          ↘ graphql/errors.ts
                                          ↘ auth/, mail/  →  db.ts, env.ts, graphql/errors.ts
```

- Les services ne dépendent ni de GraphQL (sauf `graphql/errors.ts`), ni des routes, ni de la ligne de commande. **eslint** : `SERVICE_LAYERS` (fichiers de `src/services/`).
- GraphQL, les routes, la ligne de commande et `auth/` n’écrivent pas en base : ils appellent un service, qui vérifie les règles (la ligne de commande crée le compte par `createAccount`, les sessions sont écrites par `services/account/sessions.ts` ; les compteurs de tentatives de `auth/rate-limit.ts` sont écrits par leur bibliothèque, un écart relevé dans [Écarts relevés](discrepancies.md#notion-écrite-hors-des-services-de-son-domaine)). **eslint** : `NO_WRITE_OUTSIDE_SERVICES` (`no-restricted-syntax`, fichiers de `src/graphql/`, `src/routes/`, `src/cli/` et `src/auth/` : `create…`, `update…`, `upsert`, `delete…` et `$executeRaw…` sur `prisma`, `unscopedPrisma` ou `tx` ; un client sous un autre nom n’est pas vu ; la bibliothèque de documents, à réécrire, en est exclue comme des autres règles de syntaxe).
- `auth/` (hachage des mots de passe et des jetons, limites de tentatives comptées par `rate-limiter-flexible`) et `mail/` (envoi et gabarits des mails de l’app elle-même) sont sous les services : ils n’importent ni un service, ni GraphQL (sauf `graphql/errors.ts`), ni les routes, ni la ligne de commande. Le compte, ses sessions et ses mails sont un domaine, `services/account/` (`account.ts` : création du compte, connexion, mots de passe, identifiant, adresse ; `sessions.ts` : sessions et leur cookie), qui s’en sert ; `services/core/` n’importe ni `auth/` ni `mail/`. **eslint** : `UNDER_SERVICES` (fichiers de `src/auth/` et `src/mail/`), `CORE_NO_ACCOUNT_LAYERS` (fichiers de `src/services/core/`).
- Un service d’un autre domaine que le compte ne lit pas la session (`getSession`, lue par GraphQL et les routes) : ce qu’il en a besoin lui est donné par son appelant (l’espace d’une requête : `requestedWorkspace` reçoit l’espace demandé et « l’utilisateur est-il connecté », lus par `workspaceMiddleware` de `routes/http.ts`). **eslint** : `SESSION_READ_BY_CALLERS` (fichiers de `src/services/`, hors `services/account/`).
- Les services d’un domaine peuvent appeler ceux d’un autre domaine (les tâches lisent l’agenda, les routines les tâches…).
- Les personnes sont écrites par les services de leur domaine, que les autres appellent : un contributeur par `services/people` (ex. `setTeamMember` pour la trésorerie, `setGithubLogin` pour GitHub, `ensureMeContributor` pour la mise en place d’un espace), un client par `services/projects` (`clients.ts`), un contact d’un client par `services/accounting` (`client-parties.ts`), une relation par `services/treasury` (`treasury-team.ts` ; son lien à un contributeur, `linkRelationToContributor`, dans `relation-links.ts`, qui n’importe rien des personnes : `contributor-links.ts` l’appelle sans cycle d’import). Une écriture faite dans la transaction d’un autre domaine (l’archivage d’un client avec ses contacts et leurs contributeurs) est rendue par le service du domaine de la ligne, sans être envoyée (`Prisma.PrismaPromise`), et la règle commune vient de `services/core` (`archivedAlong`). De même, la mise en place et la suppression d’un espace : chaque domaine crée ses valeurs par défaut (`ensureMeContributor`, `resolveCalendarId`, `ensureDocumentStatuses`, `ensureDefaultShoppingUnits`) et supprime ce qui empêche la cascade (`deleteAllTreasuryMoves`, `deleteAllAccountingDocuments`, `releaseAllCollectionAccounts`), `services/workspaces/workspaces.ts` les appelle ; l’archivage générique aussi : chaque domaine écrit ses lignes, `services/workspaces/archive.ts` assemble ces écritures (`setArchived`) ; un réglage rangé dans les colonnes de l’espace est écrit par `patchCurrentWorkspaceSetting` (`services/workspaces/current-workspace.ts`). `services/workspaces/current-workspace.ts` (l’espace courant, `requirePro`) et `services/workspaces/jobs.ts` (tâches de fond par espace) n’importent aucun domaine : les domaines qui s’en servent n’importent pas `workspaces.ts`, qui les appelle. **eslint** : `domainWritesBlock` (`no-restricted-syntax`, fichiers de `src/services/` : `create…`, `update…`, `upsert`, `delete…` de `contributor`, `client`, `clientContact`, `treasuryRelation`, `workspace`, `shoppingUnit`, `accountingDocument`, `importedDocument`, `treasuryAllocation` sur `prisma`, `unscopedPrisma` ou `tx` hors du domaine de la notion, `DOMAIN_WRITERS` de `apps/api/eslint.config.js` ; une écriture par `delegate(...)` ou `modelDelegate(...)`, qui nomme le modèle par une chaîne, n’est pas vue).
- `services/core/` ne dépend d’aucun domaine : ce qu’il lui faut d’un domaine lui est donné en paramètre, ou le code va dans le domaine. Il lit au besoin la table d’un domaine par son nom, mais n’écrit que ses propres tables (commentaires, pièces jointes, images, lieux) : chaque domaine lui donne l’écriture de ses lignes, et `core` ne garde que le moteur (qui, quel ordre, cascade, confirmations), sauf l’exception dite plus bas. L’archivage générique : chaque domaine fournit une `ArchiveWrite` par type (`<DOMAINE>_ARCHIVE_WRITES`, avec `archivedRows` ou `archivedOnTheirOwn`), `services/workspaces/archive.ts` les assemble (`setArchived`) pour le moteur `archiveElements` ; l’archivage en cascade : `CascadeRows` (projets, tâches, routines) pour `cascadeArchive` et `archiveTree` ; l’ordre : une `PositionWrite` (avec `atPosition`) pour `moveInList` et `moveBefore`. Exception : `settings-lists.ts` (`setLook`, `reorder`), `labels.ts` (`createLabelService`) et `trees.ts` (`treeListService`, `deleteTreeNode`, `deleteTreeItems`, tâches et routines comprises) écrivent encore les tables des domaines par leur nom (`modelDelegate`), et `lookup.ts` (`deleteOrNotFound`) supprime par le délégué que lui donne son appelant ([Écarts relevés](discrepancies.md#notion-écrite-hors-des-services-de-son-domaine)). Les lignes rangées par occurrence d’un évènement ou d’une routine : chaque domaine fournit un `OccurrenceRowStore` qui lit, déplace et supprime les siennes (commentaires dans `core/comments.ts`, liens des temps dans `tasks/time-entries.ts`, listes à cocher dans `shopping/sheets.ts`, liens avec des évènements dans `calendar/occurrence-rows.ts`, qui les assemble), `core` ne décide que de qui va où (`remapRows` : ordre, collisions) ; la forme des pertes d’une occurrence (`OccurrenceLoss` : temps, commentaires, listes à cocher, liens) et le message qui demande de les confirmer (`assertLossConfirmed`) sont communs à tous et restent dans `core`. L’émetteur d’un rapport PDF : `reportIssuer` de `services/accounting/company.ts`, donné à `startReport` (ou un chargeur appelé après la validation de l’entrée, `tablePdf`). **eslint** : `CORE_NO_DOMAIN` (`no-restricted-imports`, fichiers de `src/services/core/`) ; `CORE_NO_WRITE_DELEGATE` et `CORE_WRITES_OWN_TABLES` (`no-restricted-syntax`, fichiers de `src/services/core/` sauf `labels.ts`, `trees.ts`, `settings-lists.ts` et `lookup.ts`) : le premier refuse un type de délégué avec une méthode d’écriture (`create…`, `update…`, `upsert`, `delete…`), le second une écriture directe (`prisma`, `unscopedPrisma`, `tx` ou `client` `.<modèle>.create…` / `update…` / `upsert` / `delete…`) d’une autre table que `comment`, `attachment`, `icon` et `place` ; une écriture par un client sous un autre nom, ou par un délégué reçu en paramètre sans type d’écriture déclaré dans `core`, n’est pas vue ; `atPosition` et `archivedRows` / `archivedOnTheirOwn` sont les seules façons d’écrire ces arguments (`no-restricted-syntax`, toute l’API).

### Dans le web

```text
main.tsx  →  app/ (routes, mise en page)  →  features/<feature>/pages/  →  features/*/{api,components,hooks,lib}  →  components/, lib/
```

- Une brique commune (`components/`, `api/`, `hooks/`, `lib/`) n’importe pas une feature : ce qu’elle lit d’une fonctionnalité lui est donné en paramètre ou par un contexte, et une partie de feature en fait générique va dans `components/`, `api/`, `hooks/` ou `lib/`. **eslint** : `NO_FEATURES`, sans exception (`apps/web/eslint.config.js`).
- Une feature peut importer l’`api/`, les `components/`, les `hooks/` et la `lib/` d’une autre feature : une brique liée à un domaine reste dans sa feature et sert aux autres.
- Les fichiers de `pages/` d’une feature (pages et leurs styles) ne sont importés que par `app/router.tsx` : ce qu’une autre partie partage avec une page (un panneau, des styles) va dans `components/` de sa feature ; **eslint** `folders/page-imports` (un import d’un chemin `pages/`, ou d’une page voisine depuis une page, refusé partout sauf dans `app/router.tsx`). `pages/` ne tient que des pages routées (`…Page.tsx` et leurs styles) : **eslint** `folders/only-pages` (`apps/web/eslint.config.js`).
- Une brique commune n’importe pas `app/` : **eslint** `NO_APP`, sans exception. Les features importent de `app/` le registre des adresses (`app/pages`) ; les réglages et le jour d’une page (`PageSettings`, `page-settings`, `page-add`) sont des briques communes de `components/page/`, dont `app/layout` pose les contextes.
- `lib/` ne garde que du calcul : rien de `src/api/` (ni appel de l’API, ni lecture du cache des requêtes), aucun composant. **eslint** : `LIB_PURE` (`no-restricted-imports`, fichiers de `src/lib/`).
- La `lib/` d’une feature ne fait que du calcul aussi : elle lit les types, les clés et les fonctions pures de l’`api/` de sa feature (et des autres), mais n’appelle pas l’API, n’écrit ni ne lit le cache des requêtes et ne télécharge rien de l’API (un appel, un abonnement ou un téléchargement va dans `api/` de la feature, à partir de ce que calcule sa `lib/` ; la semaine de l’espace, `currentWeek`, se reçoit en paramètre). **eslint** : `FEATURE_LIB_PURE` (`no-restricted-imports`, fichiers de `src/features/*/lib/` : `api/exports`, `api/current-week`, `api/graphql-client`, `api/query-client`, `api/api-fetch`, `api/archive`, et de `api/mutation` les mutations et lectures / écritures du cache ; ses fonctions pures, `touchedKeys`, `reloadingNothing`, `moveToIndex`, restent permises). Une fonction de l’`api/` d’une feature qui appelle l’API, importée par l’index de cette `api/`, n’est pas vue par la règle.
- `src/graphql/` est généré : on ne l’écrit jamais à la main.

## Où va une nouvelle brique

La règle des dossiers de `CLAUDE.md` (dépôt et global) s’applique ; en résumé :

- **Web, code d’une fonctionnalité** : `apps/web/src/features/<feature>/` et seulement ses sous-dossiers `api/` (requêtes, mutations), `pages/` (pages routées), `components/` (composants en PascalCase et leur `.module.css`), `hooks/` (`use-*`), `lib/` (logique pure), même pour un seul fichier ; jamais un fichier à la racine de la feature.
- **Web, brique commune** (rien de propre à une fonctionnalité) : un composant dans `apps/web/src/components/<groupe>/` (voir [Code web](README.md#code-web) pour les groupes existants), un hook dans `apps/web/src/hooks/`, une brique d’appel de l’API dans `apps/web/src/api/`, une fonction pure dans `apps/web/src/lib/`, à plat ; elle ne dépend d’aucune feature. Une brique liée à un domaine reste dans sa feature. Un hook n’est jamais exporté par un fichier de `lib/` (**eslint** `folders/hooks-in-hooks`, `lib/` du web et des features), et la `lib/` du web comme celle d’une feature ne rend pas de JSX (**eslint** `folders/pure-lib`) : une modale, un panneau ouvert, une cellule ou une colonne qui rend un composant va dans `components/` (fichier en kebab-case pour une fonction qui ouvre une modale ou un panneau, comme `components/dialogs/confirm-destructive.tsx`).
- **Code partagé** : `packages/shared/src/<domaine>/`, réexporté par `packages/shared/src/index.ts` ; jamais un fichier à la racine de `src/` autre que `index.ts`.
- **API** : la règle d’un domaine dans `apps/api/src/services/<domaine>/`, une brique commune à plusieurs domaines dans `apps/api/src/services/core/`, un champ ou un type GraphQL dans `apps/api/src/graphql/modules/<domaine>.ts` (brique de champs commune : `apps/api/src/graphql/*.ts`), une route HTTP dans `apps/api/src/routes/` ; jamais un fichier à la racine de `services/`.
- **Nouveau domaine** : son propre dossier, avec les mêmes sous-dossiers, dans le web, le partagé et l’API.
- **Un fichier qui change de rôle** (un composant devenu hook…) change de dossier.
- Chercher d’abord ce qui existe (pages `web/` et `shared/`, [Redondances du code](code-redundancies.md)), et ajouter la règle eslint qui interdit l’ancienne façon quand une brique commune remplace un motif écrit à la main.
