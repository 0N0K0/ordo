import { Stack } from '@mantine/core';
import { countBy } from '@ordo/shared';
import { CategoriesSettings } from '../../categories/components/CategoriesSettings';
import { PageSettings } from '../../../components/page/PageSettings';
import { ShoppingCategories } from '../../shopping/components/ShoppingCategories';
import { ShoppingUnits } from '../../shopping/components/ShoppingUnits';
import { useLists } from '../api';
import { ColumnDefaults } from '../../../components/data-table/views/ColumnDefaults';
import { useChecklistColumns, useListColumns, useListItemColumns } from '../hooks/use-list-columns';

/**
 * Settings of the lists: their own categories, then the categories of the items and the units (those of the
 * shopping, also in the shopping settings), then the columns of new views of the tables of the lists, of a list and
 * of the checklists. In the settings of the lists pages and in the lists tab of a project.
 * @returns {JSX.Element} Settings.
 */
export function ListsSettings() {
  const { data: lists } = useLists();
  const listUsage = countBy(lists ?? [], (list) => list.categoryIds);
  const listColumns = useListColumns(false);
  const itemColumns = useListItemColumns(null);
  const checklistColumns = useChecklistColumns(null);
  return (
    <Stack gap="md">
      <CategoriesSettings
        usage="LISTS"
        colorRequired
        title="Catégories de listes"
        storageKey="list-categories"
        description="Classent les listes (recettes, valises, trousses…) : une liste peut en avoir plusieurs. Une catégorie est partagée avec les autres fonctionnalités pour lesquelles elle est utilisable."
        usageNoun={{ one: 'de la liste', many: 'listes' }}
        counts={listUsage}
      />
      <ShoppingCategories />
      <ShoppingUnits />
      {/* Last: the columns of new views (long lists). */}
      <ColumnDefaults tableKey="lists" columns={listColumns} label="Listes" />
      <ColumnDefaults tableKey="list-items" columns={itemColumns} label="Une liste" />
      <ColumnDefaults tableKey="checklist" columns={checklistColumns} label="Listes à cocher" />
    </Stack>
  );
}

/**
 * Settings of the lists pages (the page of the lists and the page of a list), in the settings sidebar.
 * @returns {JSX.Element} Settings, in the sidebar.
 */
export function ListsPageSettings() {
  return (
    <PageSettings title="Paramètres des listes">
      <ListsSettings />
    </PageSettings>
  );
}
