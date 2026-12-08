import { splitTargetKind } from '@ordo/shared';
import { describe, expect, it } from 'vitest';
import { linkCandidates, type FoundEntry, type LinkCandidateOptions } from '../src/features/treasury/lib/lines';

// Entries found by the search of a link (`docs/features/finances/treasury.md`, « Mouvements liés »).

/** A split entry of −100 €: −60 € for Paul, −40 € not split; an entry without lines; a split entry fully split. */
const FOUND: FoundEntry[] = [
  { id: 'shopping', date: '2026-11-03', label: 'Courses', amount: -100, status: 'ACTUAL', recurrence: null, accountLabel: 'Courant', lines: [{ id: 'paul', label: 'Pour Paul', mode: 'AMOUNT', value: -60 }] },
  { id: 'refund', date: '2026-11-04', label: 'Remboursement', amount: 20, status: 'ACTUAL', recurrence: null, accountLabel: 'Courant', lines: [] },
  { id: 'rent', date: '2026-11-05', label: 'Loyer', amount: -900, status: 'ACTUAL', recurrence: null, accountLabel: 'Courant', lines: [{ id: 'flat', label: null, mode: 'PERCENT', value: 100 }] },
];

/**
 * Candidates as « kind:id label amount ».
 * @param {LinkCandidateOptions} options Options.
 * @returns {string[]} Candidates.
 */
const offered = (options: LinkCandidateOptions) => linkCandidates(FOUND, options).map((link) => `${link.kind}:${link.id} ${link.label ?? ''} ${link.amount}`);

describe('mouvements proposés à lier', () => {
  it('for a line: the lines of a split entry, then what they leave (« Non réparti ») when not nil; an entry without lines as a whole', () => {
    expect(offered({ entryId: 'other', lineId: 'mine', links: [], remainders: true })).toEqual([
      'line:paul Pour Paul -60',
      'entry:shopping Non réparti -40',
      'entry:refund  20',
      'line:flat  -900',
    ]);
  });

  it('for an entry: no « Non réparti » (a split entry is not linked to a whole entry)', () => {
    expect(offered({ entryId: 'other', links: [] })).toEqual(['line:paul Pour Paul -60', 'entry:refund  20', 'line:flat  -900']);
  });

  it('neither what the lines of the line’s own entry leave, nor a link made already', () => {
    expect(offered({ entryId: 'shopping', lineId: 'paul', links: [{ kind: 'entry', id: 'refund' }], remainders: true })).toEqual(['line:flat  -900']);
  });

  it('the entry taking others into its split: actual ones; forecasts not repeated too for forecasts moved (`splitTargetKind`) or copies', () => {
    const found: FoundEntry[] = [
      ...FOUND,
      { id: 'planned', date: '2026-11-30', label: 'Carte prévue', amount: -100, status: 'FORECAST', recurrence: null, accountLabel: 'Courant', lines: [] },
      { id: 'monthly', date: '2026-11-10', label: 'Abonnement', amount: -12, status: 'FORECAST', recurrence: { frequency: 'MONTHLY' }, accountLabel: 'Courant', lines: [] },
    ];
    /**
     * Entries offered to take entries of these statuses, moved.
     * @param {string[]} statuses Statuses of the entries moved.
     * @returns {string[]} Ids offered.
     */
    const targets = (statuses: string[]) =>
      linkCandidates(found, { entryId: null, links: [], into: splitTargetKind(statuses.map((status) => ({ status })), false) }).map((link) => link.id);
    expect(targets(['FORECAST', 'FORECAST'])).toEqual(['shopping', 'refund', 'rent', 'planned']);
    expect(targets(['ACTUAL'])).toEqual(['shopping', 'refund', 'rent']);
    expect(targets(['ACTUAL', 'FORECAST'])).toEqual(['shopping', 'refund', 'rent']);
  });

  it('an archived entry never takes others into its split, but stays offered to link', () => {
    const found: FoundEntry[] = [{ id: 'old', date: '2026-10-01', label: 'Ancien', amount: -5, status: 'ACTUAL', recurrence: null, archived: true, accountLabel: 'Courant', lines: [] }];
    expect(linkCandidates(found, { entryId: null, links: [], into: 'actual' })).toEqual([]);
    expect(linkCandidates(found, { entryId: null, links: [], into: 'notRepeated' })).toEqual([]);
    expect(linkCandidates(found, { entryId: 'other', links: [] }).map((link) => link.id)).toEqual(['old']);
  });
});
