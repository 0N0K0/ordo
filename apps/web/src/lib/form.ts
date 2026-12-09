import type { schemaResolver, UseFormReturnType } from '@mantine/form';
import { GraphQLRequestError } from '../api/graphql-client';
import { notifyFailure, notifySuccess } from '../components/feedback/notify';

/** Standard schema (zod) of the values of a form. */
export type FormSchema = Parameters<typeof schemaResolver>[0];

/**
 * Shows an API error: per-field messages on the form (when one of the fields is in it), otherwise a toast.
 * @param {UseFormReturnType<Values>} form Form to annotate.
 * @param {unknown} error Error raised by the mutation.
 * @returns {void}
 */
export function showFormError<Values>(form: UseFormReturnType<Values>, error: unknown): void {
  const values = form.getValues() as Record<string, unknown>;
  if (error instanceof GraphQLRequestError && Object.keys(error.fields).some((field) => field.split('.')[0] in values)) {
    form.setErrors(error.fields);
    return;
  }
  notifyFailure(error);
}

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

/** What follows the toast of `formCallbacks`, besides closing the form. */
interface FormCallbackOptions<T> {
  /** Called after `onDone` with what the mutation returned (opens the item created…). Optional. */
  then?: (result: T) => void;
}

/**
 * Callbacks of the mutation of a form: once saved, a toast tells it and the form closes; an error goes to its fields
 * (or a toast; without form, always a toast).
 * @param {UseFormReturnType<Values> | null} form Form (null: a panel without fields of its own, its errors in a toast).
 * @param {string | ((result: T) => string) | null} message Message once saved (« Jalon créé. »), or made from what the mutation returned; null: no toast (the page shows the outcome: signing in…).
 * @param {(result: T) => void} [onDone] Closes the form, given what the mutation returned (the id created…). Optional.
 * @param {FormCallbackOptions<T>} [options] What follows. Optional.
 * @returns {{ onSuccess: (result: T) => void, onError: (error: Error) => void }} Callbacks.
 */
export function formCallbacks<Values, T = unknown>(
  form: UseFormReturnType<Values> | null,
  message: string | ((result: T) => string) | null,
  onDone?: (result: T) => void,
  options: FormCallbackOptions<T> = {},
): { onSuccess: (result: T) => void; onError: (error: Error) => void } {
  return {
    onSuccess: (result) => {
      if (message !== null) notifySuccess(typeof message === 'string' ? message : message(result));
      onDone?.(result);
      options.then?.(result);
    },
    onError: (error) => (form ? showFormError(form, error) : notifyFailure(error)),
  };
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
