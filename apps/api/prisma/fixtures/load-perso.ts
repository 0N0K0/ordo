import { addDays, emptyTableFilter } from '@ordo/shared';
import { prisma } from '../../src/db';
import { subscribe, createCalendar } from '../../src/services/calendar/calendars';
import { saveDefaultScheduleKind, saveScheduleType, subscribeScheduleKind } from '../../src/services/calendar/work-schedules';
import { BY_POSITION } from '../../src/services/core/ordering';
import { createChart, createDashboard } from '../../src/services/dashboards/dashboards';
import { addFiles, addLink, createFolder } from '../../src/services/library/library';
import { createCategory as createRoutineCategory } from '../../src/services/routines/routines';
import { addItem, createCategory as createShoppingCategory, createShoppingList, createProduct, setItemPurchased, setShoppingListClosed, shoppingStorages, shoppingStores } from '../../src/services/shopping/shopping';
import { addListItem, addListProducts, checklist, createList, setChecklistItemsChecked, setListLinks, listCategories } from '../../src/services/shopping/lists';
import { addToStock, createLocation, moveStock, recordCount, setProductStock, useList } from '../../src/services/shopping/stock';
import { createView } from '../../src/services/tasks/task-views';
import { setWorkspaceNotifications } from '../../src/services/workspaces/workspaces';
import { asItem, calendarCategory, chart, EMPTY_ARTICLE, withUnitId } from './factories';
import { attachEntry } from '../../src/services/shopping/entry-links';
import { emptyRefs, idOf, loadTreasury, loadTreasurySettings, loadWorkspace, settleWorkspace, type Refs } from './load-workspace';
import { pdfFile } from './mail';
import { parisAt, weekDay, type DemoPerso } from './scenario';
import { LAST_GROCERIES } from './scenario-perso';

/** What the personal workspace offers to the professional one. */
export interface SeededPersonal {
  /** Kind of the childcare schedules (the professional workspace subscribes to it). */
  childcareTypeId: string;
  /** Family calendar (the professional workspace subscribes to it). */
  familyCalendarId: string;
}

/**
 * Calendar of the family and its categories, kinds of schedules (the default one renamed, the childcare one), and the
 * categories of the routines.
 * @param {Refs} refs References (filled).
 * @returns {Promise<void>}
 */
async function seedAgenda(refs: Refs): Promise<void> {
  refs.calendars.set('family', (await createCalendar({ label: 'Famille', color: '#e64980' })).id);
  refs.calendarCategories.set('kids', await calendarCategory('Enfants', '#7950f2'));
  refs.calendarCategories.set('health', await calendarCategory('Santé', '#fa5252'));
  refs.calendarCategories.set('leisure', await calendarCategory('Loisirs', '#40c057'));
  await saveDefaultScheduleKind({ label: 'Disponibilités', color: '#40c057', dayDisplay: 'SLOT_BACKGROUND', dayBar: true, monthDisplay: 'BACKGROUND' });
  refs.scheduleKinds.set('childcare', (await saveScheduleType(null, { label: 'Garde des enfants', color: '#7950f2', dayDisplay: 'DAY_BACKGROUND', dayBar: true, monthDisplay: 'BORDER' })).id);
  for (const [key, label, color] of [
    ['home', 'Maison', '#fd7e14'],
    ['kids', 'Enfants', '#7950f2'],
    ['health', 'Santé', '#fa5252'],
  ] as const) {
    refs.routineCategories.set(key, (await createRoutineCategory({ label, color, parentId: null })).id);
  }
}

/**
 * Shopping of the household: stores, storage modes, the products (two occasional ones, a stock threshold) and the lists that group them, and lists: this Saturday's, made
 * from the missing products; the party's, attached to its task; last Saturday's, bought and attached to its payment.
 * @param {Refs} refs References.
 * @param {Map<string, string>} entries Movements of the story by key.
 * @param {string} today Today.
 * @returns {Promise<Map<string, { id: string, categoryId: string, unitId: string | null }>>} Products by label.
 */
async function seedShopping(refs: Refs, entries: Map<string, string>, today: string): Promise<Map<string, { id: string; categoryId: string; unitId: string | null }>> {
  const market = (await shoppingStores.create({ label: 'Marché', color: '#40c057' })).id;
  const supermarket = (await shoppingStores.create({ label: 'Supermarché', color: '#228be6' })).id;
  const pharmacy = (await shoppingStores.create({ label: 'Pharmacie', color: '#fa5252' })).id;
  const fridge = (await shoppingStorages.create({ label: 'Réfrigérateur', color: '#15aabf' })).id;
  const freezer = (await shoppingStorages.create({ label: 'Congélateur', color: '#4c6ef5' })).id;
  const [usual, medicine] = ['Courses habituelles', 'Pharmacie'];
  /**
   * Creates a category of shopping, at the top level.
   * @param {string} label Label.
   * @param {string} color Color.
   * @returns {Promise<string>} Category id.
   */
  const shopCategory = async (label: string, color: string) => (await createShoppingCategory({ label, color, parentId: null })).id;
  const fresh = await shopCategory('Frais', '#82c91e');
  const grocery = await shopCategory('Épicerie', '#fab005');
  const care = await shopCategory('Soins', '#fa5252');
  /**
   * Fields of a product or an item.
   * @param {string} label Label.
   * @param {string} categoryId Category.
   * @param {string} storeId Store.
   * @param {Record<string, unknown>} [changes] Other fields. Optional.
   * @returns {object} Fields.
   */
  const article = (label: string, categoryId: string, storeId: string, changes: Record<string, unknown> = {}) => ({ label, categoryId, storeId, ...EMPTY_ARTICLE, ...changes });
  const [lea, tom] = [idOf(refs.people, 'lea', 'personne'), idOf(refs.people, 'tom', 'personne')];
  const products = new Map<string, { id: string; categoryId: string; unitId: string | null }>();
  const grouped = new Map<string, string[]>();
  for (const [list, item, missing] of [
    [usual, article('Fruits de saison', fresh, market, { quantity: 2, unit: 'kg', unitPrice: 3.5 }), true],
    [usual, article('Lait', fresh, supermarket, { quantity: 6, unit: 'L', unitPrice: 1.1, perishable: true, storageId: fridge, expiresAt: addDays(today, 6) }), true],
    [usual, article('Poisson pané', fresh, supermarket, { quantity: 1, unitPrice: 4.2, perishable: true, storageId: freezer, expiresAt: addDays(today, 90), memberIds: [tom] }), false],
    [usual, article('Pâtes', grocery, supermarket, { quantity: 3, unit: 'paquets', unitPrice: 1.3 }), true],
    [usual, article('Céréales', grocery, supermarket, { quantity: 2, unitPrice: 3.9, memberIds: [lea, tom] }), false],
    [medicine, article('Paracétamol', care, pharmacy, { quantity: 1, unit: 'boîte', unitPrice: 2.2 }), true],
    [medicine, article('Pansements', care, pharmacy, { quantity: 1, unitPrice: 3.5 }), false],
    // The ingredients of the crêpes, in the cupboard and the fridge.
    [usual, article('Farine', grocery, supermarket, { quantity: 1, unit: 'kg', unitPrice: 1.2 }), false],
    [usual, article('Sucre', grocery, supermarket, { quantity: 1, unit: 'kg', unitPrice: 1.5 }), false],
    [usual, article('Œufs', fresh, market, { quantity: 12, unitPrice: 0.35, perishable: true, storageId: fridge, expiresAt: addDays(today, 12) }), false],
  ] as const) {
    // Flour and sugar are bought when a recipe asks for them; the milk is missing under 2 L.
    const renewal = ['Farine', 'Sucre'].includes(item.label) ? 'OCCASIONAL' : 'REGULAR';
    const product = await createProduct({ ...(await withUnitId(item)), renewal, missing, stockThreshold: item.label === 'Lait' ? 2 : null });
    products.set(product.label, { id: product.id, categoryId: item.categoryId, unitId: product.unitId });
    grouped.set(list, [...(grouped.get(list) ?? []), product.id]);
  }
  for (const [label, ids] of grouped) {
    const list = await createList({ label, note: null, projectId: null, categoryIds: [] });
    await addListProducts(list.id, ids);
  }
  const saturday = await createShoppingList({ label: 'Courses du samedi', taskIds: [], missing: true });
  for (const item of (await prisma.shoppingItem.findMany({ where: { shoppingListId: saturday.id }, orderBy: BY_POSITION })).slice(0, 2)) await setItemPurchased(item.id, true);
  const party = await createShoppingList({ label: 'Anniversaire de Tom', taskIds: [idOf(refs.tasks, 'party', 'tâche')], missing: false });
  await addItem({ shoppingListId: party.id }, asItem(await withUnitId(article('Gâteau', grocery, supermarket, { quantity: 1, unitPrice: 18, note: 'Au chocolat, sans noix.' }))));
  await addItem({ shoppingListId: party.id }, asItem(await withUnitId(article('Bougies', grocery, supermarket, { quantity: 1, unitPrice: 2.5 }))));
  // Last Saturday's: its items bought, the list closed and attached to the movement of the same amount.
  const last = await createShoppingList({ label: 'Courses de samedi dernier', taskIds: [], missing: false });
  for (const item of LAST_GROCERIES) await addItem({ shoppingListId: last.id }, asItem(await withUnitId(article(item.label, ['Pâtes'].includes(item.label) ? grocery : fresh, item.label === 'Lait' ? supermarket : market, { quantity: item.quantity, unit: item.unit, unitPrice: item.unitPrice }))));
  for (const item of await prisma.shoppingItem.findMany({ where: { shoppingListId: last.id } })) await setItemPurchased(item.id, true);
  await setShoppingListClosed(last.id, true);
  // Bought in a store, paid on the spot: the list itself is paid by the entry.
  await attachEntry({ shoppingListId: last.id }, idOf(entries, 'last-groceries', 'mouvement'));
  return products;
}

/**
 * Lists and stock of the household, their days told by the story (never after now): a recipe of crêpes made of the
 * products, used once last Sunday; the suitcase for the Ardèche, the list of the task « Préparer les valises », its
 * checklist begun; the kitchen's places (cupboard, fridge, freezer), its stock started three weeks ago (eggs that
 * expire in two days), the cupboard counted last Monday (pasta and flour short of what was expected), last Saturday's
 * milk and pasta put in.
 * @param {Refs} refs References.
 * @param {Map<string, { id: string, categoryId: string, unitId: string | null }>} products Products by label.
 * @param {string} today Today.
 * @param {Date} now Now.
 * @returns {Promise<void>}
 */
async function seedListsAndStock(refs: Refs, products: Map<string, { id: string; categoryId: string; unitId: string | null }>, today: string, now: Date): Promise<void> {
  const w = weekDay(today);
  /**
   * Runs a step of the stock, its movements (and inventory) dated as the story tells it.
   * @param {Date} at Instant of the step (now when later).
   * @param {() => Promise<unknown>} step Step.
   * @returns {Promise<void>}
   */
  const datedAt = async (at: Date, step: () => Promise<unknown>): Promise<void> => {
    const before = new Set((await prisma.stockMovement.findMany({ select: { id: true } })).map((move) => move.id));
    const counts = new Set((await prisma.stockCount.findMany({ select: { id: true } })).map((count) => count.id));
    await step();
    const date = at.getTime() > now.getTime() ? now : at;
    await prisma.stockMovement.updateMany({ where: { id: { notIn: [...before] } }, data: { date } });
    await prisma.stockCount.updateMany({ where: { id: { notIn: [...counts] } }, data: { date } });
  };

  // --- Places and stock -----------------------------------------------------------------------------------------
  const kitchen = (await createLocation({ label: 'Cuisine', color: '#fd7e14', parentId: null })).id;
  const [cupboard, fridge, freezer] = [
    (await createLocation({ label: 'Placard', color: '#fab005', parentId: kitchen })).id,
    (await createLocation({ label: 'Réfrigérateur', color: '#15aabf', parentId: kitchen })).id,
    (await createLocation({ label: 'Congélateur', color: '#4c6ef5', parentId: kitchen })).id,
  ];
  const stocked: [label: string, place: string, quantity: number, expiresAt: string | null][] = [
    ['Pâtes', cupboard, 2, null],
    ['Farine', cupboard, 1, null],
    ['Sucre', cupboard, 1, null],
    ['Céréales', cupboard, 1, null],
    ['Lait', fridge, 2, addDays(today, 20)],
    ['Œufs', fridge, 12, addDays(today, 2)],
    ['Poisson pané', freezer, 2, addDays(today, 60)],
  ];
  await datedAt(parisAt(w(-3, 6), 11), async () => {
    for (const [label, locationId, quantity, expiresAt] of stocked) {
      const { id } = idOf(products, label, 'produit');
      await setProductStock(id, { stockTracked: true, consumable: true, autoStock: false, stockLocationId: locationId });
      await addToStock({ productId: id, locationId, quantity, expiresAt });
    }
    // Occasional: never on the lists of the missing products.
    for (const [label, unit, locationId, quantity, expiresAt] of [
      ['Riz', 'kg', cupboard, 2, null],
      ['Petits pois', 'sachets', freezer, 2, addDays(today, 120)],
    ] as const) {
      const product = await createProduct(
        await withUnitId({ ...EMPTY_ARTICLE, label, categoryId: null, storeId: null, unit, perishable: expiresAt !== null, renewal: 'OCCASIONAL' as const, missing: false }),
        { stockTracked: true, stockLocationId: locationId },
      );
      await addToStock({ productId: product.id, locationId, quantity, expiresAt });
    }
  });
  // The cupboard counted: a packet of pasta and half the flour gone without being noted.
  await datedAt(parisAt(w(-1, 1), 20), () =>
    recordCount({
      locationId: cupboard,
      note: 'Inventaire du placard.',
      lines: [
        { productId: idOf(products, 'Pâtes', 'produit').id, locationId: cupboard, counted: 1 },
        { productId: idOf(products, 'Farine', 'produit').id, locationId: cupboard, counted: 0.5 },
        { productId: idOf(products, 'Sucre', 'produit').id, locationId: cupboard, counted: 1 },
        { productId: idOf(products, 'Céréales', 'produit').id, locationId: cupboard, counted: 1 },
      ],
    }),
  );
  // Last Saturday's groceries: the milk and the pasta put away.
  await datedAt(parisAt(w(-1, 6), 12), async () => {
    for (const [label, locationId, quantity, expiresAt] of [
      ['Lait', fridge, 6, addDays(today, 40)],
      ['Pâtes', cupboard, 3, null],
    ] as const) {
      await moveStock({ productId: idOf(products, label, 'produit').id, locationId, kind: 'PURCHASE', quantity, lotId: null, expiresAt, note: 'Courses de samedi dernier.' });
    }
  });

  // --- Lists -----------------------------------------------------------------------------------------------------
  const recipes = (await listCategories.create({ label: 'Recettes', color: '#fd7e14' })).id;
  const luggage = (await listCategories.create({ label: 'Bagages', color: '#fab005' })).id;
  const crepes = await createList({ label: 'Crêpes', note: 'Pour 4 personnes. Laisser reposer la pâte une heure.', projectId: null, categoryIds: [recipes] });
  for (const [label, quantity] of [
    ['Farine', 0.25],
    ['Œufs', 4],
    ['Lait', 0.5],
    ['Sucre', 0.05],
  ] as const) {
    const { id, categoryId, unitId } = idOf(products, label, 'produit');
    await addListItem(crepes.id, { productId: id, label, categoryId, quantity, unitId, note: null, consumable: true, perishable: false, storageId: null, memberIds: [], relationIds: [], optional: false });
  }
  // Made last Sunday: the ingredients taken from the stock.
  await datedAt(parisAt(w(-1, 7), 16), () => useList(crepes.id, 1));
  const suitcase = await createList({ label: 'Valise Ardèche', note: 'Une semaine au gîte.', projectId: idOf(refs.projects, 'ardeche', 'projet'), categoryIds: [luggage] });
  for (const [label, quantity] of [
    ['Maillots de bain', 3],
    ['Crème solaire', 1],
    ['Chaussures de marche', 3],
    ['Cartes d’identité', 3],
    ['Chargeurs', 2],
    ['Trousse à pharmacie', 1],
  ] as const) {
    await addListItem(suitcase.id, { productId: null, label, categoryId: null, quantity, unitId: null, note: null, consumable: false, perishable: false, storageId: null, memberIds: [], relationIds: [], optional: false });
  }
  const taskId = idOf(refs.tasks, 'bags', 'tâche');
  await setListLinks({ taskId }, [{ listId: suitcase.id, multiplier: 1 }]);
  const made = await checklist({ taskId });
  if (made) {
    const items = await prisma.checklistItem.findMany({ where: { checklistId: made.id }, orderBy: BY_POSITION });
    await setChecklistItemsChecked(items.slice(0, 2).map((item) => item.id), true);
  }
}

/**
 * The personal workspace of the story (the current one, purged), through the services: the household, its projects
 * and tasks, calendar (the agency's calendar and working hours subscribed to), schedules, routines and their ticks,
 * treasury, shopping, library, a dashboard, alarms, a task view and its notifications.
 * @param {DemoPerso} perso Story of the workspace.
 * @param {object} context Context.
 * @param {string} context.workspaceId Workspace.
 * @param {string} context.proWorkspaceId Professional workspace (its working hours are subscribed to).
 * @param {string} context.proCalendarId Calendar of the agency (subscribed to).
 * @param {{ id: string, username: string } | null} context.user App user.
 * @param {string} context.today Today.
 * @param {Date} context.now Now.
 * @returns {Promise<SeededPersonal>} Kind and calendar offered to the professional workspace.
 */
export async function loadPerso(
  perso: DemoPerso,
  { workspaceId, proWorkspaceId, proCalendarId, user, today, now }: { workspaceId: string; proWorkspaceId: string; proCalendarId: string; user: { id: string; username: string } | null; today: string; now: Date },
): Promise<SeededPersonal> {
  const refs = emptyRefs();
  await loadWorkspace(perso, refs, { user, today, now, beforeProjects: () => seedAgenda(refs) });
  await subscribe(proCalendarId);
  await subscribeScheduleKind(proWorkspaceId, null);
  const entries = await loadTreasury(perso, refs, await loadTreasurySettings(perso), today);
  await seedListsAndStock(refs, await seedShopping(refs, entries, today), today, now);

  // --- Library ---------------------------------------------------------------------------------------------
  const health = await createFolder('Santé', null);
  const taxes = await createFolder('Impôts', null);
  const house = await createFolder('Logement', null);
  await addFiles(health.id, [pdfFile('Carnet de vaccination de Tom.pdf', 'Carnet de vaccination'), pdfFile('Attestation mutuelle.pdf', 'Attestation mutuelle')]);
  await addFiles(taxes.id, [pdfFile('Avis d’imposition.pdf', 'Avis d imposition')]);
  await addLink(taxes.id, { title: 'Espace particulier impots.gouv', url: 'https://www.impots.gouv.fr', note: null });
  await addFiles(house.id, [pdfFile('Bail.pdf', 'Bail'), pdfFile('Quittance de loyer.pdf', 'Quittance de loyer'), pdfFile('Devis du plombier.pdf', 'Devis du plombier')]);

  // --- Dashboard of the household ------------------------------------------------------------------------------
  const board = await createDashboard('Foyer', null);
  for (const item of [
    { label: 'Dépenses par catégorie', wide: false, config: chart({ source: 'treasury', type: 'donut', dimension: 'category', period: 'past:91', measure: 'expense', treasury: { direction: 'out' } }) },
    { label: 'Solde du compte joint', wide: true, config: chart({ source: 'treasury', type: 'line', dimension: 'date', bucket: 'week', period: 'past:91', measure: 'balance' }) },
    { label: 'Tâches par projet', wide: false, config: chart({ type: 'stackedBar', dimension: 'project', series: 'state' }) },
  ]) {
    await createChart(board.id, item);
  }

  // --- Views and notifications -----------------------------------------------------------------------------
  if (refs.me) {
    await createView({
      kind: 'TABLE',
      tableKey: 'tasks',
      label: 'Mes tâches',
      config: { filter: { ...emptyTableFilter(), children: [{ type: 'condition', id: 'mine', field: 'assignees', operator: 'anyOf', value: [refs.me] }] }, groupBy: 'project' },
    });
  }
  await createView({ kind: 'TABLE', tableKey: 'tasks', label: 'Par étiquette', config: { filter: emptyTableFilter(), groupBy: 'tags' } });
  await setWorkspaceNotifications(workspaceId, []);
  await settleWorkspace(perso, refs, today);
  return { childcareTypeId: idOf(refs.scheduleKinds, 'childcare', 'type de créneau'), familyCalendarId: idOf(refs.calendars, 'family', 'calendrier') };
}
