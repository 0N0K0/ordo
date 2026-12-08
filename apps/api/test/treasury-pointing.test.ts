import { describe, expect, it } from 'vitest';
import { unpointedBy } from '../src/services/treasury/treasury-pointing';

// What a change of an entry unpoints (`docs/business-rules/finances/treasury.md`, « Pointage »).

/** A pointed actual entry of −100 € on 3 November 2026, a pointed line of −30 € and a pointed line of 50 % on its own day. */
const STORED = {
  status: 'ACTUAL' as const,
  accountId: 'bank',
  date: '2026-11-03',
  amount: -100,
  pointed: true,
  lines: [
    { id: 'fixed', mode: 'AMOUNT' as const, value: -30, date: null, pointed: true },
    { id: 'share', mode: 'PERCENT' as const, value: 50, date: '2026-11-01', pointed: true },
  ],
};

describe('what a change of an entry unpoints', () => {
  it('nothing when neither its account, day nor amount changes (a label)', () => {
    expect(unpointedBy(STORED, STORED)).toEqual({ entry: false, lineIds: [] });
  });

  it('its amount: the entry and its lines in percent; a line in amount stays', () => {
    expect(unpointedBy(STORED, { ...STORED, amount: -120 })).toEqual({ entry: true, lineIds: ['share'] });
  });

  it('its day: the entry and its lines without a day of their own', () => {
    expect(unpointedBy(STORED, { ...STORED, date: '2026-11-04' })).toEqual({ entry: true, lineIds: ['fixed'] });
  });

  it('its account: the entry only', () => {
    expect(unpointedBy(STORED, { ...STORED, accountId: 'savings' })).toEqual({ entry: true, lineIds: [] });
  });

  it('a line whose amount or own day changes: that line only, the entry stays pointed', () => {
    const lines = [
      { id: 'fixed', mode: 'AMOUNT' as const, value: -35, date: null },
      { id: 'share', mode: 'PERCENT' as const, value: 50, date: '2026-11-02' },
    ];
    expect(unpointedBy(STORED, { ...STORED, lines })).toEqual({ entry: false, lineIds: ['fixed', 'share'] });
  });

  it('a line whose unit changes but not its amount stays pointed', () => {
    const lines = [STORED.lines[0], { id: 'share', mode: 'AMOUNT' as const, value: -50, date: '2026-11-01' }];
    expect(unpointedBy(STORED, { ...STORED, lines })).toEqual({ entry: false, lineIds: [] });
  });

  it('turned forecast: the entry and all its lines', () => {
    expect(unpointedBy(STORED, { ...STORED, status: 'FORECAST' })).toEqual({ entry: true, lineIds: ['fixed', 'share'] });
  });

  it('something not pointed stays so', () => {
    const unpointed = { ...STORED, pointed: false, lines: STORED.lines.map((line) => ({ ...line, pointed: false })) };
    expect(unpointedBy(unpointed, { ...STORED, amount: -1 })).toEqual({ entry: false, lineIds: [] });
  });
});
