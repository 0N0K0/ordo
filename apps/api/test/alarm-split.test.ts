import { alarmRule, DEFAULT_RECURRENCE, formatDay, occurrenceDates, parseDay, type Recurrence, type RuleException } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ALARM_SPLIT_CHANGED, NOT_REPEATED_ALARM, splitAlarm, undoAlarmSplit } from '../src/services/tasks/alarms';
import { runInWorkspace } from '../src/workspace-context';

/** A row of the fake table of alarms. */
type AlarmRow = Record<string, unknown> & { id: string; startDate: Date | null };

// The fake table of alarms: the rows, and those the transaction wrote.
const fake = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), next: 0, failCreate: false, failUpdate: false, locked: [] as string[] }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: {
    alarm: {
      findUnique: async ({ where }: { where: { id: string } }) => fake.rows.get(where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        if (fake.failUpdate) throw new Error('Échec de l’enregistrement');
        const row = { ...fake.rows.get(where.id), ...data };
        fake.rows.set(where.id, row);
        return row;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (fake.failCreate) throw new Error('Échec de la création');
        const row = { id: `new-${++fake.next}`, lastFiredAt: null, createdAt: new Date(), ...data };
        fake.rows.set(row.id, row);
        return row;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const row = fake.rows.get(where.id);
        fake.rows.delete(where.id);
        return row;
      },
    },
    // The project and the task of the alarm: archived.
    project: { findUnique: async () => ({ archivedAt: new Date('2026-11-20T00:00:00Z') }) },
    task: { findUnique: async () => ({ archivedAt: new Date('2026-11-20T00:00:00Z') }) },
    // The lock of the rows (`FOR UPDATE`): their ids recorded.
    $queryRaw: async (_strings: TemplateStringsArray, ids: string[], workspaceId: string) => {
      fake.locked.push(`${workspaceId}/${ids.join(',')}`);
      return ids.map((id) => ({ id }));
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
    createdAt: new Date('2026-10-01T00:00:00Z'),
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

/**
 * Undo of a split of the alarm, in the workspace of the test, with the repetition it had before.
 * @param {string} splitId New alarm.
 * @param {string} date Occurrence split at.
 * @param {Record<string, unknown>} previous Alarm before the split.
 * @returns {ReturnType<typeof undoAlarmSplit>} The alarm.
 */
const undo = (splitId: string, date: string, previous: Record<string, unknown>) =>
  runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () =>
    undoAlarmSplit('alarm', splitId, date, { recurrence: previous.recurrence as Recurrence, exceptions: previous.exceptions as RuleException[] }),
  );

const MONDAYS: Recurrence = { ...DEFAULT_RECURRENCE, weekdays: [1] };

beforeEach(() => {
  fake.rows = new Map();
  fake.next = 0;
  fake.failCreate = false;
  fake.failUpdate = false;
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

describe('Undo of « Celle-ci et les suivantes » (`undoAlarmSplit`)', () => {
  /** Exceptions of the alarm: a period « annulée » reaching the day split at, and an occurrence at another time after. */
  const EXCEPTIONS: RuleException[] = [
    { date: '2026-11-09', to: '2026-11-23', kind: 'CANCELLED', reason: 'Congés' },
    { date: '2026-12-07', kind: 'MOVED', time: '11:00' },
  ];

  it('gives the alarm back its repetition and exceptions, deletes the new one, and locks both', async () => {
    store({ ...MONDAYS, count: 8 }, EXCEPTIONS);
    const previous = { ...fake.rows.get('alarm')! };
    const days = ringDays(previous as AlarmRow);
    const created = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    const restored = (await undo(created.id, '2026-11-16', previous)) as unknown as AlarmRow;
    expect(fake.rows.has(created.id)).toBe(false);
    expect(restored.recurrence).toMatchObject({ weekdays: [1], count: 8, until: null });
    expect(restored.exceptions).toEqual(EXCEPTIONS);
    expect(ringDays(restored)).toEqual(days);
    expect(fake.locked.at(-1)).toBe(`workspace/alarm,${created.id}`);
  });

  it('goes on from the last occurrence either alarm rang: none twice, none after missed', async () => {
    store(MONDAYS);
    const previous = { ...fake.rows.get('alarm')! };
    const created = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    const splitAt = (fake.rows.get('alarm') as { lastFiredAt: Date }).lastFiredAt;
    // The new one never rang: from its creation, as the split started both afresh.
    const restored = (await undo(created.id, '2026-11-16', previous)) as unknown as { lastFiredAt: Date };
    expect(restored.lastFiredAt.getTime()).toBe(Math.max(splitAt.getTime(), (created.createdAt as Date).getTime()));
    // The new one rang later: from that ring.
    const again = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    const rang = new Date(Date.now() + 30_000);
    fake.rows.set(again.id, { ...fake.rows.get(again.id), lastFiredAt: rang });
    const back = (await undo(again.id, '2026-11-16', previous)) as unknown as { lastFiredAt: Date };
    expect(back.lastFiredAt).toEqual(rang);
  });

  it('refuses once the new alarm or the alarm changed, leaving both as they are', async () => {
    store(MONDAYS, EXCEPTIONS);
    const previous = { ...fake.rows.get('alarm')! };
    const created = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    // The new one rings at another time.
    fake.rows.set(created.id, { ...fake.rows.get(created.id), time: '10:30' });
    const rows = new Map([...fake.rows].map(([id, row]) => [id, { ...row }]));
    await expect(undo(created.id, '2026-11-16', previous)).rejects.toThrow(ALARM_SPLIT_CHANGED);
    expect(fake.rows).toEqual(rows);
    // Its own exceptions changed.
    fake.rows.set(created.id, { ...fake.rows.get(created.id), time: '10:00', exceptions: [] });
    await expect(undo(created.id, '2026-11-16', previous)).rejects.toThrow(ALARM_SPLIT_CHANGED);
    // The alarm renamed.
    fake.rows.set(created.id, rows.get(created.id)!);
    fake.rows.set(created.id, { ...fake.rows.get(created.id), time: '10:00' });
    fake.rows.set('alarm', { ...fake.rows.get('alarm'), label: 'Pause café' });
    await expect(undo(created.id, '2026-11-16', previous)).rejects.toThrow(ALARM_SPLIT_CHANGED);
  });

  it('refuses a repetition that the split did not come from, and a split of an alarm by itself', async () => {
    store({ ...MONDAYS, count: 8 });
    const previous = { ...fake.rows.get('alarm')! };
    const created = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    await expect(undo(created.id, '2026-11-16', { ...previous, recurrence: { ...MONDAYS, count: 9 } })).rejects.toThrow(ALARM_SPLIT_CHANGED);
    await expect(undo(created.id, '2026-11-23', previous)).rejects.toThrow(ALARM_SPLIT_CHANGED);
    await expect(undo('alarm', '2026-11-16', previous)).rejects.toThrow(ALARM_SPLIT_CHANGED);
    // Sent without repetition.
    await expect(undo(created.id, '2026-11-16', { ...previous, recurrence: null })).rejects.toThrow(ALARM_SPLIT_CHANGED);
    expect(fake.rows.has(created.id)).toBe(true);
  });

  it('refuses when the new alarm no longer exists, and rolls back a failed write', async () => {
    store(MONDAYS);
    const previous = { ...fake.rows.get('alarm')! };
    const created = (await split('alarm', '2026-11-16')) as unknown as AlarmRow;
    const ended = fake.rows.get('alarm');
    const next = fake.rows.get(created.id);
    // The alarm fails to be written once the new one is deleted: the new one is back, the alarm as it was.
    fake.failUpdate = true;
    await expect(undo(created.id, '2026-11-16', previous)).rejects.toThrow('Échec de l’enregistrement');
    expect(fake.rows.get(created.id)).toBe(next);
    expect(fake.rows.get('alarm')).toBe(ended);
    fake.failUpdate = false;
    fake.rows.delete(created.id);
    await expect(undo(created.id, '2026-11-16', previous)).rejects.toThrow('Alarme introuvable.');
  });
});
