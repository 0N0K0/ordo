import { useLocation, useNavigate } from 'react-router';
import { alarmEditPath, newAlarmPath, newCountdownPath, PAGES } from '../../../app/pages';
import type { CountdownLaunch } from '../../countdowns/components/CountdownForm';
import { closeUnlockedPanels } from '../../../components/panels/panels';
import { closeModals } from '../../../components/panels/open-modal';

/** Opens a card of the page « Alarmes »: an alarm to edit, a new alarm (of a task), a timer to launch. */
export interface AlarmPage {
  /** Opens an alarm in its card, to edit in place. */
  edit: (id: string) => void;
  /** Opens a new alarm in a card at the top, of a task (its task, project and label prefilled) or not. */
  add: (taskId?: string) => void;
  /** Opens the form launching a timer in a card at the top of the column « Minuteurs », for a dead time of an item or not. */
  launchCountdown: (launch?: CountdownLaunch) => void;
}

/** State of the navigation to the page « Alarmes » launching a timer: what it launches (a dead time of an item). */
export interface AlarmPageState {
  /** What is launched (a dead time of an item). Optional. */
  countdownLaunch?: CountdownLaunch;
}

/**
 * Leads to a card of the page « Alarmes », the one place where an alarm is edited and created and a timer launched
 * (`alarmEditPath`, `newAlarmPath`, `newCountdownPath`; the dead time launched given by the state of the navigation,
 * `AlarmPageState`): from another page, a history entry added (« retour » goes back there); from the page itself, its
 * entry replaced (the request, read and removed by the page, leaves no second entry). A timer launched from a side
 * panel or a modal (the « Temps morts » of a task, its menu « … », the preview of an event) closes them first, once
 * what the panels hold is saved (a field invalid: they stay open, its error shown, nothing launched), but the panels
 * only their content closes (`locked`), which stay over the page: the card is seen.
 * @returns {AlarmPage} Openers.
 */
export function useAlarmPage(): AlarmPage {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const replace = pathname === PAGES.alarms.path;
  return {
    /* eslint-disable no-restricted-syntax -- the one brick leading to a card of the page « Alarmes ». */
    edit: (id) => void navigate(alarmEditPath(id), { replace }),
    add: (taskId) => void navigate(newAlarmPath(taskId), { replace }),
    launchCountdown: (launch) => {
      // A field invalid in a panel: it stays open, its error shown, nothing launched.
      if (!closeUnlockedPanels()) return;
      closeModals();
      void navigate(newCountdownPath(), { replace, state: { countdownLaunch: launch } satisfies AlarmPageState });
    },
    /* eslint-enable no-restricted-syntax */
  };
}
