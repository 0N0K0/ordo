import { EVERYDAY_CONTEXT } from '@ordo/shared';
import { multiValues, type DataColumn } from '../../../components/data-table/table/data-table';
import { itemChoices } from '../../../components/items/item-look';
import { ME_KEY } from '../../../components/people/people-keys';
import type { TreasuryContext } from '../api';

/**
 * Column « Contexte » of a table of the treasury (entries, lines, budgets): the contexts of a row one under the other
 * (none: « Quotidien »; a split entry, those of its lines), sorted by them, filtered on several (« Quotidien » is
 * `ME_KEY`; a row matches when it has one of those chosen), grouped by them (a row in each of its groups), changed on a
 * selection (`bulk`).
 * @param {readonly TreasuryContext[]} contexts Contexts of the workspace.
 * @param {(row: R) => readonly (string | null)[]} idsOf Contexts of a row (null: everyday spending; none: no value, a row without entry).
 * @param {Partial<DataColumn<R>>} [options] Fields of its own (`required`…). Optional.
 * @returns {DataColumn<R>} Column.
 */
export function contextColumn<R>(contexts: readonly TreasuryContext[], idsOf: (row: R) => readonly (string | null)[], options: Partial<DataColumn<R>> = {}): DataColumn<R> {
  const labels = new Map(contexts.map((context) => [context.id, context.label]));
  const names = (row: R) => [...new Set(idsOf(row))].map((id) => (id ? (labels.get(id) ?? '') : EVERYDAY_CONTEXT)).filter(Boolean);
  return {
    id: 'context',
    bulk: true,
    label: 'Contexte',
    size: 160,
    sortValue: (row) => names(row).join(', ') || null,
    ...multiValues(names),
    filter: {
      kind: 'choices',
      value: (row) => [...new Set(idsOf(row).map((id) => id ?? ME_KEY))],
      options: [{ value: ME_KEY, label: EVERYDAY_CONTEXT }, ...itemChoices(contexts)],
    },
    groupable: true,
    ...options,
  };
}
