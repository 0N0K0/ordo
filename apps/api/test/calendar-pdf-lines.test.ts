import { CALENDAR_BLOCK_LINES_MAX } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { blockText, calendarPdfItemSchema } from '../src/services/calendar/calendar-pdf';

/** A block at hours of the week, with the fields chosen by the view. */
const BLOCK = { label: 'Réunion', start: '2026-12-01T09:00', end: '2026-12-01T10:00', lines: ['Projet Ordo', 'Lieu : Salle 2'] };

describe('blockText: text of a block at hours in the PDF', () => {
  it('writes the label, its hours when the block is tall enough, then a line per field', () => {
    expect(blockText(BLOCK, 40)).toBe('Réunion\n09:00–10:00\nProjet Ordo\nLieu : Salle 2');
    expect(blockText(BLOCK, 12)).toBe('Réunion\nProjet Ordo\nLieu : Salle 2');
  });

  it('writes the label and its hours alone without field', () => {
    expect(blockText({ ...BLOCK, lines: [] }, 40)).toBe('Réunion\n09:00–10:00');
  });
});

describe('calendarPdfItemSchema: lines of the blocks', () => {
  /** An item of a week, as the app sends it. */
  const ITEM = { kind: 'event' as const, allDay: false, color: '#228be6', ...BLOCK };

  it('keeps the lines sent, none for an item sent without', () => {
    expect(calendarPdfItemSchema.parse(ITEM).lines).toEqual(BLOCK.lines);
    expect(calendarPdfItemSchema.parse({ ...ITEM, lines: undefined }).lines).toEqual([]);
  });

  it('cuts a line too long, refuses more lines than a block shows', () => {
    expect(calendarPdfItemSchema.parse({ ...ITEM, lines: ['x'.repeat(5000)] }).lines[0].length).toBeLessThan(5000);
    expect(calendarPdfItemSchema.safeParse({ ...ITEM, lines: Array.from({ length: CALENDAR_BLOCK_LINES_MAX + 1 }, (_, index) => `Ligne ${index}`) }).success).toBe(false);
  });
});

describe('calendarPdfItemSchema: edges of an item', () => {
  /** An item of a week, as the app sends it. */
  const ITEM = { kind: 'event' as const, allDay: false, color: '#228be6', ...BLOCK };

  it('draws an item filled, without edge, unless told: its outline alone, its calendar edge, its dots', () => {
    expect(calendarPdfItemSchema.parse(ITEM)).toMatchObject({ outline: false, edge: null, dotted: false });
    expect(calendarPdfItemSchema.parse({ ...ITEM, outline: true, edge: '#fa5252', dotted: true })).toMatchObject({ outline: true, edge: '#fa5252', dotted: true });
    expect(calendarPdfItemSchema.safeParse({ ...ITEM, edge: 'rouge' }).success).toBe(false);
  });
});
