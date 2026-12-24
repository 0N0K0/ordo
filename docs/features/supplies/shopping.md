# Achats

Ce que l'utilisateur peut faire dans la fonctionnalité « Achats » : les produits (leur onglet est sur la page « Inventaire », voir [Inventaire](stock.md#onglet--produits-) ; leur formulaire est ici), les listes d'achats, le mode collecte, les commandes et leurs livraisons, et les paramètres (catégories, magasins, unités, modes de conservation). Sources : `apps/web/src/features/shopping/**`, et les liens vers le stock (`apps/web/src/features/stock/**`). Les règles appliquées par l'API sont dans [Règles des achats](../../business-rules/supplies/shopping.md).

## Vocabulaire

| Terme dans l'app              | Terme dans le code              | Rôle                                                                                    |
| ----------------------------- | ------------------------------- | --------------------------------------------------------------------------------------- |
| « Produit »                   | `ShoppingProduct`               | Ce qu'on achète, parmi les produits de l'espace ; « À renouveler régulièrement » ou « Occasionnel » (acheté quand une liste en demande) ; « Manque » quand il faut en racheter (coché à la main, ou, à renouveler régulièrement et suivi en stock, selon son stock) ; ses quantités et ses dates sont celles de ses lots en stock et de ses éléments. |
| « Liste d’achats »                     | `ShoppingList`                  | Liste d'achats concrète, faite des produits en manque, de listes ou à la main.          |
| « Élément »                   | `ShoppingItem`                  | Ligne d'une liste ou d'une commande : copie d'un produit, ou « autre élément ».     |
| « Catégorie »                 | `Category` (`forShopping`)      | Classement des produits, en arbre : une des [catégories](../../business-rules/cross-cutting/categories.md) utilisables pour les achats. |
| « Magasin »                   | `ShoppingStore`                 | Magasin ou fournisseur où l'on achète.                                                  |
| « Unité »                     | `ShoppingUnit`                  | Unité de quantité (« kg », « boîte »…), désignée par les produits et éléments (renommée : partout).               |
| « Mode de conservation »      | `ShoppingStorage`               | Comment se conserve un produit périssable (frais, congélation…).                        |
| « Commande »                  | `ShoppingOrder`                 | Commande passée à un magasin : d'éléments d'une liste, ou de ses propres produits ; payée par un mouvement, apportée par ses livraisons (une liste achetée en magasin est payée elle aussi par un mouvement : ses éléments sans commande). |
| « Livraison »                 | `ShoppingDelivery`              | Colis ou retrait d'une commande.                                                        |

## Accès et différences PRO / PERSO

- Menu latéral, groupe « Économat » : « Achats » (`/shopping`), avec « Listes » et « Inventaire ». La page existe dans les deux types d'espace (seule la facturation est réservée au PRO).
- Différences PERSO / PRO :
  - nom proposé pour une nouvelle liste : « Achats du <date> » en PERSO, « Consommables du <date> » en PRO ;
  - description des magasins dans les paramètres : « Où vous achetez les produits. » (PERSO) ou « Magasins et fournisseurs des produits. » (PRO) ;
  - dans le formulaire d'un produit, la description du champ « Bénéficiaires » nomme les relations selon l'espace (`relationNoun`).
- Autres points d'entrée :
  - liste d'une tâche (panneau) : section « Achats » (`TaskShopping`) ;
  - tableau des tâches : colonne « Achats » (listes de la tâche, lien vers une liste existante ou nouvelle liste) ;
  - page d'un projet : onglet « Achats » : les listes d'achats du projet et de ses sous-projets (par leur propre projet, leurs tâches ou les routines de leurs occurrences), puis ses commandes (par leur propre projet) ;
  - occurrence d'une routine (panneau de la routine, aperçu de l'agenda) : ligne « Achats », ses listes d'achats (choisies dans « Modifier la liste d’achats », voir [Actions d’une liste](#actions-dune-liste)) ;
  - accueil : carte « Achats » (produits manquants, listes ouvertes et ce qu'il reste à acheter) ;
  - page d'une liste : « Ajouter à une liste d’achats… » (voir [Listes](lists.md#page-dune-liste)).

## Page « Achats » (`/shopping`)

En-tête « Achats », paramètres dans la barre latérale (« Paramètres des achats », voir plus bas), deux onglets (paramètre d'URL `tab`) :

- « Listes d’achats » (`lists`, par défaut, adresse `SHOPPING_LISTS_PATH`) ;
- « Commandes » (`tab=orders`, adresse `SHOPPING_ORDERS_PATH`) : toutes les commandes (voir [Commandes](#commandes)).

Les produits de l’espace sont dans l’onglet « Produits » de l’[Inventaire](stock.md#onglet--produits-) ; l’ancienne adresse `/shopping?tab=products` y mène (`/stock?tab=products`, les autres paramètres gardés).

### Formulaire d'un produit ou d'un élément

Panneau latéral « Nouveau produit » / « Modifier le produit » / « Autre élément » / « Modifier l'élément » (`ShoppingForm`), dans la disposition commune des panneaux ([UX](../../ux.md)) : en tête le libellé (fixe en haut quand le panneau défile), « Archivé » et « Enregistré » ; à gauche « Description », « Lien vers le produit » et « Commentaires » ; à droite les groupes « Classement » (catégorie, magasin), « Quantité et prix », « Conservation », « Bénéficiaires » et, pour un produit, « Stock » (renouvellement, réglages de stock, seuil, « Manque ») ; panneau étroit : la colonne de droite passe sous la gauche.

| Champ                    | Règle                                                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| « Libellé »              | Requis, 250 caractères.                                                                                         |
| « Catégorie »            | Arbre des catégories ; taper un nom absent crée la catégorie.                                                   |
| « Magasin »              | Facultatif ; taper un nom absent crée le magasin.                                                               |
| « Quantité »             | Élément seulement (un produit n'a pas de quantité : celles de ses lots en stock) ; ≥ 0, facultative : vide, la quantité calculée (ce que demandent ses listes moins le stock), montrée en indication dans le champ, avec dessous « Vide : la quantité calculée (ce que demandent ses listes, moins le stock). Une quantité tapée la remplace. » ; une quantité tapée la remplace, avec dessous « Quantité modifiée à la main (calculée : 2 kg) : videz-la pour revenir à la quantité calculée. ». Un élément acheté : ce qui a été acheté, en lecture seule (« Achetée : elle se change dans le tableau de sa liste (la quantité reçue). »). |
| « Unité »                | Une unité des paramètres ; taper une unité absente l'ajoute aux paramètres.                                     |
| « Prix unitaire estimé » | ≥ 0, facultatif.                                                                                                |
| « Périssable »           | Case ; cochée, affiche « Mode de conservation » (créable) et, pour un élément, « Date de péremption » (un produit n'a pas de date : ses lots ont la leur, « À conserver d’une certaine façon ; ses lots en stock ont leur date de péremption. »). |
| « Bénéficiaires »        | Contributeurs et relations ; sert à la répartition d'un mouvement de trésorerie qui paie la liste d’achats.      |
| « Lien vers le produit » | URL http ou https.                                                                                              |
| « Description »          | Markdown, 65 536 caractères.                                                                                    |
| « Renouvellement »       | Produit seulement : « À renouveler régulièrement » (par défaut) ou « Occasionnel » (« Un produit occasionnel est acheté quand une liste d’achats en demande, ou quand il est marqué « Manque » à la main (jamais selon son stock). ») ; sa marque « Manque » ne change pas avec lui. |
| Groupe « Stock »         | Produit seulement : « Suivi en stock » (« Ses achats entrent dans le stock ; il manque selon son stock et son seuil. »), « Consommable » (« Sort du stock quand une liste ou une liste à cocher l’utilise. »), « Ajout auto au stock » (« Entre dans le stock une fois coché acheté (sinon proposé). », suivi en stock seulement), « Emplacement par défaut » (créable). Un produit existant les enregistre un par un, dès qu'ils changent ; un nouveau les envoie avec lui. |
| « Seuil de stock »       | Produit seulement, dans le groupe « Stock » ; ≥ 0, facultatif (« Quantité en stock, tous emplacements confondus, sous laquelle il manque (vide : quand il n’y en a plus). »). |
| « Manque »               | Tout produit, à renouveler régulièrement ou occasionnel ; coché par défaut pour un nouveau produit (« Il sera mis sur la prochaine liste d’achats faite des produits en manque ; acheté, il ne manque plus. »). Suivi en stock : sa quantité en stock dessous (« 3 L en stock. ») ; à renouveler régulièrement et manquant selon son stock (sous son seuil), la case est cochée et désactivée (pas pendant la lecture du stock) (« Manque selon son stock (1 L en stock) : il sera mis sur la prochaine liste d’achats faite des produits en manque. »). |

Un élément venu de listes affiche sous l'en-tête « Vient de la liste … » avec ce que chacune demande (« Crêpes · 2 kg »). Les commentaires du produit ou de l'élément existant sont dans le groupe « Commentaires ». Un nouveau produit ou élément : bouton « Ajouter », toast « Ajouté. ». Un produit ou un élément existant s'enregistre champ par champ : chaque champ dès qu'il change (« Libellé », « Quantité », « Prix unitaire estimé », « Seuil de stock », « Lien vers le produit » et « Description » en les quittant), sans bouton « Enregistrer » ; « Enregistrement… » puis « Enregistré » en haut du panneau ; un champ invalide garde son erreur dessous et n'est pas enregistré, un échec le remet comme il était, dans un toast d'erreur ; un champ changé ailleurs (une cellule, un autre onglet) est repris, sauf pendant sa saisie. Un produit archivé s'ouvre en lecture seule, comme un élément d'une liste d’achats close ou archivée (action « Voir », panneau « Élément », commentaires en lecture seule).

### Onglet « Listes d’achats »

Table des listes (`ShoppingListsPanel`) :

- Vues créées la première fois : « En cours », « Clôturées ». Recherche « Rechercher (liste, produit) ». Sans tri : les plus récentes d'abord.
- Colonnes : « Liste d’achats » (modifiable sur place, lien « Ouvrir la liste », badges « Archivée » et « Payée » / « Partiellement payée »), « Tâches » (modifiables sur place), « Projet » (masquée par défaut : son propre projet, modifiable sur place et pour les listes cochées, filtre et groupes par projet), « Achats » (badge « achetés / requis », vert quand tout est acheté), « Total estimé » (total au pied du tableau et de chaque groupe), « Créée le », commentaires ; masquées par défaut : « Tous ses projets » (le sien, ceux de ses tâches et ceux des routines de ses occurrences, l’un sous l’autre ; filtre par projet), « État » (pastille centrée « En cours » en bleu / « Clôturée » en gris), « Restant », « Produits », « Clôturée le », « Paiement » (pastille centrée « Payée » en vert, « Partiellement payée » en orange, « À payer » en gris ; groupes et filtre de ces trois valeurs), « Montant » (celui du mouvement qui paie seul ses éléments achetés sans commande, total au pied du tableau et de chaque groupe ; « partagé » quand il paie aussi une autre liste ou commande, hors des totaux), « Catégories », « Magasins », « Libellés des produits » (leurs valeurs l’une sous l’autre, comme « Projet » ; jointes par « , » à l’export).
- Une nouvelle vue (premières vues comprises) part avec le pied affiché et « Somme » sous « Total estimé » et « Montant » (celui-ci, masqué par défaut, seulement s’il est affiché dans « Colonnes des nouvelles vues ») ; les vues déjà enregistrées gardent leur pied.
- Une liste close ou archivée est en lecture seule.
- Boutons : « Afficher les archivées », « Nouvelle liste d’achats ».
- Menu de chaque ligne : les actions de la liste (voir « Actions d'une liste »).
- Sélection (« 3 listes d’achats sélectionnées », toasts « 3 listes d’achats dupliquées. »…) : « Dupliquer », « Clôturer » (ou « Rouvrir » si toutes sont closes à la main), « Archiver », « Supprimer » (confirmation « Supprimer les listes d’achats » : « N listes d’achats et leurs éléments seront supprimés définitivement. Leurs commandes sont supprimées avec elles ; les produits et la répartition d’un mouvement rattaché ne changent pas. »). Aucune copie ni clôture si une liste archivée est sélectionnée.
- Vide : « Aucune liste pour le moment. » (sur un projet : « Aucune liste d’achats : une liste du projet, de l’une de ses tâches ou d’une occurrence de l’une de ses routines s’affiche ici. »).

### Nouvelle liste

Panneau « Nouvelle liste d’achats » (`NewShoppingListForm`) :

- « Libellé » (requis, 250 caractères ; proposé « Achats du … » ou « Consommables du … »).
- « Projet » (facultatif ; depuis l’onglet « Achats » d’un projet non archivé, ce projet d’avance).
- « Tâches » (multi-sélection des tâches ouvertes, facultative).
- « Reprendre les produits en manque (N produits) » : une case, désactivée sans produit en manque (non archivé) ; cochée d'avance depuis « Générer une liste » de l’onglet « Produits » de l’inventaire. Chaque produit en manque y vient sans quantité, à remplir sur la liste.
- « Listes » (multi-sélection des listes non archivées, chacune avec son avatar, « Leurs éléments s’ajoutent une fois chacune, quantités additionnées par produit. Un produit suivi en stock n’ajoute que ce qui manque au stock. ») : chaque liste est ajoutée une fois, comme « Depuis une liste… » ; les listes choisies se partagent le stock ; une ligne couverte reste à 0, « déjà en stock ».
- « D'autres produits pourront être ajoutés ensuite. »
- « Créer » : toast « Liste d’achats créée. » (quand le stock couvre une part des listes : « Liste d’achats créée : 5 éléments ajoutés, 3 déjà en stock. ») puis ouverture de la liste d’achats.

## Page d'une liste (`/shopping/:id`)

- Lien retour « Listes d'achats », titre, badge « Archivée » ou « Clôturée ».
- Sous-titre : tâches de la liste (avec leur état bloqué), le mouvement qui paie ses éléments achetés sans commande (libellé · montant · date, lien vers la trésorerie ; « (partagé : ce mouvement paie aussi une autre liste ou commande) » quand il en paie une autre), « N sur M achetés · X sur Y estimés » (les éléments facultatifs et ceux déjà en stock ne comptent pas dans la progression).
- Liste introuvable : page « Cette liste d’achats » introuvable, retour « Listes d'achats ».
- Chargement : squelette de tableau.

### Tableau des éléments

Même tableau que les produits (`ShoppingTable`), le même que celui d'une commande (`ShoppingItemsTable`), avec :

- Vues créées la première fois, groupées par catégorie : « Tout », « À acheter » (filtre « Acheté » faux). Recherche « Rechercher un produit ». Sans tri : l'ordre choisi à la main, sinon celui de la liste (texte « Sans tri : l’ordre choisi à la main (glissez les éléments), sinon celui de la liste. »). Regroupement, glisser-déposer et ordre manuel de la vue, comme les produits.
- Bouton d’état en tête « Acheté » (rond gris vide « À acheter », rond vert coché « Acheté » ; la colonne « Acheté » en lecture seule : les mêmes en carré) : infobulle « Marquer comme acheté » / « Marquer comme à acheter ». Une ligne achetée est barrée. En lot aussi.
- Une fois des éléments cochés achetés, si certains sont des produits suivis en stock sans ajout automatique, le panneau « Ajouter au stock » s'ouvre (voir [Inventaire](stock.md)).
- « Quantité » : ce que l'élément est à acheter, lu à chaque chargement de la liste d’achats : la quantité calculée (ce que demandent ses listes moins le stock de son produit suivi en stock, dans son unité), sauf quand une quantité est tapée à la main à sa place, modifiable sur place et en lot (enregistrée en quittant le champ ; en lot, seuls les éléments pas encore achetés la reçoivent) : elle est alors marquée d'un crayon discret avant le nombre, infobulle « Quantité modifiée à la main (calculée : 2 kg) » ; le champ vidé, la quantité calculée revient. Une fois acheté : ce qui a été acheté. Voir [Règles des achats](../../business-rules/supplies/shopping.md#quantité-dun-élément).
- Colonnes en plus de celles des produits : « Facultatif » (acheté si possible, la liste d’achats est faite sans ; bouton d’état « Facultatif » / « Obligatoire » : coche bleue, triangle orange), « Acheté » (masquée ; « Acheté » / « À acheter »), « En stock » (quantité en stock du produit), « Commande » (visible quand la liste d’achats a des commandes, modifiable en place et en lot : choix d'une commande de la liste d’achats ; l'élément quitte la précédente et sa livraison), « Livraison » (visible quand ses commandes ont des livraisons, modifiable : choix d'une livraison de la commande de l'élément), « Manquant » (visible quand il y a des livraisons ; un élément d'une livraison : bouton d’état « Manquant » (triangle orange) / « Pas manquant » (rond coché bleu), infobulle « Marquer comme manquant (pas livré : à racheter) » / « Marquer comme pas manquant » ; acheté, le bouton est désactivé, infobulle « Décochez l’élément d’abord : il est acheté. »), « Remplacé par » (visible quand il y a des livraisons ; un élément acheté : choix d'un autre produit de la même unité, vide : le sien), « Retour » (visible quand un élément est renvoyé : « 2 kg renvoyés le 12 déc. 2026 · remboursé : Remboursement Drive », « Tout renvoyé le … »), « Listes » (listes d'origine, avec ce que chacune demande, avant le stock, dans l'unité de l'élément : « Crêpes · 2 kg » ; même texte dans le formulaire de l'élément), commentaires.
- Badge « hors liste » sur un élément qui ne vient pas d’un produit ; badge « déjà en stock » sur un élément pas acheté, sans quantité tapée à la main, à 0 à acheter alors qu'une de ses listes demande quelque chose (le stock de son produit couvre tout) : sa ligne est grisée, sans être barrée, son « Acheté » désactivé (bulle « Déjà en stock » ; une coche en masse le laisse de côté) ; il ne compte ni dans « Achats », ni dans « Restant », ni dans le compte « achetés / requis » de l'en-tête de chaque groupe, ni dans le mode collecte (absent de « à acheter »). Un élément à 0 tapé à la main n'a rien à acheter : son « Acheté » est désactivé (bulle « Quantité à 0 ») et il est compté de même, sans badge ni grisé.
- Résumé de groupe : « achetés / requis » (sans les éléments facultatifs ni ceux déjà en stock, comme la progression de la liste).
- Ligne d'ajout : un menu propose « Depuis les produits… » (s'il y a des produits non archivés) ou « Autre élément » (saisie d'un nom).
- Liste vide : « La liste est vide : ajoutez des produits ou d'autres éléments. », avec sous lui la ligne d’ajout du tableau (« Ajouter » : « Depuis les produits… », « Autre élément » ; un nom tapé directement sans produit à proposer), comme quand la liste a des éléments.
- Total en bas : « Total estimé : X ».
- Section « Commandes » sous le tableau : le tableau des commandes de la liste (voir [Commandes](#commandes)), sans la colonne « Liste d’achats » ; « Nouvelle commande » (sauf liste archivée).
- Commentaires de la liste en bas de page (lecture seule si archivée).

### Boutons de la barre

- « Ajouter un produit » (si la liste d’achats n'est pas close) : « Depuis les produits… » (désactivé sans produit non archivé), « Autre élément… », « Depuis une liste… » (panneau « Ajouter une liste » : ajoute ou retire une liste, avec un multiplicateur).
- « Mode collecte » (désactivé si vide ou archivée).
- Menu des actions de la liste.

### Ajouter des produits

Panneau « Ajouter des produits » (`ProductPicker`) : recherche, « Manquants seulement », « Tout cocher » / « Tout décocher », produits par libellé avec le chemin de leur catégorie et les badges « manque » et « déjà dans la liste » (un élément pas encore acheté : cochés et verrouillés ; un produit seulement acheté se coche, un nouvel élément est ajouté) ; ajoutés à une commande d'une liste, un produit d'une autre commande reste cochable (« aussi dans une autre commande ») : un nouvel élément est fait dans celle-ci. « Ajouter (N) » : toast « N produits ajoutés. ». Produits archivés non proposés ; sans produit : « Aucun produit. ».

### Actions d'un élément

- « Modifier » (panneau de l'élément, liste non close) ; liste close ou archivée : « Voir » (même panneau, en lecture seule).
- « Ajouter aux produits » (autre élément (pas un produit), liste non close) : crée le produit (à renouveler régulièrement) et lie l'élément. Toast « Ajouté aux produits. ».
- « Ajouter avec une autre date » (élément périssable) : ajoute la même ligne, non achetée, sans date (« Le même produit, acheté avec une autre date de péremption »). Toast « Ligne ajoutée : indiquez sa date. ».
- « Ajouter au stock… » : panneau « Ajouter au stock » (absent sur une liste archivée).
- « Retirer de la liste », toujours confirmé (« Retirer l’élément ») : un élément venu d’un produit, « « X » sera retiré de la liste d’achats, avec ce qui y est noté (achat, prix, date de péremption, commande, livraison, listes d’où il vient) ; il reste parmi les produits. » ; sinon « « X » n’est pas un produit : il sera supprimé définitivement. ». Toast « 1 élément retiré. ».
- Sélection : « Ajouter au stock… » (sauf liste archivée), « Retirer de la liste » (confirmation « Retirer les éléments » : « 3 éléments seront retirés de la liste d’achats, avec ce qui y est noté (…) ; ceux qui ne sont pas des produits seront supprimés définitivement. »).

### Actions d'une liste

Menu de la liste (page et table des listes, `ShoppingListActionsMenu`) :

- « Rattacher à un mouvement » / « Détacher du mouvement » : une liste achetée en magasin, payée par un mouvement ; le même panneau que pour une commande (voir [Page d'une commande](#page-dune-commande-shoppingordersid)), explication « Chaque personne concernée par des éléments achetés de la liste qui ne sont dans aucune commande (ceux d’une commande comptent pour elle) reçoit une ligne de répartition sur le mouvement … ». Une liste déjà rattachée à un autre mouvement : « Détachez d’abord du mouvement actuel. ». Explication complète : « … Ce qui ne concerne personne reste non réparti ; un mouvement pas encore réparti qui a des catégories, un contexte ou un projet les garde sur une ligne à son libellé, pour ce que ces lignes laissent. ». Une fois rattachée, ses éléments achetés sans commande sont payés avec elle : les mettre dans une commande (cellule « Commande », « Éléments commandés ») est refusé, « Élément déjà payé avec la liste d’achats. » ; leur produit ajouté à une commande y fait un nouvel élément, eux restent sur la liste ; un élément acheté dans une de ses commandes n'en sort plus (retiré de la commande, la commande supprimée) : « Élément acheté avec la commande : il ne peut pas revenir sur la liste d’achats payée. ». Un élément acheté dans une commande rattachée à un mouvement ne la quitte plus, et la commande ne se supprime plus : « Élément acheté avec une commande payée : il ne peut plus la quitter. ». Toasts « Liste d’achats rattachée : la répartition a été ajoutée au mouvement. », « Liste détachée du mouvement (sa répartition reste). ».
- « Modifier la liste d’achats » : panneau « Modifier la liste d’achats » (« Libellé », « Projet » — « La liste est aussi dans les projets de ses tâches et des routines de ses occurrences. », « Tâches » — les tâches de la liste restent proposées même closes, « Occurrences de routines » — « Les occurrences pour lesquelles ces achats sont faits (« Noël » de cette année) ; elles suivent leurs déplacements. » : chacune « Routine · date » avec sa croix « Retirer », puis le choix d’une routine non archivée et de l’une de ses occurrences, d’un an avant aujourd’hui à deux ans après, la prochaine d’abord, ajoutée dès qu’elle est choisie ; « Aucune » sans occurrence), chaque champ enregistré dès qu'il change (le libellé en le quittant), « Enregistrement… » / « Enregistré », sans bouton.
- « Dupliquer » : toast « Liste d’achats dupliquée. » puis ouverture de la copie : tous ses éléments, à acheter, avec les mêmes « Listes déjà ajoutées » et les mêmes besoins, leurs quantités calculées contre le stock d'aujourd'hui (voir [Duplication](../../business-rules/supplies/shopping.md#duplication)).
- « Copier en texte » : texte pour un message (catégories indentées, ☐/☑, quantité, personnes, prix, note, lien, total). Toasts « Liste d’achats copiée : collez-la dans un message. » ou « La liste n'a pas pu être copiée. ».
- « Exporter en PDF » : colonnes « Acheté » (« Oui » pour un élément acheté, vide sinon : plus lisible sur papier), « Produit », « Quantité », « Bénéficiaires », « Note », « Prix estimé » ; sous-titre « Total estimé : X ». Groupé comme la liste est affichée sur sa page quand sa vue est groupée par catégorie, magasin, conservation ou bénéficiaires ; sinon (et depuis la table des listes) par catégorie.
- « Clôturer » / « Rouvrir » (« Liste d’achats clôturée. » / « Liste d’achats rouverte. »). Une liste close avec ses tâches ne se rouvre pas d'ici : « Les tâches de la liste sont fermées : rouvrez-en une pour rouvrir la liste. ».
- « Archiver » / « Restaurer ».
- « Supprimer » : confirmation « Supprimer la liste d’achats » (« « X » et ses N éléments seront supprimés définitivement, avec ses commandes. Les produits et la répartition d’un mouvement rattaché ne changent pas. »). Toast « Liste d’achats supprimée. », retour aux listes.
- Liste archivée : seulement les exports, « Restaurer » et « Supprimer ».

### États d'une liste

| État                                                   | Affichage          | Effet                                                                                                      |
| ------------------------------------------------------ | ------------------ | ---------------------------------------------------------------------------------------------------------- |
| En cours                                               | —                  | Tout est modifiable.                                                                                       |
| Clôturée (à la main ou avec ses tâches toutes fermées) | Badge « Clôturée » | Éléments en lecture seule (ajout, modification, retrait masqués ; l'API les refuse) ; reste utilisable en mode collecte. |
| Archivée                                               | Badge « Archivée » | Lecture seule (l'API refuse les changements) ; masquée par défaut dans la table.                           |
| Brouillon                                              | —                  | Se prépare (éléments, listes) ; ni achetée (cocher, réception), ni commandée, ni payée : l'API les refuse (« Liste d’achats en brouillon : rendez-la active pour l’acheter, la commander ou la payer. ») ; ses livraisons hors de l'agenda et de « Ma journée », hors des listes en cours de l'accueil. |
| Payée / Partiellement payée                            | Badge vert / orange | Lu de l'API (`shoppingListPayment`) : chaque élément qui compte a un payeur (acheté sans commande, la liste rattachée à un mouvement ; ou dans une commande rattachée à un mouvement) : « Payée » ; certains seulement : « Partiellement payée » ; aucun : rien. Ne comptent pas : un élément pas acheté à 0 à acheter (déjà en stock, ou rien de voulu) ou facultatif, un élément renvoyé en entier ; sans élément qui compte, payée dès que la liste ou l'une de ses commandes est rattachée. |

## Mode collecte

Bouton « Mode collecte » : vue plein écran (`StoreMode`) pour faire les courses au pouce.

- En-tête, toujours visible en haut de l’écran : nom de la liste, « N à acheter · M sur T achetés », bouton « Quitter le mode collecte ».
- Commandes : d'abord une section par livraison des commandes de la liste avec ses éléments à recevoir, « À retirer » / « À livrer », sa période, son lieu, un lien « Suivi », et un bouton « Réceptionnée » (toast « Livraison réceptionnée. », ses éléments sont cochés achetés et proposés pour le stock).
- Puis une section par magasin (dans l'ordre des magasins, puis « Sans magasin »), et dans chaque magasin l'arbre des catégories. Chaque titre se replie et porte le nombre d'éléments restant (vert à 0).
- Chaque élément est une grande ligne (avec sa quantité) commençant par un grand bouton d'état « Acheté » (rond gris vide « À acheter », rond vert coché « Acheté » ; infobulle « Marquer comme acheté » / « Marquer comme à acheter ») ; un tap sur le bouton ou n'importe où sur la ligne bascule ; acheté, il propose l'ajout au stock si besoin.
- Les achetés sont regroupés en bas sous « Acheté » (repliable). Tout acheté : « Tout est acheté. ».

## Commandes

Une commande est passée à un magasin, un jour, avec son numéro et le lien de la commande sur le site du magasin ; elle commande des éléments d'une liste (une liste en a plusieurs), ou ses propres produits (sans liste) ; elle est payée par un mouvement de trésorerie et apportée par ses livraisons. Une liste achetée en magasin est payée elle aussi par un mouvement : ses éléments sans commande ; ceux d'une commande comptent pour la commande, jamais deux fois.

### Tableau des commandes

Onglet « Commandes » de la page « Achats » (`/shopping?tab=orders`), toutes les commandes ; section « Commandes » d'une liste, les siennes (`OrdersTable`, le tableau de données commun) :

- Colonnes : « Projet » (masquée par défaut : son propre projet, filtre et groupes), « Commande » (son nom : « Commande », son magasin et son numéro, sinon sa liste, sinon « Commande du 12 déc. 2026 » ; lien vers sa page, et vers la commande sur le site du magasin ; badge « Archivée »), « Liste d’achats » (sauf sur une liste ; lien vers la liste), « Magasin » (badge), « Passée le », « Numéro » (masquée), « Livraisons » (l'état de chacune, en badges l'un sous l'autre), « Montant » (celui du mouvement qui la paie seule ; un mouvement qui paie aussi une autre liste ou commande : « partagé », infobulle « <mouvement> · <montant> · <date> : ce mouvement paie aussi une autre liste ou commande. », hors des totaux), « Total estimé » (masquée : ses éléments), « Éléments ». Sans tri : les plus récentes d'abord. Une nouvelle vue part avec le pied affiché et « Somme » sous « Montant » et « Total estimé » (celui-ci, masqué par défaut, seulement s’il est affiché dans « Colonnes des nouvelles vues ») ; les vues déjà enregistrées gardent leur pied.
- Sur une liste : « Ajouter une commande existante… » (panneau « Ajouter une commande existante » : « Ses éléments deviennent des éléments de cette liste (un produit déjà sur la liste garde sa propre ligne) ; une commande d’une autre liste la quitte. », « Commande » parmi celles non archivées sans liste ou d’une autre liste, « Commande … · Autre liste » ; « Rattacher », même toast avec « Annuler »).
- « Nouvelle commande » : panneau « Nouvelle commande » (sur une liste : commande de la liste ; dans l'onglet, ou l’onglet « Achats » d’un projet : commande sans liste, dans ce projet d’avance quand il n’est pas archivé), puis ouverture de sa page.
- Vide : « Aucune commande pour le moment. » (sur une liste : « Aucune commande : commandez des éléments de la liste à un magasin. » ; sur un projet : « Aucune commande : une commande du projet s’affiche ici. »).
- « Afficher les archivées » (onglet « Commandes » : les commandes sans liste archivées, masquées par défaut, grisées).
- Menu de chaque commande (`OrderActionsMenu`, aussi sur sa page) : « Modifier la commande », « Rattacher à une liste d’achats… » (panneau « Rattacher à une liste d’achats » : « Ses éléments deviennent des éléments de la liste choisie (un produit déjà sur la liste garde sa propre ligne) ; elle garde son projet, son mouvement et ses livraisons. », « Liste d’achats » parmi les listes ouvertes, ni closes ni archivées, sauf la sienne ; « Rattacher »), « Détacher de la liste » (une commande d’une liste : elle redevient une commande sans liste, ses éléments avec elle ; refusé, comme un déplacement, quand sa liste est close : « Liste d’achats clôturée : rouvrez-la pour en retirer une commande. »), toasts « Commande rattachée à « X » : ses éléments la suivent. » / « Commande détachée de sa liste d’achats : ses éléments la suivent. » avec « Annuler » (ses éléments remis à leurs places ; voir [Liste d’une commande](../../business-rules/supplies/shopping.md#liste-dune-commande)), « Rattacher à un mouvement » / « Détacher du mouvement », « Archiver » / « Restaurer » (une commande sans liste ; celle d'une liste suit sa liste ; archivée : « Restaurer » et « Supprimer » seulement), « Supprimer ». Une commande d'une liste archivée est en lecture seule (sans menu).

### Formulaire d'une commande

« Nouvelle commande » / « Modifier la commande » (`OrderForm`), dans la disposition commune des panneaux, sous le nom de la commande lu de ses champs à mesure qu'ils changent (« Commande Drive Leclerc n° 4521 » ; il ne se tape pas), en tête « Projet » (« Le sien : jamais pris de sa liste d’achats. », facultatif) : à gauche « Magasin » (choix ou création d'un magasin), « Numéro de commande » (« Donné par le magasin »), « Lien de la commande » (URL), et pour une commande d'une liste le groupe « Contenu » : « Éléments commandés » (« Ceux de la liste d’achats ; un élément d’une autre commande la quitte. » ; par défaut, les éléments de la liste sans commande). Nouvelle : bouton « Ajouter », toast « Commande ajoutée. ». Existante : chaque champ enregistré dès qu'il change (numéro et lien en les quittant), « Enregistrement… » / « Enregistré », sans bouton.

### Page d'une commande (`/shopping/orders/:id`)

- Lien retour « Commandes », titre (son nom), badge de son magasin, « Archivée » quand elle l'est (sans liste) ou sa liste ; lecture seule alors.
- Sous-titre : « Passée le … · n° … », « Voir sur le site » (son lien), sa liste (lien), le mouvement qui la paie (libellé · montant · date, lien vers la trésorerie ; « (partagé : ce mouvement paie aussi une autre liste ou commande) » quand il en paie une autre), « N sur M achetés · X estimés ».
- Commande introuvable : page « Cette commande » introuvable, retour « Commandes ».
- Ses éléments : le même tableau que celui d'une liste d’achats (vues, « Acheté », « Ajouter un produit » : « Depuis les produits… », « Autre élément… », « Depuis une liste… » ; pour une commande d'une liste d’achats, un élément ajouté va aussi sur la liste d’achats, une liste ajoutée aussi (un élément de la liste d’achats du même produit sans commande est mis dans la commande ; celui d'une autre commande n'est pas touché, un nouveau est fait dans celle-ci ; retirée, sa part quitte les éléments de la commande et revient sur la liste d’achats, sans commande), et dans « Ajouter des produits » un produit sur la liste d’achats sans commande porte « sur la liste d’achats » : coché, il est mis dans la commande, jamais ajouté deux fois ; un produit d'une autre commande de la liste d’achats porte « aussi dans une autre commande » : coché, un nouvel élément est fait dans celle-ci (le même produit commandé à deux magasins) ; ceux déjà dans la commande : « déjà dans la commande »). « Retirer de la commande » : pour une commande d'une liste d’achats, « « X » sera retiré de la commande et de sa livraison ; il reste sur la liste d’achats. » ; sans liste d’achats, « « X » sera supprimé définitivement, avec ce qui y est noté (achat, prix, date de péremption, livraison). ». Vide : « Aucun élément : choisissez ceux de la liste d’achats qu’elle commande (« Modifier la commande »), ou ajoutez des produits. » ou « La commande est vide : ajoutez ses produits ou d’autres éléments. », avec sous lui la ligne d’ajout du tableau, comme pour une liste d’achats. Liste d’achats close : éléments en lecture seule (sauf « Acheté »).
- Section « Livraisons » (voir ci-dessous).
- Réception élément par élément, dans le tableau des éléments (la commande, comme la liste) : un élément acheté a sa quantité achetée (« Quantité ») modifiable en place (la quantité reçue) et son « Remplacé par » (le produit reçu à la place : il entre au stock à sa place, la proposition d'ajout au stock le suit) ; un élément d'une livraison, pas acheté, a son bouton « Manquant » (il reste à acheter, badge « manquant » après son nom, sur la liste aussi). Un élément renvoyé a son achat figé (badge « renvoyé ») et n'a plus « Ajouter au stock… » (une sélection n'y ajoute que les autres). Permis sur une liste close, pas sur une liste archivée.
- Retours, depuis le menu d'un élément acheté : « Renvoyer… » ouvre le panneau « Renvoyer « X » » (`ReturnForm`) : explication « Ce qui est renvoyé ressort du stock (ce que son achat y avait mis). Il n’est pas remis à acheter : pour le racheter, ajoutez-le de nouveau à une liste. », « Quantité renvoyée » (« Achetée : 4 L ; vide : tout. »), « Remboursement (facultatif) » : recherche d'un mouvement ou d'une prévision (le même choix que « Rattacher à un mouvement »), le mouvement choisi montré avec son montant et « Détacher le remboursement » ; bouton « Renvoyer », toast « Retour enregistré : il ressort du stock. ». Renvoyé : « Modifier le retour » (le même panneau, chaque champ enregistré dès qu'il change : la quantité en la quittant, le remboursement une fois choisi ou détaché, « Enregistrement… » / « Enregistré ») et « Rétablir l’achat » (confirmation « Rétablir l’achat » : « Le retour de « X » sera effacé : ce qu’il avait sorti du stock y revient, sa quantité renvoyée et le lien à son remboursement sont oubliés (le mouvement de trésorerie reste). », bouton « Rétablir l’achat », toast « Achat rétabli : le retour est effacé. »).
- « Rattacher à un mouvement » : panneau « Rattacher à un mouvement de trésorerie » ; recherche d'un mouvement ou d'une prévision (2 caractères au moins) ; explication : chaque personne concernée par des éléments de la commande reçoit une ligne de répartition. Toast « Commande rattachée : la répartition a été ajoutée au mouvement. ». Une fois rattachée : « Détacher du mouvement » (« Commande détachée du mouvement (sa répartition reste). »).
- « Supprimer » : confirmation « Supprimer la commande » (« « X » et ses livraisons seront supprimées définitivement ; ses éléments restent sur la liste, sans commande. La répartition d’un mouvement rattaché ne change pas. » ; sans liste : « …, avec ses N éléments. »). Toast « Commande supprimée. », retour aux commandes.

### Livraisons

- Section « Livraisons » de la page d'une commande (`OrderDeliveries`) : « Ajouter une livraison » ; vide : « Aucune livraison : ajoutez-en une par colis (ou par retrait). ».
- Chaque livraison : nom (ou « Retrait » / « Livraison » et sa période), badge de son état, lu chaque minute : « À venir » (bleu), « En retard » (orange, sa période passée sans réception), « Livrée le … » (vert) ; un retrait : « À retirer avant le … » (bleu), « Retirée le … » (vert) ; sa période, son lieu, son nombre d'éléments et ce qu'ils ont reçu (« 2 reçus, 1 manquant, 1 remplacé, 1 renvoyé », ceux qui le sont), lien « Suivi » ; bouton d’état « Réceptionnée » (rond vert coché) / « À réceptionner » (rond gris vide), infobulle « Marquer comme réceptionnée (ses éléments reçus comme prévu, sauf les manquants) » / « Marquer comme pas encore réceptionnée » (toast « Livraison réceptionnée. » ou « Retrait réceptionné. », ses éléments cochés achetés, sauf les manquants, et proposés pour le stock), « Modifier », « Supprimer » (confirmation : « La livraison sera supprimée ; ses éléments restent dans la commande, sans livraison. »).
- Une livraison qui a une période est aussi dans l'agenda (aperçu d'un clic, « Modifier » ouvre son formulaire) et dans « Ma journée » (son bouton d’état « Réceptionnée », son nom ouvre son formulaire, le badge de son état, sa période, sa commande en lien), avec « Livraisons » de « Aussi dans l’agenda » / « Aussi dans Ma journée » (voir [Agenda](../activities/calendar.md#ce-que-lagenda-affiche), [Ma journée](../activities/my-day.md)) ; celles d'une commande archivée n'y sont pas.
- Formulaire d'une livraison (« Nouvelle livraison » / « Modifier la livraison », `DeliveryForm`), dans la disposition commune des panneaux : en tête le libellé, à gauche le suivi et le groupe « Contenu » (ses éléments), à droite « Dates et heures » (« À retirer », la période) et « Lieu » ; « Libellé » (« Colis 1, Drive, Pharmacie… », 250 caractères), « Suivi de livraison » (URL), « À retirer » (« Point relais, drive, retrait en magasin, consigne… plutôt que livré. »), période en date et heure : « Attendue à partir du » / « Attendue au plus tard le » (un retrait : « À retirer à partir du » / « À retirer avant le »), chaque bout facultatif (la fin propose 23:59 une fois son jour choisi), « Lieu de livraison » ou « Lieu de retrait » (adresse ou lieu enregistré, montré sur la carte, où un clic le déplace), « Éléments de la livraison » (ceux de la commande ; par défaut, pour une nouvelle livraison, ceux sans livraison). Nouvelle : bouton « Ajouter », toast « Livraison ajoutée. ». Existante : chaque champ enregistré dès qu'il change (libellé, suivi et période en les quittant, le lieu quand une adresse proposée est choisie, quand le texte est vidé ou en le quittant), « Enregistrement… » / « Enregistré », sans bouton ; un champ invalide garde son erreur dessous et n'est pas enregistré, un échec le remet comme il était, dans un toast d'erreur ; un champ changé ailleurs (une cellule, un autre onglet) est repris, sauf pendant sa saisie. Commande archivée (seule ou par sa liste) : le panneau, ouvert depuis l'agenda ou « Ma journée », est en lecture seule (champs désactivés, rien d'enregistré).

## Paramètres des achats

Barre latérale « Paramètres des achats » (pages `/shopping`, `/shopping/:id` et `/shopping/orders/:id`, et paramètres d’un projet depuis son onglet « Achats » ; les catégories et les unités aussi dans les paramètres des listes et de l’inventaire) :

- « Catégories » (sous-titre « Utilisables pour les achats ») : celles utilisables pour les achats, partagées avec les autres fonctionnalités ([Catégories](../../business-rules/cross-cutting/categories.md)) ; arbre, qui range les produits ; glisser une catégorie sur une autre pour l'y ranger ; une sous-catégorie sans couleur prend celle de sa parente ; nombre de lignes qui l'utilisent, partout (produits, listes d’achats, stock, listes, listes à cocher), comme les unités.
- « Magasins » : nom, couleur, image ; usage en nombre de produits et éléments.
- « Unités » : nom et image, sans couleur ; usage en nombre d’éléments qui l’ont, partout (produits, listes d’achats, stock, listes, listes à cocher) ; « Renommer une unité la renomme partout : achats, stock, listes et listes à cocher. » ; un nouvel espace commence avec « pièce », « kg », « g », « L », « cl », « boîte », « paquet », « bouteille », « sachet », « lot », « rouleau », « carton », « paire ».
- « Modes de conservation » : « Comment se conservent les produits périssables : frais, congélation, à l'abri de la lumière… ».
- Chaque liste : ajout, modification, archivage, suppression, ordre manuel (voir [Paramètres](../cross-cutting/settings.md)).
- En dernier, « Colonnes des nouvelles vues » des tableaux « Produits » (aussi dans les paramètres de l’inventaire), « Listes d’achats » et « Une liste d’achats » : colonnes et ordre avec lesquels démarrent leurs nouvelles vues ([Colonnes des nouvelles vues](../cross-cutting/settings.md#colonnes-des-nouvelles-vues)).

## Ce qui se passe automatiquement

- Cocher un élément acheté : son produit n'est plus coché « Manque », sa date et son prix de dernier achat sont mis à jour ; décoché, il est coché « Manque » à nouveau s'il est à renouveler régulièrement et non suivi en stock (un produit suivi en stock manque selon son stock ; un produit occasionnel n'est jamais recoché : il ne manque que coché à la main).
- Produit suivi en stock avec « Ajout auto au stock » : l'achat entre dans le stock sans question (et en sort si on décoche ; ce qui a été ajouté par « Ajouter au stock » y reste).
- Liste dont toutes les tâches sont fermées : affichée « Clôturée ».

Pas de tâche de fond pour les achats.
