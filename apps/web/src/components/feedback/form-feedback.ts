import type { UseFormReturnType } from '@mantine/form';
import { GraphQLRequestError } from '../../api/graphql-client';
import { notifyFailure, notifySuccess } from './notify';

/**
 * Shows an API error: per-field messages on the form (when one of the fields is in it), otherwise a toast.
 * @param {UseFormReturnType<Values> | null} form Form to annotate (null: the form is gone, the panel closed: always a toast).
 * @param {unknown} error Error raised by the mutation.
 * @returns {void}
 */
export function showFormError<Values>(form: UseFormReturnType<Values> | null, error: unknown): void {
  const values = (form?.getValues() ?? {}) as Record<string, unknown>;
  if (form && error instanceof GraphQLRequestError && Object.keys(error.fields).some((field) => field.split('.')[0] in values)) {
    form.setErrors(error.fields);
    return;
  }
  notifyFailure(error);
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
    onError: (error) => showFormError(form, error),
  };
}
