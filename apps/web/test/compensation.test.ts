import { describe, expect, it } from 'vitest';
import type { AnyEntry } from '../src/features/treasury/lib/entry-env';
import { compensationPrefill, mirrorLines, mirrorText } from '../src/features/treasury/lib/compensation';
import type { EntryValues } from '../src/features/treasury/lib/entry-values';
import { directionChange } from '../src/features/treasury/lib/entry-patch';

/** Nothing archived. */
const NONE = new Set<string>();

/** An expense of −30 € advanced on 3 November 2026. */
const EXPENSE = { id: 'e', accountId: 'current', label: 'Frais avancés', date: '2026-11-03', amount: -30, categoryIds: ['travel'], lines: [] } as unknown as AnyEntry;

/** Shopping of −100 €: −60 € for Paul (a loan), 10 % for the household, a refund of +5 € and a percentage rounding to 0 cents; −35 € not split. */
const SHOPPING = {
  id: 's',
  accountId: 'current',
  label: 'Courses',
  date: '2026-11-03',
  amount: -100,
  categoryIds: [],
  lines: [
    {
      id: 'paul',
      label: 'Pour Paul',
      mode: 'AMOUNT',
      value: -60,
      memberId: null,
      relationId: 'paul',
      loan: true,
      date: '2026-11-01',
      categoryIds: ['food'],
      contextId: 'holidays',
      projectId: 'trip',
      counterpartyId: 'shop',
      url: 'https://example.org',
      pointed: true,
      documents: [{ id: 'receipt', source: 'LIBRARY' }],
      linkedLines: [{ id: 'other' }],
      linkedEntries: [{ id: 'elsewhere' }],
    },
    { id: 'home', label: null, mode: 'PERCENT', value: 10, memberId: 'me', relationId: null, loan: false, categoryIds: [], contextId: null, projectId: null, counterpartyId: null },
    { id: 'refund', label: 'Avoir', mode: 'AMOUNT', value: 5, memberId: null, relationId: null, loan: false, categoryIds: [], contextId: null, projectId: null, counterpartyId: null },
    { id: 'zero', label: 'Arrondi', mode: 'PERCENT', value: 0.004, memberId: null, relationId: null, loan: false, categoryIds: [], contextId: null, projectId: null, counterpartyId: null },
  ],
} as unknown as AnyEntry;

describe('créer une compensation', () => {
  it('of an entry: a forecast of the opposite amount, same account and categories, today, linked to it; nothing else', () => {
    const { values, links } = compensationPrefill(EXPENSE, null, '2026-12-08');
    expect(values).toEqual({
      status: 'FORECAST',
      accountId: 'current',
      date: '2026-12-08',
      valueDate: '2026-12-08',
      label: 'Compensation : Frais avancés',
      direction: 'IN',
      amount: 30,
      categoryIds: ['travel'],
      linkedEntryIds: ['e'],
    });
    expect(links).toEqual([{ kind: 'entry', id: 'e', entryLabel: 'Frais avancés', date: '2026-11-03', label: null, amount: -30 }]);
  });

  it('of a line: its label (else the entry’s), amount and categories, linked to the line', () => {
    const { values } = compensationPrefill(EXPENSE, { id: 'l', label: null, amount: 12.5, categoryIds: ['gift'] }, '2026-12-08');
    expect(values).toMatchObject({ label: 'Compensation : Frais avancés', direction: 'OUT', amount: 12.5, categoryIds: ['gift'], linkedEntryIds: [], linkedLineIds: ['l'] });
  });

  it('a long label is cut to fit', () => {
    expect(compensationPrefill({ ...EXPENSE, label: 'x'.repeat(250) } as AnyEntry, null, '2026-12-08').values.label).toHaveLength(250);
  });

  it('of a split entry: split in mirror, its own fields kept on the entry only, no link of the entry itself', () => {
    const { values, links } = compensationPrefill(SHOPPING, null, '2026-12-08');
    expect(values).toMatchObject({ label: 'Compensation : Courses', direction: 'IN', amount: 100, categoryIds: [], linkedEntryIds: [] });
    expect(values).not.toHaveProperty('linkedLineIds');
    expect(values.lines).toHaveLength(4);
    expect(links).toEqual([]);
  });
});

describe('lignes miroirs d’une compensation', () => {
  it('one opposite line per line (in amount, values relative to the money in of the compensation), linked to it; what is not split: a line of its own, linked to what the entry’s lines leave', () => {
    const lines = mirrorLines(SHOPPING, NONE);
    expect(lines.map((line) => [line.label, line.mode, line.value, line.linkedLineIds, line.linkedEntryIds])).toEqual([
      ['Pour Paul', 'AMOUNT', 60, ['paul'], []],
      [null, 'AMOUNT', 10, ['home'], []],
      // A refund in the shopping: money out in the compensation.
      ['Avoir', 'AMOUNT', -5, ['refund'], []],
      ['Courses', 'AMOUNT', 35, [], ['s']],
    ]);
    expect(lines[3]).toMatchObject({ categoryIds: [], memberId: null, relationId: null, contextId: null });
    expect(lines[3].links).toEqual([{ kind: 'entry', id: 's', entryLabel: 'Courses', date: '2026-11-03', label: 'Non réparti', amount: -35 }]);
    expect(lines[0].links).toEqual([{ kind: 'line', id: 'paul', entryLabel: 'Courses', date: '2026-11-03', label: 'Pour Paul', amount: -60 }]);
  });

  it('keeps the beneficiary (loan included), categories, context, project and counterparty; not the own day, page, documents nor other links', () => {
    expect(mirrorLines(SHOPPING, NONE)[0]).toMatchObject({
      memberId: null,
      relationId: 'paul',
      loan: true,
      categoryIds: ['food'],
      contextId: 'holidays',
      projectId: 'trip',
      counterpartyId: 'shop',
      date: null,
      url: '',
      libraryDocumentIds: [],
      projectResourceIds: [],
      linkedEntryIds: [],
      id: null,
    });
  });

  it('money in compensated: lines relative to the money out of the compensation; all split: no line for the rest', () => {
    const income = { ...SHOPPING, amount: 50, lines: [{ ...(SHOPPING.lines[2] as object), value: 50 }] } as unknown as AnyEntry;
    expect(mirrorLines(income, NONE).map((line) => line.value)).toEqual([50]);
    expect(compensationPrefill(income, null, '2026-12-08').values).toMatchObject({ direction: 'OUT', amount: 50 });
  });

  it('the rest left not split, unlinked, when a line for it would pass the limit of lines', () => {
    const full = { ...SHOPPING, amount: -1000, lines: Array.from({ length: 500 }, (_, index) => ({ ...(SHOPPING.lines[2] as object), id: `l${index}`, value: -1 })) } as unknown as AnyEntry;
    const lines = mirrorLines(full, NONE);
    expect(lines).toHaveLength(500);
    expect(lines.some((line) => line.linkedEntryIds.length > 0)).toBe(false);
  });

  it('archived categories, context, project, counterparty and relation left out (no loan without its relation)', () => {
    expect(mirrorLines(SHOPPING, new Set(['food', 'holidays', 'trip', 'shop', 'paul']))[0]).toMatchObject({
      relationId: null,
      loan: false,
      categoryIds: [],
      contextId: null,
      projectId: null,
      counterpartyId: null,
      linkedLineIds: ['paul'],
    });
  });

  it('3 × 33,33 % of −10 €: three lines of +3,33 € and +0,01 € not split, exactly the opposite', () => {
    const third = { ...(SHOPPING.lines[1] as object), mode: 'PERCENT', value: 33.33 };
    const thirds = { ...SHOPPING, amount: -10, lines: ['a', 'b', 'c'].map((id) => ({ ...third, id })) } as unknown as AnyEntry;
    const { values } = compensationPrefill(thirds, null, '2026-12-08', NONE);
    expect(values.lines?.map((line) => line.value)).toEqual([3.33, 3.33, 3.33, 0.01]);
    expect(mirrorText(values as EntryValues)).not.toContain('non réparti');
  });

  it('no line to mirror (all rounding to 0 cents): a compensation not split, without link', () => {
    const rounded = { ...SHOPPING, amount: -1, lines: [SHOPPING.lines[3]] } as unknown as AnyEntry;
    const { values, links } = compensationPrefill(rounded, null, '2026-12-08', NONE);
    expect(values).not.toHaveProperty('lines');
    expect(values).toMatchObject({ direction: 'IN', amount: 1, categoryIds: [], linkedEntryIds: [] });
    expect(links).toEqual([]);
  });
});

describe('formulaire d’une compensation en miroir', () => {
  const values = { ...compensationPrefill(SHOPPING, null, '2026-12-08', NONE).values, allocations: [], methodId: null } as EntryValues;

  it('its amount changed: what the lines leave told as typed', () => {
    expect(mirrorText(values)).toBe('Décomposé en miroir du mouvement compensé : 4 lignes de montants opposés, liées à ses lignes ; à ajuster ensuite dans sa répartition, dépliée sous le mouvement dans le tableau (« détails »).');
    expect(mirrorText({ ...values, amount: 80 })).toContain('liées à ses lignes ; non réparti : −20,00');
  });

  it('its direction changed: the lines the other way keep theirs (relative values turned round), not the others', () => {
    expect(directionChange(values, 'OUT', undefined, true).lines?.map((line) => line.value)).toEqual([60, 10, 5, 35]);
    expect(directionChange(values, 'OUT', undefined, false)).not.toHaveProperty('lines');
    expect(directionChange(values, 'IN', undefined, true)).not.toHaveProperty('lines');
  });
});
