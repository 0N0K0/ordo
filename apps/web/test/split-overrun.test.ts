import { splitOverrun } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { splitOverText } from '../src/features/treasury/lib/lines';

// What the split of an entry going past its amount shows beside its « Non réparti » (`docs/features/finances/treasury.md`).

/**
 * The text shown beside the « Non réparti » of a split (none: within its amount).
 * @param {number} amount Signed amount of the entry.
 * @param {{ mode: 'AMOUNT' | 'PERCENT', value: number }[]} lines Its lines.
 * @returns {string | null} Text.
 */
const shown = (amount: number, lines: { mode: 'AMOUNT' | 'PERCENT'; value: number }[]) => {
  const over = splitOverrun(amount, lines);
  return over > 0 ? splitOverText(over) : null;
};

describe('a split past the amount of its entry, as information', () => {
  it('tells by how much it goes past it', () => {
    expect(shown(-100, [{ mode: 'AMOUNT', value: -80 }, { mode: 'AMOUNT', value: -32 }])?.replace(/\s/g, ' ')).toBe('dépasse de 12,00 €');
    expect(shown(50, [{ mode: 'PERCENT', value: 120 }])?.replace(/\s/g, ' ')).toBe('dépasse de 10,00 €');
  });

  it('tells nothing within it, or when only a line the other way is past it', () => {
    expect(shown(-100, [{ mode: 'AMOUNT', value: -60 }])).toBeNull();
    expect(shown(-100, [{ mode: 'AMOUNT', value: -120 }, { mode: 'AMOUNT', value: 20 }])).toBeNull();
  });
});
