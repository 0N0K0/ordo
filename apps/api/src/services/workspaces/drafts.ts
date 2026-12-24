import { draftElements, type DraftableKind, type DraftWrites } from '../core/drafts';
import { ACCOUNTING_DRAFT_WRITES } from '../accounting/accounting-documents';
import { ROUTINES_DRAFT_WRITES } from '../routines/routines';
import { SHOPPING_DRAFT_WRITES } from '../shopping/shopping';
import { assertTasksDraftable, TASKS_DRAFT_WRITES } from '../tasks/tasks';
import { assertEntriesDraftable, TREASURY_DRAFT_WRITES } from '../treasury/treasury';

/** Writes of the draft state of every kind, each given by the domain of its rows. */
const DRAFT_WRITES: DraftWrites = {
  ...TASKS_DRAFT_WRITES,
  ...ROUTINES_DRAFT_WRITES,
  ...TREASURY_DRAFT_WRITES,
  ...ACCOUNTING_DRAFT_WRITES,
  ...SHOPPING_DRAFT_WRITES,
};

/**
 * Makes elements of a kind drafts, or active (`draftElements` of `services/core/drafts`), each kind written by its
 * domain: a task or a routine with its sub-items; an entry of the treasury only when it is a forecast
 * (`assertEntriesDraftable`); a task of a project tree linked to GitHub never (`assertTasksDraftable`).
 * @param {DraftableKind} kind Kind of the elements.
 * @param {readonly string[]} ids Elements.
 * @param {boolean} draft Makes them drafts (else active).
 * @returns {Promise<string[]>} The elements, each once, in the order given.
 */
export function setDraft(kind: DraftableKind, ids: readonly string[], draft: boolean): Promise<string[]> {
  return draftElements(DRAFT_WRITES, kind, ids, draft, { TASK: assertTasksDraftable, TREASURY_ENTRY: assertEntriesDraftable });
}
