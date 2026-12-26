# Nommage : libellés, noms, doublons, limites

Règles communes aux libellés et aux noms : mots employés, longueurs maximales, unicité, comparaison des noms, copies et noms de fichiers. Sources : `packages/shared/src/core/rules.ts`, `packages/shared/src/core/text.ts`, `packages/shared/src/core/workspace.ts`, `apps/api/src/services/core/labels.ts`, `apps/api/src/graphql/errors.ts`, `apps/api/prisma/schema.prisma`.

Voir aussi : [core](../../shared/cross-cutting/core.md), [Erreurs](errors.md), [Archivage](archiving.md).

## Libellé ou nom

- Le champ s'appelle « Libellé » pour tout `label` ; « Nom » seulement pour les personnes physiques ou morales (contributeurs, relations, contacts, clients, tiers, entreprise).
- Dans la base, l'API et les données JSON (sources des listes, jeux de données des graphiques, instantané de prestation), tout libellé s'appelle `label`, titres et espaces de travail compris ; seules les personnes gardent `name` : contributeurs, utilisateurs, relations, contacts, clients, tiers de trésorerie.
- Message d'un libellé vide : « Le libellé est requis. » (`requiredText`) ; d'un nom vide : « Le nom est requis. » (`personNameSchema`) ; variantes : « Le prénom est requis. », « Le nom de la société est requis. », « Le numéro est requis. ».
- Tout libellé est « trimé » ; un texte facultatif vide est enregistré `null` (`optionalText`).
- Message de longueur : « 250 caractères maximum. » (texte court), « 500 caractères maximum. » (mention légale), « 4 000 caractères maximum. » (zone de texte), « Texte trop long. » (markdown).

## Mots employés

Les mots du domaine, les mêmes dans l’interface, les messages de l’API et la documentation (voir aussi le [Glossaire](../../glossary.md)) ; les libellés d’écran qui les emploient sont dans les pages des fonctionnalités, et les mots communs à tous les écrans (« Développer » / « Réduire », « Actions de « X » », infobulle d’un bouton icône, « Cette action est irréversible. », « Prénom (moi) », « · Espace ») dans les [Règles d’expérience utilisateur](../../ux.md#un-mot-un-sens).

- Un horaire prévu de l'agenda (`WorkSchedule`) s'appelle partout « créneau » (« Créneaux de travail » en PRO, « Créneaux » en PERSO, « Type de créneau »). Les heures d'un créneau un jour donné sont ses « horaires » ; un intervalle de dates qui n'est pas un créneau est une « période ».
- « Ouverture » et « Échéance » : les deux jours qui bornent une tâche (`minDate`, `deadline`) s'appellent « Ouverture » et « Échéance » (« l'ouverture », « l'échéance », au féminin ; « date d'ouverture » quand un groupe nominal se lit mieux) ; le jour dès lequel une occurrence de routine peut être faite (`opensOn`, son premier jour) s'appelle aussi « Ouverture ». « À partir du » ne sert que dans les phrases ordinaires et pour les dates de début d'une alarme, d'un créneau, d'une recherche de mails ou d'une livraison.
- Copier un élément se dit partout « Dupliquer » (la copie garde le libellé de l'original, voir [Copies](#copies)) ; « Cloner » n'est pas employé.
- Changer une tâche en routine ou une routine en tâche se dit « Transformer en routine » / « Transformer en tâche » (écrans : [Tâches](../../features/activities/tasks.md#transformer-en-routine), [Routines](../../features/activities/routines.md)).
- Un créneau d'une autre nature (vacances, jours fériés, anniversaires…) s'appelle « éphéméride », au féminin (« une éphéméride », « Éphémérides », « Types d'éphémérides ») ; changer de nature se dit « Convertir en éphéméride » / « Convertir en créneau » (et « Convertir en type d'éphémérides » / « Convertir en type de créneau ») ; les périodes d'un contexte de trésorerie sont ses éphémérides. Écran : voir [Agenda](../../features/activities/calendar.md#créneaux-et-éphémérides).
- L'anniversaire d'une personne s'appelle « Anniversaire de Paul — 40 ans » (« — 1 an » ; sans âge quand l'année de naissance n'est pas connue), dans l'agenda et les rappels ; dans une condition de créneaux, « Anniversaire de Paul (éphéméride) » (parmi les créneaux) et tous les anniversaires « Anniversaires (éphéméride) » (parmi les types) ; celui d'une personne qui n'en a pas ou plus (archivée, retirée) « anniversaire retiré ». Un rappel quelques jours avant se dit « N jours avant, à HH:MM » (« 1 jour avant, à 09:00 »). Écrans : [Agenda](../../features/activities/calendar.md#anniversaires), champs des personnes dans [Trésorerie](../../features/finances/treasury.md#accès-et-espaces).
- Un rappel d'évènement compte depuis « le début » ou « la fin » (« À la fin », « 15 min avant la fin », « À 18:00, le dernier jour », « 3 jours avant le premier jour, à 09:00 ») ; un rappel de routine depuis « le début de l’ouverture », « la fin de l’ouverture », « le début de l’échéance » ou « la fin de l’échéance » (« Au début de l’ouverture », « 15 min avant la fin de l’échéance », « À 18:00, le jour de l’échéance », « 3 jours avant l’ouverture, à 09:00 »). La « sonnerie » est le son choisi ; « Sonnerie des alarmes » est la section des réglages. Écrans : [Alarmes](../../features/activities/alarms.md#ce-qui-sonne), [Mon compte](../../features/cross-cutting/account.md#section--sonnerie-des-alarmes-).
- Le **chrono** mesure le temps passé ; le **minuteur** compte à rebours et sonne à la fin (sans nom : « Minuteur ») ; un **minuteur enregistré** est un minuteur de l’espace prêt à relancer ; un **temps mort** est une attente d’une tâche ou d’une routine ; ni le minuteur ni le temps mort ne sont du temps passé. Écrans : [Temps passé et chrono](../../features/activities/time.md#le-chrono), [Minuteurs](../../features/activities/alarms.md#minuteurs).
- « Sonner hors de l’app » envoie des **notifications push** aux **appareils** (« un appareil », « Cet appareil »). Écran : voir [Mon compte](../../features/cross-cutting/account.md#sonner-hors-de-lapp).
- Personnes : « Contributeurs » et « Relations » en PRO, « Contributeurs » et « Proches » en PERSO ; l'équipe (PRO) ou le foyer (PERSO).
- Catégories de statut, accordées avec le nom qualifié : « Terminé » / « Annulé » pour un statut, « Terminée » / « Annulée » pour une tâche comptée ou groupée par elles (`TASK_STATUS_CATEGORY_LABELS`).
- Sens d'un mouvement : « Entrées » / « Sorties » partout.
- États d'une période : « À venir », « En cours », « Passée ».
- Un évènement sur des jours entiers : « Journée entière ».
- Boîte mail : « Nom <adresse> » partout (`accountLabel`, voir [Code web : mails](../../web/features/resources/mail.md)).

## Longueurs maximales

Une seule taille par sorte de texte, partout dans l'application (`packages/shared/src/core/rules.ts`).

| Sorte de texte                                                                                                                                                                                                                                                                                                                                 | Max    | Constante, schémas                                                                 | Message                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------- | ----------------------------- |
| Texte court libre : libellés de tous les items et des listes de réglages, noms de personnes (un seul schéma, `personNameSchema`), titres, lieu, adresse, motif, libellé de lien, recherche, critères de recherche mail, capital et mode de règlement de la société et des documents comptables                                                                        | 250    | `TEXT_MAX` ; `requiredText`, `optionalText`, `shortTextSchema`, `personNameSchema` | « 250 caractères maximum. »   |
| Zone de texte simple (plusieurs lignes, sans markdown) : notes de liste, de ressource de projet, de relance, de tiers et de relation, description d'une alarme, « Autres mentions »                                                                                                                                                            | 4 000  | `PLAIN_TEXT_MAX` ; `plainTextSchema`, `optionalPlainText`                          | « 4 000 caractères maximum. » |
| Mention légale de la société et des documents comptables : mention d'exonération de TVA, conditions de règlement, intérêts de retard, immatriculation                                                                                                                                                                                          | 500    | `LEGAL_TEXT_MAX` ; `legalTextSchema`, `optionalLegalText`                          | « 500 caractères maximum. »   |
| Markdown : description (tâche, routine, évènement, projet, jalon, temps, ligne et produit, document importé, mouvement de trésorerie), commentaire, objectif de sprint, introduction et conclusion d'un document comptable, note d'un produit, note d'un mouvement de stock, note d'un inventaire                                  | 65 536 | `MARKDOWN_MAX` ; `markdownSchema`, `markdownTextSchema`, `commentBodySchema`       | « Texte trop long. »          |

- Un champ édité avec l'éditeur markdown compte comme markdown (description d'une routine, d'un temps).
- Hors règle, chacun avec sa constante nommée : les champs à format (identifiant de mention 2 à 39, `HANDLE_MAX` ; identifiant de connexion 3 à 32 ; email 254 ; couleur ; heure ; clé de tableau 64, `TABLE_KEY_MAX` ; code postal 20 ; téléphone 30 ; numéro de TVA 20 ; code d'activité 20 ; SIREN, SIRET, IBAN, BIC ; serveur et identifiant de boîte mail 255 ; objet d'un mail 998), les adresses URL, la signature HTML d'une boîte mail (100 000, « Signature trop longue. »), le nom d'un fichier stocké (coupé à 200).
- Le web reprend les mêmes constantes pour `maxLength` (l'éditeur markdown est limité à `MARKDOWN_MAX`).
- La migration `20261119150000_text_sizes` a raccourci les valeurs enregistrées plus longues, documents comptables définitifs compris (leurs textes, leurs lignes et la société figée comme vendeur) : c'est la seule exception à la règle « un document définitif n'est jamais modifié ».
- Un libellé construit reste dans les 250 : report d'un évènement et mouvement de trésorerie d'une facture ou d'un règlement (`fitName`, le nom coupé, les mots fixes entiers), comparaison d'un graphique et libellé « facture récurrente — client » (`clipText`).

## Unicité

L'unicité est garantie par la base (contraintes `@@unique` de `schema.prisma`) ; l'API transforme la violation en `CONFLICT` sous le champ (`rethrowUnique`). La comparaison de la base est exacte (sensible à la casse et aux accents). Pour les lieux de premier niveau (index unique partiel `Place_top_label_key`, `parentId` nul) et les calendriers (`Calendar_workspaceId_label_key`), le service la vérifie aussi avant d'écrire, avec la même comparaison exacte (`assertLabelFree`, `services/core/labels.ts` : erreur `BAD_USER_INPUT` sous `label`) ; la base refuse celui écrit en même temps (`CONFLICT`, même message). Les projets parmi leurs frères (archivés compris : les sous-projets d’une même parente, les projets racines d’un même client, ou sans client) et les listes dans l’espace (archivées comprises) : le service le vérifie aussi avant d’écrire (`assertLabelFree`), la base refuse celui écrit en même temps (`Project_workspaceId_parentId_label_key`, `Project_client_top_label_key`, `Project_top_label_key`, `List_workspaceId_label_key` ; `CONFLICT`, même message). Les catégories parmi leurs sœurs, premier niveau compris : le service compare par la clé `categoryKey` (sans casse ni accents, ligatures écrites en deux lettres : « Cœur » est « COEUR »), la base refuse un libellé exactement égal écrit en même temps (`Category_workspaceId_parentId_label_key`, `Category_top_label_key`) ; voir [Catégories](categories.md).

| Élément                                  | Unique dans                                                                                                         | Message                                                                             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Statut de projet, statut de tâche        | l'espace                                                                                                            | « Un statut porte déjà ce libellé. »                                                |
| Catégorie                                | ses sœurs (même parente), premier niveau compris (base : `Category_top_label_key` ; vérifié d’abord par le service)  | « Une catégorie porte déjà ce libellé. »                                            |
| Priorité de tâche                        | l'espace                                                                                                            | « Une priorité porte déjà ce libellé. »                                             |
| Type de tâche, type de créneau             | l'espace                                                                                                            | « Un type porte déjà ce libellé. »                                                  |
| Statut de suivi de document              | l'espace et sa portée (devis / factures)                                                                            | « Un statut porte déjà ce libellé. »                                                |
| Minuteur enregistré (`SavedCountdown`)   | l'espace                                                                                                            | « Un minuteur porte déjà ce libellé. »                                              |
| Règle d'automatisation (`TaskAutomation`) | l'espace                                                                                                           | « Une règle porte déjà ce libellé. »                                                |
| Drapeau mail                             | l'espace                                                                                                            | « Un drapeau porte déjà ce libellé. »                                               |
| Magasin, mode de conservation, unité     | l'espace                                                                                                            | « Un magasin… », « Un mode de conservation… », « Une unité porte déjà ce libellé. » |
| Contexte de dépense                      | l'espace (c'est un type d'éphémérides : même unicité que les types)                                         | « Un type porte déjà ce libellé. »                                                  |
| Relation                                 | l'espace (par nom, et un contributeur au plus une fois)                                                             | « Une relation porte déjà ce nom. », « Ce contributeur est déjà une relation. »     |
| Lieu                                     | l'espace, parmi les lieux de premier niveau, archivés compris (base, vérifié d'abord par le service) ; zone : parmi les zones d'un même lieu (base) | « Un lieu porte déjà ce libellé. », « Une zone de ce lieu porte déjà ce libellé. »  |
| Compte de trésorerie                     | l'espace, archivés compris                                                                                          | « Un compte porte déjà ce libellé. »                                                |
| Carte à débit différé                    | l'espace, archivés compris                                                                                          | « Une carte porte déjà ce libellé. »                                                |
| Calendrier                               | l'espace, archivés compris (base, vérifié d'abord par le service)                                                   | « Un calendrier porte déjà ce libellé. »                                            |
| Projet                                   | ses frères : les sous-projets de sa parente ; projet racine : ceux de son client, ou ceux sans client ; archivés compris (base, vérifié d’abord par le service)| « Un projet porte déjà ce libellé. »                                                |
| Liste                                    | l’espace, archivées comprises (base, vérifié d’abord par le service)                                                | « Une liste porte déjà ce libellé. »                                                |
| Identifiant de mention d'un contributeur | l'espace                                                                                                            | « Cet identifiant est déjà utilisé. »                                               |
| Identifiant de connexion                 | l'application                                                                                                       | « Cet identifiant est déjà utilisé. »                                               |
| Email                                    | l'application                                                                                                       | « Cette adresse est déjà utilisée. »                                                |
| Numéro de document comptable             | l'espace                                                                                                            | (numérotation automatique)                                                          |
| Numéro de document importé               | l'espace et son type                                                                                                | « Un document importé de ce type porte déjà ce numéro. »                            |
| Numéro de tâche                          | son projet                                                                                                          | (numérotation automatique)                                                          |

Ne sont **pas** uniques : tâches, évènements et routines (deux peuvent porter le même libellé : leur numéro, leur projet ou leurs dates les distinguent), listes d’achats (une liste d’achats se distingue par sa période, son projet, sa routine : « Courses » revient chaque semaine), comptes de trésorerie, emplacements (pas de contrainte dans le schéma).

## Comparaison des noms

Deux noms sont le même nom s'ils ont la même clé `nameKey` : espaces de bord retirés, espaces internes réduits à un, sans casse ni accents (« eleve » = « Élève »). `sameName(a, b)` compare deux noms ; c'est la seule règle de comparaison, reprise par `labelKey` et `productKey`.

- Le web s'en sert pour ne pas proposer de créer une valeur qui existe déjà dans une liste « créable » (voir [Champs de saisie communs](../../web/components/inputs.md#creatablets)), et pour retrouver un produit par son libellé.
- `productKey` (voir [shopping](../../shared/supplies/shopping.md)) en dérive : deux lignes de même libellé (clé) et de même unité sont le même produit dans les listes et les listes d’achats.
- La synchronisation GitHub compare les labels et les catégories par `nameKey` ; l’import de tâches aussi (`categoryForLabel`). La migration des catégories partagées a fusionné les catégories de même clé sous la même parente.
- Tri des noms : `collator` français, sans casse ni accents, nombres par valeur.

## Identifiants de mention

- `handleSchema` : minuscules, chiffres, « - » et « _ », 2 à 39 caractères, ni « - » ni « _ » au début ou à la fin.
- `suggestHandle(name)` propose un identifiant depuis un nom ; `freeHandle` (`apps/api/src/services/people/contributors.ts`) trouve un identifiant libre : « membre » si le nom est trop court, puis `-suffixe` et un numéro (« tom », « tom-2 » ; pour le profil « Moi » : « tom », « tom-moi », « tom-moi-2 »).

## Copies

« Dupliquer » garde le libellé de l'original, sans suffixe : un graphique, une liste d'achats, une tâche, une routine, une alarme, un évènement, une vue, un créneau, un mouvement ou une prévision de trésorerie.

Un libellé unique parmi ses frères prend le premier numéro libre quand il est déjà pris (`freeLabel` : « Valise (2) », puis « Valise (3) »…, coupé pour rester dans les 250 caractères ; numéroté depuis le libellé entier : la copie de « Valise (2) » est « Valise (2) (2) ») : la copie d’une liste, et un projet racine d’un client supprimé gardé « sans client » quand un projet sans client porte déjà son libellé. La migration qui a rendu ces libellés uniques a numéroté de même les doublons déjà enregistrés (le premier par position garde son libellé).

## Textes venus d'ailleurs

`clipText(text, max?)` coupe un texte importé (titre GitHub, libellé de relevé bancaire, ancienne liste) à la longueur de sa règle, 250 par défaut.

## Noms de fichiers

- `safeFilename(name)` remplace `\ / : * ? " < > |` et le caractère nul par « - » ; vide : « sans-nom » (`UNNAMED_FILE`).
- `fileName(label, extension)` : nom d'un export ou d'un téléchargement.
- Fichier stocké : nom coupé à 200 caractères puis nettoyé (voir [Fichiers et pièces jointes](files-and-attachments.md)).
- Document sans numéro : « Brouillon », sans parenthèses ni espace final.
