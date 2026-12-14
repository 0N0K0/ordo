import { useQuery } from '@tanstack/react-query';
import { CATEGORY_USAGE_FIELDS, type CategoryUsage } from '@ordo/shared';
import { graphql } from '../../../graphql';
import type { CategoriesQuery, CategoryInput, CategoryPatch, CategoryUsesQuery } from '../../../graphql/graphql';
import { useCountOnOpen } from '../../../api/count-on-open';
import { execute } from '../../../api/graphql-client';
import { useInvalidatingMutation } from '../../../api/mutation';
import { categoriesQueryKey, CATEGORY_HOLDING_KEYS, CATEGORY_VALUE_KEYS } from '../../../api/query-keys';

export { categoriesQueryKey, CATEGORY_HOLDING_KEYS, CATEGORY_VALUE_KEYS };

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
  mutation CreateCategory($input: CategoryInput!) {
    createCategory(input: $input) {
      id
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
 * What uses a category in every feature, counted when its deletion dialog opens (never an older count; a failure told
 * in a toast, once).
 * @param {string} id Category.
 * @returns {UseQueryResult<CategoryUses>} Query state.
 */
export function useCategoryUses(id: string) {
  return useCountOnOpen(['category-uses', id], async () => (await execute(CategoryUsesDocument, { id })).categoryUses, true);
}

/**
 * Edition of the categories from the settings of a feature: a category created there is usable for it; every change
 * reloads the queries holding categories (a category is shared by the features it is usable for), a deletion those of
 * the items losing it too; a deletion or a merge also those keeping ids of categories in their values (`CATEGORY_VALUE_KEYS`: saved
 * views, settings of « Ma journée »).
 * @param {CategoryUsage} usage Feature.
 * @returns {object} Mutations: create, update, move, remove, merge.
 */
export function useCategoryMutations(usage: CategoryUsage) {
  const invalidate = CATEGORY_HOLDING_KEYS;
  return {
    create: useInvalidatingMutation(async (input: CategoryInput) => (await execute(CreateCategoryDocument, { input: { ...input, [CATEGORY_USAGE_FIELDS[usage]]: true } })).createCategory, { invalidate }),
    update: useInvalidatingMutation(async (variables: { id: string; input: CategoryPatch }) => (await execute(UpdateCategoryDocument, variables)).updateCategory, { invalidate }),
    move: useInvalidatingMutation(async (variables: { id: string; parentId: string | null; index: number }) => (await execute(MoveCategoryDocument, variables)).moveCategory, { invalidate }),
    remove: useInvalidatingMutation(async (id: string) => (await execute(DeleteCategoryDocument, { id })).deleteCategory, { invalidate: CATEGORY_VALUE_KEYS }),
    merge: useInvalidatingMutation(async (variables: { fromId: string; intoId: string }) => (await execute(MergeCategoriesDocument, variables)).mergeCategories, { invalidate: CATEGORY_VALUE_KEYS }),
  };
}
