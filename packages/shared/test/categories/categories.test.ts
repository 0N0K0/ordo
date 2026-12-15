import { describe, expect, it } from 'vitest';
import { categoryKey, shownCategoryColor } from '../../src/categories/categories';
import { DEFAULT_LABEL_COLOR } from '../../src/core/workspace';

describe('categoryKey', () => {
  it('leaves case, accents, spaces and ligatures aside', () => {
    expect(categoryKey(' Santé  publique ')).toBe(categoryKey('sante publique'));
    expect(categoryKey('Cœur')).toBe(categoryKey('COEUR'));
    expect(categoryKey('Æther')).toBe('aether');
    expect(categoryKey('Straße')).toBe('strasse');
    expect(categoryKey('Santé')).toBe(categoryKey('Santé'));
  });
});

describe('shownCategoryColor', () => {
  it('its own color, else the one of its nearest ancestor with one, else the default one', () => {
    const rows = [
      { id: 'a', parentId: null, color: '#112233' },
      { id: 'b', parentId: 'a', color: null },
      { id: 'c', parentId: 'b', color: null },
      { id: 'd', parentId: null, color: null },
    ];
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(rows.map((row) => shownCategoryColor(byId, row))).toEqual(['#112233', '#112233', '#112233', DEFAULT_LABEL_COLOR]);
  });
});
