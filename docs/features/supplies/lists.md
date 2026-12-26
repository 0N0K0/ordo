# Listes

Ce que l'utilisateur peut faire avec les listes : des listes d'éléments utilisés ensemble (une recette, le contenu d'une valise, une trousse…), qui peuvent contenir d'autres listes (« Week-end ski » contient « Valise de base »), ajoutées aux listes d'achats et aux commandes, utilisées pour retirer leurs éléments du stock, ou attachées à une routine, un évènement ou une tâche pour en faire une liste à cocher. Sources : `apps/web/src/features/lists/`. Règles : [Règles des listes](../../business-rules/supplies/lists.md) ; code : [Code web des listes](../../web/features/supplies/lists.md).

## Accès

- Page « Listes », route `/lists` (`PAGES.lists`, icône `ClipboardTextIcon`), dans la navigation principale.
- Page d'une liste : `/lists/:id` (`listPath(id)`).
- Onglet « Listes » de la page d'un projet : le même tableau, limité aux listes du projet (la colonne « Projet » y est masquée par défaut ; une liste créée là est rattachée au projet).
- Paramètres (barre latérale « Paramètres des listes »), sur la page des listes et sur celle d'une liste ; aussi dans les paramètres d’un projet, depuis son onglet « Listes ».

## Page des listes

Tableau de données commun (vue `lists`, voir [Tableau de données](../../web/components/data-table.md)).

| Colonne (id) | Libellé         | Par défaut                       | Contenu                                                                                                          |
| ------------ | --------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `label`      | « Libellé »     | visible, verrouillée             | Avatar (image, ou initiales sur sa couleur), lien vers la page de la liste, badge « Archivée ».                                                         |
| `categories` | « Catégories »  | visible                          | Catégories de listes, modifiables sur place (ajouts et retraits appliqués à la sélection). Filtre, regroupement. |
| `project`    | « Projet »      | visible (masquée dans un projet) | Projet, modifiable sur place. Filtre, regroupement.                                                              |
| `items`      | « Éléments »    | visible                          | Éléments l'un sous l'autre avec leur quantité, une liste contenue avec son multiplicateur (« Valise de base · × 1 ») (la description en infobulle).                                     |
| `usedBy`     | « Rattachée à » | masquée                          | Nombre de routines, évènements et tâches qui l'utilisent.                                                        |
| `updatedAt`  | « Modifiée le » | masquée                          | Date de dernière modification.                                                                                   |

- Recherche : « Rechercher (libellé, élément) ».
- Interrupteur « Afficher les archivées » ; une liste archivée est en lecture seule.
- Un clic sur une ligne ouvre la page de la liste.
- « Nouvelle liste » crée une liste « Nouvelle liste » (dans le projet de l'onglet) et ouvre sa page.
- Menu d'une liste : « Modifier » (ou « Voir » si archivée), « Utiliser cette liste… », « Dupliquer » (la copie s’appelle « Valise (2) », le premier numéro libre ; toast « Liste dupliquée. »), « Archiver » / « Restaurer », « Supprimer ».
- Sélection (« 3 listes sélectionnées ») : « Dupliquer » (pas si une liste archivée est sélectionnée), « Archiver » / « Restaurer », « Supprimer ».
- État vide : « Aucune liste : une recette, le contenu d'une valise, une trousse… à ajouter aux listes d'achats ou à cocher pour une routine, un évènement, une tâche. »

Suppression (dialogue de confirmation) : « La liste « … » et ses 3 éléments et 1 liste contenue (les listes elles-mêmes restent) seront supprimés définitivement, et retirés des 2 routines, évènements ou tâches qui l'ont. Elle sera retirée des 2 listes qui la contiennent. Les listes d'achats et les listes à cocher déjà faites la gardent. » (le texte s'adapte au nombre de listes, d'éléments, de listes contenues, d'utilisations et de listes qui la contiennent ; plusieurs listes : « et leurs éléments et leurs listes contenues (les listes elles-mêmes restent) »).

Brouillons : une liste en brouillon porte le badge « Brouillon » ; « Nouvelle liste » a « Nouveau brouillon » dans son menu ; la barre de sélection propose « Mettre en brouillon » / « Rendre active » ; la colonne « Brouillon » (masquée) les filtre ; « Archiver » est désactivé sur un brouillon ; sa page a le bouton d’état « Brouillon » / « Active » dans son en-tête, et « Ajouter à une liste d’achats… » désactivé (« Liste en brouillon : rendez-la active pour l’ajouter. »). Voir [Brouillons](../../business-rules/cross-cutting/drafts.md#à-lécran).

## Page d'une liste

- En-tête : retour « Listes », titre, badge « Archivée », sous-titre « 3 éléments · rattachée à 2 routines, évènements ou tâches · contenue dans 1 liste ».
- Action « Utiliser cette liste » (pas si archivée).
- Menu : « Ajouter à une liste d’achats… » (liste non archivée ; panneau « Ajouter « … » à une liste d’achats » : « Liste d’achats » parmi celles ni closes ni archivées (deux du même nom suivies du jour de leur création, « Courses · 3 déc. 2026 » ; un squelette pendant leur chargement), « Fois » ou les portions, le texte de l'ajout depuis une liste d'achats et « Un produit suivi en stock n’ajoute que ce qui manque au stock. », « Ajouter » ; même ajout et même toast que depuis la liste d'achats, voir [Listes dans une liste d'achats](#listes-dans-une-liste-dachats) ; « Nouvelle liste d’achats » ferme le panneau et ouvre la création d'une liste d'achats avec cette liste choisie, une fois : le multiplicateur choisi ne la suit pas, comme toute liste choisie à la création), « Dupliquer » (ouvre la copie), « Archiver » / « Restaurer », « Supprimer » (retour aux listes) ; avec des minuteurs enregistrés (liste non archivée), section « Minuteurs » : « Lancer « Œufs durs (9 min) » » démarre aussitôt le minuteur, rattaché à la liste (sa sonnerie : « Ouvrir la liste »).
- Champs enregistrés chacun dès qu'il change (les textes en les quittant) : « Libellé » (requis, 250 caractères au plus ; vide, l'erreur s'affiche dessous et rien n'est enregistré), « Projet » (« Aucun : liste de l'espace »), « Catégories », « Portions » (facultatives, nombre entier de 1 à 999, en le quittant ; « Pour combien elle est faite : demandée pour 6, une liste pour 4 compte 1,5 fois. »), « Couleur » (facultative, en la quittant), « Image » (choisie ou retirée, son aperçu avec les initiales sur la couleur ; masquée si archivée), « Note » (texte multiligne, 4 000 caractères au plus), « Minuteurs » (minuteurs enregistrés de l’espace que la liste lance, voir [Alarmes](../activities/alarms.md#minuteurs-enregistrés) ; enregistrés à part, dès qu’ils changent). « Enregistrement… » puis « Enregistré » au-dessus ; un échec remet le champ comme il était, dans un toast d'erreur ; un champ changé ailleurs est repris. En lecture seule si la liste est archivée.
- Liste introuvable : page « Cette liste » introuvable, avec un retour vers « Listes ».

### Tableau des éléments

Vue `list-items`. Chaque cellule se modifie sur place, et sur une sélection de cellules d'une colonne pour toutes les lignes sélectionnées.

| Colonne (id)   | Libellé                  | Contenu                                                                                                                      |
| -------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `label`        | « Élément »              | Libellé (250 caractères au plus).                                                                                            |
| `product`      | « Produit »              | Produit des achats ; les produits archivés ne sont plus proposés (sauf celui déjà choisi). |
| `category`     | « Catégorie »            | Catégorie des achats (groupée en arbre, « Sans catégorie »).                                                                                                        |
| `quantity`     | « Quantité »             | Nombre, 5 décimales.                                                                                                         |
| `unit`         | « Unité »                | Unité.                                                                                                                       |
| `consumable`   | « Consommable »          | Coché : consommé quand la liste est utilisée (une recette) ; décoché : revient (une valise). Groupes « Consommable » / « Permanent ».                                 |
| `store`        | « Magasin »              | Comme les éléments des listes d'achats.                                                                                      |
| `conservation` | Conservation             | Périssable et mode de conservation.                                                                                          |
| `people`       | « Bénéficiaires »        | Membres et relations.                                                                                                        |
| `url`          | « Lien vers le produit » | Lien `http` ou `https`.                                                                                                      |
| `optional`     | « Facultatif »           | Acheté si possible. « Facultatif » / « Obligatoire » (coche bleue, triangle orange).                                                                                                          |
| `note`         | « Description »          | Markdown, modifiable dans l'éditeur markdown ouvert dans un popover.                                                         |
| commentaires   | (colonne commune)        | Nombre de commentaires de l'élément.                                                                                         |

- Recherche : « Rechercher (élément, description) ».
- Ligne d'ajout « Ajouter un élément dans … » : un libellé puis Entrée ; s'il correspond au nom d'un produit, l'élément devient ce produit (catégorie, unité, consommable). Dans un groupe, l'élément prend la valeur du groupe (catégorie, unité, magasin, consommable, facultatif, conservation, bénéficiaires) ; pas de ligne dans les groupes où c'est impossible (« avec produit »…).
- « Depuis les produits » : panneau « Ajouter des produits », « Produits » par libellé (non archivés, comme pour une liste d’achats) ; toast « 3 éléments ajoutés. ».
- « Une liste » : panneau « Ajouter une liste », « Liste » (avec son avatar ; ni les archivées, ni la liste elle-même, ni celles qui la contiennent, même par d'autres) et « Fois » (multiplicateur tel quel, même quand la liste a des portions), texte « Ses éléments comptent dans cette liste, multipliés : la changer change cette liste ; les listes d’achats et listes à cocher déjà faites gardent leur copie. » ; toast « Liste ajoutée. ». La ligne d'une liste contenue montre son avatar et son nom, lien vers sa page, et son multiplicateur dans la colonne « Quantité » (« 2 fois », modifiable sur place, 0,25 à 999) ; ses autres cellules sont vides et une modification en masse la laisse de côté ; elle se retire comme un élément. Un ajout qui fermerait une boucle est refusé (« Ce lien créerait une boucle. »).
- Menu d'un élément : « Commentaires » (panneau), « Retirer » (confirmation : « « … » sera retiré de la liste, avec ses commentaires. Les listes d’achats et listes à cocher déjà faites le gardent. »).
- Sélection : « Retirer » (« 3 éléments seront retirés de la liste. »).
- État vide : « Aucun élément : tapez-en un ci-dessous, ou ajoutez des produits. » (« Aucun élément. » si archivée), avec sous lui la ligne d’ajout du tableau (pas archivée).

## Utiliser une liste

Panneau « Utiliser « … » » : « Combien de fois » (multiplicateur de 0,25 à 999, 5 décimales, préfixe « × » ; une liste qui a des portions : « Portions », préfixe « pour », « pour 6 » d'une liste pour 4 l'utilise 1,5 fois ; le multiplicateur est arrondi à 5 décimales, 5 portions d'une liste pour 3 : 1,66667 fois), bouton « Utiliser ». Les éléments consommables qui sont des produits suivis en stock en sont retirés (ceux des listes qu'elle contient aussi, les quantités d'un même produit additionnées), les lots qui périment le plus tôt d'abord.

- Tout retiré : toast « 3 éléments retirés du stock. » (un élément par produit).
- Sinon : toast d'information « 2 éléments retirés du stock » / « Rien n'a été retiré du stock », avec « Pas assez en stock : … » ou « Aucun élément consommable de cette liste n'est suivi en stock. ».

Voir [Stock](stock.md).

## Listes dans une liste d'achats

Partout où une liste se choisit (ajout à une liste d’achats ou à une liste à cocher, listes d’une routine, d’un évènement ou d’une tâche, nouvelle liste d’achats) et dans les listes d’un élément en lecture, chaque liste a son avatar (son image, ou ses initiales sur sa couleur).

Une liste en brouillon ne s’ajoute nulle part (liste d’achats, liste à cocher, nouvelle attache à une routine, un évènement ou une tâche) : « Liste en brouillon : rendez-la active pour l’ajouter. » ; déjà attachée, les listes à cocher faites ensuite la laissent de côté.

Sur la page d'une liste d'achats, « Ajouter » › « Depuis une liste… » ouvre « Ajouter une liste » :

- « Liste » (les archivées ne sont pas proposées) et « Fois » (« Portions », « pour 6 », quand la liste choisie a des portions).
- Une liste qui en contient d'autres y est dépliée : leurs éléments s'ajoutent aussi, multipliés, notés comme venant de la liste ajoutée.
- Texte : « Ses éléments s’ajoutent à ceux déjà présents : un même produit (ou un même libellé dans la même unité) n'y figure qu'une fois, quantités additionnées et listes indiquées. Un produit suivi en stock n’ajoute que ce qui manque au stock. »
- Un produit suivi en stock (régulier ou occasionnel), dans son unité, n'est à acheter que pour ce qui manque au stock pour toute la liste d’achats, lu à chaque chargement (3 kg de farine en stock, une recette de 5 kg puis une de 2 kg : 4 kg) ; entièrement couvert, sa ligne reste à 0, grisée, avec le badge « déjà en stock ». Retirer une liste, utiliser le stock : la quantité calculée suit (pas une quantité tapée à la main). Un élément dans une autre unité que celle du produit est à acheter pour ce que demandent ses listes.
- « Listes déjà ajoutées » : chaque liste déjà ajoutée (pas celles supprimées depuis), avec « Retirer » (« Retirer « … » de la liste d’achats », ou « … de la commande ») ; confirmation : d'une liste d'achats ou d'une commande sans liste, « La part de « … » sera retirée des quantités de la liste d’achats (de la commande), et les éléments qu’elle seule apportait (pas encore achetés ou cochés) seront supprimés. » ; d'une commande d'une liste d'achats, « La part de « … » quittera la commande : elle revient sur la liste d’achats, dans aucune commande. ».
- Toasts « Liste ajoutée. », « Liste retirée. » ; quand le stock en couvre une part : « Liste ajoutée : 2 éléments ajoutés, 3 déjà en stock. ».

Voir [Achats](shopping.md).

## Listes d'une routine, d'un évènement, d'une tâche

Dans le formulaire d'une routine, d'une occurrence d'évènement et le panneau d'une tâche, la section « Listes » :

- « Chaque occurrence a sa liste à cocher, faite de ces listes à son ouverture (modifiable ensuite). »
- Une ligne par liste : choix de la liste, multiplicateur (« Fois » ; « Portions », « pour 6 », quand la liste a des portions), « Retirer » ; « Ajouter une liste » (désactivé s'il n'en reste aucune à ajouter). Enregistré à chaque changement : une liste choisie, ajoutée ou retirée aussitôt, un multiplicateur en quittant son champ (ou en fermant le panneau pendant sa saisie) ; vidé ou nul, il n'est pas enregistré, « Multiplicateur positif attendu. » dessous. Les listes archivées ne sont plus proposées (celles déjà attachées restent).
- Bouton « Liste à cocher » (tâche) ou « Liste à cocher du 10 nov. 2026 » (occurrence en cours de la routine, occurrence de l'évènement) : ouvre la liste dans le panneau latéral (`lg`), titre « Liste à cocher · … · … ».

## Liste à cocher

Une liste à cocher par occurrence de routine ou d'évènement, une par tâche. Faite à la première ouverture à partir des listes attachées, dépliées (les listes qu'elles contiennent comprises ; éléments additionnés : même produit, ou même libellé et unité, sur une seule ligne), puis indépendante des listes.

- En-tête : « 2 / 5 faits · lundi 10 novembre 2026 ».
- « Ajouter une liste » : même panneau que pour les listes d'achats (sans retrait), éléments additionnés à ceux de la liste d’achats.
- « Refaire depuis les listes » (confirmation : « La liste à cocher sera refaite à partir des listes : ce qui est coché, ajouté ou modifié dans cette liste à cocher sera perdu. », toast « Liste à cocher refaite. »).
- Tableau (vue `checklist`) : « Fait » (bouton d’état : rond gris vide « À faire », rond vert coché « Fait », la colonne en lecture seule les mêmes en carré ; infobulle « Marquer comme fait » / « Marquer comme à faire » ; groupes « Faits » / « À faire »), « Élément », « Quantité », « Unité », « Catégorie », « Consommable » (masquée ; bouton d’état « Consommable » / « Permanent » ; consommable, un élément d’un produit est retiré du stock quand il est coché et rendu quand il est décoché), « Description » (masquée ; markdown, modifiable dans l'éditeur markdown ouvert dans un popover), « Listes » (les listes attachées ou ajoutées d'où vient l'élément, une liste supprimée depuis par son nom ; filtre, regroupement). Les lignes faites sont marquées comme telles.
- Ligne d'ajout « Ajouter un élément dans … » (élément consommable par défaut, valeur du groupe reprise) ; la liste à cocher vide garde la sienne, sous « Aucun élément : tapez-en un ci-dessous, ou ajoutez une liste. ».
- « Retirer » un élément (menu) ou une sélection, avec confirmation « Retirer l’élément » / « Retirer les éléments » : « « X » sera retiré de la liste à cocher, avec sa coche ; ce qu’il avait sorti du stock y sera rendu. » (« 3 éléments seront retirés… avec leurs coches ; ce qu’ils avaient sorti… ») ; toast « Élément retiré. » / « 3 éléments retirés. ».
- Sans liste attachée : « Aucune liste : ajoutez-en pour faire la liste à cocher. » et le champ des listes.

## Paramètres

« Paramètres des listes » :

- « Catégories de listes » : « Classent les listes (recettes, valises, trousses…) : une liste peut en avoir plusieurs. » Libellé (250 caractères au plus, unique parmi ses sœurs), couleur et catégorie parente ; usage affiché ; supprimer une catégorie la retire des listes. Voir [Paramètres](../cross-cutting/settings.md). Une catégorie est partagée avec les autres fonctionnalités pour lesquelles elle est utilisable ([Catégories](../../business-rules/cross-cutting/categories.md)) ; seules celles utilisables ici sont listées et proposées, et une catégorie créée ici l’est pour cette fonctionnalité.
- Les catégories des éléments (celles des achats, aussi dans les paramètres des achats et de l’inventaire), avec leur usage partout (produits, listes d’achats, stock, listes, listes à cocher).
- Les unités (celles des achats, aussi dans les paramètres des achats et de l’inventaire), avec leur usage partout (produits, listes d’achats, stock, listes, listes à cocher).
- En dernier, « Colonnes des nouvelles vues » des tableaux « Listes », « Une liste » et « Listes à cocher » (la liste à cocher d’une tâche, d’une routine ou d’un évènement) ([Colonnes des nouvelles vues](../cross-cutting/settings.md#colonnes-des-nouvelles-vues)).

## PRO et PERSO

Aucune différence : les listes et listes à cocher fonctionnent de la même façon dans les deux types d'espace.
