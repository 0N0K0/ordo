import { useLocation, useNavigate } from 'react-router';
import { alarmEditPath, newAlarmPath, PAGES } from '../../../app/pages';

/** Opens a card of the page « Alarmes »: an alarm to edit, a new alarm (of a task). */
export interface AlarmPage {
  /** Opens an alarm in its card, to edit in place. */
  edit: (id: string) => void;
  /** Opens a new alarm in a card at the top, of a task (its task, project and label prefilled) or not. */
  add: (taskId?: string) => void;
}

/**
 * Leads to a card of the page « Alarmes », the one place where an alarm is edited and created (`alarmEditPath`,
 * `newAlarmPath`): from another page, a history entry added (« retour » goes back there); from the page itself, its
 * entry replaced (the request, read and removed by the page, leaves no second entry).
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
    /* eslint-enable no-restricted-syntax */
  };
}
