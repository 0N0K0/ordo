import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { fieldGroupState, groupSaveState, soloFields } from '../src/lib/form';
import { settledDocumentFill } from '../src/features/treasury/lib/entry-patch';

// Fields that only make sense together: sent together by « Enregistrer », never on the change of one of them
// (`docs/ux.md`, « Où se trouvent les formulaires »).

/** Totals of an imported document: HT, TVA and TTC. */
const TOTALS = ['totalNet', 'totalVat', 'totalGross'];

/** Schema of the totals: none below zero. */
const schema = z.object({ label: z.string(), totalNet: z.number().min(0, 'Positif.'), totalVat: z.number().min(0, 'Positif.'), totalGross: z.number().min(0, 'Positif.') });

/** Totals as saved. */
const saved = { label: 'Facture', totalNet: 100, totalVat: 20, totalGross: 120 };

describe('a group is not sent on the change of one of its fields', () => {
  it('the fields saved on their own leave out those of the group, parts of them too', () => {
    expect(soloFields(['label', 'totalNet', 'totalGross'], TOTALS)).toEqual(['label']);
    expect(soloFields(['allocations.0.amount', 'note'], ['allocations'])).toEqual(['note']);
    expect(soloFields(['totalNet'], TOTALS)).toEqual([]);
  });

  it('without a group, every field is saved on its own', () => {
    expect(soloFields(['label', 'totalNet'], [])).toEqual(['label', 'totalNet']);
  });
});

describe('the « Enregistrer » of a group', () => {
  it('is disabled while nothing of the group changed (a field outside it changed does not count)', () => {
    const state = fieldGroupState({ schema, values: { ...saved, label: 'Autre' }, saved, fields: TOTALS });
    expect(state).toEqual({ changed: false, invalid: false });
    expect(groupSaveState({ ...state, saving: false })).toEqual({ disabled: true, loading: false });
  });

  it('is enabled once one of its fields changed and all are valid: the group is sent together', () => {
    const state = fieldGroupState({ schema, values: { ...saved, totalNet: 200, totalGross: 220 }, saved, fields: TOTALS });
    expect(state).toEqual({ changed: true, invalid: false });
    expect(groupSaveState({ ...state, saving: false })).toEqual({ disabled: false, loading: false });
  });

  it('is disabled while one of its fields is refused by the schema', () => {
    const state = fieldGroupState({ schema, values: { ...saved, totalVat: -1 }, saved, fields: TOTALS });
    expect(state).toEqual({ changed: true, invalid: true });
    expect(groupSaveState({ ...state, saving: false }).disabled).toBe(true);
  });

  it('is disabled while an error is shown under one of its fields (a password to type again), not under another field', () => {
    const values = { ...saved, totalNet: 90 };
    expect(fieldGroupState({ schema, values, saved, fields: TOTALS, errors: { totalVat: 'Ressaisir.' } }).invalid).toBe(true);
    expect(fieldGroupState({ schema, values, saved, fields: TOTALS, errors: { label: 'Requis.' } }).invalid).toBe(false);
  });

  it('waits while its save runs, without being disabled (the group then reads as saved)', () => {
    expect(groupSaveState({ changed: false, invalid: false, saving: true })).toEqual({ disabled: false, loading: true });
  });
});

describe('what the documents settled give to an empty entry, sent with them', () => {
  const names: Record<string, string> = { a: 'F-001 — Dupont', b: 'F-002 — Durand' };
  /**
   * Name of a document settled in the test.
   * @param {{ documentId?: string | null }} allocation Document settled.
   * @returns {string | undefined} Name.
   */
  const nameOf = (allocation: { documentId?: string | null }) => (allocation.documentId ? names[allocation.documentId] : undefined);
  const allocations = [
    { documentId: null, importedDocumentId: null, amount: 0 },
    { documentId: 'a', importedDocumentId: null, amount: 30 },
    { documentId: 'b', importedDocumentId: null, amount: 20 },
  ];

  it('an empty entry takes the sum settled and the name of the first document', () => {
    expect(settledDocumentFill({ amount: 0, label: ' ', allocations }, nameOf, true)).toEqual({ amount: 50, label: 'Règlement F-001 — Dupont' });
    expect(settledDocumentFill({ amount: 0, label: '', allocations }, nameOf, false)).toEqual({ amount: 50, label: 'Remboursement F-001 — Dupont' });
  });

  it('an entry with its amount and label keeps them', () => {
    expect(settledDocumentFill({ amount: 80, label: 'Virement', allocations }, nameOf, true)).toEqual({});
  });

  it('nothing chosen gives nothing', () => {
    expect(settledDocumentFill({ amount: 0, label: '', allocations: [] }, nameOf, true)).toEqual({});
  });
});
