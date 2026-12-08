import { addDays, type ShoppingItemInput } from '@ordo/shared';
import { prisma } from '../../src/db';
import {
  addItem,
  addProducts,
  attachListEntry,
  createBaseList,
  createCategory,
  createList,
  createProduct,
  shoppingStorages,
  shoppingStores,
  setItemPurchased,
  setListClosed,
} from '../../src/services/shopping/shopping';
import { createEntry } from '../../src/services/treasury/treasury';
import { EMPTY_ARTICLE, EMPTY_ENTRY, treasuryCategoryIds, withUnitId } from './factories';
import { idOf, type Refs } from './load-workspace';
import { itemsTotal } from './scenario';
import { BY_POSITION } from '../../src/services/core/ordering';

/** Fields of a product or an item, from its label. */
/** An item of the fixtures: its unit by its label (`withUnitId`). */
type Article = Partial<Omit<ShoppingItemInput, 'unitId'>> & { label: string; unit?: string | null };

/**
 * Shopping of the agency: stores, storage modes, categories (with sub-categories, some tied to references),
 * references with their products (missing ones, perishable ones with a storage mode and a date, prices, people they are
 * for), and lists: the week's, made from the missing products and partly bought; the material of the trade fair,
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

  // --- Base lists and categories ----------------------------------------------------------------------
  const kitchen = await createBaseList('Cuisine du bureau');
  const supplies = await createBaseList('Fournitures');
  const upkeep = await createBaseList('Entretien');
  const categories = new Map<string, string>();
  const category = async (label: string, color: string | null, baseListIds: string[], parent?: string) => {
    categories.set(label, (await createCategory({ label, color, parentId: parent ? (categories.get(parent) ?? null) : null, baseListIds })).id);
  };
  await category('Alimentation', '#40c057', [kitchen.id]);
  await category('Boissons', '#15aabf', [kitchen.id], 'Alimentation');
  await category('Produits frais', '#82c91e', [kitchen.id], 'Alimentation');
  await category('Épicerie', '#fab005', [kitchen.id], 'Alimentation');
  await category('Papeterie', '#fd7e14', [supplies.id]);
  await category('Informatique', '#7950f2', [supplies.id]);
  await category('Ménage', '#e64980', [upkeep.id]);

  const [ines, camille] = [idOf(refs.people, 'ines', 'personne'), idOf(refs.people, 'camille', 'personne')];
  const article = async ({ label, ...changes }: Article, categoryLabel: string, storeLabel: string | null): Promise<ShoppingItemInput> =>
    withUnitId({
      label,
      categoryId: categories.get(categoryLabel) ?? null,
      storeId: storeLabel ? (stores.get(storeLabel) ?? null) : null,
      ...EMPTY_ARTICLE,
      ...changes,
    });
  const perishable = (storage: string, days: number) => ({ perishable: true, storageId: storages.get(storage) ?? null, expiresAt: addDays(today, days) });

  // --- Products of the base lists ---------------------------------------------------------------------
  const products: [string, Article, string, string | null, boolean][] = [
    [kitchen.id, { label: 'Café en grains', quantity: 1, unit: 'kg', unitPrice: 18.9 }, 'Boissons', 'Biocoop', true],
    [kitchen.id, { label: 'Thé vert', quantity: 2, unit: 'boîtes', unitPrice: 6.5, memberIds: [camille] }, 'Boissons', 'Biocoop', false],
    [kitchen.id, { label: 'Lait d’avoine', quantity: 6, unit: 'L', unitPrice: 1.95, ...perishable('Placard', 60) }, 'Boissons', 'Carrefour', true],
    [kitchen.id, { label: 'Yaourts nature', quantity: 8, unitPrice: 0.45, ...perishable('Réfrigérateur', 4) }, 'Produits frais', 'Carrefour', false],
    [kitchen.id, { label: 'Beurre doux', quantity: 1, unit: 'plaquette', unitPrice: 2.8, ...perishable('Réfrigérateur', -2) }, 'Produits frais', 'Biocoop', false],
    [kitchen.id, { label: 'Pain de mie', quantity: 1, unitPrice: 2.2, ...perishable('Congélateur', 30) }, 'Épicerie', 'Carrefour', false],
    [kitchen.id, { label: 'Biscuits', quantity: 3, unit: 'paquets', unitPrice: 2.4, note: 'Sans huile de palme.' }, 'Épicerie', 'Biocoop', true],
    [supplies.id, { label: 'Ramettes A4', quantity: 5, unit: 'ramettes', unitPrice: 5.9 }, 'Papeterie', 'Bureau Vallée', true],
    [supplies.id, { label: 'Post-it', quantity: 4, unit: 'blocs', unitPrice: 3.2, memberIds: [ines] }, 'Papeterie', 'Bureau Vallée', false],
    [supplies.id, { label: 'Cartouches d’encre', quantity: 2, unitPrice: 24.9, url: 'https://www.example.com/cartouches' }, 'Informatique', 'En ligne', true],
    [supplies.id, { label: 'Câble USB-C', quantity: 2, unitPrice: 12, relationIds: [idOf(refs.relations, 'julien', 'relation')] }, 'Informatique', 'En ligne', false],
    [upkeep.id, { label: 'Liquide vaisselle', quantity: 1, unitPrice: 2.9 }, 'Ménage', 'Biocoop', true],
    [upkeep.id, { label: 'Éponges', quantity: 1, unit: 'lot', unitPrice: 3.5 }, 'Ménage', 'Carrefour', false],
    [upkeep.id, { label: 'Sacs poubelle', quantity: 1, unit: 'rouleau', unitPrice: 4.2 }, 'Ménage', 'Carrefour', true],
  ];
  for (const [baseListId, item, categoryLabel, storeLabel, missing] of products) {
    await createProduct({ ...(await article(item, categoryLabel, storeLabel)), baseListId, missing });
  }

  // --- Lists ----------------------------------------------------------------------------------------
  // The week's: the missing products of two references, a few of them bought.
  const week = await createList({ label: 'Courses de la semaine', taskIds: [], baseListIds: [kitchen.id, upkeep.id] });
  for (const item of (await prisma.shoppingItem.findMany({ where: { listId: week.id }, orderBy: BY_POSITION })).slice(0, 2)) await setItemPurchased(item.id, true);

  // The trade fair's, attached to the task that prepares the stand.
  const fair = await createList({ label: 'Matériel du salon', taskIds: [idOf(refs.tasks, 'g-fair', 'tâche')], baseListIds: [] });
  await addItem(fair.id, await article({ label: 'Kakémono', quantity: 1, unitPrice: 89, url: 'https://www.example.com/kakemono', note: 'Avec le logo et l’adresse du site.' }, 'Papeterie', 'En ligne'));
  await addItem(fair.id, await article({ label: 'Cartes de visite', quantity: 500, unitPrice: 0.06 }, 'Papeterie', 'En ligne'));
  await addItem(fair.id, await article({ label: 'Bonbons pour le stand', quantity: 2, unit: 'sachets', unitPrice: 4.5 }, 'Épicerie', 'Carrefour'));

  // Done four weeks ago: the office supplies, bought and paid with a movement of the treasury of their total.
  const supplyProducts = await prisma.shoppingProduct.findMany({ where: { baseListId: supplies.id }, select: { id: true, quantity: true, unitPrice: true } });
  const done = await createList({ label: 'Fournitures de bureau', taskIds: [], baseListIds: [] });
  await addProducts(
    done.id,
    supplyProducts.map(({ id }) => id),
  );
  for (const item of await prisma.shoppingItem.findMany({ where: { listId: done.id } })) await setItemPurchased(item.id, true);
  await setListClosed(done.id, true);
  const account = await prisma.treasuryAccount.findFirst({ where: { label: 'Compte courant pro' } });
  if (account) {
    const entry = await createEntry({
      accountId: account.id,
      status: 'ACTUAL',
      date: addDays(today, -27),
      ...EMPTY_ENTRY,
      label: 'Bureau Vallée : fournitures de bureau',
      amount: -itemsTotal(supplyProducts.map((product) => ({ quantity: Number(product.quantity ?? 0), unitPrice: Number(product.unitPrice ?? 0) }))),
      categoryIds: (await treasuryCategoryIds())('Matériel'),
      methodId: (await prisma.treasuryPaymentMethod.findFirst({ where: { label: 'Carte' } }))?.id ?? null,
    });
    await attachListEntry(done.id, entry.id);
  }

  // An empty list, not attached yet.
  await createList({ label: 'Goûter du vendredi', taskIds: [], baseListIds: [] });
}
