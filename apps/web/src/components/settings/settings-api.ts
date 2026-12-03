import type { QueryKey } from '@tanstack/react-query';
import { useInvalidatingMutation } from '../../lib/mutation';
import { sameValue } from '../../lib/form';
import { graphql } from '../../graphql';
import type { SettingsListKind } from '../../graphql/graphql';
import { execute } from '../../lib/graphql-client';

export type { SettingsListKind };

const SetSettingsItemLookDocument = graphql(`
  mutation SetSettingsItemLook($kind: SettingsListKind!, $id: ID!, $input: SettingsItemLookInput!) {
    setSettingsItemLook(kind: $kind, id: $id, input: $input)
  }
`);

const ReorderSettingsItemsDocument = graphql(`
  mutation ReorderSettingsItems($kind: SettingsListKind!, $ids: [ID!]!) {
    reorderSettingsItems(kind: $kind, ids: $ids)
  }
`);

/** Look of an item of a settings list: its color and its image (replaced or removed). */
interface SettingsItemLook {
  color?: string | null;
  icon?: File | null;
  removeIcon?: boolean;
}

/**
 * Changes the color and / or the image of an item of a settings list; the queries showing its list are reloaded.
 * @param {readonly QueryKey[]} shownIn Queries showing the items of the list (`SettingsItemKind`'s `shownIn`).
 * @returns {UseMutationResult} Mutation state.
 */
export function useSettingsItemLook(shownIn: readonly QueryKey[]) {
  return useInvalidatingMutation(
    async ({ kind, id, input }: { kind: SettingsListKind; id: string; input: SettingsItemLook }) => (await execute(SetSettingsItemLookDocument, { kind, id, input })).setSettingsItemLook,
    { invalidate: shownIn },
  );
}

/**
 * Puts the items of a flat settings list in the order given (each one's position is its index).
 * @param {SettingsListKind} kind List.
 * @param {string[]} ids Items, in their new order.
 * @returns {Promise<boolean>} Done.
 */
export async function reorderSettingsItems(kind: SettingsListKind, ids: string[]): Promise<boolean> {
  return (await execute(ReorderSettingsItemsDocument, { kind, ids })).reorderSettingsItems;
}

/**
 * Puts the items of a flat settings list in the order given, then refreshes the queries showing it.
 * @param {readonly QueryKey[]} shownIn Queries showing the items of the list (`SettingsItemKind`'s `shownIn`).
 * @returns {UseMutationResult} Mutation state.
 */
export function useReorderSettingsItems(shownIn: readonly QueryKey[]) {
  return useInvalidatingMutation(({ kind, ids }: { kind: SettingsListKind; ids: string[] }) => reorderSettingsItems(kind, ids), {
    invalidate: shownIn,
  });
}

/**
 * Id of the item a creation gave: the id itself, its result (`{ id }`), or the result of the mutation (`{ createX: { id } }`).
 * @param {unknown} result Result of a creation.
 * @returns {string} Id.
 */
export function createdId(result: unknown): string {
  // A mutation giving the id itself (a string has values too: its characters).
  if (typeof result === 'string') return result;
  const record = (result ?? {}) as Record<string, unknown>;
  if (typeof record.id === 'string') return record.id;
  const value = Object.values(record)[0];
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'id' in value) return String((value as { id: unknown }).id);
  throw new Error('L’élément créé est introuvable.');
}

/** Values of the form of an item of a tree list (label, color, parent). */
export interface TreeItemValues {
  label: string;
  color: string;
  parentId: string | null;
}

/**
 * Input of an item of a tree list from its form values: label, color (none when left empty), parent.
 * @param {TreeItemValues} values Values.
 * @returns {{ label: string, color: string | null, parentId: string | null }} Input.
 */
// eslint-disable-next-line no-restricted-syntax -- treeItemInput itself.
export const treeItemInput = (values: TreeItemValues): { label: string; color: string | null; parentId: string | null } => ({
  label: values.label,
  color: values.color || null,
  parentId: values.parentId,
});

/** Mutation of a list, as TanStack Query gives it (only its promise is used). */
interface AsyncMutation<V> {
  mutateAsync: (variables: V) => Promise<unknown>;
}

/** How the items of a list are saved. */
interface ItemMutationsOptions {
  /**
   * The update of the list takes a patch (omitted fields unchanged): only the fields of its input that changed are
   * sent. Optional. Default = its whole input (an API that wants the whole item).
   */
  patch?: boolean;
}

/**
 * Fields of an input that differ from those of the item as saved (`sameValue`).
 * @param {I} input Input of the item changed.
 * @param {I} saved Input of the item as saved.
 * @returns {Partial<I>} Fields changed.
 */
const changedInput = <I>(input: I, saved: I): Partial<I> => Object.fromEntries(Object.entries(input as object).filter(([key, value]) => !sameValue(value, (saved as Record<string, unknown>)[key]))) as Partial<I>;

/**
 * Creation and update of the items of a list from its mutations (create from its input, update `{ id, input }`): only
 * the fields of the list are sent (its label and color by default). For a `SettingsItemKind` (a form, a quick creation).
 * @param {object} mutations Mutations of the list.
 * @param {AsyncMutation<I>} mutations.create Creation, from its input.
 * @param {AsyncMutation<{ id: string, input: I }>} mutations.update Update.
 * @param {(values: V) => I} [toInput] Input of the list from the form values. Optional. Default = its label and color.
 * @param {ItemMutationsOptions} [options] Its update takes a patch. Optional.
 * @returns {{ create: (values: V) => Promise<string>, update: (id: string, values: V, saved?: V) => Promise<unknown> }} Creation (giving the id) and update (given the values as saved: with a patch, only the fields changed sent).
 */
export function itemMutations<V extends { label: string }, I = { label: string; color: string }>(
  mutations: { create: AsyncMutation<I>; update: AsyncMutation<{ id: string; input: I }> },
  toInput: (values: V) => I = (values) => ({ label: values.label, color: (values as { color?: string }).color }) as I,
  { patch = false }: ItemMutationsOptions = {},
) {
  return {
    create: async (values: V) => createdId(await mutations.create.mutateAsync(toInput(values))),
    update: (id: string, values: V, saved?: V) => mutations.update.mutateAsync({ id, input: (patch && saved ? changedInput(toInput(values), toInput(saved)) : toInput(values)) as I }),
  };
}

/**
 * Props of a SettingsList from the mutations of a list (create `{ input }`-less values, update `{ id, input }`, delete
 * `{ id }`): only the fields of the list are sent (its label and color by default).
 * @param {object} mutations Mutations of the list.
 * @param {AsyncMutation<I>} mutations.create Creation, from its input.
 * @param {AsyncMutation<{ id: string, input: I }>} mutations.update Update.
 * @param {AsyncMutation<{ id: string }>} mutations.remove Deletion.
 * @param {(values: V) => I} [toInput] Input of the list from the form values. Optional. Default = its label and color.
 * @param {ItemMutationsOptions} [options] Its update takes a patch. Optional.
 * @returns {{ create: (values: V) => Promise<string>, update: (id: string, values: V, saved?: V) => Promise<unknown>, remove: (id: string) => Promise<unknown> }} Props (the list reorders itself).
 */
export function listMutations<V extends { label: string; color: string }, I = { label: string; color: string }>(
  mutations: { create: AsyncMutation<I>; update: AsyncMutation<{ id: string; input: I }>; remove: AsyncMutation<{ id: string }> },
  toInput?: (values: V) => I,
  options?: ItemMutationsOptions,
) {
  return { ...itemMutations<V, I>(mutations, toInput, options), remove: (id: string) => mutations.remove.mutateAsync({ id }) };
}
