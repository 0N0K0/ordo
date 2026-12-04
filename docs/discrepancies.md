# Écarts relevés

Écarts entre le code, l’interface et la documentation, relevés en écrivant la documentation de référence. Les pages de référence décrivent le comportement actuel sans le juger ; cette page liste ce qui semble incohérent, incomplet ou à confirmer. Chaque point renvoie à la page qui décrit le comportement.

## Incohérences entre le web et l’API

- **Éditeur d’un texte selon sa taille :** un texte imprimé ou affiché en markdown se saisit dans l’éditeur markdown ; l’introduction et la conclusion d’un document comptable et la description d’un projet ou d’un produit du catalogue sont pourtant saisies dans une zone de texte simple. Voir [Nommage](business-rules/cross-cutting/naming.md). _A aligner avec le reste_
- **Date de péremption d’un produit :** la description GraphQL de `ShoppingProduct.expiresAt` dit qu’une fois la date passée le produit est marqué manquant ; aucun code ni tâche de fond ne le fait. Voir [Règles des achats](business-rules/supplies/shopping.md). _il faut enlever la doc, un produit périmé n'est pas forcément manquant_

- **Heure d’un bloc de routine (`at`) :** l’API ne vérifie que son format (HH:MM), pas qu’elle tombe dans la plage du moment ; seul l’agenda ne l’envoie que pour un bloc posé dans sa plage. `moveRoutineOccurrence` la reçoit aussi dans ses horaires sans la contrôler davantage.
- **Page d'une ancienne version dans la bibliothèque de documents :** ses formulaires affichent le refus « Cette page date d’avant une mise à jour : rechargez-la. » sous leurs champs, sans le toast commun ni son bouton « Recharger » (`formFailureMessage` non utilisé : la bibliothèque sera réécrite). Voir [Erreurs](business-rules/cross-cutting/errors.md#page-dune-ancienne-version).

## Routines changées ensemble

- **Relations entre routines d'une même sélection :** « Relative à » ajouté en masse à une sélection qui contient aussi la routine ajoutée (`addRelatedIds = [B, X]` sur A et B) : chaque routine part de ses relations lues avant toute écriture ; B, écrite après A, réécrit les siennes sans la paire A–B que A vient de poser (`saveRelations`). Voir [Routines](business-rules/activities/routines.md).
- **Projet changé et sous-routines qui en héritent :** une routine mise dans une autre arborescence de projets perd ses liens (« Dépend de », « Relative à ») avec ses propres sous-routines qui héritent du projet, alors que celles-ci la suivent dans la nouvelle arborescence (`followInheritedProject`) : elles ne sont pas comptées comme déplacées avec elle (`movedWith`). Voir [Routines](business-rules/activities/routines.md#héritage).

## Formulaires de données hors de la disposition commune

Règle : tout formulaire de données suit `DetailLayout` (en-tête, contenu principal, côté en groupes titrés), voir [Application web](web/app.md#formulaires-et-modales). Aujourd'hui seuls les panneaux d'une tâche, d'une routine et d'un évènement la suivent. Ne la suivent pas encore, par domaine (à reprendre avec chaque chantier) :

- **Économat** : listes d'achats, produits et articles, livraisons et commandes (`features/shopping`), stock (`features/stock`), fiches et listes à cocher (`features/sheets`).
- **Finances** : documents comptables, clients et contacts, catalogue, échéanciers (`features/accounting`) ; mouvements, lignes, budgets, comptes, relations (`features/treasury`).
- **Ressources** : mails et dossiers de recherche (`features/mail`), tableaux de bord (`features/dashboards`) ; la bibliothèque (`features/library`) sera refaite.
- **Activités, en dehors des trois panneaux** : alarmes (`AlarmForm`), minuteurs (`CountdownForm`), temps passés (`features/time`), créneaux et éphémérides (`features/calendar`, panneaux d'un créneau et d'une occurrence), personnes (contributeurs, membres, proches), projets (`ProjectForm`), espaces (`features/workspaces`).

## Exceptions des évènements

- **Sans tests :** l'aller-retour des exceptions des évènements (rétablir, modifier, avec commentaires, temps et liens de routines) n'a pas de test (il passe par la base) : il n'est vérifié que par relecture.

## Début des cas

- **Occurrence qui dure plusieurs jours :** un ancien cas (créneau, éphéméride, cas de routine) avec une période dont la dernière occurrence la dépassait s’arrêtait à la fin de la période ; lu avec la fin dans sa règle, elle va jusqu’à son dernier jour. Pour une routine, cette dernière occurrence a donc un autre jour dû : ses coches, commentaires et exceptions, rangés par l’ancien jour dû (la fin de la période), ne la retrouvent plus (rare : un ancien cas avec une période et des occurrences de plusieurs jours). De même, une occurrence commencée avant la période d’un ancien cas et qui y entrait se montre maintenant depuis son premier jour, avant la période. Le « Début » d’un cas de la plus ancienne forme (`pattern`) est un jour technique (un lundi, un 1er du mois ou de l’année, souvent avant la période) : avant le début de la période, ni le résumé ni le champ « Début » (vide, « Dès le début ») ne le montrent, mais il reste enregistré tant que le champ n’est pas changé. Voir [Dates](business-rules/cross-cutting/dates.md#répétition-par-cas).

## Répétitions en semaines paires / impaires

- **Passage de l’année :** les limites d’une règle par une durée (ou des horaires de plus d’une semaine) comptent deux semaines d’écart entre deux semaines de même parité ; les semaines 53 et 1, impaires toutes deux, se suivent : une occurrence de plus de 7 jours en semaines impaires peut y chevaucher la suivante. Voir [Dates](business-rules/cross-cutting/dates.md#répétitions).

## Plages par jours

- **Nuit qui chevauche le lendemain :** le refus « Des horaires se chevauchent. » compare les plages par leur heure de début, entre celles qui commencent un même jour ; une plage qui finit le lendemain (22:00–06:00, le lundi) n'est pas comparée à une plage du mardi (05:00–07:00) : leur chevauchement réel n'est pas refusé (déjà le cas avant les jours par plage, pour une règle quotidienne). Voir [Dates](business-rules/cross-cutting/dates.md#plages-par-jours).

- **Coupure au milieu d'une occurrence de plusieurs jours :** « Celle-ci et les suivantes » sur un créneau d'un autre jour que le premier d'une occurrence mensuelle ou annuelle de plusieurs jours (le 15 pendant 3 jours, une plage le 2e jour, déplacée du 16 au 17) : la partie d'avant garde cette occurrence et la suite la recommence, une plage s'y montre deux fois. Voir [Dates](business-rules/cross-cutting/dates.md#plages-par-jours).

## Exceptions des évènements

- **Lignes qui ne sont plus des jours de la règle :** les exceptions des autres éléments qui ne sont plus des jours de leur règle sont retirées à l'enregistrement (`prunedExceptions`) ; celles d'un évènement restent dans sa table, seulement plus lues (ni montrées, ni comptées, ni exportées) : un jour qui redevient un jour de la règle retrouve son exception. Voir [Dates](business-rules/cross-cutting/dates.md#répétitions).

## Horaires des évènements par jours

- **Routine rattachée le lendemain d'une nuit :** une ligne des « Horaires » peut finir le lendemain (le jeudi 22:00–01:00 finit le vendredi), mais une routine rattachée doit l'être un jour de l'évènement tel que ses premières heures le donnent (`parseEvent` : « Une routine rattachée doit l’être un jour de l’évènement. ») : une routine du vendredi rattachée à l'occurrence de nuit du jeudi est refusée quand les premières heures finissent le jour même.

## Exceptions encore dans la règle

- **Période en mots des semaines types :** le texte « du … au … » des semaines types (`packages/shared/src/calendar/typical-weeks.ts`, document « Semaines types ») n'utilise pas encore `periodInWords` : la brique est côté web, le document est écrit côté partagé ; il garde « du 3 nov. 2026 au 12 nov. 2026 ».
- **Règle encore capable de les porter :** toutes les répétitions rangent leurs exceptions à part (alarmes, mouvements prévus, factures récurrentes, créneaux et éphémérides : colonne `exceptions` ; horaires des tâches : `Task.hours.exceptions` ; évènements : table `CalendarEventException` ; routines : `moves`), mais le schéma de la règle (`recurrenceSchema`) garde encore `exceptions`, `changed` et `pauses` (lus à la lecture d'une règle seule, `withPausedDays`, `legacyRuleChangeSchema`), que plus aucun élément n'enregistre. Le garde eslint qui interdit toute exception dans une règle viendra avec leur retrait. Voir [Dates](business-rules/cross-cutting/dates.md#répétitions).
- **Répétition d'une sélection de routines :** « Modifier la répétition » sur plusieurs routines (cellule du tableau) donne à chacune la répétition (son rythme, ses cas, ses moments), pas les occurrences supprimées : elles sont propres à chaque routine, la fenêtre ne montre pas leur liste dans ce cas (une seule routine : la liste reste).
- **Mémoire des lectures :** une règle lue avec les exceptions de son élément (`storedRepetition`) est une nouvelle liste à chaque lecture : les jours supprimés et annulés sont recalculés à chaque lecture (les sonneries d'une alarme relisent sa règle chaque semaine cherchée).

## Comportements à confirmer

- **Import d’un relevé interrompu :** chaque opération est enregistrée à part (une transaction par prévision réalisée) ; une opération refusée en cours d’import (« Cette occurrence n’est pas attendue. » : aperçu périmé, occurrence réalisée entre-temps ailleurs) arrête l’import, les opérations d’avant restant importées : réimporter le relevé les créerait en double.
- **Réglages qui envoient l’élément entier :** tous les formulaires enregistrés champ par champ (`useFieldSave`) n’envoient que le champ changé ([UX](ux.md#où-se-trouvent-les-formulaires), garde eslint sur leur `save`), sauf le panneau d’un évènement d’une série (`EventForm` : « Cette occurrence », « Celle-ci et les suivantes », « Toutes » enregistrent l’évènement entier pour leur portée, exception écrite). Hors de `useFieldSave`, des réglages enregistrés à chaque changement envoient encore l’ensemble : les catégories des factures dans la trésorerie (`SettingsPanel`, `setInvoiceCategories` : les deux catégories), le type par défaut des créneaux (`ScheduleSettings`, `saveDefaultKind` : libellé, couleur et affichage), les réglages de « Ma journée » (`useSaveMyDaySettings`, un jeu de réglages enregistré entier, en file). Côté API, les listes de réglages en arbre (`treeListService`) vérifient l’élément entier et le réécrivent entier (ses colonnes, ses références d’une catégorie d’achats), même pour un seul champ donné.
- **Groupes envoyés à chaque modification :** des champs qui ne valent qu'ensemble partent encore à chaque modification de l'un d'eux, sans bouton « Enregistrer » ([UX](ux.md#où-se-trouvent-les-formulaires)) : la connexion d'une boîte mail (`MailAccountForm` : ses champs changés seulement, à chaque champ quitté, une fois son mot de passe retapé), le total HT et la TVA d'un document importé (`ImportedDocumentForm`), le document choisi avec son montant et son libellé d'un mouvement (`EntryForm`), les conditions de règlement avec l'échéance d'un devis ou d'une facture (`DocumentEditor`).
- **Nuits enchaînées :** les blocs d’une période sont placés depuis sa veille seulement ; une nuit de l’avant-veille qui décalerait le bloc de nuit de la veille n’est pas vue (« Ma journée », vue jour, premier jour de la semaine), la charge du jour peut alors différer de celle d’une semaine qui contient ces jours. Cas rare.
- **Sans tests :** `dayBlockTasks`, `taskDaysRange`, `dayBlockRoutines` (web : éléments à placer en blocs, clés, jours des tâches et leur plage, jours lus, routines parentes, occurrences annulées ou archivées), `useDaysAheadSource`, `DayBlocksProvider` et `useDayBlocks` (calcul partagé, lectures fusionnées) ne sont vérifiés que par relecture.
- **Horaires qui se chevauchent après un changement depuis l'agenda :** le refus « Des horaires se chevauchent. » de « Celle-ci et les suivantes » et « Toutes » (`changedScheduleSlot`, `moreOverlaps`) n'est fait que par l'app, sur environ deux mois depuis le créneau changé ; l'API (`updateWorkSchedule`) ne refuse que des plages d'un même cas qui se chevauchent. Un chevauchement entre deux cas qui n'apparaît qu'au-delà (un cas annuel) n'est pas vu. Voir [Agenda](business-rules/activities/calendar.md). _règle tenue par l'interface seule_

- **Exceptions qui se chevauchent enregistrées avant la règle d'une exception par jour :** un jour dans une période (un jour supprimé seul depuis l'agenda dans une période de congés d'un créneau, par exemple) se lit comme avant (le jour suit sa propre exception), mais l'élément est refusé à son prochain enregistrement (« Le … a déjà une exception : changez-la ou choisissez d’autres jours. ») tant que l'une des deux n'est pas changée ; la migration `20261201120000_exception_reasons_and_event_periods` ne les coupe pas, sa requête de contrôle les compte. Voir [Dates](business-rules/cross-cutting/dates.md#répétitions). _à décider : les couper par une migration, ou les laisser corriger à la main_

- **Libellé fixe** : celui de `WorkSchedulesManager` est dans une ligne avec « Type » (`sticky={false}`), donc pas fixe au défilement. La garde eslint ne voit que le texte « Libellé » (pas « Nom » ni un libellé calculé). L'« Objet » d'un document comptable (`DocumentEditor`, `ImportedDocumentForm`) reste un `TextInput`, hors de la garde.

- **SIREN / SIRET obligatoire :** mention obligatoire de tout document comptable pour un client société (pas pour un particulier), mais la validation (`finalizeDocument`) ne refuse pas un client société sans SIREN ni SIRET : le document est émis sans la mention. Voir [Règles de la facturation](business-rules/finances/accounting.md#clients--coordonnées-services-contacts). _à confirmer_

- **Sens d’une catégorie de trésorerie :** le changement de sens n’est refusé que si des mouvements utilisent la catégorie ; les lignes de répartition ne sont pas vérifiées. Voir [Règles de la trésorerie](business-rules/finances/treasury.md). _il ne faudrait pas obliger à retirer toutes les lignes de la répartition pour pouvoir changer de sens_
- **Suppression d’un contexte de trésorerie :** ses budgets sont supprimés aussi (`onDelete: Cascade`), mais la confirmation de l’interface ne le dit pas. Voir [Règles de la trésorerie](business-rules/finances/treasury.md). _à corriger_
- **Unité renommée ou supprimée :** les unités se règlent aussi dans les paramètres des fiches et de l’inventaire, mais renommer une unité ne la renomme que dans les produits et les éléments des listes d’achats, et la supprimer ne la retire que d’eux : les éléments de fiches, les articles du stock et les éléments des listes à cocher gardent l’ancien libellé (leur usage n’est donc pas compté). Voir [Règles des achats](business-rules/supplies/shopping.md#unités). _à confirmer_
- **Décocher un achat :** retire aussi du stock ce qui avait été ajouté à la main par « Ajouter au stock ». Voir [Règles du stock](business-rules/supplies/stock.md). _à corriger_
- **Commentaires d’un mail :** sans clé étrangère, ils ne sont pas supprimés avec le mail, et le mail n’est pas vérifié à l’ajout (seul un identifiant vide est refusé). Voir [Règles des commentaires](business-rules/cross-cutting/comments.md). _à corriger_
- **PDF des documents :** la forme juridique, le capital et l’immatriculation du profil de la société ne sont pas imprimés, alors que les réglages « Ma société » les présentent comme imprimés et que le commentaire du pied de page parle d’« identité légale ». Voir [Règles de la facturation](business-rules/finances/accounting.md) et [Réglages](features/cross-cutting/settings.md). _à corriger_
- **Programmer un mail pendant l’heure vécue deux fois :** au passage à l’heure d’hiver à Paris (02:00–03:00 vécue deux fois), le sélecteur de « Envoyer plus tard » compare des heures de Paris sans distinguer les deux passages : un moment à venir du second passage peut être refusé au clic (« Choisissez un moment à venir. »). Voir [Mails](features/resources/mail.md#programmer). _à corriger_
- **Personnes liées dans des états différents :** un contributeur et sa relation déjà enregistrés l'un archivé, l'autre non, le restent (aucune migration ne les aligne) ; le prochain archivage ou la prochaine restauration de l'un met l'autre dans le même état. Voir [Archivage](business-rules/cross-cutting/archiving.md#personnes-liées). _passer, rien n'est archivé pour l'instant en prod_
- **Durée « Jusqu’à un jour » sans numéro de jour :** une durée enregistrée sans jour (données anciennes, `day` vide) affiche 1 dans le champ (`DurationFields`), alors que le calcul prend le jour du premier jour de l’occurrence (`spanEnd`) et que son libellé reste vide (« jusqu’au »). Voir [Dates](business-rules/cross-cutting/dates.md#répétitions). _à corriger_
- **Ancien évènement dont la fin est avant le début :** l’API refuse aujourd’hui une fin avant le début (`calendarEventInputSchema`), mais un évènement enregistré avant ainsi garde sa fin. L’agenda le dessine sur 1 heure depuis son début (FullCalendar ignore une fin avant le début et prend sa durée par défaut), alors que sa carte et son panneau disent « 10:00 – 09:00 », qu’il n’occupe personne (de son début à sa fin, rien) et que ses rappels « avant la fin » sonnent avant son début. Voir [Agenda](business-rules/activities/calendar.md). _à décider : le lire comme fini à son début (ou une heure après), partout de la même façon_
- **Lien de routine d’un jour qui montre plusieurs occurrences perdues :** quand une série décalée perd des occurrences, un lien de routine dont le jour montre plusieurs occurrences de l’évènement part par son jour (vers la série qui a ce jour, sinon celle de l’occurrence modifiée), même si toutes ces occurrences sont perdues et leurs commentaires supprimés. Voir [Agenda](business-rules/activities/calendar.md). _à confirmer_

## Écarts relevés par les tests

Chacun est gardé par un test marqué `it.fails` (voir [Tests](README.md#tests)) : corrigé, ce test échoue et se remet en test ordinaire.

Aucun pour l’instant.

## Documentation à mettre à jour ou à compléter

- **Relances d’impayés :** [Déploiement](deployment.md) les cite parmi les tâches de fond, mais le code ne les envoie qu’à la main (`sendRemindersSchema`). Voir [Tâches de fond](business-rules/cross-cutting/background-jobs.md). _à corriger_
- **Suppression d’un client qui a des documents :** refusée par la relation `Restrict` du schéma ; le message affiché n’a pas été relevé. Voir [Règles de la facturation](business-rules/finances/accounting.md). _à corriger_
- **Unicité des libellés dans les arbres :** aucune contrainte dans le schéma pour les projets, fiches, listes, comptes, catégories et emplacements ; à confirmer arbre par arbre (les tâches, évènements et routines n’ont pas de libellé unique ; les calendriers en ont un). Voir [Noms et libellés](business-rules/cross-cutting/naming.md). _pas d'unicité pour les emplacement ; unicité pour les comptes ; projets fiches, listes et catégories à voir plus tard_
- **Partage multi-utilisateur :** aucun rôle ni permission par espace dans le code actuel ; prévu sur la branche `multi-user-sharing`. Voir [Espaces et accès](business-rules/cross-cutting/workspaces-and-access.md). À limiter alors aux espaces de l'utilisateur connecté : les lectures d'autres espaces par `unscopedPrisma` qui prennent aujourd'hui « tout espace autre que l'espace courant » — `foreignScheduleKinds` et `otherWorkspaceSchedules` (`services/calendar/work-schedules.ts`), `assertConditionSchedules` et `loadSlotsOn` (`services/calendar/slot-conditions.ts`), et `settleScheduleChange` (`services/routines/routines.ts`), qui lit et règle les routines des autres espaces par `runInWorkspace`. De même les contextes du budget partagés entre espaces (`syncKindContexts`, `addSharedContexts`, `assertKindContextsKept` dans `services/treasury/treasury-contexts.ts`, qui prennent « tous les espaces »), et `contextEphemerides` (`services/treasury/treasury-team.ts`), qui lit les éphémérides d'un type d'un autre espace. Les sonneries hors de l'app (`services/tasks/outside-rings.ts`) sont poussées à tous les utilisateurs pour tous les espaces : à limiter aux espaces de chacun. Les minuteurs (`services/tasks/countdowns.ts`, `startCountdown`) enregistrent l'espace (`workspaceId`) et le lien (`path`) envoyés sans les vérifier côté serveur (espace de l'utilisateur, chemin de l'app). Le « Moi » des conditions des règles d'automatisation des tâches est celui du premier utilisateur (`firstUserContributorId`) : à revoir (l'utilisateur qui agit, ou l'auteur de la règle).
- **Dossier `components/address/` vide :** à supprimer, ou à garder pour une brique commune. Voir [Adresses](web/components/address.md). _il devrait contenir un composant puisque les adresses sont utilisées dans les clients, leurs services et la société_

## Expérience utilisateur

Écarts aux [règles d’expérience utilisateur](ux.md), relevés sans audit complet :

- Téléphone : les écrans sont peu adaptés aux petits écrans (densité, panneaux, tableaux).
- Clavier : pas de raccourcis pour les actions fréquentes, pas de recherche rapide accessible de partout, pas de navigation au clavier dans les tableaux (flèches, Entrée, Échap, Espace).
- Formulaires très simples (alarmes, minuteurs, listes de réglages) encore ouverts dans le panneau latéral, pas modifiés sur place.
- Aperçu d’un évènement en lecture (modale) pas encore fait : un clic ouvre le panneau.
- Rédaction d’un mail dans le panneau latéral (verrouillé), pas comme dans une messagerie connue : viser une fenêtre de rédaction flottante en bas à droite, réductible, agrandissable, plusieurs à la fois, la boîte restant accessible derrière.
