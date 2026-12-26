import { DRAFT_NAME } from '@ordo/shared';
import { draftStates } from '../../actions/draft-entries';
import { DraftBadge } from '../../feedback/DraftBadge';
import { booleanColumn } from './boolean-column';
import type { DataColumn } from './data-table';

/** What a « Brouillon » column declares. */
interface DraftColumnOptions<R> {
  /** Whether a row is a draft; null: neither (a row that cannot be one, an event listed with the tasks). */
  value: (row: R) => boolean | null;
  /** Its rows named in the feminine (« Active »). Optional. Default = false. */
  feminine?: boolean;
  /** Width. Optional. Default = 110. */
  size?: number;
}

/**
 * « Brouillon » column of a table whose rows may be drafts, the same in every one: hidden until shown, it filters
 * « Brouillon » / « Actif » and groups by them (the drafts are shown by default, no view leaves them out); shown, its cell
 * is the « Brouillon » badge of a draft, empty for an active row. The badge of a draft is also beside its label.
 * @param {DraftColumnOptions<R>} options Value of a row, agreement, width.
 * @returns {DataColumn<R>} Column.
 */
export function draftColumn<R>({ value, feminine = false, size = 110 }: DraftColumnOptions<R>): DataColumn<R> {
  return {
    ...booleanColumn<R>({ id: 'draft', label: DRAFT_NAME, size, hiddenByDefault: true, states: draftStates(feminine), value }),
    cell: (row) => (value(row) ? <DraftBadge size="xs" /> : null),
  };
}
