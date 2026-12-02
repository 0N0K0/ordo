import type { ColumnChoice, DataColumn } from '../../../components/data-table/table/data-table';
import { parsePersonKey, personKey } from '../../../components/people/people-keys';

/**
 * Choices of the relations in a column filter of people (beneficiaries, assignees of an event): those without
 * contributor (one with a contributor is that contributor), by their people key « r:<id> », the archived flagged.
 * @param {readonly { id: string, name: string, archived: boolean, contributorId?: string | null }[]} relations Relations.
 * @returns {{ value: string, label: string, archived: boolean }[]} Choices.
 */
export const relationChoices = (relations: readonly { id: string; name: string; archived: boolean; contributorId?: string | null }[]) =>
  relations.filter((relation) => !relation.contributorId).map((relation) => ({ value: personKey('relation', relation.id), label: relation.name, archived: relation.archived }));

/**
 * Values of the « Assignés » filter for an event: its contributors as given (« Moi » added by the caller), then the
 * relations assigned to it by their people key, as the beneficiaries name them.
 * @param {readonly string[]} contributors Its contributors (with « Moi » when it is one of them).
 * @param {readonly string[]} relationIds Relations assigned to it.
 * @returns {string[]} Values.
 */
export const eventAssigneeKeys = (contributors: readonly string[], relationIds: readonly string[]): string[] => [...contributors, ...relationIds.map((id) => personKey('relation', id))];

/**
 * Relations in the « Assignés » filter of the task table: offered where events are filtered (the task table listing
 * events, the « Évènements » section of the agenda: an event can be assigned to them, a task never); elsewhere kept only
 * to name a value already chosen in a saved filter, never offered (as an archived value), so it stays readable and
 * removable. The relations already there are replaced.
 * @param {readonly DataColumn<R>[]} columns Columns.
 * @param {readonly ColumnChoice[]} choices Relations (`relationChoices`).
 * @param {{ offered: boolean }} where Whether events are filtered there (the relations offered).
 * @returns {DataColumn<R>[]} Columns.
 */
export function withRelationChoices<R>(columns: readonly DataColumn<R>[], choices: readonly ColumnChoice[], { offered }: { offered: boolean }): DataColumn<R>[] {
  return columns.map((column) => {
    const { filter } = column;
    if (column.id !== 'assignees' || !filter || filter.kind !== 'choices') return column;
    const own = filter.options.filter((option) => parsePersonKey(option.value)?.kind !== 'relation');
    const relations = offered ? choices : choices.map((choice) => ({ ...choice, archived: true }));
    return { ...column, filter: { ...filter, options: [...own, ...relations] } };
  });
}
