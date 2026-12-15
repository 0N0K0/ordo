import type { UseFormReturnType } from '@mantine/form';
import { useEffect, useRef, useState } from 'react';
import { GraphQLRequestError } from '../api/graphql-client';
import { usePanelFlush } from '../components/panels/panels';
import { committedFields, fieldChanges, fieldErrors, fieldGroupState, fieldOf, groupCloseDecision, groupFields, groupLostMessage, sameValue, type FieldGroupState, type FormSchema } from '../lib/form';
import { notifyError, notifyFailure, notifyProgress, type ProgressToast } from '../components/feedback/notify';

/** Options of `useFieldSave`: how the fields of an existing item are saved. */
export interface FieldSaveOptions<Values> {
  /**
   * Saves fields of the existing item: those changed only (a patch), given with every value as saved before (the last
   * sent: what a value derived from another field is read from, written as an exception). Null: a new item, the
   * form stays a form saved by its button.
   */
  save: ((changes: Partial<Values>, previous: Values) => Promise<unknown>) | null;
  /** Standard schema (zod) of the values, the one of the form: checks a field before it is saved. */
  schema: FormSchema;
  /** Values of the item as the cache holds them now: followed when they change elsewhere (a cell, another tab). Optional. */
  saved?: Values;
  /** Fields saved on leaving them (texts, numbers, a description); the others are saved as soon as they change. Optional. Default = none. */
  onBlur?: readonly (keyof Values & string)[];
  /** Read only (archived…): nothing is saved. Optional. Default = false. */
  readOnly?: boolean;
  /** Called with what a save returned (a toast of links removed…). Optional. */
  onSaved?: (result: unknown, changes: Partial<Values>) => void;
  /**
   * Values as they are saved, from those of the form (a blank line dropped): compared with those saved and sent; the
   * form keeps what was typed (its errors found on it). Optional. Default = the values as they are.
   */
  toSaved?: (values: Values) => Values;
  /**
   * Errors the schema cannot find, on fields about to be saved (a password to type again once a server changed): the
   * fields are not saved, the errors under them. Optional.
   */
  check?: (values: Values, fields: readonly (keyof Values & string)[]) => Record<string, string>;
  /**
   * Fields that only make sense together (a connection, totals): saved together by « Enregistrer » (`group.save`,
   * `GroupSaveButton`) only, never on their change, on leaving them nor when the panel closes. Optional. Default = none.
   */
  together?: readonly (keyof Values & string)[];
  /**
   * Values the group gives to other fields, set and sent with it when it is saved (a due date from the payment terms).
   * Optional. Default = none.
   */
  derive?: (values: Values) => Partial<Values>;
  /**
   * What the group is, as in a sentence (« la connexion »): told in an error toast when the form goes away with the
   * group changed but invalid (not saved). Optional. Default = « les champs à enregistrer ensemble ».
   */
  togetherName?: string;
}

/** Options of a `commit`. */
export interface CommitOptions {
  /** Saved even unchanged (a save that carries more than the fields). Optional. Default = when they changed. */
  always?: boolean;
  /** The fields of the group given are sent too (a change that empties the group). Optional. Default = false. */
  withGroup?: boolean;
}

/** Group of fields saved together by « Enregistrer »: its state and its save. */
export interface FieldGroup extends FieldGroupState {
  /** The group can be saved: an existing item, not read only, with a group. */
  active: boolean;
  /** Its save runs. */
  saving: boolean;
  /** Checks and saves the group (with what it gives to other fields); false when one is invalid (not saved). */
  save: () => boolean;
}

/** What `useFieldSave` gives: the form, whether a save runs, and the save of fields now. */
export interface FieldSave<Values> {
  form: UseFormReturnType<Values>;
  saving: boolean;
  /**
   * Checks and saves the fields given now (no-op on a new item or read only); false when one is invalid (not saved).
   * Those of the group are left out, unless `withGroup`: a field whose change empties the group sends the emptied
   * group with it (the status or the direction of an entry and its settled documents).
   */
  commit: (fields: readonly (keyof Values & string)[], options?: CommitOptions) => boolean;
  /** Settles once the saves asked so far are done, failed ones included (before an action on the item as saved: a preview, a validation). */
  settled: () => Promise<void>;
  /**
   * Binding of an editor without `getInputProps` (a description, an address, phones) to a field saved on leaving it:
   * its value, its change, and its save when it is left.
   */
  fieldProps: <K extends keyof Values & string>(field: K) => { value: Values[K]; onChange: (value: Values[K]) => void; onBlur: () => void };
  /**
   * Binding of a field that tells when its value is chosen (`onCommit`: a color picked at once, typed on leaving it,
   * `ColorField`): its input props, saved on `onCommit` only, whatever `onBlur` lists.
   */
  commitProps: (field: keyof Values & string) => ReturnType<UseFormReturnType<Values>['getInputProps']> & { onCommit: () => void };
  /** The group of fields saved together by « Enregistrer » (`together`). */
  group: FieldGroup;
}

/**
 * Detail panel of an existing item, saved field by field as the task panel: the form of the item, whose
 * fields are saved as soon as they change (selects, dates, switches, lists, `setFieldValue` / `setValues`), or on
 * leaving them for those of `onBlur` (texts, numbers; Enter in a text too). Each field is checked first, its error
 * under it (the rules of `useAppForm`: on leaving it, then on every change); a field in error is not saved. The change
 * shows at once; the saves run one after the other; a failure puts the field back as saved, in an error toast (an
 * error of the API on a field goes under it; a confirmation declined, `ActionDeclined`, puts it back silently). Values
 * changed elsewhere are followed, but not while a field is being typed. What was not saved yet (a text being typed,
 * not left) is saved when the side panel holding the form closes (`usePanelFlush`: by its close button, Escape or a
 * click outside — an invalid field keeps it open once, its error under it), when the form goes away (the panel closed
 * by its content or replaced, the page changed) and when the browser leaves the page (`pagehide`, as far as the
 * browser lets the request go). Without `save` (a new item) or read only, the form is returned as it is: a form saved
 * by its button. The fields of `together` only make sense together: none of them is saved on its own (on its change,
 * on leaving it, nor by a `commit` without `withGroup`); « Enregistrer » (`group.save`, `GroupSaveButton`) checks and
 * sends those changed together, with what they give to other fields (`derive`), put back with them on a failure.
 * Closing the panel (or leaving the page) saves a changed group when it is valid; invalid, the panel stays open, its
 * errors under it, and when it cannot (page changed, panel replaced or closed again) an error toast tells what was not
 * saved and why (`togetherName`). A field whose change empties the group sends the emptied group with it (`commit(fields, {
 * withGroup: true })`: the status or the direction of an entry with its settled documents). A value of the group
 * changed elsewhere while it is typed and unsaved: the last save wins, as for any field.
 * @param {UseFormReturnType<Values>} base Form of the item (`useAppForm`).
 * @param {FieldSaveOptions<Values>} options How it is saved.
 * @returns {FieldSave<Values>} Form to bind the fields to, whether a save is running (`SaveStatus`), the save of
 *   fields now (those saved on leaving them, by an editor without `getInputProps`: a place), the end of the saves
 *   asked (`settled`, before an action on the item as saved), and the binding of an editor without `getInputProps` to
 *   a field saved on leaving it (`fieldProps`: a description, an address, phones), and of a field saved when it
 *   tells its value is chosen (`commitProps`: a color).
 */
export function useFieldSave<Values extends Record<string, unknown>>(base: UseFormReturnType<Values>, options: FieldSaveOptions<Values>): FieldSave<Values> {
  const { save, schema, saved, onBlur = [], readOnly = false, onSaved, toSaved = (values: Values) => values, check, together = [], derive, togetherName = 'les champs à enregistrer ensemble' } = options;
  const live = save !== null && !readOnly;
  // Values as saved (or being saved), and the last values of the cache seen.
  const savedValues = useRef<Values | null>(null);
  const seen = useRef<Values | undefined>(saved);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [pending, setPending] = useState(0);
  const [groupPending, setGroupPending] = useState(0);
  // Saves still running (read when the form goes away), the toast that follows them once it is gone, and the first
  // failure meanwhile (told by that toast, not under a field nobody sees any more).
  const running = useRef(0);
  const closed = useRef<ProgressToast | null>(null);
  const failedClosed = useRef<unknown>(null);

  /**
   * Values as saved (or being saved): those the form started with, until a save.
   * @returns {Values} Values.
   */
  const savedNow = (): Values => (savedValues.current ??= base.getInitialValues());

  /**
   * Saves fields once checked, when they changed (or always: a save that carries more than the fields, the moves of a
   * routine restored with its repetition).
   * @param {readonly string[]} fields Fields.
   * @param {boolean} [always] Saved even unchanged. Optional. Default = when they changed.
   * @param {object} [group] Save of the group saved together. Optional.
   * @param {Partial<Values>} group.extra Values it gives to other fields: checked with it, set in the form once valid.
   * @returns {boolean} False when one is invalid (not saved, its error under it).
   */
  const send = (fields: readonly string[], always = false, group?: { extra: Partial<Values> }): boolean => {
    const values = { ...base.getValues(), ...group?.extra } as Values;
    const previous = savedNow();
    const errors = { ...fieldErrors(schema, values, fields), ...check?.(values, fields as readonly (keyof Values & string)[]) };
    base.setErrors((current) => ({ ...Object.fromEntries(Object.entries(current).filter(([path]) => !fields.includes(fieldOf(path)))), ...errors }));
    if (Object.keys(errors).length) return false;
    if (group && Object.keys(group.extra).length) base.setValues(group.extra);
    const toSave = toSaved(values);
    // The values the group gives to other fields are among the fields: a failure puts them back too.
    const changes = fieldChanges(fields, toSave, previous, always) as Partial<Values>;
    const changed = Object.keys(changes);
    if (!changed.length || !save) return true;
    const next = { ...previous, ...changes } as Values;
    savedValues.current = next;
    running.current += 1;
    setPending((count) => count + 1);
    if (group) setGroupPending((count) => count + 1);
    queue.current = queue.current
      .then(() => save(changes, previous))
      .then(
        (result) => onSaved?.(result, changes),
        (error: unknown) => {
          // Form gone (the panel closed before the save ended): its toast tells the failure.
          if (closed.current) {
            failedClosed.current ??= error;
            return;
          }
          // Put back as saved; the API's errors on these fields go under them (what was typed stays).
          const back = Object.fromEntries(changed.map((field) => [field, previous[field]])) as Partial<Values>;
          savedValues.current = { ...(savedValues.current ?? previous), ...back };
          if (error instanceof GraphQLRequestError && Object.keys(error.fields).some((path) => changed.includes(fieldOf(path)))) {
            base.setErrors((current) => ({ ...current, ...error.fields }));
            return;
          }
          base.setValues(back);
          notifyFailure(error);
        },
      )
      .finally(() => {
        running.current -= 1;
        setPending((count) => count - 1);
        if (group) setGroupPending((count) => count - 1);
      });
    return true;
  };

  /**
   * Saves fields asked now, once checked, when they changed (or always); those of the group only with `withGroup`.
   * @param {readonly string[]} fields Fields.
   * @param {CommitOptions} [commitOptions] Options. Optional.
   * @returns {boolean} False when one is invalid (not saved, its error under it).
   */
  const commit = (fields: readonly string[], { always = false, withGroup = false }: CommitOptions = {}): boolean => {
    const sent = committedFields(fields, together, withGroup);
    return sent.length ? send(sent, always) : true;
  };

  // State of the group as last rendered, read when the form goes away.
  const lostGroup = useRef<() => string | null>(() => null);

  // Closed before its saves ended: a toast follows them, « Enregistrement… » then « Enregistré. » or the failure. Gone
  // with its group changed but invalid (the panel could not stay open): an error toast says it was not saved.
  useEffect(
    () => () => {
      const lost = lostGroup.current();
      if (lost) notifyError(lost);
      if (running.current === 0) return;
      const toast = notifyProgress('Enregistrement…');
      closed.current = toast;
      void queue.current.then(() => (failedClosed.current ? toast.failure(failedClosed.current) : toast.success('Enregistré.')));
    },
    [],
  );

  // Values changed elsewhere: taken, unless the field is being typed (it differs from what was saved).
  useEffect(() => {
    const before = seen.current;
    seen.current = saved;
    if (!saved || !before) return;
    const local = base.getValues();
    const adopted: Record<string, unknown> = {};
    for (const key of Object.keys(saved)) {
      if (sameValue(saved[key], before[key])) continue;
      if (sameValue(local[key], savedNow()[key])) adopted[key] = saved[key];
      savedValues.current = { ...savedNow(), [key]: saved[key] };
    }
    if (Object.keys(adopted).length) base.setValues(adopted as Partial<Values>);
  });

  /**
   * Settles once the saves asked so far are done (they never reject: a failure is shown, the field put back).
   * @returns {Promise<void>} Settled.
   */
  const settled = () => queue.current;

  /**
   * Saves the group together, with what it gives to other fields (`derive`).
   * @returns {boolean} False when one is invalid (not saved, its error under it).
   */
  const saveGroup = (): boolean => {
    if (!live || !together.length) return true;
    const extra = derive?.(base.getValues()) ?? {};
    return send(groupFields(together, extra), false, { extra });
  };
  /**
   * State of the group now: changed, invalid (none without a group, on a new item or read only).
   * @returns {FieldGroupState} State.
   */
  const groupState = (): FieldGroupState =>
    live && together.length ? fieldGroupState({ schema, values: toSaved(base.getValues()), saved: savedNow(), fields: together, errors: base.errors }) : { changed: false, invalid: false };
  const group: FieldGroup = { active: live && together.length > 0, saving: groupPending > 0, save: saveGroup, ...groupState() };
  useEffect(() => {
    lostGroup.current = () => groupLostMessage(groupState(), togetherName);
  });

  /**
   * Saves every field that differs from what was saved (a text being typed, not left yet), and the group changed when
   * it is valid; an invalid one is not saved, its errors shown (the panel stays open).
   * @returns {boolean} False when one is invalid (not saved, its error under it).
   */
  const flush = (): boolean => {
    const toSave = toSaved(base.getValues());
    const previous = savedNow();
    const fields = Object.keys(toSave).filter((field) => !sameValue(toSave[field], previous[field]));
    const solo = fields.length ? commit(fields) : true;
    const decision = groupCloseDecision(groupState());
    if (decision === 'none') return solo;
    if (decision === 'save') return saveGroup() && solo;
    base.setErrors((current) => ({ ...current, ...fieldErrors(schema, base.getValues(), together) }));
    return false;
  };

  // What was not saved yet is saved before the panel closes, when the form goes away or the page.
  usePanelFlush(live ? flush : () => true);

  if (!live) {
    /**
     * Binding of an editor to a field of the form saved by its button (nothing saved on leaving it).
     * @param {string} field Field.
     * @returns {{ value: unknown, onChange: (value: unknown) => void, onBlur: () => void }} Binding.
     */
    const formFieldProps: FieldSave<Values>['fieldProps'] = (field) => ({
      value: base.getValues()[field],
      onChange: (value) => base.setFieldValue(field, value as never),
      onBlur: () => undefined,
    });
    return { form: base, saving: pending > 0, commit: () => true, settled, fieldProps: formFieldProps, commitProps: (field) => ({ ...base.getInputProps(field), onCommit: () => undefined }), group };
  }

  /**
   * Whether a field is saved on leaving it.
   * @param {string} path Path.
   * @returns {boolean} Saved on blur.
   */
  const onLeave = (path: string) => (onBlur as readonly string[]).includes(fieldOf(path));

  const form: UseFormReturnType<Values> = {
    ...base,
    getInputProps: (path, inputOptions) => {
      const props = base.getInputProps(path, inputOptions);
      const field = fieldOf(String(path));
      return {
        ...props,
        onChange: (...args: unknown[]) => {
          (props.onChange as (...values: unknown[]) => void)(...args);
          if (!onLeave(field)) commit([field]);
        },
        onBlur: (...args: unknown[]) => {
          (props.onBlur as ((...values: unknown[]) => void) | undefined)?.(...args);
          if (onLeave(field)) commit([field]);
        },
      };
    },
    setFieldValue: (path, value, setOptions) => {
      base.setFieldValue(path, value, setOptions);
      if (!onLeave(String(path))) commit([fieldOf(String(path))]);
    },
    setValues: (values) => {
      base.setValues(values);
      const fields = Object.keys(typeof values === 'function' ? base.getValues() : values).filter((field) => !onLeave(field));
      if (fields.length) commit(fields);
    },
    // Enter in a text: the fields saved on leaving them are saved.
    onSubmit: () => (event) => {
      event?.preventDefault();
      commit(onBlur);
    },
  };
  /**
   * Binding of an editor to a field, saved on leaving it.
   * @param {string} field Field.
   * @returns {{ value: unknown, onChange: (value: unknown) => void, onBlur: () => void }} Binding.
   */
  const fieldProps: FieldSave<Values>['fieldProps'] = (field) => ({
    value: base.getValues()[field],
    onChange: (value) => form.setFieldValue(field, value as never),
    onBlur: () => commit([field]),
  });
  /**
   * Binding of a field saved when it tells its value is chosen (a color: picked, or typed then left).
   * @param {string} field Field.
   * @returns {object} Input props and `onCommit`.
   */
  const commitProps: FieldSave<Values>['commitProps'] = (field) => ({ ...base.getInputProps(field), onCommit: () => commit([field]) });
  return { form, saving: pending > 0, commit, settled, fieldProps, commitProps, group };
}
