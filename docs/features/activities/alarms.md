# Alarmes

Ce que l’utilisateur peut faire avec les alarmes : la page `/alarms` (« Alarmes »), les alarmes d’une tâche, et ce qui sonne pendant qu’Ordo est ouvert (alarmes, rappels des tâches, des routines, des évènements, des éphémérides et des anniversaires), y compris pour les autres espaces. Code : `apps/web/src/features/alarms/**` (voir [Code web des alarmes](../../web/features/activities/alarms.md)) ; règles : [Règles des alarmes](../../business-rules/activities/alarms.md).

## Types d’alarmes

| Type                | Libellé dans le formulaire | Quand elle sonne                                                                                             |
| ------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `REMINDER`          | « Rappel »                 | « Sonne aux dates et heures prévues. »                                                                       |
| `NOT_TRACKING`      | « Si pas de chrono »       | « Sonne aux dates et heures prévues, seulement si aucun chrono ne tourne (ex. « Lance ton chrono » à 9 h). » |
| `TRACKING_DURATION` | « Pendant le chrono »      | « Sonne après chaque durée de chrono (ex. une pause toutes les 50 minutes). »                                |

Les alarmes sonnent dans Ordo ouvert dans un onglet du navigateur ; app fermée, elles arrivent en notification sur les appareils ajoutés avec « Sonner hors de l’app » (voir [Hors de l’app](#hors-de-lapp-notifications-push)).

## Page « Alarmes » (`/alarms`)

Route `PAGES.alarms.path` = `/alarms`, composant `AlarmsPage`. Contenu sur toute la largeur de la page.

- En-tête « Alarmes » avec « Nouvelle alarme » (désactivé tant que le contexte des tâches n’est pas chargé, ou pendant qu’une nouvelle alarme est en cours) : une carte de nouvelle alarme en haut de la colonne « Alarmes » (son onglet affiché sur un écran étroit), le formulaire avec « Créer l’alarme » et « Annuler ».
- Tant que le navigateur n’a ni autorisé ni refusé les notifications : encart « Notifications du navigateur » (« Autorisez-les pour voir les alarmes même quand l’onglet d’Ordo n’est pas au premier plan. ») avec « Autoriser les notifications ».
- Trois colonnes de cartes, posées l’une sous l’autre dans chaque colonne : « Alarmes », « Minuteurs », « Rappels à venir ». Sur un écran plus étroit qu’un ordinateur (tablette, téléphone), elles deviennent trois onglets du même nom (gardés dans l’adresse, `?tab=`).
- Colonne « Alarmes » : chargement : squelette de liste. Vide : « Aucune alarme. » avec « Nouvelle alarme ». Liste des alarmes, triées par date, heure puis création : une carte par alarme, modifiée sur place.
- Colonne « Minuteurs » : les minuteurs en cours (voir plus bas), « Aucun minuteur en cours. », « Lancer un minuteur » ; puis la liste « Minuteurs enregistrés » de l’espace, gérée sur place (voir plus bas) : chacun avec son image ou sa couleur, son nom, sa durée et « Lancer » (lancé en un clic, pas sur un archivé). Chargement : squelette. Vide : « Aucun minuteur enregistré : lancés en un clic (« Œufs durs », « Lessive »…) d’ici, de la liste des minuteurs, de « Ajouter › Minuteur » et des éléments qui les citent. ».
- Colonne « Rappels à venir » : les rappels des évènements, des tâches et des routines de l’espace qui sonneront dans les 30 jours, de la prochaine occurrence de chaque élément seulement, du plus proche au plus lointain (voir [Rappels à venir](../../business-rules/activities/alarms.md#rappels-à-venir)). Erreur : « Les rappels à venir n’ont pas pu être chargés. ». Chargement : squelette. Vide : « Aucun rappel dans les 30 prochains jours. ».
- La page n’a pas de réglages à elle.

### Carte d’une alarme

- Libellé ; badge « Terminée » pour une alarme active planifiée qui ne sonnera plus.
- Description de la programmation : « Le 3 nov. 2026 à 09:00 », « Tous les jours à 07:30 », suivi de « , si aucun chrono ne tourne » pour `NOT_TRACKING` ; « Toutes les 50 min de chrono » / « Chaque minute de chrono » pour `TRACKING_DURATION`.
- « Prochaine : … » (prochaine occurrence, alarmes actives planifiées) ; annulée, barrée, « (annulée) », puis « Puis : … » (la prochaine sonnerie). Une alarme répétée a son menu « Actions de l’occurrence du … » à côté : « Modifier » qui demande la portée (« Modifier une alarme » : « Cette occurrence » ouvre la fenêtre des exceptions sur elle (un jour d’une période mis à part d’elle), sa carte développée, « Date et heure » à changer, toast « Occurrence du … modifiée. » avec « Annuler » ; « Toutes » : l’alarme dans sa carte ; jamais « Celle-ci et les suivantes »), « Annuler » (elle reste affichée, barrée, et ne sonne pas ; déplacée, elle garde son autre jour et son autre heure ; toast « Occurrence du … annulée. » avec « Annuler ») ou « Rétablir » (« Occurrence du … rétablie. », à son autre jour et son autre heure si elle en avait), « Supprimer » qui demande la portée commune (« Supprimer une occurrence d’alarme » : « Cette occurrence » : une occurrence supprimée, toast « Occurrence du … supprimée. » ; « Celle-ci et les suivantes » : la répétition s’arrête avant elle (une occurrence d’avant déplacée à ce jour ou après part avec elles : supprimée, la répétition finit la veille), « « X » s’arrête avant le … », pas sur la première ni sur la dernière occurrence ; « Toutes » : l’alarme, sa confirmation).
- Lien vers la tâche (« Projet #12 Libellé ») ou à défaut le projet.
- Description (note), sur plusieurs lignes.
- Interrupteur « Activer « X » » / « Désactiver « X » » : une alarme inactive est estompée.
- Actions : « Modifier » (le formulaire de l’alarme dans sa carte, enregistré champ par champ ; « Terminer la modification de « X » » revient à la carte), « Dupliquer » (la copie enregistrée, puis modifiée dans sa carte), « Supprimer » (confirmation « Supprimer l’alarme » : « L’alarme « X » sera supprimée définitivement et ne sonnera plus. », toast « Alarme supprimée. »).

### Carte d’un rappel à venir

- L’heure de sa sonnerie (« Ven. 27 nov., 09:45 », heure de Paris) ; l’icône de son élément (agenda, tâche, routine, celle de sa sonnerie ; nommée « Évènement », « Tâche », « Routine ») ; le titre de l’élément ; son jour : « Début : ven. 27 nov., 10:00 » pour un évènement, « Échéance : ven. 27 nov. » pour une tâche ou l’occurrence d’une routine. Une tâche « Chaque jour à 08:00 » n’a qu’une carte, celle de son prochain jour (plus ses « N jours avant » l’échéance).
- Un clic ouvre le panneau latéral « Rappels de « X » » : l’élément (icône, titre, son jour) et seulement ses « Rappels », le même champ que dans son panneau (une tâche : « Chaque jour » à une heure ou « N jours avant », désactivé sans échéance ; une routine : depuis ses quatre repères, à une heure seulement sans aucune heure ; un évènement : depuis le début ou la fin, pour toute sa série). Chaque changement s’enregistre aussitôt (« Enregistrement… » puis « Enregistré » en haut du panneau ; un échec remet les rappels comme ils étaient, dans un toast d’erreur). Un élément supprimé ou déplacé ailleurs depuis le clic : avertissement « Élément introuvable » (« Il a été supprimé ou déplacé ailleurs : ses rappels ne peuvent plus être changés ici. »), le champ et « Ouvrir » désactivés (jamais enregistré depuis son état d’avant) ; le panneau suit l’élément tel qu’il est (changé ailleurs depuis le clic, il suit). « Ouvrir » ferme ce panneau et mène à l’élément entier : la page de la tâche (son panneau ouvert), le panneau de la routine (sur l’occurrence du rappel), le panneau de l’évènement (sur son occurrence ; un évènement récurrent demande d’abord à quelles occurrences s’appliquent les changements).

## Formulaire d’alarme

Sur la page « Alarmes », dans la carte de l’alarme (une nouvelle : en haut de la colonne) ; ailleurs, panneau latéral « Nouvelle alarme » ou « Alarme » (existante) : la cellule « Alarmes » du tableau des tâches, la carte « Chrono et alarmes » de l’accueil, et les actions rapides « Ajouter › Alarme ».

| Champ                              | Détail                                                                                                                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Libellé »                        | Requis, 250 caractères ; exemple « Appeler le client, faire une pause… »                                                                                                                            |
| Type (« Type d’alarme »)           | « Rappel » (défaut), « Si pas de chrono », « Pendant le chrono », avec l’aide du type                                                                                                               |
| « Toutes les » … « min de chrono » | Type « Pendant le chrono » : requis, 1 à 1 440 ; 50 par défaut                                                                                                                                      |
| « Date et heure » / « À partir du » | Autres types : requis, directement dans le formulaire (pas de fenêtre) : le jour et l’heure dans un seul sélecteur (« À partir du » si répétée), puis la répétition commune (aucune : une seule fois). Répétée, ses exceptions dessous (« Exceptions » : « Le 3 nov. 2026 : supprimée », « … : annulée », « Le 4 nov. 2026 : modifiée (déplacée au ven. 6 nov., à 18:00) », « Vacances du 1 au 10 août 2026 : annulées » ; « Modifier les exceptions » ouvre leur fenêtre : chacune rétablie, une occurrence modifiée changée dans sa carte, « Date et heure » (une période : « Heure » seule), une occurrence supprimée ajoutée un jour de la règle, « Ajouter une exception » sur une période, supprimée, annulée ou modifiée, avec un « Motif » ; deux sur un même jour refusées ; appliquées par « Appliquer »). Par défaut aujourd’hui à 09:00 |
| « Projet »                         | Facultatif ; le changer vide la tâche                                                                                                                                                               |
| « Tâche »                          | Choisir d’abord un projet (« Choisissez d’abord un projet ») ; tâches que prend un chrono sur ce projet                                                                                             |
| « Description »                    | Texte multiligne, 4 000 caractères                                                                                                                                                                  |
| « Active »                         | Activée par défaut                                                                                                                                                                                  |

Bouton « Créer l’alarme » pour une nouvelle alarme (toast « Alarme créée. »). Une alarme existante s’enregistre champ par champ : chaque champ dès qu’il change (« Libellé », « Description » et les minutes en les quittant ; la date, l’heure et la répétition une fois choisies, un nombre de la répétition en le quittant ; le projet et la tâche vidée ensemble), sans bouton « Enregistrer » ; « Enregistrement… » puis « Enregistré » en haut du panneau ; un champ invalide garde son erreur dessous et n’est pas enregistré, un échec le remet comme il était, dans un toast d’erreur. « Dupliquer » enregistre tout de suite une copie qui reprend tout, avec le suffixe de copie dans le libellé (« Alarme dupliquée. »), puis ouvre son panneau « Alarme ».

Modifier la programmation d’une alarme repart de zéro : les occurrences déjà passées ne sonnent pas.

## Minuteurs

Un minuteur compte à rebours une durée et sonne à sa fin, par la sonnerie commune (voir [Ce qui sonne](#ce-qui-sonne)). Plusieurs tournent à la fois ; ils sont à l’utilisateur, les mêmes dans tous ses espaces et sur tous ses appareils (gardés par l’API). Ce n’est pas du temps passé.

- **Lancer** : « Ajouter › Minuteur », « Lancer un minuteur » (page « Alarmes », liste de l’en-tête, carte « Chrono et alarmes » de l’accueil) : panneau « Nouveau minuteur » (`CountdownForm`) : « Minuteur enregistré » (quand l’espace en a : reprend son nom, sa durée et sa sonnerie ; « Aucun » pour les taper), « Nom » (facultatif, « Minuteur » par défaut), « Durée » (requise : « 10 », « 1:30 », « 1h30 », « 1,5 h » ; « Durée attendue : 1:30, 1h30, 90 (minutes) ou 1,5 h. »), durées proposées en un clic (1, 3, 5, 10, 15, 30 min, 1 h), « Sonnerie » (« Celle des réglages » par défaut, `RingtoneSelect`, avec « Écouter »), bouton « Lancer » ; toast « Minuteur lancé : 10 min. ». Les mêmes listes (en-tête, accueil) lancent aussi chaque minuteur enregistré en un clic (« Œufs durs (9 min) ») ; sur la page « Alarmes », leur liste est dans la colonne.
- **En-tête** (`CountdownWidget`, pas sur téléphone) : point orange, le nom du minuteur qui sonnera le premier (ou « 2 minuteurs ») et son temps restant `0:09:58` ; clic : la liste des minuteurs.
- **Un minuteur** (`CountdownRow`) : nom, son élément (temps mort, minuteur enregistré lancé depuis un élément), temps restant en direct et barre de progression ; « Pause » / « Reprendre », « + 1 min », « + 5 min », « Annuler » (croix, sans confirmation, exception à la confirmation des actions destructives : rien de durable n’est perdu, un minuteur se relance en deux gestes ; toast « Minuteur annulé. »).
- **À la fin** : il sonne comme une alarme : titre = son nom, « Minuteur de 10 min terminé », son élément et un lien vers lui (« Projet #12 Libellé », « Voir les routines », « Voir l’agenda », « Ouvrir la fiche ») ; « Arrêter », « Répéter dans N min ». Il quitte alors la liste (sur un appareil dont l’horloge avance, il sonne un peu avant sa fin et quitte la liste dès que sa fin est passée pour le serveur).

### Temps morts

Une tâche ou une routine a des **temps morts** : des attentes pendant lesquelles on fait autre chose (« Lave-linge », 1 h 30), avec une alarme à la fin du temps estimé. Ce n’est pas du temps passé.

- **Champ « Temps morts »** (`DeadTimesField`) du panneau d’une tâche (groupe « Périodes ») et d’une routine (groupe « Planification », après « Temps à y consacrer ») : une ligne par temps mort : libellé (« Le libellé est requis. »), durée estimée (« 1:30 » ; « Durée attendue : … »), « Sonnerie » ; « Lancer » (icône minuteur ; « Enregistrez d’abord l’élément. » sur une nouvelle routine), « Retirer » ; « Ajouter un temps mort » (30 min par défaut ; 20 au plus). Chaque temps mort s’enregistre dès qu’il est valide, en quittant ses champs ; un temps mort laissé invalide garde son erreur et retient l’enregistrement. Les minuteurs lancés pour l’élément s’affichent dessous, avec leurs commandes.
- **Lancer** : « Lancer » d’une ligne, le menu « … » d’une tâche (tableau, panneau) ou d’une routine (tableau : son occurrence en cours ; panneau : celle ouverte ; ligne de « Ma journée » : l’occurrence de la ligne), section « Temps morts » : « Lancer « Lave-linge (1 h 30) » ». Tous ouvrent « Lancer un temps mort · Lessive » : le formulaire du minuteur prérempli (nom, durée, sonnerie du temps mort, durée modifiable ; « Temps mort » pour en choisir un autre de l’élément).

### Minuteurs enregistrés

Des minuteurs prêts à relancer (« Œufs coques », « Œufs durs », « Lessive », « Lave-vaisselle »), **propres à chaque espace**. Les temps morts restent à côté : une attente propre à une tâche ou une routine.

- **Liste** « Minuteurs enregistrés » dans la colonne « Minuteurs » de la page « Alarmes », gérée sur place : une liste de réglages comme les autres (« Ajouter » et « Modifier » dans la liste même, glisser pour réordonner, « Archiver » / « Restaurer » dans « … », « Supprimer » après confirmation : « « Œufs durs » sera supprimé définitivement et retiré des tâches, routines, évènements et fiches qui le lancent ; les minuteurs en cours continuent. »), sa durée en badge. Formulaire : « Nom » (« Œufs durs, lessive, lave-vaisselle… » ; « Un minuteur porte déjà ce nom. »), couleur, image, « Durée » (requise, « 9 », « 1:30 », « 1h30 », « 1,5 h »), « Sonnerie » (« Celle des réglages » par défaut, avec « Écouter ») ; un minuteur existant s’enregistre champ par champ.
- **Lancer** en un clic : depuis la liste des minuteurs (page « Alarmes », en-tête, accueil), « Ajouter › Minuteur » (« Minuteur enregistré » du formulaire), et depuis les éléments qui le citent ; toast « Minuteur lancé : 9 min. ». Un minuteur enregistré archivé n’est plus proposé.
- **Lien** « Minuteurs enregistrés » sous la liste des minuteurs de l’en-tête et de la carte « Chrono et alarmes » de l’accueil : ouvre la page « Alarmes » sur la colonne « Minuteurs » (`/alarms?tab=countdowns`, son onglet sur un écran étroit), où ils se gèrent.
- **Éléments** : une tâche, une routine et un évènement (pour toute la série) dans le groupe « Alarmes » de leur panneau, après « Rappels », et une fiche (sur sa page, après « Note ») ont un champ « Minuteurs » (« Minuteurs enregistrés lancés depuis son menu « … ». » ; « Enregistrez d’abord l’élément. » sur une nouvelle routine), enregistré dès qu’il change. Leur menu « … » (ligne et panneau d’une tâche ou d’une routine, panneau d’un évènement, page d’une fiche) a une section « Minuteurs » : « Lancer « Œufs durs (9 min) » » démarre aussitôt le minuteur, rattaché à l’élément (la routine : son occurrence en cours, celle ouverte, ou celle d’une ligne de « Ma journée » ; l’évènement : l’occurrence ouverte). Les liens sont copiés par « Dupliquer » et gardés par la transformation tâche ↔ routine.

## Alarmes d’une tâche

Le panneau d’une tâche ne montre pas ses alarmes (son groupe « Alarmes » a ses rappels et ses minuteurs) : elles se gèrent sur la page « Alarmes ». Dans le tableau des tâches, la colonne « Alarmes » affiche le nombre d’alarmes actives de la tâche et un bouton « Nouvelle alarme » (voir [Tâches](tasks.md)).

## Accueil

La carte « Chrono et alarmes » affiche la prochaine alarme (« Prochaine alarme : libellé · date ») et permet d’en programmer une (voir [Accueil](../cross-cutting/home.md)).

## Ce qui sonne

Composant `AlarmCenter`, monté dans la mise en page de l’application : il vérifie toutes les 15 secondes.

Une sonnerie = la sonnerie choisie (celle du rappel, sinon celle des réglages ; silencieuse tant que l’onglet n’a reçu ni clic ni touche), qui sonne pendant la durée réglée, en boucle ou une fois ; une notification système (si autorisée) ; et un toast qui reste, sans bouton de fermeture, avec des liens et deux boutons :

- « Arrêter » : la sonnerie s’arrête pour de bon, dans tous les onglets et appareils.
- « Répéter dans N min » (N : la répétition des réglages, 5 sans répétition) : silencieuse, elle resonne dans N minutes.

Sans réponse, la sonnerie se tait à la fin de sa durée ; avec une répétition, elle resonne N minutes plus tard, et ainsi de suite jusqu’à « Arrêter » (le toast indique « Sonne à nouveau à HH:MM » et n’offre plus que « Arrêter » et ses liens) ; sans répétition, le toast reste, silencieux, jusqu’à « Arrêter ». Plusieurs alarmes peuvent sonner en même temps : chacune a son toast et ses boutons. Un lien du toast (« Voir l’agenda »…) le garde. L’état d’une sonnerie (en train de sonner, en attente, arrêtée) survit à un rechargement et se retrouve dans les autres onglets et appareils (suivi chaque minute) : « Arrêter » comme « Répéter dans N min » faits ailleurs sont suivis, et une sonnerie remontrée (sans son tant qu’une répétition n’est pas due) garde son lien et retrouve « Marquer comme faite » (rappel de l’occurrence en cours d’une routine de l’espace ouvert : le moment du rappel, le premier non coché pour un « À HH:MM ») et « Ouvrir la fiche » (anniversaire de l’espace ouvert), une fois les routines et les anniversaires chargés ; elle est oubliée 6 heures après son dernier changement.

### Réglages de la sonnerie

Dans « Mon compte », section « Sonnerie des alarmes », pour tous les espaces : durée, boucle, répétition, sonnerie (avec « Écouter », comme partout où une sonnerie se choisit : rappels, minuteurs, temps morts, minuteurs enregistrés ; « Écouter » la joue une fois depuis le clic, « Celle des réglages » joue la sonnerie des réglages de l’utilisateur), « Sonner hors de l’app » et ses appareils (voir [Mon compte](../cross-cutting/account.md)). Six sonneries générées par l’app : Carillon, Bip, Marimba, Cloche, Réveil, Harpe.

### Hors de l’app (notifications push)

Avec « Sonner hors de l’app » et un appareil ajouté, ce qui sonne quand l’app est fermée (alarmes, rappels, minuteurs, de tous les espaces) arrive en notification sur les appareils (Android Chrome visé, l’app installée ou non) : le son et la vibration du système, une fois par envoi, avec le titre et les lignes du toast, et deux boutons « Arrêter » et « Répéter dans N min ». Le serveur la renvoie à chaque répétition des réglages jusqu’à « Arrêter » (la nouvelle remplace l’ancienne). Toucher la notification ouvre l’app sur la page de son lien, dans son espace. La sonnerie choisie et la boucle ne jouent que dans l’app ouverte : un onglet visible reçoit la sonnerie poussée et la fait sonner lui-même (pas de notification). Délai : 30 secondes après l’heure au moins (l’app ouverte sonne d’abord), plus le réveil du serveur (jusqu’à quelques minutes sur l’hébergement) ; au réveil, ce qui est dû depuis 6 heures au plus est envoyé. Règles : [Alarmes, hors de l’app](../../business-rules/activities/alarms.md#hors-de-lapp-notifications-push).

### Alarmes

- Planifiées (`REMINDER`, `NOT_TRACKING`) : à leur heure ; une occurrence manquée (application fermée) sonne à l’ouverture si elle date de moins de 6 heures. Une occurrence n’est sonnée qu’une fois ; `NOT_TRACKING` ne sonne pas si un chrono au moins tourne dans l’espace de l’alarme (ceux des autres espaces ne comptent pas ; l’occurrence est quand même comptée comme passée) ; tant que la liste des chronos n’est pas chargée (réseau coupé à l’ouverture), elle attend : ni sonnée, ni comptée comme passée.
- `TRACKING_DURATION` : à chaque multiple de la durée de chacun des chronos en cours (hors pause ; plusieurs chronos à la fois) qui portent sur la tâche de l’alarme, sinon sur son projet ou l’un de ses sous-projets ; une alarme sans tâche ni projet compte tous les chronos. Les paliers déjà franchis à la première vérification ne sonnent pas.
- Toast : icône d’alarme, libellé, note, lien vers la tâche (« Projet #12 Libellé ») ou le projet.

### Rappels des tâches, des routines et des évènements

Les rappels (« Rappels », 10 au plus, de types mêlés : « Au début », « N min avant », « À HH:MM le jour J », « N jours avant, à HH:MM » (1 à 30 jours)) fonctionnent de la même façon partout, en heure de Paris, au plus 6 heures en retard, quel que soit l’espace ouvert ; ils sont à côté des alarmes, qui restent. Pour les évènements, ils se comptent aussi depuis la **fin** ; pour les routines, depuis le début ou la fin du jour de l’ouverture ou de celui de l’échéance. L’éditeur a **une ligne par rappel** : « Ajouter un rappel », « Retirer » ; sur chaque ligne, « Le jour J » (une heure le jour même ; « Chaque jour » pour une tâche), sinon un nombre et son unité (« min », « h », « jours ») suivis de « avant », « Depuis » (évènements : « le début » / « la fin » ; routines : « le début de l’ouverture », « la fin de l’ouverture », « le début de l’échéance », « la fin de l’échéance »), et « à » une heure pour un rappel à une heure ; les erreurs sous les champs une fois quittés ; « Sonneries » replié sous la liste.

- Évènements : « Au début », minutes avant le début (24 heures au plus ; journée entière : minuit du premier jour), ou à une heure du premier jour ou de N jours avant ; de même depuis la fin (la fin de l’évènement ; journée entière : minuit après le dernier jour ; « À HH:MM » le dernier jour) ; les occurrences d’hier à J+31 sont rechargées toutes les 5 minutes ; une occurrence annulée ne sonne pas. Toast : libellé, « Journée entière » ou date et heure, lieu ; lien « Voir l’agenda ».
- Routines : minutes (24 heures au plus) avant le début ou la fin de chaque moment non coché (« dès » / « jusqu’à » ; sans heure, de 0 h à minuit), le jour de l’ouverture ou celui de l’échéance de l’occurrence, ou à une heure de l’un de ces jours ou de N jours avant (une fois par occurrence) ; jamais un jour de l’ouverture où sa condition ne permet aucun moment (un jour où « Ma journée » ne la montre pas) : ceux comptés depuis l’ouverture (« À HH:MM », « N jours avant », début et fin de l’ouverture) comptent depuis le premier jour de l’ouverture où un moment est permis, pour chaque moment permis ce jour-là à ses heures de ce jour-là ; reporté au prochain moment libre pendant un évènement qui occupe ses assignés ou un créneau « Indisponible » de l’espace (à sa fin ; dans l’app pour l’espace ouvert, et hors de l’app) ; pour l’occurrence en cours tant qu’elle n’est pas faite et pour la suivante ; pendant un évènement qui occupe ses assignés, le rappel attend le prochain moment libre. Toast : libellé, horaires du moment et lieu ; actions « Marquer comme faite » (occurrence en cours : ouvre « Faite le » dans le panneau latéral, comme partout où une routine se coche) et « Voir les routines ». Voir [Routines](routines.md).
- Tâches : à une heure seulement, à une ou plusieurs heures du jour, chaque jour où elle est à faire, de son premier jour à faire (l’ouverture, ou son « Début » : débutée, ou à venir après l’ouverture ; rien avant un « Début » à venir) à l’échéance (le jour de l’échéance seulement sans ouverture ni début) que ses « Horaires » permettent, ou une fois N jours avant l’échéance (une échéance ou une sonnerie un jour exclu : le dernier jour permis avant) ; aucun sans échéance ; une tâche fermée ou archivée ne sonne pas. Toast : libellé, « Échéance » ; lien vers la tâche. Voir [Tâches](tasks.md).
- Éphémérides : leurs rappels (panneau d’une éphéméride) comptent depuis le premier jour de chaque suite de jours qu’elle couvre (minuit pour une journée entière) ; une éphéméride archivée ne sonne pas. Toast : libellé, jour ; lien « Voir l’agenda ».
- Anniversaires : les « Rappels d’anniversaire » d’un membre de l’équipe ou du foyer ou d’une relation (le jour même ou N jours avant, à une heure). Toast : « Anniversaire de Paul — 40 ans » (l’âge quand l’année de naissance est connue), le jour ; action « Ouvrir la fiche ». Voir [Personnes](../../business-rules/cross-cutting/people.md#coordonnées-date-de-naissance-anniversaire).

### Plusieurs onglets

Une occurrence n’est sonnée que par un seul onglet (de n’importe quel espace) : le premier qui la réclame dans le stockage du navigateur ; de même pour chaque répétition. Les autres onglets montrent son toast (à la minute suivante au plus tard) ; « Arrêter » ou « Répéter » dans l’un vaut aussitôt pour les autres.

### Notifications des autres espaces

Pour chaque autre espace, le composant `ElsewhereNotifier` fait toujours sonner ses alarmes (rechargées chaque minute) et les rappels de ses évènements, tâches, routines, éphémérides et anniversaires (rechargés toutes les 5 minutes ; un anniversaire ouvre l’agenda de cet espace), sans choix de l’espace ; ses nouveaux mails selon son réglage « Nouveaux mails » (voir [Espaces](../cross-cutting/workspaces.md)). Les rappels d’une routine d’un autre espace n’attendent pas un moment libre et ne proposent pas « Marquer comme faite ». Le toast indique « Espace « X » » et ses liens ouvrent cet espace.

## Différences PRO / PERSO

Aucune : les alarmes fonctionnent de la même façon dans les deux genres d’espace.
