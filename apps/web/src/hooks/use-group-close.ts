import type { UseFormReturnType } from '@mantine/form';
import { useEffect, useRef, useState } from 'react';
import { showFormError } from '../components/feedback/form-feedback';
import { ActionDeclined, notifyError } from '../components/feedback/notify';
import { usePanelFlush } from '../components/panels/panels';
import { closeGroup, fieldGroupState, giveUpChange, groupLostMessage, lostChangeMessage, type FieldGroupState, type FormSchema, type GiveUp } from '../lib/form';

/** A group of fields saved together by « Enregistrer », as its closing sees it. */
interface GroupClose {
  /** State of the group now (changed, invalid). */
  state: () => FieldGroupState;
  /** Saves the group, valid; false when it finds a field invalid. */
  save: () => boolean;
  /** Shows the errors of the group under its fields. */
  showErrors: () => void;
  /** What the group is, as in a sentence (« la connexion », « l’occurrence »): told when it is lost. */
  what: string;
}

/**
 * Closing of a group of fields saved together by « Enregistrer », in a side panel: gives what closing the panel (or the
 * form going away: panel replaced or closed by its content, another page) does, to register with `usePanelFlush`:
 * saves the group changed when it is valid; invalid, its errors under its fields, false (the panel stays open once,
 * `closeGroup`). When the form goes away with the group changed but invalid, a persistent error toast tells what was
 * not saved (`groupLostMessage`).
 * @param {GroupClose} group The group (the last one given is used).
 * @returns {() => boolean} Closing of the group: false when the panel stays open.
 */
export function useGroupClose(group: GroupClose): () => boolean {
  const latest = useRef(group);
  useEffect(() => {
    latest.current = group;
  });
  useEffect(
    () => () => {
      const lost = groupLostMessage(latest.current.state(), latest.current.what);
      if (lost) notifyError(lost);
    },
    [],
  );
  return () => closeGroup(latest.current.state(), latest.current.save, latest.current.showErrors);
}

export type { GiveUp };

/** What `useFormClose` gives to its form. */
export interface FormClose<Values> {
  /** Saves the values (« Enregistrer »): its failure under the fields while they are shown, else in a toast. */
  submit: (values: Values) => Promise<void>;
  /** A save runs (its fields disabled meanwhile). */
  saving: boolean;
  /** Closing of the form by an action of the panel (« Ouvrir la routine »): waits for a save running, saves it as the panel closing does, then settles; false when it stays (invalid). */
  leave: () => Promise<boolean>;
  /** Its change given up for an action on its item, closing the panel by `close` once chosen (`GiveUp`). */
  giveUp: (close: () => void) => GiveUp;
}

/**
 * Closing of a form whose fields are all saved together by its « Enregistrer » (`FormActions`) in a side panel, as a
 * group of `useFieldSave` (`useGroupClose`, registered with `usePanelFlush`). It runs the saves (`submit`, `saving`):
 * closing the panel saves the form changed and valid, keeps it open with its errors when invalid; nothing while it is
 * not active (read only) nor while a save runs (its fields are disabled then, that save goes on). A failure shows under
 * the fields while they are shown, else in a toast (the panel closed meanwhile; a question of the save declined:
 * « Modification non enregistrée : {what}, question refusée. »). Turned read only while changed (its item archived
 * elsewhere), the change is dropped and told in a persistent error toast. A change given up on purpose (the item
 * deleted from the panel, once confirmed) is dropped first by `form.resetDirty()`.
 * @param {object} options Options.
 * @param {UseFormReturnType<Values>} options.form Form.
 * @param {FormSchema} options.schema Standard schema of its values.
 * @param {boolean} options.active Its values can be saved (not read only).
 * @param {string} options.what What the form changes, as in a sentence (« l’occurrence »).
 * @param {(values: Values, shown: () => boolean) => Promise<unknown>} options.save Saves the values, rejected on a failure;
 *   `shown()`: the form is still shown (what follows the save goes to it).
 * @returns {FormClose<Values>} Save, its state, and the closing by an action.
 */
export function useFormClose<Values extends Record<string, unknown>>({
  form,
  schema,
  active,
  what,
  save,
}: {
  form: UseFormReturnType<Values>;
  schema: FormSchema;
  active: boolean;
  what: string;
  save: (values: Values, shown: () => boolean) => Promise<unknown>;
}): FormClose<Values> {
  const [running, setRunning] = useState(0);
  const saving = running > 0;
  // The saves running (read when the panel closes, before a render shows them) and the last one started.
  const runningNow = useRef(0);
  const lastSave = useRef<Promise<void> | null>(null);
  // Shown: false once a save on closing started, or gone (set again when mounted again, as in strict mode).
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  // Focused when a save started: its fields are disabled meanwhile, the focus goes back to it once done.
  const focused = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (saving) return;
    const element = focused.current;
    focused.current = null;
    if (element?.isConnected && shown.current && (!document.activeElement || document.activeElement === document.body)) element.focus();
  }, [saving]);
  // Turned read only while changed: the change is dropped, and told.
  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current && !active && form.isDirty()) {
      notifyError(lostChangeMessage(what, 'readOnly'));
      form.resetDirty();
    }
    wasActive.current = active;
  });

  /**
   * Runs a save, its failure told under the fields while they are shown, else in a toast.
   * @param {Values} values Values.
   * @returns {Promise<void>} Settled once saved or failed.
   */
  const submit = (values: Values): Promise<void> => {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) focused.current ??= document.activeElement;
    runningNow.current += 1;
    setRunning((count) => count + 1);
    const run = (async () => {
      try {
        await save(values, () => shown.current);
      } catch (error) {
        if (shown.current) showFormError(form, error);
        else if (error instanceof ActionDeclined) notifyError(lostChangeMessage(what, 'declined'));
        else showFormError(null, error);
      } finally {
        runningNow.current -= 1;
        setRunning((count) => count - 1);
      }
    })();
    lastSave.current = run;
    return run;
  };

  const close = useGroupClose({
    state: () => {
      const values = form.getValues();
      return active && runningNow.current === 0 ? fieldGroupState({ schema, values, saved: form.getInitialValues(), fields: Object.keys(values), errors: form.errors }) : { changed: false, invalid: false };
    },
    save: () => {
      const values = form.getValues();
      // Saved once: the form going away right after the panel closed does not send it again.
      form.resetDirty(values);
      shown.current = false;
      void submit(values);
      return true;
    },
    showErrors: () => void form.validate(),
    what,
  });
  usePanelFlush(close);
  return {
    submit,
    saving,
    leave: async () => {
      // A save running (« Enregistrer »): waited for first, then what still differs is saved.
      while (runningNow.current > 0) await lastSave.current;
      lastSave.current = null;
      if (!close()) return false;
      await lastSave.current;
      return true;
    },
    giveUp: (close) => giveUpChange({ changed: () => form.isDirty(), drop: () => form.resetDirty(), close, tell: () => notifyError(lostChangeMessage(what, 'declined')) }),
  };
}
