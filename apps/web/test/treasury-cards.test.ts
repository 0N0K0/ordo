import { describe, expect, it, vi } from 'vitest';
import {
  cardChange,
  cardPeriodSearch,
  cardPrefill,
  cardRows,
  cardsTabShown,
  debitEntry,
  debitShift,
  isDebitEntry,
  periodFilter,
  putOnCardText,
  shiftedDebitMonth,
  statementDebits,
  type CardDebitOf,
} from '../src/features/treasury/lib/cards';
import { entryValues } from '../src/features/treasury/lib/entry-values';
import { entryPatch, entryPayload } from '../src/features/treasury/lib/entry-patch';
import type { AnyEntry } from '../src/features/treasury/lib/entry-env';
import { groupOnCard, lostOnMove, type MovedEntry } from '../src/features/treasury/lib/split-moves';

// The columns read the workspace (its address) when loaded.
vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

/** A card on the account « a1 », paid with « m1 ». */
const CARD = { id: 'c1', accountId: 'a1', methodId: 'm1' };

/** A debit of the card for March 2027, expected on the 5th. */
const DEBIT: CardDebitOf = {
  cardId: 'c1',
  label: 'Prélèvement de la carte Visa',
  accountId: 'a1',
  month: '2027-03',
  day: '2027-03-05',
  doneOn: null,
  date: '2027-03-05',
  status: 'FORECAST',
  amount: -60,
  archived: false,
  entries: [{ id: 'e1' }, { id: 'f1' }],
  occurrences: [{ entryId: 'f1', occurrence: '2027-03-01', amount: -20, counted: true }],
};

describe('the tab of the deferred debit cards', () => {
  it('is hidden as long as no card exists', () => {
    expect(cardsTabShown(undefined)).toBe(false);
    expect(cardsTabShown([])).toBe(false);
    expect(cardsTabShown([CARD])).toBe(true);
  });

  it('lists each debit, then its actual movements and its occurrences still expected under it, by day', () => {
    const entries = new Map<string, AnyEntry>([
      ['e1', { id: 'e1', status: 'ACTUAL', date: '2027-03-10', amount: -40 } as AnyEntry],
      ['f1', { id: 'f1', status: 'FORECAST', date: '2027-01-01', amount: -20 } as AnyEntry],
    ]);
    const rows = cardRows([DEBIT], entries);
    expect(rows.map((row) => row.key)).toEqual(['c1:2027-03', 'c1:2027-03:f1:2027-03-01', 'c1:2027-03:e1']);
    expect(rows[1]).toMatchObject({ kind: 'entry', occurrence: '2027-03-01', amount: -20 });
    expect(rows[2]).toMatchObject({ kind: 'entry', occurrence: null, amount: -40 });
  });

  it('filters the period of a card from a link: the card and the month of debit', () => {
    expect(cardPeriodSearch('c1', '2027-03', null)).toBe('?tab=cards&card=c1&month=2027-03');
    expect(cardPeriodSearch('c1', '2027-03', 'a1')).toBe('?tab=cards&card=c1&month=2027-03&account=a1');
    expect(periodFilter('c1', '2027-03').children).toEqual([
      { type: 'condition', id: 'card', field: 'card', operator: 'in', value: ['c1'] },
      { type: 'condition', id: 'debitMonth', field: 'debitMonth', operator: 'in', value: ['2027-03'] },
    ]);
  });

  it('starts a new movement on the card and the month of a debit, its account and payment method the card’s', () => {
    expect(cardPrefill(CARD, '2027-03', '2027-03-10')).toEqual({ cardId: 'c1', accountId: 'a1', methodId: 'm1', debitMonth: '2027-03' });
    // A month gone: the last day of that month (never debited before its day).
    expect(cardPrefill(CARD, '2027-02', '2027-03-10')).toMatchObject({ debitMonth: '2027-02', date: '2027-02-28' });
  });
});

describe('a movement on a card in its form', () => {
  it('takes the account and the payment method of the card, and the month of its day when it has none', () => {
    expect(cardChange(CARD, { date: '2027-03-12', debitMonth: null })).toEqual({ cardId: 'c1', accountId: 'a1', methodId: 'm1', debitMonth: '2027-03' });
    expect(cardChange(CARD, { date: '2027-03-12', debitMonth: '2027-04' })).toMatchObject({ debitMonth: '2027-04' });
  });

  it('taken off the card, keeps its account and payment method, without month of debit', () => {
    expect(cardChange(undefined, { date: '2027-03-12', debitMonth: '2027-04' })).toEqual({ cardId: null, debitMonth: null });
  });

  it('a repeated forecast is debited the same month or the next one, kept when its first day moves', () => {
    expect(debitShift({ date: '2027-03-12', debitMonth: '2027-03' })).toBe(0);
    expect(debitShift({ date: '2027-03-12', debitMonth: '2027-04' })).toBe(1);
    expect(shiftedDebitMonth('2027-12-03', 1)).toBe('2028-01');
  });

  it('sends the card and the month of debit, and keeps them on a copy', () => {
    const values = { ...entryValues(undefined, { status: 'ACTUAL', copy: false, accountId: 'a0' }), ...cardChange(CARD, { date: '2027-03-12', debitMonth: null }) };
    expect(entryPayload(values)).toMatchObject({ cardId: 'c1', debitMonth: '2027-03', accountId: 'a1', methodId: 'm1' });
    expect(entryPatch({ cardId: null, debitMonth: null }, values)).toEqual({ cardId: null, debitMonth: null });
    const copy = entryValues({ ...(entryPayload(values) as object), id: 'e1', status: 'ACTUAL', lines: [], allocations: [], linkedEntries: [], documents: [], linkedByLines: [] } as never, { status: 'ACTUAL', copy: true, accountId: 'a1' });
    expect(copy).toMatchObject({ cardId: 'c1', debitMonth: '2027-03' });
  });
});

describe('the debit of a card among the movements of its account', () => {
  it('is a read-only row on the day ticked, of its total, never a stored movement', () => {
    const row = debitEntry({ ...DEBIT, date: '2027-03-06' }, 'Compte courant');
    expect(row).toMatchObject({ date: '2027-03-06', amount: -60, accountId: 'a1', accountLabel: 'Compte courant', cardId: 'c1', debitMonth: '2027-03', lines: [] });
    expect(isDebitEntry(row)).toBe(true);
    expect(isDebitEntry({ id: 'e1' })).toBe(false);
  });
});

describe('the month of debit of an occurrence « modifiée » of a forecast on a card', () => {
  it('is kept when applied, even as its only change', async () => {
    const { withoutEmptyChanges } = await import('../src/components/recurrence/open-rule-exceptions');
    const { ruleExceptions, withExceptions } = await import('@ordo/shared');
    const rule = withExceptions({ freq: 'MONTHLY', interval: 1 } as never, [
      { date: '2027-03-01', kind: 'MOVED', debitMonth: '2027-05' },
      { date: '2027-04-01', kind: 'MOVED' },
    ]);
    expect(ruleExceptions(withoutEmptyChanges(rule)).map((exception) => exception.date)).toEqual(['2027-03-01']);
  });

  it('is an occurrence’s of a day only: dropped once its exception covers a period or is no longer « modifiée »', async () => {
    const { changedRuleException } = await import('../src/components/recurrence/exceptions');
    const day = { date: '2027-03-01', kind: 'MOVED' as const, debitMonth: '2027-05' };
    expect(changedRuleException(day, {})).toMatchObject({ debitMonth: '2027-05' });
    expect(changedRuleException(day, { to: '2027-04-30' })).not.toHaveProperty('debitMonth');
    expect(changedRuleException(day, { kind: 'CANCELLED' })).not.toHaveProperty('debitMonth');
  });
});

describe('« Pointé » of the movements', () => {
  it('is empty for the debit of a card, kept out of a filter on it', async () => {
    const { entryColumns } = await import('../src/features/treasury/lib/treasury-columns');
    const env = { settings: undefined, accounts: [], names: new Map(), paths: new Map(), payers: [], payerNames: new Map(), projectLabels: new Map(), projects: [], documents: [], archived: new Set() } as never;
    const pointed = entryColumns(env, isDebitEntry).find((column) => column.id === 'pointed')!;
    const debit = debitEntry({ ...DEBIT }, 'Compte courant');
    const filter = pointed.filter && 'value' in pointed.filter ? pointed.filter.value : undefined;
    expect(filter?.(debit)).toBeNull();
  });
});

describe('the debit of a card in the statement of its bank', () => {
  const rows = [
    { key: 0, date: '2027-03-04', amount: -60 },
    { key: 1, date: '2027-03-06', amount: -61.2 },
    { key: 2, date: '2027-03-20', amount: -60 },
    { key: 3, date: '2027-03-05', amount: 60 },
  ];

  it('is the operation of the same direction within the days, of the closest amount; the same amount ticked by default', () => {
    expect(statementDebits(rows, [DEBIT], 'a1', 7).get(0)).toEqual({ cardId: 'c1', month: '2027-03', label: DEBIT.label, amount: -60, exact: true });
    expect(statementDebits(rows.slice(1), [DEBIT], 'a1', 7).get(1)).toMatchObject({ exact: false });
  });

  it('an operation of the same amount goes to its debit, never to another one first', () => {
    const other = { ...DEBIT, cardId: 'c2', label: 'Prélèvement de la carte Mastercard', amount: -60.4 };
    const found = statementDebits(rows.slice(0, 2), [other, DEBIT], 'a1', 7);
    expect([found.get(0)?.cardId, found.get(1)?.cardId]).toEqual(['c1', 'c2']);
  });

  it('never a debit ticked already, of another account, or out of the days', () => {
    expect(statementDebits(rows, [{ ...DEBIT, doneOn: '2027-03-05' }], 'a1', 7).size).toBe(0);
    expect(statementDebits(rows, [DEBIT], 'a2', 7).size).toBe(0);
    expect(statementDebits([rows[2]], [DEBIT], 'a1', 7).size).toBe(0);
  });
});

describe('movements put on a card, or into a split', () => {
  it('tells how many were put on the card', () => {
    expect(putOnCardText([{ label: 'Livre' }], 'Visa')).toBe('« Livre » mis sur la carte « Visa ».');
    expect(putOnCardText([{ label: 'Livre' }, { label: 'Pain' }], 'Visa')).toBe('2 mouvements mis sur la carte « Visa ».');
  });

  it('a movement on a card keeps its payment method (the card’s) once a line', () => {
    const entry = { label: 'Livre', methodLabel: 'Carte', clientId: null, payerName: null, cardId: null } as unknown as MovedEntry;
    expect(lostOnMove([entry])).toEqual(['« Livre » : moyen de paiement « Carte »']);
    expect(lostOnMove([{ ...entry, cardId: 'c1' }])).toEqual([]);
  });

  it('grouped, stay on their card when all are on it, of the same month (repeated forecasts of any)', () => {
    const on = (debitMonth: string, recurrence: unknown = null) => ({ cardId: 'c1', debitMonth, recurrence }) as unknown as MovedEntry;
    expect(groupOnCard([on('2027-03'), on('2027-03'), on('2027-01', {})])).toBe(true);
    expect(groupOnCard([on('2027-03'), on('2027-04')])).toBe(false);
    expect(groupOnCard([on('2027-03'), { ...on('2027-03'), cardId: null }])).toBe(false);
  });
});
