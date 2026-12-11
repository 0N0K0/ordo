import { describe, expect, it } from 'vitest';
import { orderArchived } from '../src/features/shopping/lib/order-format';
import { EXPIRY_SOON_DAYS, EXPIRY_STATES, expiringLots, expiryStatus, lineExpiryStatus } from '../src/features/stock/lib/stock-format';

const TODAY = '2026-12-11';

describe('lots périmés et bientôt périmés', () => {
  it('expired before today, soon up to 3 days after today (included), later beyond', () => {
    expect(EXPIRY_SOON_DAYS).toBe(3);
    expect(expiryStatus('2026-12-10', TODAY)).toBe('EXPIRED');
    expect(expiryStatus(TODAY, TODAY)).toBe('SOON');
    expect(expiryStatus('2026-12-14', TODAY)).toBe('SOON');
    expect(expiryStatus('2026-12-15', TODAY)).toBe('LATER');
    // Across the end of a month and of a year.
    expect(expiryStatus('2027-01-02', '2026-12-30')).toBe('SOON');
    expect(expiryStatus('2027-01-03', '2026-12-30')).toBe('LATER');
  });

  it('the expired first, then the soon expired, each by date; without date, empty or later left out', () => {
    const lots = [
      { id: 'l1', quantity: 1, expiresAt: '2026-12-13' },
      { id: 'l2', quantity: 2, expiresAt: '2026-12-09' },
      { id: 'o1', quantity: 6, expiresAt: '2026-12-11' },
      { id: 'o2', quantity: 0, expiresAt: '2026-12-10' },
      { id: 'o3', quantity: 6, expiresAt: null },
      { id: 'o4', quantity: 6, expiresAt: '2026-12-20' },
      { id: 'c1', quantity: 1, expiresAt: '2026-12-10' },
    ];
    expect(expiringLots(lots, TODAY).map(({ lot, status }) => `${lot.id} ${status}`)).toEqual(['l2 EXPIRED', 'c1 EXPIRED', 'o1 SOON', 'l1 SOON']);
  });
});

describe('commande archivée', () => {
  const lists = [
    { id: 'open', archived: false },
    { id: 'closed', archived: true },
  ];

  it('archived by itself (without list), or by its list; its list not loaded: by itself only', () => {
    expect(orderArchived({ archived: true, shoppingListId: null }, lists)).toBe(true);
    expect(orderArchived({ archived: false, shoppingListId: null }, lists)).toBe(false);
    expect(orderArchived({ archived: false, shoppingListId: 'closed' }, lists)).toBe(true);
    expect(orderArchived({ archived: false, shoppingListId: 'open' }, lists)).toBe(false);
    expect(orderArchived({ archived: false, shoppingListId: 'closed' }, undefined)).toBe(false);
  });
});

describe('colonne « Péremption » du stock', () => {
  it('the state of the first date of the lots of a line: none without date', () => {
    const line = (...dates: (string | null)[]) => ({ lots: dates.map((expiresAt) => ({ expiresAt })) });
    expect(lineExpiryStatus(line('2026-12-20', '2026-12-09'), TODAY)).toBe('EXPIRED');
    expect(lineExpiryStatus(line(null, '2026-12-14'), TODAY)).toBe('SOON');
    expect(lineExpiryStatus(line('2026-12-15'), TODAY)).toBe('LATER');
    expect(lineExpiryStatus(line(null), TODAY)).toBeNull();
    expect(lineExpiryStatus(line(), TODAY)).toBeNull();
  });
});

describe('états de « Péremption »', () => {
  it('in their order, with their names and feedback colours', () => {
    expect(EXPIRY_STATES.map(({ id, label, color }) => `${id} ${label} ${color}`)).toEqual(['EXPIRED Périmé red', 'SOON Bientôt périmé orange', 'LATER Plus tard gray']);
  });
});
