import { type Routine } from '../api';
import { countOf } from '../../../lib/text';
import { itemCellLabel } from '../../../components/data-table/cells/cell-field';

/** Columns of the routine table edited together on a cell selection. */
export type RoutineColumn =
  | 'label'
  | 'categories'
  | 'priority'
  | 'type'
  | 'repetition'
  | 'time'
  | 'fromTime'
  | 'dueTime'
  | 'opensOn'
  | 'slots'
  | 'location'
  | 'travelBefore'
  | 'travelAfter'
  | 'alarms'
  | 'assignees'
  | 'beneficiaries'
  | 'requires'
  | 'related'
  | 'blocks'
  | 'parent'
  | 'project';

/**
 * "3 routines" / "1 routine".
 * @param {number} count Count.
 * @returns {string} Label.
 */
export const routinesLabel = (count: number) => countOf(count, 'routine');

/**
 * Accessible label of a cell of the routine table, mentioning the bulk edit of a selection (itemCellLabel).
 * @param {string} field Field name.
 * @param {Routine} routine Routine.
 * @param {number} count Routines changed by an edit.
 * @returns {string} Label.
 */
export const routineCellLabel = (field: string, routine: Routine, count: number): string => itemCellLabel(field, `« ${routine.label} »`, count);
