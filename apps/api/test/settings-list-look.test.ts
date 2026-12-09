import { describe, expect, it } from 'vitest';
import { setLook } from '../src/services/workspaces/settings-lists';

// The look of an item of a settings list (`docs/business-rules/supplies/shopping.md`, « Unités »): the units of quantity have
// no color, their image or their initials alone.

describe('apparence d’un élément d’une liste de réglages', () => {
  it('refuses a color for a unit of quantity, before reading it', async () => {
    await expect(setLook('SHOPPING_UNIT', 'unit', { color: '#ff0000' })).rejects.toMatchObject({ extensions: { fields: { color: expect.stringContaining('couleur') } } });
    await expect(setLook('SHOPPING_UNIT', 'unit', { color: null })).rejects.toMatchObject({ extensions: { fields: { color: expect.any(String) } } });
  });
});
