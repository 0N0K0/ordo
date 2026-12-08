# Trésorerie

Ce que l’utilisateur peut faire dans la trésorerie : comptes bancaires, mouvements réels et prévus, répartition des mouvements, prévisionnel, budgets, prêts, import de relevés et relevé PDF. Sources : `apps/web/src/features/treasury/**` (page, composants), avec les règles côté API dans [Règles de la trésorerie](../../business-rules/finances/treasury.md) et le code web détaillé dans [Code web de la trésorerie](../../web/features/finances/treasury.md).

## Accès et espaces

- Page « Trésorerie », route `/treasury` (`PAGES.treasury`, icône banque), présente dans les espaces PRO et PERSO.
- Le menu de navigation affiche un badge avec le solde du jour des comptes non archivés (orange s’il est négatif), via `TreasuryNavBadge` (`features/projects/components/NavBadges.tsx`).
- Différences PRO / PERSO :
  - en PERSO, pas de facturation : le formulaire de mouvement ne propose pas « Factures réglées » / « Avoirs remboursés », et les paramètres n’ont pas la section « Factures et avoirs » ;
  - l’ensemble des membres s’appelle « Équipe » en PRO et « Foyer » en PERSO ;
  - le panneau d’une relation a aussi « Date de naissance » (jour, mois, année facultative), « Rappels d’anniversaire », « Adresses mail » (plusieurs) et « Téléphones » (comme ceux de la fiche d’un membre ; le contributeur lié a ceux-là ; son anniversaire s’affiche dans l’agenda ; changer la date ou le contributeur lié, archiver ou supprimer la relation demande la confirmation « Occurrences supprimées » quand des occurrences de routines dont une condition cite cet anniversaire disparaissent) ;
  - les personnes hors équipe s’appellent « Relations » en PRO (féminin : « la relation », « Nouvelle relation ») et « Proches » en PERSO (« le proche », « Nouveau proche »).

## Montants à l’écran

- Une entrée est toujours affichée comme une entrée, en vert avec « + », une sortie comme une sortie, en orange avec « − » (le signe distingue les deux pour qui distingue mal les couleurs ; l'orange d'un retard garde son badge et son triangle ; voir [Montants signés](../../web/components/money.md)). Les quantités du stock et des achats suivent les mêmes couleurs et les mêmes signes.
- Un total (pied de tableau, groupe, résumé) vaut entrées − sorties, signé.
- Les montants d'un budget (budget, réel, prévu, restant) s'affichent avec leur signe : un budget de sorties en sortie (« −200 € »), un budget d'entrées en entrée ; le réel et le prévu sont nets (entrées et sorties ensemble : un remboursement diminue la dépense) ; le restant est signé comme le budget, et ce qui manque à un budget dépassé va dans l'autre sens (« +50 € ») ; la barre d'avancement dit aussi le dépassement.

## Page Trésorerie

### Sans compte

- Chargement : squelette de détail (`DetailSkeleton`).
- Tant qu’aucun compte n’existe, l’en-tête propose seulement « Nouveau compte » et la page affiche l’état vide : « Aucun compte. Créez votre compte bancaire avec le solde de votre relevé à une date : les mouvements et le prévisionnel partent de là. »
- « Nouveau compte » ouvre le formulaire de compte dans le panneau latéral (mêmes champs que dans les paramètres, voir plus bas).

### En-tête

- Bouton principal « Nouveau mouvement » (ouvre « Nouveau mouvement », statut réel) avec un menu : « Nouvelle prévision » (ouvre « Nouvelle prévision », statut prévu).
- Bouton de paramètres de page : ouvre la barre latérale « Paramètres de la trésorerie » (paramètre d’URL `settings=1`).

### Chiffres clés (4 tuiles)

Dans un espace personnel (sans facturation), « À encaisser » et « En retard » ne sont pas affichées : deux tuiles.

| Tuile                                 | Contenu                                                                                                                                                           |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Solde aujourd’hui »                 | Solde de tous les comptes ouverts aujourd’hui (orange si négatif) ; indice : nombre de comptes non archivés (« 2 comptes »).                                       |
| « À encaisser »                       | Somme des factures validées et des factures importées encore dues (montants positifs du prévisionnel) ; indice « Factures validées non réglées ».                 |
| « En retard »                         | Somme des échéances positives dépassées (hors prévisions saisies) ; indice « N échéances dépassées » ; en orange (couleur de retard) s’il y en a.                             |
| « Solde au … » / « Solde prévu au … » | Solde au dernier jour de la période affichée (réel si la période est passée, prévu sinon) ; indice « Point bas X le JJ/MM » : plus bas solde prévu de la période. |

### Évolution du solde

- Section « Évolution du solde » : graphique en aires, courbe en escalier, « Réel » (bleu) jusqu’à aujourd’hui puis « Prévu » (violet, pointillé), ligne rouge à 0.
- Période : un mois, un trimestre ou une année civile (contrôle segmenté « Durée de la période », options `CALENDAR_SCALE_OPTIONS`), défaut : le mois courant.
- Navigation par flèches précédent / suivant et bouton « aujourd’hui » (`PeriodNav`) ; un bouton au milieu affiche le nom de la période et ouvre un sélecteur de mois (mois ou trimestre, choisi par l’un de ses mois) ou d’année.
- Changer d’échelle garde la période qui contient le premier jour de la période précédente.
- Le prévisionnel (liste des mouvements attendus) va toujours au moins un an après aujourd’hui, quelle que soit la période affichée.
- Pendant le chargement : squelette de bloc.

### Onglets

Onglets de page (paramètre d’URL `tab`) : « Prévisionnel » (`forecast`, défaut), « Mouvements » (`entries`), « Budgets » (`budgets`), « Prêts » (`loans`). Les anciennes valeurs `tab=settings` et `tab=accounts` ouvrent la barre latérale des paramètres. Changer d’onglet garde la barre latérale telle qu’elle est.

## Onglet « Prévisionnel »

Table unique (`DataTable`, clé de vue `treasury-forecast`, titre « Prévisionnel ») des mouvements attendus d’ici au moins un an : prévisions saisies (et chaque répétition, celles passées ni réalisées ni annulées comprises), mouvements réels datés après aujourd’hui, factures et avoirs dus, factures importées non réglées, factures récurrentes pas encore émises (à venir, et à émettre des dates passées). Les éléments en retard sont attendus aujourd’hui.

### Colonnes du prévisionnel

| Colonne              | Détail                                                                                                                                                                                                                                                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Mois »             | Mois de la date attendue (pour grouper).                                                                                                                                                                                                                                                                                               |
| « Date d’exécution » | Date attendue ; modifiable en place pour une prévision non répétée ou un mouvement réel à venir ; badge orange « Prévu le JJ/MM » si en retard (couleur de retard `LATE_COLOR`, comme partout). Filtre date.                                                                                                                                                                                  |
| « Libellé »          | Verrouillé. Lien vers le document pour une facture / un avoir (badge archivé si besoin) ; texte modifiable en place pour un mouvement ; lien externe (`url`) ; bouton « détails » qui déplie la répartition (mouvement décomposé, ou répartition ouverte par « Répartir »).                                                            |
| « Origine »          | Badge : « Prévision » (violet), « À venir » (gris, mouvement réel futur), « Facture » (bleu), « Avoir » (orange), « Importé » (cyan), « Récurrente » (sarcelle), centré, trié dans cet ordre. Filtre à choix, groupable.                                                                                                                                            |
| « En retard »        | Masquée par défaut ; oui / non « En retard » / « Dans le délai » (triangle orange, coche verte), filtre et groupes de ces noms.                                                                                                                                                                                                                                                                                        |
| Colonnes partagées   | « Compte », « Date de valeur », « Mois de valeur », « Émetteur / destinataire », « Catégories », « Contexte », « Moyen de paiement », « Projet », « Pièces justificatives », « Mouvements liés », « Répétition » (voir [Colonnes partagées des mouvements](#colonnes-partagées-des-mouvements)). Vides pour une ligne sans mouvement (facture due…). |
| « Montant »          | Signé ; celui de l’occurrence pour une prévision répétée (son autre montant quand elle est modifiée, alors en lecture seule : il se change depuis le menu de l’occurrence) ; modifiable en place pour un mouvement ; total en pied. Filtre nombre.                                                                                                                                                                                                                                                          |

Une catégorie, un moyen de paiement, un tiers, une relation ou un contexte créé à la volée s'ouvre dans le panneau latéral avec le même formulaire que dans les paramètres, couleur et image comprises, le libellé tapé déjà rempli.

### Actions du prévisionnel

- Recherche « Rechercher (libellé, tiers) », vues, filtres, tris, groupements, colonnes, export : comme toutes les tables (voir [Tables de données](../../web/components/data-table.md)).
- Ligne d’une prévision : action principale « Réaliser » ; menu « Modifier la prévision », « Dupliquer », « Archiver » / « Restaurer », « Supprimer » : une prévision répétée demande « Cette occurrence » (une occurrence supprimée de sa règle), « Celle-ci et les suivantes » (sa règle s’arrête avant, les précédentes gardées ; ni sur la première ni sur la dernière) ou « Toutes les occurrences » ; « Toutes » supprime la prévision (sa confirmation habituelle) ; toasts « Occurrence du … supprimée. », « « … » s’arrête avant le …. », avec « Annuler » qui remet la répétition d’avant ; archivée, elle est supprimée entière.
- Ligne d’un mouvement réel à venir : action principale « Modifier le mouvement » ; menu « Dupliquer », « Archiver » / « Restaurer », « Supprimer ».
- Ligne d’une facture récurrente (une occurrence) : action principale « Modifier la planification » (panneau « Facture récurrente »), ou « Émettre » pour les occurrences de la prochaine date d’émission, si elle est due (sa facture créée en brouillon ; deux le même jour : « Émettre » crée les deux ; toast « Facture du 1 nov. créée en brouillon. », avec « , datée du 15 nov. » quand le brouillon est daté après son occurrence), « Modifier la planification » passant alors en tête du menu ; menu « Modifier la date » (cette occurrence seulement : la fenêtre des exceptions s’ouvre sur elle, sa carte développée : « Facture le », un jour à partir d’aujourd’hui, et un « Motif » ; sa facture est émise ce jour-là et attendue après le délai de son modèle ; toast « Occurrence du … modifiée. » avec « Annuler »), « Annuler » (cette occurrence seulement, de même avec son « Motif » : aucune facture émise ni attendue ; toast « Occurrence du … annulée. » avec « Annuler »), « Ouvrir le modèle », « Supprimer » : la même question que pour une prévision (« Supprimer une facture récurrente » : « Cette occurrence », « Celle-ci et les suivantes » ni sur la première ni sur la dernière, comptée en jours de la règle (une occurrence d’avant déplacée à ce jour ou après part avec elles, une suivante déplacée avant aussi), « Toutes les occurrences » : la facture récurrente supprimée avec sa confirmation habituelle) ; mêmes toasts, avec « Annuler » qui remet la répétition d’avant.
- Factures, avoirs, importés : pas d’action de ligne (le libellé mène au document).
- Sélection (« N prévisions ») : « Archiver » et « Supprimer » sur les prévisions saisies seulement ; si des factures à venir sont sélectionnées, la confirmation précise « (les factures à venir sélectionnées ne le sont pas) ».
- Édition en place et en masse : une modification appliquée à la sélection d’une colonne enregistre chaque prévision une seule fois (une prévision répétée apparaît sur plusieurs lignes) ; une prévision répétée ne se déplace que par sa règle (son formulaire), pas par la cellule de date.
- « Réaliser » ouvre « Réaliser la prévision » : texte « « Libellé », prévu le JJ/MM, devient un mouvement réel. », champs « Date réelle » (requis, défaut : la date attendue) et « Montant entré » / « Montant sorti » (défaut : le montant prévu). Toast « Mouvement enregistré. ». Une occurrence d’une prévision répétée réalisée quitte le prévisionnel sans allonger sa série (elle compte dans « N fois ») et se lit dans les exceptions de la prévision (« Le 5 nov. 2026 : réalisée (mouvement du 6 nov. 2026) ») ; supprimer le mouvement réel la rend de nouveau attendue (voir [Réaliser une prévision](../../business-rules/finances/treasury.md#réaliser-une-prévision)).
- Les prévisions et documents archivés sont masqués sauf si la vue les inclut ; ils comptent toujours dans les soldes et la courbe. Une prévision archivée est en lecture seule (texte + badge « Archivée »).
- État vide : « Rien d’attendu d’ici le JJ/MM/AAAA. Ajoutez des prévisions (loyer, charges…) : les factures validées non réglées et les factures récurrentes y figurent d’elles-mêmes. »

## Onglet « Mouvements »

Table des mouvements réels (clé `treasury-entries`, titre « Mouvements »), tous chargés ; ce sont les vues qui choisissent la période.

### Vues créées la première fois

| Vue                              | Configuration                                                   |
| -------------------------------- | --------------------------------------------------------------- |
| « Ce mois-ci » (ouverte d’abord) | Filtre date « ce mois-ci ».                                     |
| « Cette année »                  | Filtre date « cette année », groupé par mois, mois décroissant. |
| « Tous »                         | Groupé par mois, mois décroissant.                              |

### Colonnes des mouvements

« Mois », « Date d’exécution » (modifiable), « Libellé » (verrouillé, modifiable, lien externe, bouton « détails »), colonnes partagées (sans « Répétition », « Compte » et « Date de valeur » toujours remplies), « Documents réglés » (masquée par défaut : badges des factures / avoirs réglés avec montant, lien vers le document ; filtre booléen), « Prévision réalisée » (masquée par défaut : « Réalise la prévision « Loyer » du 5 nov. 2026 », bouton discret qui ouvre la prévision, infobulle « Ouvrir la prévision » ; filtre booléen), « Montant » (signé, modifiable, total), et une colonne de commentaires (nombre de commentaires, note).

### Barre et totaux

- Recherche « Rechercher (libellé, tiers, documents) ».
- Option d’affichage « Répartitions dépliées » (si des mouvements sont décomposés) : déplie ou replie toutes les répartitions.
- Export : « Relevé de compte (PDF) » (voir [Relevé PDF](#relevé-de-compte-pdf)).
- Outils : « Importer un relevé » (désactivé sans compte ouvert), puis à droite « Entrées X · Sorties Y » des lignes affichées et, s’il y en a, « Z compensés par des mouvements liés ».
- Résumé de groupe : « +entrées · −sorties » (mouvements liés compensés).

### Actions sur les mouvements

- Ligne : « Modifier » (principale), « Dupliquer », « Répartir » (mouvement non décomposé : déplie sa répartition, vide, sous lui), « Archiver » / « Restaurer », « Supprimer ». Mêmes actions sur un mouvement ou une prévision du prévisionnel.
- Sélection (« N mouvements ») : « Archiver », « Supprimer ».
- Confirmation de suppression : « … sera supprimé définitivement. », plus « Les documents qu’il règle redeviendront dus. » et « Ses liens avec d’autres mouvements seront retirés. » selon le cas.
- Un mouvement archivé : masqué sauf si la vue l’inclut, lecture seule, badge « Archivé » ; il compte dans les soldes, le prévisionnel et les relevés.
- État vide : « Aucun mouvement pour le moment. »

### Répartition dépliée

La répartition d’un mouvement ne se fait qu’ici, pas dans son formulaire. Sous un mouvement (bouton « détails » s’il est décomposé, action « Répartir » sinon), la table « Répartition de [libellé] » (clé `treasury-entry-lines`) liste ses lignes, un tableau comme les autres (vues, recherche, filtres, tri, regroupement, colonnes, sélection en masse). Chaque modification enregistre le mouvement entier.

- Colonnes, modifiables en place : « Libellé », « Bénéficiaire » (Moi, un membre ou une relation ; création d’une relation à la volée), « Catégories » (plusieurs, l’une sous l’autre, de n’importe quel sens ; création à la volée ; en masse, les catégories ajoutées sont ajoutées à chaque ligne et celles retirées retirées), « Contexte » (vide : « Quotidien » ; création à la volée), « Unité » (€ ou %, la part reste la même au changement d’unité), « Valeur », « Montant » (calculé), « Prêt » (bouton d’état, seulement avec une relation ; « Avancé » / « Définitif » : triangle orange, coche verte ; infobulle « Marquer comme prêt (avancé) » / « Marquer comme définitif »), « Date » (date d’achat propre), « Projet », « Pièces justificatives », « Relative à un autre mouvement » (liens).
- Une valeur positive va dans le sens du mouvement, une négative en sens inverse (remboursement inclus dans un achat…) ; changer le signe d’une valeur garde ses catégories ; choisir un bénéficiaire qui n’est pas une relation décoche « Prêt ».
- « Ajouter une ligne » (ligne d’ajout en bas du tableau) : nouvelle ligne avec ce qui reste à répartir, pour « Moi », sans contexte (vous le choisissez). Désactivée quand tout est réparti : « Tout le montant est réparti : réduisez une ligne pour en ajouter une. » (une ligne sans valeur est refusée).
- Première ligne d’un mouvement (il devient décomposé) : ses catégories et son contexte (sur les lignes qui n’en ont pas) et son projet passent sur les lignes, ses pièces et ses liens sur la première.
- « Retirer » (menu de la ligne) : confirmation « Retirer la ligne » (« La ligne … est retirée de la répartition de « … » : son montant redevient non réparti, ses pièces justificatives et ses liens sont détachés. »).
- « Parts égales entre les membres » (barre d’outils, s’il y a plus d’un membre) : une ligne en % par membre (la dernière prend l’arrondi) ; s’il y a déjà des lignes, confirmation « Répartir à parts égales » (« Les lignes … sont remplacées par une ligne par membre : leurs catégories, pièces justificatives et liens sont perdus. », bouton « Remplacer »).
- Recherche « Rechercher (libellé, bénéficiaire, catégorie) » ; s’il en reste, « Non réparti : X » dans la barre.
- Sans ligne : « Ce mouvement n’est pas réparti. Répartissez-le par membre, catégorie et contexte, en euros ou en pourcentage : une valeur positive va dans son sens, une négative en sens inverse (remboursement inclus dans un achat…). Ce qui reste est « non réparti ». », avec « Ajouter une ligne » et « Parts égales entre les membres ».

## Colonnes partagées des mouvements

Utilisées par le prévisionnel et les mouvements (`entryFieldColumns`) :

| Colonne                     | Défaut         | Détail                                                                                                                               |
| --------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| « Compte »                  | visible        | Liste des comptes ; filtre à choix, groupable.                                                                                       |
| « Date de valeur »          | masquée        | Date de valeur (sinon la date d’exécution).                                                                                          |
| « Mois de valeur »          | —              | Mois de la date de valeur.                                                                                                           |
| « Émetteur / destinataire » | visible        | Client ou tiers ; filtre avec « Aucun », groupable.                                                                                  |
| « Catégories »              | visible        | Chemin « Parent › Enfant » ; pour un mouvement décomposé, celles des lignes (lecture seule, « Sur les lignes »). Filtre multi-choix. |
| « Contexte »                | visible        | Le sien (vide : « Quotidien » ; création à la volée) ; pour un mouvement décomposé, ceux des lignes (lecture seule, « Sur les lignes »). Filtre multi-choix (« Quotidien » compris), groupable ; en masse, donné à chaque mouvement non décomposé. |
| « Moyen de paiement »       | masquée        | Seuls les moyens du sens du mouvement sont proposés.                                                                                 |
| « Projet »                  | masquée        | Celui du mouvement ou de ses lignes.                                                                                                 |
| « Pièces justificatives »   | masquée        | Badges des documents (ouverts au clic) ; bouton de choix.                                                                            |
| « Mouvements liés »         | masquée        | Badges des liens (orange : sortie, vert : entrée), croix pour délier, recherche pour lier.                                            |
| « Répétition »              | (prévisionnel) | Règle de répétition d’une prévision, modifiable (« Modifier » : la règle dans une fenêtre), avec la synthèse de ses exceptions dessous, ses occurrences réalisées comprises (comme dans le formulaire) ; « Modifier les exceptions » ouvre la même fenêtre que le formulaire (un jour ou une période, supprimée, annulée : rien d’attendu ce jour-là, ou modifiée avec un autre « Montant » ; un « Motif » facultatif). |

En masse, une modification qui ne convient pas à un mouvement (décomposé, ou de l’autre sens pour un moyen de paiement) le laisse tel quel ; « Catégories » en masse ajoute à chaque mouvement les catégories ajoutées et retire celles retirées.

## Formulaire de mouvement

Ouvert dans le panneau latéral (large) : « Nouveau mouvement », « Nouvelle prévision » (formulaire, bouton « Ajouter »), « Modifier le mouvement » (panneau enregistré champ par champ, chaque champ dès qu’il change, « Libellé », « Montant », « Description », « Lien » et le montant réglé d’un document en les quittant ; les champs qui vont ensemble le sont ensemble : changer « Réel » / « Prévu » ou le sens avec ce qu’il vide, choisir un document avec le montant et le libellé qu’il donne, retirer un document ; « Enregistrement… » puis « Enregistré » en haut, sans bouton ; un champ invalide garde son erreur dessous et n’est pas enregistré, un échec le remet comme il était, dans un toast d’erreur ; seuls les champs changés sont envoyés, jamais le mouvement entier ; ses catégories sont un seul champ, envoyé entier ; sa répartition n’est envoyée que quand son sens change (ses montants signés de nouveau, ses catégories gardées) ; le mouvement tel qu’enregistré est repris de la réponse, et seuls les soldes, budgets et documents que le champ change sont rechargés ; un champ changé ailleurs, une cellule ou la répartition, est repris sauf pendant sa saisie). Un mouvement archivé s’ouvre en lecture seule.

| Champ                                              | Règle d’interface                                                                                                                                                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Réel » / « Prévu »                               | Contrôle segmenté ; changer vide la répétition et les documents réglés.                                                                                                                                                                     |
| « Compte »                                         | Requis ; comptes non archivés (plus celui du mouvement) ; défaut : le premier.                                                                                                                                                              |
| « Date d’exécution » / « Date d’exécution prévue » | Requis ; défaut aujourd’hui. La date de valeur suit tant qu’elle n’a pas été changée à part.                                                                                                                                                |
| « Date de valeur »                                 | Facultative : « Celle du relevé bancaire, pour information : le solde suit la date d’exécution. Vide, c’est la date d’exécution. »                                                                                                          |
| « Libellé »                                        | Requis, focus initial.                                                                                                                                                                                                                      |
| Sens « Entrée » / « Sortie » + « Montant »         | Montant requis, positif. Changer de sens vide les documents réglés et le moyen s’il ne sert pas ce sens ; les catégories restent.                                                                                                          |
| « Contexte »                                       | Vide : « Quotidien » ; création à la volée (« Nouveau contexte »). Absent si décomposé (ses contextes sont sur ses lignes).                                                                 |
| « Catégories »                                     | Plusieurs, dans l’arborescence (une seule pour les entrées et les sorties), l’une sous l’autre ; création à la volée (vide : « Aucune », ou « Aucune : tapez un libellé pour la créer » sans catégorie). Absente si décomposé.             |
| « Moyen de paiement »                              | Moyens du sens ; création à la volée (le nouveau moyen sert le sens du mouvement).                                                                                                                                                          |
| « Émetteur » (entrée) / « Destinataire » (sortie)  | Clients puis tiers, archivés masqués sauf le choix actuel ; création d’un tiers à la volée.                                                                                                                                                 |
| « Projet »                                         | Projets avec chemin complet ; archivés seulement s’ils sont déjà choisis. Absent si décomposé.                                                                                                                                              |
| « Description »                                    | Markdown.                                                                                                                                                                                                                                   |
| « Lien »                                           | URL http(s) (« https://… (une commande en ligne, par exemple) »).                                                                                                                                                                           |
| « Pièces justificatives »                          | Documents de la bibliothèque ou des projets (groupés par lieu, le projet du mouvement d’abord). Absent si décomposé.                                                                                                                        |
| « Mouvements liés »                                | Badges et recherche d’un mouvement (au moins 2 caractères, avec son compte) ; un mouvement décomposé ne se lie que par ses lignes ; les lignes d’autres mouvements liées au mouvement entier sont montrées en contour. Absent si décomposé. |
| Répétition                                         | Prévision seulement, directement dans le formulaire comme une alarme (sans répétition hebdomadaire) : la règle, puis ses exceptions dessous (« Exceptions », « Aucune exception »), « Modifier les exceptions » ouvrant leur fenêtre : supprimées, annulées (rien d’attendu ce jour-là) ou modifiées avec un autre « Montant », avec un « Motif » ; deux sur un même jour refusées ; une modifiée qui ne change rien retirée ; enregistrée une fois un choix fait, un nombre quitté ou les exceptions appliquées. Ses occurrences réalisées par un mouvement réel sont parmi ses exceptions, en lecture seule : « Le 5 nov. 2026 : réalisée (mouvement du 6 nov. 2026) », « Le 5 nov. 2026 : réalisée (hors de la règle) (mouvement du 6 nov. 2026) » quand ce jour n’est plus un jour de la règle ; un bouton discret dans la synthèse (infobulle « Ouvrir le mouvement ») et « Ouvrir le mouvement » dans la fenêtre (à la place de « Rétablir ») ouvrent le mouvement réel. Leur jour y est pris (pas de nouvelle exception), sauf quand la règle a déjà une exception ce jour-là : celle-ci reste montrée et modifiable à côté, sans effet tant que le mouvement réel existe. Pour défaire, supprimer le mouvement réel ou le passer en « Prévu ».                                                                                                                                                                            |
| Prévision réalisée                                 | Réel seulement, en lecture seule, s’il réalise une occurrence d’une prévision répétée : « Réalise la prévision « Loyer » du 5 nov. 2026 », bouton discret qui ouvre la prévision (infobulle « Ouvrir la prévision »). Passé en « Prévu », il ne réalise plus rien. |
| « Factures réglées » / « Avoirs remboursés »       | Réel et PRO seulement : lignes document + « Montant réglé » + « Retirer » ; bouton « Régler une facture » / « Rembourser un avoir » ; « X affectés sur Y ».                                                                                 |

Comportements :

- Documents proposés : factures validées (entrée) ou avoirs (sortie), Ordo ou importés, non archivés et encore dus, ou déjà réglés par ce mouvement ; libellé « N° — client (reste X) ».
- Choisir un document propose comme montant réglé le reste dû (dans la limite du montant restant à affecter) ; un mouvement sans montant prend ce montant ; un mouvement sans libellé prend « Règlement [document] » / « Remboursement [document] ».
- La répartition ne se modifie pas dans le formulaire (voir [Répartition dépliée](#répartition-dépliée)) : les lignes d’un mouvement décomposé sont gardées telles quelles à chaque enregistrement. Texte, décomposé : « Décomposé : catégories, contexte, projet, pièces justificatives et liens se précisent sur chaque ligne de sa répartition, dépliée sous le mouvement dans le tableau (« détails »). » ; sinon : « La répartition par membre, catégorie et contexte se fait dans le tableau, une fois le mouvement enregistré : action « Répartir » de sa ligne. ». Une erreur de l’enregistrement sur une ligne s’affiche en alerte « Répartition : … ».
- « Dupliquer » (menu d’une ligne) : la copie, « … (copie) », est enregistrée tout de suite, sans les documents réglés ni la prévision réalisée et avec ses propres lignes ; la copie d’une prévision répétée attend toutes ses occurrences (celles réalisées de l’original restent les siennes) (« Mouvement dupliqué. »), puis son formulaire s’ouvre.
- En modification, les commentaires du mouvement s’affichent sous le formulaire (lecture seule s’il est archivé).
- Un mouvement ouvert depuis un lien (la prévision réalisée, le mouvement d’une occurrence réalisée) s’ouvre dans le même panneau « Modifier le mouvement », chargé à part (squelette pendant le chargement ; « Ce mouvement n’existe plus. » s’il a été supprimé ; alerte « Le mouvement n’a pas pu être chargé. » si le chargement échoue).
- Toast : « Mouvement ajouté. » (création).

## Onglet « Budgets »

- En haut : sélecteur « Mois » (défaut : le mois courant) et « Nouveau budget » (désactivé sans catégorie).
- Section « Budgets de [mois] » : table (clé `treasury-budget-report`) des budgets du mois : « Bénéficiaire », « Contexte », « Catégories » (chemins, l’un sous l’autre), « Montant du budget », « Montant réel », « Montant prévu », « Montant restant » (signés : un budget de sorties et ce qu’il compte en orange avec « − », un budget d’entrées en vert avec « + » ; réel et prévu nets, un remboursement les diminue ; ce qui manque à un budget dépassé dans l’autre sens : « +50 € » ; leurs filtres numériques se règlent en négatif pour une sortie ; seul « Montant du budget » a un total en pied de colonne : un mouvement couvert par plusieurs budgets compte dans chacun, le réel, le prévu et le restant ne s’additionnent pas), « Avancement » (barre réel + prévu sur le budget, info-bulle « X % (réel Y %) · budget dépassé » ou « · au-delà du budget »). Couleur de barre : budget de sorties bleue, orange au-delà de 80 %, rouge au-delà de 100 % ; budget d’entrées bleue puis verte à 100 %. États : squelette, « Aucun budget ce mois-ci. » ou « Créez d’abord des catégories (Paramètres). ».
- Section « Hors budget » (icône d’alerte, si non vide) : « Mouvements sans budget pour leur membre, contexte et catégorie ce mois-ci. » (une ligne par ensemble de catégories, « Sans catégorie » sans) ; colonnes clé + « Montant réel », « Montant prévu » (signés) ; action « Créer le budget » (pour une ligne qui a des catégories et un net réel + prévu non nul ; pré-remplie avec le mois, le bénéficiaire, le contexte, les catégories, le sens et le montant réel + prévu).
- Section « Budgets définis » (clé `treasury-budgets`) : « À partir de », « Montant » (signé, saisi signé en place : « Le montant ne peut pas être nul. »), « Bénéficiaire », « Contexte », « Catégories » (plusieurs ; en masse, ajoutées et retirées sur chaque budget, qui en garde au moins une), « Répétition », « Jusqu’à », commentaires ; tout est modifiable en place et en masse (un premier mois après le dernier déplace le dernier, et inversement). Ligne : « Modifier (et ses répétitions) », « Dupliquer », « Archiver » / « Restaurer », « Supprimer » ; sélection : « Archiver », « Supprimer ». Archivé : lecture seule. Vide : « Aucun budget. ».
- Confirmation de suppression : « … (et toutes ses répétitions) sera supprimé définitivement. Ses mouvements seront hors budget s’il n’y en a pas d’autre. »

### Formulaire de budget

« Nouveau budget » (formulaire, bouton « Créer »), « Modifier le budget » (panneau enregistré champ par champ, chaque champ dès qu’il change, le montant et « Tous les » en les quittant, « Enregistrement… » / « Enregistré », sans bouton ; changer de sens enregistre le montant de l’autre signe (sans montant encore, rien n’est envoyé : le montant tapé ensuite prend ce sens) ; archivé, en lecture seule ; « Dupliquer » d’un budget l’enregistre tout de suite avec les mêmes valeurs, « Budget dupliqué. », puis ouvre « Modifier le budget » sur la copie) :

- « Mois » / « À partir de » (requis), « Sorties prévues » / « Entrées prévues » (requis, positif, préfixe − / +) ;
- sens « Sorties » / « Entrées » (le signe du montant enregistré, défaut sorties) ; le montant se tape positif (« Sorties prévues » « − », « Entrées prévues » « + ») ;
- « Catégories » (au moins une : « Choisissez au moins une catégorie. » ; création à la volée ; « Le budget compte les mouvements qui ont toutes ces catégories (et d’autres, ou non) ; pas ceux de leurs sous-catégories. ») ;
- « Bénéficiaire » (vide : « Moi ») et « Contexte » (vide : « Quotidien ») ;
- « Répétition » : « Ce mois seulement », « Tous les X mois » (champ « Tous les » 1 à 24 mois), « Tous les ans » ; défaut d’un nouveau budget : tous les mois ; « Jusqu’à » (vide : « Sans fin ») ; « À partir de » et « Jusqu’à » restent deux champs de mois (pas un champ de période) ;
- commentaires du budget en modification. Toast « Budget créé. » (création).

## Onglet « Prêts »

- Résumé : « On vous doit X » et « Vous devez Y ».
- Table (clé `treasury-loans`) en arbre : une ligne par relation (nom en gras, « Solde » en badge « Soldé » / « Vous doit X » / « Vous lui devez X », « Sorti vers elle », « Reçu d’elle »), ses lignes de prêt dessous (libellé « mouvement › ligne », « Date », « Montant » signé). Colonne nommée « Relation / ligne » ou « Proche / ligne ».
- Action d’une relation : « Commentaires » (panneau « Commentaires · [nom] », lecture seule si la relation est archivée).
- Relation supprimée : « Relation supprimée » / « Proche supprimé ».
- État vide : « Aucun prêt. Dans la répartition d’un mouvement, une ligne pour une relation peut être marquée « Prêt » (colonne « Prêt ») : … ».

## Import d’un relevé bancaire (CSV)

« Importer un relevé » (onglet Mouvements) ouvre « Importer un relevé bancaire » en trois étapes :

1. Fichier : « Compte » (comptes ouverts) et « Relevé (CSV) ». L’encodage est détecté (UTF-8, sinon Windows-1252). Les colonnes sont reprises du dernier import du compte, sinon devinées (séparateur le plus fréquent, en-têtes date / libellé / montant / débit / crédit). Aide sur la carte à débit différé (une ligne par mois, à répartir ensuite en achats datés). « Suivant ».
2. Colonnes : aperçu des 12 premières lignes (lignes ignorées grisées), « Séparateur » (Point-virgule, Virgule, Tabulation), « Encodage » (UTF-8, Windows (ANSI)), « Lignes à ignorer au début » (0 à 50), « Date », « Format de date » (JJ/MM/AAAA, JJ/MM/AA, JJ-MM-AAAA, AAAA-MM-JJ), « Libellé » (plusieurs colonnes mises bout à bout), montant « Une colonne montant (signé) » ou « Colonnes débit et crédit ». « N opérations lues. » ou « Aucune opération lue : vérifiez les colonnes et le format de date. ». « Retour » / « Aperçu ».
3. Aperçu : chaque opération avec case à cocher. Une opération d’un mouvement réel du compte de même montant à 3 jours près est marquée « Déjà saisie ? « libellé » » et décochée (alerte « N opérations semblent déjà saisies… : décochées. »). Une prévision du compte de même montant à 7 jours près est proposée : case « Réalise la prévision « libellé » du JJ/MM » (cochée). « Importer N opérations ».

Toast : « N opérations importées, M prévisions réalisées. ». Le mapping des colonnes est gardé sur le compte.

## Relevé de compte (PDF)

« Relevé de compte (PDF) » ouvre « Exporter le relevé des mouvements » : « Période » (préréglages, défaut le mois dernier, ou « Dates choisies »), « Dates » (un seul champ, du … au …, choisi pour « Dates choisies »), « Compte » (vide : « Tous les comptes »), texte « Mouvements réels de la période par date d’exécution, avec le solde avant, après et au fil des mouvements. Les prévisions ne sont pas incluses. », « Télécharger le PDF ». Toast « Relevé téléchargé. » ou erreur « Relevé impossible. ». Contenu du PDF : voir [Règles de la trésorerie](../../business-rules/finances/treasury.md#relevé-pdf).

## Paramètres de la trésorerie (barre latérale)

Barre « Paramètres de la trésorerie », sections une sous l’autre (listes de paramètres standard : ajout, modification, couleur, image, glisser-déposer, archivage, suppression ; voir [Paramètres](../cross-cutting/settings.md)) ; un compte ou un tiers s’archive par « Archiver » / « Restaurer » seulement, son formulaire n’a pas de case « Archivé » :

- « Comptes » : « Vos comptes en banque, avec le solde du relevé à une date : les mouvements et le prévisionnel partent de là. » Champs : libellé (« Compte courant, livret… »), couleur facultative, image, « Solde d’ouverture », « Au » (requis, défaut aujourd’hui ; « Le solde du relevé à cette date : seuls les mouvements suivants sont comptés. »). Badges : solde du jour et « X au JJ/MM ». Suppression impossible avec des mouvements : « A des mouvements : archivez-le ».
- « Contextes » : « Une même dépense ne compte pas pareil en vacances ou au quotidien. Un mouvement ou une ligne sans contexte est du « Quotidien ». Chaque contexte est un type d’éphémérides de l’agenda ; vous le choisissez vous-même sur chaque mouvement ou ligne. » Chaque contexte dit combien de mouvements, lignes et budgets de l’espace l’ont. La liste est celle des types d’éphémérides « Sert de contexte au budget » de l’espace (mêmes formulaire et menu que dans l’agenda : libellé, couleur, image, affichage, « Sert de contexte au budget », « Partagé entre espaces ») ; « Ajouter » crée un tel type. Bouton « Périodes » : ouvre le tableau des créneaux et éphémérides filtré sur les éphémérides (panneau « Créneaux de travail et éphémérides »), les périodes des contextes. Suppression (« Supprimer le contexte », sans « Cette action est irréversible. ») : « « X » ne sera plus un contexte du budget : son type d’éphémérides et ses éphémérides restent dans l’agenda, sans « Sert de contexte au budget » (à recocher dans les types d’éphémérides). Refusé tant que des mouvements, des lignes ou des budgets l’ont. » ; elle décoche « Sert de contexte au budget » (et « Partagé entre espaces ») du type, comme son formulaire, avec le même refus (« Ce contexte a … dans l’espace « X » : il le reste (archivez plutôt le type). ») ; toast « « X » n’est plus un contexte. ». Les contextes partagés par d’autres espaces sont listés à part, « Contextes partagés par d’autres espaces » (« Libellé · Espace », « Ils se modifient dans l’agenda de leur espace. »). Un contexte créé depuis la répartition d’un mouvement : formulaire « Nouveau contexte », bouton « Créer ». Retirer « Sert de contexte au budget » ou « Partagé entre espaces » d’un contexte qu’un mouvement, une ligne ou un budget d’un espace concerné utilise est refusé (« Ce contexte a … dans l’espace « X » : il le reste (archivez plutôt le type). »).
- « Catégories » : une seule arborescence pour les entrées et les sorties (« Pour les entrées comme pour les sorties, en arborescence : glissez une catégorie sur une autre pour l’y ranger. Une sous-catégorie sans couleur prend celle de sa catégorie parente. Un mouvement, une ligne ou un budget peut en avoir plusieurs. »), nombre de mouvements, lignes et budgets qui ont chaque catégorie. Suppression : « « X » sera supprimée définitivement et retirée de N mouvements et M lignes ; K budgets perdent cette catégorie ; J budgets qui n’avaient qu’elle seront supprimés. Ses sous-catégories remonteront d’un niveau. » (chaque partie seulement s’il y a lieu).
- « Factures et avoirs » (PRO) : « Règlements des factures » et « Remboursements des avoirs », plusieurs catégories chacun, vide : « Aucune (hors budget) » ; chaque champ enregistre son seul ensemble. Toast « Catégories enregistrées. ».
- « Moyens de paiement » : libellé (« Virement, carte, chèque… »), « Pour les entrées », « Pour les sorties » (les deux cochés par défaut) ; badges « Entrées » / « Sorties ».
- « Tiers » : « Émetteurs et destinataires qui ne sont pas des clients : fournisseurs, administrations, banques… Les clients sont proposés d’office. » Nom, description ; la suppression prévient que les mouvements perdront leur émetteur ou destinataire.
- En dernier, « Colonnes des nouvelles vues » de chaque tableau : « Prévisionnel », « Mouvements », « Répartition d’un mouvement », « Budgets du mois », « Hors budget », « Budgets définis », « Prêts » ([Colonnes des nouvelles vues](../cross-cutting/settings.md#colonnes-des-nouvelles-vues)).

## Équipe / Foyer et relations (page Paramètres)

Dans l’onglet « contributors » de la page Paramètres (`features/projects/pages/SettingsPage.tsx`) :

- « Équipe » / « Foyer » : membres (« Moi » toujours, badge « Moi ») ; ajout d’un contributeur existant lié à rien (ni relation ni contact) ou d’un nouveau membre par son nom (crée le contributeur) ; « Modifier » (« Voir » archivé, « Moi » compris) ouvre la fiche du membre (« Modifier le membre ») : son nom et son avatar, « Date de naissance », « Rappels d’anniversaire », « Adresses mail », « Téléphones », enregistrés champ par champ, seul endroit où se changent ceux d’un membre ; « Retirer » (reste contributeur, sans coordonnées, toast « X n’est plus membre. ») ; « Archiver » ; interrupteur des archivés. Ajouter ou retirer un membre, ou changer sa date de naissance, demande la confirmation « Occurrences supprimées » quand des occurrences de routines dont une condition cite son anniversaire disparaissent.
- « Relations » / « Proches » : nom (« Paul, Mamie, Association du quartier… »), contributeur lié facultatif (lié à rien d’autre : ni membre, ni contact, ni autre relation ; donne son nom si vide ; il prend les coordonnées et l’anniversaire de la relation), « Description » (zone de texte multiligne, 4 000 caractères) ; badge « Contributeur » ; usages (« N lignes, M budgets ») ; « Modifier », « Archiver », « Supprimer » (« Ses budgets aussi. Ses lignes vous seront attribuées. »). Archiver ou restaurer une relation archive ou restaure aussi son contributeur. Nouvelle relation : formulaire, bouton « Ajouter » ; « Modifier » : panneau enregistré champ par champ (nom et description en les quittant ; le contributeur choisi avec le nom qu’il donne).

## Ailleurs dans l’app

- Accueil : cartes financières à partir du prévisionnel ([Accueil](../cross-cutting/home.md)).
- Tableaux de bord : sources de mouvements et de soldes ([Tableaux de bord](../resources/dashboards.md)).
- Facturation : enregistrement d’un règlement depuis un document, qui crée un mouvement ([Facturation](accounting.md)).
- Achats : recherche de mouvements pour lier une liste ([Achats](../supplies/shopping.md)).
- Agenda : un événement peut concerner des relations de la trésorerie ([Agenda](../activities/calendar.md)).
- Contributeurs : la liste des contributeurs signale les membres, les relations et les contacts liés ([Personnes](../../business-rules/cross-cutting/people.md)).
