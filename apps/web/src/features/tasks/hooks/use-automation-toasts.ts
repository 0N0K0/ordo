import { taskAutomationMessage, type TaskAutomationReport } from '@ordo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { notifyWarning, notifyWithUndo } from '../../../components/feedback/notify';
import { tasksQueryKey } from '../../../api/query-keys';
import { useBulkUndo } from './use-bulk-undo';

/**
 * Tells the automations of the tasks a change applied: a toast per rule, « Règle « Démarrage » : statut « En cours » »,
 * with « Annuler » giving its tasks back as they were; a rule refused, a warning with why. The tasks are reloaded (a
 * rule changes more than the change asked). Nothing for no rule.
 * @returns {(reports: readonly TaskAutomationReport[] | undefined) => void} Tells the reports given.
 */
export function useAutomationToasts() {
  const queryClient = useQueryClient();
  const undo = useBulkUndo();
  // The undo builders change at each render: the toasts read the last ones.
  const undoRef = useRef(undo);
  useEffect(() => {
    undoRef.current = undo;
  });
  return useCallback(
    (reports: readonly TaskAutomationReport[] | undefined) => {
      if (!reports?.length) return;
      for (const report of reports) {
        if (report.error) notifyWarning('Règle non appliquée', taskAutomationMessage(report));
        else notifyWithUndo(taskAutomationMessage(report), undoRef.current.automation(report.reverts));
      }
      void queryClient.invalidateQueries({ queryKey: tasksQueryKey });
    },
    [queryClient],
  );
}
