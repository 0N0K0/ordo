import { multiValues, type ColumnChoice, type DataColumn } from '../../../components/data-table/table/data-table';
import type { TaskContext } from '../../tasks/hooks/use-task-context';

/** Names of the projects a column « Projet » shows, and the projects its filter offers. */
export interface ProjectNames {
  /** Name of a project (its path in the tree; empty when unknown). */
  label: (id: string) => string;
  /** Projects offered by the filter, as their tree. */
  options: ColumnChoice[];
}

/**
 * Names of the projects read from the task context.
 * @param {TaskContext | null} context Names and tree of the projects (none: while it loads).
 * @returns {ProjectNames | null} Names (none: while it loads).
 */
export const contextProjectNames = (context: TaskContext | null): ProjectNames | null =>
  context ? { label: (id) => context.projectLabel(id), options: context.projectOptions(context.projects) } : null;

/**
 * Names of the projects read from a map of their names.
 * @param {ReadonlyMap<string, string>} labels Name of each project (its path in the tree).
 * @param {ColumnChoice[]} options Projects offered by the filter, as their tree.
 * @returns {ProjectNames} Names.
 */
export const labelledProjectNames = (labels: ReadonlyMap<string, string>, options: ColumnChoice[]): ProjectNames => ({ label: (id) => labels.get(id) ?? '', options });

/**
 * Column « Projet » of a table whose rows have one project of their own: its name (its path in the tree), sorted,
 * filtered by one project, grouped, changed in bulk; the same in every such table.
 * @param {ProjectNames | null} names Names of the projects (none: while they load).
 * @param {(row: R) => string | null} projectIdOf Project of a row.
 * @param {Partial<DataColumn<R>>} [options] Fields of the column changed (hidden by default, filter…). Optional.
 * @returns {DataColumn<R>} Column.
 */
export function projectColumn<R>(names: ProjectNames | null, projectIdOf: (row: R) => string | null, options: Partial<DataColumn<R>> = {}): DataColumn<R> {
  const labelOf = (row: R) => {
    const id = projectIdOf(row);
    return id ? (names?.label(id) ?? '') : '';
  };
  return {
    id: 'project',
    label: 'Projet',
    size: 180,
    bulk: true,
    sortValue: (row) => labelOf(row) || null,
    text: labelOf,
    filter: { kind: 'choice', value: (row) => projectIdOf(row) ?? null, options: names?.options ?? [] },
    groupable: true,
    ...options,
  };
}

/**
 * Column « Projet » of a table whose rows have several projects (an entry of the treasury, by its lines): their names
 * one under the other, sorted, filtered by any of them, grouped, changed in bulk.
 * @param {ProjectNames | null} names Names of the projects (none: while they load).
 * @param {(row: R) => string[]} projectIdsOf Projects of a row.
 * @param {Partial<DataColumn<R>>} [options] Fields of the column changed (hidden by default…). Optional.
 * @returns {DataColumn<R>} Column.
 */
export function projectsColumn<R>(names: ProjectNames | null, projectIdsOf: (row: R) => string[], options: Partial<DataColumn<R>> = {}): DataColumn<R> {
  const shown = multiValues((row: R) => projectIdsOf(row).map((id) => names?.label(id) ?? ''));
  return {
    ...projectColumn(names, () => null),
    ...shown,
    sortValue: (row) => shown.text(row) || null,
    filter: { kind: 'choices', value: projectIdsOf, options: names?.options ?? [] },
    ...options,
  };
}
