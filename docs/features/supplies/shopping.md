# Achats

Ce que l'utilisateur peut faire dans la fonctionnalité « Achats » : les produits, les listes d'achats, le mode collecte, les commandes et leurs livraisons, et les paramètres (catégories, magasins, unités, modes de conservation). Sources : `apps/web/src/features/shopping/**`, et les liens vers le stock (`apps/web/src/features/stock/**`). Les règles appliquées par l'API sont dans [Règles des achats](../../business-rules/supplies/shopping.md).

## Vocabulaire

| Terme dans l'app              | Terme dans le code              | Rôle                                                                                    |
| ----------------------------- | ------------------------------- | --------------------------------------------------------------------------------------- |
| « Produit »                   | `ShoppingProduct`               | Ce qu'on achète, parmi les produits de l'espace ; « À renouveler régulièrement » (« Manque » quand il faut en racheter : selon son stock s'il est suivi en stock, coché à la main sinon) ou « Occasionnel » (acheté quand une liste en demande). |
| « Liste d’achats »                     | `ShoppingList`                  | Liste d'achats concrète, faite des produits en manque, de listes ou à la main.          |
| « Élément »                   | `ShoppingItem`                  | Ligne d'une liste ou d'une commande : copie d'un produit, ou « autre élément ».     |
| « Catégorie »                 | `ShoppingCategory`              | Classement des produits, en arbre.                                                        |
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
  - page d'un projet : onglet des listes d'achats du projet (listes rattachées à une tâche du projet ou d'un sous-projet) ;
  - accueil : carte « Achats » (produits manquants, listes ouvertes et ce qu'il reste à acheter) ;
  - page d'une liste : « Ajouter à une liste d’achats… » (voir [Listes](lists.md#page-dune-liste)).

## Page « Achats » (`/shopping`)

En-tête « Achats », paramètres dans la barre latérale (« Paramètres des achats », voir plus bas), trois onglets (paramètre d'URL `tab`) :

- « Produits » (`tab=products`, par défaut) : les produits de l’espace ;
- « Listes d’achats » (`tab=lists`, adresse `SHOPPING_LISTS_PATH`) ;
- « Commandes » (`tab=orders`, adresse `SHOPPING_ORDERS_PATH`) : toutes les commandes (voir [Commandes](#commandes)).

### Onglet « Produits »

Les produits de l'espace, rangés par l'arbre des catégories des achats, dans le tableau commun (`ShoppingTable`, la table de données de l'app) :

- Vues créées la première fois, groupées par catégorie : « Tous », « Manquants » (filtre « Manque » vrai). Recherche « Rechercher un produit ». Sans tri : l'ordre choisi à la main, sinon les produits par libellé (texte « Sans tri : l’ordre choisi à la main (glissez les produits), sinon par libellé. »).
- Regroupement : seulement celui de la vue, comme tout tableau (« Grouper par » des options, ou le menu d'en-tête d'une colonne) ; il se change ou se retire et s'enregistre dans la vue. « Catégorie » groupe en arbre des catégories (« Sans catégorie » pour les produits sans) ; « Magasin », « Conservation » et « Bénéficiaires » dans l'ordre de leurs paramètres, avec « Sans magasin », « Non périssable ou sans mode », « Personne en particulier » ; « Renouvellement » par « À renouveler régulièrement » / « Occasionnel ». Un produit pour plusieurs personnes apparaît sous chacune. Les groupes sans produit ne s'affichent pas.
- Résumé de chaque groupe : « N manquants sur M ».
- Bouton d’état en tête de ligne « Manque » (chariot blanc sur rond bleu « Manque », rond gris vide « Pourvu » ; la colonne, en lecture seule, montre les mêmes en carré) : un clic marque manquant ou non (infobulle « Marquer comme manquant (sur la prochaine liste des produits en manque) » / « Marquer comme pourvu »). Modifiable en lot (sélection de cellules). Un produit occasionnel n'a pas ce bouton (cellule vide) ; un produit suivi en stock montre son manque selon son stock, en carré, sans bouton ; tous deux sont laissés de côté par une modification en lot. « Suivi en stock », « Consommable » et « Ajout auto au stock » (colonnes masquées) sont aussi des boutons d’état.
- Colonnes (affichables, triables, filtrables, groupables, exportables comme toute table) : « Libellé » (modifiable sur place, description en gris dessous), « Catégorie », « Magasin », « Quantité », « Unité », « Prix unitaire estimé » (total en pied), « Conservation » (« Non périssable », « Périssable » ou un mode), « Date de péremption » (rouge une fois dépassée), « Bénéficiaires », « Lien vers le produit », commentaires, « Dernier achat » (date · prix), « Renouvellement » (pastille centrée « À renouveler régulièrement » en bleu / « Occasionnel » en gris, changée sur place par un choix, en lot aussi), et masquées par défaut : « Seuil de stock » (nombre, avec l'unité du produit, modifiable sur place ; vide : aucun), « Manque » (oui / non « Manquants » / « Pourvus »), « Suivi en stock » (« Suivis en stock » / « Non suivis en stock »), « Consommable » (« Consommable » / « Permanent »), « Ajout auto au stock » (« Ajoutés automatiquement au stock » / « Non ajoutés automatiquement au stock » ; modifiable seulement si le produit est suivi en stock), « Emplacement en stock ».
- Toutes les cellules sont modifiables sur place et en lot ; groupé par catégorie, magasin, conservation ou bénéficiaires, glisser une ligne sur un autre groupe (l'en-tête ou une ligne d'un groupe affiché) change sa catégorie, son magasin, son mode de conservation ou sa personne. Les groupes vides n'apparaissent pas pendant le glisser : pour mettre un produit dans une catégorie (un magasin…) qui n'a encore rien, on change sa cellule « Catégorie » (ou le champ du formulaire). Groupé par une autre colonne, le glisser ne change pas de valeur. Quand la vue n'a pas de tri, glisser une ligne la place aussi à la main (dans son groupe, dans un autre ou sans regroupement) : cet ordre est enregistré dans la vue (`manualOrder`, comme les tableaux sans enregistrement propre ; les produits et éléments n'ont pas de mutation d'ordre côté API).
- Ligne d'ajout au bout de chaque groupe et du tableau (non groupé, ou groupé en arbre sans groupe « Sans catégorie » affiché) : taper un nom puis Entrée crée un produit à renouveler régulièrement, coché « Manque », dans ce groupe quand le tableau est groupé par catégorie, magasin, conservation ou bénéficiaires.
- Boutons : « Afficher les archivés », « Nouveau produit », « Générer une liste (N) » (N = produits en manque non archivés ; ouvre « Nouvelle liste d’achats » avec « Reprendre les produits en manque » coché).
- Actions d'une ligne : « Modifier » (formulaire), « Archiver » / « Restaurer », « Supprimer » (confirmation « Supprimer le produit » : « « X » sera supprimé définitivement, avec son historique d’achat. Ses lots (N en stock) et l’historique de son stock seront supprimés. Les listes d’achats et les listes déjà faites gardent leurs éléments. » ; la phrase du stock seulement pour un produit suivi en stock, qui en a ou qui a un historique de stock ; en sélection : « N produits ont du stock ou un historique de stock : leurs lots et l’historique de leur stock seront supprimés. » ; « Supprimer » attend que le stock soit lu (désactivé jusque-là), toast « Produit supprimé. »).
- Actions de la sélection : « Supprimer » (confirmation « Supprimer les produits »), « Archiver ».
- Sous le tableau, quand des produits manquent : « Cocher un produit comme acheté sur une liste le retire des manquants. » et « Tout décocher » (plus aucun manquant).
- Produit archivé : ligne grisée en lecture seule, badge « Archivé », absent des listes d’achats faites des produits en manque et des choix (listes d’achats, listes, stock) ; il reste supprimable.
- Aucun produit : « Aucun produit : ajoutez ce que vous achetez, rangé par catégorie. » ; tous les produits archivés et masqués : « Aucun produit affiché : les produits archivés sont masqués. ».

### Formulaire d'un produit ou d'un élément

Panneau latéral « Nouveau produit » / « Modifier le produit » / « Autre élément » / « Modifier l'élément » (`ShoppingForm`), dans la disposition commune des panneaux ([UX](../../ux.md)) : en tête le libellé (fixe en haut quand le panneau défile), « Archivé » et « Enregistré » ; à gauche « Description », « Lien vers le produit » et « Commentaires » ; à droite les groupes « Classement » (catégorie, magasin), « Quantité et prix », « Conservation », « Parties prenantes » (bénéficiaires) et, pour un produit, « Stock » (renouvellement, réglages de stock, seuil, « Manque ») ; panneau étroit : la colonne de droite passe sous la gauche.

| Champ                    | Règle                                                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| « Libellé »              | Requis, 250 caractères.                                                                                         |
| « Catégorie »            | Arbre des catégories ; taper un nom absent crée la catégorie.                                                   |
| « Magasin »              | Facultatif ; taper un nom absent crée le magasin.                                                               |
| « Quantité »             | ≥ 0, facultative. Élément d'une liste d’achats : « Quantité voulue » (voulue en tout stock compris, les listes ajoutant leurs besoins en plus), avec dessous « À acheter : 2 kg » (la quantité à acheter comptée, « — » sans quantité). |
| « Unité »                | Une unité des paramètres ; taper une unité absente l'ajoute aux paramètres.                                     |
| « Prix unitaire estimé » | ≥ 0, facultatif.                                                                                                |
| « Périssable »           | Case ; cochée, affiche « Mode de conservation » (créable) et « Date de péremption ».                            |
| « Bénéficiaires »        | Contributeurs et relations ; sert à la répartition d'un mouvement de trésorerie qui paie la liste d’achats.      |
| « Lien vers le produit » | URL http ou https.                                                                                              |
| « Description »          | Markdown, 65 536 caractères.                                                                                    |
| « Renouvellement »       | Produit seulement : « À renouveler régulièrement » (par défaut) ou « Occasionnel » (« Un produit occasionnel (acheté quand une liste d’achats en demande) n’est jamais en manque de lui-même. ») ; rendu occasionnel, il n'est plus en manque. |
| Groupe « Stock »         | Produit seulement : « Suivi en stock » (« Ses achats entrent dans le stock ; il manque selon son stock et son seuil. »), « Consommable » (« Sort du stock quand une liste ou une liste à cocher l’utilise. »), « Ajout auto au stock » (« Entre dans le stock une fois coché acheté (sinon proposé). », suivi en stock seulement), « Emplacement par défaut » (créable). Un produit existant les enregistre un par un, dès qu'ils changent ; un nouveau les envoie avec lui. |
| « Seuil de stock »       | Produit seulement, dans le groupe « Stock » ; ≥ 0, facultatif (« Quantité en stock, tous emplacements confondus, sous laquelle il manque (vide : quand il n’y en a plus). »). |
| « Manque »               | Produit à renouveler régulièrement et non suivi en stock seulement (masqué pour un produit occasionnel) ; coché par défaut pour un nouveau produit (« Il sera mis sur la prochaine liste d’achats faite des produits en manque. »). Suivi en stock : « Manque » ou « Pourvu » selon son stock, avec la quantité en stock (« Pourvu selon son stock : 3 L en stock. »). |

Un élément venu de listes affiche sous l'en-tête « Vient de la liste … » avec ce que chacune demande (« Crêpes · 2 kg »). Les commentaires du produit ou de l'élément existant sont dans le groupe « Commentaires ». Un nouveau produit ou élément : bouton « Ajouter », toast « Ajouté. ». Un produit ou un élément existant s'enregistre champ par champ : chaque champ dès qu'il change (« Libellé », « Quantité », « Prix unitaire estimé », « Seuil de stock », « Lien vers le produit » et « Description » en les quittant), sans bouton « Enregistrer » ; « Enregistrement… » puis « Enregistré » en haut du panneau ; un champ invalide garde son erreur dessous et n'est pas enregistré, un échec le remet comme il était, dans un toast d'erreur ; un champ changé ailleurs (une cellule, un autre onglet) est repris, sauf pendant sa saisie. Un produit archivé s'ouvre en lecture seule, comme un élément d'une liste d’achats close ou archivée (action « Voir », panneau « Élément », commentaires en lecture seule).

### Onglet « Listes d’achats »

Table des listes (`ShoppingListsPanel`) :

- Vues créées la première fois : « En cours », « Clôturées ». Recherche « Rechercher (liste, produit) ». Sans tri : les plus récentes d'abord.
- Colonnes : « Liste d’achats » (modifiable sur place, lien « Ouvrir la liste », badges « Archivée » et « Payée » / « Partiellement payée »), « Tâches » (modifiables sur place), « Achats » (badge « achetés / requis », vert quand tout est acheté), « Total estimé » (total au pied du tableau et de chaque groupe), « Créée le », commentaires ; masquées par défaut : « Projet », « État » (pastille centrée « En cours » en bleu / « Clôturée » en gris), « Restant », « Produits », « Clôturée le », « Paiement » (pastille centrée « Payée » en vert, « Partiellement payée » en orange, « À payer » en gris ; groupes et filtre de ces trois valeurs), « Montant » (celui du mouvement qui paie seul ses éléments achetés sans commande, total au pied du tableau et de chaque groupe ; « partagé » quand il paie aussi une autre liste ou commande, hors des totaux), « Catégories », « Magasins », « Libellés des produits » (leurs valeurs l’une sous l’autre, comme « Projet » ; jointes par « , » à l’export).
- Une nouvelle vue (premières vues comprises) part avec le pied affiché et « Somme » sous « Total estimé » et « Montant » (celui-ci, masqué par défaut, seulement s’il est affiché dans « Colonnes des nouvelles vues ») ; les vues déjà enregistrées gardent leur pied.
- Une liste close ou archivée est en lecture seule.
- Boutons : « Afficher les archivées », « Nouvelle liste d’achats ».
- Menu de chaque ligne : les actions de la liste (voir « Actions d'une liste »).
- Sélection (« 3 listes d’achats sélectionnées », toasts « 3 listes d’achats dupliquées. »…) : « Dupliquer », « Clôturer » (ou « Rouvrir » si toutes sont closes à la main), « Archiver », « Supprimer » (confirmation « Supprimer les listes d’achats » : « N listes d’achats et leurs éléments seront supprimés définitivement. Leurs commandes sont supprimées avec elles ; les produits et la répartition d’un mouvement rattaché ne changent pas. »). Aucune copie ni clôture si une liste archivée est sélectionnée.
- Vide : « Aucune liste pour le moment. » (sur un projet : « Aucune liste : une liste rattachée à une tâche du projet s'affiche ici. »).

### Nouvelle liste

Panneau « Nouvelle liste d’achats » (`NewShoppingListForm`) :

- « Libellé » (requis, 250 caractères ; proposé « Achats du … » ou « Consommables du … »).
- « Tâches » (multi-sélection des tâches ouvertes ; requis depuis un projet : « Choisissez une tâche du projet : la liste y apparaît par ses tâches. »).
- « Reprendre les produits en manque (N produits) » : une case, désactivée sans produit en manque (non archivé) ; cochée d'avance depuis « Générer une liste » de l’onglet « Produits ».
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
- « À acheter » à la place de « Quantité » : la quantité à acheter, lue à chaque chargement de la liste d’achats (lecture seule ; une fois acheté : ce qui a été acheté) : ce que l'élément veut en tout (« Quantité voulue » et ce que demandent ses listes) moins le stock de son produit suivi en stock, dans son unité ; « Quantité voulue » juste après, modifiable sur place et en lot (enregistrée en quittant le champ) : la quantité tapée à la main, voulue en tout stock compris, les listes ajoutant leurs besoins en plus (3 voulus, une liste de 2, 3 en stock : 2 à acheter). Voir [Règles des achats](../../business-rules/supplies/shopping.md#quantité-voulue-et-quantité-à-acheter).
- Colonnes en plus de celles des produits : « Facultatif » (acheté si possible, la liste d’achats est faite sans ; bouton d’état « Facultatif » / « Obligatoire » : coche bleue, triangle orange), « Acheté » (masquée ; « Acheté » / « À acheter »), « En stock » (quantité en stock du produit), « Commande » (visible quand la liste d’achats a des commandes, modifiable en place et en lot : choix d'une commande de la liste d’achats ; l'élément quitte la précédente et sa livraison), « Livraison » (visible quand ses commandes ont des livraisons, modifiable : choix d'une livraison de la commande de l'élément), « Manquant » (visible quand il y a des livraisons ; un élément d'une livraison : bouton d’état « Manquant » (triangle orange) / « Pas manquant » (rond coché bleu), infobulle « Marquer comme manquant (pas livré : à racheter) » / « Marquer comme pas manquant » ; acheté, le bouton est désactivé, infobulle « Décochez l’élément d’abord : il est acheté. »), « Remplacé par » (visible quand il y a des livraisons ; un élément acheté : choix d'un autre produit de la même unité, vide : le sien), « Retour » (visible quand un élément est renvoyé : « 2 kg renvoyés le 12 déc. 2026 · remboursé : Remboursement Drive », « Tout renvoyé le … »), « Listes » (listes d'origine, avec ce que chacune demande, avant le stock, dans l'unité de l'élément : « Crêpes · 2 kg » ; même texte dans le formulaire de l'élément), commentaires.
- Badge « hors liste » sur un élément qui ne vient pas d’un produit ; badge « déjà en stock » sur un élément pas acheté, à 0 à acheter alors que quelque chose est voulu (le stock de son produit couvre tout) : sa ligne est grisée, sans être barrée, son « Acheté » désactivé (bulle « Déjà en stock » ; une coche en masse le laisse de côté) ; il ne compte ni dans « Achats », ni dans « Restant », ni dans le compte « achetés / requis » de l'en-tête de chaque groupe, ni dans le mode collecte (absent de « à acheter »).
- Résumé de groupe : « achetés / requis » (sans les éléments facultatifs ni ceux déjà en stock, comme la progression de la liste).
- Ligne d'ajout : un menu propose « Depuis les produits… » (s'il y a des produits non archivés) ou « Autre élément » (saisie d'un nom).
- Liste vide : « La liste est vide : ajoutez des produits ou d'autres éléments. ».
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
- « Renommer, changer de tâche » : panneau « Modifier la liste d’achats » (« Libellé », « Tâches » — les tâches de la liste restent proposées même closes), chaque champ enregistré dès qu'il change (le libellé en le quittant), « Enregistrement… » / « Enregistré », sans bouton.
- « Dupliquer » : toast « Liste d’achats dupliquée. » puis ouverture de la copie.
- « Copier en texte » : texte pour un message (catégories indentées, ☐/☑, quantité, personnes, prix, note, lien, total). Toasts « Liste d’achats copiée : collez-la dans un message. » ou « La liste n'a pas pu être copiée. ».
- « Exporter en PDF » : colonnes « Acheté » (« Oui » pour un élément acheté, vide sinon : plus lisible sur papier), « Produit », « À acheter », « Bénéficiaires », « Note », « Prix estimé » ; sous-titre « Total estimé : X ». Groupé comme la liste est affichée sur sa page quand sa vue est groupée par catégorie, magasin, conservation ou bénéficiaires ; sinon (et depuis la table des listes) par catégorie.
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

- Colonnes : « Commande » (son nom : « Commande », son magasin et son numéro, sinon sa liste, sinon « Commande du 12 déc. 2026 » ; lien vers sa page, et vers la commande sur le site du magasin ; badge « Archivée »), « Liste d’achats » (sauf sur une liste ; lien vers la liste), « Magasin » (badge), « Passée le », « Numéro » (masquée), « Livraisons » (l'état de chacune, en badges l'un sous l'autre), « Montant » (celui du mouvement qui la paie seule ; un mouvement qui paie aussi une autre liste ou commande : « partagé », infobulle « <mouvement> · <montant> · <date> : ce mouvement paie aussi une autre liste ou commande. », hors des totaux), « Total estimé » (masquée : ses éléments), « Éléments ». Sans tri : les plus récentes d'abord. Une nouvelle vue part avec le pied affiché et « Somme » sous « Montant » et « Total estimé » (celui-ci, masqué par défaut, seulement s’il est affiché dans « Colonnes des nouvelles vues ») ; les vues déjà enregistrées gardent leur pied.
- « Nouvelle commande » : panneau « Nouvelle commande » (sur une liste : commande de la liste ; dans l'onglet : commande sans liste), puis ouverture de sa page.
- Vide : « Aucune commande pour le moment. » (sur une liste : « Aucune commande : commandez des éléments de la liste à un magasin. »).
- « Afficher les archivées » (onglet « Commandes » : les commandes sans liste archivées, masquées par défaut, grisées).
- Menu de chaque commande (`OrderActionsMenu`, aussi sur sa page) : « Modifier la commande », « Rattacher à un mouvement » / « Détacher du mouvement », « Archiver » / « Restaurer » (une commande sans liste ; celle d'une liste suit sa liste ; archivée : « Restaurer » et « Supprimer » seulement), « Supprimer ». Une commande d'une liste archivée est en lecture seule (sans menu).

### Formulaire d'une commande

« Nouvelle commande » / « Modifier la commande » (`OrderForm`), dans la disposition commune des panneaux, sous le nom de la commande lu de ses champs à mesure qu'ils changent (« Commande Drive Leclerc n° 4521 » ; il ne se tape pas) : à gauche « Magasin » (choix ou création d'un magasin), « Numéro de commande » (« Donné par le magasin »), « Lien de la commande » (URL), et pour une commande d'une liste le groupe « Contenu » : « Éléments commandés » (« Ceux de la liste d’achats ; un élément d’une autre commande la quitte. » ; par défaut, les éléments de la liste sans commande). Nouvelle : bouton « Ajouter », toast « Commande ajoutée. ». Existante : chaque champ enregistré dès qu'il change (numéro et lien en les quittant), « Enregistrement… » / « Enregistré », sans bouton.

### Page d'une commande (`/shopping/orders/:id`)

- Lien retour « Commandes », titre (son nom), badge de son magasin, « Archivée » quand elle l'est (sans liste) ou sa liste ; lecture seule alors.
- Sous-titre : « Passée le … · n° … », « Voir sur le site » (son lien), sa liste (lien), le mouvement qui la paie (libellé · montant · date, lien vers la trésorerie ; « (partagé : ce mouvement paie aussi une autre liste ou commande) » quand il en paie une autre), « N sur M achetés · X estimés ».
- Commande introuvable : page « Cette commande » introuvable, retour « Commandes ».
- Ses éléments : le même tableau que celui d'une liste d’achats (vues, « Acheté », « Ajouter un produit » : « Depuis les produits… », « Autre élément… », « Depuis une liste… » ; pour une commande d'une liste d’achats, un élément ajouté va aussi sur la liste d’achats, une liste ajoutée aussi (un élément de la liste d’achats du même produit sans commande est mis dans la commande ; celui d'une autre commande n'est pas touché, un nouveau est fait dans celle-ci ; retirée, sa part quitte les éléments de la commande et revient sur la liste d’achats, sans commande), et dans « Ajouter des produits » un produit sur la liste d’achats sans commande porte « sur la liste d’achats » : coché, il est mis dans la commande, jamais ajouté deux fois ; un produit d'une autre commande de la liste d’achats porte « aussi dans une autre commande » : coché, un nouvel élément est fait dans celle-ci (le même produit commandé à deux magasins) ; ceux déjà dans la commande : « déjà dans la commande »). « Retirer de la commande » : pour une commande d'une liste d’achats, « « X » sera retiré de la commande et de sa livraison ; il reste sur la liste d’achats. » ; sans liste d’achats, « « X » sera supprimé définitivement, avec ce qui y est noté (achat, prix, date de péremption, livraison). ». Vide : « Aucun élément : choisissez ceux de la liste d’achats qu’elle commande (« Modifier la commande »), ou ajoutez des produits. » ou « La commande est vide : ajoutez ses produits ou d’autres éléments. ». Liste d’achats close : éléments en lecture seule (sauf « Acheté »).
- Section « Livraisons » (voir ci-dessous).
- Réception élément par élément, dans le tableau des éléments (la commande, comme la liste) : un élément acheté a sa quantité achetée (« À acheter ») modifiable en place (la quantité reçue) et son « Remplacé par » (le produit reçu à la place : il entre au stock à sa place, la proposition d'ajout au stock le suit) ; un élément d'une livraison, pas acheté, a son bouton « Manquant » (il reste à acheter, badge « manquant » après son nom, sur la liste aussi). Un élément renvoyé a son achat figé (badge « renvoyé ») et n'a plus « Ajouter au stock… » (une sélection n'y ajoute que les autres). Permis sur une liste close, pas sur une liste archivée.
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

- « Catégories » : arbre, qui range les produits ; glisser une catégorie sur une autre pour l'y ranger ; une sous-catégorie sans couleur prend celle de sa parente ; nombre de lignes qui l'utilisent, partout (produits, listes d’achats, stock, listes, listes à cocher), comme les unités.
- « Magasins » : nom, couleur, image ; usage en nombre de produits et éléments.
- « Unités » : nom et image, sans couleur ; usage en nombre d’éléments qui l’ont, partout (produits, listes d’achats, stock, listes, listes à cocher) ; « Renommer une unité la renomme partout : achats, stock, listes et listes à cocher. » ; un nouvel espace commence avec « pièce », « kg », « g », « L », « cl », « boîte », « paquet », « bouteille », « sachet », « lot », « rouleau », « carton », « paire ».
- « Modes de conservation » : « Comment se conservent les produits périssables : frais, congélation, à l'abri de la lumière… ».
- Chaque liste : ajout, modification, archivage, suppression, ordre manuel (voir [Paramètres](../cross-cutting/settings.md)).
- En dernier, « Colonnes des nouvelles vues » des tableaux « Produits », « Listes d’achats » et « Une liste d’achats » : colonnes et ordre avec lesquels démarrent leurs nouvelles vues ([Colonnes des nouvelles vues](../cross-cutting/settings.md#colonnes-des-nouvelles-vues)).

## Ce qui se passe automatiquement

- Cocher un élément acheté : son produit n'est plus coché « Manque », sa date et son prix de dernier achat sont mis à jour ; décoché, il est coché « Manque » à nouveau (s'il est à renouveler régulièrement et non suivi en stock ; un produit occasionnel ne manque jamais, un produit suivi en stock manque selon son stock).
- Produit suivi en stock avec « Ajout auto au stock » : l'achat entre dans le stock sans question (et en sort si on décoche ; ce qui a été ajouté par « Ajouter au stock » y reste).
- Liste dont toutes les tâches sont fermées : affichée « Clôturée ».

Pas de tâche de fond pour les achats.
