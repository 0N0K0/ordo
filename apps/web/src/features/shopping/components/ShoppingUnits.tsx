import { SettingsList } from '../../../components/settings/SettingsList';
import { useShoppingData, useUnitUsage } from '../api';
import { useUnitItems } from '../hooks/use-settings-items';

/**
 * Units of quantity: add, rename (the products, the items of the shopping lists, of the stock, of the sheets and of the
 * checklists in it follow), delete; each one counts the rows in it, everywhere (`useUnitUsage`). In the settings of
 * the shopping, of the sheets and of the stock.
 * @returns {JSX.Element} Manager.
 */
export function ShoppingUnits() {
  const units = useUnitItems();
  const { data } = useShoppingData();
  const { data: usage } = useUnitUsage();
  return (
    <SettingsList
      {...units}
      title="Unités"
      description="Unités de quantité (kg, boîte, bouteille…). Renommer une unité la renomme partout : achats, stock, listes et listes à cocher."
      noun="l’unité"
      feminine
      usageNoun={{ one: 'de l’élément', many: 'éléments' }}
      items={data?.shoppingUnits ?? []}
      usage={usage}
    />
  );
}
