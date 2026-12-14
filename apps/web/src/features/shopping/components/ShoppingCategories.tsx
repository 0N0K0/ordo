import { CategoriesSettings } from '../../categories/components/CategoriesSettings';
import { useCategoryUsage } from '../api';

/**
 * Categories of the shopping (`CategoriesSettings`): those usable for the shopping, as a tree (they file the products and
 * the items of the lists). Each one counts the rows in it, everywhere (`useCategoryUsage`: products, items of shopping
 * lists, of lists, of checklists and articles of the stock). In the settings of the shopping, of the lists and of the
 * stock.
 * @returns {JSX.Element} Manager.
 */
export function ShoppingCategories() {
  const { data: usage } = useCategoryUsage();
  return (
    <CategoriesSettings
      usage="SHOPPING"
      title="Catégories d’articles"
      storageKey="shopping-categories"
      description="Classent les produits et les éléments des listes, en arborescence : glissez une catégorie sur une autre pour l’y ranger. Une sous-catégorie sans couleur prend celle de sa catégorie parente. Une catégorie est partagée avec les autres fonctionnalités pour lesquelles elle est utilisable."
      counts={usage}
      usageNoun={{ one: 'du produit, de l’élément ou de l’article', many: 'produits, éléments et articles' }}
    />
  );
}
