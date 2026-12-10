import { describe, expect, it } from 'vitest';
import { stockLossText } from '../src/features/shopping/lib/shopping-format';

/** No stock read: no quantity, no history. */
const NONE = { quantities: new Map<string, number>(), history: new Set<string>() };

describe('stockLossText', () => {
  const milk = { id: 'milk', stockTracked: true, unit: 'L' };
  const salt = { id: 'salt', stockTracked: false, unit: null };

  it('tells the lots of a product deleted, with its quantity in stock, and the history of its stock', () => {
    expect(stockLossText([milk], { quantities: new Map([['milk', 3]]), history: new Set<string>() })).toBe(' Ses lots (3 L en stock) et l’historique de son stock seront supprimés.');
    expect(stockLossText([milk], NONE)).toBe(' Ses lots (0 L en stock) et l’historique de son stock seront supprimés.');
  });

  it('tells nothing of a product neither followed, nor in stock, nor with a history', () => {
    expect(stockLossText([salt], NONE)).toBe('');
  });

  it('tells the history of the stock of a product without lots left', () => {
    expect(stockLossText([salt], { quantities: new Map(), history: new Set(['salt']) })).toBe(' Ses lots (0 en stock) et l’historique de son stock seront supprimés.');
  });

  it('counts the products in stock among several, one with lots though not followed', () => {
    expect(stockLossText([milk, salt], { quantities: new Map([['salt', 1]]), history: new Set<string>() })).toBe(' 2 produits ont du stock ou un historique de stock : leurs lots et l’historique de leur stock seront supprimés.');
    expect(stockLossText([milk, salt], NONE)).toBe(' 1 produit a du stock ou un historique de stock : ses lots et l’historique de son stock seront supprimés.');
  });
});
