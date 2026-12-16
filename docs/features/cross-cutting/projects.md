# Projets et clients

Ce que l’utilisateur peut faire avec les clients et les projets : la barre latérale (arbre, favoris, archives), les pages d’un client et d’un projet, leurs formulaires, et la page « Paramètres ». Code web : `apps/web/src/features/projects/` (voir [Projets, code web](../../web/features/cross-cutting/projects.md)) ; règles : [Règles des projets](../../business-rules/cross-cutting/projects.md).

## Différences PRO / PERSO

- Espace **PRO** : clients et projets ; un projet racine peut être rattaché à un client ou rester « Sans client ».
- Espace **PERSO** : pas de clients. La barre latérale montre les projets directement (section « Projets » seulement s’il y a des favoris ou des archives, voir plus bas), le formulaire de projet n’a pas de champ « Client », la page d’un projet n’a pas l’onglet « Facturation » ni la mention « Sans client », la page d’un client affiche « Indisponible dans un espace personnel » (voir [Espaces](workspaces.md)).

## Barre latérale

Composant `Sidebar`, à gauche de l’application.

### Menu

- « Accueil » (`/`).
- Groupes repliables, fermés au départ ; l’état de chaque groupe est gardé par fenêtre ; le groupe de la page ouverte se déplie, et est surligné s’il est replié :
  - « Activités » : « Ma journée » (sans pastille), « Tâches » (pastille : nombre de tâches faisables maintenant de la vue par défaut de la page « Tâches », comme la section « Maintenant » de la carte de l’accueil, sans vue celles de mes tâches du jour ; pleine et en couleur de retard si certaines sont en retard), « Routines » (pastille : moments faits aujourd’hui sur ceux qu’aujourd’hui montre — faits ce jour-là, et pas encore faits ouverts ce jour-là, et ceux des routines en retard, comme « Ma journée » les liste, sans ceux des routines archivées ni des routines qui ont des sous-routines, ni ceux des occurrences annulées —, « 3/7 » ; verte quand tout est fait), « Agenda » (pastille : évènements du jour, journée entière comprise, hors annulés), « Chronos » (pastille : temps du jour, « 2 h 30 », chronos en cours comptés en direct ; rouge quand un chrono tourne), « Alarmes » (pastille : temps jusqu’à la prochaine sonnerie, « 12 min », « 2 h », « 3 j », recalculé chaque minute : rappels des évènements, tâches, routines, éphémérides et anniversaires, alarmes programmées, paliers des chronos en cours, fins des minuteurs, comme le centre des alarmes).
  - Les pastilles « Tâches », « Routines », « Agenda » et « Chronos » suivent le jour : à minuit elles passent au nouveau jour d’elles-mêmes, sans recharger ni changer de page.
  - Une pastille sans valeur (0, rien de prévu) ne s’affiche pas ; chacune a un libellé pour les lecteurs d’écran (« 5 tâches faisables maintenant », « Prochaine sonnerie dans 12 min »…).
  - « Économat » : « Achats », « Listes », « Inventaire ».
  - « Finances » : « Facturation » (absente en PERSO), « Trésorerie » (pastille : solde du jour des comptes ouverts, orange s’il est négatif).
  - « Ressources » : « Mails » (pastille du nombre de non lus), « Documents », « Tableaux de bord ».
- « Paramètres » en bas.

### Recherche, tri, création

- Champ « Rechercher » (clients et projets, sans tenir compte des accents ni de la casse) ; un client trouvé garde tous ses projets, un projet trouvé garde tous ses sous-projets, et les parents d’un projet trouvé restent affichés. Pendant une recherche, toutes les branches sont dépliées ; « Aucun résultat. » si rien ne correspond. Bouton « Effacer la recherche ».
- Menu « Trier » : « Ordre manuel » (par défaut) ou « Alphabétique ». Le choix est gardé par fenêtre.
- Bouton « Créer » : « Nouveau client » (PRO seulement) et « Nouveau projet ».

### Sections

| Section       | Contenu                                                                                                                                                                                                            | Affichage                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| « Favoris »   | clients favoris avec leurs projets actifs, projets favoris avec leurs sous-projets actifs, sous leur client et leurs parents (affichés en grisé comme contexte) ; les projets sans client directement, après les clients | seulement s’il y a au moins un favori                                                                                                 |
| « Clients »   | PRO : clients actifs avec leurs arbres de projets actifs, rien d’autre                                                                                                                                              | toujours en PRO ; état vide « Aucun client pour le moment. » avec les boutons de création ; masquée pendant une recherche qui ne trouve que des projets sans client |
| « Projets »   | PRO : projets actifs sans client, au même niveau que « Clients ». PERSO : tous les projets actifs, directement                                                                                                       | PRO : seulement s’il y a des projets sans client (et pendant le glisser d’un projet). PERSO : seulement s’il y a des favoris ou des archives ; sinon les projets sont directement dans la barre, sans en-tête de section ; état vide « Aucun projet pour le moment. » avec le bouton de création |
| « Archives »  | clients archivés avec leurs projets, projets archivés avec leurs sous-projets, sous leur client et leurs parents (en contexte) ; les projets archivés sans client directement, après les clients (en PERSO : les projets directement) | seulement s’il y a des archives ; fermée par défaut                                                                                   |

- Aucun groupe intermédiaire : pas de « Sans client » ni de « Tous les projets » ; un projet sans client est au premier niveau de sa section.
- Chaque section se replie par son titre (sans compteur) ; son menu « … » propose les créations (« Nouveau client » et « Nouveau projet » pour « Clients », « Nouveau projet » pour « Projets ») et « Tout développer » / « Tout réduire » de ses nœuds. L’ouverture des sections et le pliage de chaque nœud sont gardés.

### Lignes de l’arbre

- Un clic ouvre la page du client (`/clients/:id`) ou du projet (`/projects/:id`) ; la ligne de la page ouverte est surlignée ; un élément archivé est grisé.
- Double-clic : renommer (formulaire « Renommer le client » / « Renommer le projet » dans le panneau latéral).
- Menu « … » ou clic droit :
  - client actif : « Ajouter un projet » ;
  - projet actif sous la profondeur maximale : « Ajouter un sous-projet » ;
  - « Tout développer » / « Tout réduire » s’il a des enfants ;
  - élément actif : « Modifier », « Ajouter aux favoris » (étoile grise vide) / « Retirer des favoris » (étoile jaune pleine) ;
  - « Archiver » / « Restaurer » (« avec ses projets et ses contacts » pour un client) et « Supprimer ».

### Glisser-déposer (« Clients » et « Projets »)

Disponible en ordre manuel, hors recherche, et pas sur écran tactile ni téléphone.

- Un client se déplace parmi les clients.
- Un projet se déplace avec ses sous-projets : verticalement pour choisir la place, horizontalement pour choisir le niveau (sous le projet du dessus, ou au même niveau), dans la limite de 5 niveaux. Posé sous un client, il lui est rattaché ; posé dans « Projets », il est détaché de son client ; ses sous-projets suivent le client. Pendant le glisser d’un projet, la section « Projets » s’affiche même vide, et les lignes d’une section repliée ne sont pas des places.
- Erreur éventuelle : toast d’erreur.

## Page d’un client

Route `/clients/:id` (PRO seulement). Composant `ClientPage`.

- En-tête : avatar (logo ou initiales sur sa couleur), nom, badge « Archivé », nombre de projets, bouton étoile « Favori » (client actif : étoile grise vide, jaune pleine quand c’est un favori ; un clic bascule, infobulle « Ajouter aux favoris » / « Retirer des favoris »), bouton « Nouveau projet » (client actif), menu « … » (archiver / restaurer, supprimer).
- Section « Projets » : liste encadrée de ses projets et sous-projets en retrait, actifs puis archivés, avec avatar, statut et badge « Archivé ». Chaque projet replie ses sous-projets ; les projets actifs se déplacent par leur poignée : en haut d’une ligne = avant, en bas = après, au milieu = dedans (en dernier), dans la limite de profondeur. État vide « Aucun projet pour ce client. ».
- Documents de facturation du client et de ses projets (et sous-projets) : voir [Facturation](../finances/accounting.md).
- Panneau des paramètres (« Paramètres du client »), deux onglets : « Facturation » (coordonnées, prestations, contacts : voir [Facturation](../finances/accounting.md)) et « Nom, couleur et icône » (formulaire du client).
- Client inconnu : page « Introuvable », « Ce client n’existe pas ou a été supprimé. ». Chargement : squelette.

## Page d’un projet

Route `/projects/:id`. Composant `ProjectPage`. L’onglet est dans l’adresse (`?tab=`). Projet inconnu : page « Introuvable », « Ce projet n’existe pas ou a été supprimé. ».

### En-tête

Avatar, libellé, badge « Archivé », fil d’Ariane (client ou « Sans client » en PRO, puis les projets parents, chacun cliquable), bouton étoile « Favori » (élément actif : étoile grise vide, jaune pleine quand c’est un favori ; un clic bascule, infobulle « Ajouter aux favoris » / « Retirer des favoris »), bouton « Nouveau sous-projet » (projet actif sous la profondeur maximale), menu « … » (archiver / restaurer, supprimer).

### Onglets

| Onglet          | Contenu                                                                                                                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Aperçu »      | statut, catégories, début, fin ; liste « Sous-projets » ; « Description » en Markdown (« Aucune description. ») ; tableau de bord du projet ([Tableaux de bord](../resources/dashboards.md)) |
| « Tâches »      | tâches du projet et de ses sous-projets ; création dans ce projet s’il est actif ; vide : « Aucune tâche dans ce projet. » ([Tâches](../activities/tasks.md))                                |
| « Routines »    | routines du projet et de ses sous-projets ([Routines](../activities/routines.md))                                                                                                            |
| « Achats »      | listes d’achats du projet et de ses sous-projets (par leur propre projet, leurs tâches ou les routines de leurs occurrences), puis, sous « Commandes », ses commandes et celles de ses sous-projets (par leur propre projet) ; une nouvelle liste ou commande y est dans le projet d’avance ([Achats](../supplies/shopping.md)) |
| « Listes »      | listes du projet ([Listes](../supplies/lists.md))                                                                                                                                           |
| « Temps »       | temps passé ([Temps](../activities/time.md))                                                                                                                                                 |
| « Facturation » | PRO seulement ([Facturation](../finances/accounting.md))                                                                                                                                     |
| « Mails »       | mails liés ([Mails](../resources/mail.md))                                                                                                                                                   |
| « Ressources »  | fichiers et liens du projet (maquettes, dépôts, cahiers des charges…) : ajout, renommage, note, ordre, suppression ; un PDF ou une image s’ouvre dans la visionneuse ([Fichiers](files.md))  |

Changer d’onglet efface la vue et la tâche ouverte de l’onglet précédent, et garde le panneau des paramètres ouvert (voir plus bas).

### Paramètres du projet

Panneau « Paramètres du projet », une section à la fois :

- d’abord, seulement depuis l’onglet concerné, les paramètres de l’espace propres à cet onglet, sous la ligne « Ces paramètres valent pour tout l’espace, pas seulement pour ce projet. » (les mêmes que sur la page de chaque fonctionnalité, voir [Paramètres](settings.md#où-chaque-section-apparaît)) : « Tâches » (paramètres des tâches, automatisations et colonnes des nouvelles vues comprises, [Tâches](../activities/tasks.md)), « Routines », « Achats », « Listes », « Temps » (la semaine de l’espace), « Facturation » (suivi et société, PRO), « Mails » (boîtes et drapeaux) ; « Aperçu » et « Ressources » n’en ont pas ;
- « Jalons », « Sprints » : seulement depuis l’onglet « Tâches » (ils ne servent qu’aux tâches) ;
- « Contributeurs » : contributeurs rattachés au projet ([Personnes](../../business-rules/cross-cutting/people.md)) ;
- « GitHub » : liaison au tableau GitHub ([GitHub](github.md)) ;
- « Projet » : formulaire du projet.

Le panneau s’ouvre sur sa première section (les paramètres de l’onglet affiché s’il en a, sinon « Contributeurs ») ; changer d’onglet garde une section du projet quand le nouvel onglet la montre, et passe sinon à la première section du nouvel onglet. Les anciennes adresses `?tab=settings` ou `?tab=<section>` ouvrent le panneau sur la section (`?tab=taskSettings`, `?tab=milestones`, `?tab=sprints` : sur l’onglet « Tâches »).

## Formulaires

Ouverts dans le panneau latéral (création, « Modifier ») ou dans le panneau des paramètres de la page (sans « Annuler »).

### Client (« Nouveau client » / « Modifier le client »)

| Champ   | Détail                                      |
| ------- | ------------------------------------------- |
| « Nom » | requis, 250 caractères                      |
| Couleur | facultative (« Aucune »)                    |
| Icône   | image facultative (logo, affiché en entier) |

Un nouveau client : bouton « Créer le client », toast « Client créé. ». Un client existant (son panneau, l’onglet « Nom, couleur et icône » de sa page) s’enregistre champ par champ : le nom en le quittant, la couleur dès qu’elle est choisie dans le nuancier (tapée : en la quittant), l’icône dès qu’elle est choisie ou retirée ; « Enregistrement… » / « Enregistré » en haut, sans bouton ; un client archivé est en lecture seule.

### Projet (« Nouveau projet », « Nouveau sous-projet », « Modifier le projet »)

| Champ              | Détail                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| « Libellé »        | requis, 250 caractères                                                                                                               |
| « Projet parent »  | facultatif (« Aucun (projet racine) ») ; propose les projets actifs hors de son propre sous-arbre et laissant la place à ses niveaux |
| « Client »         | PRO seulement, facultatif (« Sans client ») ; désactivé et « Hérité du projet parent. » quand un parent est choisi                   |
| « Statut »         | facultatif (« Aucun »), avec création à la volée                                                                                     |
| Couleur            | facultative                                                                                                                          |
| « Catégories »     | plusieurs, avec création à la volée                                                                                                  |
| « Dates »          | période en un seul champ, chaque bout facultatif (« Dès le début » / « Jusqu’à la fin ») ; la fin doit suivre le début              |
| « Description »    | Markdown, 65 536 caractères                                                                                                          |
| Icône              | image facultative                                                                                                                    |

Défauts à la création : le client ou le parent d’où l’action est lancée. Un nouveau projet : bouton « Créer le projet », toast « Projet créé. ». Un projet existant (son panneau, l’onglet « Projet » de ses paramètres) s’enregistre champ par champ : chaque champ dès qu’il change (libellé et description en les quittant ; la couleur dès qu’elle est choisie dans le nuancier, tapée en la quittant ; seuls les champs changés sont envoyés : l’icône n’est pas renvoyée) ; « Enregistrement… » / « Enregistré » en haut, sans bouton ; un projet archivé est en lecture seule.

## Actions et confirmations

- **Favori** : toast « « X » ajouté aux favoris. » / « retiré des favoris. » avec « Annuler ».
- **Archiver / restaurer** : avec toast d’annulation (règle commune, voir [Archivage](../../business-rules/cross-cutting/archiving.md)). Un élément archivé est en lecture seule : ni « Modifier », ni favori, ni ajout de projet.
- **Supprimer un client** (fenêtre « Supprimer le client ») : un client qui a des documents comptables ne se supprime pas : la fenêtre le dit d’abord (« Ce client a des documents comptables : archivez-le plutôt. », puis « Le client « X » ne peut pas être supprimé : ses N documents comptables le gardent (acheteur, numéros). Archivé, il quitte les listes sans rien perdre. ») et propose « Archiver » (le client archivé avec ses projets et ses contacts, comme depuis son menu : toast « Client « X » archivé avec ses projets et ses contacts. » avec « Annuler » ; pas sur un client déjà archivé) et « Fermer ». Pendant ce compte, les textes attendent (squelette), « Annuler » reste et « Supprimer » est désactivé ; si le compte échoue (toast d’erreur), la fenêtre propose la suppression comme d’habitude et le serveur la refuse alors avec le même message. Sinon, risque « Le client « X » sera supprimé définitivement. Pour le retirer de la liste sans perdre ses données, archivez-le plutôt. Cette action est irréversible. » ; s’il a des projets, choix « Que faire de ses N projets ? » : « Les conserver, sans client » (par défaut ; un projet dont un projet sans client porte déjà le libellé devient « Site (2) ») ou les supprimer, le risque devenant alors « Le client « X » et ses N projets (avec leurs sous-projets) seront supprimés définitivement. » suivi de ce que les projets emportent, compté à ce choix (comme pour un projet ci-dessous ; « leurs », « avec eux » pour plusieurs projets). Toast « Client « X » supprimé. ».
- **Supprimer un projet** (« Supprimer le projet ») : « Le projet « X » [et ses N sous-projets] sera supprimé / seront supprimés définitivement. Pour le retirer de la liste sans perdre de données, archivez-le plutôt. » puis ce qui part et ce qui reste, comptés à l’ouverture de la fenêtre (un squelette pendant le compte, « Supprimer » désactivé jusque-là, puis focalisé), en deux listes, sans les sortes qui n’ont rien : « Ce qui est supprimé avec lui : » (« avec eux » avec des sous-projets) « ses 3 jalons », « son sprint », « son lien GitHub », « ses 4 vues », « ses 2 tableaux de bord », « ses ressources », « ses mails liés », « son dossier de recherche de mails », « ses 5 temps passés rattachés à rien d’autre (non facturés) », « les 2 commentaires de ces temps » ; « Ce qui reste, sans projet : » « ses 12 tâches (elles perdent leur numéro, leur jalon, leurs sprints, leur lien GitHub et leurs liens avec les tâches restées dans un projet) », ses routines, évènements, alarmes, listes, listes d’achats et commandes (par leur propre projet), documents de facturation, mouvements de trésorerie, envois programmés, « ses 4 autres temps passés » (« autres » seulement à côté de temps supprimés) ; avec des sous-projets, « leur » / « leurs » ; puis « Cette action est irréversible. ». Le compte échoue : toast d’erreur, et la fenêtre reste utilisable avec la phrase sans nombres (« Ses jalons, sprints, lien GitHub, vues, tableaux de bord, ressources, mails liés, dossiers de recherche de mails et temps passés rattachés à rien d’autre (non facturés) sont supprimés avec lui. Ses tâches ne sont pas supprimées : … ; ses routines, évènements, alarmes, listes, autres temps passés, documents de facturation, mouvements de trésorerie et envois programmés restent, sans projet. »). Toast « Projet « X » supprimé. ».
- Après la suppression de l’élément affiché, retour à l’accueil.

## Page « Paramètres »

Route `/settings`, onglet dans l’adresse (`?tab=`). Contenu de chaque section : voir aussi [Paramètres](settings.md).

| Onglet                                                            | Contenu                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Projets »                                                       | « Statuts de projet » (« Un projet a au plus un statut. L’ordre est celui des listes de sélection. ») et « Catégories » (« Un projet peut avoir plusieurs catégories. » ; celles utilisables pour les projets, en arborescence, partagées avec les autres fonctionnalités : [Catégories](../../business-rules/cross-cutting/categories.md)) : libellé, couleur, image, ordre, archivage, suppression, avec le nombre de projets qui les utilisent |
| « Équipe et contributeurs » (« Foyer et contributeurs » en PERSO) | équipe, relations, contributeurs ([Personnes](../../business-rules/cross-cutting/people.md))                                                                                                                                                                                             |
| « Lieux »                                                         | lieux et zones ([Lieux](geo.md))                                                                                                                                                                                                                                                         |
| « Catégories »                                                    | toutes les catégories de l’espace, en arborescence, une colonne par usage (Évènements, Tâches, Routines, Projets, Listes, Trésorerie, Achats) cochée sur place ([Catégories](../../business-rules/cross-cutting/categories.md#dans-le-web)) |
| « GitHub »                                                        | connexion et logins ([GitHub](github.md))                                                                                                                                                                                                                                                |
| « Espaces »                                                       | gestion des espaces ([Espaces](workspaces.md))                                                                                                                                                                                                                                           |

Anciennes adresses redirigées : `?tab=tracking` et `?tab=company` vers les paramètres de la facturation (accueil en PERSO), `?tab=calendar` vers ceux de l’agenda, `?tab=mail` vers ceux des mails, `?tab=tasks` vers ceux des tâches.
