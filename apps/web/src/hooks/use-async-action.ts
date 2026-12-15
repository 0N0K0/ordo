import { useState } from 'react';
import { notifyFailure, notifySuccess } from '../components/feedback/notify';

interface AsyncActionOptions<T, A extends unknown[] = []> {
  /** Success toast once done (or made from the result). Optional. Default = none. */
  success?: string | ((result: T) => string);
  /** Error toast when the error has no message. Optional. Default = « Action impossible. ». */
  fallback?: string;
  /** Runs once done (after the success toast): closes the form, opens what was created… Optional. */
  onDone?: (result: T) => void;
  /** Tells the failure instead of the error toast (under a field of the form…), given what the action was run with. Optional. */
  onError?: (error: unknown, ...args: A) => void;
}

/**
 * Action of a form sent to the server (a mutation, a download…): waits while it runs, tells its success in a toast
 * then goes on, or tells its failure in an error toast.
 * @param {(...args: A) => Promise<T>} action Action (with what it is run with: the values of the form…).
 * @param {AsyncActionOptions<T, A>} [options] Toasts and what follows. Optional.
 * @returns {{ run: (...args: A) => Promise<void>, loading: boolean }} The action to run, and whether it is running.
 */
export function useAsyncAction<T, A extends unknown[] = []>(
  action: (...args: A) => Promise<T>,
  { success, fallback = 'Action impossible.', onDone, onError }: AsyncActionOptions<T, A> = {},
): { run: (...args: A) => Promise<void>; loading: boolean } {
  const [loading, setLoading] = useState(false);

  /**
   * Runs the action.
   * @param {A} args What the action is run with.
   * @returns {Promise<void>}
   */
  const run = async (...args: A) => {
    setLoading(true);
    try {
      const result = await action(...args);
      if (success) notifySuccess(typeof success === 'string' ? success : success(result));
      onDone?.(result);
    } catch (error) {
      if (onError) onError(error, ...args);
      else notifyFailure(error, fallback);
    } finally {
      // eslint-disable-next-line no-restricted-syntax -- useAsyncAction itself.
      setLoading(false);
    }
  };

  return { run, loading };
}
