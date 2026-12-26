import { refusalOf } from '../../graphql/errors';
import { assertActivable, DRAFTABLE, draftElements, type DraftChecks, type DraftableKind, type DraftLocks, type DraftOutcome, type DraftWrites } from '../core/drafts';
import { ACCOUNTING_DRAFT_WRITES } from '../accounting/accounting-documents';
import { assertRecurringDraftable } from '../accounting/recurring-invoices';
import { ROUTINES_DRAFT_WRITES } from '../routines/routines';
import { assertListsDraftable } from '../shopping/lists';
import { assertShoppingListsDraftable, SHOPPING_DRAFT_WRITES } from '../shopping/shopping';
import { assertTasksDraftable, TASKS_DRAFT_WRITES } from '../tasks/tasks';
import { assertNoTimeSpent } from '../tasks/time-entries';
import { assertEntriesDraftable, TREASURY_DRAFT_WRITES } from '../treasury/treasury';
import { lockEntries } from '../treasury/treasury-locks';

/** Writes of the draft state of every kind, each given by the domain of its rows. */
const DRAFT_WRITES: DraftWrites = {
  ...TASKS_DRAFT_WRITES,
  ...ROUTINES_DRAFT_WRITES,
  ...TREASURY_DRAFT_WRITES,
  ...ACCOUNTING_DRAFT_WRITES,
  ...SHOPPING_DRAFT_WRITES,
};

/** Checks of each kind before its elements change state, each given by the domain of its rows. */
const DRAFT_CHECKS: DraftChecks = {
  TASK: async (ids, draft) => {
    await assertTasksDraftable(ids, draft);
    await assertNoTimeSpent('task', ids, draft);
  },
  ROUTINE: (ids, draft) => assertNoTimeSpent('routine', ids, draft),
  TREASURY_ENTRY: assertEntriesDraftable,
  RECURRING_INVOICE: assertRecurringDraftable,
  SHOPPING_LIST: assertShoppingListsDraftable,
  LIST: assertListsDraftable,
};

/**
 * Locks of each kind before its elements are read: the forecasts locked as their pointing locks them (`lockEntries`,
 * in the order of their ids), so a forecast made a draft and pointed at once is never both.
 */
const DRAFT_LOCKS: DraftLocks = { TREASURY_ENTRY: lockEntries };

/** How elements change state (`setDraft`). */
export interface SetDraftOptions {
  /** Tasks or routines made drafts on their own (an undo of an activation). Optional. Default = none. */
  ownDrafts?: readonly string[];
  /** The elements refused left as they were, with their message, the others changed. Optional. Default = all or none. */
  leaveRefused?: boolean;
}

/**
 * Makes elements of a kind drafts, or active (`draftElements` of `services/core/drafts`), each kind written and checked
 * by its domain: a task or a routine with its sub-items, never with time spent (`assertNoTimeSpent`); an entry of the
 * treasury only when it is a forecast (`assertEntriesDraftable`); a task already an issue on GitHub never
 * (`assertTasksDraftable`); a recurring invoice with invoices to issue never (`assertRecurringDraftable`); a shopping
 * list bought, ordered or paid never (`assertShoppingListsDraftable`); a list contained in another never
 * (`assertListsDraftable`). The forecasts are locked first (`DRAFT_LOCKS`). All or none, or, with `leaveRefused`,
 * those refused left as they were with their message.
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} draft Makes them drafts (else active).
 * @param {SetDraftOptions} [options] Drafts on their own, refused ones left. Optional. Default = none, all or none.
 * @returns {Promise<DraftOutcome>} The elements, each once, in the order given, but those left; those left.
 */
export function setDraft(kind: DraftableKind, ids: readonly string[], draft: boolean, { ownDrafts = [], leaveRefused = false }: SetDraftOptions = {}): Promise<DraftOutcome> {
  return draftElements(DRAFT_WRITES, kind, ids, draft, { checks: DRAFT_CHECKS, locks: DRAFT_LOCKS, ownDrafts, leaveRefused });
}

/**
 * Why an element cannot change state now (the message `setDraft` would refuse it with), null when it can: an active
 * one made a draft (the checks of its domain), a draft task or routine made active under a draft. Null on an archived
 * one (read only, shown so by the screen).
 * @param {DraftableKind} kind Kind of the element.
 * @param {{ id: string, draft: boolean, archivedAt: Date | null }} item Element.
 * @returns {Promise<string | null>} Message of the refusal.
 */
export function draftRefusal(kind: DraftableKind, item: { id: string; draft: boolean; archivedAt: Date | null }): Promise<string | null> {
  if (item.archivedAt) return Promise.resolve(null);
  return refusalOf(async () => {
    if (!item.draft) await DRAFT_CHECKS[kind]?.([item.id], true);
    else if (kind === 'TASK' || kind === 'ROUTINE') await assertActivable(DRAFTABLE[kind], item.id);
  });
}
