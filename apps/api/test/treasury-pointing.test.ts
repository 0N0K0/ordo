import { DEFAULT_RECURRENCE, ruleApart } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { unpointedBy } from '../src/services/treasury/treasury-unpointed';

// What a change of an entry unpoints (`docs/business-rules/finances/treasury.md`, « Pointage »).

/** A pointed actual entry of −100 € on 3 November 2026, a pointed line of −30 € and a pointed line of 50 % on its own day. */
const STORED = {
  status: 'ACTUAL' as const,
  accountId: 'bank',
  date: '2026-11-03',
  amount: -100,
  pointed: true,
  pointedDays: [] as string[],
  lines: [
    { id: 'fixed', mode: 'AMOUNT' as const, value: -30, date: null, pointed: true, pointedDays: [] as string[] },
    { id: 'share', mode: 'PERCENT' as const, value: 50, date: '2026-11-01', pointed: true, pointedDays: [] as string[] },
  ],
};

/** « Tous les mois » from 3 November 2026, as stored. */
const MONTHLY = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' });

/** Nothing of the occurrences of a repeated forecast unpointed. */
const NO_DAYS = { days: [], lineDays: [] };

describe('what a change of an entry unpoints', () => {
  it('nothing when neither its account, day nor amount changes (a label)', () => {
    expect(unpointedBy(STORED, STORED)).toEqual({ entry: false, lineIds: [], ...NO_DAYS });
  });

  it('its amount: the entry and its lines in percent; a line in amount stays', () => {
    expect(unpointedBy(STORED, { ...STORED, amount: -120 })).toEqual({ entry: true, lineIds: ['share'], ...NO_DAYS });
  });

  it('its day: the entry and its lines without a day of their own', () => {
    expect(unpointedBy(STORED, { ...STORED, date: '2026-11-04' })).toEqual({ entry: true, lineIds: ['fixed'], ...NO_DAYS });
  });

  it('its account: the entry only', () => {
    expect(unpointedBy(STORED, { ...STORED, accountId: 'savings' })).toEqual({ entry: true, lineIds: [], ...NO_DAYS });
  });

  it('a line whose amount or own day changes: that line only, the entry stays pointed', () => {
    const lines = [
      { id: 'fixed', mode: 'AMOUNT' as const, value: -35, date: null },
      { id: 'share', mode: 'PERCENT' as const, value: 50, date: '2026-11-02' },
    ];
    expect(unpointedBy(STORED, { ...STORED, lines })).toEqual({ entry: false, lineIds: ['fixed', 'share'], ...NO_DAYS });
  });

  it('a line whose unit changes but not its amount stays pointed', () => {
    const lines = [STORED.lines[0], { id: 'share', mode: 'AMOUNT' as const, value: -50, date: '2026-11-01' }];
    expect(unpointedBy(STORED, { ...STORED, lines })).toEqual({ entry: false, lineIds: [], ...NO_DAYS });
  });

  it('turned simple forecast: still what is on the statement, nothing unpointed', () => {
    expect(unpointedBy(STORED, { ...STORED, status: 'FORECAST' })).toEqual({ entry: false, lineIds: [], ...NO_DAYS });
  });

  it('turned repeated forecast: the entry and all its lines (it is pointed occurrence by occurrence)', () => {
    expect(unpointedBy(STORED, { ...STORED, status: 'FORECAST', ...MONTHLY })).toEqual({ entry: true, lineIds: ['fixed', 'share'], ...NO_DAYS });
  });

  it('something not pointed stays so', () => {
    const unpointed = { ...STORED, pointed: false, lines: STORED.lines.map((line) => ({ ...line, pointed: false })) };
    expect(unpointedBy(unpointed, { ...STORED, amount: -1 })).toEqual({ entry: false, lineIds: [], ...NO_DAYS });
  });
});

/** A repeated forecast of −100 € from 3 November 2026: its occurrences of 3 November and 3 December pointed, and the part of its lines in December. */
const REPEATED = {
  ...STORED,
  status: 'FORECAST' as const,
  ...MONTHLY,
  pointed: false,
  pointedDays: ['2026-11-03', '2026-12-03'],
  lines: STORED.lines.map((line) => ({ ...line, pointed: false, pointedDays: ['2026-12-03'] })),
};

describe('what a change of a repeated forecast unpoints, occurrence by occurrence', () => {
  it('nothing when neither its account nor the amounts of its occurrences change (a label)', () => {
    expect(unpointedBy(REPEATED, { ...REPEATED, label: 'Loyer' } as typeof REPEATED)).toEqual({ entry: false, lineIds: [], ...NO_DAYS });
  });

  it('its amount: every occurrence and the part of its lines in percent; a line in amount stays', () => {
    expect(unpointedBy(REPEATED, { ...REPEATED, amount: -120 })).toEqual({ entry: false, lineIds: [], days: ['2026-11-03', '2026-12-03'], lineDays: [{ lineId: 'share', day: '2026-12-03' }] });
  });

  it('an occurrence « modifiée » keeps its own amount: only the other one is unpointed', () => {
    const changed = { ...REPEATED, exceptions: [{ date: '2026-12-03', kind: 'MOVED' as const, amount: -100 }] };
    expect(unpointedBy(changed, { ...changed, amount: -120 }).days).toEqual(['2026-11-03']);
  });

  it('an occurrence « annulée »: that occurrence and the part of its lines in it', () => {
    const cancelled = { ...REPEATED, exceptions: [{ date: '2026-12-03', kind: 'CANCELLED' as const }] };
    expect(unpointedBy(REPEATED, cancelled)).toEqual({ entry: false, lineIds: [], days: ['2026-12-03'], lineDays: [{ lineId: 'fixed', day: '2026-12-03' }, { lineId: 'share', day: '2026-12-03' }] });
  });

  it('its first day moved off these days: every occurrence; its account: every occurrence, its lines stay', () => {
    expect(unpointedBy(REPEATED, { ...REPEATED, date: '2026-11-04' }).days).toEqual(['2026-11-03', '2026-12-03']);
    expect(unpointedBy(REPEATED, { ...REPEATED, accountId: 'savings' })).toEqual({ entry: false, lineIds: [], days: ['2026-11-03', '2026-12-03'], lineDays: [] });
  });

  it('no longer repeated: every occurrence and every part of its lines', () => {
    expect(unpointedBy(REPEATED, { ...REPEATED, recurrence: null })).toEqual({
      entry: false,
      lineIds: [],
      days: ['2026-11-03', '2026-12-03'],
      lineDays: [
        { lineId: 'fixed', day: '2026-12-03' },
        { lineId: 'share', day: '2026-12-03' },
      ],
    });
  });
});
