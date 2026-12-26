/* eslint-disable no-restricted-syntax -- the messages of the drafts themselves. */
// Messages of the refusals of drafts, given by the API and shown by the web on the buttons it disables (a refusal the
// screen can foresee is a disabled button with its reason, not an error once clicked).

/**
 * Message of the error refusing an active item of a tree (task, routine) under a draft: created, moved or made active
 * there, or put back there by an undo.
 */
export const DRAFT_PARENT_MESSAGE = 'Le parent est un brouillon : rendez-le actif d’abord.';

/** Message of the error refusing to make a draft of a task that is an issue on GitHub (or of its parent). */
export const GITHUB_ISSUE_DRAFT_MESSAGE = 'Une tâche déjà issue GitHub ne repasse pas en brouillon.';

/** Message of the error refusing time spent on a task or a routine that is a draft. */
export const DRAFT_TIME_MESSAGE = 'Brouillon : rendez-le actif pour y enregistrer du temps passé.';

/** Message of the error refusing to make a draft of a task or a routine with time spent on it or on a sub-item. */
export const TIME_SPENT_DRAFT_MESSAGE = 'Du temps passé y est enregistré (ou sur un sous-élément) : il ne passe pas en brouillon.';

/** Message of the error refusing to buy, order or pay a shopping list that is a draft. */
export const DRAFT_SHOPPING_LIST_MESSAGE = 'Liste d’achats en brouillon : rendez-la active pour l’acheter, la commander ou la payer.';

/** Message of the error refusing to make a draft of a shopping list already bought, ordered or paid (even in part). */
export const SHOPPING_LIST_BOUGHT_DRAFT_MESSAGE = 'Liste d’achats déjà achetée, commandée ou payée : elle ne passe pas en brouillon.';

/** Message refusing a list that is a draft added to a shopping list, a checklist or another list, or newly attached to an owner. */
export const DRAFT_LIST_MESSAGE = 'Liste en brouillon : rendez-la active pour l’ajouter.';

/** Message refusing a list that is a draft used on the stock. */
export const DRAFT_LIST_USED_MESSAGE = 'Liste en brouillon : rendez-la active pour l’utiliser.';

/** Message refusing to make a draft of a list contained in another list. */
export const CONTAINED_LIST_DRAFT_MESSAGE = 'Liste contenue dans une autre liste : retirez-la d’abord pour la mettre en brouillon.';

/** Message refusing to pause, archive or make a draft of a recurring invoice with invoices to issue. */
export const ISSUE_DUE_FIRST = 'Émettez ou annulez d’abord les factures à émettre.';

/**
 * Message of the error refusing a forecast that is a draft in a split: grouped, moved or copied into one, taking one,
 * giving or taking lines transferred.
 */
export const DRAFT_MOVED_MESSAGE = 'Prévision en brouillon : rendez-la active pour la mettre dans une répartition.';

/** Message refusing to pay a shopping list or an order with a forecast that is a draft. */
export const DRAFT_FORECAST_PAID_MESSAGE = 'Prévision en brouillon : rendez-la active pour y rattacher un achat.';

/** Message refusing to point a forecast that is a draft (or one of its occurrences or lines). */
export const DRAFT_POINTED_MESSAGE = 'Prévision en brouillon : rendez-la active pour la pointer.';

/** Message refusing to make a draft of a forecast pointed (itself, one of its occurrences or lines). */
export const POINTED_DRAFT_MESSAGE = 'Prévision pointée : dépointez-la (et ses occurrences et lignes) pour la mettre en brouillon.';
