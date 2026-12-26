import { describe, expect, it } from 'vitest';
import { cardDebitDay, movesAccount, occurrenceDebitMonth } from '../../src/treasury/cards';
import { CARD_REQUIRED, DEBIT_MONTH_BEFORE_DATE, DEBIT_MONTH_REQUIRED, debitMonthBefore, REPEATED_DEBIT_MONTH, treasuryEntrySchema } from '../../src/treasury/treasury';
import { DEFAULT_RECURRENCE, ruleApart, storedRepetition } from '../../src/dates/recurrence';

// Deferred debit cards (`docs/business-rules/finances/treasury.md`, « Cartes à débit différé »).

/** « Tous les mois » from its first day, its rhythm alone. */
const MONTHLY = ruleApart({ ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' }).recurrence;

/** A movement as the schema reads it, its other fields empty. */
const ENTRY = {
  accountId: 'account',
  status: 'ACTUAL' as const,
  date: '2026-11-20',
  valueDate: null,
  label: 'Librairie',
  amount: -30,
  methodId: null,
  clientId: null,
  counterpartyId: null,
  projectId: null,
  note: null,
  recurrence: null,
  allocations: [],
  linkedEntryIds: [],
  libraryDocumentIds: [],
  projectResourceIds: [],
};

/**
 * Messages of the refusals of a movement.
 * @param {object} changes Fields over `ENTRY`.
 * @returns {string[]} Messages.
 */
const refusals = (changes: object) => {
  const parsed = treasuryEntrySchema.safeParse({ ...ENTRY, ...changes });
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
};

describe('day of debit of a card in a month (`cardDebitDay`)', () => {
  it('is its day, the last day of a month that has not that day', () => {
    expect(cardDebitDay('2026-11', 5)).toBe('2026-11-05');
    expect(cardDebitDay('2026-02', 31)).toBe('2026-02-28');
    expect(cardDebitDay('2026-11', 31)).toBe('2026-11-30');
  });
});

describe('month of debit of an occurrence (`occurrenceDebitMonth`)', () => {
  it('is that of an actual entry or a simple forecast', () => {
    expect(occurrenceDebitMonth({ date: '2026-11-20', debitMonth: '2026-12', rule: null }, '2026-11-20')).toBe('2026-12');
  });

  it('follows the choice of a repeated forecast, the same month or the next one, for each occurrence', () => {
    const rule = storedRepetition(MONTHLY, []);
    expect(occurrenceDebitMonth({ date: '2026-11-20', debitMonth: '2026-11', rule }, '2027-01-20')).toBe('2027-01');
    expect(occurrenceDebitMonth({ date: '2026-11-20', debitMonth: '2026-12', rule }, '2027-01-20')).toBe('2027-02');
    expect(occurrenceDebitMonth({ date: '2026-11-20', debitMonth: '2026-12', rule }, '2027-12-20')).toBe('2028-01');
  });

  it('is the month an exception « modifiée » gives', () => {
    const rule = storedRepetition(MONTHLY, [{ date: '2027-01-20', kind: 'MOVED', debitMonth: '2027-03' }]);
    expect(occurrenceDebitMonth({ date: '2026-11-20', debitMonth: '2026-11', rule }, '2027-01-20')).toBe('2027-03');
    expect(occurrenceDebitMonth({ date: '2026-11-20', debitMonth: '2026-11', rule }, '2027-02-20')).toBe('2027-02');
  });
});

describe('a movement on a card (`treasuryEntrySchema`)', () => {
  it('has its card and its month of debit, both or neither', () => {
    expect(refusals({ cardId: 'card' })).toEqual([DEBIT_MONTH_REQUIRED]);
    expect(refusals({ debitMonth: '2026-12' })).toEqual([CARD_REQUIRED]);
    expect(refusals({ cardId: 'card', debitMonth: '2026-12' })).toEqual([]);
    expect(refusals({ cardId: 'card', debitMonth: '2026-12-01' })).toEqual(['Mois invalide.']);
  });

  it('repeated, is debited the month of its occurrences or the next one', () => {
    const forecast = { status: 'FORECAST', recurrence: MONTHLY, cardId: 'card' };
    expect(refusals({ ...forecast, debitMonth: '2026-11' })).toEqual([]);
    expect(refusals({ ...forecast, debitMonth: '2026-12' })).toEqual([]);
    expect(refusals({ ...forecast, debitMonth: '2027-01' })).toEqual([REPEATED_DEBIT_MONTH]);
    expect(refusals({ ...forecast, debitMonth: '2026-10' })).toEqual([REPEATED_DEBIT_MONTH, DEBIT_MONTH_BEFORE_DATE]);
    // Not repeated: any month from the month of its day.
    expect(refusals({ cardId: 'card', debitMonth: '2027-03' })).toEqual([]);
  });

  it('is never debited before the month of its day, nor an occurrence « modifiée » before the day it takes place on', () => {
    expect(refusals({ cardId: 'card', debitMonth: '2026-10' })).toEqual([DEBIT_MONTH_BEFORE_DATE]);
    const forecast = { status: 'FORECAST', recurrence: MONTHLY, cardId: 'card', debitMonth: '2026-11' };
    expect(refusals({ ...forecast, exceptions: [{ date: '2027-01-20', kind: 'MOVED', debitMonth: '2026-12' }] })).toEqual([DEBIT_MONTH_BEFORE_DATE]);
    expect(refusals({ ...forecast, exceptions: [{ date: '2027-01-20', kind: 'MOVED', startDate: '2027-02-02', debitMonth: '2027-01' }] })).toEqual([DEBIT_MONTH_BEFORE_DATE]);
    expect(refusals({ ...forecast, exceptions: [{ date: '2027-01-20', kind: 'MOVED', debitMonth: '2027-01' }] })).toEqual([]);
    expect(debitMonthBefore('2026-10', '2026-11-01')).toBe(true);
    expect(debitMonthBefore('2026-11', '2026-11-30')).toBe(false);
  });
});

describe('expected movements counted in the balance (`movesAccount`)', () => {
  it('all but those on a card, which the debit of their card stands for', () => {
    expect(movesAccount({ kind: 'FORECAST', cardId: null })).toBe(true);
    expect(movesAccount({ kind: 'FORECAST', cardId: 'card' })).toBe(false);
    expect(movesAccount({ kind: 'ACTUAL', cardId: 'card' })).toBe(false);
    expect(movesAccount({ kind: 'CARD_DEBIT', cardId: 'card' })).toBe(true);
    expect(movesAccount({ kind: 'INVOICE' })).toBe(true);
  });
});
