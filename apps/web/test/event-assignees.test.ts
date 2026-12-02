import { describe, expect, it, vi } from 'vitest';
import { eventAssigneeKeys, relationChoices } from '../src/features/beneficiaries/lib/relation-choices';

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
