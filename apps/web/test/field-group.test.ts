import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { routineSlotSchema, scheduleSlotTimeSchema } from '@ordo/shared';
import { closeGroup, committedFields, fieldChanges, fieldGroupState, groupCloseDecision, groupFields, giveUpChange, groupLostMessage, groupSaveState, lostChangeMessage, soloFields } from '../src/lib/form';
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

describe('a commit never sends the group by accident', () => {
  it('the fields of the group are left out of a commit', () => {
    expect(committedFields(['label', 'totalNet'], TOTALS, false)).toEqual(['label']);
    expect(committedFields(['allocations.0.amount'], ['allocations'], false)).toEqual([]);
  });

  it('a change that empties the group sends it on purpose (`withGroup`: the status of an entry and its settled documents)', () => {
    expect(committedFields(['status', 'allocations'], ['allocations'], true)).toEqual(['status', 'allocations']);
  });
});

describe('the save of a group and its failure', () => {
  it('sends its fields with those it gives a value to, once each', () => {
    expect(groupFields(['paymentTerms'], { dueDate: '2026-12-31' })).toEqual(['paymentTerms', 'dueDate']);
    expect(groupFields(['allocations'], { allocations: [], label: 'x' })).toEqual(['allocations', 'label']);
    expect(groupFields(['paymentTerms'], {})).toEqual(['paymentTerms']);
  });

  it('the changes hold the value given to another field: a failure puts it back with the group', () => {
    const before = { paymentTerms: '', dueDate: '2026-12-01' };
    const after = { paymentTerms: '30 jours', dueDate: '2026-12-31' };
    expect(Object.keys(fieldChanges(groupFields(['paymentTerms'], { dueDate: after.dueDate }), after, before, false))).toEqual(['paymentTerms', 'dueDate']);
  });

  it('a value given that does not change is not sent (nothing to put back)', () => {
    const before = { paymentTerms: '', dueDate: '2026-12-31' };
    const after = { paymentTerms: '30 jours', dueDate: '2026-12-31' };
    expect(fieldChanges(['paymentTerms', 'dueDate'], after, before, false)).toEqual({ paymentTerms: '30 jours' });
    expect(fieldChanges(['paymentTerms', 'dueDate'], after, before, true)).toEqual(after);
  });
});

describe('closing the panel (or leaving the page) with a group', () => {
  it('nothing to do when it did not change', () => {
    expect(groupCloseDecision({ changed: false, invalid: false })).toBe('none');
  });

  it('saves it when it changed and is valid', () => {
    expect(groupCloseDecision(fieldGroupState({ schema, values: { ...saved, totalVat: 30 }, saved, fields: TOTALS }))).toBe('save');
  });

  it('stays open, its errors shown, when it changed and is invalid (nothing lost)', () => {
    expect(groupCloseDecision(fieldGroupState({ schema, values: { ...saved, totalVat: -1 }, saved, fields: TOTALS }))).toBe('stay');
  });
});

describe('closing runs its decision', () => {
  /**
   * Closes a group, noting what was done.
   * @param {{ changed: boolean, invalid: boolean }} group State of the group.
   * @param {boolean} [saved] What the save gives back. Optional. Default = true.
   * @returns {{ closes: boolean, done: string[] }} Whether the panel closes, and what was done.
   */
  const close = (group: { changed: boolean; invalid: boolean }, saved = true) => {
    const done: string[] = [];
    const closes = closeGroup(
      group,
      () => {
        done.push('save');
        return saved;
      },
      () => done.push('errors'),
    );
    return { closes, done };
  };

  it('unchanged: closes, nothing saved nor shown', () => {
    expect(close({ changed: false, invalid: false })).toEqual({ closes: true, done: [] });
  });

  it('changed and valid: saved, then closes', () => {
    expect(close({ changed: true, invalid: false })).toEqual({ closes: true, done: ['save'] });
  });

  it('changed and valid but refused by its save: stays open', () => {
    expect(close({ changed: true, invalid: false }, false)).toEqual({ closes: false, done: ['save'] });
  });

  it('changed and invalid: its errors shown, stays open, nothing saved', () => {
    expect(close({ changed: true, invalid: true })).toEqual({ closes: false, done: ['errors'] });
  });
});

describe('closing the panel of a form saved as a whole (a slot of a schedule, an occurrence of a routine)', () => {
  /** A slot as saved. */
  const slot = { date: '2026-12-15', start: '09:00', end: '17:00', allDay: false };
  /** An occurrence of a routine as saved. */
  const occurrence = { date: '2026-12-15', fromTime: '08:00', dueTime: '10:00', optional: false };

  /**
   * Decision of closing a form whose fields all make one group.
   * @param {Parameters<typeof fieldGroupState>[0]['schema']} formSchema Schema.
   * @param {Record<string, unknown>} values Values.
   * @param {Record<string, unknown>} before Values as saved.
   * @returns {'none' | 'save' | 'stay'} Decision.
   */
  const decide = (formSchema: Parameters<typeof fieldGroupState>[0]['schema'], values: Record<string, unknown>, before: Record<string, unknown>) =>
    groupCloseDecision(fieldGroupState({ schema: formSchema, values, saved: before, fields: Object.keys(values) }));

  it('a slot moved to another day is saved', () => {
    expect(decide(scheduleSlotTimeSchema, { ...slot, date: '2026-12-16' }, slot)).toBe('save');
  });

  it('a slot ending before it starts keeps the panel open', () => {
    expect(decide(scheduleSlotTimeSchema, { ...slot, end: '08:00' }, slot)).toBe('stay');
  });

  it('an occurrence with its times changed is saved; unchanged, nothing', () => {
    expect(decide(routineSlotSchema, { ...occurrence, dueTime: '11:00' }, occurrence)).toBe('save');
    expect(decide(routineSlotSchema, { ...occurrence }, occurrence)).toBe('none');
  });

  it('an occurrence ending before it starts keeps the panel open', () => {
    expect(decide(routineSlotSchema, { ...occurrence, dueTime: '07:00' }, occurrence)).toBe('stay');
  });
});

describe('the form gone with its group not saved (page changed, panel replaced or closed again)', () => {
  it('an error tells what was not saved and why', () => {
    expect(groupLostMessage({ changed: true, invalid: true }, 'la connexion')).toBe('Modification non enregistrée : la connexion, un champ est invalide.');
  });

  it('nothing when the group did not change or was valid (saved on leaving)', () => {
    expect(groupLostMessage({ changed: false, invalid: false }, 'les totaux')).toBeNull();
    expect(groupLostMessage({ changed: true, invalid: false }, 'les totaux')).toBeNull();
  });
});

describe('a change not saved while the form no longer shows it', () => {
  it('turned read only while changed (its item archived elsewhere)', () => {
    expect(lostChangeMessage('l’occurrence', 'readOnly')).toBe('Modification non enregistrée : l’occurrence, plus modifiable.');
  });

  it('a question of its save, asked once the panel closed, declined', () => {
    expect(lostChangeMessage('le créneau', 'declined')).toBe('Modification non enregistrée : le créneau, question refusée.');
  });

  it('a field invalid, as the group of a panel saved field by field', () => {
    expect(lostChangeMessage('l’éphéméride', 'invalid')).toBe(groupLostMessage({ changed: true, invalid: true }, 'l’éphéméride'));
  });
});

describe('a change given up for deleting or cancelling the item from its panel', () => {
  /**
   * Gives up a change, noting what was done.
   * @param {boolean} changed The form was changed.
   * @returns {{ giveUp: ReturnType<typeof giveUpChange>, done: string[] }} Give up and what was done.
   */
  const giveUp = (changed: boolean) => {
    const done: string[] = [];
    return { giveUp: giveUpChange({ changed: () => changed, drop: () => done.push('drop'), close: () => done.push('close'), tell: () => done.push('tell') }), done };
  };

  it('nothing is dropped while the action is not chosen (its question declined: the panel stays open)', () => {
    const { done } = giveUp(true);
    expect(done).toEqual([]);
  });

  it('chosen: the change dropped, then the panel closed', () => {
    const { giveUp: action, done } = giveUp(true);
    action.chosen();
    expect(done).toEqual(['drop', 'close']);
  });

  it('a later question declined tells the change dropped', () => {
    const { giveUp: action, done } = giveUp(true);
    action.chosen();
    action.declined();
    expect(done).toEqual(['drop', 'close', 'tell']);
  });

  it('nothing told when there was no change', () => {
    const { giveUp: action, done } = giveUp(false);
    action.chosen();
    action.declined();
    expect(done).toEqual(['drop', 'close']);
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
