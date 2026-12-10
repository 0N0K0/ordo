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

1. **Un état « Brouillon »** sur les tâches, routines, prévisions et budgets de trésorerie, factures récurrentes, listes d’achats et fiches. Les évènements, alarmes, projets, tableaux de bord, réglages (catégories, types, créneaux), personnes, clients, temps passés et mouvements réels de trésorerie n’en ont pas.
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

## Économat : produits, listes, stock et commandes

### Besoin

- Des **listes d’achats**.
- Des **listes** réutilisables (aujourd’hui « fiches ») dans les listes d’achats, les tâches, les routines et les évènements, qui peuvent contenir d’autres listes.
- Un **catalogue de produits** utilisable dans les listes et les listes d’achats.
- Un **suivi du stock** après achat et consommation, qui dit ce qui manque.
- Des **commandes** à distance suivies colis par colis.

### Ce qui existe

Quatre notions se recouvrent : la référence (`ShoppingBaseList`, un groupe de produits dont chaque produit fait partie, avec son « Manque »), la fiche (`Sheet`, une liste d’éléments réutilisable), le produit (dans une référence) et l’article du stock (`StockItem`, une copie du produit avec ses lots, possible sans produit). Une liste d’achats a une « commande à distance » (un interrupteur et un lieu) et des livraisons ; une livraison réceptionnée coche achetés tous ses éléments.

### Ce qu’il faut changer

**Produits.** Un seul catalogue de l’espace, rangé par l’arbre des catégories des achats ; un produit n’appartient plus à une référence. Il porte ses réglages (unité, magasin, conservation, suivi en stock, consommable) et dit s’il est **à renouveler régulièrement** (le lait, consommé chaque jour) ou **occasionnel** (la pâte feuilletée, achetée quand une liste en a besoin).

**Manque.**

- Produit à renouveler, suivi en stock : en manque quand son stock passe sous son seuil (facultatif ; sans seuil, à 0).
- Produit à renouveler, non suivi : « Manque » à la main, comme aujourd’hui.
- Produit occasionnel : jamais en manque de lui-même, même absent du stock ; il est acheté quand une liste ajoutée à une liste d’achats en demande plus que le stock n’en a.

**Listes** (les fiches, qui remplacent aussi les références). Une ligne est un produit avec une quantité, un texte libre (« Passeport »), ou une **autre liste** avec un multiplicateur (« Week-end ski » contient « Valise de base » × 1). Une liste imbriquée est un lien vivant : la changer change les listes qui la contiennent ; une liste d’achats ou une liste à cocher déjà faite garde sa copie. Une liste mise dans elle-même, même par un détour, est refusée. Une liste a un nombre de **portions** de base : demandée « pour 6 » quand elle est faite pour 4, elle est multipliée par 1,5. Les listes servent comme les fiches aujourd’hui : ajoutées à une liste d’achats, attachées à une tâche, une routine ou un évènement (sa liste à cocher), « utilisées » pour sortir leurs produits du stock. Elles regroupent aussi les produits (« Courses de la semaine »).

**Stock.** Les lots sont rangés par produit et par emplacement, sans article : tout ce qui est en stock est un produit du catalogue. Entrées : les achats et les réceptions ; sorties : les coches des listes à cocher et l’usage d’une liste. Un encart « Bientôt périmés » (économat, « Ma journée ») lit les dates des lots.

**Listes d’achats.** Remplies depuis les listes (multipliées, les listes imbriquées dépliées), les produits un par un, ou « les produits en manque ». Le mode collecte, les quantités additionnées par produit, le lien avec la trésorerie et les bénéficiaires restent.

**Commandes.** Une commande a un magasin, une date, un numéro, un lien vers la commande sur le site du magasin, un montant (lié à un mouvement de trésorerie) et ses livraisons. Une liste d’achats peut avoir plusieurs commandes, et une commande peut exister sans liste (ses produits ajoutés directement).

- **Livraisons** d’une commande : plusieurs colis ou retraits, chacun avec ses éléments, son lieu (livraison ou retrait, ouvert sur la carte), sa période attendue et son lien de suivi.
- **État** d’une livraison : « À venir », « En retard » (période passée sans réception), « Livrée le … » ; un retrait : « À retirer avant le … », « Retirée le … ».
- **Réception élément par élément** : quantité reçue, « Manquant » (remis à acheter), « Remplacé par… » (un autre produit) ; les éléments reçus entrent dans le stock.
- Une livraison attendue apparaît dans l’agenda et dans « Ma journée » (« Drive à retirer, 17:00 – 19:00 »).
- **Retours** : un élément renvoyé ressort du stock et peut être lié au remboursement en trésorerie.

**Données en place.** Une migration fait de chaque référence une liste de ses produits (sans quantité), met les produits au catalogue, rattache chaque article du stock à son produit (en créant le produit d’un article qui n’en a pas) et fait de chaque commande à distance une commande de sa liste avec ses livraisons.

**Mots.** « Fiche » devient « Liste » ; « Référence » disparaît ; « Liste d’achats » (partout, jamais « liste de courses ») et « Liste à cocher » restent.
