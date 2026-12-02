# Répétitions : règles, cas, durées

L'éditeur commun des répétitions (évènements, créneaux, routines, alarmes, trésorerie, facturation) : une règle, ou plusieurs cas avec leur période ; durée de chaque occurrence ; résumé en mots ; synthèse et liste des exceptions. Les exceptions naissent des actions des occurrences (« Annuler », « Supprimer » « Cette occurrence », déplacer, modifier ; `occurrenceEntry`, `OccurrenceButton`, `askOccurrenceDeletion`) ou de leur liste ; sous la répétition, leur synthèse (`ExceptionsSummary`) ouvre leur modale (`PeriodExceptions` sur `ExceptionsList`), où chacune se rétablit ou se change (sa période, sa sorte, son motif), où « Ajouter une exception » en pose une sur une période et où une occurrence supprimée s'ajoute un jour de la règle. Source : `apps/web/src/components/recurrence/`. Le modèle (`Recurrence`, `RepetitionCase`, `Duration`, `ruleValues`, libellés des jours et mois) vient de `@ordo/shared` : voir [Partagé : dates](../../shared/cross-cutting/dates.md) et [Règles : dates](../../business-rules/cross-cutting/dates.md).

## Champ et modale

### `RepetitionField`

Répétition de ce qu'affiche un panneau : son résumé (une ligne par élément décrit ; rien : `emptyText`, « Ne se répète pas » par défaut) et un bouton « Modifier » (`secondary`, `xs`) qui ouvre tous les réglages dans une modale, sur un brouillon appliqué par « Appliquer » et abandonné par « Annuler ». Le même champ pour les créneaux, horaires des tâches (`TaskHoursField`, « N’importe quand » sans horaires) et la cellule « Répétition » d’une prévision (`RecurrenceCell`) ; évènements et routines règlent la leur directement dans leur panneau, alarmes, prévisions et factures récurrentes dans leur formulaire (`RuleRepetition`). Props : `value`, `onChange`, `describe(value)` (lignes), `editor(draft, setDraft)`, `valid(draft)`, `label` (défaut « Répétition »), `description`, `error`, `required`, `editable` (défaut vrai), `emptyText`, `exceptions(value)` (ses exceptions en mots, `ExceptionLine[]` : leur synthèse `ExceptionsSummary` sous le résumé, dont « Modifier les exceptions » ouvre la même modale, défilée jusqu’à ses exceptions ; rien sans exception), `onEditExceptions` (« Modifier les exceptions » ouvre plutôt leur modale à elles, `openRuleExceptions` : la cellule d’une prévision). Deux boutons seulement : « Modifier » (la modale en haut) et « Modifier les exceptions ».

### `RepetitionModal`

Modale (`Modal` taille `xl`) des réglages de répétition sur un brouillon : `header` facultatif, l'éditeur, `FormActions` « Appliquer » (désactivé si `valid` refuse) / « Annuler ». Props : `opened`, `onClose`, `title`, `draft`, `setDraft`, `editor`, `valid`, `onApply`, `header`, `exceptionsFirst` (ouverte par « Modifier les exceptions » : `ExceptionsFocusContext`, sa liste d’exceptions défile jusqu’à elle). Utilisée par `RepetitionField` et par une cellule de tableau des routines. Son contenu (interne `DraftSettings`) est aussi celui d'`openRepetitionModal`.

### `OpenedDraft` et `openRepetitionModal` (`open-repetition-modal.tsx`)

- `openRepetitionModal({ title, value, editor, valid?, onApply })` : ouvre une modale de répétition (`openModal`, taille `xl`, sous-formulaire d'un champ) sur un brouillon de `value`, « Appliquer » / « Annuler » dans son pied toujours visible (`DialogFooter`). Utilisé par les exceptions d'un évènement (`EventRepetition`, contenu `PeriodExceptions` avec ses occurrences supprimées, annulées ou modifiées seules) et d'une seule règle (`openRuleExceptions`).
- `OpenedDraft({ value, editor, valid?, onApply, onClose })` (`RepetitionField.tsx`) : son contenu, avec son propre brouillon.

### `RuleRepetition`

Répétition d'une seule règle, sans horaires, directement dans un formulaire (pas de modale), la même pour une alarme, une prévision et une facture récurrente : la règle (`RuleEditor`), puis la synthèse de ses exceptions dessous (`ExceptionsSummary`, « Aucune exception » sans exception), dont « Modifier les exceptions » ouvre leur modale (`openExceptions`, avec ce que l'élément propose : `openAlarmExceptions`, `openForecastExceptions`, `openRecurringExceptions`, sur `openRuleExceptions`) ; appliquées, elles sont données (`onChange`) puis enregistrées (`onCommit`). Props : `rule`, `onChange`, `onCommit?` (après un choix, un nombre quitté ou les exceptions appliquées : un panneau enregistré champ par champ enregistre alors), `start`, `weekly`, `allowNone`, `openExceptions(rule, onApply)`. Garde eslint : un import de `recurrence/RuleField` (une règle dans une modale à elle) est refusé.

### `openRuleExceptions` (`open-rule-exceptions.tsx`)

- `openRuleExceptions({ rule, start, onApply, opened?, kinds?, changeFields? })` : la modale des exceptions d'une seule règle (`openRepetitionModal`, « Exceptions de la répétition », contenu `RuleExceptions`) : les sortes proposées (`kinds`, défaut : les trois), ce que change une modifiée dans sa carte (`changeFields`) ; « Appliquer » refusé tant que deux exceptions partagent un jour (`exceptionOverlapError`), les modifiées qui ne changent rien (ni jour, ni heure, ni montant) retirées en l'appliquant ; ouverte depuis une occurrence (`opened`, son jour : `OpenedExceptionContext`), la carte de son exception est développée. Utilisée par les alarmes (`openAlarmExceptions`), les prévisions (`openForecastExceptions`) et les factures récurrentes (`openRecurringExceptions`).
- `RuleExceptionsOptions` (interface) : `kinds?`, `changeFields?`. Fonction interne `withoutEmptyChanges`.

## Éditeurs

### `RepetitionEditor`

Tous les réglages d'une répétition, selon ce que l'élément permet. Générique sur le type `T` des horaires d'un cas. Props :

- `mode` / `onModeChange` : `'RULE'` (une règle), `'CASES'` (plusieurs cas) ou un mode propre (`RepetitionModeValue`) ;
- `cases` / `onChange` : les cas (`RepetitionCase<T>` : `start`, son début, `rule`, avec sa fin, `times`) ; un seul en mode règle ;
- `start` : premier jour de ce qui se répète (les rythmes comptent de lui) ;
- `multiple` : cas proposés (routines, créneaux) ;
- `weekly` : jours de semaine et semaines paires / impaires proposés (défaut vrai) ;
- `allowNone` : « Ne se répète pas » proposé (règle seule, défaut vrai) ;
- `durations` : façons de durer plus d'un jour (`DurationUnit[]`) ;
- `times` (`RepetitionTimes<T>`) : éditeur et résumé des horaires d'un cas ;
- `modes` : autres modes (ex. une routine qui suit les créneaux de l'agenda), chacun avec `value`, `label`, `render` ;
- `footer` : réglages sous tous les modes ;
- `endFirst` : ordre des répétitions à horaires (créneaux, éphémérides, horaires des tâches, routines) : « Début » et « Fin » sur une ligne, puis la durée, « Journée entière » et les horaires, la répétition en dernier ; sans : la règle, sa « Fin », la durée, les horaires ;
- `onCommit` : appelé une fois une valeur choisie (fréquence, jour, fin, début, mode, cas ajouté, retiré ou déplacé…) ou un nombre quitté (intervalle, nombre de fois, jour du mois, durée) : un panneau enregistré champ par champ enregistre alors, pas à chaque touche (`EventRepetition`, `RoutineRepetition`) ; il est aussi passé à `times.render`, pour les horaires d’un cas ; `onChange` reste appelé à chaque changement ;
- `caseStart` (`CaseStart<T>` : `needed(item)`, `message`) : « Début » requis des cas qui en ont besoin (horaires d’une tâche), en mode règle aussi : champ obligatoire (« À choisir »), `message` en erreur sous lui, une fois le champ quitté (sortie ou fermeture du calendrier), tant qu’il est vide. Sans : « Début » seulement en mode cas, facultatif ; les rythmes comptent de `start` sans début.

Comportement : choix du mode en `SegmentedControl` (« Une règle », « Plusieurs cas », modes propres) quand il y en a plusieurs ; passer en cas garde la règle comme premier cas ; revenir à une règle garde le premier cas (sans début, sauf un début requis). En mode cas : cartes `CaseCard` réordonnables par glisser-déposer (`SortableArea`), pliables et retirables quand il y en a plusieurs ; texte « Chaque cas a son début, ses jours, sa fin et ses horaires ; un jour pris par plusieurs cas suit le premier (glissez-les pour les réordonner). » ; « Ajouter un cas » (nouveau cas : toutes les semaines depuis le premier jour, déplié). Composant interne `CaseFields` : « Début » (`DateField`, cas seulement ou requis ; facultatif : placeholder « Dès le début », effaçable ; un début avant `start`, jour technique des plus anciens cas, s'affiche vide, sauf avec `caseStart` : horaires d'une tâche), puis la règle comptée depuis lui (sa « Fin » : « Jamais », « À une date », « Après un nombre de fois »), durée, horaires (ou, avec `endFirst` : « Début » + « Fin », durée, horaires, répétition : `RecurrenceEditor` en deux `part`). La durée de chaque cas est passée à sa règle (`duration` de `RecurrenceEditor`) : seules les règles qu'elle permet sont proposées ; la changer passe ses horaires par `times.withDuration`.

- `RepetitionTimes<T>` (interface) : `render(times, onChange, index, rule, onCommit?)` (`onCommit` : celui de l’éditeur, à appeler après un choix, une heure ou un nombre quitté), `describe(times, rule)`, `empty()`, `withDuration?(times, duration)` (horaires une fois la durée changée : la journée entière en semaines ou en mois), `limits?(times, rule)` (limites que les horaires donnent à la règle, sa règle donnée : l'« Ouverture » d'une routine, des horaires sur plusieurs jours), `durationUnits?(times, rule)` (durées proposées à la règle avec ces horaires ; aucune : pas de « Durée »), `ruleWith?(times, rule, before)` (règle une fois les horaires changés), `settled?(times, rule)` (horaires gardés à leur règle, les jours qu'elle ne propose plus retirés, une fois un champ du cas quitté, jamais pendant la frappe : interne `settle` de `RepetitionEditor`, qui lit le dernier état après le changement que donne ce champ en le quittant).
- `CaseStart<T>` (interface) : `needed(item)`, `message`.
- `RepetitionModeValue` (type) : `'RULE' | 'CASES' | string`.

### `RuleEditor`

Éditeur d'une seule règle (alarme, évènement, champ) : `RepetitionEditor` en mode règle sur un cas unique. Props : `rule`, `onChange`, `start`, `weekly`, `allowNone`, `durations`, `footer`, `onCommit`.

### `RecurrenceEditor`

Règle de répétition : fréquence (« Ne se répète pas », « Tous les jours », « Toutes les semaines », « Tous les mois », « Tous les ans »), intervalle « Tous les N jours / semaines / mois / ans » (1 à 999 ; remplacé en semaines paires / impaires par « Toutes les x semaines paires / impaires », `parityInterval`, 1 à 999, quitté pour valider) ; en hebdomadaire : « Toutes les semaines / Semaines paires / Semaines impaires » (`SegmentedControl` ; « Toutes les semaines » vide `parityInterval` ; un autre choix, ou une autre fréquence, vide le décalage de ses semaines laissé par un déplacement, `parityShift`) et puces des jours ; en mensuel / annuel : « Un jour du mois » (1 à 31, ou la case « Le dernier jour du mois » : le 31, 30, 29 ou 28 selon le mois, le champ du numéro masqué ; décochée, le jour de la première date), « Un jour de semaine du mois » (rang + jour : « le 2e mardi » ; en mensuel, suivi de « Toutes les semaines / Semaines paires / Semaines impaires », `weekdayParity` : le rang devient « 1re » à « 3e » ou « dernière » : celui de la première date quand elle est ce jour de semaine, dans une semaine de cette parité, pour qu'elle reste une occurrence ; sinon le rang gardé, un 4e passant au 3e ; de même au retour à « Toutes les semaines ») et, en annuel, « Un jour d'une semaine » (jour + semaine 1 à 53) ; mois en annuel ; « Fin » : « Jamais », « À une date » (« Jusqu'au », pas avant le début), « Après un nombre de fois » (1 à 9999, 10 au départ) ; résumé `describeRecurrence`. Les valeurs de jour et de mois sont pré-remplies depuis le premier jour (`withRuleValues`, `ruleValues`). Changer de fréquence vide `parityInterval` hors hebdomadaire et `weekdayParity` hors mensuel ; quitter « Un jour de semaine du mois » vide `weekdayParity`. Internes `parityOptions`, `parityOf`. Avec `duration` (durée de chaque occurrence), seules les règles qu'elle permet sont proposées (`repetitionLimits` : la suivante commence après la fin de la précédente ; fréquences filtrées, minimum de « Tous les N » (borné à 1–999), puces des jours masquées en semaines ou en mois sauf pour corriger une règle qui en a plusieurs ; le choix pair / impair reste) ; une règle enregistrée avant qui en sort n'est jamais changée : son erreur (`repetitionLimitError`) s'affiche sous son champ (fréquence, intervalle, jours) une fois un champ quitté. `limits` : d'autres limites, jointes à celles de la durée (`stricterLimits`). `part` : `'all'` (défaut), `'rule'` (sans sa « Fin »), `'end'` (sa « Fin » seule). Props : `value`, `onChange`, `start`, `withinPortal` (listes dans une popover), `weekly`, `allowNone`, `frequencyLocked` (fréquence en lecture seule), `onCommit` (après un choix, ou un nombre quitté), `duration`, `limits`, `part`.

### `MovedRuleForm`

Formulaire de la nouvelle règle d'une répétition le dernier jour du mois déplacée à un autre jour (« Celle-ci et les suivantes », « Toutes ») : texte « Cette répétition tombe le dernier jour du mois, et tous les mois n’ont pas le même nombre de jours : choisissez la règle de la série déplacée. », `RecurrenceEditor` prérempli avec la règle proposée (sans « Ne se répète pas », fréquence affichée sans pouvoir la changer : `frequencyLocked`), erreur de la règle sous l'éditeur (`recurrenceSchema`), « Annuler » et « Déplacer ». Props : `initial`, `start`, `onSubmit`, `onCancel`.

### Nouvelle règle d'un déplacement (`ask-moved-rule.tsx`)

- `askMovedRule(proposal, start)` : ouvre `MovedRuleForm` dans le panneau de droite, « Nouvelle règle de la répétition » (par-dessus le panneau déjà ouvert), et attend la règle choisie ; `null` si abandonné (« Annuler », panneau fermé).
- `withMovedRuleChoice(run)` : lance un déplacement sans nouvelle règle (`run(null)`) ; refusé faute d'elle — par l'API (`RULE_CHOICE_REQUIRED`, extension `movedRule` : `{ rule, start }`) ou par un calcul partagé lancé dans l'app (`RuleChoiceRequired`) —, demande la règle (`askMovedRule`) puis relance avec elle ; abandonné : `ActionDeclined` (silencieux, l'appelant remet en place). Autres refus transmis. Utilisé par la modification d'un évènement (`useCalendarEventMutations().update`), le changement d'une occurrence de routine (`useRoutineMutations().changeOccurrence`) et les changements de créneaux depuis l'agenda (`changeSlot`, `SlotEditForm`). Fonction interne `proposedRule`.

### `MonthDayField`

Jour du mois choisi, le même champ partout (répétition `RecurrenceEditor`, durée `DurationFields`, « Ouverture » `OpensOnInput`) : un nombre 1 à 31 (le dernier jour d'un mois plus court), ou la case « Le dernier jour du mois » (`LAST_DAY` : le nombre masqué ; décochée, `fallback`). Props : `value`, `onChange`, `fallback`, `onCommit` (après la case, ou le nombre quitté), `label`, `ariaLabel`, `prefix`, `size`, `w`, `lastLabel` (libellé de la case, défaut « Le dernier jour du mois » ; « Le dernier jour du mois précédent » pour une « Ouverture » mensuelle), `month` (le choix du mois, placé entre le nombre et la case : durée, « Ouverture » annuelle). Garde eslint : un `NumberInput` `max={31}` écrit à la main est refusé (sauf la date de naissance, `BirthDateField`).

### `DurationFields`

Durée de chaque occurrence à partir de son premier jour : « Durée » : « Pendant des jours », « Pendant des semaines (jusqu'au dimanche) », « Pendant des mois (jusqu'à la fin du mois) », « Jusqu'à un jour (du mois, d'un mois) », « Jusqu'à une semaine de l'année », « Jusqu'à la fin d'un mois » ; avec le nombre (1 à 366), le jour (`MonthDayField` : 1 à 31, ou « Le dernier jour du mois » ; décochée : le 1er) et le mois (« du même mois » par défaut), la semaine (1 à 53) ou le mois. Props : `value`, `onChange`, `units` (unités proposées), `withinPortal`, `onCommit` (après un choix, ou un nombre quitté).

### `FoldCard`

Carte d'une liste de réglages qui se plient (cas d'une répétition, exceptions) : titre (toute la ligne cliquable quand elle se plie, `FoldHeading`, coupé sur une ligne plié), actions à droite, réglages dessous (`Collapse`). Props : `title`, `collapsible`, `opened`, `onToggle`, `before` (poignée), `actions`, `cardRef`, `style`, `raised` (déplacée), `children`. Utilisée par `CaseCard` et `ExceptionsList`.

### `CaseCard`

Un cas d'une répétition (`FoldCard`) : « Cas 2 · son résumé », pliable quand il y en a plusieurs, déplaçable par sa poignée (`DragHandle`, `useSortableItem`, pointeur ou clavier : le premier cas qui convient à un jour l'emporte), retirable (« Retirer le cas N »). Props : `index`, `summary`, `collapsible`, `opened`, `onToggle`, `onRemove`, `sortId`, `sortable`, `children`.

## Exceptions

### `ExceptionsSummary`

Synthèse des exceptions d'une répétition, sous elle, la même partout (évènements, créneaux et éphémérides, routines, horaires des tâches, alarmes, trésorerie, facturation) : « Exceptions », une ligne chacune triée par jour (« Le 3 nov. 2026 : supprimée », « Fermeture du 1 au 10 août 2026 : supprimées ») ; plus de 5 : les 4 premières et « + X exceptions » (`FoldHeading` `inline`, `aria-expanded`) qui développe les autres sur place (« Moins d’exceptions » les replie) ; bouton « Modifier les exceptions » (`secondary`, `xs`) qui ouvre leur modale (dans `RepetitionField`, la même que « Modifier », défilée jusqu’aux exceptions). Titre « Exceptions » (`LabeledField`). Rien sans exception, sauf `showEmpty` (« Aucune exception »). Props : `lines`, `onEdit` (aucun : lecture seule), `showEmpty`.

### `useFoldedExceptions` (`use-folded-exceptions.tsx`)

`useFoldedExceptions(lines)` : exceptions pliées de la même façon dans la synthèse et la liste : `sorted` (par jour), `shown` (5, ou les 4 premières), `more` (« + X exceptions » / « Moins d’exceptions », `FoldHeading` `inline`). Constante interne `SHOWN_EXCEPTIONS` (5).

### `ExceptionsList`

Exceptions à modifier dans une modale, la même partout : une carte chacune (`FoldCard`), réduites à l'ouverture sauf celle du jour d'une occurrence qui l'a ouverte (`OpenedExceptionContext`) ; une exception que l’élément prend de son parent et ne change pas a, au lieu de « Rétablir », un bouton qui ouvre le parent (`parent` de `ExceptionEntry` : « Modifier dans la routine parente », `parentExceptionAction`) ; triées par jour, 5 ou les 4 premières et « + X exceptions » (`useFoldedExceptions`), toutes réduites à l'ouverture, celles ajoutées ensuite développées ; les plis repartent de zéro après un retrait ; celles qui ont des réglages (une période d'exception d'un créneau) se développent ; chacune se retire par « Rétablir « son texte » » (`IconAction`, flèche de retour : son occurrence revient comme sa règle la donne). `add` : champ « Supprimer une occurrence » (`DateField`, seuls les jours de la règle se choisissent ; aide `description` de `ExceptionsAdd`, sinon « Un jour de la règle dont l’occurrence n’a pas lieu. »). Dans une modale ouverte par « Modifier les exceptions » (`ExceptionsFocusContext`), elle défile jusqu’à elle (`scrollIntoView`). Props : `entries` (`ExceptionEntry` : une `ExceptionLine` avec `body`, `onRestore`, `restoring`), `add` (`ExceptionsAdd` : `isDay`, `onAdd`, `minDate`, `description`), `footer`, `emptyText` (défaut « Aucune exception. »).

### `PeriodExceptions`

Les exceptions d'une répétition à changer, la même liste pour toutes (alarmes, prévisions, factures récurrentes, créneaux et éphémérides, horaires des tâches, évènements, routines), sur `ExceptionsList` : chacune un jour ou une période, rétablie par « Rétablir » ; ses réglages dans sa carte : « Période » (`PeriodField`, début et fin requis ; l'exception garde sa place dans la liste tant que le champ n'est pas quitté), « Motif » (`ReasonField`), sa sorte parmi celles proposées (`SegmentedControl` « Supprimée(s) » / « Annulée(s) » / « Modifiée(s) », au pluriel sur une période ; une seule sorte : pas de choix) et, modifiée, ce qu'elle change (`changeFields` : autres horaires, autre montant, autre heure) ; une exception déplacée à un autre jour garde son jour (ni « Période » ni sorte). « Ajouter une exception » en pose une, de la première sorte proposée, sur le premier jour sans exception à partir d'aujourd'hui (un jour de la règle quand `add` le dit ; interne `freeDay`, un an au plus) ; « Supprimer une occurrence » (`add`) un jour supprimé. Un jour supprimé seul sans motif (à l'ouverture, ou ajouté par « Supprimer une occurrence ») n'a pas de réglages, sauf s'il porte un refus ; Une exception sur un jour qu'une autre a déjà (les siennes, ou `taken` : celles d'à côté) a son refus sous sa « Période » (`exceptionOverlapError` : « Le 5 août 2026 a déjà une exception : changez-la ou choisissez d’autres jours. »), et la modale qui les applique le refuse aussi ; dans une liste qui n’en garde qu’une par jour ou période (`onePerDays` : celle d’une règle, `RuleExceptions`), les jours exacts d’une autre restent dans son champ avec ce refus, sans être écrits (elle prendrait la place de l’autre ; « Appliquer » garde alors ses jours d’avant). Chaque carte garde sa clé, donnée à son exception et passée à celle qui la remplace (`useItemKeys` de [lib](../lib.md#texte-liens-ensembles-clés)) : changer sa « Période » ne la démonte pas, elle garde son pli. Props : `exceptions`, `onChange`, `text` (en mots, `exceptionInWords`), `kinds`, `changed(exception, changes)` (l'exception une fois sa période, sa sorte ou son motif changés : ses propres champs suivent), `changeFields?`, `onRestore?` (défaut : retirée de la liste), `others?` (d'autres exceptions montrées parmi elles : héritées, rangées ailleurs), `taken?`, `add?`, `header?`, `onePerDays?`. Types `PeriodException`, `PeriodExceptionChange`. Internes `KIND_CHOICES`, `FREE_DAY_SCAN`, `isDeletedDay`.

### `ReasonField`

« Motif » d’une exception (un jour ou une période), le même champ partout (`PeriodExceptions`, cartes des occurrences d’un évènement) : facultatif, 250 caractères, placeholder « Congés, fermeture… », gardé tel que tapé (l’API le coupe de ses espaces). Props : `value`, `onChange(reason)`. Garde eslint : un `TextInput` « Motif » écrit à la main est refusé.

### `RuleExceptions`

Exceptions d'une seule règle dans une modale de répétition (`openRuleExceptions` : alarme, trésorerie, facturation) : `PeriodExceptions` sur les exceptions de la règle (`ruleExceptions`, réécrites par `withExceptions`), en mots `exceptionInWords` avec `ruleChangeDetails`, changées par `changedRuleException`, « Supprimer une occurrence » un jour de la règle lue avec ses exceptions (`ruleDayAdding` : jusqu'à la vraie fin d'une série « N fois » allongée par ses supprimées et annulées), sans exception ce jour-là ; les autres exceptions de l’élément parmi elles (`others`, leurs jours pris). Props : `rule`, `onChange`, `start`, `others?`, `kinds?` (défaut : les trois), `changeFields?(change, onChange)`. Interne `ALL_KINDS`.

### `ExceptionsFocusContext`, `OpenedExceptionContext` (`exceptions-focus.ts`)

- `ExceptionsFocusContext` : vrai dans une modale de répétition ouverte par « Modifier les exceptions » : `ExceptionsList` y défile jusqu’à elle une fois montrée.
- `OpenedExceptionContext` : le jour de l'exception sur laquelle une action d'une occurrence ouvre la modale (« Modifier » d'une alarme, « Annuler » et « Modifier la date » d'une facture récurrente) : sa carte est développée à l'ouverture, son « Motif » et ce qu'elle change visibles ; aucun : toutes réduites.

Garde eslint : une liste d'exceptions écrite à la main dans du JSX (`….exceptions.map(…)`, `….moves.map(…)`) est refusée.

### `exceptions.ts`

- `ExceptionLine` (interface) : `key`, `day` (pour trier), `to?` (une période), `text`.
- `WordedException` (interface), `exceptionInWords(exception, details?)` : une exception en mots, la même dans toutes les listes et synthèses : son motif et ses jours (`periodInWords`), puis sa sorte (`RULE_EXCEPTION_WORDS`, au pluriel sur une période) et ce qu'elle change entre parenthèses : « Le 8 nov. 2026 : supprimée », « Fermeture du 1 au 10 août 2026 : supprimées », « Le 4 nov. 2026 : modifiée (déplacée au ven. 6 nov., à 18:00) ».
- `byExceptionDay(lines)` : triées par jour.
- `parentExceptionAction(item)` : « Modifier dans la routine parente », « Modifier dans la tâche parente » : l’action d’une exception du parent qui lie l’élément, qui ouvre le parent.
- `INHERITED_EXCEPTION_WORDS`, `inheritedExceptionLine(line)` : une exception qu’un élément prend de son parent (sous-routine, sous-tâche) en ligne de sa liste : lecture seule (sans « Rétablir »), son texte suivi de « (exception héritée) », sa clé à part des siennes.
- `skippedLines(rules, prefix?)` : occurrences supprimées de règles (une règle, ou celles des cas), en mots (`exceptionInWords`), avec l'indice de leur règle ; une période en une ligne (« Congés du 3 au 12 nov. 2026 : supprimées »).
- `periodInWords(from, to)` : une période en mots, l’année (et le mois) dits une fois, la même partout : « le 8 nov. 2026 », « du 1 au 10 août 2026 », « du 28 oct. au 3 nov. 2026 », « du 28 déc. 2026 au 3 janv. 2027 » (périodes d'exceptions des règles et des créneaux, `scheduleExceptionText` ; dates d’un sprint, `SprintsPanel`). Garde eslint : un « du … au … » écrit à la main (le texte finissant par « du » ou « Du » devant le premier terme) dont le premier terme est un `fmt.day…` ou un appel `day…` est refusé.
- `withSkipped(rule, day)` : règle avec l’occurrence supprimée de ce jour, à la place de ce qu'il avait (`withSkippedDays`). Sans elle, ou sans une autre exception : `withoutException` (`@ordo/shared`).
- `ruleChangeDetails(change)` : ce que change une exception « modifiée » d'une règle : « déplacée au ven. 6 nov. », « à 18:00 », « 120,00 € » (aucun : « modifiée » seule).
- `ruleExceptionLines(rule)` : exceptions d’une règle en mots (`exceptionInWords`, `ruleChangeDetails`), toutes sortes, un jour ou une période chacune. Utilisé par `RuleRepetition` et la cellule « Répétition » d’une prévision.
- `changedRuleException(exception, changes)` : exception d'une règle une fois sa période, sa sorte ou son motif changés dans sa carte : supprimée ou annulée sans ce que change une modifiée, une période jamais déplacée (`RuleExceptions`, routines).
- `cancelledTitle(label, cancelled, reason)` : nom d'une occurrence annulée avec le motif de son exception, tel que l'agenda le montre (barré) : « Cours de piano · Fermeture » ; son nom seul sinon.
- `withSkippedOn(rules, day)` : règles (chacune avec son premier jour) avec une occurrence supprimée ce jour-là, donnée à chaque règle qui a ce jour (plusieurs cas un même jour : supprimée pour tous) ; les autres inchangées.
- `rulesDayAdding(rules, onChange, minDate)` : ajout d'une occurrence supprimée à des règles (`ExceptionsAdd` : un jour de l'une d'elles, `occurrenceDates` ; `withSkippedOn`).
- `ruleDayAdding(rule, start, onChange)` : ajout d'une occurrence supprimée à une règle seule (ses jours seulement, depuis son premier jour). Utilisé par `RuleExceptions` et les routines à une règle.
- `casesDayAdding(cases, start, onChange, minDate?)` : ajout d'une occurrence supprimée à des cas : un jour d'un des cas (chacun compté depuis son « Début », sinon `start`), donnée à tous les cas qui ont ce jour ; aide « Un jour d’un des cas : son occurrence est supprimée, pour tous les cas qui y tombent. ». Utilisé par `hoursDayAdding` (créneaux, éphémérides et horaires des tâches : ses jours proposés seulement, hors de leurs exceptions, l’exception écrite à côté des cas) et les routines à plusieurs cas. Fonction interne `isRuleDay`, constante interne `CASES_ADD_DESCRIPTION`.

## Portée d'un changement (`ScopeChoices.tsx`, `ask-scope.tsx`, `scope-title.ts`)

La même question partout où il y a une répétition (évènements, routines, créneaux, éphémérides, alarmes, prévisions, factures récurrentes) : « Cette occurrence », « Celle-ci et les suivantes » (jamais sur la première occurrence affichée ni sur la dernière : `allowFollowing` faux, `hasOccurrenceBefore`, `hasOccurrenceAfter`), « Toutes les occurrences ».

- `ScopeQuestion` (interface) : `action` (`update`, `delete`, `cancel`, `restore`), `allowThis`, `allowFollowing`, `allowAll`, `title`, `note` (ce que la modification emporte aussi, après la question).
- `ScopeChoices({ …question, onAnswer })` : texte et boutons (icônes de `OCCURRENCE_ACTIONS` ; rouges pour une suppression), « Annuler », par `ChoiceList` ([Dialogues](dialogs.md#ask-choicetsx-choicelisttsx)).
- `askScope(question)` : ouvre `ScopeChoices` dans une modale (`answerInModal`, au-dessus du panneau), résout la portée (`EventScope` de `@ordo/shared`) ou `null` (fermée). Utilisé par l’agenda (`CalendarPage`, `useEventForm`, `useEventMenu`, `calendar-edits`), `event-cells` (tâches), « Modifier » d’une occurrence d’alarme et `askOccurrenceDeletion`.
- `askOccurrenceDeletion({ rule, start, date, title, label, save, removeAll })` (`ask-occurrence-deletion.ts`, interface `RuleOccurrenceDeletion`) : « Supprimer » depuis une occurrence d’un élément répété par une seule règle (alarme, prévision, facture récurrente) : « Cette occurrence » (une occurrence supprimée, toast « Occurrence du … supprimée. »), « Celle-ci et les suivantes » (`ruleCutBefore` de `@ordo/shared` : la règle s’arrête avant, une occurrence d’avant déplacée à ce jour ou après part avec la suite ; toast « « … » s’arrête avant le …. »), « Toutes les occurrences » (`removeAll` : l’élément lui-même, sa confirmation habituelle ; de même quand rien ne reste avant).
- `scopeTitle(action)` : titre de la question (« Modifier un évènement récurrent », « Supprimer… », « Annuler… », « Rétablir… »). Constante interne `TITLES`.

Garde eslint : « Cette occurrence », « Celle-ci et les suivantes », « Toutes les occurrences » écrits à la main sont refusés.

## Résumés (`describe-recurrence.ts`)

- `describeRecurrence(rule, start, weekdays = true)` : règle en mots : « Toutes les 2 semaines le lundi, le jeudi », « du lundi au vendredi », « Les semaines paires », « Toutes les 2 semaines impaires le lundi », « Tous les mois le 2e mardi », « Le mardi de la 1re semaine paire de chaque mois », « Tous les 2 mois le jeudi de la dernière semaine impaire du mois », « Tous les mois le dernier jour du mois », « Tous les ans le 1er juin », « Tous les ans le dernier jour de février », « … de la semaine 12 », puis « , jusqu'au 20 décembre 2026 », « , 10 fois ». Fonctions internes `nthWeekday`, `weekdayOfParityWeek`, `parityWeeks`, `dayOfRule` (« le 14 », « le dernier jour du mois », « le dernier jour d’avril »).
- `describeDuration(duration)` : « pendant 3 jours », « toute la semaine », « tout le mois », « jusqu'au 20 août », « jusqu’au dernier jour du mois », « jusqu’au dernier jour de février », « jusqu'à la semaine 12 », « jusqu'à fin août » ; vide pour un seul jour.
- `describeCase(item, start, { weekly, times })` : texte d'un cas : début après le premier jour (« À partir du 1 juin »), règle avec sa fin (ou « Ne se répète pas »), durée et horaires, séparés par « · ».

## Plis et clés des cas (`use-case-folds.ts`)

- `useCaseFolds()` : cas dépliés par indice (ajoutés dépliés, les autres pliés) : `isOpen`, `toggle`, `open`, `removed` (les suivants remontent), `moved` (le pli suit le cas déplacé).
- `useCaseKeys(count)` : clés stables des cas pour le glisser-déposer (`case-N`, jamais réutilisées), suivant les ajouts et retraits faits de l'extérieur : `list`, `moved`, `removed`. Fonction interne `sized`.
