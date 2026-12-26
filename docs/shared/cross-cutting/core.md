# Paquet partagé : `core`

Briques transverses de `@ordo/shared` : règles de saisie (textes, noms, couleurs), authentification, mots de passe, espace de travail et projets, géographie, liens, nombres, textes, arbres et collections. Source : `packages/shared/src/core/`. Tout est réexporté par `packages/shared/src/index.ts`, sauf `password-strength.ts`, exposé à part sous `@ordo/shared/password-strength` (voir plus bas).

Voir aussi : [Nommage](../../business-rules/cross-cutting/naming.md), [Erreurs](../../business-rules/cross-cutting/errors.md), [Espaces et accès](../../business-rules/cross-cutting/workspaces-and-access.md), [Fichiers et pièces jointes](../../business-rules/cross-cutting/files-and-attachments.md).

## `rules.ts` — règles de saisie communes

Briques zod réutilisées par tous les schémas de formulaire (web) et d'entrée (API).

| Export                                                        | Rôle                                                                                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TEXT_MAX`                                                    | `250` : longueur maximale d’un texte court libre (libellé, nom, titre, lieu, motif, adresse, libellé de lien…).                                                                                 |
| `LEGAL_TEXT_MAX`                                              | `500` : longueur maximale d’une mention légale de la société ou d’un document comptable (mention de TVA, conditions de règlement, intérêts de retard, immatriculation).              |
| `PLAIN_TEXT_MAX`                                              | `4000` : longueur maximale d’un texte multiligne sans markdown (zone de texte simple : notes, « Autres mentions »…).                                                                            |
| `MARKDOWN_MAX`                                                | `65 536` : longueur maximale d’un texte markdown (description, commentaire, objectif, note éditée en markdown).                                                                                 |
| `TEXT_TOO_LONG` / `PLAIN_TEXT_TOO_LONG` / `MARKDOWN_TOO_LONG` | Messages « 250 caractères maximum. », « 4 000 caractères maximum. », « Texte trop long. » : un message par taille.                                                                                            |
| `LEGAL_TEXT_TOO_LONG`                                         | Message « 500 caractères maximum. » d’une mention légale.                                                                                                                                                     |
| `shortTextSchema`                                             | Texte court : `trim`, au plus `TEXT_MAX`, peut être vide.                                                                                                                                                     |
| `requiredText(required?)`                                     | Texte court obligatoire : `trim`, au moins 1 caractère (message `required`, par défaut « Le libellé est requis. »), au plus `TEXT_MAX`.                                                          |
| `optionalText(max?)`                                          | Texte court facultatif : `trim`, au plus `TEXT_MAX` ; une chaîne vide devient `null` ; accepte `null`. Seul un champ à format (numéro de TVA, code d’activité, téléphone) passe sa constante nommée.          |
| `legalTextSchema` / `optionalLegalText()`                     | Mention légale : `trim`, au plus `LEGAL_TEXT_MAX`, peut être vide ; la forme facultative enregistre `null` pour un texte vide. La mention de TVA de la société y ajoute « La mention est requise. ».          |
| `plainTextSchema` / `optionalPlainText()`                     | Texte multiligne : `trim`, au plus `PLAIN_TEXT_MAX` ; la forme facultative enregistre `null` pour un texte vide.                                                                                              |
| `markdownTextSchema` / `markdownSchema`                       | Texte markdown tel qu’écrit (espaces gardés), au plus `MARKDOWN_MAX` ; `markdownSchema` enregistre `null` pour un texte blanc.                                                  |
| `descriptionFormSchema` / `DescriptionFormValues`            | Formulaire d’une description seule (`{ description }`, `markdownTextSchema`) : la description du panneau d’une tâche, enregistrée en la quittant. |
| `PERSON_NAME_REQUIRED`                                        | Message « Le nom est requis. » (le mot « Nom » est réservé aux personnes ; « Libellé » pour tout le reste).                                                                                                                       |
| `personNameSchema`                                            | `requiredText(PERSON_NAME_REQUIRED)` : nom de personne physique ou morale (contributeur, relation, contact, client, contrepartie, entreprise), `TEXT_MAX` comme tout texte court ; le seul schéma d’un nom de personne. |
| `END_AFTER_START`                                             | Message « La fin doit suivre le début. », le seul message pour toute paire début / fin (dates, heures, min / max).                                                                                               |
| `endsAfter(start, end, strict?)`                              | Vrai si `end >= start` (ou `>` si `strict`) ; une borne absente (`null`, `undefined`, `''`) donne toujours vrai. Compare des chaînes (YYYY-MM-DD, HH:MM) ou des nombres.                                      |
| `endAfter(startKey, endKey, strict?)`                         | Paire `[check, issue]` à étaler dans `.refine(...endAfter('from', 'to'))` : l'erreur `END_AFTER_START` est posée sur le champ de fin.                                                                         |
| `UserError`                                                   | Refus d’un calcul partagé dont le message est écrit pour l’utilisateur : le web l’affiche, l’API le rend en `BAD_USER_INPUT` (`sharedRefusal`, voir [Erreurs](../../business-rules/cross-cutting/errors.md#erreurs-des-calculs-partagés)). Une fonction partagée ne lève jamais une `Error` simple (lint de `packages/shared`). |
| `issueMessage(error, fallback?)`, `firstIssue(schema, value, fallback?)` | Message d'une valeur refusée par un schéma zod : celui de son premier problème, sinon `fallback` (« Valeur invalide. » par défaut) ; `firstIssue` valide la valeur et rend `null` quand elle est acceptée. Garde eslint (API, partagé, web, `ISSUE_RULES`) : pas de `….issues[0].message` écrit à la main. |
| `readStoredList(entry, value)`                                | Entrées d’une liste gardée en JSON (rappels, téléphones, adresses mail, temps morts…) relues : les invalides écartées, rien pour une valeur qui n’est pas une liste. Utilisée par `readReminders`, `readPhones`, `readEmails` et la lecture des temps morts. |

## `auth.ts` — schémas des formulaires d'authentification et de compte

| Export                                                  | Rôle                                                                                                                                                                                                            |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `usernameSchema`                                        | Identifiant : `trim`, minuscules, 3 à 32 caractères (« Au moins 3 caractères. », « 32 caractères maximum. »), uniquement `[a-z0-9._-]` (« Lettres, chiffres, « . », « _ » et « - » uniquement. »).              |
| `emailSchema`                                           | Email : `trim`, minuscules, requis (« Champ requis. »), 254 caractères max (« Adresse trop longue. »), format email (« Adresse email invalide. »).                                                              |
| `identifierSchema`                                      | Identifiant saisi à la connexion (nom d'utilisateur ou email) : `trim`, minuscules, requis.                                                                                                                     |
| `passwordSchema`                                        | Nouveau mot de passe : longueur seule, `MIN_PASSWORD_LENGTH` à `MAX_PASSWORD_LENGTH` (« Au moins 12 caractères. », « 128 caractères maximum. »). Le score de robustesse est vérifié par `strongPasswordSchema`. |
| `loginFormSchema` / `LoginFormValues`                   | Connexion : `identifier`, `password` (requis).                                                                                                                                                                  |
| `forgotPasswordFormSchema` / `ForgotPasswordFormValues` | Mot de passe oublié : `identifier`.                                                                                                                                                                             |
| `resetPasswordFormSchema` / `ResetPasswordFormValues`   | Réinitialisation : `password`, `confirmation` ; la confirmation doit être identique (« Les mots de passe ne correspondent pas. », sur `confirmation`).                                                          |
| `changePasswordFormSchema` / `ChangePasswordFormValues` | Changement de mot de passe : `currentPassword` (requis), `password`, `confirmation` (identique).                                                                                                                |
| `changeUsernameFormSchema` / `ChangeUsernameFormValues` | Changement d'identifiant : `username`, `currentPassword`.                                                                                                                                                       |
| `changeEmailFormSchema` / `ChangeEmailFormValues`       | Changement d'email : `email`, `currentPassword`.                                                                                                                                                                |

Interne : `withConfirmation(schema)` ajoute la règle « confirmation identique » ; `currentPasswordSchema` (mot de passe actuel requis).

## `password-rules.ts` — constantes de mot de passe (sans zxcvbn)

Importable par le bundle principal du web (pas de dictionnaire).

| Export                | Rôle                                                                   |
| --------------------- | ---------------------------------------------------------------------- |
| `MIN_PASSWORD_LENGTH` | `12`.                                                                  |
| `MAX_PASSWORD_LENGTH` | `128`.                                                                 |
| `MIN_PASSWORD_SCORE`  | `3` : score zxcvbn minimal (0 à 4) accepté.                            |
| `PasswordStrength`    | Type `{ score: 0–4, warning: string \| null, suggestions: string[] }`. |

## `password-strength.ts` — robustesse (zxcvbn), entrée `@ordo/shared/password-strength`

zxcvbn et ses dictionnaires pèsent environ 1,3 Mo : ce fichier n'est pas dans `index.ts`. L'API l'importe directement, le web le charge à la demande.

| Export                                         | Rôle                                                                                                                                                                                          |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkPasswordStrength(password, userInputs?)` | Score zxcvbn et retours en français (dictionnaires commun et français). `userInputs` (identifiant, email) sont pénalisés. L'instance zxcvbn est créée au premier appel.                       |
| `strongPasswordSchema(userInputs?)`            | `passwordSchema` + score : si la longueur est suffisante et que le score est inférieur à `MIN_PASSWORD_SCORE`, erreur avec l'avertissement zxcvbn ou « Mot de passe trop facile à deviner. ». |

## `workspace.ts` — espaces, projets, libellés, couleurs, limites de fichiers

| Export                                    | Rôle                                                                                                                                                                          |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAX_ICON_BYTES`                          | 1 Mo : taille maximale d'une icône (espace, projet…).                                                                                                                         |
| `MAX_ATTACHMENT_BYTES`                    | 10 Mo : taille maximale d'un fichier joint à un texte markdown (et des ressources).                                                                                           |
| `ICON_ERRORS`                             | Messages d'icône refusée, identiques web / API : `tooLarge` « Image trop lourde (1 Mo maximum). », `format` « Format non pris en charge (JPG, PNG, WebP ou SVG). ».           |
| `fileTooLarge(name)`                      | Message « « `name` » est trop lourd (10 Mo maximum). ».                                                                                                                       |
| `ICON_MIME_TYPES`                         | Types acceptés pour une icône : `image/png`, `image/jpeg`, `image/webp`, `image/svg+xml`.                                                                                     |
| `MAX_PROJECT_DEPTH`                       | `5` : profondeur maximale des sous-projets (un projet racine est au niveau 1).                                                                                                |
| `CLIENT_WITH_DOCUMENTS` | Refus de la suppression d’un client qui a des documents comptables : « Ce client a des documents comptables : archivez-le plutôt. » ; dit aussi d’abord par la fenêtre « Supprimer le client » (`DeleteClientDialog`), qui propose alors de l’archiver au lieu de le supprimer. |
| `projectLabelSchema`                      | Libellé de projet : `requiredText()` (non unique).                                                                                                                            |
| `projectLinkSchema` / `ProjectLinkInput`  | Lien de projet : `label` (requis, 250), `url` (http ou https, sinon « Lien invalide (http ou https). »), `note` (facultative, multiligne, 4 000).                             |
| `WORKSPACE_KINDS`                         | `['PRO', 'PERSO']` : espace professionnel (facturation, clients, entreprise) ou personnel.                                                                                    |
| `NOTIFICATION_SOURCES`                    | `['MAILS']` : notifications qu'un espace peut choisir de donner pendant qu'un autre est ouvert (les alarmes et les rappels sonnent toujours, quel que soit l'espace ouvert). |
| `PROJECT_RESOURCE_KINDS`                  | `['FILE', 'LINK']` : ressource de projet téléversée ou lien.                                                                                                                  |
| `workspaceLabelSchema`                    | Libellé d’espace : `requiredText()`.                                                                                                                                          |
| `labelTextSchema`                         | Libellé d’un élément paramétrable (statut, priorité, magasin…) : `requiredText()`.                                                                                         |
| `DEFAULT_LABEL_COLOR`                     | `#868e96` (gris Mantine) : couleur d'un libellé créé sans couleur (catégorie créée d’un label GitHub ou d’un import, catégorie sans couleur dans le web, statut par défaut).                                                                      |
| `colorSchema`                             | Couleur `#rrggbb` (« Couleur invalide (format #rrggbb). »), mise en minuscules.                                                                                               |
| `optionalColorSchema`                     | Couleur facultative : `null` ou `''` l'efface.                                                                                                                                |
| `descriptionSchema`                       | Description d’un projet : `markdownSchema` (affichée en markdown).                                                                                                            |
| `dateSchema`                              | Jour YYYY-MM-DD facultatif (`daySchema().nullable()`).                                                                                                                        |
| `clientFormSchema` / `ClientFormValues`   | Client : `name` (nom de personne), `color` (facultative).                                                                                                                     |
| `projectFormSchema` / `ProjectFormValues` | Projet : `label`, `clientId`, `parentId` (le client est alors hérité du parent), `categoryIds`, `statusId`, `description`, `startDate`, `endDate` (fin après début), `color`. |
| `labelFormSchema` / `LabelFormValues`     | Libellé paramétrable : `label` (requis, 50) et `color` (requise). L'unicité est vérifiée côté API.                                                                            |

## `drafts.ts` — messages des refus des brouillons

Messages donnés par l’API et montrés par le web sur les boutons qu’il désactive (un refus prévisible est un bouton désactivé avec sa raison) ; les services de l’API les réexportent. Voir [Règles : brouillons](../../business-rules/cross-cutting/drafts.md).

- `DRAFT_PARENT_MESSAGE` : une tâche ou une routine active sous un parent en brouillon (créée, déplacée, rendue active, remise par une annulation).
- `GITHUB_ISSUE_DRAFT_MESSAGE` : une tâche déjà issue GitHub (ou sa parente) mise en brouillon.
- `DRAFT_TIME_MESSAGE` : du temps passé sur une tâche ou une routine en brouillon. Montré par « Démarrer le chrono » (`TrackedTime`, `TimerToggle`).
- `TIME_SPENT_DRAFT_MESSAGE` : une tâche ou une routine qui a du temps passé (ou une de ses sous-tâches) mise en brouillon.
- `DRAFT_SHOPPING_LIST_MESSAGE` : une liste d’achats en brouillon achetée, commandée ou payée. Montré sur la page d’une liste d’achats en brouillon (coche, commandes, paiement, mode collecte).
- `SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE` : une liste d’achats achetée, commandée ou payée mise en brouillon.
- `DRAFT_LIST_MESSAGE` : une liste en brouillon ajoutée (liste d’achats, liste à cocher, autre liste, attachée). Montré par « Ajouter à une liste d’achats… » d’une liste.
- `DRAFT_LIST_USED_MESSAGE` : une liste en brouillon utilisée sur le stock.
- `CONTAINED_LIST_DRAFT_MESSAGE` : une liste contenue dans une autre mise en brouillon.
- `ISSUE_DUE_FIRST` : une facture récurrente avec des factures à émettre mise en pause, archivée ou mise en brouillon.
- `DRAFT_MOVED_MESSAGE` : une prévision en brouillon mise dans une répartition, groupée, copiée, qui en prend d’autres, ou qui donne ou reçoit des lignes transférées. Montré par « Transférer… » désactivé (`transferBlocked`).
- `DRAFT_FORECAST_PAID_MESSAGE` : une liste d’achats ou une commande payée avec une prévision en brouillon.
- `DRAFT_POINTED_MESSAGE` : une prévision en brouillon (une de ses occurrences ou lignes) pointée. Montré par le bouton « Pointé » désactivé (`entryPointable`, `linePointable`, `usePointedRows`).
- `POINTED_DRAFT_MESSAGE` : une prévision pointée (elle-même, une occurrence, une ligne) mise en brouillon. Montré par `DraftButton` (refus prévu).

## `geo.ts` — lieux et trajets

| Export                        | Rôle                                                                                                                                                                                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GeoPoint`                    | Type `{ lat, lon }` (WGS 84, lat −90…90, lon −180…180).                                                                                                                                                                                                        |
| `locationPointFields`         | Point du lieu d'un élément (évènement, routine, tâche) : `locationLat`, `locationLon`, facultatifs (`null` par défaut). Seul, pour une tâche (pas d'heures, pas de trajet).                                                                       |
| `locatedFields`               | Champs d'un élément localisé avec des heures (évènement, routine) : `locationPointFields`, `travelBefore`, `travelAfter` (minutes entières, 0 à 1440, par défaut 0 ; « Durée positive attendue. », « 24 h maximum. »).                                    |
| `TRAVEL_MODES` / `TravelMode` | `CAR`, `BIKE`, `FOOT`.                                                                                                                                                                                                                                         |
| `TRAVEL_MODE_LABELS`          | « Voiture », « Vélo », « À pied ».                                                                                                                                                                                                                             |
| `placeSchema` / `PlaceInput`  | Lieu enregistré (« Maison », « Bureau »…) : `label` (requis, 60), `address` (300 max), `lat` / `lon`, `parentId` (zone dans un autre lieu, ex. une pièce). Un lieu sans parent doit avoir un point : sinon « Choisissez une adresse proposée. » sur `address`. |
| `travelMinutes(seconds)`      | Durée d'un trajet arrondie aux 5 minutes supérieures.                                                                                                                                                                                                          |

## `links.ts` — liens d’un élément

| Export                                   | Rôle                                                                                                                                                                         |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `itemLinkSchema` / `ItemLink`            | Lien d'un évènement, d'une tâche ou d'une routine : `url` http(s) (« Lien invalide (http ou https). ») et `label` (250 max, peut être vide).                                |
| `ITEM_LINKS_MAX`                         | 20 liens au plus.                                                                                                                                                            |
| `itemLinksSchema`                        | Liste des liens d'un élément : 20 au plus (« 20 liens maximum. »), la même pour les évènements, les tâches et les routines.                                                                     |
| `linksFormSchema` / `LinksFormValues`    | `{ links }` : les liens édités seuls (panneau d'une tâche).                                                                                                                  |

## `documents.ts` — documents liés à un élément

| Export                       | Rôle                                                                                                                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LINKED_DOCUMENTS_MAX`       | 50 documents de chaque sorte au plus.                                                                                                                                                                                         |
| `linkedDocumentIdsSchema`    | Ids des documents d'une sorte : 50 au plus (« 50 documents maximum. ») ; pièces justificatives de la trésorerie, documents des tâches, routines et évènements.                                                                |
| `linkedDocumentsFields`      | Champs `libraryDocumentIds` et `projectResourceIds` (omis : aucun) des schémas des routines, des évènements et des lignes de trésorerie. Voir [Documents liés](../../business-rules/cross-cutting/files-and-attachments.md#documents-liés-aux-tâches-routines-et-évènements). |
| `LinkedDocumentIds`          | `{ libraryDocumentIds, projectResourceIds }`.                                                                                                                                                                                 |

## `numbers.ts` — nombres

| Export                               | Rôle                                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| `LOCALE`                             | `'fr-FR'` : locale de tous les textes du web et de l'API.                              |
| `NUMBER_DECIMALS`                    | 5 : décimales de tout nombre qui n’est pas entier (prix unitaire, quantité, multiplicateur, taux, remise, effort, budget, pourcentage d’une ligne de répartition), saisi, enregistré, calculé et affiché. |
| `SMALLEST_DECIMAL`                   | 0,00001 : le plus petit nombre positif à 5 décimales, minimum d’une quantité ou d’un pourcentage qui doit être positif (stock, retour, achat, acompte) et d’un pourcentage gardé par `relativePercent`. |
| `MONEY_DECIMALS`                     | 2 : décimales de l’argent qui bouge (montant d’un mouvement de trésorerie, d’une ligne de répartition en montant, d’un règlement, solde d’ouverture) et des totaux d’un document comptable. |
| `formatNumber(value, decimals = NUMBER_DECIMALS)`  | « 1 234,5 », « 0,12345 » : au plus `decimals` décimales, sans zéros inutiles (formats mis en cache). |
| `formatPercent(value, decimals = NUMBER_DECIMALS)` | « 12,5 % » (taux donné en pourcents).                                                  |
| `twoDigits(value)`                   | Nombre sur deux chiffres (« 07 ») : heures, minutes, jours, mois, canaux hexadécimaux. |
| `toCents(value)`, `fromCents(cents)` | Conversion unités ↔ centimes (arrondi au centime) : montants de la facturation, de la trésorerie, des achats. |
| `productCents(a, b)`                 | Centimes d’un produit de deux nombres à 5 décimales (une quantité × un prix unitaire), calculé exactement sur des entiers (`BigInt`) puis arrondi au centime, une moitié loin de zéro (1 × 1,005 € = 1,01 € ; 3 × 0,725 € = 2,18 €) ; `NaN` pour un nombre non fini, comme `toCents`. Utilisé par `lineGross`, `shoppingCost`, la valeur du stock (web) ; eslint refuse `toCents(a * b)` et `round2(a * b)` (un pourcentage `× 100` à part, `SMALL_BRICK_RULES`). |
| `round2(value)`                      | Arrondi à 2 décimales (au centime) ; eslint refuse `Math.round(x * 100) / 100` écrit à la main (`SMALL_BRICK_RULES`). |
| `roundNumber(value, decimals = NUMBER_DECIMALS)` | Arrondi à 5 décimales (une moitié vers le haut, comme `round2`) : quantités du stock, des achats et des listes, multiplicateurs, temps facturé, pourcentages d’une répartition ; eslint refuse `Math.round(x * 1000) / 1000` (et 10 000, 100 000) écrit à la main (`SMALL_BRICK_RULES`). |
| `decimalsOf(value, most = NUMBER_DECIMALS)` | Nombre de décimales d’un nombre, `most` au plus (1,5 : 1 ; 12 : 0) : `AmountInput` hors du champ. |

## `colors.ts` — couleurs `#rrggbb`

Une couleur `#rrggbb` est lue et écrite ici seulement (PDF de l’agenda, côté web et côté API) ; eslint refuse `parseInt(x, 16)` et `toString(16)` ailleurs (`SMALL_BRICK_RULES`, partagé, API et web).

| Export                        | Rôle |
| ----------------------------- | ---- |
| `ColorChannels`               | Rouge, vert, bleu, de 0 à 255. |
| `hexChannels(hex)`            | Canaux d’une couleur `#rrggbb`. |
| `channelsHex(channels)`       | `#rrggbb` de canaux, chacun arrondi et gardé entre 0 et 255. |
| `tint(hex, ratio)`            | Couleur posée sur du blanc (`ratio` : sa part, son opacité) : un fond clair, une couleur translucide imprimée. |
| `shade(hex, ratio)`           | Couleur mêlée de noir : un contour plus sombre. |
| `grayscale(hex, amount)`      | Couleur grisée comme le filtre CSS `grayscale()` (mêlée à sa luminance) : un élément archivé imprimé. |

## `calculation.ts` — calculs tapés dans un champ de nombre

| Export                                  | Rôle |
| --------------------------------------- | ---- |
| `evaluateCalculation(text, decimals?)`  | Résultat d’un calcul simple tapé dans un champ de nombre : nombres (virgule ou point décimal, espaces entre groupes de trois chiffres : « 1 000,5 »), les quatre opérations `+ - * /` (multiplication et division d’abord), parenthèses, signe moins devant un nombre ou une parenthèse, espaces partout entre eux. Calculé exactement en fractions (0,1 + 0,2 = 0,3), jamais évalué comme du code ; arrondi à `decimals` décimales (une moitié loin de zéro) quand il est donné. `null` : pas un calcul (vide, `3 +`, `2 ** 3`, une lettre, une parenthèse non fermée) ou une division par zéro. Le point est toujours décimal et l’espace ne sépare que des groupes de trois chiffres : « 1.000 » vaut 1, « 100 200 » vaut 100200 (deux nombres sans opération entre eux sont sinon refusés : « 1 2 »). Utilisé par `settleCalculation` (web, `components/inputs/number-format`). |

## `text.ts` — textes, noms, fichiers, accords

| Export                                          | Rôle                                                                                                                                                                                                                   |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `collator`                                      | `Intl.Collator('fr', { sensitivity: 'base', numeric: true })` : tri des noms sans casse ni accents, nombres par valeur (« 2 » avant « 10 »).                                                                           |
| `normalize(text)`                               | Minuscules sans accents (recherche).                                                                                                                                                                                   |
| `nameKey(name)`                                 | Clé d'un nom, la seule règle de comparaison des noms : espaces de bord retirés, espaces internes réduits à un, sans casse ni accents. Deux noms de même clé sont le même nom (unicité).                                                          |
| `sameName(a, b)`                                | Égalité des `nameKey`.                                                                                                                                                                                                 |
| `UNNAMED_FILE`                                  | `'sans-nom'`.                                                                                                                                                                                                          |
| `safeFilename(name)`                            | Remplace `\ / : * ? " < > \|` et le caractère nul par « - », `trim` ; « sans-nom » si vide.                                                                                                                            |
| `fileName(label, extension)`                    | Nom de fichier d'un export : `safeFilename(label)` + `.extension`.                                                                                                                                                     |
| `clipText(text, max?)`                          | Texte coupé à `max` (par défaut `TEXT_MAX`) : titre venu de GitHub, libellé de relevé, libellé construit (« Nom — client »).                                                                                           |
| `fitName(before, name, after?)`                 | Nom entre des mots fixes (« Report de l’évènement « X » », « Facture N — client ») : le nom est coupé pour que le tout tienne dans `TEXT_MAX`, les mots fixes restent entiers (coupé en entier s’ils dépassent seuls). |
| `freeLabel(label, taken)`                       | Premier libellé libre parmi ceux pris (comparaison exacte) : le libellé lui-même s’il est libre, sinon « libellé (2) », « libellé (3) »…, coupé par `fitName` pour rester dans `TEXT_MAX` : copie d’une liste, projets d’un client supprimé gardés sans client.|
| `plural(count, word, many?)`                    | Pluriel au-delà de 1 (français : 0 et 1 au singulier).                                                                                                                                                                 |
| `agreed(word, feminine?, count?)`               | Accord d'un participe / adjectif (« supprimé », « archivées »).                                                                                                                                                        |
| `countOf(count, word, many?)`                   | « 1 tâche », « 3 tâches ».                                                                                                                                                                                             |
| `countWith(count, word, [one, several], many?)` | « sa tâche » / « ses 3 tâches », « de la tâche » / « des 2 tâches ».                                                                                                                                                   |
| `elides(word)` | Le mot élide celui d’avant : il commence par une voyelle (accentuée comprise) ou un h muet de la liste interne `MUTE_H` (« d’avril », « son alarme », « l’heure » ; « sa liste », « la hache »). Utilisé par `ofMonth`, `monthPeriodText`, `projectLossItems`. |
| `ellipsis(text, max)`                           | Coupe avec « … » (ellipse comprise dans `max`).                                                                                                                                                                        |
| `escapeText(text)`                              | Texte échappé pour du HTML (`&`, `<`, `>`, `"`) : contenu d'un élément ou valeur d'un attribut entre guillemets ; le seul échappement du web, de l'API et du partagé (eslint : `SMALL_BRICK_RULES`).                                                                                                       |
| `capitalize(text)`                              | Première lettre en capitale.                                                                                                                                                                                           |

## `tree.ts` — arbres (projets, lieux, catégories…)

| Export                                  | Rôle                                                                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `LEVEL`                                 | `' › '` : séparateur de chemin (« Maison › Cuisine »).                                                                  |
| `TREE_LOOP_MESSAGE`                     | Refus d'un élément d'un arbre rangé sous lui-même ou sous un descendant : « Un élément ne peut pas être rangé sous lui-même ni sous l’un de ses sous-éléments. » (tâches, routines, projets, catégories, emplacements, lieux, dossiers de mails). |
| `LINK_LOOP_MESSAGE`                     | Refus d'un lien qui fermerait une boucle : « Ce lien créerait une boucle. » (blocages des tâches, import compris ; dépendances des routines). |
| `TreeItem`                              | `{ id, parentId? }`.                                                                                                    |
| `subtreeOf(items, id, withSelf = true)` | L'élément et tous ses descendants (cycles stoppés).                                                                     |
| `lineageOf(byId, id)`                   | L'élément puis ses ancêtres, le plus proche d'abord.                                                                    |
| `ancestorsOf(byId, id)`                 | Ancêtres seuls.                                                                                                         |
| `pathOf(byId, id, label)`               | Chemin complet du haut vers l'élément, joint par `LEVEL`.                                                               |
| `childrenByParent(items)`               | Enfants par parent ; parent absent : niveau racine (`null`).                                                            |
| `reaches(next, starts, target)`         | Vrai si `target` est atteignable depuis `starts` (chaîne de blocage, dépendances), cycles stoppés.                      |
| `isUnderOrSelf(parentOf, start, id)`    | Vrai si `id` est `start` ou un de ses ancêtres : déplacer `id` sous `start` le mettrait sous lui-même (refus de cycle). |

## `inheritance.ts` — héritage d’un parent

Le moteur commun de l’héritage des sous-tâches et sous-routines (`effectiveTask`, `effectiveRoutine`).

| Export | Rôle |
| ------ | ---- |
| `INHERIT_STATES` / `InheritState` | `INHERITED` (la valeur du parent, en direct), `OWN` (la sienne ; toujours pour un élément du premier niveau), `CLEARED` (vidé exprès, « aucun »). |
| `INHERIT_SOURCES` / `InheritSource`, `INHERIT_SOURCE_LABELS` | D’où vient la valeur suivie : `OWN`, `PARENT`, `MILESTONE`, `PROJECT`, `SPRINT` ; les mots affichés après une valeur qui n’est pas propre (« parent », « jalon », « projet », « sprint »). |
| `InheritingItem`, `FieldOrigin`, `InheritedColumns`, `ResolvedInheritance`, `CombinedFields` | Élément qui hérite (`parentId`, `inheritedFields`), état et source d’un champ (`field`, `state`, `source`, `sourceId` : parent, jalon, projet ou sprint), colonnes de chaque champ (un lieu : texte et point), champs hérités avec des valeurs propres (pour chacun, les colonnes suivies à partir de celles héritées et de la ligne propre : les exceptions d’une routine, celles des « Horaires » d’une tâche). |
| `isEmptyValue(value)` | Vide : `null`, `undefined`, texte vide, liste vide, objet dont toutes les valeurs sont vides (les « Horaires » d’une tâche sans cas ni exception) ; un objet sans clé n’est pas vide. |
| `marksInherited(item, field)` | La liste de l’élément marque le champ hérité, l’élément ayant un parent. Garde eslint (API, partagé, web) : pas de `….inheritedFields.includes(…)` écrit à la main. |
| `inheritsField(item, field, byId)` | Le champ est hérité : `marksInherited` et le parent connu. |
| `inheritanceOwner(item, field, byId)` | Élément dont la valeur est suivie : lui-même, ou en remontant les parents tant qu’ils héritent (une boucle s’arrête). |
| `inheritanceChain(item, field, byId)` | Éléments que traverse le champ : l’élément, puis ses parents tant qu’ils héritent, jusqu’à celui dont la valeur est suivie (dernier) ; un changement du champ sur l’un d’eux change la valeur de l’élément. |
| `inheritState(item, field, empty, byId)` | État d’un champ : hérité, propre, ou vidé exprès (un sous-élément sans valeur qui n’hérite pas). |
| `resolveInheritance(item, byId, columns, combined?)` | Copie de l’élément, les colonnes de chaque champ hérité prises de l’élément suivi, et l’origine de chaque champ ; un champ combiné (`combined`) prend, en redescendant la chaîne depuis l’élément suivi, les valeurs de chaque élément combinées avec celles d’au-dessus. |
| `changedInheritance(current, change)` | Liste des champs hérités après un changement : champs à hériter ajoutés, champs donnés ou vidés retirés ; vide sans parent. |
| `inheritedFieldsGiven(input, keys)` | Champs auxquels une entrée partielle donne une valeur (`null` compris ; une liste vide d’ajouts ou de retraits ne compte pas). |
| `emptyInheritedFields(item, columns)` | Champs sans aucune valeur propre (chacune de leurs colonnes vide) : ceux qu’un élément du premier niveau hérite quand il est rangé sous un parent après coup. |
| `sameInheritedValue(a, b)` | Deux valeurs d’un champ, les mêmes telles qu’affichées : listes sans leur ordre, objets sans l’ordre de leurs clés (ni leurs valeurs vides), dates par leur instant, vide égal à vide. |
| `fieldsEqualToInherited(item, columns, inheritedOf, groups?)` | Champs d’un sous-élément dont la valeur propre est celle qu’il hériterait (`inheritedOf` : ses valeurs le champ hérité) ; un groupe (la répétition d’une routine) seulement si chacun de ses champs l’est. Utilisé par `inheritEqualTaskValues` et `inheritEqualRoutineValues` (API). |
| `inheritedView(item, effective, columns)` | Copie de l’élément pour un écran : chaque champ hérité prend les colonnes de ses valeurs suivies (`effective` de l’API), ses champs propres restent (web : `inheritedRow`, `taskRow`, `routineRow`). |

## `collections.ts` — listes

| Export                                | Rôle                                                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `mapById(items)`                      | `Map` par `id` (le dernier gagne).                                                                       |
| `inOrderOf(ids, items)` | Les éléments dans l’ordre de leurs ids (une requête par ids les rend dans n’importe quel ordre) ; un id sans élément est sauté. |
| `groupBy(items, keyOf)`               | Groupes par clé, dans l'ordre d'apparition.                                                              |
| `uniqueByKey(lists, keyOf)` | Éléments de plusieurs listes en une, chaque clé une fois (trouvé dans plusieurs : gardé de la première ; une liste absente est sautée). Testé. Utilisé par `useDayBlocks` (web). |
| `byPosition(a, b)`                    | Comparateur par `position` (ordre manuel, voir [Ordre](../../business-rules/cross-cutting/ordering.md)). |
| `countBy(items, keysOf)`              | Nombre d'éléments par clé (une ou plusieurs clés par élément).                                           |
| `changedList(list, added?, removed?)` | Liste d'ids avec ajouts et retraits, sans doublon (modifications groupées).                              |
| `sumOf(items, valueOf)`               | Somme (0 pour une liste vide).                                                                           |
| `movedTo(others, moved, index)`       | Liste avec un élément inséré à un index borné (réordonnancement).                                        |
| `joinedKey(...parts)`                 | Clé composite « a\|b » (partie absente : vide).                                                          |
| `placedWithoutClash(moves, held)`     | Éléments tenus sous une clé au plus (une ligne par clé) déplacés dans l'ordre : celui dont la nouvelle clé est tenue reste où il est, celui qui part libère la sienne. Utilisé par `remapRows` (API, `services/core/occurrence-rows.ts` : liste à cocher, lien d’un temps, lien avec un évènement par occurrence). |

## `tagged-key.ts` — clés à sorte

Les clés des sonneries sont les mêmes dans l'app et pour le serveur qui les pousse.

| Export | Rôle |
| --- | --- |
| `taggedKey(tag, id)`, `parseTaggedKey(key)`, `taggedIds(keys, tag)` | `<sorte>:<id>` (valeur d'une liste mêlant des sortes, clé d'une sonnerie `event:…`, `task:…`) ; sorte et id d'une clé (l'id peut contenir « : ») ; ids d'une sorte. Le web les réexporte (`lib/tagged-key.ts`). |

## `app-paths.ts` — adresses de l'app

Les pages vers lesquelles mènent les sonneries, aussi pour le serveur (lien d'une notification poussée).

| Export | Rôle |
| --- | --- |
| `APP_PATHS` | `home` (`/`), `tasks`, `routines`, `calendar`, `alarms`, `account` : le web en fait ses `PAGES`. |
| `projectPath(id, tab?)`, `taskPath(task)` | Page d'un projet (sur un onglet) ; page d'une tâche (l'onglet « tasks » de son projet, sinon « Tâches », `task=<id>`). Le web les réexporte (`app/pages.ts`). |
| `taskReferenceUrl(id)` | Adresse d'une tâche dans un texte, `?task=<id>` (par id : le numéro change avec un transfert) : celle des références « `[#12](?task=<id>)` » (`taskReferenceLink`, [tasks](../activities/tasks.md)) et des liens que le rendu markdown reconnaît (web, `remarkReferences`). |

## `csv.ts` — lecture des CSV

| Export | Rôle |
| --- | --- |
| `FILE_ENCODINGS`, `FileEncoding` | Encodages où se lit un CSV : `utf-8`, `windows-1252` (celui des exports français). Lus par `statementMappingSchema` (encodage d'un relevé) et `readFileText` du web. |
| `CsvRow`, `parseCsvRows(text, separator)` | Lignes d'un CSV, chacune avec sa ligne dans un tableur (`line`, à partir de 1, lignes vides comptées ; une ligne dont des cellules contiennent des retours à la ligne en est une seule) et ses cellules (guillemets, séparateurs et sauts de ligne dans les cellules, guillemets doublés) ; marque d'ordre des octets (BOM) du début retirée ; lignes vides retirées. Lit les tableaux de tâches (`readTaskImport`). |
| `parseCsv(text, separator)` | Cellules seules de `parseCsvRows` : les relevés de trésorerie (`readStatement`, import d'un relevé du web). |

## `page-version.ts` — version de la page

| Export | Rôle |
| --- | --- |
| `PAGE_VERSION_HEADER` | `x-ordo-version` : en-tête portant la version de la build du web d'où vient une requête (`apiFetch` du web ; `public/push-sw.js` l'écrit en clair). |
| `STALE_PAGE_CODE` | `STALE_PAGE` : code d'erreur d'une écriture refusée parce que sa page date d'avant la version déployée (voir [Erreurs](../../business-rules/cross-cutting/errors.md#page-dune-ancienne-version)). |

## `people/` — personnes : coordonnées, dates de naissance, anniversaires

Règles : [Personnes](../../business-rules/cross-cutting/people.md#coordonnées-date-de-naissance-anniversaire).

| Export (fichier)                                              | Rôle                                                                                                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `LABELLED_LIST_MAX` (`contact.ts`)                            | 10 : entrées au plus d'une liste à libellés (téléphones, adresses mail) ; listes bâties par les internes `labelledEntrySchema(key, value)`, `labelledListSchema(entry)`, et lues par `readStoredList` de `rules.ts`. |
| `PHONE_MAX`, `phoneSchema`, `Phone`, `phonesSchema` (`contact.ts`) | Téléphone `{ label, number }` (« Numéro invalide. », 3 à 30 caractères), 10 au plus : clients, services, contacts, membres, relations.             |
| `labelledEmailSchema`, `LabelledEmail`, `emailsSchema` (`contact.ts`) | Adresse mail `{ label, address }` (« Adresse email invalide. »), 10 au plus : membres et relations (plusieurs adresses chacun).                                    |
| `optionalEmailSchema` (`contact.ts`)                          | Adresse mail facultative (« Adresse email invalide. », vide → `null`) des clients et de leurs contacts (celle où partent les factures) ; `emailSchema` (`core/auth.ts`) reste celle, requise, du compte. |
| `readPhones(value)` / `readEmails(value)` (`contact.ts`)      | Téléphones ou adresses mail d'un JSON stocké (les invalides écartés).                                                                                          |
| `BirthDate`, `BIRTH_YEAR_MIN` (`birthdays.ts`)                | Date de naissance lue : `{ month, day, year \| null }`, année 1900 au plus tôt.                                                                               |
| `readBirthDate(value)` / `birthDateText(birth)` (`birthdays.ts`) | Lecture et écriture du texte stocké `YYYY-MM-DD`, ou `--MM-DD` sans année (forme ISO 8601 / vCard) ; null pour un jour que le mois n'a pas.              |
| `birthDateInWords(birth)` (`birthdays.ts`) | Date de naissance en mots, comme les écrans la montrent : « 3 mars 1990 », « 1er mars » sans année. |
| `birthDateSchema` (`birthdays.ts`)                            | Date de naissance facultative (vide → `null`) : « Date de naissance invalide. », « La date de naissance ne peut pas être à venir. ».                      |
| `birthdayIn(birth, year)` (`birthdays.ts`)                    | Anniversaire d'une année (un 29 février : le 28 les années qui n'en ont pas).                                                                               |
| `ageOn(birth, day)` / `Birthday` / `birthdaysBetween(birth, from, to)` (`birthdays.ts`) | Âge un jour (null sans année) ; anniversaires d'une période avec l'âge (aucun avant la naissance ni le jour même).                 |
| `birthdayLabel(name, age)` (`birthdays.ts`)                   | « Anniversaire de Paul — 40 ans » (sans âge sans année) : agenda et rappels.                                                                                 |
| `personDetailsSchema`, `PersonDetailsInput`, `personDetailsChangesSchema` (`person-details.ts`) | Détails d'un membre de l'équipe ou du foyer ou d'une relation : `birthDate`, `birthdayReminders` (`birthdayRemindersSchema`), `emails`, `phones` ; la fiche d'un membre (`personDetailsSchema`), `treasuryRelationSchema` (en facultatif : omis, inchangé). |
| `LostPersonDetails` (`person-details.ts`) | Coordonnées portées par la ligne d'un contributeur (un membre, ou un contributeur « Aucun » qui les a gardées) effacées quand il est lié à une relation ou à un contact qui a déjà les siennes (ou ne peut pas les tenir) : `birthDate`, nombre de `birthdayReminders`, `emails`, `phones` (adresses et numéros) ; extension `lost.details` du refus `CONFIRMATION_REQUIRED` de l'API, montrée par `linkLossDialog` (web). |
| `CONTRIBUTOR_LINKS`, `ContributorLinkKind`, `contributorLinkSchema`, `ContributorLinkInput`, `ContributorLinkValues`, `NO_CONTRIBUTOR_LINK` (`contributor-link.ts`) | Ce dont viennent les coordonnées d'un contributeur, un seul : `MEMBER`, `RELATION` (`relationId`), `CONTACT` (`contactId`), `NONE` ; sans relation ou contact choisi : « Choisissez la relation. », « Choisissez le contact. » ; repris par `contributorFormSchema`. Règles : [Lien d'un contributeur](../../business-rules/cross-cutting/people.md#lien-dun-contributeur). |
| `PersonKind`, `PERSON_KEY_TAGS`, `personKey` (`person-keys.ts`) | Clé d'une personne dans une sélection ou un filtre mêlant les sortes : « c:<id> » (contributeur), « m:<id> » (membre), « r:<id> » (relation) ; reprises par `people-keys` du web. |
| `PEOPLE_FILTER_FIELDS`, `memberFilterValue(field, contributorId)` (`person-keys.ts`) | Forme d'un membre dans les valeurs de chaque colonne de personnes des tableaux (`whom`, `who`, `people` : « m:<id> » ; `beneficiaries` : « c:<id> » ; `assignees` : l'id seul) ; la valeur d'une relation transformée en membre dans un filtre enregistré (aucune pour une autre colonne). Règles : [Filtres enregistrés](../../business-rules/cross-cutting/archiving.md#filtres-enregistrés). |
| `CARD`, `OPEN_PERSON_CARD`, `COMPANY_CARD` (`cards.ts`) | Les seuls « fiche » écrits : la fiche d'une personne, d'un client ou d'une société (« sa fiche », « la fiche liée »), l'action « Ouvrir la fiche » (anniversaire, coordonnées d'un contributeur), « fiche société ». Ailleurs, eslint refuse « fiche » (la liste réutilisable de l'économat est une « liste », [Glossaire](../../glossary.md)). Utilisés par `AlarmCenter`, `ContributorLinkField`, `link-loss`, `contributor-links`, `accounting-documents`, `workspaces`. |
| `HANDLE_MAX` (`contributors.ts`) | `39` (comme les identifiants GitHub). |
| `handleSchema` (`contributors.ts`) | Identifiant de mention `@` d'un contributeur : `trim`, minuscules, 2 à 39 caractères, lettres, chiffres, « - » et « _ », ni « - » ni « _ » au début ou à la fin. |
| `suggestHandle(name)` (`contributors.ts`) | Propose un identifiant depuis un nom (« Noémie Koelblen » → « noemie-koelblen »). |
| `contributorFormSchema` / `ContributorFormValues` (`contributors.ts`) | Contributeur : `name` (nom de personne), `handle`, et son lien (`contributorLinkSchema` : membre, relation, contact ou rien ; il n'a pas de coordonnées à lui). Panneau d'un contributeur : [Code web : personnes](../../web/features/cross-cutting/people.md). |

