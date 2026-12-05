# Écarts relevés

Écarts entre le code, l’interface et la documentation, relevés en écrivant la documentation de référence. Les pages de référence décrivent le comportement actuel sans le juger ; cette page liste ce qui semble incohérent, incomplet ou à confirmer. Chaque point renvoie à la page qui décrit le comportement.

## Incohérences entre le web et l’API

- **Éditeur d’un texte selon sa taille :** un texte imprimé ou affiché en markdown se saisit dans l’éditeur markdown ; l’introduction et la conclusion d’un document comptable et la description d’un projet ou d’un produit du catalogue sont pourtant saisies dans une zone de texte simple. Voir [Nommage](business-rules/cross-cutting/naming.md). _A aligner avec le reste_
- **Date de péremption d’un produit :** la description GraphQL de `ShoppingProduct.expiresAt` dit qu’une fois la date passée le produit est marqué manquant ; aucun code ni tâche de fond ne le fait. Voir [Règles des achats](business-rules/supplies/shopping.md). _il faut enlever la doc, un produit périmé n'est pas forcément manquant_

- **Heure d’un bloc de routine (`at`) :** l’API ne vérifie que son format (HH:MM), pas qu’elle tombe dans la plage du moment ; seul l’agenda ne l’envoie que pour un bloc posé dans sa plage. `moveRoutineOccurrence` la reçoit aussi dans ses horaires sans la contrôler davantage.
- **Page d'une ancienne version dans la bibliothèque de documents :** ses formulaires affichent le refus « Cette page date d’avant une mise à jour : rechargez-la. » sous leurs champs, sans le toast commun ni son bouton « Recharger » (`formFailureMessage` non utilisé : la bibliothèque sera réécrite). Voir [Erreurs](business-rules/cross-cutting/errors.md#page-dune-ancienne-version).
- **Groupe vide dans un « ou » d’une condition de créneaux :** la condition permet n’importe quelle heure (`conditionConstrains`, `conditionIntervals`), mais son texte (`describeSlotCondition`, `apps/web/src/features/calendar/lib/slot-condition-text.ts`) omet le groupe vide et affiche « Sur « A » » au lieu de « N’importe quand », dans la colonne « Créneaux » et les résumés de routines. Voir [Agenda](business-rules/activities/calendar.md#condition-de-créneaux-des-tâches-et-routines).
- **Évènement « Libre » dans le PDF de l’agenda :** à l’écran, il n’a que son contour dans sa couleur ; dans le PDF, il est plein, dans le bleu de secours (`#228be6`) et non dans sa couleur : son fond transparent n’est pas lu (`pdfItems`, `hexColor`, `apps/web/src/features/calendar/lib/calendar-pdf.ts`). Voir [Agenda](features/activities/calendar.md#export-pdf).
- **Bloc d’une routine sans plage :** une routine « N’importe quand » avec une « Durée » a un bloc (charge du jour, enchaînement), mais l’agenda la laisse dans la ligne journée entière : son évènement garde `allDay` vrai sous les heures du bloc (une tâche à bloc le remet à faux), ses champs ne s’affichent pas et ses trajets sont dessinés seuls aux heures du bloc (`apps/web/src/features/calendar/pages/CalendarPage.tsx`, `routineParts`). Voir [Agenda](features/activities/calendar.md#ce-que-lagenda-affiche).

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
- **Unité renommée ou supprimée :** les unités se règlent aussi dans les paramètres des fiches et de l’inventaire, mais renommer une unité ne la renomme que dans les produits et les éléments des listes d’achats, et la supprimer ne la retire que d’eux : les éléments de fiches, les articles du stock et les éléments des listes à cocher gardent l’ancien libellé (leur usage n’est donc pas compté). Une notion à deux endroits : chaque ligne garde le libellé de son unité en texte (`unit`), pas son identifiant, et `services/shopping/shopping.ts` réécrit ces textes (`updateMany` sur `unit`). Voir [Règles des achats](business-rules/supplies/shopping.md#unités). _à confirmer_
- **Décocher un achat :** retire aussi du stock ce qui avait été ajouté à la main par « Ajouter au stock ». Voir [Règles du stock](business-rules/supplies/stock.md). _à corriger_
- **Commentaires d’un mail :** sans clé étrangère, ils ne sont pas supprimés avec le mail, et le mail n’est pas vérifié à l’ajout (seul un identifiant vide est refusé). Voir [Règles des commentaires](business-rules/cross-cutting/comments.md). _à corriger_
- **PDF des documents :** la forme juridique, le capital et l’immatriculation du profil de la société ne sont pas imprimés, alors que les réglages « Ma société » les présentent comme imprimés et que le commentaire du pied de page parle d’« identité légale ». Voir [Règles de la facturation](business-rules/finances/accounting.md) et [Réglages](features/cross-cutting/settings.md). _à corriger_
- **Programmer un mail pendant l’heure vécue deux fois :** au passage à l’heure d’hiver à Paris (02:00–03:00 vécue deux fois), le sélecteur de « Envoyer plus tard » compare des heures de Paris sans distinguer les deux passages : un moment à venir du second passage peut être refusé au clic (« Choisissez un moment à venir. »). Voir [Mails](features/resources/mail.md#programmer). _à corriger_
- **Personnes liées dans des états différents :** un contributeur et sa relation déjà enregistrés l'un archivé, l'autre non, le restent (aucune migration ne les aligne) ; le prochain archivage ou la prochaine restauration de l'un met l'autre dans le même état. Voir [Archivage](business-rules/cross-cutting/archiving.md#personnes-liées). _passer, rien n'est archivé pour l'instant en prod_
- **Durée « Jusqu’à un jour » sans numéro de jour :** une durée enregistrée sans jour (données anciennes, `day` vide) affiche 1 dans le champ (`DurationFields`), alors que le calcul prend le jour du premier jour de l’occurrence (`spanEnd`) et que son libellé reste vide (« jusqu’au »). Voir [Dates](business-rules/cross-cutting/dates.md#répétitions). _à corriger_
- **Ancien évènement dont la fin est avant le début :** l’API refuse aujourd’hui une fin avant le début (`calendarEventInputSchema`), mais un évènement enregistré avant ainsi garde sa fin. L’agenda le dessine sur 1 heure depuis son début (FullCalendar ignore une fin avant le début et prend sa durée par défaut), alors que sa carte et son panneau disent « 10:00 – 09:00 », qu’il n’occupe personne (de son début à sa fin, rien) et que ses rappels « avant la fin » sonnent avant son début. Le PDF de l’agenda ne l’imprime pas en semaine ni en jour (le web ramène sa fin à son début, l’API écarte une durée nulle, `drawTimeGrid`), mais l’imprime dans le mois ; de même pour un ancien évènement de durée nulle. Voir [Agenda](business-rules/activities/calendar.md). _à décider : le lire comme fini à son début (ou une heure après), partout de la même façon_
- **Lien de routine d’un jour qui montre plusieurs occurrences perdues :** quand une série décalée perd des occurrences, un lien de routine dont le jour montre plusieurs occurrences de l’évènement part par son jour (vers la série qui a ce jour, sinon celle de l’occurrence modifiée), même si toutes ces occurrences sont perdues et leurs commentaires supprimés. Voir [Agenda](business-rules/activities/calendar.md). _à confirmer_
- **Exceptions du temps libre :** « hors de tous les créneaux sauf … » ne cite que des créneaux de l’espace ; seule l’app le tient (`slotChoices`). `assertConditionSchedules` (`apps/api/src/services/calendar/slot-conditions.ts`) accepte un créneau d’un autre espace, une éphéméride ou un anniversaire, sans effet sur le calcul. Voir [Agenda](business-rules/activities/calendar.md#condition-de-créneaux-des-tâches-et-routines). _règle tenue par l’interface seule_
- **Heures du PDF de l’agenda élargies par une fin à minuit :** un élément qui finit à minuit (20:00–00:00, une routine finie à 24:00, un créneau du soir) fait commencer la grille de la semaine et du jour à 0 h, comme une vraie nuit (`drawTimeGrid`, `startHour`, `apps/api/src/services/calendar/calendar-pdf.ts`) ; tous les blocs sont alors écrasés. Voir [Règles de l’agenda](business-rules/activities/calendar.md#export-pdf).
- **Opacité d’un élément barré dans le PDF de l’agenda :** 0,55 écrit dans l’API (`itemOpacity`, `apps/api/src/services/calendar/calendar-pdf.ts`) au lieu du jeton `--onoko-muted-opacity` de l’écran (0,5), que le web envoie pour un archivé mais pas pour un barré. Voir [Règles de l’agenda](business-rules/activities/calendar.md#export-pdf).
- **Marge du PDF de l’agenda :** `MARGIN = 28` (`apps/api/src/services/calendar/calendar-pdf.ts`) au lieu de `REPORT_MARGIN` (36, `pdf-report.ts`) : la grille et la légende dépassent de 8 pt de chaque côté les traits de l’en-tête et du pied de page, semaines types comprises. Voir [Règles de l’agenda](business-rules/activities/calendar.md#export-pdf).
- **Heures d’une routine à plusieurs moments dans un encart :** les champs « À partir de » et « Avant » choisis pour les encarts écrivent les heures du premier moment (`Routine.fromTime` / `dueTime`) sur le bloc de chaque moment, et l’export fait de même, alors que la cellule affiche « Plusieurs moments » (`apps/web/src/features/routines/lib/routine-columns.ts`, `block-fields.ts`). Voir [Routines](features/activities/routines.md).

## Écarts relevés par les tests

Chacun est gardé par un test marqué `it.fails` (voir [Tests](README.md#tests)) : corrigé, ce test échoue et se remet en test ordinaire.

Aucun pour l’instant.

## Documentation à mettre à jour ou à compléter

- **Relances d’impayés :** [Déploiement](deployment.md) les cite parmi les tâches de fond, mais le code ne les envoie qu’à la main (`sendRemindersSchema`). Voir [Tâches de fond](business-rules/cross-cutting/background-jobs.md). _à corriger_
- **Suppression d’un client qui a des documents :** refusée par la relation `Restrict` du schéma ; le message affiché n’a pas été relevé. Voir [Règles de la facturation](business-rules/finances/accounting.md). _à corriger_
- **Unicité des libellés dans les arbres :** aucune contrainte dans le schéma pour les projets, fiches, listes, comptes, catégories et emplacements ; à confirmer arbre par arbre (les tâches, évènements et routines n’ont pas de libellé unique ; les calendriers en ont un, tenu par le service seulement : voir [Contrainte tenue par le service seulement](#contrainte-tenue-par-le-service-seulement)). Voir [Noms et libellés](business-rules/cross-cutting/naming.md). _pas d'unicité pour les emplacement ; unicité pour les comptes ; projets fiches, listes et catégories à voir plus tard_
- **Partage multi-utilisateur :** aucun rôle ni permission par espace dans le code actuel ; prévu sur la branche `multi-user-sharing`. Voir [Espaces et accès](business-rules/cross-cutting/workspaces-and-access.md). À limiter alors aux espaces de l'utilisateur connecté : les lectures d'autres espaces par `unscopedPrisma` qui prennent aujourd'hui « tout espace autre que l'espace courant » — `foreignScheduleKinds` et `otherWorkspaceSchedules` (`services/calendar/work-schedules.ts`), `assertConditionSchedules` et `loadSlotsOn` (`services/calendar/slot-conditions.ts`), et `settleScheduleChange` (`services/routines/routines.ts`), qui lit et règle les routines des autres espaces par `runInWorkspace`. De même les contextes du budget partagés entre espaces (`syncKindContexts`, `addSharedContexts`, `assertKindContextsKept` dans `services/treasury/treasury-contexts.ts`, qui prennent « tous les espaces »), et `contextEphemerides` (`services/treasury/treasury-team.ts`), qui lit les éphémérides d'un type d'un autre espace. Les sonneries hors de l'app (`services/tasks/outside-rings.ts`) sont poussées à tous les utilisateurs pour tous les espaces : à limiter aux espaces de chacun. Les minuteurs (`services/tasks/countdowns.ts`, `startCountdown`) enregistrent l'espace (`workspaceId`) et le lien (`path`) envoyés sans les vérifier côté serveur (espace de l'utilisateur, chemin de l'app). Le « Moi » des conditions des règles d'automatisation des tâches est celui du premier utilisateur (`firstUserContributorId`) : à revoir (l'utilisateur qui agit, ou l'auteur de la règle).
- **Dossier `components/address/` vide :** à supprimer, ou à garder pour une brique commune. Voir [Adresses](web/components/address.md). _il devrait contenir un composant puisque les adresses sont utilisées dans les clients, leurs services et la société_
- **Barré en journée entière dans le mois (PDF) :** un évènement annulé en journée entière reste plein dans sa couleur dans le mois, alors qu’il passe en teinte claire en semaine et que la règle le veut en teinte claire partout (`drawMonth`, `apps/api/src/services/calendar/calendar-pdf.ts`). Voir [Règles de l’agenda](business-rules/activities/calendar.md#export-pdf).
- **Liseré du calendrier et échéance dans le PDF de l’agenda :** la page dit que le PDF contient exactement ce qui est affiché, mais ni la bordure gauche à la couleur du calendrier (plusieurs calendriers) ni le contour pointillé de l’échéance d’une tâche ne sont imprimés (`apps/web/src/features/calendar/lib/calendar-pdf.ts`). Voir [Agenda](features/activities/calendar.md#export-pdf).
- **Nom du moment sans heures :** le bouton d’état d’un moment sans heures d’une routine à plusieurs moments est nommé « <routine>, fois N » ; la page ne cite que la forme à heures (`apps/web/src/features/calendar/components/RoutineOccurrenceTick.tsx`). Voir [Code web de l’agenda](web/features/activities/calendar.md).
- **Commentaires du code :** la JSDoc de `ScheduleForm` (`apps/web/src/features/calendar/components/WorkSchedulesManager.tsx`) dit que tout le créneau est envoyé à chaque champ, alors que seuls les champs changés le sont ; `valid` et `rows` (`apps/api/src/services/calendar/birthdays.ts`) n’ont pas de JSDoc.

## Expérience utilisateur

Écarts aux [règles d’expérience utilisateur](ux.md), relevés sans audit complet :

- Téléphone : les écrans sont peu adaptés aux petits écrans (densité, panneaux, tableaux).
- Clavier : pas de raccourcis pour les actions fréquentes, pas de recherche rapide accessible de partout, pas de navigation au clavier dans les tableaux (flèches, Entrée, Échap, Espace).
- Formulaires très simples (alarmes, minuteurs, listes de réglages) encore ouverts dans le panneau latéral, pas modifiés sur place.
- Aperçu d’un évènement en lecture (modale) pas encore fait : un clic ouvre le panneau.
- Rédaction d’un mail dans le panneau latéral (verrouillé), pas comme dans une messagerie connue : viser une fenêtre de rédaction flottante en bas à droite, réductible, agrandissable, plusieurs à la fois, la boîte restant accessible derrière.
- **Accord « archivé » des créneaux et éphémérides :** le gestionnaire (`apps/web/src/features/calendar/components/WorkSchedulesManager.tsx`) affiche le badge « Archivée » sur un créneau, et des toasts au masculin pour une éphéméride (« Éphéméride « Noël » archivé. », « 2 éphémérides archivés. »). Voir [Archivage](business-rules/cross-cutting/archiving.md).
- **Description des créneaux :** « Vos créneaux prévus, affichées dans l’agenda » et « affichées…, comparées…, signalées… » (`WorkSchedulesManager.tsx`) : accord au féminin d’un nom masculin.
- **Chargement des créneaux et éphémérides :** le gestionnaire (`WorkSchedulesManager.tsx`) montre « Aucun créneau. » / « Aucune éphéméride. » pendant le chargement, sans squelette. Voir [UX](ux.md).
- **Année de naissance hors limite :** le champ « Année de naissance » ramène une année avant 1900 à 1900 en quittant le champ, sans erreur, au lieu d’afficher « Date de naissance invalide. » ; un jour au-delà de 31 est ramené à 31 de même (`apps/web/src/components/people/BirthDateField.tsx`, correction par défaut du `NumberInput`). Voir [Personnes](business-rules/cross-cutting/people.md#coordonnées-date-de-naissance-anniversaire).

## Modèle de données

Écarts aux règles du modèle de données ([Modèle de données](data-model.md#règles-du-modèle)).

### Une notion à deux endroits

- **Commentaires des tâches à part :** les commentaires d’une tâche sont dans `TaskComment`, ceux des autres éléments dans `Comment` (`services/tasks/tasks.ts`, `services/core/comments.ts`).
- **Colonnes de départ des vues des tâches :** `Workspace.taskColumns` n’est plus lue, la notion vit dans `tableColumns` (« tasks ») (`apps/api/prisma/schema.prisma`).
- **Colonnes qui ne servent plus :** `Workspace.birthdayDayDisplay`, `birthdayDayBar`, `birthdayMonthDisplay`, `ShoppingUnit.color` (`apps/api/prisma/schema.prisma`).

### Notion écrite hors des services de son domaine

Chaque entrée nomme la notion, son domaine, puis les fichiers d’un autre domaine (ou hors des services) qui l’écrivent.

- **Espace** (`services/workspaces`) : `services/calendar/work-schedules.ts` (réglages des créneaux sans type).
- **Utilisateur** (`services/core/auth.ts`) : `services/tasks/alarm-rings.ts` (`ringSettings`), `cli/create-user.ts` (`prisma.user.create`, hors des services).
- **Session** (`services/core/auth.ts`) : `auth/session.ts`, hors des services.
- **Client** (`services/projects`) : `services/accounting/client-parties.ts`.
- **Contact client** (`services/accounting/client-parties.ts`) : `services/projects/clients.ts`.
- **Contributeur** (`services/projects/contributors.ts`) : `services/github/links-admin.ts`, `services/people/contributor-links.ts`, `services/treasury/treasury-team.ts`, `services/workspaces/workspaces.ts`.
- **Relation** (`services/treasury/treasury-team.ts`) : `services/people/contributor-links.ts`.
- **Tâche** (`services/tasks`) : `services/github/sync.ts`, `services/github/links-admin.ts`, `services/routines/conversion.ts`.
- **Commentaire d’une tâche** (`services/tasks`) : `services/github/sync.ts`, `services/github/links-admin.ts`, `services/routines/conversion.ts`.
- **Commentaire** (`services/core/comments.ts`) : `services/routines/conversion.ts`.
- **Jalon, sprint** (`services/tasks`) : `services/github/sync.ts`, `services/github/iterations.ts`, `services/github/links-admin.ts`.
- **Alarme** (`services/tasks/alarms.ts`) : `services/routines/conversion.ts`.
- **Temps passé** (`services/tasks/time-entries.ts`) : `services/accounting/accounting-documents.ts`.
- **Lien d’un évènement à une routine** (`services/calendar/calendar-events.ts`) : `services/routines/conversion.ts`, `services/core/occurrence-rows.ts`.
- **Lien de fiche, liste à cocher** (`services/shopping/sheets.ts`) : `services/routines/conversion.ts`, `services/core/occurrence-rows.ts` (listes à cocher).
- **Fiche société** (`services/accounting/company.ts`) : `services/treasury/treasury-settings.ts`.
- **Document comptable** (`services/accounting`) : `services/workspaces/workspaces.ts` (suppression d’un espace).
- **Mouvement** (`services/treasury`) : `services/accounting/document-tracking.ts`, `services/workspaces/workspaces.ts` (suppression d’un espace).
- **Ligne d’un mouvement** (`services/treasury/treasury.ts`) : `services/shopping/shopping.ts`.
- **Unité d’achats** (`services/shopping`) : `services/workspaces/workspaces.ts` (unités par défaut).
- **Pièce jointe** (`services/core/attachments.ts`) : `services/mail/linked.ts`, `services/library/library.ts` (à réécrire).

### Identifiant d’une autre ligne dans du JSON (ou sans clé étrangère)

- **Condition de créneaux :** `Task.slotCondition` et `Routine.slotCondition` citent des créneaux et des types par leur identifiant (`packages/shared/src/calendar/slot-conditions.ts`, `services/calendar/slot-conditions.ts`).
- **Vues enregistrées :** les filtres de `TaskView.config` gardent les identifiants des valeurs choisies (statuts, personnes, projets…) (`services/tasks/task-views.ts`).
- **Graphiques :** les filtres de `DashboardChart.config` gardent des identifiants (`clientIds`, `accountIds`…) (`packages/shared/src/dashboards/dashboards.ts`).
- **Automatisations :** `TaskAutomation.trigger`, `condition` et `actions` gardent les identifiants des valeurs (statut, priorité, personnes…) (`packages/shared/src/tasks/task-automations.ts`).
- **« Ma journée » :** `UserWorkspaceSettings.myDay` garde `hiddenCalendarIds` et `hiddenScheduleIds` (`myDaySettingsSchema`, `packages/shared/src/calendar/my-day-settings.ts`, sur `packages/shared/src/calendar/calendar-views.ts`).
- **Dossiers de recherche :** `MailSearch.criteria` garde `accountIds` et `labelIds` (`packages/shared/src/mail/mail.ts`).
- **Liaison GitHub :** `GithubProjectLink.statusOptions`, `priorityOptions` et `typeOptions` sont rangés par identifiant de statut, de priorité ou de type d’Ordo (`services/github/links-admin.ts`).
- **Sources des fiches :** `ShoppingItem.sheetSources` et `ChecklistItem.sources` gardent `sheetId` (`services/shopping/sheets.ts`).
- **Créneaux d’une routine, ancienne forme :** `Routine.scheduleIds` et `excludedScheduleIds`, listes d’identifiants sans clé étrangère (`services/routines/routine-occurrences.ts`).
- **Minuteurs :** `Countdown.taskId`, `routineId`, `eventId`, `sheetId` et `workspaceId` sont des identifiants sans clé étrangère (`services/tasks/countdowns.ts`).

### Position au lieu d’un identifiant

- **Coche d’un moment de routine :** `RoutineCheck.slot` est le rang du moment dans le cas du jour ; ajouter, retirer ou déplacer un moment fait changer de moment les coches déjà faites (`services/routines/routines.ts`, `setDone`).

### Ancienne forme lue au lieu d’une migration

- **Créneaux d’avant les cas :** `WorkSchedule.intervalWeeks`, `slots` et `pauses` sont encore lus et convertis à chaque lecture d’un créneau qui n’a pas de cas (`scheduleRule`, `fromLegacySchedule`, `services/calendar/work-schedules.ts`).
- **Créneaux suivis par une routine :** `Routine.scheduleIds` / `excludedScheduleIds` sont lus comme sa condition de créneaux quand elle n’en a pas (`storedCondition`, `storedRhythm`, `services/routines/routine-occurrences.ts`) ; `scheduleId` / `scheduleAnchor` (créneau suivi) sont aussi l’ancienne forme, gardée et lue (`ROUTINE_ANCHORS`, `packages/shared/src/routines/routines.ts`).
- **Fenêtre d’une routine :** `Routine.fromTime` / `dueTime` sont lus comme son moment unique quand elle n’a pas de moments (`packages/shared/src/routines/routine-inheritance.ts`, `routines.ts`).
- **« Ouverture » d’une routine :** les anciennes valeurs texte `"DD"` et `"MM-DD"` de `opensOn` sont encore lues (`readOpens`, `packages/shared/src/routines/routines.ts`).
- **Cas d’une routine avec leur propre fin :** un cas gardé avec `until` est lu et converti, réécrit seulement au prochain enregistrement (`readRoutineCases`, `packages/shared/src/routines/routines.ts`).
- **Moment d’une routine avec une seule heure :** lu comme 30 minutes depuis elle ou jusqu’à elle (`routineSlotSchema`, `packages/shared/src/routines/routines.ts`).
- **Alarmes d’avant la répétition commune :** sans `recurrence`, une alarme est lue depuis ses anciennes colonnes `frequency`, `interval`, `weekdays`, `endDate` (`services/tasks/alarms.ts`).
- **Commentaires sans occurrence :** les commentaires de routines et d’évènements écrits avant les occurrences sont rangés à leur occurrence à la lecture (`placeLegacyComments`, `services/core/comments.ts`, appelé par `services/routines/routines.ts` et `services/calendar/calendar-events.ts`).
- **Vues de tableaux :** les anciennes colonnes de libellé et valeurs de filtre sont converties à la lecture (`legacyLabelColumn`, `withFilterValues`, `packages/shared/src/tables/table-layout.ts`).
- **Cas de la plus ancienne forme (`pattern`) :** encore lus (voir [Début des cas](#début-des-cas)).

### Contrainte tenue par le service seulement

- **Cible d’un commentaire :** « exactement une cible » n’est pas une contrainte de la base : seul le service, qui n’en écrit qu’une, la tient (`Comment`, `services/core/comments.ts`).
- **Cible d’un lien de fiche et d’une liste à cocher :** une seule parmi routine, évènement et tâche, vérifiée par le service (`SheetLink`, `Checklist`, `services/shopping/sheets.ts`).
- **Document d’un règlement :** facture ou document importé, l’un des deux, vérifié par le schéma partagé seulement (`treasuryAllocationSchema`, `packages/shared/src/accounting/treasury.ts` ; `TreasuryAllocation`).
- **Paire d’un lien symétrique :** « relative à » rangé une fois, la plus petite d’abord (`orderedPair`, `services/core/relations.ts`), sans contrainte de la base (`TaskRelation`, `RoutineRelation`).
- **Libellé unique d’un calendrier :** vérifié par le service, sans index (`assertLabelFree`, `services/calendar/calendars.ts`).
- **Libellé unique d’un lieu de premier niveau :** `@@unique([workspaceId, parentId, label])` ne le tient pas (`parentId` nul), vérifié par le service (`services/core/geo.ts`).

## Mots du domaine

Un même concept nommé de deux façons ([Glossaire](glossary.md)).

- **« événement » :** l’interface et l’API disent « évènement » ; 35 « événement » restent dans 12 pages de la documentation (`docs/shared/activities/calendar.md`, `docs/shared/activities/tasks.md`, `docs/shared/cross-cutting/core.md`, `docs/shared/cross-cutting/dates.md`, `docs/shared/cross-cutting/tables.md`, `docs/shared/supplies/shopping.md`, `docs/business-rules/cross-cutting/people.md`, `docs/business-rules/cross-cutting/dates.md`, `docs/business-rules/cross-cutting/files-and-attachments.md`, `docs/business-rules/resources/mail.md`, `docs/features/finances/treasury.md`, `docs/web/components/data-table.md`).
- **« agenda » pour un calendrier :** l’interface dit « Calendrier » pour `Calendar` (« Agenda » est la page) ; la documentation dit parfois « agenda » pour lui (`docs/business-rules/cross-cutting/workspaces.md`, `docs/business-rules/activities/alarms.md`, `docs/shared/activities/calendar.md`).
- **« récurrent » / « répété » pour un évènement :** « Évènement récurrent » (`features/tasks/components/event-cells.tsx`, `components/recurrence/scope-title.ts`, `features/calendar/hooks/use-event-form.tsx`) mais « Répété » (`features/calendar/components/EventForm.tsx`) ; la documentation dit « répétition ». (« Récurrente » de la trésorerie, `features/treasury/lib/treasury-columns.ts`, est l’origine « facture récurrente » : pas un écart.)
- **Routine faite :** « Cocher comme faite » (`features/routines/components/RoutineTick.tsx`) et « Marquer comme faite » (`features/alarms/lib/ring-routines.tsx`, `components/data-table/table/data-table.ts`).
- **« Pour » / « Bénéficiaires » :** la documentation dit « Pour » pour les produits, éléments et articles (`docs/business-rules/cross-cutting/people.md`), l’interface « Bénéficiaires » ; l’export des achats dit encore « Pour » (`features/shopping/lib/export.ts`).
- **« Équipe » / « Foyer » écrits à la main :** la variante PRO / PERSO n’est pas donnée par une fonction commune (`features/tasks/components/ContributorLinkField.tsx`, `features/treasury/components/TeamPanel.tsx`, `features/projects/pages/SettingsPage.tsx`).
- **Personne d’une ligne de trésorerie :** le mot est « Bénéficiaire » (colonne de `features/treasury/components/EntryLinesTable.tsx`) ; l’aide « Répartissez-le par membre… » (`EntryLinesTable.tsx`, `EntryForm.tsx`) est à renommer.
- **« article » pour un élément :** la documentation dit « article » pour un élément d’achats ou de fiche (`docs/business-rules/cross-cutting/people.md`, `archiving.md`, `docs/shared/supplies/shopping.md`) ; l’interface dit « élément » et réserve « article » au stock et au catalogue.
- **« courses » / « achats » :** l’interface dit « Liste d’achats » ; la documentation dit aussi « liste de courses », « catégories de courses », « unités de courses » (`docs/business-rules/cross-cutting/naming.md`, `ordering.md`, `people.md`, `workspaces-and-access.md`).
- **« liste type » au lieu de « Référence » :** le mot retenu est « Référence » (`features/shopping/components/BaseLists.tsx`) ; le message « La liste type est requise. » (`packages/shared/src/shopping/shopping.ts`) est à renommer, comme « Références (listes types) » de la documentation (`docs/features/supplies/shopping.md`, `docs/business-rules/supplies/shopping.md`).
- **« diagramme » au lieu de « graphique » :** le mot retenu est « graphique » ; l’interface des tableaux de bord est à renommer (« diagramme » dans `features/dashboards/components/ChartEditor.tsx`, `DashboardBoard.tsx`, `DatasetsEditor.tsx`), comme le titre « Diagrammes » de [Tableaux de bord](business-rules/resources/dashboards.md).
- **« Nom » pour un libellé :** une automatisation (`features/tasks/hooks/use-task-automation-items.tsx`), un minuteur et un minuteur enregistré (`features/countdowns/components/CountdownForm.tsx`, `hooks/use-saved-countdowns.tsx`), un dossier de mails (`features/mail/components/MailFolders.tsx`) ; [Nommage](business-rules/cross-cutting/naming.md#libellé-ou-nom) réserve « Nom » aux personnes.
- **« Inventaire » pour un comptage :** « Inventaire » est la page du stock (`app/pages.ts`) et « Compter » l’action ; l’interface d’un comptage (`StockCount`) est à renommer : « Faire l’inventaire » (`features/stock/components/StockTable.tsx`), onglet « Inventaires » (`features/stock/pages/StockPage.tsx`).
- **« Réglages » / « Paramètres » :** l’interface dit « Paramètres », sauf « Réglages » de la liaison GitHub (`features/github/components/ProjectGithubPanel.tsx`) ; la documentation dit aussi « Réglages de l’agenda » (`docs/features/cross-cutting/settings.md`).
- **`timer` dans le code :** nomme le chrono (`startTimer`, `useRunningTimers`, `features/time`), mais le schéma appelle aussi le minuteur « timer » (`Countdown`, `SavedCountdown`, `apps/api/prisma/schema.prisma`).
- **`schedule` / `slot` dans le code :** un créneau s’appelle `WorkSchedule`, `schedule` ou `slot` selon les fichiers, et `slot` nomme aussi une occurrence d’un créneau et le moment d’une routine (`RoutineCheck.slot`) (`packages/shared/src/calendar/slot-conditions.ts`, `work-schedules.ts`).
- **« échéancier » :** absent de l’interface (« Factures récurrentes »), employé par la documentation pour les factures récurrentes et pour le plan de facturation d’un devis (`BILLING_SCHEDULE_PRESETS`, `docs/shared/finances/accounting.md`).
- **Type de créneau :** « Type de créneau » (`features/calendar/components/WorkSchedulesManager.tsx`) et « type de créneaux » (`features/calendar/hooks/use-schedule-conversion.tsx`).
- **« Compte mail » / « Boîte mail » :** l’interface dit « Boîte mail » (`features/mail/components/MailAccountsManager.tsx`), [Nommage](business-rules/cross-cutting/naming.md) « Compte mail ».
- **Moyen de paiement :** « Mode de règlement » d’un document comptable (`paymentMethods`, `features/accounting/components/DocumentEditor.tsx`) et « Moyen de paiement » de la trésorerie (`TreasuryPaymentMethod`) : deux notions proches, deux mots.
- **« participants » :** la documentation des personnes dit « participants » pour les assignés d’un évènement (`docs/business-rules/cross-cutting/people.md`), l’interface « Assignés ».

## Sens des dépendances

Écarts au sens des dépendances ([Architecture](architecture.md#sens-des-dépendances)).

- **Brique commune qui lit une feature :** `lib/query-client.ts` importe `features/auth/api` (exception déclarée dans `apps/web/eslint.config.js`).
- **Brique commune qui lit une feature :** `lib/week.ts` importe `features/workspaces/api` (exception déclarée).
- **Brique commune qui lit une feature :** `components/people/people-options.ts` importe `features/workspaces/api` (exception déclarée).
- **Brique commune qui lit une feature :** `components/markdown/MarkdownRenderer.tsx` importe `features/files/components/FileLink` (exception déclarée).
- **Brique commune qui lit `app/` :** `components/feedback/PageMessage.tsx` importe `app/pages` ; la règle n’est donc pas ajoutée à eslint.
- **Page importée par une autre feature :** `features/projects/pages/ProjectPage.tsx` importe `RoutinesPanel` de `features/routines/pages/RoutinesPage` et `ListsPanel` de `features/shopping/pages/ShoppingPage` ; la règle n’est donc pas ajoutée à eslint.
- **Briques communes rangées dans `app/` :** `app/layout/PageSettings`, `page-add` et `page-settings` servent à une douzaine de features, au lieu d’être dans `components/`.
- **Hooks et appels de l’API communs dans `lib/` :** `use-async-action`, `use-color-swatches`, `use-is-phone`, `use-item-keys`, `use-now`, et des hooks dans `fill-height.ts`, `archive.tsx`, `search-params.ts`, `live-value.ts`, `form.ts`, `mutation.ts` (hooks) et `api-fetch`, `graphql-client`, `query-client`, `query-keys`, `mutation` (appels de l’API) sont dans `apps/web/src/lib/`, sans dossiers `src/hooks/` ni `src/api/`.
- **`services/core` qui dépend d’un domaine :** `services/core/occurrence-rows.ts` importe `services/tasks/time-entries` ; la règle n’est donc pas ajoutée à eslint.
- **`services/core` qui dépend d’un domaine :** `services/core/pdf-report.ts` importe `services/workspaces/current-workspace`.
- **Composant rangé dans `pages/` :** `features/auth/pages/AuthLayout.tsx` n’est pas une page ; les pages de connexion l’importent (`LoginPage.tsx`, `ResetPasswordPage.tsx`, `ForgotPasswordPage.tsx`…).
- **Styles d’une page importés hors d’elle :** `CalendarPage.module.css` par `features/calendar/components/TypicalWeeksPanel.tsx` et `features/calendar/lib/calendar-events.ts` ; `MailPage.module.css` par `features/mail/components/MailListItem.tsx`, `MailListPane.tsx` et `ProjectMailsPanel.tsx`.
- **Écriture en base hors des services :** `cli/create-user.ts` (`prisma.user.create`) et `auth/session.ts` (sessions) ; la règle `NO_WRITE_OUTSIDE_SERVICES` ne couvre donc pas encore `src/cli/` ni `src/auth/`.
