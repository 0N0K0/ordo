# Erreurs

Types d'erreurs renvoyées par l'API, forme des messages, rattachement aux champs de formulaire et équivalents HTTP des routes de fichiers. Sources : `apps/api/src/graphql/errors.ts`, `apps/api/src/routes/http.ts`, `apps/api/src/graphql/builder.ts`, `apps/api/src/page-version.ts`, `packages/shared/src/core/rules.ts`, `packages/shared/src/core/page-version.ts`.

Voir aussi : [Archivage](archiving.md), [Nommage](naming.md), [Espaces et accès](workspaces-and-access.md).

## Codes d'erreur

Toute erreur destinée à l'utilisateur est une `GraphQLError` créée par `clientError(code, message, extensions?)` : Yoga ne la masque pas, le message est affiché tel quel par le web. Toute autre erreur (bug, panne) est masquée par Yoga côté GraphQL, ou journalisée et renvoyée en 500 sans détail côté routes.

| Code                  | Usage                                                                                                              | HTTP (routes de fichiers) |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| `BAD_USER_INPUT`      | Saisie refusée : schéma zod, règle métier, élément archivé, action indisponible en espace personnel.               | 400                       |
| `INVALID_CREDENTIALS` | Identifiant ou mot de passe incorrect ; mot de passe actuel incorrect.                                             | 400                       |
| `INVALID_TOKEN`       | Lien de réinitialisation ou de confirmation invalide ou expiré.                                                    | 400                       |
| `UNAUTHENTICATED`     | Pas de session (« Connexion requise. »).                                                                           | 401                       |
| `NOT_FOUND`           | Élément introuvable (« X introuvable. »).                                                                          | 404                       |
| `CONFLICT`            | Valeur unique déjà prise (libellé, identifiant, email, numéro…), ou état qui l'interdit (« Déjà en stock : rien à acheter. ») ; écriture arrêtée par la base parce qu’elle et une autre s’attendaient l’une l’autre (« Une autre modification passait en même temps : rien n’a été enregistré, réessayez. », `WRITE_CONFLICT_MESSAGE`, `isWriteConflict`, rendue par `sharedRefusal`). | 409                       |
| `TOO_MANY_REQUESTS`   | Limite de tentatives atteinte (« Trop de tentatives. Réessayez dans N min. », extension `retryAfter` en secondes). | 429                       |
| `SERVICE_UNAVAILABLE` | Service externe injoignable (cartographie, serveur mail…).                                                         | 503                       |
| `CONFIRMATION_REQUIRED` | Changement qui supprimerait des données sans confirmation : règle d'une série d'évènements ou d'une routine qui fait disparaître des occurrences ayant des commentaires, des temps, des listes à cocher commencées ou des liens entre routines et évènements (extension `lost` : `{ times, comments, checklists, links, shoppingLists }`) ; transformation d'une tâche en routine ou l'inverse (extension `lost` : `ConversionLoss`, toujours demandée). Le web demande la confirmation et renvoie avec `confirmLoss: true` (`confirm: true` pour une transformation). | —                         |
| `RULE_CHOICE_REQUIRED` | Déplacement d'une répétition le dernier jour du mois à un autre jour (« Celle-ci et les suivantes », « Toutes ») sans sa nouvelle règle (« Cette répétition tombe le dernier jour du mois : choisissez sa nouvelle règle pour la déplacer. », extension `movedRule` : `{ rule, start }`, la règle proposée et le jour d'où elle se montre). Le web demande la règle dans un formulaire et renvoie avec `movedRule`. | —                         |
| `STALE_PAGE`          | Écriture venue d'une page construite avant la version déployée (« Cette page date d’avant une mise à jour : rechargez-la. », voir [Page d'une ancienne version](#page-dune-ancienne-version)). | 409                       |

Le web ajoute deux erreurs à lui, sans réponse utile de l’API : serveur injoignable (« Le serveur est injoignable. », `NETWORK_ERROR`) et opération sans fichier restée sans réponse 2 minutes (`TIMEOUT` : une lecture « Le serveur ne répond pas : réessayez. », une modification « Le serveur ne répond pas : la modification a peut-être été enregistrée, vérifiez. », l’écran relu sur le serveur plutôt que remis comme avant ; un enregistrement n’attend jamais sans fin ; un envoi de fichiers et les opérations longues, `executeLong`, n’ont pas de limite). Voir [API web](../../web/api.md).

## Page d'une ancienne version

Une page ouverte avant une mise à jour garde son code : elle peut ne plus lire les données telles qu'elles sont rangées depuis (une migration) et les renverrait fausses ou vides à l'enregistrement. Toute écriture d'une page d'une autre version que celle déployée est donc refusée, pour tous les domaines, au même endroit.

- Chaque build du web a sa version (l'instant du build). Ses pages l'envoient dans l'en-tête `x-ordo-version` (`PAGE_VERSION_HEADER`) de chaque requête à l'API (`apiFetch`, voir [API web](../../web/api.md#api-fetchts)) ; le service worker envoie la sienne (`public/push-sw.js`).
- L'API connaît la version déployée avec elle : celle que la build du web écrit dans `apps/web/dist/version.json`, lue au démarrage (`deployedPageVersion`, `apps/api/src/page-version.ts`).
- Une écriture dont la version est absente ou différente est refusée : `STALE_PAGE` (`STALE_PAGE_CODE`), « Cette page date d’avant une mise à jour : rechargez-la. » (`STALE_PAGE_MESSAGE`). Une page d'avant l'envoi des versions n'envoie pas l'en-tête : refusée aussi.
- Écritures : les mutations GraphQL (`pageVersionPlugin`, refusées avant de s'exécuter) et les routes HTTP de toute méthode autre que GET et HEAD (`pageVersionRequired`, 409 ; les exports PDF envoyés en POST compris). Les lectures (requêtes GraphQL, GET, HEAD) restent permises, comme la connexion et la déconnexion (`login`, `logout` : elles ne changent aucune donnée, une page ancienne peut toujours se déconnecter).
- Rien n'est vérifié en développement, ni quand l'API ne connaît pas de version (pas de `version.json` : un avertissement au démarrage).
- Les tâches de fond (planificateurs) ne passent pas par une requête : non concernées.
- Écran : voir [toasts web](../../web/components/feedback.md#toasts-notifytsx) (`notifyFailure`, `formFailureMessage`).

## Erreurs rattachées à un champ

L'extension `fields` porte un message par chemin de champ (`« label »`, `« lines.0.categoryId »`), à montrer sous le champ concerné ; une erreur sans `fields` n'est rattachée à aucun champ. Écran : voir [Règles d’expérience utilisateur](../../ux.md#jamais-bloqué).

- `parseInput(schema, input)` : valide une entrée avec un schéma zod partagé ; en cas d'échec, `BAD_USER_INPUT` « Certains champs sont invalides. » avec le premier message de chaque champ (chemins joints par « . »).
- `parseField(field, schema, value)` : même chose pour un seul champ.
- `checkedPatch(schema, stored, changes)` (`apps/api/src/services/core/patch.ts`) : patch d'un élément enregistré champ par champ : ses valeurs enregistrées avec les champs donnés (`undefined` : inchangé, `null` : vidé), vérifiées par le schéma de l'élément entier (`parseInput` : une règle entre champs compte, un champ seul passe par les mêmes contrôles que l'élément entier, son erreur sous lui) ; rend l'élément patché (`values`) et les valeurs des seuls champs donnés (`given`), seules écrites. Une valeur enregistrée qui ne respecte plus les règles bloque donc l'enregistrement d'un autre champ, son erreur sous elle. Utilisé par les jalons, les sprints, les comptes, moyens de paiement, tiers et budgets de la trésorerie, les relations, les documents importés, le catalogue, les coordonnées, services et contacts des clients, le profil de la société et les ressources de projet.
- `patchGives(changes, fields)` (même fichier) : un patch donne l'un de ces champs (`null` compte comme donné, même pour une liste où il veut dire « inchangé » : la vérification est faite, sans effet) : ce qu'un enregistrement ne revérifie et ne réécrit que quand le patch le touche (liens d'une tâche relus et réécrits, projet et éléments d'un temps vérifiés et réécrits).
- `givenColumns(data, changes, together?)` (même fichier) : colonnes d'un élément enregistré depuis un patch : celles des seuls champs donnés (un champ calculé d'autres, absent du patch, laissé de côté), celles d'un groupe écrit ensemble (`together` : une valeur et son type) toutes dès que l'un est donné. Utilisé par les mouvements, devis et factures, documents importés, catalogue, coordonnées et services des clients, le profil de la société, les produits et éléments d'achat, les livraisons, les listes, les boîtes mail et la liaison GitHub.
- `idsChanged(before, after)` (`apps/api/src/services/core/relations.ts`) : une liste d'ids change, dans n'importe quel ordre (les catégories d'une ligne, les lignes qu'elle lie) : ce qu'un enregistrement n'écrit de nouveau qu'alors (`lineChanges` de la trésorerie, liens des routines, valeurs des règles d'automatisation) ; la comparaison écrite à la main de deux ensembles (`a.size !== b.size`) est interdite par eslint (`apps/api/eslint.config.js`).
- `patchOf(input, emptied)` (`apps/api/src/graphql/patch-input.ts`, type `PatchOf`) : les changements d'une entrée GraphQL de patch (tous champs facultatifs) tels qu'un service les lit : un champ omis reste `undefined` (inchangé) ; `null` vide les champs qui peuvent l'être (`emptied`) et laisse les autres inchangés (un libellé, une date, un montant requis). Utilisé par les patchs des finances, des achats, des listes, du stock, des lieux, des mails, des graphiques, de la sonnerie et de la liaison GitHub.
- `PRODUCT_EMPTIED`, `productIdsPatch(changes)` (`apps/api/src/graphql/product-inputs.ts`) : les champs d'un produit ou d'un élément d'achat qu'un `null` vide, et ses ids donnés vides (`''`) lus comme aucun (`null`), comme dans une entrée entière. Utilisés par `updateShoppingProduct` et `updateShoppingItem`.
- `fieldError(field, message, fieldMessage?)` : `BAD_USER_INPUT` attaché à un champ (message sous le champ éventuellement plus court).
- `notFound(what, field?)` : « X introuvable. » ; avec `field`, en `BAD_USER_INPUT` sous ce champ (valeur choisie dans un formulaire qui n'existe plus), sinon `NOT_FOUND`.
- `orNotFound(query, what, field?)` : résultat d'une requête ou `notFound`.
- `allChecked(checks)` (`apps/api/src/services/core/lookup.ts`) : vérifications indépendantes d'un enregistrement lancées ensemble (une attente pour toutes, au lieu d'une chacune) ; le refus renvoyé est celui de la première dans l'ordre donné, comme si elles avaient tourné l'une après l'autre (utilisé par la vérification d'une routine).
- `rethrowUnique(error, message, field = 'label')` : une violation d'unicité Prisma (`P2002`, détectée par `isUniqueConflict`) devient `CONFLICT` avec le message sur le champ ; toute autre erreur est relancée.

## Messages

- Écrits en français, phrase complète terminée par un point, guillemets « » autour des noms cités.
- Messages communs (voir [core](../../shared/cross-cutting/core.md)) : « Le libellé est requis. », « Le nom est requis. », « N caractères maximum. », « La fin doit suivre le début. », « Couleur invalide (format #rrggbb). », « Date invalide. », « Lien invalide (http ou https). ».
- Archivé : un seul message, « Élément archivé : restaurez-le pour le modifier. » (voir [Archivage](archiving.md)). Exception : un élément archivé d’un **autre espace**, qui ne se modifie ni ne se restaure d’ici (« restaurez-le » ne s’applique pas) : s’abonner à un calendrier archivé, « Ce calendrier est archivé. », à un type de créneau archivé, « Ce type est archivé. » (`refuseForeignArchived`, `FOREIGN_ARCHIVED_MESSAGES`, `apps/api/src/services/core/archive.ts`).
- Doublon : « Un statut porte déjà ce libellé. », etc. (voir [Nommage](naming.md)).
- Espace personnel : « Indisponible dans un espace personnel (X). » (voir [Espaces et accès](workspaces-and-access.md)).
- Temps passé : « Le début ne peut pas être dans le futur. » (`TIME_START_IN_FUTURE`), « Un temps ne peut pas finir dans le futur. » (`TIME_END_IN_FUTURE`), sous le début ou la durée (voir [Temps passé](../activities/time.md#temps-saisi-à-la-main)).
- Cartographie : « Le service de cartographie ne répond pas. », « Le service de cartographie a répondu N. », « Aucun itinéraire trouvé entre ces deux points. » (`apps/api/src/services/core/geo.ts`).

## Utilitaires

- `done(work)` : résultat `true` d'une mutation booléenne une fois le travail fini.
- `reloaded(model, query, saved)` (`apps/api/src/graphql/reload.ts`) : l’élément enregistré relu avec les champs que la requête demande ; une mutation qui crée ou modifie un élément le rend ainsi, tel qu’enregistré (`t.prismaField`) : le web lit l’objet rendu (une copie s’ouvre sur lui, un formulaire de création se ferme sur son identifiant). Le service rend l’élément enregistré (un lot de stock fusionné dans un autre : celui-ci). Une mutation `set*` qui change un état ou un réglage (archivage, acheté…) rend `true` ; les créations de l’agenda rendent l’évènement enregistré (`CalendarEvent` : ses champs de dates ; l’agenda lit ses occurrences). Une entrée en stock rend le lot où la quantité est allée (aucun sans quantité ou à 0). Une garde eslint refuse une mutation `create…`, `duplicate…`, `import…`, `update…`, `rename…`, `convert…`, `save…` ou `add…` qui rend un identifiant ou `true` (sauf un lien entre deux éléments et les listes mises dans une liste à cocher : `addTaskBlock`, `addTaskRelation`, `addListToChecklist`). La bibliothèque est à part : [Redondances du code](../../code-redundancies.md#petits-doublons).
- `reloadedAll(model, query, saved)` (`apps/api/src/graphql/reload.ts`) : les éléments créés ou changés par une même mutation (des fichiers joints à un projet ou à un document, les factures émises d’une facture récurrente, les mouvements pointés), ou lus par une requête dont le service donne l’ordre (membres de l’équipe, factures à relancer), relus avec les champs que la requête demande, dans l’ordre donné (`inOrderOf` ; le service rend les éléments ou leurs identifiants ; leur `id` toujours lu pour garder cet ordre). Une garde eslint refuse un élément relu à la main par `findUniqueOrThrow({ ...query, where: { id } })` ou par `findMany({ ...query, where: { id: { in: ids } } })` sans ordre (`reloaded`, `reloadedAll`).
- `sharedRefusal(error)` : une `UserError` d'un calcul partagé devient `BAD_USER_INPUT` avec son message (un `RuleChoiceRequired`, `RULE_CHOICE_REQUIRED` avec l'extension `movedRule`) ; toute autre erreur est rendue telle quelle (voir [Erreurs des calculs partagés](#erreurs-des-calculs-partagés)).
- `rethrowTimeout(error, message)` : une transaction (`inTransaction`) qui a dépassé son délai (60 s, sauf délai donné) ou n'a pas pu commencer dans les 10 s (Prisma `P2028` d'une transaction expirée ou non commencée à temps, détectée par `isTransactionTimeout` ; tout est annulé) devient `BAD_USER_INPUT` avec le message donné ; toute autre erreur est relancée. Ainsi l'annulation d'un transfert : « L’annulation a pris trop de temps : rien n’a été changé. Réessayez avec moins de tâches. » (voir [Tâches](../activities/tasks.md#transfert-vers-un-autre-projet)) ; la suppression de tâches : « La suppression a pris trop de temps : rien n’a été supprimé. Réessayez avec moins de tâches. » (voir [Tâches](../activities/tasks.md#suppression)) ; celle de routines : « La suppression a pris trop de temps : rien n’a été supprimé. Réessayez avec moins de routines. » (voir [Routines](../activities/routines.md)).
- `IMPORT_TIMEOUT_REFUSAL` : « L’import a pris trop de temps : rien n’a été importé. », le refus d'un import trop long (tâches, relevés bancaires), passé à `rethrowTimeout`.
- `errorMessage(error)` : texte d'une erreur quelconque (journaux, erreurs stockées comme `lastSyncError` GitHub).
- `userErrorMessage(error, fallback, context)` : message d'une `GraphQLError` (écrit pour l'utilisateur), sinon le message de secours, l'erreur étant journalisée. Utilisé pour les messages rendus à part de la requête ou gardés : une règle d'automatisation des tâches, une relance groupée, l'échec d'un envoi programmé (« Envoi impossible. », gardé sur l'envoi, voir [Tâches de fond](background-jobs.md#envois-programmés-schedulemailsending)).
- `unauthenticated()`, `tooManyRequests(retryAfter)` : erreurs prêtes à l'emploi.

## Scalaires et validation GraphQL

`apps/api/src/graphql/builder.ts` :

- `Date` : jour `YYYY-MM-DD` existant, sinon « Date must be YYYY-MM-DD. » (erreur de validation GraphQL, en anglais, non destinée à l'utilisateur).
- `DateTime` : instant ISO 8601, sinon « Invalid DateTime. ».
- `JSON` : valeur libre, validée par le résolveur qui la reçoit (schémas partagés).
- `File` : fichier envoyé en requête multipart, entrée seulement.

## Routes de fichiers

`apps/api/src/routes/http.ts` :

- `requireSession` : 401 sans session.
- `sessionRequired` : le même contrôle en middleware, placé avant la lecture du corps d'une requête (exports, envoi de fichiers) : un corps anonyme n'est jamais lu.
- `sendServiceError(res, error, context)` : une `GraphQLError` est renvoyée avec le statut de son code (tableau ci-dessus), en JSON `{ error, code }` (message et code) ou son message en texte si une page est demandée (lien, cadre d'aperçu) ; toute autre erreur est journalisée et renvoyée en 500 sans détail.
- `pageVersionRequired(current, graphqlEndpoint)` : refus des écritures d'une page d'une autre version (voir [Page d'une ancienne version](#page-dune-ancienne-version)), avant toutes les routes de `/api`.
- `downloadRoute(produce, context)` : route de téléchargement avec ces deux règles ; messages de journal : « PDF impossible. », « Archive impossible. », « Export PDF impossible. », « Export ICS impossible. », « Relevé impossible. », « Pièce jointe impossible. », « Icône impossible. », « Pièce jointe de mail impossible. ».
- Pièce jointe de mail mal désignée : « Pièce jointe mal désignée. » (`apps/api/src/routes/mail.ts`).

## Erreurs des calculs partagés

Une fonction partagée qui refuse avec un message destiné à l'utilisateur lève une `UserError` (`packages/shared/src/core/rules.ts`), jamais une `Error` simple (règle du lint de `packages/shared`). Ex. `changedScheduleSlot` : « Ce jour est en dehors de la période du créneau. », « La fin doit suivre le début. » (voir [calendar](../../shared/activities/calendar.md)) ; `shiftedRoutinePiece`, `cutRoutineBefore`, `weekdayMovedCase` : « Ce déplacement ne peut pas garder exactement les occurrences de la routine (trop d’exceptions, ou trop d’occurrences) : choisissez « Cette occurrence » pour la déplacer seule, ou simplifiez sa répétition. » (`INEXACT_MOVE_REFUSAL`, voir [Règles des routines](../activities/routines.md)).

- L'API la transforme en une seule fois pour tous ses appelants (`sharedRefusal`, `apps/api/src/graphql/errors.ts`) : en `BAD_USER_INPUT` avec son message (le refus d'une répétition le dernier jour du mois déplacée sans sa nouvelle règle, `RuleChoiceRequired`, en `RULE_CHOICE_REQUIRED` avec la règle proposée), dans les réponses GraphQL (`maskError` de Yoga, `apps/api/src/index.ts`) comme dans les routes de fichiers (`sendServiceError`, 400). Un service n'a donc pas à l'attraper.
