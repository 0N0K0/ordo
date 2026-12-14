# Inventaire

Ce que l'utilisateur peut faire sur la page « Inventaire » : les produits de l'espace, le stock (un lot par ligne), ses mouvements, les emplacements, et les liens avec les achats et les listes. Sources : `apps/web/src/features/stock/**`, et l'onglet des produits avec leurs réglages de stock dans `apps/web/src/features/shopping/components/ShoppingProducts.tsx`. Les règles de l'API sont dans [Règles du stock](../../business-rules/supplies/stock.md).

## Vocabulaire

| Terme dans l'app              | Terme dans le code             | Rôle                                                                                                  |
| ----------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| « Produit »                   | `ShoppingProduct`              | Tout ce qui est en stock est un produit de l'espace ; une ligne du stock est un produit à un emplacement. |
| « Lot »                       | `StockLot`                     | Quantité d'un produit à un emplacement, avec sa date de péremption : une ligne de l'onglet « Stock ». |
| « Mouvement »                 | `StockMovement`                | Entrée ou sortie de quantité, signée, avec son origine.                                               |
| « Emplacement »               | `StockLocation`                | Où sont rangés les produits, en arbre (« Cuisine › Frigo »).                                          |
| « Produit suivi en stock »    | `ShoppingProduct.stockTracked` | Produit dont les achats entrent dans le stock, et qui manque selon son stock et son seuil.            |

## Accès

- Menu latéral, groupe « Économat » : « Inventaire » (`/stock`). Identique en PRO et en PERSO.
- Paramètres dans la barre latérale : « Paramètres de l'inventaire ».
- Trois onglets (paramètre `tab`) : « Produits » (`products`, par défaut ; l'ancienne adresse `/shopping?tab=products` y mène), « Stock » (`stock`), « Mouvements » (`movements`).

## Onglet « Stock »

Table du stock (`StockTable`), une ligne par lot (un produit suivi en stock sans lot : une ligne à son emplacement par défaut, à 0, sans date), comme toutes les tables (vues, filtres, tris, groupes, export) :

- Recherche « Rechercher (produit, description) ».
- Colonnes :
  - « Produit » (le libellé du produit, modifiable sur place ; badge « Archivé ») ;
  - « Emplacement » (modifiable, arbre des emplacements : le changer déplace ce lot, fusionné avec le lot du produit de même date déjà à cet emplacement s'il y en a un ; une ligne sans lot change l'emplacement par défaut du produit) ;
  - « Quantité » (celle du lot, avec l'unité du produit à côté, « 1 L » ; modifiable : la quantité tapée est envoyée, le serveur enregistre l'écart avec le lot tel qu'il est comme une « Correction » ; sur une ligne sans lot, la quantité tapée crée un lot) ;
  - « Date de péremption » (celle du lot, modifiable, fusionné de même avec un lot de cette date au même emplacement ; vide et non modifiable sur une ligne sans lot) ;
  - « Péremption » : l'état de la date du lot, en badge : « Périmé » (rouge), « Bientôt périmé » (orange, dans les 3 jours), « Plus tard » (gris), vide sans date ; se filtre (« Bientôt périmés » : un filtre sur « Périmé » et « Bientôt périmé », enregistrable dans une vue), se groupe et se trie dans cet ordre ;
  - « Catégorie » (celle du produit, modifiable ; groupée, en arbre des catégories avec « Sans catégorie ») ;
  - « Bénéficiaires » (ceux du produit, modifiables) ;
  - masquées par défaut : « Périssable » (bouton d’état modifiable « Périssable » / « Durable » : triangle orange, coche bleue), « Consommable » (« Consommable » / « Permanent »), « Manque » (celui du produit, voir [Achats](shopping.md)), « Valeur » (dernier prix du produit × quantité du lot, total au pied du tableau et de chaque groupe ; « Somme » choisie d’office dans une nouvelle vue quand la colonne y est affichée, par « Colonnes des nouvelles vues »), « Description » (markdown, modifiable dans l'éditeur markdown ouvert dans un popover), « Entré le » (le jour où le lot est entré), « Modifié le » (le produit) ;
  - commentaires (ceux du produit).
- Le libellé, la catégorie, les bénéficiaires, « Périssable » et la description sont ceux du produit : les changer sur une ligne les change pour tous ses lots et dans les achats. L'emplacement, la quantité et la date sont ceux du lot.
- Toutes les cellules modifiables le sont aussi en lot (sélection de cellules).
- Ligne d'ajout au bout du tableau (au bout de chaque groupe quand il est groupé ; groupé par emplacement, l'emplacement du groupe proposé) : « Produit » (un produit de l'espace non archivé ; taper un nom absent crée le produit, suivi en stock), « Emplacement » (celui du produit proposé quand aucun n'est choisi ; taper un nom absent crée l'emplacement), « Quantité » (avec l'unité du produit), « Date de péremption », puis « Ajouter » (ou Entrée dans la quantité ; dans les choix du produit et de l'emplacement, Entrée choisit l'option ; désactivé tant qu'il manque le produit ou une quantité, « Choisissez un produit et une quantité. »). Le lot entre comme une « Correction » notée « Ajouté au stock » ; un lot du même produit, au même emplacement et à la même date, reçoit la quantité au lieu d'un nouveau lot. Le produit et l'emplacement restent pour le lot suivant (« lait, 1 L qui périme le 25/12/26, 1 L qui périme le 02/01/27 » : deux lignes), la quantité et la date se vident. Le produit est suivi en stock dès lors (son emplacement par défaut, s'il n'en avait pas, est celui choisi).
- Boutons : « Afficher les archivés », « Ajouter au stock » (place le curseur dans la ligne d'ajout).
- Action principale d'une ligne : « Retirer 1 » (consommation d'une unité de ce lot ; « Il n'y en a plus en stock. » s'il n'y a rien ; aucune sur une ligne sans lot).
- Menu d'une ligne : « Consommer, ajouter, perdre… » (un lot), « Historique » (mouvements du produit à tous ses emplacements, panneau large), « Modifier le produit » (son panneau, avec ses réglages de stock), « Archiver » / « Restaurer » (le produit), « Retirer du stock ».
- « Retirer du stock » supprime le lot et son historique (ses mouvements) ; le produit reste suivi en stock. Sur une ligne sans lot, le produit n'est plus suivi en stock (action absente sur une ligne sans lot d'un produit archivé, en lecture seule, et laissée de côté dans une sélection).
- Sélection : « Archiver » (les produits), « Retirer du stock » (confirmation : « … seront retirés du stock, avec leur historique, définitivement. Le produit reste ; sans lot, il n’est plus suivi en stock. »).
- Produit archivé : ses lignes masquées par défaut, en lecture seule (ni retrait, ni mouvement).
- Vide : « Rien en stock : ajoutez-y des lots sur la ligne ci-dessous (le lait du frigo, le contenu du congélateur…), ou cochez « Suivi en stock » sur des produits : leurs achats y arrivent. ».

Le reste du produit (magasin, prix, unité, seuil de stock, réglages de stock…) se change dans son panneau (« Modifier le produit ») ou dans l'onglet « Produits ».

### Bientôt périmés

Carte « Bientôt périmés » (icône sablier, lien « Inventaire » vers l'onglet « Stock », `/stock?tab=stock`) : les lots du stock dont la date est passée (« Périmés », en premier) ou tombe dans les 3 jours (aujourd'hui compris : « Bientôt périmés »), de produits non archivés, avec une quantité, lus par le serveur seul (règle : [Date d'un lot](../../business-rules/supplies/stock.md#date-dun-lot)) ; chacun par date : le produit, son emplacement (« Sans emplacement ») et la quantité du lot (« 2 L »), sa date en badge (rouge, orange avec un signe d'alerte) ; une ligne ouvre l'onglet « Stock » de l'inventaire ; 10 lignes au plus, puis « + N autres ». Chargement : squelette ; stock illisible : « Chargement impossible. » ; aucun lot : « Rien de périmé, ni rien qui périme dans les 3 jours. ».

- Accueil : une carte de la grille (voir [Accueil](../cross-cutting/home.md#cartes)), toujours là.
- « Ma journée » (aujourd'hui, sous le jour) : seulement quand un lot est périmé ou bientôt périmé (rien pendant le chargement, ni en échec).
- Pas de carte sur l'inventaire : le tableau du stock a la colonne « Péremption » (« Périmé », « Bientôt périmé », « Plus tard »), à filtrer ou grouper, et une vue enregistrée « Bientôt périmés » garde ce filtre.

### Consommer, ajouter, perdre

Panneau au nom du produit (`StockMoveForm`), pour un lot :

- Rappel « Dans ce lot : X, à consommer avant le … ».
- Type : « Consommation » (par défaut), « Achat », « Perte » : la quantité sort du lot, ou y entre.
- « Quantité » (> 0, 1 par défaut, avec l'unité).
- « Note » : markdown, dans l'éditeur markdown partagé (65 536 caractères).
- Toasts « Ajouté au stock. » / « Retiré du stock. ».

## Onglet « Produits »

Les produits de l'espace (ceux des achats : `ShoppingProduct`, composant `ShoppingProducts` des achats, formulaire dans [Achats](shopping.md#formulaire-dun-produit-ou-dun-élément)), rangés par l'arbre des catégories des achats, dans le tableau commun (`ShoppingTable`, la table de données de l'app) :

- Vues créées la première fois, groupées par catégorie : « Tous », « Manquants » (filtre « Manque » vrai). Recherche « Rechercher un produit ». Sans tri : l'ordre choisi à la main, sinon les produits par libellé (texte « Sans tri : l’ordre choisi à la main (glissez les produits), sinon par libellé. »).
- Regroupement : seulement celui de la vue, comme tout tableau (« Grouper par » des options, ou le menu d'en-tête d'une colonne) ; il se change ou se retire et s'enregistre dans la vue. « Catégorie » groupe en arbre des catégories (« Sans catégorie » pour les produits sans) ; « Magasin », « Conservation » et « Bénéficiaires » dans l'ordre de leurs paramètres, avec « Sans magasin », « Non périssable ou sans mode », « Personne en particulier » ; « Renouvellement » par « À renouveler régulièrement » / « Occasionnel ». Un produit pour plusieurs personnes apparaît sous chacune. Les groupes sans produit ne s'affichent pas.
- Résumé de chaque groupe : « N manquants sur M ».
- Bouton d’état en tête de ligne « Manque », sur chaque produit, à renouveler régulièrement ou occasionnel (chariot blanc sur rond bleu « Manque », rond gris vide « Pourvu » ; la colonne, en lecture seule, montre les mêmes en carré) : un clic marque manquant ou non (infobulle « Marquer comme manquant (sur la prochaine liste des produits en manque) » / « Marquer comme pourvu ») ; la marque reste jusqu'à ce que le produit soit acheté ou décoché. Modifiable en lot (sélection de cellules). Un produit à renouveler régulièrement, suivi en stock, qui manque selon son stock (sous son seuil) est montré manquant, son bouton désactivé (infobulle « Manque selon son stock (sous son seuil) : il ne manque plus une fois réapprovisionné. ») et laissé de côté par une modification en lot ; pendant la lecture du stock, aucun bouton n'est désactivé. Un produit occasionnel ne manque que coché à la main, même suivi en stock. « Suivi en stock », « Consommable » et « Ajout auto au stock » (colonnes masquées) sont aussi des boutons d’état.
- Colonnes (affichables, triables, filtrables, groupables, exportables comme toute table) : « Libellé » (modifiable sur place, description en gris dessous), « Catégorie », « Magasin », « Unité », « Prix unitaire estimé » (total en pied), « Conservation » (« Non périssable », « Périssable » ou un mode), « Bénéficiaires », « Lien vers le produit », commentaires, « Dernier achat » (date · prix), « Renouvellement » (pastille centrée « À renouveler régulièrement » en bleu / « Occasionnel » en gris, changée sur place par un choix, en lot aussi), et masquées par défaut : « Seuil de stock » (nombre, avec l'unité du produit, modifiable sur place ; vide : aucun), « Manque » (oui / non « Manquants » / « Pourvus »), « Suivi en stock » (« Suivis en stock » / « Non suivis en stock »), « Consommable » (« Consommable » / « Permanent »), « Ajout auto au stock » (« Ajoutés automatiquement au stock » / « Non ajoutés automatiquement au stock » ; modifiable seulement si le produit est suivi en stock), « Emplacement en stock ».
- Toutes les cellules sont modifiables sur place et en lot ; groupé par catégorie, magasin, conservation ou bénéficiaires, glisser une ligne sur un autre groupe (l'en-tête ou une ligne d'un groupe affiché) change sa catégorie, son magasin, son mode de conservation ou sa personne. Les groupes vides n'apparaissent pas pendant le glisser : pour mettre un produit dans une catégorie (un magasin…) qui n'a encore rien, on change sa cellule « Catégorie » (ou le champ du formulaire). Groupé par une autre colonne, le glisser ne change pas de valeur. Quand la vue n'a pas de tri, glisser une ligne la place aussi à la main (dans son groupe, dans un autre ou sans regroupement) : cet ordre est enregistré dans la vue (`manualOrder`, comme les tableaux sans enregistrement propre ; les produits et éléments n'ont pas de mutation d'ordre côté API).
- Ligne d'ajout au bout de chaque groupe et du tableau (non groupé, ou groupé en arbre sans groupe « Sans catégorie » affiché) : taper un nom puis Entrée crée un produit à renouveler régulièrement, coché « Manque », dans ce groupe quand le tableau est groupé par catégorie, magasin, conservation ou bénéficiaires.
- Boutons : « Afficher les archivés », « Nouveau produit », « Générer une liste (N) » (N = produits en manque non archivés ; ouvre « Nouvelle liste d’achats » avec « Reprendre les produits en manque » coché).
- Actions d'une ligne : « Modifier » (formulaire), « Archiver » / « Restaurer », « Supprimer » (confirmation « Supprimer le produit » : « « X » sera supprimé définitivement, avec son historique d’achat. Ses lots (N en stock) et l’historique de son stock seront supprimés. Les listes d’achats et les listes déjà faites gardent leurs éléments. » ; la phrase du stock seulement pour un produit suivi en stock, qui en a ou qui a un historique de stock ; en sélection : « N produits ont du stock ou un historique de stock : leurs lots et l’historique de leur stock seront supprimés. » ; « Supprimer » attend que le stock soit lu (désactivé jusque-là), toast « Produit supprimé. »).
- Actions de la sélection : « Supprimer » (confirmation « Supprimer les produits »), « Archiver ».
- Sous le tableau, quand des produits manquent : « Cocher un produit comme acheté sur une liste le retire des manquants. » et « Tout décocher » (plus aucun manquant).
- Produit archivé : ligne grisée en lecture seule, badge « Archivé », absent des listes d’achats faites des produits en manque et des choix (listes d’achats, listes, stock) ; il reste supprimable.
- Aucun produit : « Aucun produit : ajoutez ce que vous achetez, rangé par catégorie. », avec sous lui la ligne d’ajout « Ajouter un produit » ; tous les produits archivés et masqués : « Aucun produit affiché : les produits archivés sont masqués. ».

## Onglet « Mouvements »

Table des mouvements, les plus récents d'abord (2000 au plus) (`MovementsTable`) : « Date » (date et heure), « Mois » (filtre par mois : en cours, précédent, suivant, passés, à venir, ou parmi les mois des mouvements), « Produit » (son libellé), « Emplacement » (où il a été fait), « Mouvement » (pastille colorée, centrée : « Achat » vert, « Consommation » bleu, « Perte » rouge, « Correction » gris, « Retour » orange ; triée dans cet ordre ; son filtre montre par exemple les seules corrections), « Quantité » (signée, avec l'unité du produit : « + » en vert pour une entrée, « − » en orange pour une sortie), « Origine » (« Liste d’achats « X » » avec lien vers la liste d’achats, « Liste « X » » avec lien vers la liste, « Liste à cocher »), « Description » (note). Vide : « Aucun mouvement. ». La même table, filtrée sur un produit (tous ses emplacements), sert à « Historique ».

## Paramètres de l'inventaire

« Emplacements » : arbre (« Où sont rangés les produits, en arborescence (Cuisine › Frigo) : glissez un emplacement sur un autre pour l'y ranger. »), nom, couleur, image, parent ; usage en nombre de lignes du stock (lots) ; ajout, modification, archivage, suppression (ses sous-emplacements remontent d'un niveau, ses lots restent sans emplacement). Puis « Catégories » et « Unités » des produits : celles des achats, les mêmes listes et le même enregistrement que dans les paramètres des achats (voir [Achats](shopping.md)). En dernier, « Colonnes des nouvelles vues » des tableaux « Stock », « Produits » (le même réglage que dans les paramètres des achats), « Mouvements » et « Historique d’un produit » ([Colonnes des nouvelles vues](../cross-cutting/settings.md#colonnes-des-nouvelles-vues)). Voir [Paramètres](../cross-cutting/settings.md).

## Lien avec les achats

- Sur un produit des achats (colonnes masquées par défaut du tableau des produits, et section « Stock » de son panneau) : « Suivi en stock », « Consommable », « Ajout auto au stock » (seulement s'il est suivi), « Emplacement en stock » (« Emplacement par défaut » dans le panneau), « Seuil de stock ». Modifiables sur place et en lot.
- Un produit à renouveler régulièrement et suivi en stock manque quand son stock, tous emplacements confondus, passe sous son seuil (sans seuil, ou à 0 : quand il n'y en a plus) : « Manque » se lit, il ne se décoche pas ; il peut aussi être coché à la main (comme tout produit). Un produit occasionnel, même suivi en stock, ne manque que coché à la main. Il va sur la prochaine liste des produits en manque. Voir [Achats](shopping.md).
- Élément coché acheté sur une liste (tableau, mode collecte, livraison réceptionnée) :
  - produit suivi avec ajout automatique : l'achat entre dans le stock tout seul (quantité de l'élément, ou 1 ; emplacement du produit ; date de l'élément) ;
  - produit suivi sans ajout automatique : le panneau « Ajouter au stock » s'ouvre ;
  - décoché (ou marqué « Manquant ») : ce que l'ajout automatique avait mis dans le stock en est retiré, sans trace dans l'historique ; ce qui a été ajouté par « Ajouter au stock » y reste ;
  - sa quantité achetée changée, ou « Remplacé par » un autre produit : ce que l'ajout automatique avait mis est repris, puis l'achat entre de nouveau (dans le stock du produit reçu, s'il est remplacé : la proposition « Ajouter au stock » le suit aussi).
- Élément renvoyé (« Renvoyer… », voir [Achats](shopping.md)) : la quantité renvoyée sort du stock (mouvement « Retour », jamais plus que ce que son achat y a mis) ; le retour annulé, elle y revient.
- Panneau « Ajouter au stock » (`StockPurchaseForm`, aussi par « Ajouter au stock… » sur un élément ou une sélection ; un élément sans produit devient un produit, suivi en stock) : « Ce qui est acheté entre dans le stock ; les dates de péremption créent des lots. » Pour chaque élément : « Quantité » (celle de l'élément, ou 1), « Emplacement » (celui du produit ; s'il est archivé, le premier emplacement non archivé), « Date de péremption » (celle de l'élément). Boutons « Plus tard » et « Ajouter au stock » (toast « Ajouté au stock. »). Les lignes à 0 sont ignorées.
- Colonne « En stock » d'une liste d'achats : quantité en stock du produit (tous ses emplacements).

## Lien avec les listes et les listes à cocher

- « Utiliser » une liste (avec un multiplicateur) retire du stock les quantités de ses éléments consommables liés à un produit ; l'API renvoie ceux qui manquaient. Voir [Listes](lists.md).
- Cocher un élément consommable d'une liste à cocher retire sa quantité du stock ; décocher la rend.

## Tâches de fond

Aucune.
