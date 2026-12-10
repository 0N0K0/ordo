import { SettingsList } from '../../../components/settings/SettingsList';
import { useCategoryUsage, useShoppingData, useShoppingMutations } from '../api';
import { useShoppingCategoryItems } from '../hooks/use-settings-items';

/**
 * Categories of the products, as a tree (they file the products): add a category or a sub-category, edit (name,
 * color — the one of its parent by default —, image, parent), delete, put one under another by drag and drop. Each
 * one counts the rows in it, everywhere (`useCategoryUsage`: products, items of lists, of sheets, of checklists and
 * articles of the stock). In the settings of the shopping, of the sheets and of the stock.
 * @returns {JSX.Element} Manager.
 */
export function ShoppingCategories() {
  const { deleteCategory, moveCategory } = useShoppingMutations();
  const kind = useShoppingCategoryItems();
  const { data } = useShoppingData();
  const { data: usage } = useCategoryUsage();
  return (
    <SettingsList
      {...kind}
      nested
      title="Catégories"
      description="Classent les produits, en arborescence : glissez une catégorie sur une autre pour l’y ranger. Une sous-catégorie sans couleur prend celle de sa catégorie parente."
      noun="la catégorie"
      feminine
      items={data?.shoppingCategories ?? []}
      usage={usage}
      usageNoun={{ one: 'du produit, de l’élément ou de l’article', many: 'produits, éléments et articles' }}
      remove={(id) => deleteCategory.mutateAsync(id)}
      move={(id, parentId, index) => moveCategory.mutateAsync({ id, parentId, index })}
    />
  );
}
