import { TASK_AUTOMATIONS_EXTENSION, type TaskAutomationReport } from '@ordo/shared';
import { useEffect } from 'react';
import { onResponseExtensions } from '../../../api/graphql-client';
import { useAutomationToasts } from '../hooks/use-automation-toasts';

/**
 * Tells the automations of the tasks a change applied (the API lists them in its answer, whatever the change), by
 * `useAutomationToasts`: a toast per rule with « Annuler », a rule refused, a warning; the tasks reloaded.
 * @returns {null} Nothing shown itself.
 */
export function TaskAutomationToasts() {
  const tell = useAutomationToasts();
  useEffect(() => onResponseExtensions((extensions) => tell(extensions[TASK_AUTOMATIONS_EXTENSION] as TaskAutomationReport[] | undefined)), [tell]);
  return null;
}
