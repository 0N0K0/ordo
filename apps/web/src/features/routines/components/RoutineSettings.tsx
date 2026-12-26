import { Stack } from '@mantine/core';
import { countBy } from '@ordo/shared';
import { useMemo } from 'react';
import { CategoriesSettings } from '../../categories/components/CategoriesSettings';
import { PriorityTypeSettings } from '../../tasks/components/PriorityTypeSettings';
import { useRoutinesData } from '../api';
import { ColumnDefaults } from '../../../components/data-table/views/ColumnDefaults';
import { parisToday } from '../../../lib/dates';
import { useRoutineColumns } from '../hooks/use-routine-columns';

/**
 * Settings of the routines: their categories, as a tree, then the priorities and the types (shared with the tasks),
 * then the columns of new views of their table.
 * In the settings of the routines page and in the routines tab of a project.
 * @returns {JSX.Element} Settings.
 */
export function RoutineSettings() {
  const { data } = useRoutinesData();
  const routines = useMemo(() => data?.routines ?? [], [data]);
  const categories = useMemo(() => data?.routineCategories ?? [], [data]);
  const usage = countBy(routines, (routine) => routine.categoryIds);
  const { columns } = useRoutineColumns(routines, categories, parisToday());
  return (
    <Stack gap="md">
      <CategoriesSettings
        usage="ROUTINES"
        description="Classent les routines, en arborescence : glissez une catégorie sur une autre pour l’y ranger. Une sous-catégorie sans couleur prend celle de sa catégorie parente. Une catégorie est partagée avec les autres fonctionnalités pour lesquelles elle est utilisable."
        counts={usage}
        usageNoun={{ one: 'de la routine', many: 'routines' }}
      />
      <PriorityTypeSettings />
      {/* Last: the columns of new views (a long list). */}
      <ColumnDefaults tableKey="routines" columns={columns} tree />
    </Stack>
  );
}
