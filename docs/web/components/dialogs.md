# Dialogues et boutons de formulaire

Briques des confirmations destructives, des boutons de bas de formulaire, de l'aperçu en lecture d'un élément et du formulaire de libellé seul. Source : `apps/web/src/components/dialogs/`. Les modales elles-mêmes s'ouvrent par `openModal` et les formulaires par `openFormPanel` (voir [Panneaux](panels.md)).

Règle UX : un formulaire s'ouvre dans le panneau latéral ; une modale ne sert qu'aux confirmations, sauf le sous-formulaire d'un champ ouvert depuis le panneau (répétition, exceptions, horaires) et l'aperçu en lecture d'un élément de l'agenda (`ItemPreview`, « Modifier » ferme la modale et ouvre le panneau) (voir [Conventions](../app.md#conventions)). Dans toute modale et tout panneau (le panneau latéral, la barre des paramètres d'une page), les boutons d'un formulaire sont dans son pied, toujours visible : le contenu défile au-dessus.

## `DialogFooter.tsx`, `in-dialog.ts`

- `InDialogContext` (`in-dialog.ts`) : vrai dans une modale ou un panneau qui défile ; donné par `openModal`, `RepetitionModal`, `SidePanel` (le panneau latéral) et `PageSettings` (la barre des paramètres d'une page).
- `DialogFooter({ children })` : pied d'une modale ou d'un panneau, collé en bas pendant que le contenu défile (`DialogFooter.module.css`, fond de la page, au-dessus du contenu qui passe dessous ; `z-index` 10 : au-dessus de ce qui colle dans le contenu, 3 à 5, sous les listes ouvertes sans portail, 300, et la poignée du panneau, 1001 ; un champ atteint au clavier défile au-dessus de lui : sa hauteur réelle publiée sur ce qui défile au-dessus de lui, `--onoko-dialog-footer-room`, interne `scrollingParent`) ; hors d'eux (une édition sur place dans une page), les boutons tels quels. Son espace au-dessus est l'écart de sa `Stack` (`--stack-gap`, quel qu'il soit), son espace dessous la marge de la modale ou du panneau (`--mb-padding`, sinon `md` : celle de la barre des paramètres) : il est le dernier enfant direct de la `Stack` du formulaire, sinon il ne colle qu'à l'intérieur de son parent. Utilisé par `FormActions` et `DestructiveActions` (donc par toutes les modales et tous les formulaires des panneaux), et par la question « Fermer le mail » (trois boutons à elle).

Gardes eslint (`apps/web/eslint.config.js`) :

- une ligne de boutons écrite à la main (`Group justify="flex-end"`) dans l'appel d'`openModal` ou d'`answerInModal`, ou dans un `Modal`, hors d'un `DialogFooter` ;
- un `Group justify="flex-end"` qui a un `ActionButton`, un `Button` ou une `IconAction` pour enfant direct, partout hors d'un `DialogFooter` (« Utiliser FormActions ») ; trois exceptions écrites, avec leur raison : le bouton « Commenter » sous l'éditeur d'un fil (`CommentThread`), « Arrêter tout » sous les chronos en cours (`TimerWidget`) et la barre des mails sélectionnés (`MailSelectionBar`, `MailOrganizeActions.tsx`) ;
- `FormActions` (sauf `size="xs"`, une édition sur place) enfant direct d'autre chose qu'une `Stack` ou un `form` (un `Group`, une grille…), d'un fragment ou d'une liste (`.map`), y compris derrière une condition (`{cond && <FormActions />}`) ;
- un élément après `FormActions` (même parent), y compris derrière une condition, des deux côtés.

Tests : `apps/web/test/dialog-footer.test.ts` (pied collé dans une modale ou un panneau, pas hors d'eux ni en `xs` ; ordre `danger`, `secondary`, « Annuler », action ; réponses de `ChoiceList` dans le pied, au-dessus d'« Annuler », dans un groupe nommé par la question ; focus sur « Annuler » avec une réponse qui supprime, sinon sur aucune).

Ces gardes voient ce qui est écrit dans un même composant : un pied rendu par un composant à soi (`PanelFoot` de l'agenda) n'est vu que par ses propres lignes.

## `confirm-destructive.tsx`

### `confirmDestructive(options)`

Demande la confirmation d'une action destructive : la modale de toutes (~40 fichiers). Ouvre une modale (`openModal`) avec les risques (`DestructiveRisks`, suivis de « Cette action est irréversible. », ajoutée par lui dans toutes les confirmations destructives) puis les boutons `DestructiveActions` (confirmation rouge d'abord, « Annuler » ensuite, en bas à droite).

Exception : « Annuler » un minuteur ne demande rien (rien de durable n'est perdu, il se relance en deux gestes ; `CountdownControls`).

Options :

- `title` : titre (« Supprimer le budget ») ;
- `risks` : ce que l'action fait et ce qui est perdu ;
- `confirmLabel` (défaut « Supprimer »), `confirmIcon` (défaut corbeille) ;
- `onConfirm` : l'action, une fois confirmée ;
- `run` : l'action en promesse (`mutateAsync`) ; son échec va dans un toast d'erreur (`onMutationError`) ;
- `done` : message de succès de `run` (« Alarme supprimée. »), sinon pas de toast ;
- `onCancel` : ce qui suit un refus (« Annuler », Échap, clic à côté), par exemple pour une confirmation attendue en promesse (`withLossConfirmation`) ;
- `reversible` : l'action inverse la défait (une conversion entre créneau et éphéméride) : « Cette action est irréversible. » n'est pas ajoutée.

`confirmedDestructive(options)` : la même modale attendue en promesse (`title`, `risks`, `confirmLabel`, `confirmIcon`) : résolue une fois confirmée, refusée par `ActionDeclined` (silencieux dans les toasts d'erreur). Utilisée par `withLossConfirmation` et la catégorie d'un statut de tâche (`useTaskStatusItems`).

La modale se ferme avant l'action. eslint interdit d'écrire « irréversible » ailleurs et d'appeler `notifySuccess` dans `onConfirm` (utiliser `run` + `done`).

## `DestructiveActions.tsx`

- `DestructiveActions` : boutons de tout dialogue destructif, en bas à droite : confirmation (rouge plein) puis « Annuler » (`secondary`, `data-autofocus` : le focus à l’ouverture, sauf un champ du dialogue marqué `data-autofocus` avant lui ; activée plus tard, la confirmation ne le prend pas) ; dans le pied de la modale (`DialogFooter`). Props : `onConfirm`, `onCancel`, `loading`, `confirmLabel` (défaut « Supprimer »), `confirmIcon`, `disabled` (la confirmation attend un choix du dialogue, un champ encore vide, ou ce qu’il charge). Testé par `apps/web/test/render/destructive-focus.test.tsx`. Utilisé par `confirmDestructive` et par les dialogues destructifs à options (agenda, tâches, projets, mouvements mis dans une répartition ou groupés).
- `DeleteButton` : bouton « Supprimer » d'un formulaire (corbeille, rouge plein), à placer dans la zone `danger` de `FormActions` ; la suppression passe par `confirmDestructive`. Props : `onClick`, `loading`, `children` (défaut « Supprimer »).
- `DestructiveRisks({ children, reversible? })` : texte des risques suivi de « Cette action est irréversible. » (constante interne `IRREVERSIBLE`, le seul endroit où la phrase est écrite), sauf `reversible`.
- `RiskList({ heading, items })` : une liste dans les risques d’un dialogue destructif (ce qui est perdu, ce qui reste), après son titre (« Elle perd : »), une ligne par élément ; rien sans élément. Utilisé par `conversionDialog` (routines) et `DeleteDialogs` (projets).
- `CascadeChoice` : choix, lors d'une suppression, pour ce qui dépend de l'élément (sous-tâches, sous-projets) : garder (`'detach'`, libellé `keepLabel`) ou « Les supprimer aussi, définitivement » (`'delete'`, en rouge). Props : `label`, `keepLabel`, `value`, `onChange`. Utilisé par les tâches et les projets.

## `FormActions.tsx`

### `FormActions`

Boutons de tout formulaire et dialogue, en bas à droite : « Annuler » (`secondary`) puis l'action (`primary`, soumet le formulaire) ; à gauche, à part, les actions sur l'élément (`danger`) puis les autres actions (`secondary`). Dans une modale ou un panneau, dans son pied, toujours visible (`DialogFooter`), sauf en taille `xs` (édition en place) : le dernier enfant direct de la `Stack` du formulaire, rien après lui (gardes eslint ci-dessus). ~65 fichiers. Props :

- `submitLabel` (défaut « Enregistrer » ; `null` : pas de bouton de soumission, dialogue seulement fermé) ;
- `submitIcon` : défaut selon le libellé (fonction interne `defaultSubmitIcon`) : disquette pour « Enregistrer… », « + » pour « Créer… » / « Ajouter… », crayon pour « Renommer », flèches pour « Déplacer » / « Transférer », téléchargement pour « Télécharger… », coche sinon ;
- `onCancel` (sans lui, pas d'« Annuler »), `cancelLabel` (défaut « Annuler » ; « Fermer » pour un panneau qui n'a rien à abandonner), `cancelIcon` (défaut croix) ;
- `loading`, `disabled` ; `submitHint` : infobulle du bouton de soumission, montrée même désactivé (pourquoi il l'est : « Importer » d'un tableau de tâches, `TaskImport`) ;
- `onSubmit` : lance une action au lieu de soumettre (bouton `type="button"`) ;
- `autoFocus` : le bouton de soumission prend le focus à l'ouverture ;
- `size` : boutons plus petits pour une édition en place (`xs` : espacement réduit, pas de pied) ; un formulaire dans un popover (même ouvert d'un panneau) n'a pas de pied non plus : `InDialogContext` à faux autour de lui (`DoneAtForm`) ;
- `danger` : actions sur l'élément, à gauche, à part (« Supprimer » avec `DeleteButton` d'abord, « Annuler l'occurrence ») ;
- `secondary` : autres actions, qui ne détruisent rien, à gauche après `danger` (« Tester la connexion », « Joindre des fichiers », « Programmer », « Ouvrir la routine », le menu « … » d'un créneau) : un appelant ne met jamais `FormActions` dans un `Group` à côté d'autres boutons ;
- `focusCancel` : « Annuler » prend le focus à l'ouverture (`data-autofocus`), pour une question dont une réponse supprime (`ChoiceList`) ;
- `above` : actions au-dessus de la ligne de boutons, dans le même pied (les réponses d'une question, l'une sous l'autre : `ChoiceList`).

Les dialogues destructifs ont leurs propres boutons, dans l'ordre inverse (`DestructiveActions`).

## `ItemPreview.tsx`, `item-preview.ts`

Aperçu en lecture d'un élément, dans une modale (`openModal`) : la seule modale qui n'est ni une confirmation ni un sous-formulaire. Une valeur vide ne s'affiche pas (pas de « — ») ; un groupe sans valeur non plus.

- `PreviewLine` (interface) : une ligne : `label` (nom du champ ; `null` : les valeurs le disent seules, un oui / non par le nom de sa valeur, « Occupé(e) » / « Libre », ou le jour d'un élément), `values` (l'une sous l'autre), `links` (liens de l'élément, `ItemLinks`), `yesNo` (un oui / non : `value`, `labels`, `icons` ; son carré de lecture `YesNoIcon` devant le nom de sa valeur), `content` (ce que dessine un composant de lecture : documents, listes, listes d'achats ; donné seulement quand il a quelque chose).
- `PreviewGroup` (interface) : `title` (titre du groupe de son formulaire, `PANEL_GROUPS` ; `null` : lignes de l'en-tête, son projet, son jour et ses heures), `lines`.
- `previewLine(label, values)` : une ligne, ses valeurs vides retirées.
- `shownPreviewGroups(groups)` : ce que l'aperçu montre : les lignes qui ont une valeur (ou un lien, ou un contenu), les groupes qui ont une ligne.
- `withLines(groups, title, lines)` : les lignes ajoutées à la fin d'un groupe (le groupe ajouté s'il manque ; rien sans ligne).
- `commentsShown(comments)` : l'aperçu ne montre les commentaires que s'il y en a (aucun : pas de section).
- `ItemPreview({ status?, badges?, groups, description?, targets, comments?, actions })` : le bouton d'état (`status`) et les mentions (`badges`, une liste dont les valeurs vides sont retirées : « Annulé », « Reporté », « Archivé », « Lecture seule »… ; sans l'un ni l'autre, pas de ligne), les lignes de l'en-tête, la description (`MarkdownView`, rien si elle est vide), chaque groupe titré (`PanelGroup`, non réductible : tout est visible), une ligne par champ (son nom à gauche, ses valeurs l'une sous l'autre à droite, `ItemPreview.module.css`), les commentaires sous leur titre (`comments` : `{ title, thread }`, le fil en lecture seule donné par l'appelant, seulement quand il y en a), puis le pied (`actions`, `FormActions` : « Fermer » puis « Modifier »). Le titre de la modale nomme l'élément. Chaque sorte d'élément donne ses lignes. Utilisé par `CalendarItemPreview` (agenda).

## `ask-choice.tsx`, `ChoiceList.tsx`

Question qui n'est pas la confirmation d'une action destructive, posée dans une modale (`openModal`) et attendue en promesse.

- `Choice<T>` (interface) : une réponse : `value`, `label`, `icon`, `danger` (rouge).
- `ChoiceList({ question, choices, onAnswer })` (`ChoiceList.tsx`) : la question, puis, dans le pied toujours visible de la modale, un bouton par réponse (l'un sous l'autre) et « Annuler » en bas à droite (`FormActions` sans bouton de soumission, réponses en `above`, dans un `role="group"` nommé par la question, `aria-labelledby`) ; une réponse `danger` (une suppression) donne le focus à « Annuler » à l'ouverture (`focusCancel`) : Entrée ne supprime rien sans choix ; `onAnswer(null)` pour « Annuler ». Utilisé par `ScopeChoices` (agenda) et `askChoice`.
- `answerInModal(title, render)` : ouvre la modale et attend la réponse que donne son contenu ; `null` si elle est fermée sans réponse (« Annuler », Échap, clic à côté). Utilisé par `askScope` (agenda) et `askChoice`.
- `askChoice(title, question, choices)` : `ChoiceList` dans `answerInModal`. Utilisé par `askSameDay` (routines : « Garder les deux » / « Fusionner ») et `useCategoryUsageChanges` (catégories : « Retirer des tâches », « Déplacer »).

eslint interdit une promesse écrite à la main autour d'`openModal` (`answerInModal` ou `askChoice`).

## `LabelForm.tsx`

- `LabelFormProps` (interface) : `initial`, `schema` (règle zod du libellé, ex. `requiredText()` ou `mailFolderNameSchema`), `submitLabel` (« Créer », « Renommer »), `onSubmit(label)` (une promesse garde le formulaire ouvert, en attente ; son échec va sous le champ ou en toast), `onDone`, `fieldLabel` (défaut « Libellé » : « Nom » seulement pour une personne), `placeholder`.
- `LabelForm` : formulaire d'un seul libellé (`LabelField`) (créer ou renommer une vue, un tableau de bord, un dossier), validé comme les autres (`useAppForm` : au blur puis à chaque changement), envoyé par `useAsyncAction` ; le libellé est passé par `schema.parse` (donc nettoyé). Champ requis, autofocus.

## `open-label-form.tsx`

`openLabelForm(title, props)` : ouvre `LabelForm` dans le panneau latéral (`openFormPanel`), fermé une fois enregistré ou annulé. Seule façon de renommer : aucun renommage en ligne (titre d'un panneau, d'un graphique, arbre des projets, liste des espaces compris) ; utilisé par les espaces, les tâches, les projets, les mails, les tableaux de bord et les vues de `data-table`.
