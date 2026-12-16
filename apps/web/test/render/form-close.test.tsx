import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { END_AFTER_START } from '@ordo/shared';
import { GraphQLRequestError } from '../../src/api/graphql-client';
import { ActionDeclined, notifyError, notifyFailure } from '../../src/components/feedback/notify';
import { useAppForm } from '../../src/hooks/use-app-form';
import { useFormClose } from '../../src/hooks/use-group-close';
import { deferred, sidePanel } from './helpers';

// The panel of a slot or of a routine occurrence from the calendar (`SlotEditForm`, `RoutineOccurrenceForm`): its day and
// times saved together by « Enregistrer », or when the panel closes (`useFormClose`, `docs/ux.md`).

vi.mock('../../src/components/feedback/notify', async (original) => {
  const actual = await original<typeof import('../../src/components/feedback/notify')>();
  return { ...actual, notifyError: vi.fn(), notifyFailure: vi.fn(), notifySuccess: vi.fn() };
});

/** Day and times of the panel. */
type Values = { date: string; start: string; end: string };

/** The end after the start (as « HH:MM »). */
const schema = z.object({ date: z.string(), start: z.string(), end: z.string() }).refine((values) => values.end > values.start, { message: END_AFTER_START, path: ['end'] });

/** Values as saved. */
const SAVED: Values = { date: '2026-12-15', start: '09:00', end: '17:00' };

/** Options of the panel given by a test. */
interface PanelProps {
  save: (values: Values, shown: () => boolean) => Promise<unknown>;
  active?: boolean;
}

/**
 * The form of the panel and its closing.
 * @param {PanelProps} props Its save, and whether it can be saved.
 * @returns {object} Form and closing.
 */
function usePanel({ save, active = true }: PanelProps) {
  const form = useAppForm<Values>({ initialValues: SAVED, schema });
  return { form, closing: useFormClose({ form, schema, active, what: 'l’occurrence', save }) };
}

/**
 * The panel mounted in a side panel.
 * @param {PanelProps} props Its save, and whether it can be saved.
 * @param {boolean} [strict] Mounted in strict mode (mounted twice). Optional. Default = false.
 * @returns {object} Hook, closing of the panel, and its unmount.
 */
function mount(props: PanelProps, strict = false) {
  const panel = sidePanel();
  const hook = renderHook((current: PanelProps) => usePanel(current), { wrapper: panel.wrapper, initialProps: props, reactStrictMode: strict });
  return { ...hook, close: () => {
      let closed = false;
      act(() => {
        closed = panel.close();
      });
      return closed;
    },
  };
}

/**
 * Lets the saves running settle.
 * @returns {Promise<void>} Settled.
 */
const settle = () => act(async () => {});

describe('closing the panel saves the valid change', () => {
  it('saved once, even when the form goes away right after', async () => {
    const save = vi.fn<(values: Values) => Promise<void>>(() => Promise.resolve());
    const { result, close, unmount } = mount({ save });
    act(() => result.current.form.setValues({ end: '18:00' }));
    expect(close()).toBe(true);
    unmount();
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toEqual({ ...SAVED, end: '18:00' });
  });

  it('the change is no longer « changed » when its save starts (resetDirty first)', async () => {
    let dirtyWhenSaved: boolean | null = null;
    const { result, close } = mount({
      save: () => {
        dirtyWhenSaved = result.current.form.isDirty();
        return Promise.resolve();
      },
    });
    act(() => result.current.form.setValues({ end: '18:00' }));
    close();
    await settle();
    expect(dirtyWhenSaved).toBe(false);
  });

  it('invalid: validated, its error shown, the panel stays open', async () => {
    const save = vi.fn<(values: Values) => Promise<void>>(() => Promise.resolve());
    const { result, close } = mount({ save });
    act(() => result.current.form.setValues({ end: '08:00' }));
    expect(close()).toBe(false);
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(result.current.form.errors.end).toBe(END_AFTER_START);
  });

  it('nothing decided while a save runs: saving (its fields disabled), the panel closes without a second save', async () => {
    const answer = deferred();
    const save = vi.fn(() => answer.promise);
    const { result, close } = mount({ save });
    act(() => result.current.form.setValues({ end: '18:00' }));
    act(() => void result.current.closing.submit(result.current.form.getValues()));
    expect(result.current.closing.saving).toBe(true);
    act(() => result.current.form.setValues({ end: '08:00' }));
    expect(close()).toBe(true);
    await act(async () => answer.resolve(undefined));
    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current.closing.saving).toBe(false);
  });
});

describe('what follows a save once the panel is closed', () => {
  it('a failure is told in a toast, not under a field nobody sees', async () => {
    const failure = new GraphQLRequestError({ message: 'Jour refusé.', extensions: { code: 'BAD_USER_INPUT', fields: { date: 'Jour refusé.' } } });
    const { result, close } = mount({ save: () => Promise.reject(failure) });
    act(() => result.current.form.setValues({ end: '18:00' }));
    close();
    await settle();
    expect(notifyFailure).toHaveBeenCalledWith(failure);
    expect(result.current.form.errors.date).toBeUndefined();
  });

  it('a failure while shown goes under its field', async () => {
    const failure = new GraphQLRequestError({ message: 'Jour refusé.', extensions: { code: 'BAD_USER_INPUT', fields: { date: 'Jour refusé.' } } });
    const { result } = mount({ save: () => Promise.reject(failure) });
    await act(() => result.current.closing.submit({ ...SAVED, end: '18:00' }));
    expect(result.current.form.errors.date).toBe('Jour refusé.');
    expect(notifyFailure).not.toHaveBeenCalled();
  });

  it('a question of the save declined: « question refusée »', async () => {
    const { result, close } = mount({ save: () => Promise.reject(new ActionDeclined()) });
    act(() => result.current.form.setValues({ end: '18:00' }));
    close();
    await settle();
    expect(notifyError).toHaveBeenCalledWith('Modification non enregistrée : l’occurrence, question refusée.');
  });
});

describe('a change that cannot be saved is told', () => {
  it('turned read only while changed: « plus modifiable », the change dropped', () => {
    const save = vi.fn<(values: Values) => Promise<void>>(() => Promise.resolve());
    const { result, rerender } = mount({ save });
    act(() => result.current.form.setValues({ end: '18:00' }));
    rerender({ save, active: false });
    expect(notifyError).toHaveBeenCalledWith('Modification non enregistrée : l’occurrence, plus modifiable.');
    expect(result.current.form.isDirty()).toBe(false);
  });

  it('invalid when the form goes away: « un champ est invalide », nothing saved', async () => {
    const save = vi.fn<(values: Values) => Promise<void>>(() => Promise.resolve());
    const { result, unmount } = mount({ save });
    act(() => result.current.form.setValues({ end: '08:00' }));
    unmount();
    await settle();
    expect(save).not.toHaveBeenCalled();
    expect(notifyError).toHaveBeenCalledTimes(1);
    expect(notifyError).toHaveBeenCalledWith('Modification non enregistrée : l’occurrence, un champ est invalide.');
  });
});

describe('leaving by an action of the panel (« Ouvrir la routine »)', () => {
  it('waits for the save running, then saves what still differs', async () => {
    const first = deferred();
    const save = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    const { result } = mount({ save });
    act(() => result.current.form.setValues({ end: '18:00' }));
    act(() => void result.current.closing.submit(result.current.form.getValues()));
    act(() => result.current.form.setValues({ start: '10:00' }));
    let left: boolean | null = null;
    const leaving = result.current.closing.leave().then((value) => (left = value));
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    expect(left).toBeNull();
    await act(async () => {
      first.resolve(undefined);
      await leaving;
    });
    expect(left).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0]).toEqual({ ...SAVED, start: '10:00', end: '18:00' });
  });

  it('invalid: stays (false), nothing saved', async () => {
    const save = vi.fn<(values: Values) => Promise<void>>(() => Promise.resolve());
    const { result } = mount({ save });
    act(() => result.current.form.setValues({ end: '08:00' }));
    let left: boolean | null = null;
    await act(async () => {
      left = await result.current.closing.leave();
    });
    expect(left).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('a change given up for an action on the item (« Supprimer », « Annuler »)', () => {
  it('kept until the action is chosen; chosen: dropped and the panel closed once', () => {
    const close = vi.fn();
    const { result } = mount({ save: vi.fn(() => Promise.resolve()) });
    act(() => result.current.form.setValues({ end: '18:00' }));
    const giveUp = result.current.closing.giveUp(close);
    // Declined before being chosen (the scope dismissed): the input is kept, nothing told.
    giveUp.declined();
    expect(result.current.form.isDirty()).toBe(true);
    expect(close).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();
    act(() => giveUp.chosen());
    expect(result.current.form.isDirty()).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('a later question declined tells the change dropped; nothing when there was none', () => {
    const { result } = mount({ save: vi.fn(() => Promise.resolve()) });
    const unchanged = result.current.closing.giveUp(vi.fn());
    act(() => unchanged.chosen());
    unchanged.declined();
    expect(notifyError).not.toHaveBeenCalled();
    act(() => result.current.form.setValues({ end: '18:00' }));
    const changed = result.current.closing.giveUp(vi.fn());
    act(() => changed.chosen());
    changed.declined();
    expect(notifyError).toHaveBeenCalledWith('Modification non enregistrée : l’occurrence, question refusée.');
  });
});

describe('shown and focus', () => {
  it('shown under StrictMode (mounted twice): what follows the save goes to the form', async () => {
    let shown: boolean | null = null;
    const { result } = mount(
      {
        save: (_values, isShown) => {
          shown = isShown();
          return Promise.resolve();
        },
      },
      true,
    );
    await act(() => result.current.closing.submit({ ...SAVED, end: '18:00' }));
    expect(shown).toBe(true);
  });

  it('the field focused when the save started (Enter) gets the focus back once it is done', async () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    const answer = deferred();
    const { result } = mount({ save: () => answer.promise });
    act(() => void result.current.closing.submit({ ...SAVED, end: '18:00' }));
    // Its fields disabled meanwhile: the focus is lost.
    input.blur();
    expect(document.activeElement).toBe(document.body);
    await act(async () => answer.resolve(undefined));
    expect(document.activeElement).toBe(input);
    input.remove();
  });
});
