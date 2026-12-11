import { Stack } from '@mantine/core';
import { countBy, labelFormSchema } from '@ordo/shared';
import { listMutations } from '../../../components/settings/settings-api';
import { SettingsList } from '../../../components/settings/SettingsList';
import { PageSettings } from '../../../components/page/PageSettings';
import { ShoppingCategories } from '../../shopping/components/ShoppingCategories';
import { ShoppingUnits } from '../../shopping/components/ShoppingUnits';
import { listsKey, useListCategories, useListMutations, useLists } from '../api';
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
  const { data: listCategories } = useListCategories();
  const mutations = useListMutations();
  const listUsage = countBy(lists ?? [], (list) => list.categoryIds);
  const listColumns = useListColumns(false);
  const itemColumns = useListItemColumns(null);
  const checklistColumns = useChecklistColumns(null);
  return (
    <Stack gap="md">
      <SettingsList
        kind="LIST_CATEGORY"
        shownIn={[listsKey]}
        title="Catégories de listes"
        description="Classent les listes (recettes, valises, trousses…) : une liste peut en avoir plusieurs."
        noun="la catégorie"
        feminine
        usageNoun={{ one: 'de la liste', many: 'listes' }}
        items={listCategories ?? []}
        usage={listUsage}
        schema={labelFormSchema}
        {...listMutations({ create: mutations.createCategory, update: mutations.updateCategory, remove: mutations.deleteCategory }, undefined)}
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
