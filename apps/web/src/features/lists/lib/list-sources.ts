import type { ColumnFilter } from '../../../components/data-table/table/data-table';
import { taggedKey } from '../../../lib/tagged-key';

/** Share of a list in an item of a list, as the lists read it (its list none once deleted). */
export interface SourceShape {
  listId: string | null;
  label: string;
}

/**
 * Key of a share of a list in an item of a list: its list, or its label once the list is deleted.
 * @param {SourceShape} source Share.
 * @returns {string} Key.
 */
export const sourceKey = (source: SourceShape): string => source.listId ?? taggedKey('label', source.label);

/**
 * Filter of a column « Listes » of a list (shopping list or checklist): the lists its items come from, each once.
 * @param {readonly R[]} items Items of the list.
 * @param {(item: R) => readonly SourceShape[]} sourcesOf Shares of an item.
 * @returns {ColumnFilter<R>} Filter.
 */
export function sourcesFilter<R>(items: readonly R[], sourcesOf: (item: R) => readonly SourceShape[]): ColumnFilter<R> {
  return {
    kind: 'choices',
    value: (item) => sourcesOf(item).map(sourceKey),
    options: [...new Map(items.flatMap((item) => sourcesOf(item).map((source) => [sourceKey(source), source.label] as const)))].map(([value, label]) => ({ value, label })),
  };
}
