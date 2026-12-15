import type { UseFormReturnType } from '@mantine/form';
import { useEffect, useRef } from 'react';
import { notifyError } from '../components/feedback/notify';
import { usePanelFlush } from '../components/panels/panels';
import { closeGroup, fieldGroupState, groupLostMessage, type FieldGroupState, type FormSchema } from '../lib/form';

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
 * Closing of a group of fields saved together by « Enregistrer », in a side panel: closing the panel (or the form going
 * away: panel replaced or closed by its content, another page) saves the group changed when it is valid; invalid, the
 * panel stays open once, its errors under its fields (`closeGroup`, `usePanelFlush`); when the form goes away with the
 * group changed but invalid, a persistent error toast tells what was not saved (`groupLostMessage`).
 * @param {GroupClose} group The group (the last one given is used).
 * @returns {void}
 */
export function useGroupClose(group: GroupClose): void {
  const latest = useRef(group);
  useEffect(() => {
    latest.current = group;
  });
  usePanelFlush(() => closeGroup(latest.current.state(), latest.current.save, latest.current.showErrors));
  useEffect(
    () => () => {
      const lost = groupLostMessage(latest.current.state(), latest.current.what);
      if (lost) notifyError(lost);
    },
    [],
  );
}

/**
 * Closing of a form whose fields are all saved together by its « Enregistrer » (`FormActions`) in a side panel, as a
 * group of `useFieldSave` (`useGroupClose`): closing the panel saves the form changed and valid (`save`, told it runs
 * while the form goes away: its outcome in a toast), keeps it open with its errors when invalid; nothing while it is not
 * active (read only) or while a save runs (that save goes on). A change given up on purpose (deleting the item from the
 * panel) is dropped first by `form.resetDirty()`.
 * @param {object} options Options.
 * @param {UseFormReturnType<Values>} options.form Form.
 * @param {FormSchema} options.schema Standard schema of its values.
 * @param {boolean} options.active Its values can be saved (not read only).
 * @param {boolean} options.saving A save runs.
 * @param {string} options.what What the form changes, as in a sentence (« l’occurrence »).
 * @param {(values: Values) => void} options.save Saves the values, the form going away.
 * @returns {void}
 */
export function useFormClose<Values extends Record<string, unknown>>({
  form,
  schema,
  active,
  saving,
  what,
  save,
}: {
  form: UseFormReturnType<Values>;
  schema: FormSchema;
  active: boolean;
  saving: boolean;
  what: string;
  save: (values: Values) => void;
}): void {
  useGroupClose({
    state: () => {
      const values = form.getValues();
      return active && !saving ? fieldGroupState({ schema, values, saved: form.getInitialValues(), fields: Object.keys(values), errors: form.errors }) : { changed: false, invalid: false };
    },
    save: () => {
      const values = form.getValues();
      // Saved once: the form going away right after the panel closed does not send it again.
      form.resetDirty(values);
      save(values);
      return true;
    },
    showErrors: () => void form.validate(),
    what,
  });
}
