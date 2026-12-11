import { describe, expect, it } from 'vitest';
import { receptionSummary } from '../src/features/shopping/lib/delivery-format';

/** An item of a delivery not received yet. */
const WAITING = { purchasedAt: null, missingFromDelivery: false, replacementId: null, returnedAt: null };

describe('réception d’une livraison, élément par élément', () => {
  it('tells how many were received, missing, replaced and sent back; nothing while none is', () => {
    expect(receptionSummary([WAITING, WAITING])).toBe('');
    expect(
      receptionSummary([
        { ...WAITING, purchasedAt: '2026-12-11T09:00:00.000Z' },
        { ...WAITING, purchasedAt: '2026-12-11T09:00:00.000Z', replacementId: 'lait-bio' },
        { ...WAITING, purchasedAt: '2026-12-11T09:00:00.000Z', returnedAt: '2026-12-12T09:00:00.000Z' },
        { ...WAITING, missingFromDelivery: true },
        WAITING,
      ]),
    ).toBe('3 reçus, 1 manquant, 1 remplacé, 1 renvoyé');
  });
});
