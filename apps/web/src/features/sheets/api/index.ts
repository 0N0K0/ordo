import type { ItemTarget, SheetCategoryInput, SheetInput, SheetItemInput, SheetLinkInput } from '@ordo/shared';
import { patchQuery, useInvalidatingMutation, writeInLists } from '../../../api/mutation';
import { sheetKey, sheetListsKey, sheetsKey, stockKey } from '../../../api/query-keys';
import { sheetTouchedKeys } from '../lib/touched-keys';
import { shoppingKey, targetVariables } from '../../shopping/api';
import { useQuery } from '@tanstack/react-query';
import { graphql } from '../../../graphql';
import type { ChecklistQuery, SheetCategoriesQuery, SheetLinksQuery, SheetQuery, SheetsQuery } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';

export type Sheet = SheetsQuery['sheets'][number];
export type SheetDetail = NonNullable<SheetQuery['sheet']>;
export type SheetDetailItem = SheetDetail['items'][number];
export type SheetCategory = SheetCategoriesQuery['sheetCategories'][number];
export type SheetItem = Sheet['items'][number];
export type SheetLink = SheetLinksQuery['sheetLinks'][number];
export type Checklist = NonNullable<ChecklistQuery['checklist']>;
export type ChecklistItem = Checklist['items'][number];

/** Image of a sheet given with a change: a new file, or the current one removed. */
export interface SheetIconChange {
  icon?: File | null;
  removeIcon?: boolean;
}

/** Owner of sheets and checklists: a routine or an event (an occurrence for its checklist), or a task. */
export type SheetOwner = { routineId: string } | { eventId: string } | { taskId: string };

export { sheetsKey };

/**
 * Variables of an owner: one of a routine, an event and a task.
 * @param {SheetOwner} owner Owner.
 * @returns {{ routineId: string | null, eventId: string | null, taskId: string | null }} Variables.
 */
const ownerVariables = (owner: SheetOwner) => ({
  routineId: 'routineId' in owner ? owner.routineId : null,
  eventId: 'eventId' in owner ? owner.eventId : null,
  taskId: 'taskId' in owner ? owner.taskId : null,
});

const SheetsDocument = graphql(`
  query Sheets($projectId: ID) {
    sheets(projectId: $projectId) {
      id
      archived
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
        childSheetId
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

const SheetDocument = graphql(`
  query Sheet($id: ID!) {
    sheet(id: $id) {
      id
      archived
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
        childSheetId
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

const SheetCategoriesDocument = graphql(`
  query SheetCategories {
    sheetCategories {
      id
      archived
      label
      color
      iconUrl
      position
    }
  }
`);

const SheetLinksDocument = graphql(`
  query SheetLinks($routineId: ID, $eventId: ID, $taskId: ID) {
    sheetLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId) {
      id
      sheetId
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
          sheetId
          label
          quantity
        }
      }
    }
  }
`);

const CreateSheet = graphql(`
  mutation CreateSheet($input: SheetInput!) {
    createSheet(input: $input)
  }
`);
const UpdateSheet = graphql(`
  mutation UpdateSheet($id: ID!, $input: SheetPatch!) {
    updateSheet(id: $id, input: $input) {
      id
      archived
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
const AddSheetItem = graphql(`
  mutation AddSheetItem($sheetId: ID!, $input: SheetItemInput!) {
    addSheetItem(sheetId: $sheetId, input: $input)
  }
`);
const AddSheetProducts = graphql(`
  mutation AddSheetProducts($sheetId: ID!, $productIds: [ID!]!) {
    addSheetProducts(sheetId: $sheetId, productIds: $productIds)
  }
`);
const AddSheetChild = graphql(`
  mutation AddSheetChild($sheetId: ID!, $childSheetId: ID!, $multiplier: Float!) {
    addSheetChild(sheetId: $sheetId, childSheetId: $childSheetId, multiplier: $multiplier)
  }
`);
const SetSheetChildMultiplier = graphql(`
  mutation SetSheetChildMultiplier($id: ID!, $multiplier: Float!) {
    setSheetChildMultiplier(id: $id, multiplier: $multiplier)
  }
`);
const UpdateSheetItem = graphql(`
  mutation UpdateSheetItem($id: ID!, $input: SheetItemPatch!) {
    updateSheetItem(id: $id, input: $input)
  }
`);
const DeleteSheetItems = graphql(`
  mutation DeleteSheetItems($ids: [ID!]!) {
    deleteSheetItems(ids: $ids)
  }
`);
const UseSheet = graphql(`
  mutation UseSheet($id: ID!, $multiplier: Float!) {
    useSheet(id: $id, multiplier: $multiplier) {
      taken
      short
    }
  }
`);
const CreateSheetCategory = graphql(`
  mutation CreateSheetCategory($input: LabelColorInput!) {
    createSheetCategory(input: $input) {
      id
    }
  }
`);
const UpdateSheetCategory = graphql(`
  mutation UpdateSheetCategory($id: ID!, $input: LabelColorPatch!) {
    updateSheetCategory(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteSheetCategory = graphql(`
  mutation DeleteSheetCategory($id: ID!) {
    deleteSheetCategory(id: $id)
  }
`);
const DuplicateSheet = graphql(`
  mutation DuplicateSheet($id: ID!) {
    duplicateSheet(id: $id)
  }
`);
const DeleteSheet = graphql(`
  mutation DeleteSheet($id: ID!) {
    deleteSheet(id: $id)
  }
`);
const AddSheetToShoppingList = graphql(`
  mutation AddSheetToShoppingList($listId: ID, $orderId: ID, $sheetId: ID!, $multiplier: Float!) {
    addSheetToShoppingList(listId: $listId, orderId: $orderId, sheetId: $sheetId, multiplier: $multiplier) {
      added
      covered
    }
  }
`);
const RemoveSheetFromShoppingList = graphql(`
  mutation RemoveSheetFromShoppingList($listId: ID, $orderId: ID, $sheetId: ID!) {
    removeSheetFromShoppingList(listId: $listId, orderId: $orderId, sheetId: $sheetId)
  }
`);
const SetSheetLinks = graphql(`
  mutation SetSheetLinks($routineId: ID, $eventId: ID, $taskId: ID, $links: [SheetLinkInput!]!) {
    setSheetLinks(routineId: $routineId, eventId: $eventId, taskId: $taskId, links: $links)
  }
`);
const ResetChecklist = graphql(`
  mutation ResetChecklist($id: ID!) {
    resetChecklist(id: $id)
  }
`);
const AddSheetToChecklist = graphql(`
  mutation AddSheetToChecklist($id: ID!, $sheetId: ID!, $multiplier: Float!) {
    addSheetToChecklist(id: $id, sheetId: $sheetId, multiplier: $multiplier)
  }
`);
const AddChecklistItem = graphql(`
  mutation AddChecklistItem($listId: ID!, $input: SheetItemInput!) {
    addChecklistItem(listId: $listId, input: $input)
  }
`);
const UpdateChecklistItem = graphql(`
  mutation UpdateChecklistItem($id: ID!, $input: SheetItemPatch!) {
    updateChecklistItem(id: $id, input: $input)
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
 * Sheets, in their order: all, or those of a project.
 * @param {string | null} [projectId] Project. Optional.
 * @returns {object} Query.
 */
export function useSheets(projectId: string | null = null) {
  return useQuery({ queryKey: [...sheetListsKey, projectId], queryFn: async () => (await execute(SheetsDocument, { projectId })).sheets });
}

/**
 * One sheet, with its items.
 * @param {string | undefined} id Sheet.
 * @returns {object} Query.
 */
export function useSheet(id: string | undefined) {
  return useQuery({ enabled: Boolean(id), queryKey: [...sheetKey, id], queryFn: async () => (await execute(SheetDocument, { id: id! })).sheet });
}

/**
 * Categories of the sheets, in their order.
 * @returns {object} Query.
 */
export function useSheetCategories() {
  return useQuery({ queryKey: [...sheetsKey, 'categories'], queryFn: async () => (await execute(SheetCategoriesDocument)).sheetCategories });
}

/**
 * Sheets of a routine, an event or a task.
 * @param {SheetOwner | null} owner Owner (none: not loaded).
 * @returns {object} Query.
 */
export function useSheetLinks(owner: SheetOwner | null) {
  return useQuery({ enabled: owner !== null, queryKey: [...sheetsKey, 'links', owner], queryFn: async () => (await execute(SheetLinksDocument, ownerVariables(owner!))).sheetLinks });
}

/**
 * Checklist of a routine or an event occurrence, or of a task: made of its sheets the first time (none without sheets).
 * @param {(SheetOwner & { occurrenceDate?: string | null }) | null} owner Owner and occurrence (none: not loaded).
 * @returns {object} Query.
 */
export function useChecklist(owner: (SheetOwner & { occurrenceDate?: string | null }) | null) {
  return useQuery({
    enabled: owner !== null,
    queryKey: [...sheetsKey, 'checklist', owner],
    queryFn: async () => (await execute(ChecklistDocument, { ...ownerVariables(owner!), occurrenceDate: owner?.occurrenceDate ?? null })).checklist,
  });
}

/**
 * Mutation refreshing the sheets, the checklists, the shopping lists and the stock once done (a checklist ticked, made
 * again, changed or an item removed moves the stock).
 * @param {(variables: V) => Promise<R>} fn Mutation.
 * @returns {object} Mutation.
 */
function useSheetMutation<V, R>(fn: (variables: V) => Promise<R>) {
  return useInvalidatingMutation(fn, { invalidate: [sheetsKey, shoppingKey, stockKey] });
}

/**
 * Changes of the sheets and checklists, and sheets added to shopping lists.
 * @returns {object} Mutations.
 */
export function useSheetMutations() {
  return {
    create: useSheetMutation(async (input: SheetInput) => (await execute(CreateSheet, { input })).createSheet),
    // Some fields: the sheet written from the answer (its page, the lists); its project, the lists of a project reloaded.
    update: useInvalidatingMutation(async (variables: { id: string; input: Partial<SheetInput> & SheetIconChange }) => (await execute(UpdateSheet, variables)).updateSheet, {
      invalidate: ({ input }) => sheetTouchedKeys(input),
      holds: [sheetListsKey, sheetKey],
      written: (queryClient, sheet) => {
        writeInLists(queryClient, sheetListsKey, sheet, true);
        patchQuery<SheetDetail | null>(queryClient, [...sheetKey, sheet.id], (held) => held && { ...held, ...sheet });
      },
    }),
    addItem: useSheetMutation(async (variables: { sheetId: string; input: SheetItemInput }) => (await execute(AddSheetItem, variables)).addSheetItem),
    addProducts: useSheetMutation(async (variables: { sheetId: string; productIds: string[] }) => (await execute(AddSheetProducts, variables)).addSheetProducts),
    addChild: useSheetMutation(async (variables: { sheetId: string; childSheetId: string; multiplier: number }) => (await execute(AddSheetChild, variables)).addSheetChild),
    setChildMultiplier: useSheetMutation(async (variables: { id: string; multiplier: number }) => (await execute(SetSheetChildMultiplier, variables)).setSheetChildMultiplier),
    updateItem: useSheetMutation(async (variables: { id: string; input: Partial<SheetItemInput> }) => (await execute(UpdateSheetItem, variables)).updateSheetItem),
    removeItems: useSheetMutation(async (ids: string[]) => (await execute(DeleteSheetItems, { ids })).deleteSheetItems),
    use: useSheetMutation(async (variables: { id: string; multiplier: number }) => (await execute(UseSheet, variables)).useSheet),
    createCategory: useSheetMutation(async (input: SheetCategoryInput) => (await execute(CreateSheetCategory, { input })).createSheetCategory),
    updateCategory: useSheetMutation(async (variables: { id: string; input: Partial<SheetCategoryInput> }) => (await execute(UpdateSheetCategory, variables)).updateSheetCategory),
    deleteCategory: useSheetMutation(async ({ id }: { id: string }) => (await execute(DeleteSheetCategory, { id })).deleteSheetCategory),
    duplicate: useSheetMutation(async (id: string) => (await execute(DuplicateSheet, { id })).duplicateSheet),
    remove: useSheetMutation(async (id: string) => (await execute(DeleteSheet, { id })).deleteSheet),
    // On a list or an order (an order of a list: on its list too).
    addToShoppingList: useSheetMutation(
      async ({ target, ...variables }: { target: ItemTarget; sheetId: string; multiplier: number }) => (await execute(AddSheetToShoppingList, { ...targetVariables(target), ...variables })).addSheetToShoppingList,
    ),
    removeFromShoppingList: useSheetMutation(async ({ target, sheetId }: { target: ItemTarget; sheetId: string }) => (await execute(RemoveSheetFromShoppingList, { ...targetVariables(target), sheetId })).removeSheetFromShoppingList),
    setLinks: useSheetMutation(async ({ owner, links }: { owner: SheetOwner; links: SheetLinkInput[] }) => (await execute(SetSheetLinks, { ...ownerVariables(owner), links })).setSheetLinks),
    resetChecklist: useSheetMutation(async (id: string) => (await execute(ResetChecklist, { id })).resetChecklist),
    addToChecklist: useSheetMutation(async (variables: { id: string; sheetId: string; multiplier: number }) => (await execute(AddSheetToChecklist, variables)).addSheetToChecklist),
    addChecklistItem: useSheetMutation(async (variables: { listId: string; input: SheetItemInput }) => (await execute(AddChecklistItem, variables)).addChecklistItem),
    updateChecklistItem: useSheetMutation(async (variables: { id: string; input: Partial<SheetItemInput> }) => (await execute(UpdateChecklistItem, variables)).updateChecklistItem),
    setChecked: useSheetMutation(async (variables: { ids: string[]; checked: boolean }) => (await execute(SetChecklistItemsChecked, variables)).setChecklistItemsChecked),
    removeChecklistItem: useSheetMutation(async (id: string) => (await execute(DeleteChecklistItem, { id })).deleteChecklistItem),
  };
}
