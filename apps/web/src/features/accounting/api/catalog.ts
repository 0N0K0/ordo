import { useQuery } from '@tanstack/react-query';
import { patchQuery, useInvalidatingMutation } from '../../../api/mutation';
import { replacedById } from '../../../lib/sets';
import type { CatalogItemInput } from '@ordo/shared';
import { graphql } from '../../../graphql';
import type { CatalogItemsQuery } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';
import { accountingQueryKey } from '../../../api/query-keys';

export type CatalogItem = CatalogItemsQuery['catalogItems'][number];

graphql(`
  fragment CatalogItemFields on CatalogItem {
    id
    kind
    label
    description
    unit
    unitPrice
    vatRate
    archived
  }
`);

const CatalogItemsDocument = graphql(`
  query CatalogItems {
    catalogItems {
      ...CatalogItemFields
    }
  }
`);

const CreateCatalogItem = graphql(`
  mutation CreateCatalogItem($input: CatalogItemInput!) {
    createCatalogItem(input: $input) {
      id
    }
  }
`);
const UpdateCatalogItem = graphql(`
  mutation UpdateCatalogItem($id: ID!, $input: CatalogItemPatch!) {
    updateCatalogItem(id: $id, input: $input) {
      ...CatalogItemFields
    }
  }
`);
const DeleteCatalogItem = graphql(`
  mutation DeleteCatalogItem($id: ID!) {
    deleteCatalogItem(id: $id)
  }
`);

const catalogKey = [...accountingQueryKey, 'catalog'];

/**
 * Catalogue of products and services, by title.
 * @returns {UseQueryResult} Query state.
 */
export function useCatalogItems() {
  return useQuery({ queryKey: catalogKey, queryFn: async () => (await execute(CatalogItemsDocument)).catalogItems });
}

/**
 * Mutation refreshing the catalogue once done.
 * @param {(variables: TVariables) => Promise<TResult>} mutationFn Request.
 * @returns {UseMutationResult} Mutation state.
 */
function useCatalogMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  return useInvalidatingMutation(mutationFn, { invalidate: [catalogKey] });
}

/**
 * Catalogue edition.
 * @returns {object} Mutations.
 */
export function useCatalogMutations() {
  return {
    create: useCatalogMutation(async (input: CatalogItemInput) => (await execute(CreateCatalogItem, { input: { ...input, description: input.description ?? null } })).createCatalogItem),
    // Some fields: the item written from the answer, nothing reloaded (the documents keep their lines).
    update: useInvalidatingMutation(async (variables: { id: string; input: Partial<CatalogItemInput> }) => (await execute(UpdateCatalogItem, variables)).updateCatalogItem, {
      invalidate: [],
      holds: [catalogKey],
      written: (queryClient, item) => patchQuery<CatalogItem[]>(queryClient, catalogKey, (list) => replacedById(list, item)),
    }),
    remove: useCatalogMutation(async (id: string) => (await execute(DeleteCatalogItem, { id })).deleteCatalogItem),
  };
}
