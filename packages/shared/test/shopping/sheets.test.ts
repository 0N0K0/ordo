import { describe, expect, it } from 'vitest';
import { portionsMultiplier, portionsOf, sheetPortionsSchema, sheetSchema, sheetWouldLoop, unfoldSheet } from '../../src/shopping/sheets';

/** Lines of the sheets of the test: a weekend contains a suitcase × 1,5, which contains a kit × 2. */
const LINES: Record<string, { id: string; childSheetId?: string; multiplier?: number }[]> = {
  weekend: [{ id: 'skis' }, { id: 'w-suitcase', childSheetId: 'suitcase', multiplier: 1.5 }],
  suitcase: [{ id: 'socks' }, { id: 's-kit', childSheetId: 'kit', multiplier: 2 }],
  kit: [{ id: 'brush' }],
  // A loop written by hand (never by the services): left out where it closes.
  loop: [{ id: 'l-self', childSheetId: 'loop', multiplier: 3 }, { id: 'rope' }],
};

/**
 * Lines of a sheet of the test.
 * @param {string} id Sheet.
 * @returns {object[] | undefined} Lines.
 */
const linesOf = (id: string) => LINES[id];

describe('fiches dans les fiches', () => {
  it('unfolds the sheets contained, their multipliers multiplied down the tree, in their order', () => {
    expect(unfoldSheet(linesOf, 'weekend', 2).map(({ line, multiplier }) => [line.id, multiplier])).toEqual([
      ['skis', 2],
      ['socks', 3],
      ['brush', 6],
    ]);
  });

  it('leaves out a sheet met again on its own path and a sheet not known', () => {
    expect(unfoldSheet(linesOf, 'loop', 1).map(({ line }) => line.id)).toEqual(['rope']);
    expect(unfoldSheet(linesOf, 'nowhere', 1)).toEqual([]);
  });

  it('refuses the sheet itself, and a sheet that contains it even through others', () => {
    const childrenOf = (id: string) => (LINES[id] ?? []).flatMap((line) => (line.childSheetId ? [line.childSheetId] : []));
    expect(sheetWouldLoop(childrenOf, 'kit', 'kit')).toBe(true);
    expect(sheetWouldLoop(childrenOf, 'kit', 'suitcase')).toBe(true);
    expect(sheetWouldLoop(childrenOf, 'kit', 'weekend')).toBe(true);
    expect(sheetWouldLoop(childrenOf, 'weekend', 'kit')).toBe(false);
  });
});

describe('portions', () => {
  it('multiplies a sheet asked for some portions by their share of its own', () => {
    expect(portionsMultiplier(6, 4)).toBe(1.5);
    expect(portionsOf(1.5, 4)).toBe(6);
    // Rounded to the hundredth as a multiplier is stored; read back as the whole number asked.
    expect(portionsMultiplier(5, 3)).toBe(1.67);
    expect(portionsMultiplier(1, 999)).toBe(0.25);
    expect(portionsOf(portionsMultiplier(5, 3), 3)).toBe(5);
    expect(portionsOf(1.6, 3)).toBe(4.8);
  });

  it('takes a whole number of portions from 1 to 999, or none', () => {
    expect(sheetSchema.parse({ label: 'Crêpes', note: null, projectId: null, categoryIds: [] }).portions).toBeNull();
    expect(sheetPortionsSchema.safeParse(4).success).toBe(true);
    expect(sheetPortionsSchema.safeParse(null).success).toBe(true);
    expect(sheetPortionsSchema.safeParse(2.5).error?.issues[0].message).toBe('Nombre entier attendu.');
    expect(sheetPortionsSchema.safeParse(0).error?.issues[0].message).toBe('1 au moins.');
    expect(sheetPortionsSchema.safeParse(1000).error?.issues[0].message).toBe('999 au plus.');
  });
});
