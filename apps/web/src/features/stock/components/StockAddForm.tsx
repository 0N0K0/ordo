import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { useLocationSelect } from '../hooks/use-location-select';
import { SimpleGrid, Stack, Text } from '@mantine/core';
import { DateField } from '../../../components/inputs/DateField';
import { mapById, stockAddSchema, type StockAddInput } from '@ordo/shared';
import { useAppForm } from '../../../hooks/use-app-form';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { useShoppingData, useShoppingMutations } from '../../shopping/api';
import { blankInput } from '../../shopping/lib/shopping-format';
import { useStockMutations } from '../api';
import { FormActions } from '../../../components/dialogs/FormActions';
import { QuantityInput } from '../../../components/inputs/QuantityInput';
import { itemSelectProps } from '../../../components/items/item-look';
import { optionalNumberProps } from '../../../components/inputs/number-format';

type Values = StockAddInput & Record<string, unknown>;

/**
 * A product put in the stock at a place: a product of the workspace (or a new one named as typed, followed in stock),
 * its place (its place by default proposed), what it starts with and the date of that lot (a perishable product). The
 * product is followed in stock from now on; its other fields are those of the product (its form).
 * @param {{ locationId?: string | null, onDone: () => void }} props Place proposed, and what follows.
 * @returns {JSX.Element} Form.
 */
export function StockAddForm({ locationId = null, onDone }: { locationId?: string | null; onDone: () => void }) {
  const { data } = useShoppingData();
  const { createProduct } = useShoppingMutations();
  const locationSelect = useLocationSelect();
  const { add } = useStockMutations();
  const products = mapById(data?.shoppingProducts ?? []);
  const form = useAppForm<Values>({ initialValues: { productId: '', locationId, quantity: null, expiresAt: null }, schema: stockAddSchema });
  const values = form.getValues();
  const product = products.get(values.productId);
  const handleSubmit = form.onSubmit((input) => add.mutate({ ...input, expiresAt: product?.perishable ? input.expiresAt : null }, formCallbacks(form, 'Ajouté au stock.', onDone)));
  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="md">
        <CreatableSelect
          label="Produit"
          required
          searchable
          data-autofocus
          placeholder="Un produit, ou un nouveau"
          // The archived products are not offered.
          {...itemSelectProps(data?.shoppingProducts ?? [], values.productId || null)}
          onCreate={async (label) => createProduct.mutateAsync({ ...blankInput(label, {}), quantity: null, missing: false, stock: { stockTracked: true, stockLocationId: values.locationId } })}
          value={values.productId || null}
          onChange={(productId) => {
            const chosen = productId ? products.get(productId) : undefined;
            // Its place by default, when none is chosen.
            form.setValues({ productId: productId ?? '', locationId: values.locationId ?? chosen?.stockLocationId ?? null });
          }}
          error={form.errors.productId}
        />
        <CreatableSelect label="Emplacement" placeholder="Aucun" clearable searchable {...locationSelect(values.locationId)} {...form.getInputProps('locationId')} />
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
          <QuantityInput label="Quantité" min={0} allowNegative={false} unit={product?.unit} {...optionalNumberProps(form, 'quantity')} />
          {product?.perishable && <DateField label="Date de péremption" placeholder="Aucune" clearable {...form.getInputProps('expiresAt')} />}
        </SimpleGrid>
        <Text size="xs" c="dimmed">
          Le produit est suivi en stock ; sa catégorie, son unité, ses bénéficiaires et sa description sont ceux du produit.
        </Text>
        <FormActions onCancel={onDone} submitLabel="Ajouter" loading={add.isPending} />
      </Stack>
    </form>
  );
}
