// What a draft is, read by the archive (`./archive`) and the drafts (`./drafts`, which re-exports it): a module of its
// own, the drafts reading the archive.

/**
 * Condition (Prisma `where`) of the elements that count: not drafts. Every reading that must leave the drafts out
 * (agenda, « Ma journée », reminders, forecast, budgets, totals…) spreads it in its `where`, or puts it under a
 * relation (`{ routine: NOT_DRAFT }`); a lint guard refuses a `draft: false` written by hand.
 */
// eslint-disable-next-line no-restricted-syntax -- NOT_DRAFT itself.
export const NOT_DRAFT = { draft: false } as const;

/** Message of the error refusing to archive a draft. */
export const DRAFT_ARCHIVED_MESSAGE = 'Brouillon : rendez-le actif pour l’archiver.';

/**
 * Message of the error refusing an active item of a tree (task, routine) under a draft: created, moved, restored or
 * made active there.
 */
export const DRAFT_PARENT_MESSAGE = 'Le parent est un brouillon : rendez-le actif d’abord.';
