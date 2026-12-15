import type { schemaResolver } from '@mantine/form';

/** Standard schema (zod) of the values of a form. */
export type FormSchema = Parameters<typeof schemaResolver>[0];

/**
 * Errors under a field of a form, by path inside it (`address.city` → `city`): for an editor of a whole object or list
 * (an address, phones).
 * @param {Record<string, unknown>} errors Errors of the form.
 * @param {string} field Field.
 * @returns {Record<string, string>} Errors of the field.
 */
export function nestedErrors(errors: Record<string, unknown>, field: string): Record<string, string> {
  const prefix = `${field}.`;
  return Object.fromEntries(
    Object.entries(errors)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, message]) => [key.slice(prefix.length), String(message)]),
  );
}

/**
 * Same value, compared as JSON (lists, objects); a file chosen by itself (two files have the same JSON).
 * @param {unknown} a Value.
 * @param {unknown} b Value.
 * @returns {boolean} Whether they are the same.
 */
export const sameValue = (a: unknown, b: unknown): boolean => a === b || (!(a instanceof Blob) && !(b instanceof Blob) && JSON.stringify(a ?? null) === JSON.stringify(b ?? null));

/**
 * Field of a path of the form: its first segment (`links.0.url` → `links`).
 * @param {string} path Path.
 * @returns {string} Field.
 */
export const fieldOf = (path: string): string => path.split('.')[0];

/**
 * Whether one of these fields, or one of their parts (« links.0.url »), is in error: a folded group of them unfolds.
 * @param {Record<string, unknown>} errors Errors of the form, by path.
 * @param {readonly string[]} fields Fields.
 * @returns {boolean} In error.
 */
export const hasFieldError = (errors: Record<string, unknown>, fields: readonly string[]): boolean => Object.entries(errors).some(([path, error]) => Boolean(error) && fields.includes(fieldOf(path)));

/**
 * Errors of some fields, as the schema finds them on all the values (a rule across fields counts), by path.
 * @param {FormSchema} schema Standard schema.
 * @param {Record<string, unknown>} values Values.
 * @param {readonly string[]} fields Fields checked.
 * @returns {Record<string, string>} Errors.
 */
export function fieldErrors(schema: FormSchema, values: Record<string, unknown>, fields: readonly string[]): Record<string, string> {
  const result = schema['~standard'].validate(values);
  // The schemas of the app are synchronous (zod): an asynchronous one checks nothing here (the API still does).
  if (result instanceof Promise || !result.issues) return {};
  const errors: Record<string, string> = {};
  for (const issue of result.issues) {
    const path = (issue.path ?? []).map((segment) => String(typeof segment === 'object' ? segment.key : segment)).join('.');
    if (fields.includes(fieldOf(path)) && !(path in errors)) errors[path] = issue.message;
  }
  return errors;
}

/** State of a group of fields saved together by « Enregistrer »: what its button shows. */
export interface FieldGroupState {
  /** One of its fields differs from what is saved. */
  changed: boolean;
  /** One of its fields is refused by the schema (or holds an error shown under it). */
  invalid: boolean;
}

/**
 * State of a group of fields saved together: changed when one of them differs from what is saved, invalid when the
 * schema refuses one of them or one shows an error.
 * @param {object} group Group.
 * @param {FormSchema} group.schema Standard schema of the values.
 * @param {Record<string, unknown>} group.values Values of the form, as they are saved.
 * @param {Record<string, unknown>} group.saved Values as saved.
 * @param {readonly string[]} group.fields Fields of the group.
 * @param {Record<string, unknown>} [group.errors] Errors shown in the form, by path. Optional. Default = none.
 * @returns {FieldGroupState} State.
 */
export function fieldGroupState({ schema, values, saved, fields, errors = {} }: { schema: FormSchema; values: Record<string, unknown>; saved: Record<string, unknown>; fields: readonly string[]; errors?: Record<string, unknown> }): FieldGroupState {
  const changed = fields.some((field) => !sameValue(values[field], saved[field]));
  const invalid = changed && (hasFieldError(errors, fields) || Object.keys(fieldErrors(schema, values, fields)).length > 0);
  return { changed, invalid };
}

/**
 * Fields saved on their own (on their change, on leaving them, when the panel closes): those outside the group saved
 * together by « Enregistrer ».
 * @param {readonly T[]} fields Fields.
 * @param {readonly string[]} together Fields of the group.
 * @returns {T[]} Fields saved on their own.
 */
export const soloFields = <T extends string>(fields: readonly T[], together: readonly string[]): T[] => fields.filter((field) => !together.includes(fieldOf(field)));

/**
 * State of the « Enregistrer » of a group of fields saved together: disabled while nothing changed or one field is
 * invalid, waiting while its save runs.
 * @param {FieldGroupState & { saving: boolean }} group Group and whether its save runs.
 * @returns {{ disabled: boolean, loading: boolean }} State of the button.
 */
export const groupSaveState = ({ changed, invalid, saving }: FieldGroupState & { saving: boolean }): { disabled: boolean; loading: boolean } => ({
  disabled: !saving && (!changed || invalid),
  loading: saving,
});

/**
 * Fields a `commit` asked by a form sends: those of the group saved together only when it asks for them on purpose (a
 * change that empties the group, `withGroup`), never by accident.
 * @param {readonly T[]} fields Fields asked.
 * @param {readonly string[]} together Fields of the group.
 * @param {boolean} withGroup The fields of the group are sent too.
 * @returns {T[]} Fields sent.
 */
export const committedFields = <T extends string>(fields: readonly T[], together: readonly string[], withGroup: boolean): T[] => (withGroup ? [...fields] : soloFields(fields, together));

/**
 * Fields sent by the save of a group: its own, and those it gives a value to (`derive`: a due date), which are put back
 * with it when the save fails.
 * @param {readonly string[]} together Fields of the group.
 * @param {Record<string, unknown>} extra Values it gives to other fields.
 * @returns {string[]} Fields sent.
 */
export const groupFields = (together: readonly string[], extra: Record<string, unknown>): string[] => [...new Set([...together, ...Object.keys(extra)])];

/**
 * Changes sent by a save: the fields that differ from what is saved (or all of them, `always`), as they are saved. A
 * failure puts these fields back, the values a group gives to other fields included.
 * @param {readonly string[]} fields Fields saved.
 * @param {Record<string, unknown>} values Values as they are saved.
 * @param {Record<string, unknown>} saved Values as saved before.
 * @param {boolean} always Sent even unchanged.
 * @returns {Record<string, unknown>} Changes.
 */
export const fieldChanges = (fields: readonly string[], values: Record<string, unknown>, saved: Record<string, unknown>, always: boolean): Record<string, unknown> =>
  Object.fromEntries(fields.filter((field) => always || !sameValue(values[field], saved[field])).map((field) => [field, values[field]]));

/**
 * What closing the panel (or leaving the page) does with a group saved together: nothing when it did not change, its
 * save when it is valid, otherwise the panel stays open with its errors (nothing lost).
 * @param {FieldGroupState} group State of the group.
 * @returns {'none' | 'save' | 'stay'} Decision.
 */
export const groupCloseDecision = ({ changed, invalid }: FieldGroupState): 'none' | 'save' | 'stay' => (!changed ? 'none' : invalid ? 'stay' : 'save');

/**
 * Closes a group saved together (the panel closing, the form going away): nothing when it did not change, its save when
 * it is valid, otherwise its errors shown and the panel kept open (`groupCloseDecision`).
 * @param {FieldGroupState} group State of the group.
 * @param {() => boolean} save Saves the group; false when it finds a field invalid.
 * @param {() => void} showErrors Shows the errors of the group under its fields.
 * @returns {boolean} False when the panel stays open (the group invalid, not saved).
 */
export function closeGroup(group: FieldGroupState, save: () => boolean, showErrors: () => void): boolean {
  const decision = groupCloseDecision(group);
  if (decision === 'none') return true;
  if (decision === 'save') return save();
  showErrors();
  return false;
}

/** Why a change of a form gone was not saved: a field invalid, the item no longer editable, a question declined. */
export type LostChangeReason = 'invalid' | 'readOnly' | 'declined';

/** End of the message of a change not saved, by its reason. */
const LOST_REASONS: Record<LostChangeReason, string> = {
  invalid: 'un champ est invalide',
  readOnly: 'plus modifiable',
  declined: 'question refusée',
};

/**
 * Error told when a change typed in a form is not saved and the form no longer shows it: what was not saved and why.
 * @param {string} what What was changed, as in a sentence (« la connexion », « l’occurrence »).
 * @param {LostChangeReason} reason Why.
 * @returns {string} Message.
 */
export const lostChangeMessage = (what: string, reason: LostChangeReason): string => `Modification non enregistrée : ${what}, ${LOST_REASONS[reason]}.`;

/**
 * A change of a panel given up for an action on its item (deleting it): `chosen` once the action is chosen (drops the
 * change, closes the panel), `declined` when a later question of the action is declined (the change dropped is told).
 */
export interface GiveUp {
  chosen: () => void;
  declined: () => void;
}

/**
 * Gives up the change of a form for an action on its item: once chosen, the change is dropped and the panel closed;
 * a later question of the action declined tells the change dropped (`tell`), when there was one.
 * @param {object} form Form.
 * @param {() => boolean} form.changed Its values differ from what is saved.
 * @param {() => void} form.drop Drops the change (as saved again).
 * @param {() => void} form.close Closes its panel.
 * @param {() => void} form.tell Tells the change dropped.
 * @returns {GiveUp} Give up.
 */
export function giveUpChange({ changed, drop, close, tell }: { changed: () => boolean; drop: () => void; close: () => void; tell: () => void }): GiveUp {
  let dropped = false;
  return {
    chosen: () => {
      dropped = changed();
      drop();
      close();
    },
    declined: () => {
      if (dropped) tell();
    },
  };
}

/**
 * Error told when the form goes away (page changed, panel replaced, closed again) with its group changed but invalid,
 * so not saved: what was not saved and why; none otherwise.
 * @param {FieldGroupState} group State of the group.
 * @param {string} what What the group is, as in a sentence (« la connexion », « les totaux »).
 * @returns {string | null} Message; null: nothing lost.
 */
export const groupLostMessage = ({ changed, invalid }: FieldGroupState, what: string): string | null => (changed && invalid ? lostChangeMessage(what, 'invalid') : null);
