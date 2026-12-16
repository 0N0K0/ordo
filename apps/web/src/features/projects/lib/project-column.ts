import type { DataColumn } from '../../../components/data-table/table/data-table';
import type { TaskContext } from '../../tasks/hooks/use-task-context';

/**
 * Column « Projet » of a table whose rows have one project of their own: its name (its path in the tree), sorted,
 * filtered by one project, grouped, changed in bulk; the same in every such table.
 * @param {TaskContext | null} context Names and tree of the projects (none: while it loads).
 * @param {(row: R) => string | null} projectIdOf Project of a row.
 * @param {Partial<DataColumn<R>>} [options] Fields of the column changed (hidden by default…). Optional.
 * @returns {DataColumn<R>} Column.
 */
export function projectColumn<R>(context: TaskContext | null, projectIdOf: (row: R) => string | null, options: Partial<DataColumn<R>> = {}): DataColumn<R> {
  const labelOf = (row: R) => {
    const id = projectIdOf(row);
    return id ? (context?.projectLabel(id) ?? '') : '';
  };
  return {
    id: 'project',
    label: 'Projet',
    size: 180,
    bulk: true,
    sortValue: (row) => labelOf(row) || null,
    text: labelOf,
    filter: { kind: 'choice', value: (row) => projectIdOf(row) ?? null, options: context?.projectOptions(context.projects) ?? [] },
    groupable: true,
    ...options,
  };
}
