import { Group } from '@mantine/core';
import { mapById } from '@ordo/shared';
import { PlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ActionButton } from '../../../components/actions/ActionButton';
import { notifyFailure } from '../../../components/feedback/notify';
import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { DateField } from '../../../components/inputs/DateField';
import { QuantityInput } from '../../../components/inputs/QuantityInput';
import { optionalNumber } from '../../../components/inputs/number-format';
import { itemSelectProps } from '../../../components/items/item-look';
import { useShoppingData, useShoppingMutations } from '../../shopping/api';
import { blankInput } from '../../shopping/lib/shopping-format';
import { useStockMutations } from '../api';
import { useLocationSelect } from '../hooks/use-location-select';

/** Id of the product field of the add row: « Ajouter au stock » of the bar of the table focuses it. */
export const STOCK_ADD_FIELD = 'stock-add-product';

/**
 * Add row of the stock, at the end of the table (of each group when it is grouped): a lot typed in place, its
 * product (one of the workspace, or a new one named as typed, followed in stock), its place (the place by default of
 * the product when none is chosen; a new one named as typed), its quantity (with the unit of the product) and its date;
 * « Ajouter » (or Enter in the quantity) puts it in the stock. The product and the place stay for the next
 * lot (another date of the same product), the quantity and the date are emptied.
 * @param {{ locationId?: string | null }} props Place proposed (that of the group, grouped by place). Optional.
 * @returns {JSX.Element} Row.
 */
export function StockAddRow({ locationId: proposed = null }: { locationId?: string | null }) {
  const { data } = useShoppingData();
  const { createProduct } = useShoppingMutations();
  const { add } = useStockMutations();
  const locationSelect = useLocationSelect();
  const products = mapById(data?.shoppingProducts ?? []);
  const [productId, setProductId] = useState<string | null>(null);
  const [locationId, setLocationId] = useState<string | null>(proposed);
  const [quantity, setQuantity] = useState<number | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const product = productId ? products.get(productId) : undefined;
  const ready = Boolean(productId) && quantity !== null && quantity > 0;

  /**
   * Puts the lot typed in the stock; the product and the place stay for the next one.
   * @returns {void}
   */
  const submit = () => {
    if (!ready || !productId) return;
    add.mutate(
      { productId, locationId, quantity, expiresAt },
      {
        onSuccess: () => {
          setQuantity(null);
          setExpiresAt(null);
        },
        onError: (error) => notifyFailure(error),
      },
    );
  };

  return (
    <Group gap="xs" wrap="wrap" py={4}>
      <CreatableSelect
        id={STOCK_ADD_FIELD}
        size="xs"
        w={240}
        aria-label="Produit du lot à ajouter"
        placeholder="Produit (ou un nouveau)"
        searchable
        // The archived products are not offered.
        {...itemSelectProps(data?.shoppingProducts ?? [], productId)}
        onCreate={async (label) => (await createProduct.mutateAsync({ ...blankInput(label, {}), missing: false, stock: { stockTracked: true, stockLocationId: locationId } })).id}
        value={productId}
        onChange={(id) => {
          setProductId(id);
          // Its place by default, when none is chosen.
          if (!locationId && id) setLocationId(products.get(id)?.stockLocationId ?? null);
        }}
      />
      <CreatableSelect size="xs" w={200} aria-label="Emplacement du lot à ajouter" placeholder="Emplacement" clearable searchable {...locationSelect(locationId)} value={locationId} onChange={setLocationId} />
      <QuantityInput
        size="xs"
        w={130}
        aria-label="Quantité du lot à ajouter"
        placeholder="Quantité"
        min={0}
        allowNegative={false}
        unit={product?.unit}
        value={quantity ?? ''}
        onChange={(value) => setQuantity(optionalNumber(value))}
        // Enter in the quantity adds the lot (not in the selects: Enter picks their option there).
        onKeyDown={(event) => event.key === 'Enter' && submit()}
      />
      <DateField size="xs" w={150} aria-label="Date de péremption du lot à ajouter" placeholder="Date de péremption" clearable value={expiresAt} onChange={(value) => setExpiresAt(value || null)} />
      <ActionButton size="xs" icon={<PlusIcon aria-hidden />} disabled={!ready} loading={add.isPending} title={ready ? undefined : 'Choisissez un produit et une quantité.'} onClick={submit}>
        Ajouter
      </ActionButton>
    </Group>
  );
}
