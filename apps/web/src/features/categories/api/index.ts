import { useQuery, useQueryClient } from '@tanstack/react-query';
import { notifyFailure } from '../../../components/feedback/notify';
import { CATEGORY_USAGE_FIELDS, type CategoryUsage } from '@ordo/shared';
import { graphql } from '../../../graphql';
import type { CategoriesQuery, CategoryInput, CategoryPatch, CategoryUsesQuery } from '../../../graphql/graphql';
import { useCountOnOpen } from '../../../api/count-on-open';
import { execute, executeLong } from '../../../api/graphql-client';
import { patchQuery, useInvalidatingMutation } from '../../../api/mutation';
import { notifyInfo } from '../../../components/feedback/notify';
import { createdMessage, withUsage, withUsageRestored } from '../lib/categories';
import { categoriesQueryKey, CATEGORY_HOLDING_KEYS, CATEGORY_USAGE_KEYS, CATEGORY_VALUE_KEYS } from '../../../api/query-keys';

export { categoriesQueryKey, CATEGORY_HOLDING_KEYS, CATEGORY_USAGE_KEYS, CATEGORY_VALUE_KEYS };

graphql(`
  fragment CategoryFields on Category {
    id
    archived
    label
    color
    iconUrl
    parentId
    position
    forEvents
    forTasks
    forRoutines
    forProjects
    forLists
    forTreasury
    forShopping
  }
`);

const CategoriesDocument = graphql(`
  query Categories {
    categories {
      ...CategoryFields
    }
  }
`);

const CreateCategoryDocument = graphql(`
  mutation CreateCategory($input: CategoryInput!, $usage: CategoryUsage) {
    createCategory(input: $input, usage: $usage) {
      id
      label
    }
  }
`);

const UpdateCategoryDocument = graphql(`
  mutation UpdateCategory($id: ID!, $input: CategoryPatch!) {
    updateCategory(id: $id, input: $input) {
      id
    }
  }
`);

const RestoreCategoryUsageDocument = graphql(`
  mutation RestoreCategoryUsage($usage: CategoryUsage!, $ids: [ID!]!) {
    restoreCategoryUsage(usage: $usage, ids: $ids)
  }
`);

const MoveCategoryDocument = graphql(`
  mutation MoveCategory($id: ID!, $parentId: ID, $index: Int) {
    moveCategory(id: $id, parentId: $parentId, index: $index)
  }
`);

const CategoryUsesDocument = graphql(`
  query CategoryUses($id: ID!) {
    categoryUses(id: $id) {
      events
      tasks
      routines
      projects
      lists
      treasuryEntries
      treasuryLines
      treasuryBudgets
      budgetsDeleted
      invoiceSettings
      products
      shoppingItems
      subCategories
    }
  }
`);

const DeleteCategoryDocument = graphql(`
  mutation DeleteCategory($id: ID!) {
    deleteCategory(id: $id)
  }
`);

const MergeCategoriesDocument = graphql(`
  mutation MergeCategories($fromId: ID!, $intoId: ID!) {
    mergeCategories(fromId: $fromId, intoId: $intoId) {
      id
    }
  }
`);

/** A category, as every feature reads it. */
export type Category = CategoriesQuery['categories'][number];

/**
 * Every category of the workspace (archived ones included), in their order.
 * @returns {Promise<Category[]>} Categories.
 */
async function fetchCategories(): Promise<Category[]> {
  return (await execute(CategoriesDocument)).categories;
}

/**
 * Every category of the workspace (archived ones included), in their order.
 * @returns {UseQueryResult<Category[]>} Query state.
 */
export function useCategories() {
  return useQuery({ queryKey: categoriesQueryKey, queryFn: fetchCategories });
}

/** What uses a category, in every feature: what its deletion takes. */
export type CategoryUses = CategoryUsesQuery['categoryUses'];

/**
 * Key of what uses a category (read when a dialog opens, or just before).
 * @param {string} id Category.
 * @returns {readonly string[]} Key.
 */
export const categoryUsesKey = (id: string) => ['category-uses', id] as const;

/**
 * What uses a category in every feature, read from the API.
 * @param {string} id Category.
 * @returns {Promise<CategoryUses>} Counts.
 */
async function readCategoryUses(id: string): Promise<CategoryUses> {
  return (await execute(CategoryUsesDocument, { id })).categoryUses;
}

/**
 * What uses a category in every feature, counted when its deletion dialog opens (never an older count; a failure told
 * in a toast, once), or given as counted just before it opened (not read again).
 * @param {string} id Category.
 * @param {CategoryUses} [counted] Counts just read (`useCountCategoryUses`). Optional. Default = read when it opens.
 * @returns {UseQueryResult<CategoryUses>} Query state.
 */
export function useCategoryUses(id: string, counted?: CategoryUses) {
  return useCountOnOpen(categoryUsesKey(id), () => readCategoryUses(id), true, counted);
}

/**
 * Counts what uses a category now, on the key of `useCategoryUses` (before « Supprimer » in a feature: items of another
 * feature keeping it make it « Retirer »); the dialog that follows is given the counts (read once). A failure is told
 * in a toast, then thrown.
 * @returns {(id: string) => Promise<CategoryUses>} Count.
 */
export function useCountCategoryUses(): (id: string) => Promise<CategoryUses> {
  const queryClient = useQueryClient();
  return (id) =>
    queryClient
      .fetchQuery({ queryKey: categoryUsesKey(id), queryFn: () => readCategoryUses(id), staleTime: 0, gcTime: 0, retry: false })
      .catch((error: unknown) => {
        notifyFailure(error);
        throw error;
      });
}

/**
 * Changes of the tree and of the usages of the categories (a box checked or unchecked, an uncheck undone, a category
 * edited or moved — a move takes usages away): saved one after the other, in the order they were made (a box of a
 * sub-category checked just after its parent's is saved after it; a move after the boxes changed before it), the
 * queries refreshed after the last one (a reload between two saves would show the first one back).
 */
const CATEGORY_SAVES = { id: 'category-saves' } as const;

/**
 * Saves of the usages of the categories, shown at once: in turn with the other changes of the tree (`CATEGORY_SAVES`),
 * the categories alone held (put back on an error), the queries reading the usages reloaded after the last one
 * (`CATEGORY_USAGE_KEYS`), in the background (shown already).
 */
const USAGE_SAVES = { queue: CATEGORY_SAVES, holds: [categoriesQueryKey], invalidate: CATEGORY_USAGE_KEYS, background: true } as const;

/**
 * Edition of the categories, from the settings of a feature (`usage`) or from the page of every category (none): a
 * category created for a feature is usable for it, one of the same label at the same level made usable for it instead
 * (told in a toast, `existingMadeUsable`); every change reloads the queries holding categories (a category is shared by
 * the features it is usable for); a usage checked or unchecked shows at once (`setUsage`: unchecked, on its
 * sub-categories too, as the database does; `restoreUsage`: the undo of an uncheck, in one request), saved in turn and
 * reloading only what reads the usages (`USAGE_SAVES`); the changes of the tree and of the usages are saved in the order
 * they were made (`CATEGORY_SAVES`); a deletion or a merge also reloads those keeping ids of categories in
 * their values (`CATEGORY_VALUE_KEYS`: saved views, settings of « Ma journée »).
 * @param {CategoryUsage} [usage] Feature. Optional. Default = none (the page of every category).
 * @returns {object} Mutations: create, update, setUsage, restoreUsage, move, remove, merge.
 */
export function useCategoryMutations(usage?: CategoryUsage) {
  const queryClient = useQueryClient();
  const invalidate = CATEGORY_HOLDING_KEYS;
  return {
    create: useInvalidatingMutation(
      async (input: CategoryInput) => {
        if (!usage) return (await execute(CreateCategoryDocument, { input })).createCategory;
        // The categories known before: a category given back among them was there already.
        const known = await queryClient.ensureQueryData({ queryKey: categoriesQueryKey, queryFn: fetchCategories });
        const created = (await execute(CreateCategoryDocument, { input: { ...input, [CATEGORY_USAGE_FIELDS[usage]]: true }, usage })).createCategory;
        const message = createdMessage(known, created, usage);
        if (message) notifyInfo({ title: message });
        return created;
      },
      { invalidate },
    ),
    update: useInvalidatingMutation(async (variables: { id: string; input: CategoryPatch }) => (await execute(UpdateCategoryDocument, variables)).updateCategory, { invalidate, queue: CATEGORY_SAVES }),
    setUsage: useInvalidatingMutation(
      async ({ id, usage: changed, value }: { id: string; usage: CategoryUsage; value: boolean }) =>
        (await execute(UpdateCategoryDocument, { id, input: { [CATEGORY_USAGE_FIELDS[changed]]: value } })).updateCategory,
      { ...USAGE_SAVES, optimistic: (client, change) => patchQuery<Category[]>(client, categoriesQueryKey, (categories) => withUsage(categories, change)) },
    ),
    restoreUsage: useInvalidatingMutation(async (variables: { usage: CategoryUsage; ids: string[] }) => (await execute(RestoreCategoryUsageDocument, variables)).restoreCategoryUsage, {
      ...USAGE_SAVES,
      optimistic: (client, change) => patchQuery<Category[]>(client, categoriesQueryKey, (categories) => withUsageRestored(categories, change)),
    }),
    move: useInvalidatingMutation(async (variables: { id: string; parentId: string | null; index: number }) => (await execute(MoveCategoryDocument, variables)).moveCategory, { invalidate, queue: CATEGORY_SAVES }),
    remove: useInvalidatingMutation(async (id: string) => (await execute(DeleteCategoryDocument, { id })).deleteCategory, { invalidate: CATEGORY_VALUE_KEYS }),
    merge: useInvalidatingMutation(async (variables: { fromId: string; intoId: string }) => (await executeLong(MergeCategoriesDocument, variables)).mergeCategories, { invalidate: CATEGORY_VALUE_KEYS }),
  };
}
