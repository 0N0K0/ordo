import { describe, expect, it } from 'vitest';
import { keptText, transferBlocked, transferDefaults, transferredText, transferTargetKind, type TransferOrigin } from '../src/features/treasury/lib/line-transfers';

/** « Courses » −100 €: « Glace » −30 € bought on 30 October, 20 %, « Pain » −10 €. */
const SHOPPING: TransferOrigin = {
  id: 'courses',
  label: 'Courses',
  date: '2026-11-03',
  amount: -100,
  accountId: 'current',
  status: 'ACTUAL',
  lines: [
    { id: 'ice', mode: 'AMOUNT', value: -30, date: '2026-10-30' },
    { id: 'share', mode: 'PERCENT', value: 20, date: null },
    { id: 'bread', mode: 'AMOUNT', value: -10, date: null },
  ],
};

describe('lines transferred', () => {
  it('a new entry starts with the account of the entry, the day of the first line chosen, the total of the lines', () => {
    expect(transferDefaults(SHOPPING, ['share', 'ice'])).toEqual({ accountId: 'current', date: '2026-10-30', amount: -50 });
    // The first line chosen without a day of its own: the day of the entry.
    expect(transferDefaults(SHOPPING, ['bread', 'share'])).toEqual({ accountId: 'current', date: '2026-11-03', amount: -30 });
  });

  it('lines of an actual entry go into an actual entry; lines of a forecast, a forecast not repeated too', () => {
    expect(transferTargetKind(SHOPPING)).toBe('actual');
    expect(transferTargetKind({ status: 'FORECAST' })).toBe('notRepeated');
  });

  it('toasts one line by its label, several (or one without label) by their count', () => {
    expect(transferredText([{ label: 'Glace' }], 'Glacier')).toBe('« Glace » transférée dans « Glacier ».');
    expect(transferredText([{ label: null }], 'Glacier')).toBe('1 ligne transférée dans « Glacier ».');
    expect(transferredText([{ label: 'Glace' }, { label: null }], 'Glacier')).toBe('2 lignes transférées dans « Glacier ».');
  });

  it('tells what the lines keep and that the entry keeps its amount', () => {
    expect(keptText([{ label: 'Glace' }], 'Courses', -30)).toMatch(/^La ligne « Glace » de « Courses » \(.*30,00.*\) garde tout ce qu’elle porte : .* « Courses » garde son montant : ce qu’elle répartissait redevient non réparti\.$/);
    expect(keptText([{ label: 'Glace' }, { label: null }], 'Courses', -50)).toMatch(/^Les 2 lignes de « Courses » .* gardent tout ce qu’elles portent/);
  });

  it('is disabled on an archived entry, a draft forecast and a repeated forecast, telling why', () => {
    expect(transferBlocked(SHOPPING)).toBeNull();
    expect(transferBlocked({ archived: true })).toBe('Élément archivé : restaurez-le pour le modifier.');
    expect(transferBlocked({ draft: true })).toBe('Prévision en brouillon : rendez-la active pour la mettre dans une répartition.');
    expect(transferBlocked({ recurrence: { frequency: 'MONTHLY' } })).toBe('Les lignes d’une prévision répétée ne se transfèrent pas : elles répartissent toutes ses occurrences.');
  });
});
