import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markAlarmFired } from '../src/services/tasks/alarms';

// The fake table of alarms: the last ring of each, written as `updateMany` filters it.
const fake = vi.hoisted(() => ({ rows: new Map<string, { lastFiredAt: Date | null }>() }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: {
    alarm: {
      updateMany: async ({ where, data }: { where: { id: string; OR: [{ lastFiredAt: null }, { lastFiredAt: { lt: Date } }] }; data: { lastFiredAt: Date } }) => {
        const row = fake.rows.get(where.id);
        if (!row || (row.lastFiredAt && row.lastFiredAt >= where.OR[1].lastFiredAt.lt)) return { count: 0 };
        row.lastFiredAt = data.lastFiredAt;
        return { count: 1 };
      },
    },
  },
}));

const EARLY = new Date('2026-11-16T09:00:00Z');
const LATE = new Date('2026-11-23T09:00:00Z');

beforeEach(() => {
  fake.rows = new Map([['alarm', { lastFiredAt: null }]]);
});

describe('Record of a ring (`markAlarmFired`)', () => {
  it('only moves forward: an earlier ring recorded after a later one changes nothing', async () => {
    await markAlarmFired('alarm', EARLY);
    expect(fake.rows.get('alarm')!.lastFiredAt).toEqual(EARLY);
    await markAlarmFired('alarm', LATE);
    await markAlarmFired('alarm', EARLY);
    expect(fake.rows.get('alarm')!.lastFiredAt).toEqual(LATE);
  });

  it('two rings recorded at once keep the later one', async () => {
    await Promise.all([markAlarmFired('alarm', LATE), markAlarmFired('alarm', EARLY)]);
    expect(fake.rows.get('alarm')!.lastFiredAt).toEqual(LATE);
  });

  it('an alarm deleted meanwhile: nothing recorded, no error', async () => {
    await expect(markAlarmFired('gone', EARLY)).resolves.toBeUndefined();
  });

  it('refuses a moment more than a minute ahead', async () => {
    await expect(markAlarmFired('alarm', new Date(Date.now() + 120_000))).rejects.toThrow('Moment invalide.');
    expect(fake.rows.get('alarm')!.lastFiredAt).toBeNull();
  });
});
