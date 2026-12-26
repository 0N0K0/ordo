import { Group, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { STALE_PAGE_CODE } from '@ordo/shared';
import { ArrowCounterClockwiseIcon, ArrowRightIcon, ArrowsClockwiseIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { GraphQLRequestError } from '../../api/graphql-client';
import { reloadApp } from '../../lib/reload-app';
import { FEEDBACK_COLORS } from './feedback-colors';
import { ErrorFeedbackIcon, InfoFeedbackIcon, SuccessFeedbackIcon, WarningFeedbackIcon } from './feedback-icons';
import { ActionButton } from '../actions/ActionButton';

/**
 * Toasts (top right): an error stays until closed; any other closes on its own (paused while hovered), sooner when
 * there is nothing to act on.
 */
const AUTO_CLOSE_MS = 4000;
/** A toast with a title, text to read or actions: a little longer. */
const AUTO_CLOSE_READ_MS = 8000;

/** Action of a toast: a button closing it then acting (open a page, tick a routine, reload…). */
export interface NotifyAction {
  label: string;
  /** Icon before the label. Optional. Default = an arrow (most of them open a page). */
  icon?: ReactNode;
  onClick: () => void;
}

/**
 * Body of a toast: its text lines (empty ones left out), then its action buttons, each closing the toast first.
 * @param {string} id Toast.
 * @param {(string | null | undefined | false)[]} lines Text lines.
 * @param {NotifyAction[]} actions Actions.
 * @returns {ReactNode} Body.
 */
function toastBody(id: string, lines: (string | null | undefined | false)[], actions: NotifyAction[]): ReactNode {
  return (
    <Stack gap={4}>
      {lines.filter(Boolean).map((line, index) => (
        // eslint-disable-next-line no-restricted-syntax -- lines of a toast, read only: its place is its key.
        <Text key={index} size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {line}
        </Text>
      ))}
      {actions.length > 0 && (
        <Group gap={4} wrap="wrap">
          {actions.map((action) => (
            <ActionButton
              priority="tertiary"
              key={action.label}
              icon={action.icon ?? <ArrowRightIcon aria-hidden />}
              onClick={() => {
                notifications.hide(id);
                action.onClick();
              }}
            >
              {action.label}
            </ActionButton>
          ))}
        </Group>
      )}
    </Stack>
  );
}

/** « Recharger » of a toast: the page reloaded on the version deployed (`reloadApp`). */
export const RELOAD_ACTION: NotifyAction = { label: 'Recharger', icon: <ArrowsClockwiseIcon aria-hidden />, onClick: () => void reloadApp() };

let sequence = 0;

/**
 * Shows an information toast (alarm, reminder, new mail, new version…): a title, text lines and actions, closing on
 * its own after a while. The same id replaces the toast shown with it.
 * @param {object} toast Toast.
 * @param {string} [toast.id] Id. Optional. Default = a new one.
 * @param {string} toast.title Title.
 * @param {(string | null | undefined | false)[]} [toast.lines] Text lines. Optional.
 * @param {NotifyAction[]} [toast.actions] Actions. Optional.
 * @param {ReactNode} [toast.icon] Icon of its source (alarm, calendar, mail…). Optional. Default = information.
 * @returns {void}
 */
export function notifyInfo({
  id,
  title,
  lines = [],
  actions = [],
  icon,
}: {
  id?: string;
  title: string;
  lines?: (string | null | undefined | false)[];
  actions?: NotifyAction[];
  icon?: ReactNode;
}): void {
  const key = id ?? `ordo-info-${(sequence += 1)}`;
  // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
  notifications.show({ id: key, color: FEEDBACK_COLORS.info, icon: icon ?? <InfoFeedbackIcon />, title, message: toastBody(key, lines, actions), autoClose: AUTO_CLOSE_READ_MS });
}

/**
 * Shows the toast of an alarm ringing (or snoozed): like an information toast, but it stays until one of its actions
 * (« Arrêter », « Répéter dans N min ») closes it, and no close button. The same id updates the toast
 * shown with it, in place.
 * @param {object} toast Toast.
 * @param {string} toast.id Id (the key of the ring).
 * @param {string} toast.title Title.
 * @param {(string | null | undefined | false)[]} [toast.lines] Text lines. Optional.
 * @param {NotifyAction[]} [toast.actions] Actions. Optional.
 * @param {ReactNode} [toast.icon] Icon of its source. Optional. Default = information.
 * @param {boolean} [toast.ringing] Ringing now: the warning color (else the information one). Optional. Default = false.
 * @returns {void}
 */
export function notifyAlarm({ id, title, lines = [], actions = [], icon, ringing = false }: { id: string; title: string; lines?: (string | null | undefined | false)[]; actions?: NotifyAction[]; icon?: ReactNode; ringing?: boolean }): void {
  const toast = { id, color: ringing ? FEEDBACK_COLORS.warning : FEEDBACK_COLORS.info, icon: icon ?? <InfoFeedbackIcon />, title, message: toastBody(id, lines, actions), autoClose: false as const, withCloseButton: false };
  // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
  notifications.show(toast);
  // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
  notifications.update(toast);
}

/**
 * Closes a toast shown with an id (an alarm stopped in another tab).
 * @param {string} id Id.
 * @returns {void}
 */
export function closeToast(id: string): void {
  notifications.hide(id);
}

/**
 * Success toast: closes on its own.
 * @param {string} message Message.
 * @returns {object} Toast.
 */
const successToast = (message: string) => ({ color: FEEDBACK_COLORS.success, icon: <SuccessFeedbackIcon />, message, autoClose: AUTO_CLOSE_MS });

/**
 * Error toast: stays until closed.
 * @param {string} message Message.
 * @returns {object} Toast.
 */
const errorToast = (message: string) => ({ color: FEEDBACK_COLORS.error, icon: <ErrorFeedbackIcon />, title: 'Erreur', message, autoClose: false as const });

/**
 * Shows a success toast that closes on its own; with actions (open the item made…), a little later, its actions under
 * the message.
 * @param {string} message Message to display.
 * @param {NotifyAction[]} [actions] Actions. Optional. Default = none.
 * @returns {void}
 */
export function notifySuccess(message: string, actions: NotifyAction[] = []): void {
  if (!actions.length) {
    // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
    notifications.show(successToast(message));
    return;
  }
  const id = `ordo-success-${(sequence += 1)}`;
  // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
  notifications.show({ ...successToast(message), id, message: toastBody(id, [message], actions), autoClose: AUTO_CLOSE_READ_MS });
}

/**
 * Shows a warning toast that closes on its own, a little later than a success one.
 * @param {string} title Title.
 * @param {string} message Message to display.
 * @returns {void}
 */
export function notifyWarning(title: string, message: string): void {
  // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
  notifications.show({ color: FEEDBACK_COLORS.warning, icon: <WarningFeedbackIcon />, title, message, autoClose: AUTO_CLOSE_READ_MS });
}

/**
 * Shows an error toast that stays until closed, with its actions (« Réessayer »…), each closing it first.
 * @param {string} message Message to display.
 * @param {NotifyAction[]} [actions] Actions. Optional. Default = none.
 * @param {string} [toastId] Id: a toast with this id already shown stays alone. Optional. Default = a new one.
 * @returns {void}
 */
export function notifyError(message: string, actions: NotifyAction[] = [], toastId?: string): void {
  const id = toastId ?? `ordo-error-${(sequence += 1)}`;
  // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
  notifications.show({ ...errorToast(message), id, message: actions.length ? toastBody(id, [message], actions) : message });
}

/**
 * Error of a mutation (or of any action), told in an error toast: the handler every `onError` takes.
 * @param {Error} error Error.
 * @returns {void}
 */
export const onMutationError = (error: Error): void => notifyFailure(error);

/** Options of a mutation whose success needs no toast (or is told elsewhere): its error in an error toast. */
// eslint-disable-next-line no-restricted-syntax -- ON_ERROR itself.
export const ON_ERROR: { onError: (error: Error) => void } = { onError: onMutationError };

/**
 * Error handler of a change shown before it is saved (a drag in the calendar): told, then put back in place.
 * @param {() => void} [revert] Puts it back. Optional.
 * @returns {(error: Error) => void} Handler.
 */
export const revertOnError =
  (revert?: () => void) =>
  (error: Error): void => {
    onMutationError(error);
    revert?.();
  };

/**
 * Callbacks of a mutation without form: a toast once done, its error in an error toast.
 * @param {string | ((result: T) => string | { info: string } | null)} message Success message (« Alarme supprimée. »), or made from what the mutation returned: `{ info }` when nothing was done but it is worth telling (an information toast: « Ce chrono était déjà arrêté. »), null when nothing is to tell (no toast).
 * @returns {{ onSuccess: (result: T) => void, onError: (error: Error) => void }} Callbacks.
 */
export function toastCallbacks<T = unknown>(message: string | ((result: T) => string | { info: string } | null)): { onSuccess: (result: T) => void; onError: (error: Error) => void } {
  return {
    onSuccess: (result) => {
      const text = typeof message === 'string' ? message : message(result);
      if (text === null) return;
      if (typeof text === 'string') notifySuccess(text);
      else notifyInfo({ title: text.info });
    },
    onError: onMutationError,
  };
}

/** An action the user declined at its confirmation (« Annuler »): it stops there, without an error toast. */
export class ActionDeclined extends Error {
  /**
   * @param {string} [message] What was declined. Optional. Default = « Action annulée. ».
   */
  constructor(message = 'Action annulée.') {
    super(message);
    this.name = 'ActionDeclined';
  }
}

/** Message of an error thrown without one (not an `Error`). */
const UNEXPECTED_ERROR = 'Une erreur inattendue est survenue.';

/**
 * Failure of an action caught in a `catch` (whatever was thrown), told in an error toast: its message, or a fallback
 * when it has none (never an empty toast). The one rule of every error toast (onMutationError, useAsyncAction, forms…).
 * An expired session is silent: the app goes back to the sign-in page; an action declined at its confirmation
 * (`ActionDeclined`) too.
 * @param {unknown} error What was thrown.
 * @param {string} [fallback] Message when it has none. Optional. Default = « Une erreur inattendue est survenue. ».
 * @param {NotifyAction[]} [actions] Actions of the toast (« Réessayer »…). Optional. Default = none.
 * @returns {void}
 */
export function notifyFailure(error: unknown, fallback: string = UNEXPECTED_ERROR, actions: NotifyAction[] = []): void {
  if (notifiedStalePage(error)) return;
  const message = failureMessage(error, fallback);
  if (message !== null) notifyError(message, actions);
}

/** Id of the toast of a page older than the version deployed: one toast, however many writes it refused. */
/**
 * Message of a failed write to show in its form (under its field), or null when it is told elsewhere: a write refused
 * because the page is of an older version goes to its toast with « Recharger » (`notifiedStalePage`).
 * @param {unknown} error What was thrown.
 * @param {string} [fallback=UNEXPECTED_ERROR] Message when the error has none. Optional.
 * @returns {string | null} Message for the form, or null.
 */
export function formFailureMessage(error: unknown, fallback: string = UNEXPECTED_ERROR): string | null {
  if (notifiedStalePage(error)) return null;
  return error instanceof Error && error.message ? error.message : fallback;
}

const STALE_PAGE_TOAST = 'ordo-stale-page';

/**
 * Tells a write refused because the page was built before the version deployed (`STALE_PAGE`): its error toast, with
 * « Recharger » (on the version deployed), shown once whatever the number of writes refused.
 * @param {unknown} error What was thrown.
 * @returns {boolean} Whether it was such a refusal (told).
 */
function notifiedStalePage(error: unknown): boolean {
  if (!(error instanceof GraphQLRequestError) || error.code !== STALE_PAGE_CODE) return false;
  // eslint-disable-next-line no-restricted-syntax -- notifyFailure itself (the message of the API, never empty).
  notifyError(error.message, [RELOAD_ACTION], STALE_PAGE_TOAST);
  return true;
}

/**
 * Message of a failure as its error toast tells it, or null when it is silent: an expired session (the app goes back
 * to the sign-in page), an action declined at its confirmation.
 * @param {unknown} error What was thrown.
 * @param {string} fallback Message when it has none.
 * @returns {string | null} Message.
 */
function failureMessage(error: unknown, fallback: string): string | null {
  // eslint-disable-next-line no-restricted-syntax -- notifyFailure itself.
  if (error instanceof GraphQLRequestError && error.code === 'UNAUTHENTICATED') return null;
  // Declined at its confirmation: nothing failed.
  if (error instanceof ActionDeclined) return null;
  return error instanceof Error && error.message ? error.message : fallback;
}

/** A toast « … en cours » turned, in place, into the outcome of its action. */
export interface ProgressToast {
  /** Turns it into a success toast. */
  success: (message: string) => void;
  /** Turns it into an error toast (stays until closed). */
  error: (message: string) => void;
  /** Turns it into the error toast of a failure (`notifyFailure` rules: closed when silent). */
  failure: (error: unknown) => void;
}

/**
 * Shows a toast with a spinner while a long action runs (« Envoi sur GitHub… »), without close button, then turns it in
 * place into the success or the error toast of its outcome (shown anew if it was swiped away meanwhile). Not
 * `notifications.promise`: the outcome follows the rules of the app's toasts (`failureMessage`, silent failures).
 * @param {string} message What runs.
 * @returns {ProgressToast} How it ends.
 */
export function notifyProgress(message: string): ProgressToast {
  const id = `ordo-progress-${(sequence += 1)}`;
  let dismissed = false;
  // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
  notifications.show({ id, loading: true, message, autoClose: false, withCloseButton: false, onClose: () => (dismissed = true) });
  /**
   * Turns the toast into its outcome.
   * @param {object} toast Toast of the outcome.
   * @returns {void}
   */
  const settle = (toast: ReturnType<typeof successToast> | ReturnType<typeof errorToast>) => {
    // Swiped away while it ran: the outcome is shown in a toast of its own (an update would find nothing).
    // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
    if (dismissed) notifications.show(toast);
    // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
    else notifications.update({ id, loading: false, withCloseButton: true, title: undefined, onClose: undefined, ...toast });
  };
  return {
    success: (text) => settle(successToast(text)),
    error: (text) => settle(errorToast(text)),
    failure: (error) => {
      const text = failureMessage(error, UNEXPECTED_ERROR);
      if (text === null || notifiedStalePage(error)) notifications.hide(id);
      else settle(errorToast(text));
    },
  };
}

/**
 * Shows a success toast with an "Annuler" button, for a few seconds.
 * @param {string} message Message to display.
 * @param {() => void} onUndo Reverts the action.
 * @returns {void}
 */
export function notifyWithUndo(message: string, onUndo: () => void): void {
  const id = `ordo-undo-${(sequence += 1)}`;
  // eslint-disable-next-line no-restricted-syntax -- the toasts of the app.
  notifications.show({
    id,
    color: FEEDBACK_COLORS.success,
    icon: <SuccessFeedbackIcon />,
    autoClose: AUTO_CLOSE_READ_MS,
    message: toastBody(id, [message], [{ label: 'Annuler', icon: <ArrowCounterClockwiseIcon aria-hidden />, onClick: onUndo }]),
  });
}
