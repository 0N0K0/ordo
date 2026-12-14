import { addDays, type ShoppingProductInput } from '@ordo/shared';
import { prisma } from '../../src/db';
import {
  addItem,
  addProducts,
  createCategory,
  createShoppingList,
  createProduct,
  shoppingStorages,
  shoppingStores,
  setItemPurchased,
  setShoppingListClosed,
  updateItem,
} from '../../src/services/shopping/shopping';
import { addListProducts, createList } from '../../src/services/shopping/lists';
import { createEntry } from '../../src/services/treasury/treasury';
import { asItem, EMPTY_ARTICLE, EMPTY_ENTRY, paidOrder, treasuryCategoryIds, withUnitId } from './factories';
import { idOf, type Refs } from './load-workspace';
import { itemsTotal } from './scenario';
import { BY_POSITION } from '../../src/services/core/ordering';

/**
 * A product or an item of the fixtures: its unit by its label (`withUnitId`); its quantity is the quantity typed by hand of an
 * item (`asItem`), the quantity usually bought of a product (a product has none: what its items want once on a list).
 */
type Article = Partial<Omit<ShoppingProductInput, 'unitId' | 'renewal' | 'missing' | 'stockThreshold'>> & { label: string; unit?: string | null; quantity?: number | null };

/**
 * Shopping of the agency: stores, storage modes, categories (with sub-categories), the products
 * (missing ones, an occasional one, a stock threshold, perishable ones with a storage mode, prices, people
 * they are for), the lists that group them (kitchen, supplies, upkeep), and lists: the week's, made from the missing
 * products and partly bought; the material of the trade fair,
 * attached to its task; the office supplies, bought and attached to their payment. After the people, the tasks and the
 * treasury (account, categories).
 * @param {Refs} refs References of the professional workspace.
 * @param {string} today Today (YYYY-MM-DD).
 * @returns {Promise<void>}
 */
export async function seedShopping(refs: Refs, today: string): Promise<void> {
  // --- Stores and storage modes ----------------------------------------------------------------------
  const stores = new Map<string, string>();
  for (const [label, color] of [
    ['Biocoop', '#40c057'],
    ['Carrefour', '#228be6'],
    ['Bureau Vallée', '#fd7e14'],
    ['En ligne', '#7950f2'],
  ] as const) {
    stores.set(label, (await shoppingStores.create({ label, color })).id);
  }
  const storages = new Map<string, string>();
  for (const [label, color] of [
    ['Réfrigérateur', '#15aabf'],
    ['Congélateur', '#4c6ef5'],
    ['Placard', '#fab005'],
  ] as const) {
    storages.set(label, (await shoppingStorages.create({ label, color })).id);
  }

  // --- Categories -------------------------------------------------------------------------------------
  const categories = new Map<string, string>();
  const category = async (label: string, color: string | null, parent?: string) => {
    categories.set(label, (await createCategory({ label, color, parentId: parent ? (categories.get(parent) ?? null) : null })).id);
  };
  await category('Alimentation', '#40c057');
  await category('Boissons', '#15aabf', 'Alimentation');
  await category('Produits frais', '#82c91e', 'Alimentation');
  await category('Épicerie', '#fab005', 'Alimentation');
  await category('Papeterie', '#fd7e14');
  await category('Informatique', '#7950f2');
  await category('Ménage', '#e64980');

  const [ines, camille] = [idOf(refs.people, 'ines', 'personne'), idOf(refs.people, 'camille', 'personne')];
  const article = async ({ label, ...changes }: Article, categoryLabel: string, storeLabel: string | null) =>
    withUnitId({
      label,
      categoryId: categories.get(categoryLabel) ?? null,
      storeId: storeLabel ? (stores.get(storeLabel) ?? null) : null,
      ...EMPTY_ARTICLE,
      ...changes,
    });
  const perishable = (storage: string) => ({ perishable: true, storageId: storages.get(storage) ?? null });

  // --- Products, by the list that groups them -----------------------------------------
  const [kitchen, supplies, upkeep] = ['Cuisine du bureau', 'Fournitures', 'Entretien'];
  const products: [string, Article, string, string | null, boolean][] = [
    [kitchen, { label: 'Café en grains', quantity: 1, unit: 'kg', unitPrice: 18.9 }, 'Boissons', 'Biocoop', true],
    [kitchen, { label: 'Thé vert', quantity: 2, unit: 'boîtes', unitPrice: 6.5, memberIds: [camille] }, 'Boissons', 'Biocoop', false],
    [kitchen, { label: 'Lait d’avoine', quantity: 6, unit: 'L', unitPrice: 1.95, ...perishable('Placard') }, 'Boissons', 'Carrefour', true],
    [kitchen, { label: 'Yaourts nature', quantity: 8, unitPrice: 0.45, ...perishable('Réfrigérateur') }, 'Produits frais', 'Carrefour', false],
    [kitchen, { label: 'Beurre doux', quantity: 1, unit: 'plaquette', unitPrice: 2.8, ...perishable('Réfrigérateur') }, 'Produits frais', 'Biocoop', false],
    [kitchen, { label: 'Pain de mie', quantity: 1, unitPrice: 2.2, ...perishable('Congélateur') }, 'Épicerie', 'Carrefour', false],
    [kitchen, { label: 'Biscuits', quantity: 3, unit: 'paquets', unitPrice: 2.4, note: 'Sans huile de palme.' }, 'Épicerie', 'Biocoop', true],
    [supplies, { label: 'Ramettes A4', quantity: 5, unit: 'ramettes', unitPrice: 5.9 }, 'Papeterie', 'Bureau Vallée', true],
    [supplies, { label: 'Post-it', quantity: 4, unit: 'blocs', unitPrice: 3.2, memberIds: [ines] }, 'Papeterie', 'Bureau Vallée', false],
    [supplies, { label: 'Cartouches d’encre', quantity: 2, unitPrice: 24.9, url: 'https://www.example.com/cartouches' }, 'Informatique', 'En ligne', true],
    [supplies, { label: 'Câble USB-C', quantity: 2, unitPrice: 12, relationIds: [idOf(refs.relations, 'julien', 'relation')] }, 'Informatique', 'En ligne', false],
    [upkeep, { label: 'Liquide vaisselle', quantity: 1, unitPrice: 2.9 }, 'Ménage', 'Biocoop', true],
    [upkeep, { label: 'Éponges', quantity: 1, unit: 'lot', unitPrice: 3.5 }, 'Ménage', 'Carrefour', false],
    [upkeep, { label: 'Sacs poubelle', quantity: 1, unit: 'rouleau', unitPrice: 4.2 }, 'Ménage', 'Carrefour', true],
  ];
  const grouped = new Map<string, string[]>();
  // Quantity usually bought of each product: what its items want once on a list.
  const usual = new Map<string, number>();
  for (const [list, { quantity, ...item }, categoryLabel, storeLabel, missing] of products) {
    // A cable is bought when a list asks for it; the coffee is missing under half a kilo.
    const renewal = item.label === 'Câble USB-C' ? 'OCCASIONAL' : 'REGULAR';
    const product = await createProduct({ ...(await article(item, categoryLabel, storeLabel)), renewal, missing, stockThreshold: item.label === 'Café en grains' ? 0.5 : null });
    if (quantity) usual.set(product.id, quantity);
    grouped.set(list, [...(grouped.get(list) ?? []), product.id]);
  }
  const supplyIds = grouped.get(supplies) ?? [];
  for (const [label, ids] of grouped) {
    const list = await createList({ label, note: null, projectId: null, categoryIds: [] });
    await addListProducts(list.id, ids);
  }

  // --- Lists ----------------------------------------------------------------------------------------
  /**
   * Types the quantity of the items of a list made of products (none of their own): the quantity usually
   * bought of each.
   * @param {string} shoppingListId Shopping list.
   * @returns {Promise<void>}
   */
  const wantUsual = async (shoppingListId: string) => {
    for (const item of await prisma.shoppingItem.findMany({ where: { shoppingListId }, select: { id: true, productId: true } })) {
      const typedQuantity = item.productId ? usual.get(item.productId) : undefined;
      if (typedQuantity) await updateItem(item.id, { typedQuantity });
    }
  };
  // The week's: the missing products, their quantities filled in, a few of them bought.
  const week = await createShoppingList({ label: 'Courses de la semaine', taskIds: [], missing: true });
  await wantUsual(week.id);
  for (const item of (await prisma.shoppingItem.findMany({ where: { shoppingListId: week.id }, orderBy: BY_POSITION })).slice(0, 2)) await setItemPurchased(item.id, true);

  // The trade fair's, attached to the task that prepares the stand.
  const fair = await createShoppingList({ label: 'Matériel du salon', taskIds: [idOf(refs.tasks, 'g-fair', 'tâche')], missing: false });
  await addItem({ shoppingListId: fair.id }, asItem(await article({ label: 'Kakémono', quantity: 1, unitPrice: 89, url: 'https://www.example.com/kakemono', note: 'Avec le logo et l’adresse du site.' }, 'Papeterie', 'En ligne')));
  await addItem({ shoppingListId: fair.id }, asItem(await article({ label: 'Cartes de visite', quantity: 500, unitPrice: 0.06 }, 'Papeterie', 'En ligne')));
  await addItem({ shoppingListId: fair.id }, asItem(await article({ label: 'Bonbons pour le stand', quantity: 2, unit: 'sachets', unitPrice: 4.5 }, 'Épicerie', 'Carrefour')));

  // Done four weeks ago: the office supplies, bought and paid with a movement of the treasury of their total.
  const supplyProducts = await prisma.shoppingProduct.findMany({ where: { id: { in: supplyIds } }, select: { id: true, unitPrice: true } });
  const done = await createShoppingList({ label: 'Fournitures de bureau', taskIds: [], missing: false });
  await addProducts(
    { shoppingListId: done.id },
    supplyProducts.map(({ id }) => id),
  );
  await wantUsual(done.id);
  for (const item of await prisma.shoppingItem.findMany({ where: { shoppingListId: done.id } })) await setItemPurchased(item.id, true);
  await setShoppingListClosed(done.id, true);
  const account = await prisma.treasuryAccount.findFirst({ where: { label: 'Compte courant pro' } });
  if (account) {
    const entry = await createEntry({
      accountId: account.id,
      status: 'ACTUAL',
      date: addDays(today, -27),
      ...EMPTY_ENTRY,
      label: 'Bureau Vallée : fournitures de bureau',
      amount: -itemsTotal(supplyProducts.map((product) => ({ quantity: usual.get(product.id) ?? 0, unitPrice: Number(product.unitPrice ?? 0) }))),
      categoryIds: (await treasuryCategoryIds())('Matériel'),
      methodId: (await prisma.treasuryPaymentMethod.findFirst({ where: { label: 'Carte' } }))?.id ?? null,
    });
    await paidOrder(done.id, entry.id, (await prisma.shoppingStore.findFirst({ where: { label: 'En ligne' } }))?.id ?? null);
  }

  // An empty list, not attached yet.
  await createShoppingList({ label: 'Goûter du vendredi', taskIds: [], missing: false });
}
