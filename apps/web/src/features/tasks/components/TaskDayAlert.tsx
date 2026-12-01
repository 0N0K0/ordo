import { YesNoIcon } from '../../../components/data-table/cells/YesNoIcon';
import { WARNING_YES_ICONS } from '../../../components/data-table/table/data-table';
import { AlertWords } from '../../../components/feedback/AlertWords';
import { FEEDBACK_COLORS } from '../../../components/feedback/feedback-colors';

/** Words of a task with no day having time for it up to its « Échéance ». */
export const TASK_DAY_ALERT = 'Planning à réorganiser pour pouvoir réaliser la tâche dans le temps imparti';

/**
 * Alert of a task none of whose days up to its « Échéance » has time for it (`useDayBlocks`, `alerts`): the orange
 * warning triangle named by its words (on hover and for screen readers), with them beside it when asked. The same
 * wherever the task shows its lateness or its state: row of the tasks, side panel, « Ma journée », agenda.
 * @param {object} props Component props.
 * @param {boolean} [props.withWords=false] Its words beside the icon. Optional. Default = false.
 * @param {number} [props.size=16] Size of the icon (px). Optional. Default = 16.
 * @returns {JSX.Element} Alert.
 */
export function TaskDayAlert({ withWords = false, size = 16 }: { withWords?: boolean; size?: number }) {
  const icon = <YesNoIcon value labels={{ yes: TASK_DAY_ALERT, no: '' }} icons={WARNING_YES_ICONS} size={size} decorative={withWords} />;
  if (!withWords) return icon;
  return <AlertWords icon={icon} words={TASK_DAY_ALERT} color={FEEDBACK_COLORS.warning} />;
}
