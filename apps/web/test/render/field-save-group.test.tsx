import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { GraphQLRequestError } from '../../src/api/graphql-client';
import { GroupSaveButton } from '../../src/components/actions/GroupSaveButton';
import { notifyError, notifyFailure, notifyProgress } from '../../src/components/feedback/notify';
import { useAppForm } from '../../src/hooks/use-app-form';
import { useFieldSave, type FieldSaveOptions } from '../../src/hooks/use-field-save';
import { groupSaveState } from '../../src/lib/form';
import { deferred, sidePanel } from './helpers';
import { Themed } from './themed';

// A panel saved field by field whose payment terms only make sense with the due date they give (`together`, `derive`):
// the group is sent by « Enregistrer » only, saved when the panel closes when valid (`docs/ux.md`, « Où se trouvent les
// formulaires »).

vi.mock('../../src/components/feedback/notify', async (original) => {
  const actual = await original<typeof import('../../src/components/feedback/notify')>();
  return {
    ...actual,
    notifyError: vi.fn(),
    notifyFailure: vi.fn(),
    notifySuccess: vi.fn(),
    notifyProgress: vi.fn(() => ({ success: vi.fn(), error: vi.fn(), failure: vi.fn() })),
  };
});

/** Values of the panel: a label saved on its own, terms saved with the due date they give. */
type Values = { label: string; note: string; terms: string; dueDate: string | null };

/** Terms of five characters at most: longer is invalid. */
const schema = z.object({ label: z.string().min(1, 'Requis.'), note: z.string(), terms: z.string().refine((terms) => terms.length <= 5, 'Trop long.'), dueDate: z.string().nullable() });

/** Values as saved. */
const SAVED: Values = { label: 'Facture', note: '', terms: '30j', dueDate: 'due-30j' };

/** What closing the panel tells when the terms are lost. */
const LOST = 'Modification non enregistrée : les conditions, un champ est invalide.';

/**
 * The form of the panel and its saves, with a group (terms, and the due date they give).
 * @param {FieldSaveOptions<Values>['save']} save Save.
 * @param {Partial<FieldSaveOptions<Values>>} [options] Other options. Optional.
 * @returns {ReturnType<typeof useFieldSave<Values>>} Saves.
 */
function usePanel(save: FieldSaveOptions<Values>['save'], options: Partial<FieldSaveOptions<Values>> = {}) {
  const base = useAppForm<Values>({ initialValues: SAVED, schema });
  return useFieldSave(base, {
    // eslint-disable-next-line no-restricted-syntax -- the save given by the test, watched with what it is sent.
    save,
    schema,
    onBlur: ['label', 'note'],
    together: ['terms'],
    togetherName: 'les conditions',
    derive: (values) => ({ dueDate: values.terms ? `due-${values.terms}` : null }),
    ...options,
  });
}

/**
 * Lets the saves queued run (their promises settle).
 * @returns {Promise<void>} Settled.
 */
const settle = () => act(async () => {});

/**
 * The panel mounted in a side panel, its save given.
 * @param {FieldSaveOptions<Values>['save']} save Save.
 * @param {Partial<FieldSaveOptions<Values>>} [options] Other options. Optional.
 * @returns {object} Hook, closing of the panel, and its unmount.
 */
function mount(save: FieldSaveOptions<Values>['save'], options: Partial<FieldSaveOptions<Values>> = {}) {
  const panel = sidePanel();
  const hook = renderHook((props: Partial<FieldSaveOptions<Values>>) => usePanel(save, { ...options, ...props }), { wrapper: panel.wrapper, initialProps: {} });
  return { ...hook, close: () => {
      let closed = false;
      act(() => {
        closed = panel.close();
      });
      return closed;
    },
  };
}

describe('the group is never sent by a field saved on its own', () => {
  it('neither onChange, onBlur, setValues, setFieldValue nor commit without withGroup sends it', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { result } = mount(save);
    act(() => {
      result.current.form.getInputProps('terms').onChange('45j');
    });
    act(() => {
      result.current.form.getInputProps('terms').onBlur();
      result.current.form.setFieldValue('terms', '60j');
      result.current.form.setValues({ terms: '90j' });
      result.current.commit(['terms']);
    });
    await settle();
    expect(save).not.toHaveBeenCalled();
    // A field of its own, changed with it: sent alone.
    act(() => {
      result.current.form.setFieldValue('label', 'Avoir');
      result.current.form.getInputProps('label').onBlur();
    });
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]).toEqual([{ label: 'Avoir' }, SAVED]);
  });

  it('commit with withGroup sends it on purpose', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { result } = mount(save);
    act(() => {
      result.current.form.setValues({ terms: '' });
      result.current.commit(['terms'], { withGroup: true });
    });
    await settle();
    expect(save).toHaveBeenCalledWith({ terms: '' }, SAVED);
  });
});

describe('« Enregistrer » sends the group with what it gives', () => {
  it('one patch: the fields changed and the derived values', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { result } = mount(save);
    act(() => result.current.form.setValues({ terms: '45j' }));
    act(() => {
      expect(result.current.group.save()).toBe(true);
    });
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ terms: '45j', dueDate: 'due-45j' }, SAVED);
    expect(result.current.form.getValues().dueDate).toBe('due-45j');
  });

  it('a failure puts back the group and the derived values, in an error toast', async () => {
    const failure = new Error('Refusé.');
    const { result } = mount(() => Promise.reject(failure));
    act(() => result.current.form.setValues({ terms: '45j' }));
    act(() => void result.current.group.save());
    await settle();
    expect(result.current.form.getValues()).toMatchObject({ terms: '30j', dueDate: 'due-30j' });
    expect(notifyFailure).toHaveBeenCalledWith(failure);
  });

  it('invalid: not sent, its error under it', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { result } = mount(save);
    act(() => result.current.form.setValues({ terms: 'trop longues' }));
    act(() => {
      expect(result.current.group.save()).toBe(false);
    });
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(result.current.form.errors.terms).toBe('Trop long.');
  });

  it('saving while its save runs; its button disabled unchanged or invalid, waiting while saving', async () => {
    const answer = deferred();
    const { result } = mount(() => answer.promise);
    expect(groupSaveState({ ...result.current.group })).toEqual({ disabled: true, loading: false });
    act(() => result.current.form.setValues({ terms: 'trop longues' }));
    expect(result.current.group).toMatchObject({ changed: true, invalid: true });
    expect(groupSaveState({ ...result.current.group })).toEqual({ disabled: true, loading: false });
    act(() => result.current.form.setValues({ terms: '45j' }));
    expect(groupSaveState({ ...result.current.group })).toEqual({ disabled: false, loading: false });
    act(() => void result.current.group.save());
    expect(result.current.group.saving).toBe(true);
    expect(groupSaveState({ ...result.current.group })).toEqual({ disabled: false, loading: true });
    // Another field saved meanwhile: the group is not waiting for it.
    await act(async () => answer.resolve(undefined));
    expect(result.current.group.saving).toBe(false);
    expect(groupSaveState({ ...result.current.group })).toEqual({ disabled: true, loading: false });
  });

  it('GroupSaveButton: disabled while nothing changed, enabled once changed', () => {
    const save = vi.fn(() => Promise.resolve());
    const { result } = mount(save);
    const { rerender } = render(<GroupSaveButton group={result.current.group} />, { wrapper: Themed });
    expect((screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true);
    act(() => result.current.form.setValues({ terms: '45j' }));
    rerender(<GroupSaveButton group={result.current.group} />);
    expect((screen.getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('closing the panel', () => {
  it('a valid group changed is saved, with what it gives', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { result, close } = mount(save);
    act(() => result.current.form.setValues({ terms: '45j' }));
    expect(close()).toBe(true);
    await settle();
    expect(save).toHaveBeenCalledWith({ terms: '45j', dueDate: 'due-45j' }, SAVED);
  });

  it('an invalid group keeps it open, its errors under it', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { result, close } = mount(save);
    act(() => result.current.form.setValues({ terms: 'trop longues' }));
    expect(close()).toBe(false);
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(result.current.form.errors.terms).toBe('Trop long.');
  });
});

describe('a group lost is told once', () => {
  it('no toast on a normal close, after a valid save, nor on unmount after a save', async () => {
    const save = vi.fn(() => Promise.resolve());
    const first = mount(save);
    expect(first.close()).toBe(true);
    first.unmount();
    const second = mount(save);
    act(() => second.result.current.form.setValues({ terms: '45j' }));
    act(() => void second.result.current.group.save());
    await settle();
    expect(second.close()).toBe(true);
    second.unmount();
    await settle();
    expect(notifyError).not.toHaveBeenCalled();
  });

  it('one toast when closed again after a refused close (the panel closes then)', () => {
    const { result, close, unmount } = mount(vi.fn(() => Promise.resolve()));
    act(() => result.current.form.setValues({ terms: 'trop longues' }));
    expect(close()).toBe(false);
    expect(close()).toBe(false);
    unmount();
    expect(notifyError).toHaveBeenCalledTimes(1);
    expect(notifyError).toHaveBeenCalledWith(LOST);
  });

  it('one toast when the form goes away without closing (page changed, panel replaced)', () => {
    const { result, unmount } = mount(vi.fn(() => Promise.resolve()));
    act(() => result.current.form.setValues({ terms: 'trop longues' }));
    unmount();
    expect(notifyError).toHaveBeenCalledTimes(1);
    expect(notifyError).toHaveBeenCalledWith(LOST);
  });

  it('« non enregistré » first, then « Enregistrement… » for a field typed and not left', async () => {
    const answer = deferred();
    const { result, unmount } = mount(() => answer.promise);
    const order: string[] = [];
    vi.mocked(notifyError).mockImplementationOnce((message) => void order.push(message));
    vi.mocked(notifyProgress).mockImplementationOnce((message) => {
      order.push(message);
      return { success: vi.fn(), error: vi.fn(), failure: vi.fn() };
    });
    act(() => result.current.form.setValues({ terms: 'trop longues', note: 'tapée' }));
    unmount();
    expect(order).toEqual([LOST, 'Enregistrement…']);
    await act(async () => answer.resolve(undefined));
  });

  it('a text typed then the form gone: its save is followed, its failure on a field told in that toast', async () => {
    const answer = deferred();
    const { result, unmount } = mount(() => answer.promise);
    const progress = { success: vi.fn(), error: vi.fn(), failure: vi.fn() };
    vi.mocked(notifyProgress).mockReturnValueOnce(progress);
    act(() => result.current.form.setValues({ note: 'tapée' }));
    unmount();
    const failure = new GraphQLRequestError({ message: 'Note refusée.', extensions: { code: 'BAD_USER_INPUT', fields: { note: 'Note refusée.' } } });
    await act(async () => answer.reject(failure));
    expect(progress.failure).toHaveBeenCalledWith(failure);
    expect(notifyFailure).not.toHaveBeenCalled();
  });
});

describe('values changed elsewhere', () => {
  it('a value of the cache does not overwrite a group value being typed; another field takes it', async () => {
    const save = vi.fn(() => Promise.resolve());
    const { result, rerender } = mount(save, { saved: SAVED });
    act(() => result.current.form.setValues({ terms: '45j' }));
    rerender({ saved: { ...SAVED, terms: '60j', label: 'Facture 2' } });
    expect(result.current.form.getValues()).toMatchObject({ terms: '45j', label: 'Facture 2' });
    act(() => void result.current.group.save());
    await settle();
    expect(save).toHaveBeenCalledWith({ terms: '45j', dueDate: 'due-45j' }, expect.objectContaining({ terms: '60j' }));
  });
});
