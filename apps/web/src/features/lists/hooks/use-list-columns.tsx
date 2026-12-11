import { useShoppingData } from '../../shopping/api';
import { categoryColumn, consumableColumn, noteColumn, quantityColumn, unitColumn } from '../../shopping/lib/product-columns';
import { booleanColumn } from '../../../components/data-table/table/boolean-column';
import type { DataColumn, YesNoStates } from '../../../components/data-table/table/data-table';
import { itemChoices } from '../../../components/items/item-look';
import { parisDay } from '../../../lib/dates';
import * as fmt from '../../../lib/format';
import { useCommentCounts } from '../../comments/api';
import { commentColumn } from '../../comments/components/comment-column';
import { optionalColumn, listShoppingColumns } from '../../shopping/lib/shopping-columns';
import { usePeople } from '../../shopping/hooks/use-people';
import { useTaskContext, type TaskContext } from '../../tasks/hooks/use-task-context';
import { sourcesFilter } from '../lib/list-sources';
import { listLineAmount } from '../lib/list-format';
import { useListCategories, type ChecklistItem, type List, type ListCategory, type ListDetail, type ListDetailItem } from '../api';


/** States of « Fait » of an item of a checklist, on its state buttons. */
export const CHECKLIST_DONE_STATES: YesNoStates = {
  labels: { yes: 'Fait', no: 'À faire' },
  toggleLabels: { yes: 'Marquer comme fait', no: 'Marquer comme à faire' },
};
/**
 * Columns of the lists.
 * @param {TaskContext | null} context Names of the projects.
 * @param {ListCategory[]} categories Categories of the lists.
 * @param {boolean} inProject Shown in the tab of a project (its column hidden by default).
 * @returns {DataColumn<List>[]} Columns.
 */
function listColumns(context: TaskContext | null, categories: ListCategory[], inProject: boolean): DataColumn<List>[] {
  const projectLabelOf = (list: List) => (list.projectId ? (context?.projectLabel(list.projectId) ?? '') : '');
  const categoryLabel = new Map(categories.map((category) => [category.id, category.label]));
  const categoryText = (list: List) =>
    list.categoryIds
      .map((id) => categoryLabel.get(id) ?? '')
      .filter(Boolean)
      .join(', ');
  const itemText = (item: List['items'][number]) => `${item.label}${listLineAmount(item) ? ` · ${listLineAmount(item)}` : ''}`;
  return [
    { id: 'label', required: true, label: 'Libellé', size: 240, locked: true, sortValue: (list) => list.label, text: (list) => list.label },
    {
      id: 'categories',
      label: 'Catégories',
      size: 180,
      bulk: true,
      sortValue: (list) => categoryText(list) || null,
      text: categoryText,
      filter: {
        kind: 'choices',
        value: (list) => list.categoryIds,
        options: itemChoices(categories),
      },
      groupable: true,
    },
    {
      id: 'project',
      label: 'Projet',
      size: 200,
      bulk: true,
      hiddenByDefault: inProject,
      sortValue: (list) => projectLabelOf(list) || null,
      text: projectLabelOf,
      filter: {
        kind: 'choice',
        value: (list) => list.projectId ?? null,
        options: context?.projectOptions(context.projects) ?? [],
      },
      groupable: true,
    },
    { id: 'items', label: 'Éléments', size: 320, text: (list) => list.items.map(itemText).join(', ') },
    {
      id: 'usedBy',
      required: true,
      label: 'Rattachée à',
      size: 130,
      numeric: true,
      hiddenByDefault: true,
      sortValue: (list) => list.usedBy,
      text: (list) => fmt.count(list.usedBy),
      filter: { kind: 'number', value: (list) => list.usedBy },
    },
    {
      id: 'updatedAt',
      required: true,
      label: 'Modifiée le',
      size: 130,
      hiddenByDefault: true,
      sortValue: (list) => list.updatedAt,
      text: (list) => fmt.day(list.updatedAt),
      filter: { kind: 'date', value: (list) => parisDay(list.updatedAt) },
    },
  ];
}

/**
 * Columns of the table of the lists: on the lists pages and tabs, and in the settings.
 * @param {boolean} inProject Shown in the tab of a project (its column hidden by default).
 * @returns {DataColumn<List>[]} Columns.
 */
export function useListColumns(inProject: boolean): DataColumn<List>[] {
  const { data: categories } = useListCategories();
  const { context } = useTaskContext();
  return listColumns(context, categories ?? [], inProject);
}

/**
 * Columns of the table of the items of a list: on its page, and in the settings (no list: no comment counted).
 * @param {ListDetail | null | undefined} list List.
 * @returns {DataColumn<ListDetailItem>[]} Columns.
 */
export function useListItemColumns(list: ListDetail | null | undefined): DataColumn<ListDetailItem>[] {
  const { data: shopping } = useShoppingData();
  const products = shopping?.shoppingProducts ?? [];
  const productName = new Map(products.map((product) => [product.id, product.label]));
  const shoppingCategories = shopping?.shoppingCategories ?? [];
  const people = usePeople();
  const comments = useCommentCounts(
    'LIST_ITEM',
    (list?.items ?? []).map((item) => item.id),
  );
  return [
    { id: 'label', required: true, label: 'Élément', size: 220, locked: true, bulk: true, sortValue: (item) => item.label, text: (item) => item.label },
    {
      id: 'product',
      label: 'Produit',
      size: 180,
      bulk: true,
      sortValue: (item) => (item.productId ? (productName.get(item.productId) ?? '') : null),
      text: (item) => (item.productId ? (productName.get(item.productId) ?? '') : ''),
      filter: { kind: 'boolean', value: (item) => Boolean(item.productId) },
      groupable: true,
    },
    categoryColumn<ListDetailItem>(shoppingCategories),
    quantityColumn<ListDetailItem>(),
    unitColumn<ListDetailItem>(shopping?.shoppingUnits ?? [], { groupable: true }),
    consumableColumn<ListDetailItem>(),
    // As the items of the shopping lists.
    ...listShoppingColumns<ListDetailItem>({
      categories: shoppingCategories,
      stores: shopping?.shoppingStores ?? [],
      storages: shopping?.shoppingStorages ?? [],
      units: shopping?.shoppingUnits ?? [],
      members: people.members,
      relations: people.relations,
      archivedPeople: people.archived,
    }),
    optionalColumn<ListDetailItem>(),
    noteColumn<ListDetailItem>({ size: 240 }),
    commentColumn<ListDetailItem>(
      comments,
      (item) => item.id,
      (item) => item.note,
    ),
  ];
}

/**
 * Columns of the table of a checklist (of a task, a routine or an event occurrence): in its panel, and in the settings
 * of the lists (no checklist).
 * @param {{ items: readonly ChecklistItem[] } | null | undefined} list Checklist.
 * @returns {DataColumn<ChecklistItem>[]} Columns.
 */
export function useChecklistColumns(list: { items: readonly ChecklistItem[] } | null | undefined): DataColumn<ChecklistItem>[] {
  const { data: shopping } = useShoppingData();
  const categories = shopping?.shoppingCategories ?? [];
  return [
    booleanColumn<ChecklistItem>({ id: 'done', label: 'Fait', size: 70, bulk: true, states: CHECKLIST_DONE_STATES, groupLabels: { yes: 'Faits', no: 'À faire' }, value: (item) => Boolean(item.checkedAt) }),
    { id: 'label', required: true, label: 'Élément', size: 220, locked: true, bulk: true, sortValue: (item) => item.label, text: (item) => item.label },
    quantityColumn<ChecklistItem>(),
    unitColumn<ChecklistItem>(shopping?.shoppingUnits ?? []),
    categoryColumn<ChecklistItem>(categories, { size: 160 }),
    consumableColumn<ChecklistItem>({ hiddenByDefault: true }),
    noteColumn<ChecklistItem>({ hiddenByDefault: true }),
    {
      id: 'sources',
      label: 'Listes',
      size: 170,
      text: (item) => item.sources.map((source) => source.label).join(', '),
      filter: sourcesFilter(list?.items ?? [], (item) => item.sources),
      groupable: true,
    },
  ];
}
