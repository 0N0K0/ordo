import { DEFAULT_RECURRENCE, ruleApart, wholeDaysCase } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateCalendarCategory } from '../src/services/calendar/calendar-categories';
import { updateCalendar } from '../src/services/calendar/calendars';
import { scheduleTypes, updateWorkSchedule } from '../src/services/calendar/work-schedules';
import { updateCategory } from '../src/services/routines/routines';
import { patchAlarm } from '../src/services/tasks/alarms';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

const DAILY = { ...wholeDaysCase(), rule: { ...DEFAULT_RECURRENCE, frequency: 'DAILY' as const } };

const ROWS: Record<string, Record<string, unknown> | Record<string, unknown>[]> = {
  workSchedule: {
    id: 'schedule',
    label: 'Semaine type',
    startDate: new Date('2026-11-02T00:00:00Z'),
    endDate: null,
    cases: [DAILY],
    exceptions: [],
    typeId: 'kind',
    ephemeris: false,
    unavailable: false,
    reminders: [],
    intervalWeeks: 1,
    slots: [],
    pauses: [],
    archivedAt: null,
  },
  scheduleType: { id: 'kind', label: 'Travail', color: '#123456', ephemeris: false, unavailable: false, budgetContext: false, sharedContext: false, archivedAt: null, position: 0 },
  routineCategory: { id: 'category', label: 'Maison', color: '#123456', parentId: null, archivedAt: null, position: 0 },
  calendarCategory: { id: 'category', label: 'Famille', color: '#123456', parentId: null, archivedAt: null, position: 0 },
  calendar: { id: 'calendar', label: 'Perso', color: '#123456', archivedAt: null },
  alarm: {
    id: 'alarm',
    label: 'Pause',
    note: null,
    type: 'REMINDER',
    startDate: new Date('2026-12-10T00:00:00Z'),
    time: '10:00',
    frequency: 'ONCE',
    interval: 1,
    weekdays: [],
    endDate: null,
    recurrence: null,
    exceptions: [],
    minutes: null,
    projectId: null,
    taskId: null,
    enabled: true,
  },
};

// The client of the services, read on each use: the fake one of the test, set below.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const counter = countingClient(rowsAnswer(ROWS));
fake.client = counter.client;

/**
 * Queries a save sends in a workspace, as « model.operation », and the fields its write of the item sets.
 * @param {string} model Model of the item saved.
 * @param {() => Promise<unknown>} save Save.
 * @returns {Promise<{ queries: string[], written: string[] }>} Queries and fields written.
 */
async function saveOf(model: string, save: () => Promise<unknown>): Promise<{ queries: string[]; written: string[] }> {
  counter.reset();
  await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, save);
  const write = counter.queries.find((query) => query.model === model && query.operation === 'update');
  const data = ((write?.args as { data?: Record<string, unknown> } | undefined)?.data ?? {}) as Record<string, unknown>;
  return { queries: counter.queries.map((query) => `${query.model}.${query.operation}`), written: Object.keys(data).filter((field) => data[field] !== undefined) };
}

/**
 * Data the last update of a model wrote.
 * @param {string} model Model.
 * @returns {Record<string, unknown>} Data.
 */
const updateData = (model: string): Record<string, unknown> =>
  (([...counter.queries].reverse().find((query) => query.model === model && query.operation === 'update')?.args as { data?: Record<string, unknown> } | undefined)?.data ?? {}) as Record<string, unknown>;

describe('save of one field of a schedule, a list of the calendar, an alarm: the queries it sends, the fields it writes', () => {
  beforeEach(() => counter.reset());

  it('a schedule label: its slots kept, nothing asked of the routines; its kind not read again; the label only written', async () => {
    const settle = vi.fn(async () => async () => undefined);
    const { queries, written } = await saveOf('workSchedule', () => updateWorkSchedule('schedule', { label: 'Semaine d’hiver' }, settle));
    expect(settle).not.toHaveBeenCalled();
    expect(queries).toEqual(['workSchedule.findUnique', 'workSchedule.update']);
    expect(written).toEqual(['label']);
  });

  it('an end given to a schedule: its slots change, what it does to the routines asked first', async () => {
    const settle = vi.fn(async () => async () => undefined);
    const { written } = await saveOf('workSchedule', () => updateWorkSchedule('schedule', { endDate: '2026-12-31' }, settle));
    expect(settle).toHaveBeenCalledTimes(1);
    expect(written).toEqual(['endDate']);
  });

  it('a schedule ending before it starts: refused as the whole schedule', async () => {
    await expect(runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateWorkSchedule('schedule', { endDate: '2026-10-01' }))).rejects.toThrow();
  });

  it('a routine category label: checked as the whole category, its color and parent kept', async () => {
    counter.reset();
    await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateCategory('category', { label: 'Jardin' }));
    expect(updateData('routineCategory')).toMatchObject({ label: 'Jardin', color: '#123456', parentId: null });
  });

  it('a schedule given another kind: the kind read again, its nature and « Indisponible » written with it', async () => {
    const kinds = ROWS.scheduleType;
    ROWS.scheduleType = [kinds as Record<string, unknown>, { ...(kinds as Record<string, unknown>), id: 'off', unavailable: true }];
    try {
      const settle = vi.fn(async () => async () => undefined);
      const { queries, written } = await saveOf('workSchedule', () => updateWorkSchedule('schedule', { typeId: 'off' }, settle));
      expect(queries).toContain('scheduleType.findUnique');
      expect(written).toEqual(expect.arrayContaining(['typeId', 'unavailable']));
      expect(settle).toHaveBeenCalledTimes(1);
    } finally {
      ROWS.scheduleType = kinds;
    }
  });

  it('a schedule of the former form renamed: written in the common form (its cases, no more slots), its slots read the same', async () => {
    const schedule = ROWS.workSchedule;
    ROWS.workSchedule = { ...(schedule as Record<string, unknown>), cases: [], slots: [{ weekday: 1, start: '09:00', end: '12:00' }], pauses: [], intervalWeeks: 1 };
    try {
      const settle = vi.fn(async () => async () => undefined);
      const { written } = await saveOf('workSchedule', () => updateWorkSchedule('schedule', { label: 'Semaine d’hiver' }, settle));
      expect(written).toEqual(expect.arrayContaining(['label', 'cases', 'slots']));
    } finally {
      ROWS.workSchedule = schedule;
    }
  });

  it('a calendar category label, a calendar label, a kind label', async () => {
    counter.reset();
    await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateCalendarCategory('category', { label: 'Amis' }));
    expect(updateData('calendarCategory')).toMatchObject({ label: 'Amis', color: '#123456', parentId: null });
    expect((await saveOf('calendar', () => updateCalendar('calendar', { label: 'Pro' }))).written).toEqual(['label', 'color']);
  });

  it('a kind label: its treasury contexts neither checked nor kept in step (its budget fields unchanged)', async () => {
    const { queries } = await saveOf('scheduleType', () => scheduleTypes.update('kind', { label: 'Bureau' }));
    expect(queries).toContain('scheduleType.update');
    expect(queries.some((query) => query.startsWith('treasuryContext.'))).toBe(false);
  });

  it('an alarm label: its programming kept, it does not start afresh', async () => {
    const { written } = await saveOf('alarm', () => patchAlarm('alarm', { label: 'Grande pause' }));
    expect(written).not.toContain('lastFiredAt');
  });

  it('a label of a repeating alarm with exceptions: it does not start afresh', async () => {
    const alarm = ROWS.alarm;
    ROWS.alarm = {
      ...(alarm as Record<string, unknown>),
      frequency: 'DAILY',
      // Stored as the API stores it: its rhythm alone, its exceptions apart.
      recurrence: ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'DAILY' }).recurrence,
      exceptions: [{ date: '2026-12-12', kind: 'CANCELLED' }],
    };
    try {
      const { written } = await saveOf('alarm', () => patchAlarm('alarm', { label: 'Grande pause' }));
      expect(written).not.toContain('lastFiredAt');
    } finally {
      ROWS.alarm = alarm;
    }
  });

  it('an alarm time: its programming changed, it starts afresh (the occurrences already past do not ring)', async () => {
    const { written } = await saveOf('alarm', () => patchAlarm('alarm', { time: '11:00' }));
    expect(written).toContain('lastFiredAt');
  });
});
