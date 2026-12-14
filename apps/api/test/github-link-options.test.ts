import { describe, expect, it } from 'vitest';
import { linkOptions, optionCorrespondences, type LinkOptionRows } from '../src/services/github/link-options';

// The correspondences of a GitHub link read from their rows, as the sync translates statuses, priorities and types with
// them both ways (`docs/business-rules/cross-cutting/github.md`).

/** Not archived / archived, as read with a row. */
const ACTIVE = { archivedAt: null };
const ARCHIVED = { archivedAt: new Date('2026-12-01T10:00:00Z') };

/** Rows of a link: two statuses on one option, a priority, two types on one issue type, in the order of their lists. */
const ROWS: LinkOptionRows = {
  statusOptions: [
    { statusId: 'todo', optionId: 'opt-todo', status: ACTIVE },
    { statusId: 'doing', optionId: 'opt-todo', status: ACTIVE },
    { statusId: 'done', optionId: 'opt-done', status: ACTIVE },
  ],
  priorityOptions: [{ priorityId: 'high', optionId: 'opt-high', priority: ACTIVE }],
  typeOptions: [
    { typeId: 'bug', optionId: 'type-bug', type: ACTIVE },
    { typeId: 'defect', optionId: 'type-bug', type: ACTIVE },
  ],
};

describe('correspondances d’une liaison GitHub', () => {
  it('reads the rows as maps by Ordo id, in their order', () => {
    const options = linkOptions(ROWS);
    expect(Object.keys(options.statusOptions)).toEqual(['todo', 'doing', 'done']);
    expect(options).toEqual({
      statusOptions: { todo: 'opt-todo', doing: 'opt-todo', done: 'opt-done' },
      priorityOptions: { high: 'opt-high' },
      typeOptions: { bug: 'type-bug', defect: 'type-bug' },
    });
  });

  it('sends each Ordo value as its option, and reads each option back as an Ordo value', () => {
    const maps = optionCorrespondences({ ...ROWS, typeSource: 'ISSUE_TYPE' });
    // Pushed: the option of each value.
    expect(maps.statusOption.done).toBe('opt-done');
    expect(maps.priorityOption.high).toBe('opt-high');
    expect(maps.typeOption.bug).toBe('type-bug');
    // Pulled back unchanged: a value alone on its option.
    expect(maps.optionStatus.get(maps.statusOption.done!)).toBe('done');
    expect(maps.optionPriority.get(maps.priorityOption.high!)).toBe('high');
    // An option shared by several values: the first of the list.
    expect(maps.optionStatus.get('opt-todo')).toBe('todo');
    expect(maps.optionType.get('type-bug')).toBe('bug');
    // An option paired with nothing: no Ordo value.
    expect(maps.optionStatus.has('opt-other')).toBe(false);
  });

  it('translates no type without a source of the type', () => {
    const maps = optionCorrespondences({ ...ROWS, typeSource: null });
    expect(maps.typeOption).toEqual({});
    expect(maps.optionType.size).toBe(0);
    expect(maps.statusOption.todo).toBe('opt-todo');
  });

  it('pulls an option shared by several values back as the first value not archived, the first archived when all are', () => {
    const maps = optionCorrespondences({
      statusOptions: [
        { statusId: 'old-todo', optionId: 'opt-todo', status: ARCHIVED },
        { statusId: 'todo', optionId: 'opt-todo', status: ACTIVE },
        { statusId: 'old-done', optionId: 'opt-done', status: ARCHIVED },
        { statusId: 'older-done', optionId: 'opt-done', status: ARCHIVED },
      ],
      priorityOptions: [],
      typeOptions: [
        { typeId: 'old-bug', optionId: 'type-bug', type: ARCHIVED },
        { typeId: 'bug', optionId: 'type-bug', type: ACTIVE },
      ],
      typeSource: 'FIELD',
    });
    expect(maps.optionStatus.get('opt-todo')).toBe('todo');
    expect(maps.optionStatus.get('opt-done')).toBe('old-done');
    expect(maps.optionType.get('type-bug')).toBe('bug');
    // Sent: each value as its own option, archived or not.
    expect(maps.statusOption['old-todo']).toBe('opt-todo');
  });
});
