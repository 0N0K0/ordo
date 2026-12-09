import { alarmRule, DEFAULT_RECURRENCE, formatDay, occurrenceDates, parseDay, type Recurrence, type RuleException } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NOT_REPEATED_ALARM, splitAlarm } from '../src/services/tasks/alarms';
import { runInWorkspace } from '../src/workspace-context';

/** A row of the fake table of alarms. */
type AlarmRow = Record<string, unknown> & { id: string; startDate: Date | null };

// The fake table of alarms: the rows, and those the transaction wrote.
const fake = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), next: 0, failCreate: false, locked: [] as string[] }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: {
    alarm: {
      findUnique: async ({ where }: { where: { id: string } }) => fake.rows.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = { ...fake.rows.get(where.id), ...data };
        fake.rows.set(where.id, row);
        return row;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (fake.failCreate) throw new Error('Échec de la création');
        const row = { id: `new-${++fake.next}`, lastFiredAt: null, ...data };
        fake.rows.set(row.id, row);
        return row;
      },
    },
    // The project and the task of the alarm: archived.
    project: { findUnique: async () => ({ archivedAt: new Date('2026-11-20T00:00:00Z') }) },
    task: { findUnique: async () => ({ archivedAt: new Date('2026-11-20T00:00:00Z') }) },
    // The lock of the row (`FOR UPDATE`): the id recorded.
    $queryRaw: async (_strings: TemplateStringsArray, id: string, workspaceId: string) => {
      fake.locked.push(`${workspaceId}/${id}`);
      return [{ id }];
    },
  },
  // A transaction: everything written is rolled back on a failure.
  inTransaction: async (work: () => Promise<unknown>) => {
    const saved = new Map(fake.rows);
    try {
      return await work();
    } catch (error) {
      fake.rows = saved;
      throw error;
    }
  },
}));

/** « Pause » every Monday at 10:00 from Monday 2 November 2026, for the task « Rapport » of the project « Ordo ». */
const START = '2026-11-02';

/**
 * Stores the alarm of the test.
 * @param {Recurrence | null} recurrence Its rhythm.
 * @param {RuleException[]} [exceptions] Its exceptions. Optional. Default = none.
 * @param {Record<string, unknown>} [changes] Other fields. Optional.
 * @returns {void}
 */
function store(recurrence: Recurrence | null, exceptions: RuleException[] = [], changes: Record<string, unknown> = {}) {
  fake.rows.set('alarm', {
    id: 'alarm',
    label: 'Pause',
    note: 'Respirer',
    type: 'REMINDER',
    startDate: parseDay(START),
    time: '10:00',
    recurrence,
    exceptions,
    minutes: null,
    projectId: null,
    taskId: null,
    enabled: true,
    lastFiredAt: null,
    ...changes,
  });
}

/**
 * Days an alarm rings on (its rule, from its first day), up to the end of January 2027.
 * @param {AlarmRow} row Row.
 * @returns {string[]} Days.
 */
function ringDays(row: AlarmRow): string[] {
  const start = formatDay(row.startDate!);
  const rule = alarmRule({ startDate: start, time: '10:00', recurrence: row.recurrence, exceptions: row.exceptions });
  return occurrenceDates(rule!, start, start, '2027-01-31');
}

/**
 * « Celle-ci et les suivantes » from an occurrence of the alarm, in the workspace of the test.
 * @param {string} id Alarm.
 * @param {string} date Occurrence.
 * @returns {ReturnType<typeof splitAlarm>} New alarm.
 */
const split = (id: string, date: string) => runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => splitAlarm(id, date));

const MONDAYS: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [1] };

beforeEach(() => {
  fake.rows = new Map();
  fake.next = 0;
  fake.failCreate = false;
  fake.locked = [];
});

describe('« Celle-ci et les suivantes » from an occurrence of an alarm (`splitAlarm`)', () => {
  it('stops the alarm before it and creates a new one from it, with the same settings', async () => {
    store({ ...MONDAYS, count: 6 }, [{ date: '2026-11-09', kind: 'CANCELLED' }]);
    const created = (await split('alarm', '2026-11-23')) as unknown as AlarmRow;
    const old = fake.rows.get('alarm') as AlarmRow;
    expect(ringDays(old)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    // Its programming changed: it starts afresh.
    expect(old.lastFiredAt).toBeInstanceOf(Date);
    expect(created.id).toBe('new-1');
    expect(formatDay(created.startDate!)).toBe('2026-11-23');
    // 6 times, the cancelled one taking none: 2 rang before, 4 left.
    expect((created.recurrence as Recurrence).count).toBe(4);
    expect(ringDays(created)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    expect(created).toMatchObject({ label: 'Pause', note: 'Respirer', type: 'REMINDER', time: '10:00', enabled: true });
  });

  it('moves the exceptions from the day to the new alarm', async () => {
    store({ ...MONDAYS, until: '2026-12-28' }, [
      { date: '2026-11-09', kind: 'CANCELLED' },
      { date: '2026-11-30', kind: 'MOVED', time: '11:00' },
    ]);
    const created = (await split('alarm', '2026-11-23')) as unknown as AlarmRow;
    const old = fake.rows.get('alarm') as AlarmRow;
    expect(old.exceptions).toEqual([{ date: '2026-11-09', kind: 'CANCELLED' }]);
    expect((old.recurrence as Recurrence).until).toBe('2026-11-22');
    expect(created.exceptions).toEqual([{ date: '2026-11-30', kind: 'MOVED', time: '11:00' }]);
    expect((created.recurrence as Recurrence).until).toBe('2026-12-28');
  });

  it('keeps its archived project and task, its type, and locks the alarm', async () => {
    store({ ...MONDAYS, count: 6 }, [], { type: 'NOT_TRACKING', projectId: 'project', taskId: 'task' });
    const created = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    expect(created).toMatchObject({ type: 'NOT_TRACKING', projectId: 'project', taskId: 'task', minutes: null });
    expect(fake.locked).toEqual(['workspace/alarm']);
  });

  it('on its last but one occurrence: the new alarm has the last two', async () => {
    store({ ...MONDAYS, count: 4 });
    const created = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    expect(ringDays(fake.rows.get('alarm') as AlarmRow)).toEqual(['2026-11-02', '2026-11-09']);
    expect(ringDays(created)).toEqual(['2026-11-16', '2026-11-23']);
  });

  it('cuts a period « annulée » or « modifiée » reaching the day in two', async () => {
    store(MONDAYS, [
      { date: '2026-11-09', to: '2026-11-30', kind: 'CANCELLED', reason: 'Congés' },
      { date: '2026-12-07', to: '2026-12-21', kind: 'NONE' },
    ]);
    const created = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    const old = fake.rows.get('alarm') as AlarmRow;
    expect(old.exceptions).toEqual([{ date: '2026-11-09', to: '2026-11-15', kind: 'CANCELLED', reason: 'Congés' }]);
    expect(created.exceptions).toEqual([
      { date: '2026-11-16', to: '2026-11-30', kind: 'CANCELLED', reason: 'Congés' },
      { date: '2026-12-07', to: '2026-12-21', kind: 'NONE' },
    ]);
    // A period « modifiée » (another time) reaching it too; a period « supprimée » never holds the occurrence split.
    store(MONDAYS, [{ date: '2026-11-09', to: '2026-11-23', kind: 'MOVED', time: '11:00' }]);
    const moved = (await split('alarm', '2026-11-23')) as unknown as AlarmRow;
    expect((fake.rows.get('alarm') as AlarmRow).exceptions).toEqual([{ date: '2026-11-09', to: '2026-11-22', kind: 'MOVED', time: '11:00' }]);
    expect(moved.exceptions).toEqual([{ date: '2026-11-23', kind: 'MOVED', time: '11:00' }]);
    store(MONDAYS, [{ date: '2026-11-09', to: '2026-11-23', kind: 'NONE' }]);
    await expect(split('alarm', '2026-11-16')).rejects.toThrow('Occurrence introuvable.');
  });

  it('a failed creation leaves the alarm as it was', async () => {
    store(MONDAYS);
    const before = fake.rows.get('alarm');
    fake.failCreate = true;
    await expect(split('alarm', '2026-11-16')).rejects.toThrow('Échec de la création');
    expect(fake.rows.get('alarm')).toBe(before);
    expect(fake.rows.size).toBe(1);
  });

  it('on its first occurrence: the alarm itself, unchanged (« Toutes »)', async () => {
    store(MONDAYS);
    const same = await split('alarm', START);
    expect(same.id).toBe('alarm');
    expect(fake.rows.size).toBe(1);
  });

  it('refuses an alarm that does not repeat, and a day that is not one of its occurrences', async () => {
    store(null);
    await expect(split('alarm', START)).rejects.toThrow(NOT_REPEATED_ALARM);
    store(MONDAYS);
    await expect(split('alarm', '2026-11-24')).rejects.toThrow('Occurrence introuvable.');
  });
});
