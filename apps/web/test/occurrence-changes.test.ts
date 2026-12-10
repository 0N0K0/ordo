import { DEFAULT_RECURRENCE, withExceptions, type Recurrence } from '@ordo/shared';
import { describe, expect, it, vi } from 'vitest';

const toasts: { message: string; onUndo: () => void }[] = [];
// The toasts of the app: the one with « Annuler » kept to be clicked.
vi.mock('../src/components/feedback/notify', () => ({
  notifyWithUndo: (message: string, onUndo: () => void) => toasts.push({ message, onUndo }),
  onMutationError: () => undefined,
  ON_ERROR: { onError: () => undefined },
}));

const { undoableRepetitionSave } = await import('../src/components/recurrence/undoable-save');
const { cardKinds } = await import('../src/components/recurrence/exceptions');

const MONTHLY: Recurrence = { ...DEFAULT_RECURRENCE, frequency: 'MONTHLY' };

describe('a repetition changed from an occurrence', () => {
  it('is saved, told with « Annuler », which saves back the repetition it had', () => {
    const saved: Recurrence[] = [];
    const save = undoableRepetitionSave((rule, callbacks) => {
      saved.push(rule);
      callbacks.onSuccess?.();
    }, MONTHLY);
    const cancelled = withExceptions(MONTHLY, [{ date: '2027-01-01', kind: 'CANCELLED' }]);
    save(cancelled, 'Occurrence du vendredi 1 janvier annulée.');
    expect(saved).toEqual([cancelled]);
    expect(toasts.at(-1)?.message).toBe('Occurrence du vendredi 1 janvier annulée.');
    toasts.at(-1)?.onUndo();
    expect(saved).toEqual([cancelled, MONTHLY]);
    // The undo itself is not told with another « Annuler ».
    expect(toasts).toHaveLength(1);
  });

  it('a failed save shows no toast to undo', () => {
    const before = toasts.length;
    undoableRepetitionSave((_rule, callbacks) => callbacks.onError(new Error('refusée')), MONTHLY)(MONTHLY, 'Occurrence supprimée.');
    expect(toasts).toHaveLength(before);
  });
});

describe('kinds offered in the card of an exception', () => {
  const ALL = ['NONE', 'CANCELLED', 'MOVED'] as const;

  it('« modifiée » on a single day only: not offered on a period', () => {
    expect(cardKinds(ALL, { date: '2027-01-01', to: '2027-01-10', kind: 'NONE' }, true)).toEqual(['NONE', 'CANCELLED']);
    expect(cardKinds(ALL, { date: '2027-01-01', kind: 'NONE' }, true)).toEqual(ALL);
  });

  it('a period « modifiée » already keeps its kind, to be changed to another one', () => {
    expect(cardKinds(ALL, { date: '2027-01-01', to: '2027-01-10', kind: 'MOVED' }, true)).toEqual(ALL);
  });

  it('elsewhere (a forecast: another amount) « modifiée » stays offered on a period', () => {
    expect(cardKinds(ALL, { date: '2027-01-01', to: '2027-01-10', kind: 'NONE' }, false)).toEqual(ALL);
  });
});
