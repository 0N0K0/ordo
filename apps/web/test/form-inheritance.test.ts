import { routineSchema } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { formInheritance, type FormInheritanceOptions } from '../src/components/inheritance/form-inheritance';

/** Values of a form of a sub-routine, as its panel holds the fields that may come from its parent. */
interface Values extends Record<string, unknown> {
  priorityId: string | null;
  projectId: string | null;
  assigneeIds: string[];
  moments: { fromTime: string | null; dueTime: string | null; optional: boolean }[];
  fromTime: string | null;
  dueTime: string | null;
  location: string;
  opensOn: object | null;
}

type Field = 'PRIORITY' | 'PROJECT' | 'ASSIGNEES' | 'MOMENTS' | 'LOCATION' | 'OPENS_ON';

const COLUMNS: FormInheritanceOptions<Values, Field>['columns'] = {
  PRIORITY: ['priorityId'],
  PROJECT: ['projectId'],
  ASSIGNEES: ['assigneeIds'],
  MOMENTS: ['moments', 'fromTime', 'dueTime'],
  LOCATION: ['location'],
  OPENS_ON: ['opensOn'],
};

/** The sub-routine: its own values everywhere (nothing inherited). */
const OWN: Values = {
  priorityId: 'high',
  projectId: 'house',
  assigneeIds: ['ann'],
  moments: [{ fromTime: '08:00', dueTime: '09:00', optional: false }],
  fromTime: '08:00',
  dueTime: '09:00',
  location: 'Garage',
  opensOn: { mode: 'BEFORE', days: 2 },
};

/** Its parent: no priority, no project, a moment without hours (« toute la journée »), no place. */
const PARENT: Partial<Values> = {
  priorityId: null,
  projectId: null,
  assigneeIds: ['bob'],
  moments: [{ fromTime: null, dueTime: null, optional: false }],
  fromTime: null,
  dueTime: null,
  location: '',
  opensOn: null,
};

/** Empty values of the keys that hold no text, as the routine panel gives them. */
const EMPTIED: Partial<Values> = { priorityId: null, projectId: null, fromTime: null, dueTime: null, opensOn: null };

/**
 * Runs an action of the inheritance of the form and gives what it puts in the form.
 * @param {(inheritance: ReturnType<typeof formInheritance<Values, Field>>) => void} act Action.
 * @param {Partial<FormInheritanceOptions<Values, Field>>} [options] Options. Optional.
 * @returns {{ values: Values, list: Field[], sent: Field[] }} Values and list put in the form, and the list sent once they are.
 */
function applied(act: (inheritance: ReturnType<typeof formInheritance<Values, Field>>) => void, options: Partial<FormInheritanceOptions<Values, Field>> = {}) {
  let result: { values: Values; list: Field[] } = { values: OWN, list: [] };
  act(formInheritance<Values, Field>({ values: OWN, columns: COLUMNS, parent: PARENT, list: [], apply: (patch, list) => (result = { values: { ...OWN, ...patch }, list }), empty: EMPTIED, ...options }));
  const sent = formInheritance<Values, Field>({ values: result.values, columns: COLUMNS, parent: PARENT, list: result.list, apply: () => undefined, empty: EMPTIED }).inheritedFields(result.values);
  return { ...result, sent };
}

describe('« Rétablir l’héritage » of a field of a sub-routine with values of its own', () => {
  it('takes an empty value of its parent as it is (null), never an empty text the API refuses', () => {
    const { values, sent } = applied((inheritance) => inheritance.field('MOMENTS').onInherit?.());
    expect(values.fromTime).toBeNull();
    expect(values.dueTime).toBeNull();
    expect(values.moments).toEqual(PARENT.moments);
    // Inherited once saved: the list sent keeps it.
    expect(sent).toEqual(['MOMENTS']);
    // Valid for the form and the API (an empty text was refused: « Heure attendue (HH:MM). »).
    const issues = routineSchema.safeParse({ ...validRoutine(), ...values, parentId: 'parent', inheritedFields: sent }).error?.issues ?? [];
    expect(issues.filter((issue) => ['fromTime', 'dueTime', 'moments'].includes(String(issue.path[0])))).toEqual([]);
  });

  it('a priority and a project its parent has none of: none (null), and inherited', () => {
    const priority = applied((inheritance) => inheritance.field('PRIORITY').onInherit?.());
    expect(priority.values.priorityId).toBeNull();
    expect(priority.sent).toEqual(['PRIORITY']);
    const project = applied((inheritance) => inheritance.field('PROJECT').onInherit?.());
    expect(project.values.projectId).toBeNull();
    expect(project.sent).toEqual(['PROJECT']);
  });

  it('assignees, « Ouverture », a place: those of its parent, inherited', () => {
    expect(applied((inheritance) => inheritance.field('ASSIGNEES').onInherit?.())).toMatchObject({ values: { assigneeIds: ['bob'] }, sent: ['ASSIGNEES'] });
    expect(applied((inheritance) => inheritance.field('OPENS_ON').onInherit?.())).toMatchObject({ values: { opensOn: null }, sent: ['OPENS_ON'] });
    expect(applied((inheritance) => inheritance.field('LOCATION').onInherit?.())).toMatchObject({ values: { location: '' }, sent: ['LOCATION'] });
  });

  it('a group of fields given back together: each taken, all sent inherited', () => {
    const { sent } = applied((inheritance) => inheritance.group(['MOMENTS', 'OPENS_ON'], { PRIORITY: '', PROJECT: '', ASSIGNEES: '', MOMENTS: 'moments', LOCATION: '', OPENS_ON: 'ouverture' }).onInherit?.());
    expect(sent.sort()).toEqual(['MOMENTS', 'OPENS_ON']);
  });
});

describe('« Vider » of a field of a sub-routine', () => {
  it('empties a priority and times to none (null), a place to an empty text', () => {
    const inherited = { ...OWN, ...PARENT } as Values;
    let put: Partial<Values> = {};
    const options = { values: inherited, columns: COLUMNS, parent: PARENT, list: ['PRIORITY', 'MOMENTS', 'LOCATION'] as Field[], apply: (patch: Partial<Values>) => (put = { ...put, ...patch }), empty: EMPTIED };
    const inheritance = formInheritance<Values, Field>({ ...options, parent: { ...PARENT, priorityId: 'low', fromTime: '10:00', location: 'Cave' }, values: { ...inherited, priorityId: 'low', fromTime: '10:00', location: 'Cave' } });
    inheritance.field('PRIORITY').onClear?.();
    inheritance.field('MOMENTS').onClear?.();
    inheritance.field('LOCATION').onClear?.();
    expect(put).toMatchObject({ priorityId: null, fromTime: null, dueTime: null, moments: [], location: '' });
  });
});

describe('a new parent chosen', () => {
  it('takes its empty values as they are', () => {
    let put: Partial<Values> = {};
    formInheritance<Values, Field>({ values: OWN, columns: COLUMNS, parent: null, list: [], apply: (patch) => (put = patch), empty: EMPTIED }).adopt(PARENT, ['PRIORITY', 'MOMENTS']);
    expect(put).toEqual({ priorityId: null, moments: PARENT.moments, fromTime: null, dueTime: null });
  });
});

/**
 * Other fields of a routine, valid, for the schema.
 * @returns {object} Fields.
 */
function validRoutine() {
  return {
    label: 'Arroser',
    categoryIds: [],
    startDate: '2026-12-01',
    recurrence: { frequency: 'DAILY', interval: 1, weekdays: [], monthDays: [], until: null, count: null },
    assigneeIds: [],
    requiredIds: [],
    relatedIds: [],
    links: [],
    deadTimes: [],
    location: '',
  };
}
