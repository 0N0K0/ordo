import { describe, expect, it, vi } from 'vitest';
import { booleanColumn } from '../src/components/data-table/table/boolean-column';
import type { DataColumn } from '../src/components/data-table/table/data-table';
import { eventAssigneeKeys, relationChoices, withRelationChoices } from '../src/features/beneficiaries/lib/relation-choices';

// The people keys come with the people options, which read the workspace of the page (its address): not needed here.
vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

describe('« Assignés » of an event: its contributors and the relations assigned to it', () => {
  it('filters an event by its contributors and its relations, named as the beneficiaries name relations', () => {
    expect(eventAssigneeKeys(['c1', 'me'], ['r1'])).toEqual(['c1', 'me', 'r:r1']);
    expect(eventAssigneeKeys(['c1'], [])).toEqual(['c1']);
  });

  it('offers the relations without contributor in the filter, the archived flagged', () => {
    const relations = [
      { id: 'r1', name: 'Paul', archived: false, contributorId: null },
      { id: 'r3', name: 'Zoé', archived: true },
      // A relation that is a contributor: chosen as that contributor.
      { id: 'r2', name: 'Léa', archived: false, contributorId: 'c2' },
    ];
    expect(relationChoices(relations)).toEqual([
      { value: 'r:r1', label: 'Paul', archived: false },
      { value: 'r:r3', label: 'Zoé', archived: true },
    ]);
  });
});

describe('withRelationChoices: relations offered only where events are filtered', () => {
  const people = [{ value: 'c1', label: 'Alice' }];
  const columns: DataColumn<{ id: string }>[] = [
    { id: 'assignees', label: 'Assignés', size: 100, filter: { kind: 'choices', value: () => [], options: people } },
    { id: 'beneficiaries', label: 'Bénéficiaires', size: 100, filter: { kind: 'choices', value: () => [], options: people } },
    booleanColumn<{ id: string }>({ id: 'busy', label: 'Occupé(e)', size: 100, groupLabels: { yes: 'Occupé(e)', no: 'Libre' }, value: () => true }),
  ];
  const choices = [{ value: 'r:r1', label: 'Paul', archived: false }];
  /**
   * Choices of the filter of a column.
   * @param {DataColumn<{ id: string }>} column Column.
   * @returns {unknown} Choices (none: not a filter of choices).
   */
  const optionsOf = (column: DataColumn<{ id: string }>) => (column.filter && column.filter.kind === 'choices' ? column.filter.options : null);

  it('offers the relations in « Assignés » alone where events are filtered', () => {
    const [assignees, beneficiaries, busy] = withRelationChoices(columns, choices, { offered: true });
    expect(optionsOf(assignees)).toEqual([...people, ...choices]);
    expect(beneficiaries).toBe(columns[1]);
    expect(busy).toBe(columns[2]);
  });

  it('elsewhere only names a relation already chosen in a saved filter: never offered, as an archived value', () => {
    const [assignees] = withRelationChoices(columns, choices, { offered: false });
    expect(optionsOf(assignees)).toEqual([...people, { value: 'r:r1', label: 'Paul', archived: true }]);
  });

  it('replaces the relations already there (named, then offered: one choice each)', () => {
    const named = withRelationChoices(columns, choices, { offered: false });
    expect(optionsOf(withRelationChoices(named, choices, { offered: true })[0])).toEqual([...people, ...choices]);
    expect(optionsOf(columns[0])).toEqual(people);
  });
});
