import { describe, expect, it } from 'vitest';
import { relationMemberName, relationToMemberLosses } from '../src/features/treasury/lib/team-conversion';

// A relation made a member loses its name when its contributor has another one, its lines of loan, its description and its comments
// (`docs/features/finances/treasury.md`, « Équipe / Foyer et relations »): the confirmation lists them.

describe('relationToMemberLosses', () => {
  it('tells the name of the relation replaced by the one of its contributor (the member keeps its own)', () => {
    expect(relationToMemberLosses({ name: 'Mamie', loanLineCount: 0, note: null, commentCount: 0 }, 'Jeanne Dupont')).toEqual(['Le nom « Mamie » sera remplacé par « Jeanne Dupont ».']);
  });

  it('lists nothing when nothing is lost', () => {
    expect(relationToMemberLosses({ name: 'Mamie', loanLineCount: 0, note: null, commentCount: 0 }, 'Mamie')).toEqual([]);
  });

  it('counts the lines of loan and the comments, quotes the description', () => {
    expect(relationToMemberLosses({ name: 'Paul', loanLineCount: 2, note: 'Voisin', commentCount: 1 })).toEqual([
      '2 lignes de prêt ne seront plus des prêts (elles comptent alors dans les budgets).',
      'Sa description sera retirée : « Voisin ».',
      '1 commentaire sera supprimé.',
    ]);
    expect(relationToMemberLosses({ name: 'Paul', loanLineCount: 1, note: '', commentCount: 3 })).toEqual(['1 ligne de prêt ne sera plus un prêt (elle compte alors dans les budgets).', '3 commentaires seront supprimés.']);
  });
});

describe('relationMemberName', () => {
  it('is the name of its contributor, its own without one, unknown while the contributors are not loaded', () => {
    expect(relationMemberName({ name: 'Mamie', contributorId: 'c1' }, new Map([['c1', 'Jeanne Dupont']]))).toBe('Jeanne Dupont');
    expect(relationMemberName({ name: 'Mamie', contributorId: null }, new Map())).toBe('Mamie');
    expect(relationMemberName({ name: 'Mamie', contributorId: 'c1' }, new Map())).toBeNull();
  });
});
