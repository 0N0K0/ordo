import { describe, expect, it } from 'vitest';
import { coveredByStock, linesAfterStock, portionsMultiplier, portionsOf, purchaseClaim, listPortionsSchema, listSchema, listWouldLoop, unfoldList } from '../../src/shopping/lists';
import { stockedProductId } from '../../src/shopping/orders';

/** Lines of the lists of the test: a weekend contains a suitcase × 1,5, which contains a kit × 2. */
const LINES: Record<string, { id: string; childListId?: string; multiplier?: number }[]> = {
  weekend: [{ id: 'skis' }, { id: 'w-suitcase', childListId: 'suitcase', multiplier: 1.5 }],
  suitcase: [{ id: 'socks' }, { id: 's-kit', childListId: 'kit', multiplier: 2 }],
  kit: [{ id: 'brush' }],
  // A loop written by hand (never by the services): left out where it closes.
  loop: [{ id: 'l-self', childListId: 'loop', multiplier: 3 }, { id: 'rope' }],
};

/**
 * Lines of a list of the test.
 * @param {string} id List.
 * @returns {object[] | undefined} Lines.
 */
const linesOf = (id: string) => LINES[id];

describe('listes dans les listes', () => {
  it('unfolds the lists contained, their multipliers multiplied down the tree, in their order', () => {
    expect(unfoldList(linesOf, 'weekend', 2).map(({ line, multiplier }) => [line.id, multiplier])).toEqual([
      ['skis', 2],
      ['socks', 3],
      ['brush', 6],
    ]);
  });

  it('leaves out a list met again on its own path and a list not known', () => {
    expect(unfoldList(linesOf, 'loop', 1).map(({ line }) => line.id)).toEqual(['rope']);
    expect(unfoldList(linesOf, 'nowhere', 1)).toEqual([]);
  });

  it('refuses the list itself, and a list that contains it even through others', () => {
    const childrenOf = (id: string) => (LINES[id] ?? []).flatMap((line) => (line.childListId ? [line.childListId] : []));
    expect(listWouldLoop(childrenOf, 'kit', 'kit')).toBe(true);
    expect(listWouldLoop(childrenOf, 'kit', 'suitcase')).toBe(true);
    expect(listWouldLoop(childrenOf, 'kit', 'weekend')).toBe(true);
    expect(listWouldLoop(childrenOf, 'weekend', 'kit')).toBe(false);
  });
});

describe('portions', () => {
  it('multiplies a list asked for some portions by their share of its own', () => {
    expect(portionsMultiplier(6, 4)).toBe(1.5);
    expect(portionsOf(1.5, 4)).toBe(6);
    // Rounded to 5 decimals as a multiplier is stored; read back as the whole number asked.
    expect(portionsMultiplier(5, 3)).toBe(1.66667);
    expect(portionsMultiplier(1, 999)).toBe(0.25);
    expect(portionsOf(portionsMultiplier(5, 3), 3)).toBe(5);
    expect(portionsOf(1.6, 3)).toBe(4.8);
    // A multiplier typed to the hundredth reads as the whole number near it; other portions keep 5 decimals.
    expect(portionsOf(1.67, 3)).toBe(5);
    expect(portionsOf(1.12345, 3)).toBe(3.37035);
  });

  it('takes a whole number of portions from 1 to 999, or none', () => {
    expect(listSchema.parse({ label: 'Crêpes', note: null, projectId: null, categoryIds: [] }).portions).toBeNull();
    expect(listPortionsSchema.safeParse(4).success).toBe(true);
    expect(listPortionsSchema.safeParse(null).success).toBe(true);
    expect(listPortionsSchema.safeParse(2.5).error?.issues[0].message).toBe('Nombre entier attendu.');
    expect(listPortionsSchema.safeParse(0).error?.issues[0].message).toBe('1 au moins.');
    expect(listPortionsSchema.safeParse(1000).error?.issues[0].message).toBe('999 au plus.');
  });
});

describe('linesAfterStock', () => {
  it('buys what the stock lacks, list after list', () => {
    // 3 kg in stock: a list of 2 kg is covered, then a second one of 2 kg adds 1 kg.
    expect(linesAfterStock([{ wanted: null, needs: [2] }], 3)).toEqual([{ quantity: 0, shares: [0] }]);
    expect(linesAfterStock([{ wanted: null, needs: [2, 2] }], 3)).toEqual([{ quantity: 1, shares: [0, 1] }]);
    // 5 kg then 2 kg: 4 kg in all.
    expect(linesAfterStock([{ wanted: null, needs: [5, 2] }], 3)).toEqual([{ quantity: 4, shares: [2, 2] }]);
  });

  it('counts again once a list is taken out', () => {
    // The 5 kg taken out: the 2 kg left are covered.
    expect(linesAfterStock([{ wanted: null, needs: [2] }], 3)).toEqual([{ quantity: 0, shares: [0] }]);
  });

  it('takes first what a line takes (what a purchase claims), the stock covering the total', () => {
    // 3 in stock, 3 taken, a list of 2: 2 to buy.
    expect(linesAfterStock([{ wanted: 3, needs: [2] }], 3)).toEqual([{ quantity: 2, shares: [2] }]);
    // 10 in stock, 2 taken, a list of 3: covered.
    expect(linesAfterStock([{ wanted: 2, needs: [3] }], 10)).toEqual([{ quantity: 0, shares: [0] }]);
    // Over the lines of the product, in their order.
    expect(linesAfterStock([{ wanted: 2, needs: [] }, { wanted: null, needs: [3] }], 3)).toEqual([
      { quantity: 0, shares: [] },
      { quantity: 2, shares: [2] },
    ]);
  });

  it('buys what is wanted without stock to count, and keeps a need without quantity', () => {
    expect(linesAfterStock([{ wanted: 1, needs: [2, null] }], null)).toEqual([{ quantity: 3, shares: [2, null] }]);
    expect(linesAfterStock([{ wanted: null, needs: [null] }], 3)).toEqual([{ quantity: null, shares: [null] }]);
  });
});

describe('coveredByStock', () => {
  it('is true when nothing is to buy while a list asks for something, the item not bought and without a quantity typed by hand', () => {
    expect(coveredByStock({ purchasedAt: null, quantity: 0, typedQuantity: null, sources: [{ needed: 2 }] })).toBe(true);
    // A quantity typed by hand is what is bought: never covered, even 0.
    expect(coveredByStock({ purchasedAt: null, quantity: 0, typedQuantity: 0, sources: [{ needed: 2 }] })).toBe(false);
    expect(coveredByStock({ purchasedAt: null, quantity: 2, typedQuantity: 2, sources: [{ needed: 2 }] })).toBe(false);
    expect(coveredByStock({ purchasedAt: null, quantity: 0, typedQuantity: 0, sources: [{ needed: 0 }] })).toBe(false);
    expect(coveredByStock({ purchasedAt: null, quantity: null, typedQuantity: null, sources: [{ needed: null }] })).toBe(false);
    expect(coveredByStock({ purchasedAt: new Date(), quantity: 0, typedQuantity: null, sources: [{ needed: 2 }] })).toBe(false);
  });
});

describe('part du stock gardée par un achat (purchaseClaim)', () => {
  it('claims what it wants less what was bought without entering the stock, never more than it wants', () => {
    expect(purchaseClaim({ wanted: 5, bought: 5, returned: null, inStock: 5 })).toBe(5);
    expect(purchaseClaim({ wanted: 5, bought: 5, returned: null, inStock: 0 })).toBe(0);
    // Put in the stock by hand beyond its purchase: the rest is free for the others.
    expect(purchaseClaim({ wanted: 2, bought: 2, returned: null, inStock: 5 })).toBe(2);
  });

  it('a return is not to buy again: what was sent back leaves its claim and the stock together', () => {
    expect(purchaseClaim({ wanted: 5, bought: 5, returned: 2, inStock: 3 })).toBe(3);
    // Never put in the stock: nothing claimed, before or after the return.
    expect(purchaseClaim({ wanted: 6, bought: 6, returned: 2, inStock: 0 })).toBe(0);
    // All of it sent back: nothing claimed.
    expect(purchaseClaim({ wanted: 4, bought: 4, returned: 'all', inStock: 0 })).toBe(0);
  });

  it('a purchase without quantity counts as 1, as its stock entry', () => {
    expect(purchaseClaim({ wanted: null, bought: null, returned: null, inStock: 1 })).toBe(0);
    expect(purchaseClaim({ wanted: 3, bought: null, returned: null, inStock: 1 })).toBe(3);
    expect(purchaseClaim({ wanted: 3, bought: null, returned: null, inStock: 0 })).toBe(2);
  });
});

describe('produit qui reçoit un achat (stockedProductId)', () => {
  it('is the product received instead of its own, else its own', () => {
    expect(stockedProductId({ productId: 'lait', replacementId: 'lait-bio' })).toBe('lait-bio');
    expect(stockedProductId({ productId: 'lait', replacementId: null })).toBe('lait');
    expect(stockedProductId({ productId: null })).toBeNull();
  });
});
