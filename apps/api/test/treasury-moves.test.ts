import { describe, expect, it } from 'vitest';
import { copiedSource, movedLines, relativePercent, resolvedLinks, withOwnParts, type SourceEntry, type SourceLine } from '../src/services/treasury/treasury-moves';

// Entries put into the split of another one (`docs/business-rules/finances/treasury.md`, « Mettre dans une
// répartition »): what lines they become, and where their links go.

/**
 * An entry moved, not split, of −40 € on 3 November 2026.
 * @param {Partial<SourceEntry>} fields Its fields.
 * @returns {SourceEntry} Entry.
 */
const entry = (fields: Partial<SourceEntry> = {}): SourceEntry => ({
  id: 'e1',
  label: 'Librairie',
  date: '2026-11-03',
  amount: -40,
  note: null,
  categoryIds: ['books'],
  contextId: 'holidays',
  projectId: null,
  counterpartyId: 'shop',
  url: 'https://shop.example/order',
  libraryDocumentIds: ['receipt'],
  projectResourceIds: [],
  linkedEntryIds: [],
  linkedLineIds: [],
  realized: null,
  pointed: false,
  lines: [],
  ...fields,
});

/**
 * A line of a split entry.
 * @param {Partial<SourceLine>} fields Its fields.
 * @returns {SourceLine} Line.
 */
const line = (fields: Partial<SourceLine>): SourceLine => ({
  id: 'l1',
  label: null,
  mode: 'AMOUNT',
  value: -10,
  memberId: null,
  relationId: null,
  loan: false,
  date: null,
  categoryIds: [],
  contextId: null,
  projectId: null,
  counterpartyId: null,
  url: null,
  libraryDocumentIds: [],
  projectResourceIds: [],
  linkedLineIds: [],
  linkedEntryIds: [],
  realized: null,
  pointed: false,
  ...fields,
});

/** The entry taking them: −150 € on 30 November 2026. */
const TARGET = { date: '2026-11-30', amount: -150 };

describe('lines of an entry moved into a split', () => {
  it('an entry not split: one line of its label, amount, fields and day (none on the day of the target)', () => {
    const [moved] = movedLines(entry({ realized: { forecastId: 'rent', date: '2026-11-05', part: 'WHOLE' as const, lineId: null, expected: null } }), TARGET);
    expect(moved).toMatchObject({
      from: ['e1'],
      label: 'Librairie',
      value: -40,
      date: '2026-11-03',
      categoryIds: ['books'],
      contextId: 'holidays',
      counterpartyId: 'shop',
      url: 'https://shop.example/order',
      libraryDocumentIds: ['receipt'],
      realized: { forecastId: 'rent', date: '2026-11-05', part: 'WHOLE' as const, lineId: null, expected: null },
    });
    expect(movedLines(entry(), { ...TARGET, date: '2026-11-03' })[0].date).toBeNull();
  });

  it('a split entry: a line for each of its lines (percentages applied), then what they leave', () => {
    const lines = movedLines(
      entry({
        amount: -100,
        categoryIds: [],
        lines: [line({ id: 'l1', label: 'Livre', value: -30, date: '2026-11-01', categoryIds: ['books'] }), line({ id: 'l2', mode: 'PERCENT', value: 50, memberId: 'paul', counterpartyId: 'other' })],
      }),
      TARGET,
    );
    expect(lines.map((item) => [item.label, item.value, item.date, item.counterpartyId])).toEqual([
      ['Livre', -30, '2026-11-01', 'shop'],
      // No label of its own: that of the entry; its own counterparty kept.
      ['Librairie', -50, '2026-11-03', 'other'],
      // « Non réparti »: a line of the entry's label, without categories.
      ['Librairie', -20, '2026-11-03', 'shop'],
    ]);
    expect(lines[1].memberId).toBe('paul');
    expect(lines[2].categoryIds).toEqual([]);
    // The entry as a whole (the links to it: to what its lines leave): the line of what they leave.
    expect(lines[0].from).toEqual(['l1']);
    expect(lines[2].from).toEqual(['e1']);
  });

  it('a split entry: the lines linked to what its lines leave go to the line of what they leave; fully split, dropped (they offset nothing)', () => {
    const lines = movedLines(entry({ amount: -100, categoryIds: [], linkedLineIds: ['mirror'], lines: [line({ id: 'l1', value: -30 })] }), TARGET);
    expect(lines.map((item) => item.linkedLineIds)).toEqual([[], ['mirror']]);
    const full = movedLines(entry({ amount: -30, categoryIds: [], linkedLineIds: ['mirror'], lines: [line({ id: 'l1', value: -30 })] }), TARGET);
    expect(full.map((item) => [item.from, item.linkedLineIds])).toEqual([[['l1'], []]]);
  });

  it('an entry realizing an occurrence, whose every line realizes one too: refused, not lost', () => {
    const realized = { forecastId: 'rent', date: '2026-11-05', part: 'WHOLE' as const, lineId: null, expected: null };
    expect(() => movedLines(entry({ amount: -10, realized, lines: [line({ value: -10, realized: { ...realized, forecastId: 'sub' } })] }), TARGET)).toThrow(
      '« Librairie » réalise une prévision et chacune de ses lignes aussi',
    );
  });

  it('a split entry fully split: no line for « non réparti »', () => {
    expect(movedLines(entry({ amount: -10, lines: [line({ value: -10 })] }), TARGET)).toHaveLength(1);
  });

  it('a target not split yet gives its documents and links to the first line; the lines keep their own values', () => {
    const lines = withOwnParts(movedLines(entry({ categoryIds: [], contextId: null }), TARGET), {
      libraryDocumentIds: ['statement'],
      projectResourceIds: [],
      linkedEntryIds: ['x'],
      linkedLineIds: [],
    });
    expect(lines[0]).toMatchObject({ categoryIds: [], contextId: null, projectId: null, libraryDocumentIds: ['receipt', 'statement'], linkedEntryIds: ['x'] });
  });

  it('a copy keeps what « Dupliquer » keeps: neither links, nor occurrence realized, nor description', () => {
    const source = entry({
      note: 'Ticket',
      linkedEntryIds: ['x'],
      realized: { forecastId: 'rent', date: '2026-11-05', part: 'WHOLE' as const, lineId: null, expected: null },
      amount: -40,
      lines: [line({ value: -40, linkedLineIds: ['y'], realized: { forecastId: 'sub', date: '2026-11-10', part: 'WHOLE' as const, lineId: null, expected: null }, libraryDocumentIds: ['bill'] })],
    });
    const [copied] = movedLines(copiedSource(source), TARGET);
    expect(copied).toMatchObject({ value: -40, linkedEntryIds: [], linkedLineIds: [], realized: null, libraryDocumentIds: ['bill'] });
    expect(copiedSource(source).note).toBeNull();
  });
});

describe('links of the lines moved', () => {
  it('links to entries or lines moved with them go to the lines standing for them (lines of one entry may be linked); to the target as a whole, dropped', () => {
    const lines = [
      ...movedLines(entry({ id: 'a', linkedEntryIds: ['b', 'target', 'other'], linkedLineIds: ['outside'] }), TARGET),
      ...movedLines(entry({ id: 'b', amount: -50, lines: [line({ id: 'b1', value: -40, linkedLineIds: ['targetLine', 'outside2'] })] }), TARGET),
    ];
    const links = resolvedLinks(lines, ['new-a', 'new-b1', 'new-b-rest'], { id: 'target' }, ['a', 'b']);
    // A link to the split entry « b »: to the line of what its lines leave.
    expect(links.lines.map((pair) => [...pair].sort().join(' ')).sort()).toEqual(['new-a new-b-rest', 'new-a outside', 'new-b1 outside2', 'new-b1 targetLine']);
    expect(links.entries.get('new-a')).toEqual(['other']);
  });

  it('a link to an entry moved with them that no line stands for (split, its lines leaving nothing): dropped', () => {
    const lines = [
      ...movedLines(entry({ id: 'a', amount: -40, categoryIds: [], lines: [line({ id: 'a1', value: -40 })] }), TARGET),
      ...movedLines(entry({ id: 'b', lines: [line({ id: 'b1', value: -40, linkedEntryIds: ['a', 'other'] })] }), TARGET),
    ];
    const links = resolvedLinks(lines, ['new-a1', 'new-b1'], { id: 'target' }, ['a', 'b']);
    expect(links.lines).toEqual([]);
    expect(links.entries.get('new-b1')).toEqual(['other']);
  });
});

describe('a line in percent of no amount once rounded', () => {
  it('is kept, in percent of the target, of the same share', () => {
    const [kept] = movedLines(entry({ amount: -1, lines: [line({ mode: 'PERCENT', value: 0.1 })] }), TARGET);
    expect(kept).toMatchObject({ mode: 'PERCENT', value: 0.00067 });
    expect(relativePercent(0.001, 1, 1000)).toBe(0.00001);
  });
});

describe('pointing of the lines moved', () => {
  it('an entry not split: its pointing goes to its line', () => {
    expect(movedLines(entry({ pointed: true }), TARGET)[0].pointed).toBe(true);
    expect(movedLines(entry(), TARGET)[0].pointed).toBe(false);
  });

  it('a split entry: each line keeps its own pointing, what they leave takes the entry’s', () => {
    const lines = movedLines(entry({ amount: -100, pointed: true, lines: [line({ id: 'a', value: -30, pointed: false }), line({ id: 'b', value: -20, pointed: true })] }), TARGET);
    expect(lines.map((moved) => moved.pointed)).toEqual([false, true, true]);
  });

  it('a copy is not pointed, nor its lines', () => {
    const copied = copiedSource(entry({ amount: -100, pointed: true, lines: [line({ value: -30, pointed: true })] }));
    expect(movedLines(copied, TARGET).map((moved) => moved.pointed)).toEqual([false, false]);
  });
});
