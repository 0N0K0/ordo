/* eslint-disable no-restricted-syntax -- the words of the drafts, checked as shown. */
import { describe, expect, it, vi } from 'vitest';

// The undo of a toast, kept to run it (`notifyWithUndo`), and the errors told.
const toasts = vi.hoisted(() => ({ undo: null as (() => void) | null, messages: [] as string[], errors: [] as unknown[] }));
vi.mock('../src/components/feedback/notify', () => ({
  notifyWithUndo: (message: string, onUndo: () => void) => {
    toasts.messages.push(message);
    toasts.undo = onUndo;
  },
  notifySuccess: (message: string) => toasts.messages.push(message),
  notifyFailure: (error: unknown) => toasts.errors.push(error),
  onMutationError: (error: unknown) => toasts.errors.push(error),
}));

import { draftActionLabel, draftArchiveHint, draftedMessage } from '../src/lib/drafts';
import { draftRowsAction, draftStates, newDraftEntry } from '../src/components/actions/draft-entries';
import { archiveRowsAction } from '../src/components/data-table/selection/selection-actions';
import { archiveEntry } from '../src/components/actions/archive-entries';
import { draftColumn } from '../src/components/data-table/table/draft-column';
import { linkCandidates, type FoundEntry } from '../src/features/treasury/lib/lines';
import { archivedAbove } from '../src/lib/archive';

// The state « Brouillon » / « Actif » on screen (`docs/business-rules/cross-cutting/drafts.md`, « À l’écran »).

/** An element left by `setDraft`, with why. */
type Left = { id: string; message: string };

/**
 * A mutation of `setDraft` recording what it is sent.
 * @param {unknown} [error] Its refusal. Optional. Default = it succeeds.
 * @param {Left[]} [left] Elements it leaves (refused), the first time. Optional. Default = none.
 * @returns {{ sent: { ids: readonly string[], draft: boolean }[], mutateAsync: (variables: { ids: readonly string[], draft: boolean }) => Promise<Left[]> }} Mutation.
 */
function mutation(error?: unknown, left: Left[] = []) {
  const sent: { ids: readonly string[]; draft: boolean }[] = [];
  return {
    sent,
    mutateAsync: (variables: { ids: readonly string[]; draft: boolean }) => {
      sent.push(variables);
      return error ? Promise.reject(error) : Promise.resolve(sent.length === 1 ? left : []);
    },
  };
}

/**
 * Waits for the promises started by a click.
 * @returns {Promise<void>} Settled.
 */
const settled = () => new Promise((done) => setTimeout(done, 0));

describe('words of the drafts', () => {
  it('a click: « Mettre en brouillon », « Rendre actif » agreed', () => {
    expect(draftActionLabel(true)).toBe('Mettre en brouillon');
    expect(draftActionLabel(false)).toBe('Rendre actif');
    expect(draftActionLabel(false, true)).toBe('Rendre active');
  });

  it('the toast: agreed in gender and number', () => {
    expect(draftedMessage('Tâche « Bilan »', true, { feminine: true })).toBe('Tâche « Bilan » mise en brouillon.');
    expect(draftedMessage('3 tâches', true, { feminine: true, count: 3 })).toBe('3 tâches mises en brouillon.');
    expect(draftedMessage('2 budgets', true, { count: 2 })).toBe('2 budgets mis en brouillon.');
    expect(draftedMessage('Budget « Loyer »', false)).toBe('Budget « Loyer » rendu actif.');
    expect(draftedMessage('3 routines', false, { feminine: true, count: 3 })).toBe('3 routines rendues actives.');
    expect(draftedMessage('2 budgets', false, { count: 2, left: { count: 2, reasons: ['Raison.', 'Raison.'] } })).toBe('2 budgets rendus actifs, 2 laissés : Raison.');
  });

  it('why « Archiver » is disabled on a draft', () => {
    expect(draftArchiveHint()).toBe('Rendez-le actif pour l’archiver.');
    expect(draftArchiveHint(true)).toBe('Rendez-la active pour l’archiver.');
    expect(draftArchiveHint(true, 2)).toBe('Rendez-les actives pour les archiver.');
  });

  it('the states of the button: « Brouillon » / « Actif », what a click does', () => {
    const states = draftStates(true);
    expect(states.labels).toEqual({ yes: 'Brouillon', no: 'Active' });
    expect(states.toggleLabels).toEqual({ yes: 'Mettre en brouillon', no: 'Rendre active' });
  });
});

describe('« Mettre en brouillon » / « Rendre actif » (draftRowsAction)', () => {
  it('a mixed selection: made drafts, only the active ones sent; the undo puts back only those', async () => {
    const setDraft = mutation();
    const action = draftRowsAction(
      [
        { id: 'a', draft: false },
        { id: 'b', draft: true },
        { id: 'c', draft: false },
      ],
      setDraft,
      { label: (count) => `${count} tâches`, feminine: true },
    );
    expect(action.label).toBe('Mettre en brouillon');
    action.onClick();
    await settled();
    expect(setDraft.sent).toEqual([{ ids: ['a', 'c'], draft: true, leaveRefused: true }]);
    expect(toasts.messages.at(-1)).toBe('2 tâches mises en brouillon.');
    toasts.undo?.();
    expect(setDraft.sent[1]).toEqual({ ids: ['a', 'c'], draft: false, ownDrafts: [] });
  });

  it('an activation undone: those drafts on their own are again, those along with their parent along again', async () => {
    const setDraft = mutation();
    const action = draftRowsAction(
      [
        { id: 'parent', draft: true, draftByCascade: false },
        { id: 'own', draft: true, draftByCascade: false },
        { id: 'along', draft: true, draftByCascade: true },
      ],
      setDraft,
      { label: (count) => `${count} tâches`, feminine: true },
    );
    action.onClick();
    await settled();
    toasts.undo?.();
    expect(setDraft.sent[1]).toEqual({ ids: ['parent', 'own', 'along'], draft: true, ownDrafts: ['parent', 'own'] });
  });

  it('every row a draft: « Rendre actif », all made active', async () => {
    const setDraft = mutation();
    const action = draftRowsAction([{ id: 'a', draft: true }], setDraft, { label: 'Liste « Valise »', feminine: true });
    expect(action.label).toBe('Rendre active');
    action.onClick();
    await settled();
    expect(setDraft.sent).toEqual([{ ids: ['a'], draft: false, leaveRefused: true }]);
    expect(toasts.messages.at(-1)).toBe('Liste « Valise » rendue active.');
  });

  it('a refusal of the API (a task already an issue on GitHub) told in an error toast, no undo', async () => {
    const refusal = new Error('Une tâche déjà issue GitHub ne repasse pas en brouillon.');
    const setDraft = mutation(refusal);
    const before = toasts.messages.length;
    draftRowsAction([{ id: 'a', draft: false }], setDraft, { label: 'Tâche « Issue »', feminine: true }).onClick();
    await settled();
    expect(toasts.errors.at(-1)).toBe(refusal);
    expect(toasts.messages.length).toBe(before);
  });

  it('a mixed selection: those the API refuses left, told with why; the undo puts back only those changed', async () => {
    const pointed = 'Prévision pointée : dépointez-la (et ses occurrences et lignes) pour la mettre en brouillon.';
    const setDraft = mutation(undefined, [{ id: 'b', message: pointed }]);
    draftRowsAction(
      [
        { id: 'a', draft: false },
        { id: 'b', draft: false },
        { id: 'c', draft: false },
        { id: 'd', draft: false },
      ],
      setDraft,
      { label: (count) => `${count} prévisions`, feminine: true },
    ).onClick();
    await settled();
    expect(setDraft.sent[0]).toEqual({ ids: ['a', 'b', 'c', 'd'], draft: true, leaveRefused: true });
    expect(toasts.messages.at(-1)).toBe(`3 prévisions mises en brouillon, 1 laissée : ${pointed}`);
    toasts.undo?.();
    expect(setDraft.sent[1]).toEqual({ ids: ['a', 'c', 'd'], draft: false, ownDrafts: [] });
  });

  it('every row refused: nothing told as done, the refusal in an error toast', async () => {
    const issue = 'Une tâche déjà issue GitHub ne repasse pas en brouillon.';
    const setDraft = mutation(undefined, [
      { id: 'a', message: issue },
      { id: 'b', message: issue },
    ]);
    const before = toasts.messages.length;
    draftRowsAction(
      [
        { id: 'a', draft: false },
        { id: 'b', draft: false },
      ],
      setDraft,
      { label: (count) => `${count} tâches`, feminine: true },
    ).onClick();
    await settled();
    expect((toasts.errors.at(-1) as Error).message).toBe(issue);
    expect(toasts.messages.length).toBe(before);
  });

  it('an archived row checked: left out (read only), the others sent', async () => {
    const setDraft = mutation();
    draftRowsAction(
      [
        { id: 'a', draft: false },
        { id: 'old', draft: false, archived: true },
      ],
      setDraft,
      { label: (count) => `${count} budget`, feminine: false },
    ).onClick();
    await settled();
    expect(setDraft.sent.at(-1)).toEqual({ ids: ['a'], draft: true, leaveRefused: true });
    expect(toasts.messages.at(-1)).toBe('1 budget mis en brouillon.');
    expect(draftRowsAction([{ id: 'old', draft: false, archived: true }], setDraft, { label: 'x' }).disabled).toBe(true);
  });

  it('nothing checked: disabled', () => {
    expect(draftRowsAction([], mutation(), { label: '0 tâche' }).disabled).toBe(true);
  });
});

describe('a draft is never archived', () => {
  it('« Archiver » of a selection with a draft: disabled, why in its tooltip; « Restaurer » untouched', () => {
    const archive = archiveRowsAction({ archived: false, apply: () => Promise.resolve(), label: '2 tâches', count: 2, feminine: true, drafts: true });
    expect(archive.disabled).toBe(true);
    expect(archive.hint).toBe('Rendez-les actives pour les archiver.');
    expect(archiveRowsAction({ archived: true, apply: () => Promise.resolve(), label: '2 tâches', count: 2, drafts: true }).disabled).toBeUndefined();
  });

  it('« Archiver » in the menu of a draft: disabled, why in its tooltip', () => {
    const setArchived = { mutateAsync: () => Promise.resolve() };
    const entry = archiveEntry({ archived: false, draft: true, type: 'Budget', label: 'Loyer' }, setArchived, 'b');
    expect(entry.label).toBe('Archiver');
    expect(entry.disabled).toBe(true);
    expect(entry.hint).toBe('Rendez-le actif pour l’archiver.');
    expect(archiveEntry({ archived: false, draft: false, type: 'Budget', label: 'Loyer' }, setArchived, 'b').disabled).toBeUndefined();
  });
});

describe('« Nouveau brouillon » and the « Brouillon » column', () => {
  it('the entry of the menu of « Nouveau »: its label, its form opened in draft', () => {
    const open = vi.fn();
    const entry = newDraftEntry(open);
    expect(entry.label).toBe('Nouveau brouillon');
    entry.onClick?.();
    expect(open).toHaveBeenCalledTimes(1);
    expect(newDraftEntry(open, 'Nouvelle prévision en brouillon').label).toBe('Nouvelle prévision en brouillon');
  });

  it('hidden until shown, filtered and grouped « Brouillon » / « Actif »; no view leaves the drafts out', () => {
    const column = draftColumn<{ draft: boolean }>({ value: (row) => row.draft, feminine: true });
    expect(column.id).toBe('draft');
    expect(column.hiddenByDefault).toBe(true);
    expect(column.groupLabels).toEqual({ yes: 'Brouillon', no: 'Active' });
    const filter = column.filter;
    expect(filter && filter.kind).toBe('boolean');
    expect(filter && filter.kind === 'boolean' && filter.value({ draft: true })).toBe(true);
    expect(column.cell?.({ draft: false })).toBeNull();
  });
});

describe('a draft forecast never takes others into its split', () => {
  it('left out of the targets of a split, still offered to link', () => {
    const found: FoundEntry[] = [{ id: 'draft', date: '2026-12-01', label: 'Prime', amount: 500, status: 'FORECAST', recurrence: null, draft: true, accountLabel: 'Courant', lines: [] }];
    expect(linkCandidates(found, { entryId: null, links: [], into: 'notRepeated' })).toEqual([]);
    expect(linkCandidates(found, { entryId: 'other', links: [] }).map((link) => link.id)).toEqual(['draft']);
  });
});

describe('read only under an archived parent', () => {
  it('an archived ancestor, however high, makes it read only; none: not', () => {
    const byId = new Map([
      ['root', { id: 'root', parentId: null, archived: true }],
      ['mid', { id: 'mid', parentId: 'root', archived: false }],
      ['leaf', { id: 'leaf', parentId: 'mid', archived: false }],
      ['free', { id: 'free', parentId: null, archived: false }],
    ]);
    expect(archivedAbove(byId, 'leaf')).toBe(true);
    expect(archivedAbove(byId, 'free')).toBe(false);
    expect(archivedAbove(byId, 'root')).toBe(false);
  });
});
