# Fonctionnalités prévues

Ce que l’application doit pouvoir faire et ne fait pas encore. Pour chaque fonctionnalité : le besoin, ce qui existe déjà, et ce qu’il faut changer. Une fonctionnalité réalisée quitte cette page : sa règle va dans la page de son domaine.

## Agenda : plusieurs séances d’un évènement le même jour

### Besoin

Un évènement répété chaque semaine peut avoir plusieurs séances le même jour, chacune à ses heures. Exemple : un cours le lundi de 10:00 à 11:00 et de 14:00 à 15:00.

- Chaque séance est une occurrence à part entière : on l’annule, la supprime, la commente, la chronomètre et coche sa liste seule.
- Les horaires d’un même jour ne se chevauchent pas.
- Les routines ne sont pas concernées. Un jour peut déjà être dans plusieurs de leurs moments, et leurs plages peuvent se chevaucher : ce sont des fenêtres pour faire la chose, pas du temps bloqué.

### Ce qui existe

Un évènement répété chaque semaine sur plusieurs jours peut avoir des heures par jour : une liste d’horaires, chacun avec ses jours. Un même jour n’est que dans un seul horaire (« Un jour est choisi deux fois. »), parce qu’une occurrence d’évènement est repérée par son jour. Voir [Règles de l’agenda](business-rules/activities/calendar.md).

### Pourquoi c’est un gros changement

Le jour seul ne dit plus de quelle séance il s’agit. Tout ce qui est rangé par jour d’occurrence doit aussi dire quel horaire :

| Table                             | Rangée aujourd’hui par                                                                  |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| `CalendarEventException`          | `@@unique([eventId, date])` : supprimée, annulée ou modifiée, motif, heures propres     |
| `Comment`                         | `occurrenceDate`                                                                        |
| `TimeEntryEvent`                  | `occurrenceDate`                                                                        |
| `Checklist`                       | `@@unique([eventId, occurrenceDate])`                                                   |
| `CalendarEventRoutine`            | `@@unique([eventId, routineId, date])`                                                  |
| `Countdown`                       | `occurrenceDate`                                                                        |
| `CalendarEvent.postponedFromDate` | occurrence reportée                                                                     |

### Ce qu’il faut changer

1. **Un repère stable par horaire** : un identifiant, pas sa position dans la liste. Sinon, retirer un horaire ferait glisser les commentaires et les temps d’une séance sur une autre.
2. **Ce repère aux sept endroits ci-dessus** : une colonne chacun et les contraintes d’unicité changées. La migration garde toutes les lignes existantes, rattachées au premier horaire. Elle est compatible PostgreSQL 9.6 et lancée à la main après une requête de contrôle.
3. **Le repère partout où circule un jour d’occurrence** : service des évènements, GraphQL et web. Cela couvre :
   - les arguments des mutations : annuler, reporter, supprimer, commenter, chronométrer, cocher ;
   - les clés de l’agenda, le panneau, « Ma journée », les rappels et les alarmes.
4. **Les portées** : quand une série se décale (« Toutes », « Celle-ci et les suivantes »), ce qui est rangé par jour est déplacé jour par jour (`remapOccurrenceRows`). Il faudra le faire de jour + horaire à jour + horaire.
5. **La confirmation de perte** : retirer un horaire fait disparaître ses séances, avec leurs commentaires et leurs temps. La confirmation compte par séance.
6. **Les exceptions** :
   - une exception d’un jour peut viser une seule séance (« Le 7 déc., 14:00 : annulée ») ;
   - une exception sur une période couvre toutes les séances de ces jours.
7. **L’iCalendar** : il y a déjà une entrée par horaire. Le `RECURRENCE-ID` d’une séance modifiée la vise par sa date et son heure.

Les données réelles (commentaires, temps) passent par la migration : c’est là qu’est le risque.

## Agenda : le lieu d’un évènement pas « Occupé(e) »

### Besoin

Un évènement pas « Occupé(e) » laisse faire autre chose pendant, mais à un endroit précis. Exemple : une livraison entre 09:00 et 12:00, « je dois être chez moi ». Pendant ce temps, seules les tâches et routines faisables à cet endroit devraient y être placées, et une routine ailleurs devrait compter son trajet depuis ce lieu.

### Ce qui existe

Un évènement pas « Occupé(e) » ne bloque rien : tâches et routines restent faisables pendant (« Ma journée », blocs de l’agenda, « Faisable maintenant »), et il ne compte pas dans le temps occupé. Son lieu ne compte pas. Les trajets d’une routine ou d’un évènement sont des durées saisies (aller, retour), sans lien avec le lieu de ce qui les entoure. Voir [Règles de l’agenda](business-rules/activities/calendar.md).

### Ce qu’il faut changer

1. **Savoir où se fait une tâche ou une routine** : son « Lieu », ou aucun (faisable partout).
2. **Pendant un évènement pas « Occupé(e) » qui a un lieu** : seuls les éléments sans lieu ou du même lieu y sont placés (`dayBlocks`) et y sont faisables (`blockingEvent`) ; les autres attendent sa fin, comme pour un évènement « Occupé(e) ».
3. **Les trajets** : un élément d’un autre lieu juste avant ou après compte un trajet depuis ou vers ce lieu ; reste à décider s’il est saisi ou calculé.

## Lieux et leurs horaires d’ouverture

### Besoin

Une tâche ou une routine se fait parfois dans un lieu qui a ses horaires d’ouverture. Exemple : « Acheter l’anti-puce du chat », tous les 6 mois, chez le vétérinaire. Il est ouvert du lundi au vendredi de 09:00 à 12:00 et de 14:30 à 19:00, et le samedi de 09:00 à 12:00. La routine ne doit être placée et faisable que pendant ces heures, sans rien ajouter à l’agenda.

### Ce qui existe

- Le lieu d’un évènement est un texte libre, avec un point sur la carte (`location`, `locationLat`, `locationLon`). Il n’y a pas de liste de lieux.
- Une routine ou une tâche peut suivre les horaires d’un créneau ou d’une éphéméride (condition de créneaux). Son moment est alors réduit aux heures permises, en plusieurs plages si besoin, et reste un seul moment. Voir [Règles des routines](business-rules/activities/routines.md#créneaux-de-lagenda-conditionwindows-windowsallowed).
- Mais un créneau ou une éphéméride s’affiche dans l’agenda. Les horaires d’ouverture d’un commerce n’y ont pas leur place.

### Ce qu’il faut changer

1. **Des lieux enregistrés** : un nom, une adresse et son point, et des horaires d’ouverture dans la même forme que les horaires d’un créneau (jours, plages, exceptions comme les fermetures et les congés). Ils ne s’affichent pas dans l’agenda.
2. **Le lieu d’une tâche ou d’une routine** : un des lieux enregistrés, ou aucun. Avec un lieu, ses horaires d’ouverture s’ajoutent à la condition de créneaux, les deux à la fois : un moment n’est permis que pendant l’ouverture.
3. **Le lieu d’un évènement** peut devenir un lieu enregistré, en gardant le texte libre possible.
4. Rejoint [le lieu d’un évènement pas « Occupé(e) »](#agenda--le-lieu-dun-évènement-pas--occupée-) : savoir où se fait une tâche ou une routine, c’est son lieu.
5. **Les magasins** sont proposés comme lieux : un magasin est un tiers qui a une adresse (voir [Tiers partagés](#tiers-partagés--clients-tiers-de-trésorerie-et-magasins)), choisi comme lieu sans être recopié dans les lieux ; ses horaires d’ouverture sont les siens.

## Agenda : vue par personne

### Besoin

Voir la journée de quelqu’un d’autre que « Moi » : ses blocs, son temps occupé et sa surcharge. Exemple : un responsable regarde si Paul peut prendre une tâche de deux heures jeudi.

### Ce qui existe

Les blocs des routines et des tâches, le temps occupé et l’alerte de surcharge d’un jour sont calculés pour « Moi » seulement : les éléments qui me sont assignés ou sans assigné, les évènements « Occupé(e) » où je suis ou sans personne (`keepsBusy`). Voir [Temps occupé et surcharge d’un jour](business-rules/activities/calendar.md#temps-occupé-et-surcharge-dun-jour-dayload).

### Ce qu’il faut changer

1. **Choisir la personne** dans la vue de l’agenda (réglage de la vue), « Moi » par défaut.
2. **Calculer pour elle** : `dayBlocks` et `dayLoad` prennent déjà la personne (`meId`) ; la passer depuis la vue.
3. **Ses créneaux « Indisponible »** et ses heures disponibles : aujourd’hui ceux de l’espace ; dire s’ils valent pour chacun ou par personne.

## Factures récurrentes : rappel des factures à émettre

### Besoin

Être prévenu qu’une facture récurrente est à émettre, sans ouvrir la facturation. Exemple : le 1er du mois, « Maintenance — Client » apparaît dans « Ma journée » et une alarme sonne, avec « Émettre » à portée de main.

### Ce qui existe

Aucune facture n’est émise automatiquement. Une récurrente dont la prochaine date est aujourd’hui ou passée porte le badge « À émettre » dans le tableau des récurrentes, et « Émettre » crée sa facture en brouillon. Ailleurs, seule la ligne de l’occurrence dans le prévisionnel de trésorerie propose « Émettre ». Voir [Comptabilité](business-rules/finances/accounting.md#factures-récurrentes).

### Ce qu’il faut changer

1. **« Ma journée »** : les récurrentes à émettre (`toIssue`) y figurent, chacune avec sa date et « Émettre ».
2. **Une alarme** : un rappel le jour de la date d’émission, avec les sonneries des autres rappels (dans l’app et hors de l’app).

## Brouillons

### Besoin

Préparer un élément sans qu’il compte encore : une routine en cours de réflexion, une liste d’achats pas encore prête, une prévision de trésorerie à confirmer. Exemple : une routine « Préparer le bilan » en brouillon ne s’affiche ni dans l’agenda ni dans « Ma journée », et ne sonne aucun rappel, tant qu’elle n’est pas « Active ».

### Ce qui existe

Seuls les documents comptables (devis, factures : un document sans numéro est un « Brouillon ») et les mails ont un brouillon. L’archivage est la notion commune la plus proche : un état de l’élément, posé sur tous les domaines par la même mutation, que ses sous-éléments suivent. Voir [Archivage](business-rules/cross-cutting/archiving.md).

### Ce qu’il faut changer

1. **Un état « Brouillon »** sur les tâches, routines, prévisions et budgets de trésorerie, factures récurrentes, listes d’achats et listes. Les évènements, alarmes, projets, tableaux de bord, réglages (catégories, types, créneaux), personnes, clients, temps passés et mouvements réels de trésorerie n’en ont pas.
2. **Un brouillon ne compte nulle part** : ni agenda, ni « Ma journée », ni « Faisable maintenant », ni rappels, ni prévisionnel, ni comptes, ni automatisations. Il s’affiche dans sa liste avec un badge « Brouillon », filtrable.
3. **Les mêmes règles qu’un élément actif** : un brouillon est vérifié comme lui à chaque enregistrement (champs obligatoires compris).
4. **À l’écran** : un bouton d’état « Brouillon » / « Actif » dans l’en-tête du panneau, une seule brique partout ; « Nouveau » crée l’élément actif, « Nouveau brouillon » le crée en brouillon.
5. **Sous-éléments** : une tâche ou une routine en brouillon met ses sous-tâches et sous-routines en brouillon, comme l’archivage.
6. **GitHub** : une tâche en brouillon est un brouillon du tableau GitHub (Projects), sans issue ; passée « Active », elle devient une issue. Le reflet reste exact.
7. **Base** : une colonne par table concernée, migration en ajout seul, compatible PostgreSQL 9.6, lancée à la main après une requête de contrôle.

## Import CSV de tâches dans l’interface

### Besoin

Importer dans un projet les tâches d’un tableau CSV depuis l’interface : dépôt du fichier, correspondance des colonnes, aperçu, rapport.

### Ce qui existe

La commande `npm run tasks:import` importe un tableau aux colonnes fixes dans un projet sans tâche, avec simulation et rapport ; la lecture et les vérifications sont dans le code partagé (`readTaskImport`), utilisables par le web. Voir [Règles : tâches](business-rules/activities/tasks.md#import-dun-tableau-de-tâches). L’import d’un relevé de trésorerie fait déjà dépôt, correspondance des colonnes et aperçu (`StatementImport`).

### Ce qu’il faut changer

1. Une mutation GraphQL autour de `importTasks`, la simulation (`checkTaskImport`) en lecture.
2. Les colonnes choisies à l’écran au lieu des en-têtes fixes (`TASK_IMPORT_COLUMNS`), comme celles d’un relevé.
3. L’aperçu et le rapport dans le panneau latéral, les refus ligne par ligne.

## Import d’un relevé : réaliser une prévision dans la répartition d’un mouvement

### Besoin

À l’import d’un relevé, une opération (le prélèvement mensuel d’une carte à débit différé) réalise souvent plusieurs prévisions à la fois (les abonnements payés par carte) : chacune doit pouvoir devenir une ligne de la répartition du mouvement créé pour l’opération, comme le fait « Réaliser la prévision » avec « Ligne d’un mouvement ».

### Ce qui existe

« Réaliser la prévision » fait d’une prévision des lignes d’un mouvement réel (`realizeTreasuryForecast` avec `intoEntryId`), et l’import réalise une prévision par opération, en nouveau mouvement (voir [Règles de la trésorerie](business-rules/finances/treasury.md#import-de-relevé-bancaire)).

### Ce qu’il faut changer

1. Une opération de l’aperçu peut réaliser plusieurs prévisions, chacune proposée comme une ligne (montant et date de la prévision).
2. L’import (`importStatement`) crée le mouvement de l’opération, puis réalise ces prévisions dans sa répartition (`realizeIntoSplit`), dans la même transaction.

## Design et petits écrans

### Besoin

Les écrans s’utilisent sur un téléphone comme sur un grand écran : densité, panneaux latéraux et tableaux adaptés aux petits écrans, avec un travail de design d’ensemble mené à part.

### Ce qui existe

Les règles de mise en page (grille, points de rupture, densité) sont dans les règles de design ; les écrans actuels sont faits pour un grand écran et restent peu adaptés aux petits.

### Ce qu’il faut changer

Reprendre chaque écran selon les points de rupture et la densité : panneaux en plein écran sur un téléphone, tableaux repliés en cartes ou à colonnes réduites, en-têtes et barres d’outils compactes.

## Clavier

### Besoin

Les actions fréquentes se font au clavier : raccourcis, recherche rapide accessible de partout, navigation dans les tableaux (flèches, Entrée, Échap, Espace).

### Ce qui existe

Aucun raccourci, aucune recherche rapide globale ; les tableaux se parcourent à la tabulation seulement.

### Ce qu’il faut changer

Une liste de raccourcis commune, une recherche rapide ouverte de partout, et la navigation aux flèches dans le tableau commun (`DataTable`).

## Rédaction d’un mail dans une fenêtre flottante

### Besoin

Rédiger un mail comme dans une messagerie connue : une fenêtre de rédaction flottante en bas à droite, réductible, agrandissable, plusieurs à la fois, la boîte restant accessible derrière.

### Ce qui existe

La rédaction s’ouvre dans le panneau latéral, verrouillé pendant l’écriture (`use-mail-composer.tsx`).

### Ce qu’il faut changer

Une fenêtre de rédaction flottante propre aux mails, qui garde les brouillons en cours de chaque fenêtre ouverte.

## Fonctionnalités activables

### Besoin

Chaque espace n’utilise pas tout Ordo. On active ou désactive une fonctionnalité de l’app : par exemple la
synchronisation avec GitHub, les créneaux, les routines. Désactivée, elle disparaît des menus, des formulaires, des
colonnes et des réglages ; ses données restent, et reviennent telles quelles quand on la réactive.

### Ce qui existe

Rien de général : seuls le type d’un espace (professionnel ou personnel) et quelques réglages propres à un domaine
(un lien GitHub, une alarme activée) changent ce qui s’affiche.

### Ce qu’il faut changer

1. **Liste des fonctionnalités activables**, une seule fois dans le code partagé, avec leurs dépendances (sans
   créneaux, pas de réglage de créneau dans les routines…).
2. **Réglage de chaque espace**, en base, écrit par le service des espaces : une fonctionnalité peut être active dans un espace et désactivée dans un autre.
3. **Web** : une seule brique qui dit si une fonctionnalité est active, utilisée par le menu, les routes, les formulaires,
   les colonnes et les réglages ; une route d’une fonctionnalité désactivée mène à une page claire.
4. **API** : les tâches de fond d’une fonctionnalité désactivée ne tournent pas (synchronisation GitHub…), ses
   écritures sont refusées avec un message clair ; ses données ne sont ni supprimées ni modifiées.

## Tiers partagés : clients, tiers de trésorerie et magasins

### Besoin

Un même interlocuteur n’existe qu’une fois. Exemple : « Carrefour » est le magasin de tes listes d’achats et de tes commandes, et le tiers de tes mouvements de trésorerie ; un client est aussi le tiers des mouvements qui le concernent.

### Ce qui existe

- Trois listes à part : les clients (fiche complète : adresse, contacts, numéros légaux, documents), les tiers de trésorerie (un nom, une note) et les magasins des achats (leurs produits, éléments et commandes).
- Un mouvement prend un client ou un tiers, jamais les deux ; une ligne de répartition prend seulement un tiers.

### Ce qu’il faut changer

1. **Une seule liste de tiers**, avec des cases « Utilisable pour » comme les [catégories](business-rules/cross-cutting/categories.md) : Clients (facturation), Trésorerie, Achats (magasin).
2. **Migration** : les clients, les tiers et les magasins deviennent des tiers en gardant leurs identifiants ; ceux de même nom sont fusionnés (« Fusionner » à la main ensuite pour les autres).
3. **Un mouvement et une ligne de répartition** prennent un tiers (un client en est un).
4. **Un magasin** est un tiers qui a une adresse, proposé comme lieu (voir [Lieux et leurs horaires d’ouverture](#lieux-et-leurs-horaires-douverture)).

## Données des routines en production

### Besoin

Les routines de la production gardent des formes anciennes que le code lit encore à côté de la forme en vigueur. Les remettre toutes dans la forme d’aujourd’hui, sans rien perdre de la planification.

### Ce qui existe

- Des formes anciennes relues par le code (voir [Écarts](discrepancies.md)) ; un moment repéré par sa position plutôt que par un identifiant stable ; des identifiants orphelins dans les conditions de créneaux et dans les automatisations.

### Ce qu’il faut changer

1. **Une migration** qui réécrit les formes anciennes, donne à chaque moment un identifiant stable et retire les identifiants orphelins, testée sur des lignes de chaque forme.
2. **Le code** ne lit plus que la forme en vigueur.

## Densité des pages projet

### Besoin

Sur une page projet, le contenu arrive trop bas : l’habillage (titre, onglets, barres) prend trop de place avant la première ligne.

### Ce qui existe

- Un en-tête de projet, ses onglets, puis la barre d’outils de chaque onglet.

### Ce qu’il faut changer

1. **Moins d’habillage avant la première ligne** : en-tête et onglets compacts, barre d’outils sur une ligne, sans bande vide ([Le contenu d’abord](ux.md)).


## Vue partagée : deux pages côte à côte

### Besoin

Voir et utiliser deux pages d’Ordo côte à côte dans la même fenêtre, par exemple les mails et la facturation, comme les éditeurs de VS Code.

### Ce qui existe

Une seule page à la fois ; le menu de navigation ouvre la page dans toute la fenêtre, et les formulaires s’ouvrent dans le panneau latéral de la page.

### Ce qu’il faut changer

1. **Un seul menu de navigation, commun** : il ouvre la page dans la moitié active (la dernière où l’on a cliqué).
2. **« Ouvrir à côté »** : une entrée du menu d’une page du menu, qui l’ouvre dans l’autre moitié ; un bouton ferme une moitié.
3. **Séparation réglable**, 50/50 au départ.
4. **Formulaires** : le panneau latéral s’ouvre dans la moitié d’où il part.
5. **Mise en page** : les pages suivent la largeur de leur moitié, plus seulement celle de la fenêtre.
6. **Petit écran** : la vue partagée est désactivée.

## Mails attachés aux activités

### Besoin

Attacher des mails, depuis la page Mails et depuis l’activité, aux tâches, routines, évènements, listes d’achats et listes. Ils s’affichent comme des commentaires, rangés par date au milieu d’eux ; un clic ouvre la page Mails sur ce mail.

### Ce qui existe

Un mail se rattache à un projet (copie `MailMessage`) et se commente ; les commentaires d’une occurrence de routine ou d’évènement suivent ses déplacements (`occurrenceDate`). Voir [Mails](business-rules/resources/mail.md).

### Ce qu’il faut changer

1. **Projets** : une activité d’un projet ne reçoit qu’un mail déjà rattaché à ce projet ; une activité sans projet, n’importe quel mail. Depuis un mail, seules les activités de ses projets (ou sans projet) sont proposées.
2. **GitHub** : un mail attaché à une tâche reste dans Ordo seulement (seule exception au reflet exact GitHub / Ordo).
3. **Occurrences** : sur une routine ou un évènement répété, le mail est attaché à une occurrence et suit ses déplacements, coupures, décalages, fusions et reports, comme les commentaires.
4. **Listes d’achats et listes** : la liste entière, pas ses éléments.
5. **Stockage** : l’identifiant du mail (Message-ID) seul ; un mail disparu du serveur n’est plus affiché.
6. **Archivage** : une activité archivée verrouille ses mails attachés, comme ses commentaires.
7. **Détacher** : depuis le mail et depuis l’activité. Un mail détaché de son projet alors qu’il est attaché à une activité de ce projet est détaché de l’activité, après confirmation. Une activité qui change de projet emmène ses mails dans le nouveau projet.
8. **Lots** : API et shared (modèle, règles, suivi des occurrences) ; web côté activité (affichage parmi les commentaires, attacher) ; web côté mail (attacher, activités attachées).

## Mails : dossier lié à un projet, rattachement en masse, conversations

### Besoin

Rattacher à un projet tout un dossier de mails, plusieurs mails d’un coup, et lire les mails par conversation.

### Ce qui existe

Un mail se rattache à un projet un par un, avec le suivi de sa conversation ; la liste des mails est à plat. Voir [Mails](business-rules/resources/mail.md).

### Ce qu’il faut changer

1. **Dossier lié à un projet** : rattacher un dossier rattache ses mails actuels et ceux qui y arrivent ensuite (tâche de fond, comme le suivi des conversations) ; le dossier peut être délié. Un mail qui sort du dossier (déplacé, supprimé), ou le dossier délié, retire du projet les copies venues du lien de dossier ; un rattachement à la main ou par sa conversation au même projet reste.
2. **Plusieurs mails d’un coup** : « Rattacher à un projet » / « Détacher » sur la sélection de la liste ; rattacher un mail propose aussi les autres mails de sa conversation.
3. **Conversations** : liste groupée par fil (une ligne par conversation : dernier mail, nombre, non lus, dépliable) et lecture en fil (toute la conversation, anciens mails repliés, dernier déplié) ; pas d’interrupteur fil / à plat.
4. **Recherche avancée** : choix du tri des résultats (« Plus récents », « Plus anciens », « Expéditeur », « Objet ») ; l’API garde déjà les 200 plus anciens en tri croissant.
5. **Ordre** : la sortie d’un mail de son projet touche ses attaches aux activités ([Mails attachés aux activités](#mails-attachés-aux-activités)) : à prévoir dans l’ordre des lots.

## Mails : copie locale pour la rapidité

### Besoin

Les mails de Gmail et surtout d’iCloud sont lents à lister, compter et traiter, contrairement à un client de bureau.

### Ce qui existe

Tout est lu sur le serveur IMAP à chaque demande, par une connexion par boîte gardée quelques minutes : la date de chaque mail d’un dossier pour le trier, les drapeaux de chaque mail de chaque dossier pour compter les mails à traiter (compte refait pour le total de toutes les boîtes). Voir [Mails](business-rules/resources/mail.md#connexion-imap).

### Ce qu’il faut changer

1. **Copie locale de l’index** : en-têtes (expéditeur, objet, date, dossier, UID) et drapeaux des mails en base ; listes, tris et compteurs lus en base.
2. **Synchronisation incrémentale** (CONDSTORE / QRESYNC quand le serveur les a, sinon comparaison des UID), en tâche de fond et à l’ouverture de la page ; les actions (lu, traité, déplacé, supprimé) écrites sur le serveur puis dans la copie.
3. **Contenu à la demande** : le corps et les pièces jointes restent lus sur le serveur à l’ouverture d’un mail.
4. **À décider** : dossiers copiés (proposé : tous sauf Corbeille et Spam) ; recherche plein texte (proposé : sur le serveur) ; rythme (proposé : toutes les 5 minutes et à l’ouverture de la page).
