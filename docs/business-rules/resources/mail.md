# Règles métier des mails

Règles appliquées par l’API aux mails : boîtes, connexion IMAP/SMTP, dossiers, drapeaux, état « traité », recherches, rédaction, brouillons, envois programmés, liaison aux projets et pièces jointes. Sources : `apps/api/src/services/mail/**`, `apps/api/src/graphql/modules/mail.ts`, `apps/api/src/routes/mail.ts`, `packages/shared/src/mail/mail.ts`, et le schéma Prisma (`apps/api/prisma/schema.prisma`).

Voir aussi [Mails (fonctionnalités)](../../features/resources/mail.md), [Archivage](../cross-cutting/archiving.md), [Fichiers et pièces jointes](../cross-cutting/files-and-attachments.md), [Tâches de fond](../cross-cutting/background-jobs.md), [Erreurs](../cross-cutting/errors.md).

## Modèle de données

| Modèle             | Rôle                                                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `MailAccount`      | Boîte : libellé, adresse, nom d’expéditeur, serveurs IMAP/SMTP, mots de passe chiffrés, `saveSent`, signature, position, `archivedAt`. |
| `MailMessage`      | Copie d’un mail lié à un projet (exposée en GraphQL sous le nom `LinkedMail`), avec ses pièces jointes (`Attachment`).            |
| `MailLabel`        | Drapeau : libellé, couleur, image, position, `archivedAt`. Unique par espace (`@@unique([workspaceId, label])`).                       |
| `MailSearch`       | Dossier de recherche : libellé, critères (JSON), projet (`projectId`, clé étrangère), position.                                        |
| `MailMark`         | Drapeaux et état « traité » d’un mail gardés dans Ordo (serveurs sans mots-clés), clé `(accountId, messageId)` ; ses drapeaux dans `MailMarkLabel` (clés étrangères vers la marque et le drapeau). |
| `ScheduledMail`    | Envoi programmé : message construit (`raw`, `copy`), destinataires, références, projet (clé étrangère), statut, erreur. |
| `MailFolderCursor` | Point de reprise du suivi des conversations par dossier : `uidValidity`, `lastUid`.                                                    |

Tout est rangé par espace (`workspaceId`) : chaque espace a ses boîtes, drapeaux, recherches et envois. Les mails eux-mêmes ne sont pas stockés : ils sont lus en direct sur le serveur.

Cascades à la suppression (Prisma) :

- Boîte supprimée : ses `MailMark`, `ScheduledMail` et `MailFolderCursor` sont supprimés ; ses copies `MailMessage` sont **gardées** (`accountId` passe à null).
- Projet supprimé : ses copies `MailMessage` sont supprimées (et leurs pièces jointes) ; ses envois programmés partent quand même, sans projet (`projectId` passe à null) ; ses dossiers de recherche sont supprimés avec lui (`onDelete: Cascade`), comme avec un projet parent ou un client supprimés avec leurs projets.
- Espace supprimé : tout est supprimé.

## Boîtes mail

Source : `apps/api/src/services/mail/accounts.ts`, `secret.ts`, schéma `mailAccountFormSchema` (`packages/shared/src/mail/mail.ts`).

### Validation

| Champ                          | Règle                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| `label`                        | Requis, 250 caractères maximum (« Le libellé est requis. », « 250 caractères maximum. »). |
| `email`                        | Adresse valide (« Adresse email invalide. »).                                             |
| `displayName`                  | 250 caractères maximum ; vide enregistré à null.                                          |
| `imapHost`, `smtpHost`         | Requis, 255 caractères maximum (« Le serveur est requis. »).                              |
| `imapPort`, `smtpPort`         | Entier de 1 à 65 535 (« Port attendu. », « Port invalide. »).                             |
| `imapSecure`, `smtpSecure`     | Booléens.                                                                                 |
| `imapUser`, `smtpUser`         | Requis, 255 caractères maximum (« L’identifiant est requis. »).                           |
| `imapPassword`, `smtpPassword` | 1 000 caractères maximum ; requis à la création (« Le mot de passe est requis. »).        |
| `saveSent`                     | Booléen.                                                                                  |

- En modification, un mot de passe vide garde celui enregistré.
- **Mot de passe lié au serveur** : si l’hôte, le port, l’identifiant ou le chiffrement IMAP (resp. SMTP) change, le mot de passe correspondant doit être ressaisi, sinon erreur sur le champ : « Saisissez à nouveau le mot de passe : le serveur, le port, l’identifiant ou le chiffrement a changé. ». But : ne jamais envoyer un mot de passe enregistré à un autre serveur. La même règle s’applique au test de connexion d’une boîte existante (`passwordsToRetype`, partagé avec le web ; écran : voir [Paramètres des mails](../../features/resources/mail.md#paramètres-des-mails)).
- Les mots de passe ne sont jamais renvoyés par l’API (`MailAccount` ne les expose pas).

### Chiffrement des mots de passe

- AES-256-GCM avec la clé `MAIL_ENCRYPTION_KEY` (base64, 32 octets) du `.env` de l’API ; valeur stockée « iv.tag.data » en base64.
- Clé absente : « MAIL_ENCRYPTION_KEY manque dans le .env de l’API (générez-la avec « openssl rand -base64 32 »). ».
- Secret chiffré avec une autre clé : « Secret enregistré illisible : la clé MAIL_ENCRYPTION_KEY n’est plus celle qui l’a chiffré. Saisissez-le à nouveau. ».

### Actions

- `testMailAccount` : valide les réglages, se connecte en IMAP puis vérifie le SMTP. Erreurs : « Connexion IMAP refusée : identifiant ou mot de passe incorrect. », « Serveur IMAP injoignable ou en erreur (…). », « Connexion SMTP impossible (…). ».
- `createMailAccount` : ajoute la boîte en fin de liste (position suivante).
- `updateMailAccount` : les réglages changés seulement (`MailAccountPatch`), vérifiés comme la boîte entière (un serveur changé demande son mot de passe, `passwordsToRetype`) ; seules leurs colonnes écrites (un mot de passe vide garde celui enregistré) ; refusé sur une boîte archivée ; un réglage de la connexion changé ferme la connexion IMAP en cache ; rend la boîte.
- `setMailSignature` : refusé sur une boîte archivée ; 100 000 caractères maximum (« Signature trop longue. ») ; HTML nettoyé (voir [Nettoyage HTML](#nettoyage-du-html)) ; vide retire la signature.
- `deleteMailAccount` : retire la boîte d’Ordo (le serveur n’est pas touché) ; ferme la connexion ; copies liées aux projets gardées.
- `moveMailAccount` : réordonne (refusé sur une boîte archivée), voir [Ordre](../cross-cutting/ordering.md).
- Archivage par la mutation générique (type `MAIL_ACCOUNT`).

### Boîte archivée

Lecture seule, et plus utilisée :

- refusée (« Élément archivé : restaurez-le pour le modifier. ») pour : modifier, signature, déplacer dans la liste, envoyer, programmer, enregistrer ou supprimer un brouillon, marquer lu / non lu, poser drapeaux ou état « traité », spam, déplacer des mails, supprimer des mails ou les remettre de la corbeille, créer / renommer / déplacer / supprimer des dossiers, annuler un envoi programmé ;
- exclue des compteurs (`todoMailCount`, `unreadMailCount`), du suivi des conversations, des recherches « toutes les boîtes » (elle n’est cherchée que si elle est nommée dans les critères) ; elle ne peut plus être nouvellement choisie dans un dossier de recherche ;
- ses envois programmés en attente ne partent pas tant qu’elle n’est pas restaurée ; un envoi forcé (« Envoyer maintenant ») échoue et passe en `FAILED`.

## Connexion IMAP

Source : `apps/api/src/services/mail/imap.ts`.

- Une connexion par boîte, ouverte à la demande et gardée 5 minutes d’inactivité ; les opérations d’une boîte passent l’une après l’autre, et celles qui arrivent pendant qu’elle s’ouvre l’attendent (une seule connexion ouverte). Une connexion qui ne s’ouvre pas donne sa propre erreur (mot de passe refusé, serveur injoignable, trop de connexions…), jamais « Connection not available ».
- Délais : 15 s pour la connexion et l’accueil du serveur (IMAP), puis 90 s de silence au plus (`socketTimeout`) ; SMTP (boîtes et mails de l’application, `SMTP_TIMEOUTS`) : 15 s pour la connexion et l’accueil, puis 60 s de silence au plus. Une requête qui parle au serveur mail finit donc toujours.
- Gardée sans opération, la connexion attend en IDLE, où Gmail ou iCloud ne disent rien : l’attente est relancée toutes les 60 s (`maxIdleTime`), avant les 90 s de silence qui la fermeraient.
- Une erreur ou une fermeture de la connexion la retire du cache ; la suivante est rouverte. Une connexion gardée que le serveur a fermée entre-temps (« Connection not available », `isConnectionGone`) est remplacée par une nouvelle, et l’opération refaite une fois sur elle (une connexion perdue ne ferme jamais celle ouverte après elle) ; perdue de nouveau, l’erreur « Serveur IMAP injoignable ou en erreur (…). ».
- Chaque opération sur un dossier le verrouille, puis le libère quoi qu’il arrive.
- La réception est le dossier `INBOX` (sans tenir compte de la casse) ; elle est nommée « Réception ».
- Un dossier `\Noselect` ou `\NonExistent` n’est pas listé.

## Dossiers

Sources : `apps/api/src/services/mail/reader.ts` (`listFolders`), `organize.ts`.

### Liste

- Ordre : la réception, puis Brouillons, Envoyés, Archives, Indésirables, Corbeille, puis les autres par chemin (ordre alphabétique français).
- Pour chaque dossier : chemin, nom, usage spécial, nombre de non-lus, profondeur, parent, et nombre « à traiter ».
- « À traiter » : mails sans le mot-clé « traité » (ou sans marque « traité » gardée dans Ordo) ; `null` pour Envoyés, Brouillons, Archives, Corbeille, Indésirables.

### Dossiers spéciaux

Trouvés par leur drapeau (RFC 6154), ou sinon par leur nom usuel :

| Usage     | Noms reconnus (insensibles à la casse)                                         |
| --------- | ------------------------------------------------------------------------------ |
| `\Drafts` | drafts, brouillons                                                             |
| `\Sent`   | sent, sent items, sent messages, envoyés, éléments envoyés, messages envoyés   |
| `\Trash`  | trash, deleted, deleted items, deleted messages, corbeille, éléments supprimés |
| `\Junk`   | junk, spam, courrier indésirable, indésirable(s)                               |

Brouillons (« Drafts ») et Indésirables (« Junk ») sont créés s’ils manquent, au besoin.

### Création, renommage, déplacement, suppression

- Libellé (`mailFolderNameSchema`, partagé par le web et l’API) : requis, 250 caractères maximum, sans `*`, `%`, `"` ni `\` (« Le libellé est requis. », « 250 caractères maximum. », « Caractères interdits : * % " \ ») ; il ne peut pas contenir le séparateur du serveur (« Le nom ne peut pas contenir « / ». » par exemple).
- Création : au premier niveau ou sous un parent (« Dossier parent » introuvable sinon).
- Renommage : reste sous son parent. Refusé sur la réception et les dossiers spéciaux : « Les dossiers spéciaux ne se renomment pas. ».
- Déplacement (avec ses sous-dossiers) : sous un autre dossier ou au premier niveau. Refusé sur les spéciaux (« Les dossiers spéciaux ne se déplacent pas. »), sous lui-même ou un de ses sous-dossiers (« Un élément ne peut pas être rangé sous lui-même ni sous l’un de ses sous-éléments. », `TREE_LOOP_MESSAGE`, le même que pour tout arbre), si un dossier du même nom existe à la destination (« Un dossier « X » existe déjà à cet endroit. »). Sans changement de parent : rien n’est fait.
- Suppression : supprime le dossier, ses sous-dossiers (les plus profonds d’abord) et **tous leurs mails**, définitivement, avec leurs commentaires (sauf ceux d’un mail dont un projet garde une copie). Refusée sur les spéciaux : « Les dossiers spéciaux ne se suppriment pas. ».
- Toutes ces actions renvoient le nouveau chemin (sauf la suppression).

## Lecture des mails

Source : `apps/api/src/services/mail/reader.ts`.

### Liste d’un dossier (`mailMessages`)

- 50 mails par page (`PAGE_SIZE`), pages à partir de 0 (une page négative vaut 0).
- Recherche texte : objet, expéditeur, destinataires ou corps (recherche IMAP du serveur).
- Filtres : non-lus seulement ; état `all` (défaut), `todo`, `done` (toute autre valeur vaut `all`).
- Tri (`mailSortBy`) : `date` (défaut, valeur inconnue = date), `correspondent`, `subject`, `size` ; descendant par défaut.
  - Par date : la date du mail, celle affichée (`mailTime`) : son en-tête Date (quand il a été envoyé), sinon la date où le serveur l’a reçu (INTERNALDATE). Pas l’ordre d’arrivée dans le dossier (UID) : un mail déplacé, copié ou importé y reçoit un nouvel UID. Entre deux mails de la même date, le plus grand UID d’abord ; l’ordre croissant est l’inverse exact.
  - Tous les mails retenus sont triés avant le découpage en pages : la page suivante continue la précédente. Pour cela, l’en-tête Date et la date de réception de chaque mail retenu du dossier sont lus (une requête légère, environ 100 octets par mail, refaite à chaque page et à chaque rafraîchissement, sans cache) ; les autres tris lisent l’enveloppe et la taille de chaque mail. Une recherche lit de même les dates de chaque mail correspondant de chaque dossier parcouru.
  - Par objet : sans les préfixes « Re: », « Fwd: », « Fw: », « Tr: » répétés.
  - Par correspondant : nom, sinon adresse du premier expéditeur.
  - Entre égaux : le plus récent d’abord (par date).
- Résumé d’un mail : UID, objet (« (sans objet) » si vide), expéditeurs, destinataires, date (en-tête Date, sinon date de réception ; la même que celle du tri), lu, marqué (`\Flagged`), pièces jointes (une partie `attachment` dans la structure), drapeaux, traité.

### Ouverture d’un mail (`mailMessage`)

- Télécharge et analyse le mail ; « Mail » introuvable sinon.
- **Le marque comme lu** (un échec est ignoré).
- Renvoie Message-ID, In-Reply-To, References (sans chevrons), objet, De, À, Cc, Reply-To, date, HTML nettoyé, texte, pièces jointes, drapeaux, traité, et `linkedProjectIds` (projets ayant une copie de ce Message-ID).
- Les images intégrées (`cid:`) pointent vers `/api/mail/:accountId/attachment?folder=…&uid=…&index=…`.
- Pièces jointes numérotées dans l’ordre ; sans nom : « sans-nom-N » ; `inline` quand c’est une image liée avec un Content-ID.

### Lu / non lu, suppression

- `setMailSeen` : ajoute ou retire `\Seen`.
- `deleteMails` : déplace dans la corbeille ; si les mails sont déjà dans la corbeille, ou si la boîte n’en a pas, ils sont **supprimés définitivement**. Les copies liées aux projets restent. Les commentaires d’un mail supprimé pour de bon partent avec lui (`forgetMailComments`), sauf si une copie du mail est liée à un projet (ils s’y montrent encore). Renvoie ce qui est mis à la corbeille, pour l’y retrouver (`TrashedMails`) : le nombre de mails (0 pour une suppression définitive), leurs nouveaux UID dans la corbeille avec son UIDVALIDITY quand le serveur les donne (extension UIDPLUS), et leurs Message-ID (ceux qui en ont un).
- `restoreMails` (boîte, dossier d’origine, et ce que `deleteMails` a rendu) : remet dans leur dossier les mails mis à la corbeille (une suppression annulée) et renvoie leur nombre. Ils sont retrouvés par leurs UID dans la corbeille quand elle a encore le même UIDVALIDITY (ceux qui n’y sont plus laissés de côté) ; sinon par leur Message-ID, à l’identique (la recherche IMAP d’un en-tête trouve aussi un Message-ID qui le contient : « 1@x.org » dans « 11@x.org »), et un seul mail par Message-ID, le dernier arrivé. Un mail sans Message-ID, sur un serveur sans UIDPLUS, ne peut pas être remis. Refusée sur une boîte archivée ; dossier disparu : « Dossier » introuvable ; boîte sans corbeille : « Corbeille » introuvable ; aucun mail retrouvé : 0.
- `mailDeletion` (boîte, dossier, mails) : ce que ferait la suppression, demandé juste avant : `forGood` (dans la corbeille, ou boîte sans corbeille) et `lostComments`, le nombre de commentaires qui partiraient avec eux (ceux des mails gardés par un projet restent ; 0 pour une mise à la corbeille).
- `mailFolderLostComments` (boîte, dossier) : le nombre de commentaires qui partiraient avec un dossier supprimé, ses sous-dossiers et leurs mails (même règle).

### Compteurs

- `unreadMailCount` : non-lus de la réception de chaque boîte non archivée.
- `todoMailCount` : somme des « à traiter » de tous les dossiers de chaque boîte non archivée (hors Envoyés, Brouillons, Archives, Indésirables, Corbeille).
- Une boîte injoignable compte pour 0.

## Drapeaux et état « traité »

Sources : `apps/api/src/services/mail/keywords.ts`, `organize.ts`.

### Stockage

- Quand le dossier accepte les mots-clés IMAP (PERMANENTFLAGS contient `\*`) :
  - état « traité » = mot-clé `$OrdoDone` ;
  - drapeau = mot-clé `$Ordo_<id du drapeau>` (lu sans tenir compte de la casse).
  - Les mails « à traiter » ou « traités » et ceux d’un drapeau (liste d’un dossier, nombre « à traiter » d’un dossier, dossiers de recherche) sont choisis d’après les mots-clés lus sur chaque mail, sans tenir compte de la casse, comme ils sont affichés (`uidsByKeywords`), jamais par une recherche IMAP sur un mot-clé : iCloud y rend des mails traités parmi ceux à traiter.
- Sinon : une ligne `MailMark` par `(boîte, Message-ID)` garde l’état, et une ligne `MailMarkLabel` par drapeau posé (`storedMarks`).
- Les drapeaux d’un mail sont rendus dans l’ordre des drapeaux (position, puis libellé : `labelOrder`, `inLabelOrder`), qu’ils viennent des mots-clés ou des marques gardées dans Ordo ; un mot-clé d’un drapeau supprimé vient en dernier. Les marques suivent le mail d’un dossier à l’autre (clé par Message-ID). Un mail sans Message-ID ne peut pas être marqué sur un tel serveur.

### `markMails`

- Ajoute / retire un drapeau (`labelId`, `on`, `true` par défaut), ou fixe l’état « traité » (`done`, `true` par défaut).
- Un drapeau archivé ne peut plus être posé (« Élément archivé… ») mais peut être retiré ; un drapeau inconnu : « Drapeau » introuvable.

### Drapeaux (`MailLabel`)

- Service de libellés commun (`createLabelService`) : libellé requis de 250 caractères maximum, couleur requise, unique dans l’espace (« Un drapeau porte déjà ce libellé. »), position en fin de liste, modification refusée s’il est archivé. Voir [Noms et libellés](../cross-cutting/naming.md).
- Suppression : le drapeau est retiré des marques gardées dans Ordo (par la base, cascade de `MailMarkLabel`) ; ses mots-clés restent sur les mails du serveur, inutilisés.

### Spam (`reportMailSpam`)

- Spam : mots-clés `$Junk` ajouté et `$NotJunk` retiré (indication pour le filtre du serveur, ignorée si refusée), puis déplacement dans le dossier des indésirables (créé « Junk » s’il manque).
- Pas spam : l’inverse, et retour dans la réception.
- Renvoie le dossier où sont maintenant les mails ; pas de déplacement s’ils y sont déjà.

### Déplacement (`moveMails`)

- Dans la même boîte uniquement ; sans effet si la cible est le dossier d’origine ou sans mail ; « Dossier » introuvable si la cible n’existe pas.

## Recherche et dossiers de recherche

Sources : `apps/api/src/services/mail/searches.ts`, `mailSearchCriteriaSchema` et `mailSearchSchema` (`packages/shared/src/mail/mail.ts`).

### Critères

| Critère                         | Règle                                                                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accountIds`                    | 50 au maximum ; vide = toutes les boîtes non archivées. Une boîte retirée d’Ordo en est retirée ([Filtres enregistrés](../cross-cutting/archiving.md#filtres-enregistrés)).                 |
| `scope`                         | `inbox` (réceptions), `all` (tous les dossiers sauf Corbeille, Indésirables, Brouillons, Envoyés), `folder`.                                      |
| `folder`                        | 500 caractères maximum ; avec `folder`, requis et une seule boîte : « Choisissez le dossier (d’une seule boîte). ».                               |
| `state`                         | `all`, `todo`, `done`.                                                                                                                            |
| `labelIds`                      | 50 au maximum ; un mail ayant **l’un** de ces drapeaux. Un drapeau supprimé en est retiré.                                                         |
| `unread`                        | Non-lus seulement.                                                                                                                                |
| `text`                          | 250 caractères maximum ; dans l’objet, l’expéditeur, les destinataires ou le corps.                                                               |
| `from`, `to`, `subject`, `body` | 250 caractères maximum chacun.                                                                                                                    |
| `since`, `until`                | Jours (YYYY-MM-DD) inclus ; la fin doit suivre le début (« La fin doit suivre le début. », sur `until`, voir [Dates](../cross-cutting/dates.md)). |
| `attachments`                   | Avec pièce jointe seulement.                                                                                                                      |
| `projectId`                     | Mails dont une copie est dans ce projet (100 caractères maximum) ; d’un dossier de recherche, gardé dans sa colonne `projectId`, hors du JSON.      |

Valeurs d’une nouvelle recherche (`EMPTY_MAIL_SEARCH`) : toutes les boîtes, réceptions, état « tous », rien d’autre.

### Exécution

- Chaque boîte retenue est lue ; une boîte injoignable est ignorée (avertissement dans le journal), sans faire échouer la recherche.
- Dans chaque dossier, seuls les **200 mails les plus récents** correspondant aux critères serveur sont retenus (sauf pour un projet : tous ses mails) ; triée du plus ancien au plus récent par date, une recherche retient au contraire les **200 plus anciens** (`searchKeepsOldest`) ; les mails d’un projet ne sont pas limités (écran : voir [Recherche](../../features/resources/mail.md#recherche) et [Onglet « Mails » d’un projet](../../features/resources/mail.md#onglet--mails--dun-projet)). Les autres tris (correspondant, objet) gardent les 200 plus récents. « Récent » se juge à la date du mail, comme dans la liste d’un dossier (en-tête Date, sinon date de réception), lue pour chaque mail correspondant du dossier.
- Sans mots-clés sur le serveur, l’état et les drapeaux sont filtrés avec les marques gardées dans Ordo (sur au plus les 1 000 premiers mails du dossier dans le même ordre : les plus récents, ou les plus anciens).
- « Avec pièce jointe » est filtré d’après la structure des mails retenus.
- Recherche d’un projet : seulement les boîtes ayant des copies du projet ; dossiers sauf Corbeille, Indésirables, Brouillons (**les Envoyés compris**) ; les mails sont retrouvés par leur en-tête Message-ID (25 par requête). Sans copie : résultat vide.
- Résultats de toutes les boîtes réunis, triés (date par défaut, descendant ; entre égaux, le plus récent d’abord), paginés par 50. Tri possible sur `date`, `correspondent`, `subject` (`mailSearchSortBy` : `size` ou valeur inconnue = date).
- Chaque résultat porte sa boîte, son dossier et le nom du dossier (« Réception » pour la réception).

### Dossiers de recherche (`MailSearch`)

- Libellé requis, 250 caractères maximum ; critères validés comme ci-dessus. Ses boîtes et ses drapeaux doivent exister dans l’espace (« Boîte mail » introuvable, « Drapeau » introuvable) et ne pas être archivés (« Élément archivé… ») ; en modification, ceux qu’il avait déjà restent acceptés, même archivés.
- Dossier créé depuis les mails d’un projet : il garde `projectId` et ne montre que les mails de ce projet. À la création, le projet doit exister dans l’espace (« Projet » introuvable) et ne pas être archivé (« Élément archivé… », erreur sans champ ; écran : voir [Onglet « Mails » d’un projet](../../features/resources/mail.md#onglet--mails--dun-projet)) ; en modification, le projet qu’il avait reste accepté, même archivé ; un projet nouvellement choisi est vérifié comme à la création. Le projet est une clé étrangère : le dossier est supprimé avec son projet (la confirmation de suppression du projet le compte).
- Créé en fin de liste ; modification ou suppression d’un dossier inconnu : « Dossier de recherche » introuvable.
- Modification (`updateMailSearch`) : les champs changés seulement (`MailSearchPatch`), vérifiés comme le dossier entier ; le libellé, le projet et les autres critères (une colonne, réécrite entière quand l’un change) ne sont écrits que donnés ; rend le dossier.
- Rien n’est créé sur le serveur ; la suppression ne touche aucun mail.
- Critères stockés illisibles : la recherche vaut « réceptions, à traiter » (son projet gardé).
- `mailSearchResults` : exécute les critères d’un dossier (tri par date descendant) ; `mailAdvancedSearch` : exécute des critères non enregistrés, avec tri.

## Rédaction et envoi

Sources : `apps/api/src/services/mail/compose.ts`, `sender.ts`.

### Construction du message (`buildMessage`)

- Destinataires (`to`, `cc`, `bcc`) : adresses valides, 100 au maximum par champ (« Adresse email invalide. », « 100 destinataires maximum. »). Pour un brouillon : textes libres de 320 caractères maximum, 100 au maximum.
- Objet : 998 caractères maximum (« Objet trop long. »).
- Envoi (pas brouillon) : au moins un destinataire au total, sinon « Ajoutez au moins un destinataire. » (champ `to`).
- Fichiers : fichiers envoyés, plus ceux repris d’un autre mail (`attachmentsFrom` : les numéros donnés, ou à défaut tous ceux qui ne sont pas des images liées). Sans nom : « sans-nom ». Total limité à **20 Mo** : « Pièces jointes trop lourdes (20 Mo au total maximum). ».
- HTML nettoyé, puis les images d’Ordo (`/api/attachments/…` envoyées dans l’éditeur ou la signature, `/api/mail/…/attachment` citées d’un mail lu) sont intégrées au message comme pièces jointes `cid:` (les destinataires ne peuvent pas les atteindre). Une image introuvable est laissée de côté.
- Version texte générée depuis le HTML (lignes de 100 caractères).
- Message-ID `<uuid@domaine de l’adresse>` ; expéditeur « Nom d’expéditeur \<adresse\> » ; In-Reply-To et References (les références reçues plus le mail répondu, sans doublon).
- Deux versions : `raw` sans en-tête Bcc (envoyée) et `copy` avec Bcc (gardée : Envoyés, brouillons, projets).

### Envoi (`sendMail`)

1. Boîte active requise ; projet d’origine actif s’il est donné (« Élément archivé… » sur `projectId` sinon).
2. Envoi SMTP de `raw` à tous les destinataires (À, Cc, Cci). Échec : « Envoi impossible (…). ».
3. À partir d’ici, le mail est parti : les échecs suivants ne sont plus des erreurs pour l’utilisateur.
4. Si `saveSent` : copie dans le dossier Envoyés (trouvé par drapeau ou par nom ; pas de copie sans dossier Envoyés), marquée lue.
5. Copie dans les projets : le projet d’origine, plus les projets ayant une copie d’un mail cité dans les références (conversation), même archivés (voir [Archivage](../cross-cutting/archiving.md)). Projet par projet : une copie qui échoue (projet supprimé entre-temps…) est journalisée (« Copie dans un projet impossible. ») et laisse les autres ; un échec avant (projets de la conversation illisibles) est journalisé (« Copie dans les projets impossible. ») et le mail n’est lié à aucun projet. Jamais une erreur du mail parti (il serait renvoyé). Voir [Liaison](#liaison-aux-projets).
6. Suppression du brouillon d’origine (échec ignoré).
7. Renvoie les projets auxquels le mail a vraiment été lié.

## Brouillons

Source : `apps/api/src/services/mail/drafts.ts`.

- `saveMailDraft` : boîte active et projet actif requis ; le message est construit en mode brouillon, avec un en-tête `X-Ordo-Draft` (projet d’origine, JSON en base64), puis ajouté au dossier Brouillons (créé « Drafts » s’il manque), marqué `\Draft` et `\Seen`.
- Sans UIDPLUS, le brouillon est retrouvé par son Message-ID ; introuvable : « Brouillon enregistré, mais introuvable dans le dossier Brouillons. ».
- La version précédente (`replace`, éventuellement dans une autre boîte) est supprimée ensuite (échec ignoré).
- Renvoie l’emplacement et les pièces jointes du nouveau brouillon (numérotées comme sur le serveur, pour être reprises à la sauvegarde suivante).
- `mailDraft` : relit un brouillon (destinataires, objet, HTML, texte, fil, projet lu dans `X-Ordo-Draft` — ignoré s’il est illisible —, pièces jointes).
- `deleteMailDraft` : suppression **définitive** (pas de corbeille) ; refusée sur une boîte archivée.
- Le corps d’un mail écrit dans Ordo marque ses parties (`data-ordo-part` : `body`, `signature`, `quote`) pour pouvoir reprendre le brouillon ; un brouillon écrit ailleurs est repris en entier comme corps.

## Envois programmés

Source : `apps/api/src/services/mail/scheduled.ts`.

### Programmation (`scheduleMail`)

- Heure valide et au moins 30 secondes dans le futur, sinon « Choisissez un moment à venir. » (champ `sendAt` ; `canScheduleAt`, `SCHEDULE_IN_PAST` de `@ordo/shared` ; écran : voir [Programmer](../../features/resources/mail.md#programmer)).
- Boîte active et projet actif requis.
- Le message est construit **tout de suite** (fichiers compris), daté de son heure d’envoi, et gardé (`raw`, `copy`, destinataires, références, projet). Objet stocké : celui du mail, ou « (sans objet) ».
- Le brouillon d’origine est supprimé.

### Statuts

| Statut    | Sens                                                            |
| --------- | --------------------------------------------------------------- |
| `PENDING` | En attente de son heure.                                        |
| `SENDING` | En cours d’envoi (réservé pour n’être envoyé qu’une fois).      |
| `SENT`    | Envoyé (`sentAt`) ; n’est plus listé.                           |
| `FAILED`  | Échec, avec son message d’erreur ; peut être renvoyé ou annulé. |

### Envoi (`sendScheduledMail` et la tâche de fond)

- Le mail est d’abord réservé (`PENDING` ou `FAILED` → `SENDING`) ; s’il ne l’est pas (déjà envoyé, en cours, inconnu) : « Envoi programmé » introuvable.
- Envoi comme un envoi normal (SMTP, Envoyés, projets), avec la boîte active requise ; succès → `SENT` (même si la copie dans les projets échoue : le mail est parti ; si l’écriture de `SENT` elle-même échoue, elle est journalisée (« Envoi programmé parti, statut non enregistré. ») et l’envoi reste `SENDING`, jamais `FAILED` : il passe en échec « Envoi interrompu (redémarrage)… » au prochain démarrage, sans être renvoyé), échec → `FAILED` avec le message écrit pour l’utilisateur (« Envoi impossible (…). », « Élément archivé… »), sinon « Envoi impossible. » (l’erreur journalisée, jamais montrée ; `userErrorMessage`, voir [Erreurs](../cross-cutting/errors.md)).
- `scheduledMails` liste les `PENDING`, `SENDING` et `FAILED`, par heure d’envoi.

### Annulation (`cancelScheduledMail`)

- Refusée pour un envoi `SENT` ou `SENDING` (« Envoi programmé » introuvable) et sur une boîte archivée.
- La copie (avec Bcc) est remise dans le dossier Brouillons de la boîte (créé s’il manque), marquée `\Draft` et `\Seen` ; l’envoi programmé est supprimé.

### Envoi automatique

- Au démarrage de l’API, pour chaque espace : les envois restés `SENDING` passent en `FAILED` avec « Envoi interrompu (redémarrage) : vérifiez s’il est parti avant de le renvoyer. » (plutôt que d’être envoyés deux fois).
- 10 s après le démarrage, puis toutes les 30 s, pour chaque espace : les envois `PENDING` dont l’heure est passée, d’une boîte non archivée, partent dans l’ordre de leur heure. Un échec est noté et n’arrête pas les autres.

## Liaison aux projets

Source : `apps/api/src/services/mail/linked.ts`.

### Copie d’un mail (`copyToProject`)

- Une copie par `(projet, Message-ID)` : un mail déjà lié n’est pas recopié, la copie existante est renvoyée. Sans Message-ID, un identifiant `ordo-<uuid>` est donné.
- Copie : boîte d’origine, Message-ID, In-Reply-To, références, objet (« (sans objet) » si vide), expéditeur, À, Cc, date (à défaut maintenant), texte, HTML nettoyé, et `sent` (envoyé depuis Ordo ou depuis le dossier Envoyés).
- Les pièces jointes sont copiées comme pièces jointes d’Ordo (`storeFetchedFile`, `services/core/attachments.ts` : nom limité et nettoyé, type détecté sur le contenu, gardées entières, voir [Fichiers](../cross-cutting/files-and-attachments.md)), avec leur Content-ID ; les images intégrées du HTML pointent vers ces copies.
- Le tout dans une transaction.

### Actions

- `linkMail` : projet actif requis (« Élément archivé… » sinon) ; lit le mail sur le serveur et le copie.
- `unlinkMail` : supprime la copie et ses pièces jointes ; le mail reste dans la boîte. Refusé dans un projet archivé (« Élément archivé… », en lecture seule) ; copie inconnue : « Mail » introuvable.
- `projectMails` : copies d’un projet, de la plus récente à la plus ancienne. Écran (mails du projet lus en direct) : voir [Onglet « Mails » d’un projet](../../features/resources/mail.md#onglet--mails--dun-projet).
- `keptProjectMails` : les copies d’un projet gardées dans Ordo seulement, lues depuis leur copie : sans boîte (retirée d’Ordo), d’une boîte archivée (pas lue pour la liste du projet, comme la recherche), ou dont le mail n’est plus dans aucun dossier de sa boîte lu pour le projet (supprimé du serveur, ou dans la corbeille, les indésirables, les brouillons ; cherché par son Message-ID). Une boîte injoignable garde ses mails comme présents (journal « Copies gardées : boîte injoignable. »), pour ne pas les montrer deux fois.
- Projet archivé : il ne verrouille que ce qu’Ordo garde pour lui : ses copies (lier `linkMail`, détacher `unlinkMail`), les commentaires de ses mails (en lecture seule à l’écran), et les mails écrits depuis lui (`sendMail`, `scheduleMail`, `saveMailDraft` refusés avec ce projet). Les actions sur le mail dans sa boîte restent permises depuis son onglet, le mail appartenant à la boîte et non au projet : supprimer (`deleteMails`, `restoreMails`), lu / non lu, état « traité », drapeaux, spam (seule la boîte archivée les refuse).
- Projet archivé : il reçoit encore les copies ajoutées sans l’utilisateur (suivi des conversations, envoi dans une conversation qu’il garde), exception écrite dans [Archivage](../cross-cutting/archiving.md) ; seul le projet choisi à l’écriture est refusé archivé.

### Suivi des conversations (tâche de fond)

- 30 s après le démarrage, puis toutes les 5 minutes, pour chaque espace (une seule exécution à la fois).
- Pour chaque boîte non archivée, la réception et le dossier Envoyés (par drapeau, sinon par nom) sont lus depuis le dernier UID vu (`MailFolderCursor`). Premier passage, ou dossier reconstruit (`uidValidity` changé) : les 200 derniers mails sont examinés.
- Un nouveau mail dont In-Reply-To ou References cite un mail lié rejoint les projets de ce mail (sauf ceux qui en ont déjà une copie), même archivés. `sent` vaut vrai s’il vient d’Envoyés.
- Une boîte injoignable est ignorée (journal) sans arrêter les autres.

## Commentaires sur un mail

Source : `apps/api/src/services/core/comments.ts`.

- Cible `MAIL`, identifiée par le Message-ID (le mail n’est pas stocké) ; un identifiant vide : « Élément » introuvable. Pas de verrou d’archivage. L’écran les montre en lecture seule dans l’onglet « Mails » d’un projet archivé (sous un mail lu sur son serveur comme sous une copie gardée dans Ordo) ; voir [Onglet « Mails » d’un projet](../../features/resources/mail.md#onglet--mails--dun-projet).
- Ajout : l’emplacement du mail sur son serveur (argument `mail` : boîte, dossier, numéro) ou, pour un mail lu depuis sa copie gardée dans un projet, cette copie (argument `mailCopyId`) est requis (aucun des deux : « Emplacement du mail manquant. ») ; l’API lit le mail sur son serveur et vérifie que son Message-ID est celui donné (`assertMailAt`), ou vérifie que la copie est celle de ce Message-ID (`assertMailCopy`, `services/mail/linked.ts`), sinon « Élément introuvable. ». Un brouillon lu sur son serveur (dossier `\Drafts`) n’en prend pas (la copie n’est pas vérifiée ainsi : l’écran ne lie pas de brouillon à un projet) : « Un brouillon ne prend pas de commentaires : commentez le mail une fois envoyé. » (`DRAFT_COMMENTS` ; chaque enregistrement lui donne un autre Message-ID, ses commentaires seraient perdus). Écran : voir [Lecture d’un mail](../../features/resources/mail.md#lecture-dun-mail).
- Suppression : supprimés quand le mail l’est pour de bon (depuis la corbeille, dans une boîte sans corbeille, un brouillon supprimé, un dossier supprimé avec ses mails ; un dossier qui ne fait que contenir les autres, `\Noselect`, n’a pas de mails), sauf si une copie du mail est liée à un projet. Les commentaires des mails déjà supprimés le sont même si un dossier suivant est refusé par le serveur.
- Limites : un même Message-ID présent dans un autre dossier de la boîte (une copie envoyée à soi-même, les libellés de Gmail) perd ses commentaires quand une de ses copies est supprimée pour de bon ; les commentaires d’un mail supprimé du serveur alors qu’un projet en gardait une copie (ajoutés avant ou depuis sa copie) restent quand cette copie est détachée (rien ne dit alors si le mail est encore sur le serveur). Voir [Commentaires](../cross-cutting/comments.md).

## Pièces jointes d’un mail lu

Source : `apps/api/src/routes/mail.ts`.

- Route `GET /api/mail/:accountId/attachment?folder=…&uid=…&index=…`.
- Paramètres manquants ou non entiers : « Pièce jointe mal désignée. ». Pièce absente : 404 (« Pièce jointe » introuvable) ; serveur injoignable : 503 ; autre erreur journalisée (« Pièce jointe de mail impossible. »).
- Type détecté **sur le contenu** (le type déclaré par le mail n’est pas cru). Images et PDF affichés sur place, sauf `?download=1` ; les autres fichiers sont téléchargés.
- Cache `private, max-age=3600` ; politique de sécurité des fichiers de l’app (un PDF affiché sur place peut être encadré par l’app).

## Nettoyage du HTML

Source : `apps/api/src/services/mail/sanitize.ts`.

S’applique aux mails lus, aux copies des projets, aux mails envoyés et aux signatures :

- Retirés : scripts, gestionnaires d’évènements, `form`, `input`, `button`, `textarea`, `select`, `iframe`, `frame`, `object`, `embed`, `base`, `meta`, `link`.
- Gardés : styles et images.
- Adresses permises : `http(s):`, `mailto:`, `tel:`, `cid:`, `data:image/` ; `/api/` seulement dans ce que l’utilisateur écrit (mail envoyé, signature). Un mail reçu ne peut pas faire appeler l’API par le navigateur : seules ses images intégrées (`cid:`) reçoivent, après nettoyage, leur adresse `/api/mail/…/attachment` (ou `/api/attachments/…` pour une copie de projet).
- Les liens reçoivent `target="_blank"` et `rel="noopener noreferrer"`.
- Affichage du mail (cadre isolé, images et polices distantes) : voir [Lecture d’un mail](../../features/resources/mail.md#lecture-dun-mail).

## Erreurs de connexion

- IMAP : identifiants refusés → « Connexion IMAP refusée : identifiant ou mot de passe incorrect. » ; autre → « Serveur IMAP injoignable ou en erreur (détail). ». Une erreur déjà formatée par l’API est relancée telle quelle.
- SMTP : « Envoi impossible (détail). » à l’envoi, « Connexion SMTP impossible (détail). » au test.
- Erreurs d’entrée de type `BAD_USER_INPUT`, voir [Erreurs](../cross-cutting/errors.md).

## Mails de l’application

`apps/api/src/mail/` (`mailer.ts`, `templates.ts`) est l’envoi des mails de l’application elle-même (comptes, mots de passe…), sans lien avec les boîtes de l’utilisateur ; voir [Authentification](../../features/cross-cutting/auth.md).
