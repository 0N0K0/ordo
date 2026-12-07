import { ColumnDefaults } from '../../../components/data-table/views/ColumnDefaults';
import { useActiveWorkspace } from '../../workspaces/api';
import { useScheduleColumns } from '../hooks/use-schedule-columns';
import { schedulesAndEphemeridesTitle } from '../lib/schedule-text';

/**
 * Columns new views of the table of the créneaux and éphémérides start with, in the settings of the calendar.
 * @returns {JSX.Element} Section.
 */
export function ScheduleColumnDefaults() {
  const { perso } = useActiveWorkspace();
  const { columns } = useScheduleColumns();
  return <ColumnDefaults tableKey="work-schedules" columns={columns} label={schedulesAndEphemeridesTitle(perso)} />;
}
