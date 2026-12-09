import { PAGES } from '../../../app/pages';
import { PageHeader } from '../../../components/page/PageHeader';
import { Stack } from '@mantine/core';
import { RoutineSettings } from '../components/RoutineSettings';
import { PageSettings } from '../../../components/page/PageSettings';
import { RoutinesPanel } from '../components/RoutinesPanel';

/**
 * Routines page: tasks repeating on a calendar rule, ticked once done for their current occurrence (past days are
 * ticked from « Ma journée »); the settings hold the categories.
 * @returns {JSX.Element} Page.
 */
export function RoutinesPage() {
  return (
    <Stack gap="lg">
      <PageHeader title={PAGES.routines.label} />
      <PageSettings title="Paramètres des routines">
        <RoutineSettings />
      </PageSettings>
      <RoutinesPanel />
    </Stack>
  );
}
