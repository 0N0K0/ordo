import { Checkbox, Fieldset, SimpleGrid, Stack } from '@mantine/core';
import type { ProductStockInput } from '@ordo/shared';
import type { ReactNode } from 'react';
import { CreatableSelect } from '../../../components/inputs/CreatableSelect';
import { useLocationSelect } from '../../stock/hooks/use-location-select';

interface ProductStockFieldsProps {
  /** Stock settings of the product, as they are. */
  value: ProductStockInput;
  /** One setting changed (« Ajout auto au stock » off along with « Suivi en stock »). */
  onChange: (change: Partial<ProductStockInput>) => void;
  /** Place it has now, offered even archived. Optional. Default = none. */
  current?: string | null;
  /** What follows the settings in the fieldset (its stock threshold, its « Manque »). Optional. */
  children?: ReactNode;
}

/**
 * Stock settings of a product, in its form: « Suivi en stock » (its purchases enter the stock, it is missing by its
 * stock), « Consommable », « Ajout auto au stock » (followed in stock only) and its place by default, then what the
 * form adds (its threshold).
 * @param {ProductStockFieldsProps} props Component props.
 * @returns {JSX.Element} Fieldset.
 */
export function ProductStockFields({ value, onChange, current = null, children }: ProductStockFieldsProps) {
  const locationSelect = useLocationSelect();
  return (
    <Fieldset legend="Stock" variant="unstyled" p={0} m={0}>
      <Stack gap="sm">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
          <Checkbox
            label="Suivi en stock"
            description="Ses achats entrent dans le stock ; il manque selon son stock et son seuil."
            checked={value.stockTracked}
            onChange={(event) => onChange(event.currentTarget.checked ? { stockTracked: true } : { stockTracked: false, autoStock: false })}
          />
          <Checkbox
            label="Consommable"
            description="Sort du stock quand une fiche ou une liste à cocher l’utilise."
            checked={value.consumable}
            onChange={(event) => onChange({ consumable: event.currentTarget.checked })}
          />
          <Checkbox
            label="Ajout auto au stock"
            description="Entre dans le stock une fois coché acheté (sinon proposé)."
            disabled={!value.stockTracked}
            checked={value.stockTracked && value.autoStock}
            onChange={(event) => onChange({ autoStock: event.currentTarget.checked })}
          />
          <CreatableSelect
            label="Emplacement par défaut"
            placeholder="Aucun"
            clearable
            searchable
            {...locationSelect(current)}
            value={value.stockLocationId}
            onChange={(stockLocationId) => onChange({ stockLocationId: stockLocationId || null })}
          />
        </SimpleGrid>
        {children}
      </Stack>
    </Fieldset>
  );
}
