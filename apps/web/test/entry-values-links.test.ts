import { treasuryEntrySchema } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';
import { entryValues } from '../src/features/treasury/lib/entry-values';
import { entryPatch, entryPayload } from '../src/features/treasury/lib/entry-patch';
import { lineLinkLabels, remainderLinkLabels, remainderLinks, type AnyEntry } from '../src/features/treasury/lib/entry-env';
import { shortLink } from '../src/features/treasury/lib/lines';

vi.mock('../src/features/workspaces/api', () => ({ useActiveWorkspace: () => ({}) }));

// Links of an entry as the form edits them (`docs/business-rules/finances/treasury.md`, « Lignes de répartition »).

/** A line of another entry linked to an entry. */
const LINKING = { id: 'mirror', entryId: 'compensation', entryLabel: 'Compensation : Courses', date: '2026-12-08', label: 'Courses', amount: 45, status: 'FORECAST' };

/** An entry of −100 €, not split, a line of another entry linked to it. */
const WHOLE = {
  id: 's',
  accountId: 'current',
  status: 'ACTUAL',
  date: '2026-11-03',
  valueDate: '2026-11-03',
  label: 'Courses',
  amount: -100,
  categoryIds: [],
  allocations: [],
  documents: [],
  linkedEntries: [],
  linkedByLines: [LINKING],
  lines: [],
} as unknown as AnyEntry;

/** The same split: −60 € for Paul (linked to what the lines of « Loyer » leave), −40 € not split, the line linked to them. */
const SPLIT = {
  ...WHOLE,
  lines: [
    {
      id: 'paul',
      label: 'Pour Paul',
      mode: 'AMOUNT',
      value: -60,
      memberId: null,
      relationId: null,
      loan: false,
      categoryIds: [],
      documents: [],
      linkedLines: [],
      linkedEntries: [{ id: 'rent', date: '2026-11-05', label: 'Loyer', amount: -900, status: 'ACTUAL', remainder: -100 }],
    },
  ],
} as unknown as AnyEntry;

describe('liens d’un mouvement dans le formulaire', () => {
  it('a copy of an entry not split keeps the lines linked to it', () => {
    expect(entryValues(WHOLE, { status: 'ACTUAL', copy: true, accountId: 'current' }).linkedLineIds).toEqual(['mirror']);
  });

  it('a split entry (its copy too) has none: the lines linked to what its lines leave are linked from their side, a copy is accepted', () => {
    expect(entryValues(SPLIT, { status: 'ACTUAL', copy: false, accountId: 'current' }).linkedLineIds).toEqual([]);
    const copy = entryValues(SPLIT, { status: 'ACTUAL', copy: true, accountId: 'current' });
    expect(copy.linkedLineIds).toEqual([]);
    expect(treasuryEntrySchema.safeParse(entryPayload(copy)).success).toBe(true);
  });

  it('a line linked to what the lines of a split entry leave: « Mouvement › Non réparti », of that amount', () => {
    expect(entryValues(SPLIT, { status: 'ACTUAL', copy: false, accountId: 'current' }).lines[0].links).toEqual([{ kind: 'entry', id: 'rent', entryLabel: 'Loyer', date: '2026-11-05', label: 'Non réparti', amount: -100 }]);
    expect(lineLinkLabels(SPLIT)).toEqual(['Loyer › Non réparti']);
    expect(remainderLinkLabels(SPLIT)).toEqual(['Compensation : Courses']);
    expect(remainderLinkLabels(WHOLE)).toEqual([]);
  });
});

describe('« Non réparti lié à : » dans la barre de la répartition', () => {
  it('the lines linked to what the lines of a split entry leave, as badges « Mouvement › Ligne · montant »; none for an entry not split', () => {
    // Spaces as written (the amount takes a narrow no-break space).
    expect(remainderLinks(SPLIT).map((link) => shortLink(link).replace(/\s/g, ' '))).toEqual(['Compensation : Cour… › Courses · +45,00 €']);
    expect(remainderLinks(WHOLE)).toEqual([]);
  });

  it('« Délier »: the split entry saved with the lines linked to it but that one (`linkedLineIds` only)', () => {
    const values = entryValues(SPLIT, { status: 'ACTUAL', copy: false, accountId: 'current' });
    expect(entryPatch({ linkedLineIds: [] }, values)).toEqual({ linkedLineIds: [] });
  });
});
