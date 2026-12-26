# Règles d’expérience utilisateur

Ordo est un logiciel métier, utilisé toute la journée : on fait de l’UX, très peu d’UI. Ces règles valent pour tous les écrans ; chaque changement les suit, et une relecture les vérifie sur ce qu’elle touche. Les écarts relevés sont dans [Écarts relevés](discrepancies.md#expérience-utilisateur). Les composants qui les portent sont décrits dans le [code web](README.md#code-web).

## Le contenu d’abord

- Le contenu passe avant tout. Les titres, la navigation, la recherche, les filtres, les tris et les barres d’outils restent lisibles et reconnaissables comme tels, mais ne prennent jamais trop de place au contenu : en-têtes et barres compacts, pas de grand titre ni de bande vide.
- Les vues et la barre d’outils d’un tableau tiennent sur une seule ligne ; ce qui déborde défile, avec des boutons de navigation.
- Un en-tête est grand seulement sur une page d’accueil (l’Aperçu d’un projet, d’un client) ; ailleurs il reste, pour identifier le contenu, mais dense : une ligne, logo moyen, nom, actions.
- Ce qui est déjà affiché n’est pas répété (un nom dans la barre de l’application et dans la page, un titre qui redit l’onglet).
- Une phrase d’explication d’un écran va dans son état vide, pas en permanence au-dessus du contenu.
- L’espacement vertical des pages est le pas vertical du système (`--onoko-vertical-step`, 1.5rem), le même partout.

## Toujours visible, replié au besoin

- Les actions essentielles (ajouter, modifier, modifier en masse, supprimer, annuler…) et les informations qui identifient le contenu restent visibles à l’écran en permanence, quand sa taille le permet (le libellé d’un formulaire reste en haut quand il défile).
- Quand il y a beaucoup d’informations, elles se replient : groupes d’un panneau, cartes d’un panneau « Paramètres », exceptions d’une répétition. Jamais les informations essentielles : identification, description, commentaires.
- Replié, un groupe montre ce qu’il contient dans son titre, sur une ligne : deux valeurs au plus puis « +N » ; une liste de personnes ou d’éléments : le nombre seul ; coupé par « … », le résumé entier en infobulle ; un groupe vide n’a pas de résumé.
- Une liste longue montre ses premiers éléments puis « + X … » qui développe (la synthèse des exceptions : 5, ou 4 et « + X exceptions »).

## Peu de clics, rien à chercher

- Une action se fait en 3 clics au plus, et on n’a jamais à se demander où ni comment la faire : l’action est là où est son contenu.
- De rares exceptions arbitrent entre ce parcours et le poids des formulaires : la répétition et ses exceptions restent dans leur modale, hors des formulaires de routine et de tâche, déjà chargés.
- On crée sur place : une ligne dans un tableau, une carte dans une colonne, une sous-tâche dans sa liste, sans ouvrir de formulaire complet (qui reste accessible ensuite).
- Partout où il y a une liste, ses éléments se sélectionnent et se changent en masse.
- Les valeurs par défaut viennent du contexte : créer depuis un projet, un jour de l’agenda, « Ma journée » préremplit ce qu’on sait déjà (le projet, le jour et l’heure, aujourd’hui).
- On retrouve tout comme on l’a laissé : filtres, tris, onglets, groupes repliés, colonnes, par utilisateur et par page.
- Chaque élément et chaque vue a son adresse : le retour du navigateur fonctionne, une tâche ou une vue filtrée se partage et se met en favori.

- Chaque action est à la même place partout : « Nouveau… » en haut à droite, le menu « … » au même endroit, la sélection en masse dans la même barre. Quand le contenu d’une page est un tableau, son « Nouveau… » est dans la barre de ce tableau (pas dans l’en-tête de la page), qui reste en haut, avec l’en-tête des colonnes, pendant que la page défile ; un onglet par tableau : chaque barre a l’ajout de ce qu’elle liste.
- Après une création ou une modification, on voit le résultat : l’élément est mis en évidence, la liste défile jusqu’à lui, le panneau reste ouvert sur lui.
- Le contexte reste visible : l’espace (PRO / PERSO) et l’élément en cours s’identifient toujours, pour ne jamais créer au mauvais endroit.
- Rien n’interrompt sans raison : aucune fenêtre ne s’ouvre seule ; ce qui arrive (rappels, alarmes) passe par les notifications et les sonneries prévues.

## Comme les outils qu’on connaît

- Ordo suit les habitudes que donnent les applications utilisées massivement : un mail s’écrit comme dans une messagerie connue, un document s’édite comme dans un traitement de texte connu, un agenda se manipule comme un agenda connu. Mêmes fonctions, même disposition, mêmes gestes.
- On ne s’en écarte que quand ces habitudes sont insuffisantes pour le besoin, et l’écart est alors voulu et écrit.

## Où se trouvent les formulaires

- Un formulaire s’ouvre dans le panneau latéral, enregistré champ par champ.
- Enregistrement automatique : chaque champ s’enregistre en le quittant, sans bouton « Enregistrer » ; fermer le panneau ou changer de page ne perd rien.
- Seul le champ changé est envoyé, jamais l’élément entier ; l’élément enregistré s’affiche tel que le serveur le rend, et seul ce que le champ change ailleurs est rechargé (un libellé ne recharge rien d’autre).
- Des champs qui ne valent qu’ensemble (plusieurs, ou tous : la connexion d’une boîte mail, la date et les heures d’une occurrence) ont un bouton « Enregistrer » qui les envoie ensemble ; un tel groupe n’est jamais envoyé à chaque modification de l’un d’eux.
  - Fermer le panneau (ou quitter la page) enregistre un groupe changé s’il est valide ; invalide, le panneau reste ouvert, l’erreur sous le champ ; quand il ne peut pas rester ouvert (page changée, panneau remplacé, fermé une deuxième fois), une notification d’erreur, qui reste, dit ce qui n’a pas été enregistré et pourquoi.
  - De même pour un panneau dont tous les champs ne valent qu’ensemble (le jour et les heures d’un créneau ou d’une occurrence de routine depuis l’agenda) : le fermer sans « Enregistrer » enregistre le changement valide, pour la portée choisie à l’ouverture ; les questions que l’enregistrement peut poser (occurrences de routines perdues, nouvelle règle d’un cas le dernier jour du mois, même jour) sont posées une fois le panneau fermé : refusées, rien n’est changé, et une notification d’erreur, qui reste, le dit ; son issue (réussite, échec) est dite en toast. Pendant un enregistrement, ses champs, « Supprimer » et « Annuler » sont désactivés (rien de saisi entre-temps n’est perdu, jamais deux écritures à la fois). Un « Enregistrer » qui échoue garde la saisie comme non enregistrée : fermer le panneau la renvoie (une nouvelle tentative, son échec dit une fois, en toast). Devenu non modifiable ailleurs alors qu’il est changé (archivé), le changement est retiré et une notification d’erreur, qui reste, le dit. Supprimer ou annuler l’élément depuis le panneau abandonne le changement une fois la suppression ou l’annulation choisie ; refusée, le panneau reste ouvert avec la saisie ; une question suivante refusée, le panneau fermé, dit le changement abandonné par la même notification. Le focus revient, après un enregistrement, à l’élément qui l’avait. Rien ne disparaît sans que l’utilisateur le voie.
  - Un champ dont le changement vide un groupe l’envoie vidé avec lui (le statut ou le sens d’un mouvement, avec les documents qu’il réglait).
  - Exception : deux champs côte à côte d’une même valeur, dont un envoi intermédiaire est sans effet, partent en quittant le montant, sans « Enregistrer » : le montant et le type (% ou devise) d’une remise ou d’un acompte ; le type changé sur un montant déjà là part aussitôt ; le type de l’acompte ou de la remise générale n’est jamais envoyé sans montant, quelle que soit la voie (changement, champ quitté, Entrée, panneau fermé) : il reste dans le formulaire ; la remise d’une ligne garde son type, enregistré avec la ligne, même sans montant.
- L’état de l’enregistrement se voit : en haut du panneau, assez grand (1rem), « Enregistrement… » clignote pendant l’enregistrement, « Enregistré » passe en vert quelques secondes. Un panneau fermé (ou une page quittée) avant la fin de son enregistrement, y compris celui d’un texte tapé sans quitter le champ, que sa fermeture lance, laisse une notification : « Enregistrement… », puis « Enregistré. » ou l’erreur.
- Ce qui change ailleurs (un autre onglet, une autre personne) apparaît sans recharger ; un champ en cours de saisie n’est jamais écrasé.
- Une valeur héritée d’un parent est grisée, avec « Hérité de … » et « Rétablir l’héritage », partout de la même façon.
- Un formulaire très simple se modifie sur place, dans sa carte ou sa ligne : alarmes, minuteurs, catégories et autres listes de réglages.
  - Exception : un élément d’une liste de réglages créé depuis un choix (une catégorie, une unité, un magasin tapés dans le champ d’un formulaire) a son formulaire dans le panneau latéral, par-dessus le formulaire en cours : il n’a pas de ligne où se faire sur place.
- Une modale ne sert qu’à confirmer, sauf :
  - le sous-formulaire d’un champ ouvert depuis le panneau (répétition, exceptions, horaires) ;
  - l’aperçu d’un élément en lecture (un évènement, une occurrence de routine, une tâche de l’agenda), avec « Modifier » qui ferme la modale et ouvre le panneau ;
  - l’aperçu d’un fichier en lecture (un PDF ou une image : un devis signé, une pièce jointe), comme dans une messagerie ou un espace de fichiers connus.
- Les boutons d’une modale ou d’un formulaire du panneau (le panneau latéral, la barre des paramètres) sont dans son pied, toujours visible : le contenu défile au-dessus.

## Annuler plutôt que confirmer

- Une action réversible se fait tout de suite, avec un toast « Annuler » (archiver, déplacer, cocher…).
- Exception : une action réversible qui touche plus qu’on ne voit est annoncée d’abord, puis se fait avec un toast « Annuler » : un usage décoché sur une catégorie dont des sous-catégories l’ont aussi, « Retirer des tâches » d’une catégorie (voir [Catégories](business-rules/cross-cutting/categories.md#dans-le-web)).
- Seule une action irréversible demande une confirmation, qui explique les risques et chiffre ce qui sera perdu (commentaires, coches, liens, temps…) ; ses boutons, en bas à droite : « Confirmer » puis « Annuler », qui prend le focus à l’ouverture (sauf un champ du dialogue qui le prend) : Entrée aussitôt ne détruit rien.
- Supprimer n’est jamais archiver, et archiver n’est jamais supprimer.
- Les éléments archivés sont cachés par défaut, derrière l’interrupteur « Afficher les archivés », le même dans tous les tableaux (aucune colonne ni vue « Actifs / Archivés ») ; affichés, ils sont estompés et en lecture seule.
- Un brouillon (un élément préparé qui ne compte encore nulle part) se reconnaît partout de la même façon : son badge « Brouillon » après son libellé, un bouton d’état « Brouillon » / « Actif » dans l’en-tête de son panneau ou de sa page, la colonne « Brouillon » de son tableau pour le filtrer (affiché par défaut) ; « Nouveau brouillon » est dans le menu du bouton « Nouveau … », et « Mettre en brouillon » / « Rendre actif » dans la barre de sélection. Un brouillon n’est jamais archivé : son « Archiver » est désactivé, « Rendez-le actif pour l’archiver. » en infobulle. Voir [Brouillons](business-rules/cross-cutting/drafts.md#à-lécran).
- « Archiver » et « Restaurer » sont dans le menu « … », jamais un bouton ni une case de formulaire ; un élément archivé garde « Supprimer » à côté de « Restaurer », et ne propose aucune action qui le modifie (« Dupliquer »…).
- Une valeur archivée n’est plus proposée dans les choix ; celle déjà choisie reste affichée.
- Exception : « Annuler » un minuteur ne demande rien, rien de durable n’étant perdu.
- Dans un menu, les actions destructives sont en rouge, en bas, séparées des autres.

## Un mot, un sens

- Le même mot fait la même action partout : « Annuler » (l’occurrence reste affichée, barrée), « Supprimer » (l’occurrence supprimée, ou l’élément), « Archiver », « Rétablir ».
- Une occurrence d’une répétition se dit partout de la même façon : **supprimée** (elle n’a pas lieu et ne se montre pas), **annulée** (elle n’a pas lieu et se montre barrée), **modifiée** (elle a lieu un autre jour, à d’autres heures, ou avec un autre montant). Ni une supprimée ni une annulée ne comptent dans ce qui est à faire ou à venir ; « N fois », ce sont N occurrences qui ont lieu.
- Une occurrence d’une répétition propose la même question partout : « Cette occurrence », « Celle-ci et les suivantes », « Toutes » ; « Celle-ci et les suivantes » n’est proposé ni sur la première ni sur la dernière occurrence affichée, et ne touche jamais les précédentes.
- Copier un élément se dit « Dupliquer », jamais « Cloner » : la copie, au même libellé, est enregistrée tout de suite puis ouverte dans son panneau.
- Plier se dit « Développer » / « Réduire », et « Tout développer » / « Tout réduire ».
- Le menu d’un élément s’appelle « Actions de « X » » ; un bouton icône a une infobulle qui dit l’action, et sur une sélection « (appliqué aux N cellules sélectionnées) ».
- Une confirmation destructive dit toujours « Cette action est irréversible. ».
- Le profil de l’utilisateur s’affiche « Prénom (moi) » partout ; ce qui vient d’un autre espace porte « · Espace » (ou « Espace « X » » dans un toast).
- Les mots fixés sont gardés par des règles eslint (`apps/web/eslint.config.js`) quand c’est possible.

## Jamais bloqué

- Prévenir plutôt que refuser : un chevauchement, un doublon ou un conflit est signalé pendant la saisie, pas à l’enregistrement.
- Une liste vide a son état vide : une icône, un message court, l’action utile.
- Une erreur dit ce qui s’est passé et propose une issue ; un champ refusé explique, dessous, comment le corriger. Une erreur sans champ part en toast d’erreur, qui reste jusqu’à sa fermeture.
- Dans un panneau enregistré champ par champ, une valeur refusée par le serveur revient à sa valeur d’avant, avec son erreur.
- Une action ou un champ désactivé dit pourquoi, dessous ou en infobulle.
- Une page introuvable a sa page d’erreur, avec un chemin de retour.

## Le simple d’abord

- Les options avancées sont repliées et s’ouvrent quand on en a besoin : répétition par cas, exceptions, trajets, ouverture.
- Un choix qui n’a pas de sens n’est pas proposé (une répétition plus courte que la durée, « Celle-ci et les suivantes » sur la dernière occurrence) ; une valeur enregistrée qui ne le respecte plus montre son erreur, sans être changée seule.

## Tableaux et valeurs

- Les cellules d’une colonne et son en-tête s’alignent selon leur donnée, une fois par sorte de colonne (les helpers de colonnes communs) :
  - au centre : une valeur seule dans un badge (statut, priorité…), les oui / non et les boutons d’état, les heures, les durées et les dates ;
  - à droite : les nombres (montants, quantités, comptes, pourcentages), en chiffres de largeur fixe ;
  - à gauche : le texte, et plusieurs valeurs dans une cellule.
- Plusieurs valeurs dans une cellule s’empilent l’une sous l’autre, jamais à la suite.
- Quand un tableau défile horizontalement, la case de sélection reste visible à gauche et les actions de la ligne à droite ; l’utilisateur peut figer d’autres colonnes à gauche (menu de l’en-tête, ou punaise dans la liste des colonnes), gardées dans la vue ; sous la largeur tablette, seules la case et les actions restent figées. Le titre d’un groupe, le contenu de la ligne d’ajout et les détails dépliés sous une ligne restent collés à gauche de la zone visible, à toutes les largeurs. Une cellule figée a le fond de la page, jamais transparente, et un trait fin la sépare des colonnes qui défilent.
- Terminé = atténué ; annulé = atténué et barré, partout (tâches, occurrences, évènements, à l’écran et en PDF).
- Un élément d’un arbre se montre par son chemin complet « A › B › C », dans les choix comme dans les cellules.
- La colonne des commentaires montre l’icône et le nombre ; une description remplie compte pour un commentaire.
- Une valeur vide ne s’affiche pas dans une vue de lecture (pas de « — ») ; dans un formulaire, son champ reste visible.
- Un texte coupé montre toujours son texte entier en infobulle.
- Un élément sans image montre ses initiales sur sa couleur.
- Quand l’ordre a un sens, les éléments se réordonnent en les glissant ; sinon, le tri par défaut a un sens (par échéance, par date).
- La recherche ignore les accents et la casse, et porte sur ce qu’on voit.
- Les pastilles du menu donnent les mêmes nombres que les pages.
- Un oui / non se montre par une icône, pas par un mot :
  - en lecture, un petit carré : vert avec une coche pour oui, rouge avec une croix pour non ;
  - une valeur qui ne s’applique pas ne montre rien ;
  - une valeur d’avertissement (en retard, bloqué, manquant…) montre un triangle orange avec un point d’exclamation, son contraire une coche verte, ou bleue quand il est neutre ;
  - chaque valeur a un nom propre à sa colonne (« En retard » / « Dans le délai »), qui sert de nom accessible et de nom de groupe ;
  - « Occupé(e) » / « Libre » d’un évènement : un carré coché orange pour « Occupé(e) » (ses assignés ne font rien d’autre), vert pour « Libre », partout (filtres, aperçu).
- Un oui / non modifiable dans un tableau ou une liste est un bouton d’état rond, jamais un interrupteur : un clic bascule, son nom est l’état actuel, son infobulle dit ce que fait le clic. Les interrupteurs restent aux formulaires et aux réglages ; activer ou couper un élément lui-même (une alarme, un abonnement) garde son interrupteur.
- Un favori est toujours une étoile : vide, ou pleine et jaune.
- Un export (PDF, CSV, iCalendar) contient ce qu’on voit : les filtres, colonnes et réglages d’affichage de la vue ; un export de données garde les mots des oui / non, un document imprimé peut ne montrer que les oui.

## Textes et formats

- Typographie française : espaces insécables, « guillemets », apostrophe typographique, pluriels justes.
- Nombres avec espace des milliers, montants avec « € » après, dates et heures à la française.

## Dates lisibles

- Une date proche se dit en mots : « aujourd’hui », « demain », « lun. 30 » ; plus loin, la date complète. La date exacte est toujours en infobulle.
- Une échéance réelle différente de l’échéance enregistrée s’affiche, l’enregistrée en infobulle.
- Toutes les dates et heures sont celles de Paris, quel que soit l’appareil ; le jour mis en avant dans un sélecteur est aujourd’hui à Paris.
- Les sélecteurs de date vont toujours du lundi au dimanche, quel que soit le premier jour de la semaine de l’espace.
- Une page restée ouverte relit ses données au retour du focus, et passe au nouveau jour à minuit (Paris).

## Clavier

Liste visée (pas encore faite), d’après les outils connus (Gmail, Google Agenda, Linear, Notion), compatible AZERTY, sans prendre les raccourcis du navigateur. Une touche seule ne vaut que hors d’un champ de saisie.

| Où | Raccourci | Action |
| --- | --- | --- |
| Partout | `Ctrl+K` | Recherche rapide : aller à une page, un projet, une tâche, une routine, ou lancer une action |
| Partout | `?` | Liste des raccourcis |
| Partout | `/` | Champ de recherche ou filtre de la page |
| Partout | `C` | Créer, selon la page |
| Partout | `G` puis `J` / `T` / `R` / `A` / `L` / `P` | Ma journée, Tâches, Routines, Agenda, Alarmes, Projets |
| Partout | `Échap` | Fermer la modale, le panneau ou le menu, ou annuler la saisie |
| Partout | `Ctrl+Z` | Annuler la dernière action (comme le toast « Annuler ») |
| Tableaux et listes | flèches | Cellule ou ligne voisine |
| Tableaux et listes | `J` / `K` | Ligne suivante / précédente |
| Tableaux et listes | `Entrée` | Modifier la cellule, ou ouvrir l’élément |
| Tableaux et listes | `Tab` / `Maj+Tab` | Cellule suivante / précédente |
| Tableaux et listes | `Espace` | Cocher la ligne (sélection) |
| Tableaux et listes | `Ctrl+A` | Tout sélectionner |
| Tableaux et listes | `X` | Basculer l’état (fait / à faire) |
| Tableaux et listes | `E` | Ouvrir le panneau de l’élément |
| Tableaux et listes | `Suppr` | Supprimer (avec la confirmation habituelle) |
| Tableaux et listes | `Ctrl+D` | Dupliquer |
| Panneau | `Échap` | Fermer (l’enregistrement est automatique) |
| Panneau | `Alt+↑` / `Alt+↓` | Élément précédent / suivant de la liste, sans fermer |
| Panneau | `Ctrl+Entrée` | Envoyer un commentaire |
| Agenda | `J` / `S` / `M` | Vue jour, semaine, mois |
| Agenda | `T` | Aujourd’hui |
| Agenda | `←` / `→` | Période précédente / suivante |
| Agenda | `C` | Nouvel évènement au jour affiché |
| Ma journée | `←` / `→` | Jour précédent / suivant |
| Ma journée | `T` | Aujourd’hui |
| Ma journée | `X` | Cocher le moment sélectionné |
| Sonnerie | `Espace` | Arrêter |
| Sonnerie | `R` | Répéter dans N minutes |

Règles :

- Les actions fréquentes ont un raccourci : créer, chercher, enregistrer, passer à l’élément suivant.
- Entrée valide et Échap ferme, partout de la même façon ; une recherche rapide est accessible de partout.
- Un tableau se parcourt au clavier : les flèches passent d’une cellule à l’autre, Entrée modifie la cellule (ou ouvre l’élément), Échap annule la saisie, Espace coche la ligne, Tab passe à la cellule suivante.

## Téléphone

- Les mêmes fonctions que sur ordinateur, sauf l’impossible ; le contenu d’abord, l’habillage réduit.

## États, chargements, notifications

- Chaque élément interactif a ses états : survol, focus, actif, désactivé (opacité d’environ 40 %, non focusable), chargement (sans saut de mise en page), erreur.
- Un contenu chargé à l’ouverture montre un squelette ; une action serveur un indicateur ; rien ne saute à la fin du chargement.
- Un squelette est le reflet du contenu qui va s’afficher : même disposition, mêmes hauteurs. Un tableau montre des colonnes, les blocs de l’en-tête alignés sur ceux des lignes, des barres de texte à la hauteur d’une ligne de texte ; rien qui ressemble à une icône, un avatar ou un bouton quand le contenu n’en a pas.
- Un clic donne un retour immédiat (mise à jour optimiste, annulée en cas d’échec avec un toast d’erreur) ; les longues listes restent fluides ; la page n’est jamais rechargée en entier.
- Les formulaires se valident en quittant un champ, puis à chaque changement après une erreur ; jamais à l’ouverture.
- Une saisie n’est jamais modifiée pendant la frappe, nulle part : une valeur normalisée, retirée, arrondie ou complétée l’est en quittant le champ, ou à l’enregistrement (les jours d’une plage horaire ou d’un moment que la règle ne propose plus sont retirés en quittant un champ du cas, et par l’API à l’enregistrement). Un nombre borné passe par `CountInput` (bornes et valeur d’un champ vide en le quittant). Tout champ de nombre prend un calcul simple (`+ - * /`, parenthèses, « 12,5 + 3*2 ») : gardé tel que tapé pendant la frappe, calculé en quittant le champ ou par Entrée ; seul le résultat, arrondi aux décimales du champ, est enregistré ; un calcul impossible (`3 +`, une division par zéro) laisse son texte, avec « Calcul invalide. » sous le champ (« Nombre négatif impossible. » pour un résultat négatif là où il n’en faut pas), et le formulaire n’est pas envoyé (`NumberField`). Un nombre qui ne peut être qu’entier (des jours, un port, un numéro) l’est dans son champ : 10 / 3 y donne 3. Tout autre nombre prend jusqu’à 5 décimales (prix unitaire, quantité, multiplicateur, taux, remise, effort, budget, pourcentage d’une répartition), saisi, enregistré et affiché sans zéros inutiles (« 0,12345 », « 1,5 kg ») ; un prix garde toujours ses centimes (« 1,50 € », « 0,12345 € », `fmt.price`). Restent au centime l’argent qui bouge (montant d’un mouvement de trésorerie, réel ou prévu, d’une ligne de répartition en montant, d’un règlement, solde d’ouverture) et les totaux des documents comptables. Une valeur qu’un autre choix rend impossible n’est pas retirée : elle reste, avec son erreur sous elle, et l’enregistrement est refusé tant qu’elle n’est pas changée (l’« Ouverture » d’une routine qui ne va plus avec sa fréquence, des horaires sur une durée en semaines ou en mois).
- Les notifications sont en haut à droite : une erreur reste jusqu’à sa fermeture, les autres se ferment seules. Exception : le toast d’une sonnerie reste jusqu’à « Arrêter », sans bouton de fermeture.
- Dans un filtre, une valeur tapée s’enregistre en quittant le champ ou par Entrée ; un choix s’enregistre aussitôt.
- Les animations sont sobres : elles guident l’attention, ne décorent pas.
