import { useMemo } from 'react';
import { useCategories, type Category } from '../../categories/api';
import { categoriesShownFor } from '../../categories/lib/categories';
import type { ItemTarget, ListInput, ListItemInput, ListLinkInput } from '@ordo/shared';
import { patchQuery, useInvalidatingMutation, writeInLists } from '../../../api/mutation';
import { listKey, allListsKey, listsKey, stockKey } from '../../../api/query-keys';
import { listTouchedKeys } from '../lib/touched-keys';
import { shoppingKey, targetVariables } from '../../shopping/api';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '../../../graphql';
import type { ChecklistQuery, ListLinksQuery, ListQuery, ListsQuery } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';

export type List = ListsQuery['lists'][number];
export type ListDetail = NonNullable<ListQuery['list']>;
export type ListDetailItem = ListDetail['items'][number];
/** A category of the lists: one of the shared categories, with the color it is shown with. */
export type ListCategory = Category & { color: string };
export type ListItem = List['items'][number];
export type ListLink = ListLinksQuery['listLinks'][number];
export type Checklist = NonNullable<ChecklistQuery['checklist']>;
export type ChecklistItem = Checklist['items'][number];

/** Image of a list given with a change: a new file, or the current one removed. */
export interface ListIconChange {
  icon?: File | null;
  removeIcon?: boolean;
}

/** Owner of lists and checklists: a routine or an event (an occurrence for its checklist), or a task. */
export type ListOwner = { routineId: string } | { eventId: string } | { taskId: string };

export { listsKey };

/**
 * Variables of an owner: one of a routine, an event and a task.
 * @param {ListOwner} owner Owner.
 * @returns {{ routineId: string | null, eventId: string | null, taskId: string | null }} Variables.
 */
const ownerVariables = (owner: ListOwner) => ({
  routineId: 'routineId' in owner ? owner.routineId : null,
  eventId: 'eventId' in owner ? owner.eventId : null,
  taskId: 'taskId' in owner ? owner.taskId : null,
});

const ListsDocument = graphql(`
  query Lists($projectId: ID) {
    lists(projectId: $projectId) {
      id
      archived
      draft
      label
      color
      iconUrl
      note
      portions
      projectId
      categoryIds
      position
      createdAt
      updatedAt
      usedBy
      containedBy
      items {
        id
        productId
        childListId
        multiplier
        label
        categoryId
        quantity
        unitId
        unit
        note
        consumable
        storeId
        url
        perishable
        storageId
        memberIds
        relationIds
        optional
        position
      }
    }
  }
`);

const ListDocument = graphql(`
  query List($id: ID!) {
    list(id: $id) {
      id
      archived
      draft
      label
      color
      iconUrl
      note
      portions
      projectId
      categoryIds
      savedCountdownIds
      usedBy
      containedBy
      updatedAt
      items {
        id
        productId
        childListId
        multiplier
        label
        categoryId
        quantity
        unitId
        unit
        note
        consumable
        storeId
        url
        perishable
        storageId
        memberIds
        relationIds
        optional
        position
      }
    }
  }
`);

const ListLinksDocument = graphql(`
  query ListLinks($routineId: ID, $eventId: ID, $taskId: ID) {
    listLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId) {
      id
      listId
      multiplier
    }
  }
`);

const ChecklistDocument = graphql(`
  query Checklist($routineId: ID, $eventId: ID, $taskId: ID, $occurrenceDate: Date) {
    checklist(routineId: $routineId, eventId: $eventId, taskId: $taskId, occurrenceDate: $occurrenceDate) {
      id
      routineId
      eventId
      taskId
      occurrenceDate
      items {
        id
        productId
        label
        categoryId
        quantity
        unitId
        unit
        note
        consumable
        checkedAt
        position
        sources {
          id
          listId
          label
          quantity
        }
      }
    }
  }
`);

const CreateList = graphql(`
  mutation CreateList($input: ListInput!, $draft: Boolean) {
    createList(input: $input, draft: $draft) {
      id
    }
  }
`);
const UpdateList = graphql(`
  mutation UpdateList($id: ID!, $input: ListPatch!) {
    updateList(id: $id, input: $input) {
      id
      archived
      draft
      label
      color
      iconUrl
      note
      portions
      projectId
      categoryIds
      updatedAt
    }
  }
`);
const AddListItem = graphql(`
  mutation AddListItem($listId: ID!, $input: ListItemInput!) {
    addListItem(listId: $listId, input: $input) {
      id
    }
  }
`);
const AddListProducts = graphql(`
  mutation AddListProducts($listId: ID!, $productIds: [ID!]!) {
    addListProducts(listId: $listId, productIds: $productIds) {
      id
    }
  }
`);
const AddListChild = graphql(`
  mutation AddListChild($listId: ID!, $childListId: ID!, $multiplier: Float!) {
    addListChild(listId: $listId, childListId: $childListId, multiplier: $multiplier) {
      id
    }
  }
`);
const SetListChildMultiplier = graphql(`
  mutation SetListChildMultiplier($id: ID!, $multiplier: Float!) {
    setListChildMultiplier(id: $id, multiplier: $multiplier)
  }
`);
const UpdateListItem = graphql(`
  mutation UpdateListItem($id: ID!, $input: ListItemPatch!) {
    updateListItem(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteListItems = graphql(`
  mutation DeleteListItems($ids: [ID!]!) {
    deleteListItems(ids: $ids)
  }
`);
const UseList = graphql(`
  mutation UseList($id: ID!, $multiplier: Float!) {
    useList(id: $id, multiplier: $multiplier) {
      taken
      short
    }
  }
`);
const DuplicateList = graphql(`
  mutation DuplicateList($id: ID!) {
    duplicateList(id: $id) {
      id
    }
  }
`);
const DeleteList = graphql(`
  mutation DeleteList($id: ID!) {
    deleteList(id: $id)
  }
`);
const AddListToShoppingList = graphql(`
  mutation AddListToShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!, $multiplier: Float!) {
    addListToShoppingList(shoppingListId: $shoppingListId, orderId: $orderId, listId: $listId, multiplier: $multiplier) {
      added
      covered
    }
  }
`);
const RemoveListFromShoppingList = graphql(`
  mutation RemoveListFromShoppingList($shoppingListId: ID, $orderId: ID, $listId: ID!) {
    removeListFromShoppingList(shoppingListId: $shoppingListId, orderId: $orderId, listId: $listId)
  }
`);
const SetListLinks = graphql(`
  mutation SetListLinks($routineId: ID, $eventId: ID, $taskId: ID, $links: [ListLinkInput!]!) {
    setListLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId, links: $links)
  }
`);
const ResetChecklist = graphql(`
  mutation ResetChecklist($id: ID!) {
    resetChecklist(id: $id) {
      id
    }
  }
`);
const AddListToChecklist = graphql(`
  mutation AddListToChecklist($id: ID!, $listId: ID!, $multiplier: Float!) {
    addListToChecklist(id: $id, listId: $listId, multiplier: $multiplier)
  }
`);
const AddChecklistItem = graphql(`
  mutation AddChecklistItem($checklistId: ID!, $input: ListItemInput!) {
    addChecklistItem(checklistId: $checklistId, input: $input) {
      id
    }
  }
`);
const UpdateChecklistItem = graphql(`
  mutation UpdateChecklistItem($id: ID!, $input: ListItemPatch!) {
    updateChecklistItem(id: $id, input: $input) {
      id
    }
  }
`);
const SetChecklistItemsChecked = graphql(`
  mutation SetChecklistItemsChecked($ids: [ID!]!, $checked: Boolean!) {
    setChecklistItemsChecked(ids: $ids, checked: $checked)
  }
`);
const DeleteChecklistItem = graphql(`
  mutation DeleteChecklistItem($id: ID!) {
    deleteChecklistItem(id: $id)
  }
`);

/**
 * Lists, in their order: all, or those of a project.
 * @param {string | null} [projectId] Project. Optional.
 * @returns {object} Query.
 */
export function useLists(projectId: string | null = null) {
  return useQuery({ queryKey: [...allListsKey, projectId], queryFn: async () => (await execute(ListsDocument, { projectId })).lists });
}

/**
 * One list, with its items.
 * @param {string | undefined} id List.
 * @returns {object} Query.
 */
export function useList(id: string | undefined) {
  return useQuery({ enabled: Boolean(id), queryKey: [...listKey, id], queryFn: async () => (await execute(ListDocument, { id: id! })).list });
}

/**
 * Categories of the lists, in their order: every category, those not usable for the lists read as archived (shown on the
 * lists having them, never offered).
 * @returns {{ data: ListCategory[] | undefined }} Categories.
 */
export function useListCategories() {
  const query = useCategories();
  return { ...query, data: useMemo(() => query.data && categoriesShownFor(query.data, 'LISTS'), [query.data]) };
}

/**
 * Lists of a routine, an event or a task.
 * @param {ListOwner | null} owner Owner (none: not loaded).
 * @returns {object} Query.
 */
export function useListLinks(owner: ListOwner | null) {
  return useQuery({ enabled: owner !== null, queryKey: [...listsKey, 'links', owner], queryFn: async () => (await execute(ListLinksDocument, ownerVariables(owner!))).listLinks });
}

/**
 * Checklist of a routine or an event occurrence, or of a task: made of its lists the first time (none without lists).
 * @param {(ListOwner & { occurrenceDate?: string | null }) | null} owner Owner and occurrence (none: not loaded).
 * @returns {object} Query.
 */
export function useChecklist(owner: (ListOwner & { occurrenceDate?: string | null }) | null) {
  return useQuery({
    enabled: owner !== null,
    queryKey: [...listsKey, 'checklist', owner],
    queryFn: async () => (await execute(ChecklistDocument, { ...ownerVariables(owner!), occurrenceDate: owner?.occurrenceDate ?? null })).checklist,
  });
}

/**
 * Mutation refreshing the lists, the checklists, the shopping lists and the stock once done (a checklist ticked, made
 * again, changed or an item removed moves the stock).
 * @param {(variables: V) => Promise<R>} fn Mutation.
 * @returns {object} Mutation.
 */
function useListMutation<V, R>(fn: (variables: V) => Promise<R>) {
  return useInvalidatingMutation(fn, { invalidate: [listsKey, shoppingKey, stockKey] });
}

/**
 * Changes of the lists and checklists, and lists added to shopping lists.
 * @returns {object} Mutations.
 */
export function useListMutations() {
  return {
    // Created as a draft with `draft`.
    create: useListMutation(async ({ draft, ...input }: ListInput & { draft?: boolean }) => (await execute(CreateList, { input, draft })).createList),
    // Some fields: the list written from the answer (its page, the lists); its project, the lists of a project reloaded.
    update: useInvalidatingMutation(async (variables: { id: string; input: Partial<ListInput> & ListIconChange }) => (await execute(UpdateList, variables)).updateList, {
      invalidate: ({ input }) => listTouchedKeys(input),
      holds: [allListsKey, listKey],
      written: (queryClient, list) => {
        writeInLists(queryClient, allListsKey, list, true);
        patchQuery<ListDetail | null>(queryClient, [...listKey, list.id], (held) => held && { ...held, ...list });
      },
    }),
    addItem: useListMutation(async (variables: { listId: string; input: ListItemInput }) => (await execute(AddListItem, variables)).addListItem),
    addProducts: useListMutation(async (variables: { listId: string; productIds: string[] }) => (await execute(AddListProducts, variables)).addListProducts),
    addChild: useListMutation(async (variables: { listId: string; childListId: string; multiplier: number }) => (await execute(AddListChild, variables)).addListChild),
    setChildMultiplier: useListMutation(async (variables: { id: string; multiplier: number }) => (await execute(SetListChildMultiplier, variables)).setListChildMultiplier),
    updateItem: useListMutation(async (variables: { id: string; input: Partial<ListItemInput> }) => (await execute(UpdateListItem, variables)).updateListItem),
    removeItems: useListMutation(async (ids: string[]) => (await execute(DeleteListItems, { ids })).deleteListItems),
    use: useListMutation(async (variables: { id: string; multiplier: number }) => (await execute(UseList, variables)).useList),
    duplicate: useListMutation(async (id: string) => (await execute(DuplicateList, { id })).duplicateList),
    remove: useListMutation(async (id: string) => (await execute(DeleteList, { id })).deleteList),
    // On a list or an order (an order of a list: on its list too).
    addToShoppingList: useListMutation(
      async ({ target, ...variables }: { target: ItemTarget; listId: string; multiplier: number }) => (await execute(AddListToShoppingList, { ...targetVariables(target), ...variables })).addListToShoppingList,
    ),
    removeFromShoppingList: useListMutation(async ({ target, listId }: { target: ItemTarget; listId: string }) => (await execute(RemoveListFromShoppingList, { ...targetVariables(target), listId })).removeListFromShoppingList),
    setLinks: useListMutation(async ({ owner, links }: { owner: ListOwner; links: ListLinkInput[] }) => (await execute(SetListLinks, { ...ownerVariables(owner), links })).setListLinks),
    resetChecklist: useListMutation(async (id: string) => (await execute(ResetChecklist, { id })).resetChecklist),
    addToChecklist: useListMutation(async (variables: { id: string; listId: string; multiplier: number }) => (await execute(AddListToChecklist, variables)).addListToChecklist),
    addChecklistItem: useListMutation(async (variables: { checklistId: string; input: ListItemInput }) => (await execute(AddChecklistItem, variables)).addChecklistItem),
    updateChecklistItem: useListMutation(async (variables: { id: string; input: Partial<ListItemInput> }) => (await execute(UpdateChecklistItem, variables)).updateChecklistItem),
    setChecked: useListMutation(async (variables: { ids: string[]; checked: boolean }) => (await execute(SetChecklistItemsChecked, variables)).setChecklistItemsChecked),
    removeChecklistItem: useListMutation(async (id: string) => (await execute(DeleteChecklistItem, { id })).deleteChecklistItem),
  };
}
