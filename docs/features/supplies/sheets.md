# Fiches

Ce que l'utilisateur peut faire avec les fiches : des listes d'éléments utilisés ensemble (une recette, le contenu d'une valise, une trousse…), qui peuvent contenir d'autres fiches (« Week-end ski » contient « Valise de base »), ajoutées aux listes d'achats et aux commandes, utilisées pour retirer leurs éléments du stock, ou attachées à une routine, un évènement ou une tâche pour en faire une liste à cocher. Sources : `apps/web/src/features/sheets/`. Règles : [Règles des fiches](../../business-rules/supplies/sheets.md) ; code : [Code web des fiches](../../web/features/supplies/sheets.md).

## Accès

- Page « Fiches », route `/sheets` (`PAGES.sheets`, icône `ClipboardTextIcon`), dans la navigation principale.
- Page d'une fiche : `/sheets/:id` (`sheetPath(id)`).
- Onglet « Fiches » de la page d'un projet : le même tableau, limité aux fiches du projet (la colonne « Projet » y est masquée par défaut ; une fiche créée là est rattachée au projet).
- Paramètres (barre latérale « Paramètres des fiches »), sur la liste et sur la page d'une fiche ; aussi dans les paramètres d’un projet, depuis son onglet « Fiches ».

## Liste des fiches

Tableau de données commun (vue `sheets`, voir [Tableau de données](../../web/components/data-table.md)).

| Colonne (id) | Libellé         | Par défaut                       | Contenu                                                                                                          |
| ------------ | --------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `label`      | « Libellé »     | visible, verrouillée             | Avatar (image, ou initiales sur sa couleur), lien vers la page de la fiche, badge « Archivée ».                                                         |
| `categories` | « Catégories »  | visible                          | Catégories de fiches, modifiables sur place (ajouts et retraits appliqués à la sélection). Filtre, regroupement. |
| `project`    | « Projet »      | visible (masquée dans un projet) | Projet, modifiable sur place. Filtre, regroupement.                                                              |
| `items`      | « Éléments »    | visible                          | Éléments l'un sous l'autre avec leur quantité, une fiche contenue avec son multiplicateur (« Valise de base · × 1 ») (la description en infobulle).                                     |
| `usedBy`     | « Rattachée à » | masquée                          | Nombre de routines, évènements et tâches qui l'utilisent.                                                        |
| `updatedAt`  | « Modifiée le » | masquée                          | Date de dernière modification.                                                                                   |

- Recherche : « Rechercher (libellé, élément) ».
- Interrupteur « Afficher les archivées » ; une fiche archivée est en lecture seule.
- Un clic sur une ligne ouvre la page de la fiche.
- « Nouvelle fiche » crée une fiche « Nouvelle fiche » (dans le projet de l'onglet) et ouvre sa page.
- Menu d'une fiche : « Modifier » (ou « Voir » si archivée), « Utiliser cette fiche… », « Dupliquer » (toast « Fiche dupliquée. »), « Archiver » / « Restaurer », « Supprimer ».
- Sélection (« 3 fiches sélectionnées ») : « Dupliquer » (pas si une fiche archivée est sélectionnée), « Archiver » / « Restaurer », « Supprimer ».
- État vide : « Aucune fiche : une recette, le contenu d'une valise, une trousse… à ajouter aux listes d'achats ou à cocher pour une routine, un évènement, une tâche. »

Suppression (dialogue de confirmation) : « La fiche « … » et ses 3 éléments et 1 fiche contenue (les fiches elles-mêmes restent) seront supprimés définitivement, et retirés des 2 routines, évènements ou tâches qui l'ont. Elle sera retirée des 2 fiches qui la contiennent. Les listes d'achats et les listes à cocher déjà faites la gardent. » (le texte s'adapte au nombre de fiches, d'éléments, de fiches contenues, d'utilisations et de fiches qui la contiennent ; plusieurs fiches : « et leurs éléments et leurs fiches contenues (les fiches elles-mêmes restent) »).

## Page d'une fiche

- En-tête : retour « Fiches », titre, badge « Archivée », sous-titre « 3 éléments · rattachée à 2 routines, évènements ou tâches · contenue dans 1 fiche ».
- Action « Utiliser cette fiche » (pas si archivée).
- Menu : « Dupliquer » (ouvre la copie), « Archiver » / « Restaurer », « Supprimer » (retour à la liste) ; avec des minuteurs enregistrés (fiche non archivée), section « Minuteurs » : « Lancer « Œufs durs (9 min) » » démarre aussitôt le minuteur, rattaché à la fiche (sa sonnerie : « Ouvrir la fiche »).
- Champs enregistrés chacun dès qu'il change (les textes en les quittant) : « Libellé » (requis, 250 caractères au plus ; vide, l'erreur s'affiche dessous et rien n'est enregistré), « Projet » (« Aucun : fiche de l'espace »), « Catégories », « Portions » (facultatives, nombre entier de 1 à 999, en le quittant ; « Pour combien elle est faite : demandée pour 6, une fiche pour 4 compte 1,5 fois. »), « Couleur » (facultative, en la quittant), « Image » (choisie ou retirée, son aperçu avec les initiales sur la couleur ; masquée si archivée), « Note » (texte multiligne, 4 000 caractères au plus), « Minuteurs » (minuteurs enregistrés de l’espace que la fiche lance, voir [Alarmes](../activities/alarms.md#minuteurs-enregistrés) ; enregistrés à part, dès qu’ils changent). « Enregistrement… » puis « Enregistré » au-dessus ; un échec remet le champ comme il était, dans un toast d'erreur ; un champ changé ailleurs est repris. En lecture seule si la fiche est archivée.
- Fiche introuvable : page « Cette fiche » introuvable, avec un retour vers « Fiches ».

### Tableau des éléments

Vue `sheet-items`. Chaque cellule se modifie sur place, et sur une sélection de cellules d'une colonne pour toutes les lignes sélectionnées.

| Colonne (id)   | Libellé                  | Contenu                                                                                                                      |
| -------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `label`        | « Élément »              | Libellé (250 caractères au plus).                                                                                            |
| `product`      | « Produit »              | Produit des achats ; les produits archivés ne sont plus proposés (sauf celui déjà choisi). |
| `category`     | « Catégorie »            | Catégorie des achats (groupée en arbre, « Sans catégorie »).                                                                                                        |
| `quantity`     | « Quantité »             | Nombre, 3 décimales.                                                                                                         |
| `unit`         | « Unité »                | Unité.                                                                                                                       |
| `consumable`   | « Consommable »          | Coché : consommé quand la fiche est utilisée (une recette) ; décoché : revient (une valise). Groupes « Consommable » / « Permanent ».                                 |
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
- « Une fiche » : panneau « Ajouter une fiche », « Fiche » (avec son avatar ; ni les archivées, ni la fiche elle-même, ni celles qui la contiennent, même par d'autres) et « Fois » (multiplicateur tel quel, même quand la fiche a des portions), texte « Ses éléments comptent dans cette fiche, multipliés : la changer change cette fiche ; les listes déjà faites gardent leur copie. » ; toast « Fiche ajoutée. ». La ligne d'une fiche contenue montre son avatar et son nom, lien vers sa page, et son multiplicateur dans la colonne « Quantité » (« 2 fois », modifiable sur place, 0,25 à 999) ; ses autres cellules sont vides et une modification en masse la laisse de côté ; elle se retire comme un élément. Un ajout qui fermerait une boucle est refusé (« Ce lien créerait une boucle. »).
- Menu d'un élément : « Commentaires » (panneau), « Retirer » (confirmation : « « … » sera retiré de la fiche, avec ses commentaires. Les listes déjà faites le gardent. »).
- Sélection : « Retirer » (« 3 éléments seront retirés de la fiche. »).
- État vide : « Aucun élément : tapez-en un ci-dessous, ou ajoutez des produits. » (« Aucun élément. » si archivée).

## Utiliser une fiche

Panneau « Utiliser « … » » : « Combien de fois » (multiplicateur de 0,25 à 999, 2 décimales, préfixe « × » ; une fiche qui a des portions : « Portions », préfixe « pour », « pour 6 » d'une fiche pour 4 l'utilise 1,5 fois ; le multiplicateur est arrondi au centième, 5 portions d'une fiche pour 3 : 1,67 fois), bouton « Utiliser ». Les éléments consommables qui sont des produits suivis en stock en sont retirés (ceux des fiches qu'elle contient aussi, les quantités d'un même produit additionnées), les lots qui périment le plus tôt d'abord.

- Tout retiré : toast « 3 éléments retirés du stock. » (un élément par produit).
- Sinon : toast d'information « 2 éléments retirés du stock » / « Rien n'a été retiré du stock », avec « Pas assez en stock : … » ou « Aucun élément consommable de cette fiche n'est suivi en stock. ».

Voir [Stock](stock.md).

## Fiches dans une liste d'achats

Partout où une fiche se choisit (ajout à une liste d’achats ou à une liste à cocher, fiches d’une routine, d’un évènement ou d’une tâche, nouvelle liste d’achats) et dans les fiches d’un élément en lecture, chaque fiche a son avatar (son image, ou ses initiales sur sa couleur).

Sur la page d'une liste d'achats, « Ajouter » › « Depuis une fiche… » ouvre « Ajouter une fiche » :

- « Fiche » (les archivées ne sont pas proposées) et « Fois » (« Portions », « pour 6 », quand la fiche choisie a des portions).
- Une fiche qui en contient d'autres y est dépliée : leurs éléments s'ajoutent aussi, multipliés, notés comme venant de la fiche ajoutée.
- Texte : « Ses éléments s'ajoutent à ceux de la liste : un même produit (ou un même libellé dans la même unité) n'y figure qu'une fois, quantités additionnées et fiches indiquées. Un produit suivi en stock n’ajoute que ce qui manque au stock. »
- Un produit suivi en stock (régulier ou occasionnel), dans son unité, n'est à acheter que pour ce qui manque au stock pour toute la liste, lu à chaque chargement (3 kg de farine en stock, une recette de 5 kg puis une de 2 kg : 4 kg) ; entièrement couvert, sa ligne reste à 0, grisée, avec le badge « déjà en stock ». Retirer une fiche, utiliser le stock : la quantité à acheter suit. Un élément dans une autre unité que celle du produit est à acheter pour ce que demandent ses fiches.
- « Fiches de la liste » : chaque fiche déjà ajoutée (pas celles supprimées depuis), avec « Retirer » (confirmation : « La part de « … » sera retirée des quantités de la liste, et les éléments qu'elle seule apportait (pas encore achetés ou cochés) seront supprimés. »).
- Toasts « Fiche ajoutée. », « Fiche retirée. » ; quand le stock en couvre une part : « Fiche ajoutée : 2 éléments ajoutés, 3 déjà en stock. ».

Voir [Achats](shopping.md).

## Fiches d'une routine, d'un évènement, d'une tâche

Dans le formulaire d'une routine, d'une occurrence d'évènement et le panneau d'une tâche, la section « Fiches » :

- « Chaque occurrence a sa liste à cocher, faite de ces fiches à son ouverture (modifiable ensuite). »
- Une ligne par fiche : choix de la fiche, multiplicateur (« Fois » ; « Portions », « pour 6 », quand la fiche a des portions), « Retirer » ; « Ajouter une fiche » (désactivé s'il n'en reste aucune à ajouter). Enregistré à chaque changement : une fiche choisie, ajoutée ou retirée aussitôt, un multiplicateur en quittant son champ (ou en fermant le panneau pendant sa saisie) ; vidé ou nul, il n'est pas enregistré, « Multiplicateur positif attendu. » dessous. Les fiches archivées ne sont plus proposées (celles déjà attachées restent).
- Bouton « Liste à cocher » (tâche) ou « Liste à cocher du 10 nov. 2026 » (occurrence en cours de la routine, occurrence de l'évènement) : ouvre la liste dans le panneau latéral (`lg`), titre « Liste à cocher · … · … ».

## Liste à cocher

Une liste par occurrence de routine ou d'évènement, une par tâche. Faite à la première ouverture à partir des fiches attachées, dépliées (les fiches qu'elles contiennent comprises ; éléments additionnés : même produit, ou même libellé et unité, sur une seule ligne), puis indépendante des fiches.

- En-tête : « 2 / 5 faits · lundi 10 novembre 2026 ».
- « Ajouter une fiche » : même panneau que pour les listes d'achats (sans retrait), éléments additionnés à ceux de la liste.
- « Refaire depuis les fiches » (confirmation : « La liste sera refaite à partir des fiches : ce qui est coché, ajouté ou modifié dans cette liste sera perdu. », toast « Liste refaite. »).
- Tableau (vue `checklist`) : « Fait » (bouton d’état : rond gris vide « À faire », rond vert coché « Fait », la colonne en lecture seule les mêmes en carré ; infobulle « Marquer comme fait » / « Marquer comme à faire » ; groupes « Faits » / « À faire »), « Élément », « Quantité », « Unité », « Catégorie », « Consommable » (masquée ; bouton d’état « Consommable » / « Permanent » ; consommable, un élément d’un produit est retiré du stock quand il est coché et rendu quand il est décoché), « Description » (masquée ; markdown, modifiable dans l'éditeur markdown ouvert dans un popover), « Fiches » (les fiches attachées ou ajoutées d'où vient l'élément, une fiche supprimée depuis par son nom ; filtre, regroupement). Les lignes faites sont marquées comme telles.
- Ligne d'ajout « Ajouter un élément dans … » (élément consommable par défaut, valeur du groupe reprise).
- « Retirer » un élément (menu) ou une sélection, avec confirmation « Retirer l’élément » / « Retirer les éléments » : « « X » sera retiré de la liste à cocher, avec sa coche ; ce qu’il avait sorti du stock y sera rendu. » (« 3 éléments seront retirés… avec leurs coches ; ce qu’ils avaient sorti… ») ; toast « Élément retiré. » / « 3 éléments retirés. ».
- Sans fiche attachée : « Aucune fiche : ajoutez-en pour faire la liste à cocher. » et le champ des fiches.

## Paramètres

« Paramètres des fiches » :

- « Catégories de fiches » : « Classent les fiches (recettes, valises, trousses…) : une fiche peut en avoir plusieurs. » Libellé (250 caractères au plus, unique) et couleur ; usage affiché ; supprimer une catégorie la retire des fiches. Voir [Paramètres](../cross-cutting/settings.md).
- Les catégories des éléments (celles des achats, aussi dans les paramètres des achats et de l’inventaire), avec leur usage partout (produits, listes d’achats, stock, fiches, listes à cocher).
- Les unités (celles des achats, aussi dans les paramètres des achats et de l’inventaire), avec leur usage partout (produits, listes d’achats, stock, fiches, listes à cocher).
- En dernier, « Colonnes des nouvelles vues » des tableaux « Fiches », « Une fiche » et « Listes à cocher » (la liste à cocher d’une tâche, d’une routine ou d’un évènement) ([Colonnes des nouvelles vues](../cross-cutting/settings.md#colonnes-des-nouvelles-vues)).

## PRO et PERSO

Aucune différence : les fiches et listes à cocher fonctionnent de la même façon dans les deux types d'espace.
