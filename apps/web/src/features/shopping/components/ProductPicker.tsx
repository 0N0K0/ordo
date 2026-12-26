import type { ItemTarget } from '@ordo/shared';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { categoryPaths } from '../../../components/tree/category-tree';

import { Badge, Checkbox, Group, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import { FormActions } from '../../../components/dialogs/FormActions';
import { MagnifyingGlassIcon, CheckSquareIcon, SquareIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useShoppingData, useShoppingMutations, type ShoppingItem } from '../api';
import { collator, countOf, plural, normalize } from '../../../lib/text';
import { ActionButton } from '../../../components/actions/ActionButton';
import { offeredProducts } from '../lib/shopping-format';

/**
 * Products to add to a list or an order: searched, filtered by the missing ones, checked then added in one go
 * (those with an item not bought yet among its items are shown checked and locked: a bought one is never reused; for
 * an order of a list, those on the list in no order not bought yet are offered with « sur la liste » : added, they are
 * put in the order; those in another order stay offered, « aussi dans une autre commande »: a new item is made in this
 * one), each with the path of its category.
 * @param {{ target: ItemTarget, items: readonly ShoppingItem[], elsewhere?: readonly ShoppingItem[], onDone: () => void }} props Component props.
 * @param {ItemTarget} props.target List or order the products are added to.
 * @param {readonly ShoppingItem[]} props.items Its items now.
 * @param {readonly ShoppingItem[]} [props.elsewhere] For an order of a list, the items of the list out of it. Optional. Default = none.
 * @param {() => void} props.onDone Closes the picker.
 * @returns {JSX.Element} Picker.
 */
export function ProductPicker({ target, items, elsewhere = [], onDone }: { target: ItemTarget; items: readonly ShoppingItem[]; elsewhere?: readonly ShoppingItem[]; onDone: () => void }) {
  const { data } = useShoppingData();
  const { addProducts } = useShoppingMutations();
  const [search, setSearch] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // The archived products are not offered.
  // Already there: an item of it not bought yet (one bought is never reused: a new one is added).
  const inList = new Set(items.filter((item) => !item.purchasedAt).map((item) => item.productId).filter(Boolean));
  const onList = new Set(elsewhere.filter((item) => !item.orderId && !item.purchasedAt).map((item) => item.productId).filter(Boolean));
  // In another order of the list (and not free on it): that item stays there, a new one is made in this order.
  const ordered = new Set(elsewhere.filter((item) => item.orderId && !onList.has(item.productId)).map((item) => item.productId).filter(Boolean));
  const pathOf = categoryPaths(data?.shoppingCategories ?? []);
  const needle = normalize(search.trim());
  const products = offeredProducts(data)
    .filter((product) => (!onlyMissing || product.missing) && (!needle || normalize(product.label).includes(needle)))
    .sort((a, b) => collator.compare(a.label, b.label));
  const addable = products.filter((product) => !inList.has(product.id));

  /**
   * Checks or unchecks a product.
   * @param {string} id Product id.
   * @param {boolean} checked Checked.
   * @returns {void}
   */
  const toggle = (id: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <Stack gap="md">
      <TextInput
        placeholder="Rechercher"
        leftSection={<MagnifyingGlassIcon aria-hidden />}
        value={search}
        onChange={(event) => setSearch(event.currentTarget.value)}
        aria-label="Rechercher un produit"
        data-autofocus
      />
      <Group gap="md">
        <Checkbox size="xs" label="Manquants seulement" checked={onlyMissing} onChange={(event) => setOnlyMissing(event.currentTarget.checked)} />
        {addable.length > 0 && (
          <ActionButton priority="tertiary" icon={<CheckSquareIcon aria-hidden />} onClick={() => setSelected(new Set([...selected, ...addable.map((product) => product.id)]))}>
            Tout cocher
          </ActionButton>
        )}
        {selected.size > 0 && (
          <ActionButton priority="tertiary" icon={<SquareIcon aria-hidden />} onClick={() => setSelected(new Set())}>
            Tout décocher
          </ActionButton>
        )}
      </Group>
      <ScrollArea.Autosize mah="50vh" type="auto" offsetScrollbars>
        {products.length === 0 ? (
          <EmptyState compact icon={<MagnifyingGlassIcon aria-hidden />} message={data?.shoppingProducts.length ? 'Aucun produit ne correspond.' : 'Aucun produit.'} />
        ) : (
          <Stack gap={6}>
            {products.map((product) => {
              const present = inList.has(product.id);
              const elsewhereOrdered = !present && ordered.has(product.id);
              const path = product.categoryId ? pathOf.get(product.categoryId) : undefined;
              return (
                <Checkbox
                  key={product.id}
                  checked={present || selected.has(product.id)}
                  disabled={present}
                  onChange={(event) => toggle(product.id, event.currentTarget.checked)}
                  label={
                    <Group gap={6} wrap="nowrap">
                      <Text size="sm">{product.label}</Text>
                      {product.missing && (
                        <Badge size="xs" variant="light" color="orange">
                          manque
                        </Badge>
                      )}
                      {present && (
                        <Badge size="xs" variant="outline" color="gray">
                          {target.orderId ? 'déjà dans la commande' : 'déjà dans la liste'}
                        </Badge>
                      )}
                      {elsewhereOrdered && (
                        <Badge size="xs" variant="outline" color="gray">
                          aussi dans une autre commande
                        </Badge>
                      )}
                      {!present && onList.has(product.id) && (
                        <Badge size="xs" variant="outline" color="gray">
                          sur la liste
                        </Badge>
                      )}
                    </Group>
                  }
                  description={path}
                />
              );
            })}
          </Stack>
        )}
      </ScrollArea.Autosize>
      <FormActions
        onCancel={onDone}
        submitLabel={`Ajouter (${selected.size})`}
        disabled={selected.size === 0}
        loading={addProducts.isPending}
        onSubmit={() =>
          addProducts.mutate(
            { target, productIds: [...selected] },
            formCallbacks(null, (added) => `${countOf(added.length, 'produit')} ${plural(added.length, 'ajouté')}.`, onDone),
          )
        }
      />
    </Stack>
  );
}
