# Tâches de fond

Tâches lancées par l'API à intervalles réguliers, tâches périodiques du navigateur, et conditions de leur exécution sur l'hébergement. Sources : `apps/api/src/index.ts`, `apps/api/src/services/workspaces/workspaces.ts` (`schedulePerWorkspace`, `forEachWorkspace`), `apps/api/src/services/tasks/time-entries.ts` (`scheduleTimerCap`), `apps/api/src/services/mail/scheduled.ts`, `apps/api/src/services/mail/linked.ts`, `apps/api/src/services/github/sync.ts`, `apps/api/src/services/github/comment-deletions.ts`, `apps/api/src/services/tasks/outside-rings.ts`, `docs/deployment.md`.

Voir aussi : [Espaces et accès](workspaces-and-access.md), [Mail](../resources/mail.md), [Comptabilité](../finances/accounting.md), [GitHub](github.md), [Alarmes](../activities/alarms.md).

## Mécanique commune

- Les tâches sont démarrées au lancement de l'API (`apps/api/src/index.ts`), par `scheduleJob(label, job, { delay, interval })` : une première exécution `delay` ms après le démarrage, puis toutes les `interval` ms (minuteries Node, pas de cron) ; une exécution encore en cours quand la suivante est due la fait sauter (deux passages ne se chevauchent pas). `schedulePerWorkspace(label, job, { delay, interval })` la lance dans chaque espace.
- Chaque exécution parcourt les espaces dans l'ordre du sélecteur et lance la tâche **dans** chaque espace (`runInWorkspace`) : les données lues et écrites sont celles de cet espace.
- Une erreur dans un espace est journalisée (« Workspace « X » : … ») et n'arrête pas les autres ; un échec global est journalisé (« Envois programmés en échec. »…) et l'exécution suivante a lieu quand même.
- Rien n'est persisté sur l'état des minuteries : un redémarrage relance tout ; les tâches rattrapent ce qui est dû (dates passées, curseurs).

## Tâches de l'API

| Tâche                                     | Libellé du journal          | Premier passage | Intervalle | Espaces |
| ----------------------------------------- | --------------------------- | --------------- | ---------- | ------- |
| Envois programmés de mails                | « Envois programmés »       | 10 s            | 30 s       | tous    |
| Suivi des conversations liées aux projets | « Suivi des conversations » | 30 s            | 5 min      | tous    |
| Synchronisation GitHub                    | « Synchronisation GitHub »  | 30 s            | 10 min     | tous    |
| Sonneries hors de l'app (notifications push) | « Sonneries hors de l’app » | 15 s          | 30 s       | tous, pour chaque utilisateur qui l'a choisi |
| Arrêt des chronos de 24 heures            | « Chronos de plus de 24 heures » | 25 s       | 5 min      | tous    |

### Envois programmés (`scheduleMailSending`)

- Fait partir les envois programmés en attente (`PENDING`) dont l'heure est passée, les plus anciens d'abord, un par un ; un échec d'envoi est journalisé (« Envoi programmé en échec. ») et n'arrête pas les autres.
- Les mails d'une boîte archivée attendent sa restauration.
- Un échec garde son message sur l'envoi (`FAILED`, affiché dans « Envois programmés ») : celui écrit pour l'utilisateur (« Envoi impossible (…). » du serveur SMTP, « Élément archivé… » de la boîte), sinon « Envoi impossible. » (l'erreur journalisée, jamais montrée).
- Une fois le mail parti (SMTP), rien n'est plus un échec : la copie dans « Envoyés » ou dans les projets qui échoue est journalisée (« Copie dans les projets impossible. ») et l'envoi passe en `SENT`, pour ne jamais être renvoyé ; si l'écriture de `SENT` échoue, elle est journalisée (« Envoi programmé parti, statut non enregistré. ») et l'envoi reste « en cours d'envoi », passé en échec au démarrage suivant (ci-dessous), jamais renvoyé automatiquement.
- Au démarrage, un mail resté « en cours d'envoi » (`SENDING`, interrompu par un redémarrage) passe en échec (`FAILED`) avec le message « Envoi interrompu (redémarrage) : vérifiez s’il est parti avant de le renvoyer. » : il peut être renvoyé à la main, jamais envoyé deux fois automatiquement.

### Suivi des conversations (`scheduleConversationFollowUp`)

- Pour chaque boîte non archivée, lit les nouveaux messages des boîtes de réception et du dossier « Envoyés » (trouvé par son drapeau `\Sent` ou son nom usuel) depuis le dernier passage (curseur `MailFolderCursor` par boîte et dossier, avec `uidValidity`).
- Un message qui répond (en-têtes `In-Reply-To` / `References`) à une conversation liée à un projet est copié dans ce projet (jamais en double), même archivé (voir [Archivage](archiving.md)) ; un message ne rejoint pas un projet auquel il appartient déjà lui-même.
- Premier passage ou dossier reconstruit : seuls les 200 derniers messages sont examinés.
- Une boîte injoignable est ignorée pour ce passage (« Suivi des conversations : boîte X ignorée. ») ; deux passages ne se chevauchent pas.

### Synchronisation GitHub (`scheduleGithubSync`)

- Dans chaque espace qui a une connexion GitHub, supprime d’abord sur GitHub les commentaires supprimés dans Ordo qui y sont encore (`deletePendingGithubComments`, une fois par passage et par espace, les synchronisations des liens ne le refont pas : un échec reste sur sa ligne, `GithubPendingCommentDeletion.attempts` et `lastError`, essayé de nouveau à chaque passage sans jamais être abandonné, journalisé à son premier échec et quand son message change), puis synchronise chaque lien de projet activé ; un échec est journalisé et gardé sur le lien (`lastSyncError`, `lastSyncAt`), le résumé du dernier passage aussi (`lastSyncSummary`). Une synchronisation déjà en cours pour un projet est refusée (« Une synchronisation de ce projet est déjà en cours. ») : le passage suivant la reprendra. Détails : [GitHub](github.md).

### Sonneries hors de l'app (`scheduleOutsideRings`)

- Sans clés VAPID, ou sans utilisateur qui a « Sonner hors de l'app » et un appareil, ne fait rien.
- Sinon, cherche dans tous les espaces (`forEachWorkspace`) les rappels, alarmes et paliers de chrono dus, et les fins de minuteurs de chaque utilisateur ; envoie ce qui est dû depuis 30 secondes à 6 heures et qu'aucun onglet n'a sonné, puis renvoie les sonneries dont la répétition est due. Rattrapage au réveil : ce qui est devenu dû pendant le sommeil du serveur (6 heures au plus). Détails : [Alarmes, hors de l'app](../activities/alarms.md#hors-de-lapp-notifications-push).

### Arrêt des chronos de 24 heures (`scheduleTimerCap`)

- Dans chaque espace, arrête les chronos qui ont tourné 24 heures, pauses déduites (`capRunningTimers`) : fin au moment où ils les ont atteintes, durée 24 heures, la durée maximale d’un temps. Rattrapage au réveil : un chrono passé les 24 heures pendant le sommeil du serveur est arrêté au passage suivant, avec la même fin. Aussi fait avant chaque lecture des temps, chaque pause ou reprise et les alarmes de chrono de « Sonneries hors de l’app » : aucun n’est vu en cours au-delà de ses 24 heures. Détails : [Temps](../activities/time.md#arrêt-après-24-heures).

### Autres travaux en arrière-plan

- Mails d'avis du compte (mot de passe modifié, email modifié, lien de réinitialisation) : envoyés sans bloquer la réponse, échec journalisé (voir [Espaces et accès](workspaces-and-access.md)).
- Purge des sessions expirées : à chaque connexion (pas de minuterie).
- Connexions IMAP : fermées après 5 minutes d'inactivité (`IDLE_MS`, `apps/api/src/services/mail/imap.ts`).
- Les **relances** d'impayés ne sont pas automatiques dans le code actuel : elles s'envoient à la main (`sendRemindersSchema`) .
- Les **factures récurrentes** ne sont jamais émises automatiquement : une facture à émettre l'est à la main, en brouillon (voir [Comptabilité](../finances/accounting.md#factures-récurrentes)).

## Tâches périodiques du navigateur

Elles ne tournent que lorsque l'application est ouverte :

| Composant                                                                                 | Rôle                                                                                      | Intervalle                                               |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `AlarmCenter` (`apps/web/src/features/alarms/components/AlarmCenter.tsx`)                 | Recharge les alarmes (`useAlarms`, onglet en arrière-plan compris) et les chronos en cours (`useRunningTimers`, chaque minute) ; vérifie celles qui doivent sonner, et les rappels des tâches, routines, évènements, éphémérides et anniversaires (app fermée : la tâche « Sonneries hors de l'app » de l'API) | 5 min ; 15 s                                             |
| `ElsewhereNotifier` (`apps/web/src/features/workspaces/components/ElsewhereNotifier.tsx`) | Notifications des autres espaces : toujours leurs alarmes et les rappels de leurs tâches, routines et évènements (des 8 prochains jours), leurs nouveaux mails s'ils l'ont choisi | rechargements périodiques (1 min, 5 min) ; vérification toutes les 15 s |
| `MailWatcher` (`apps/web/src/features/mail/components/MailWatcher.tsx`)                   | Nouveaux mails                                                                            | 10 min (`MAIL_CHECK_MS`), et sur demande                 |
| `UpdatePrompt` (`apps/web/src/app/UpdatePrompt.tsx`)                                      | Nouvelle version de l'application (service worker)                                        | 1 h                                                      |

## Hébergement : garder l'app éveillée

Sur o2switch, Passenger endort l'application sans visite : les minuteries s'arrêtent alors (envois programmés, synchronisation GitHub, suivi des conversations, sonneries hors de l'app, arrêt des chronos de 24 heures). Une tâche cron cPanel appelle le site toutes les 5 minutes en production pour la garder éveillée (voir `docs/deployment.md`, « Garder l'app éveillée ») :

```text
*/5 * * * * curl -fsS https://<nom-de-domaine>/ > /dev/null
```

Au réveil, les tâches rattrapent ce qui est dû (premier passage 10 à 30 s après le démarrage).
