import { addDays, emptyTableFilter } from '@ordo/shared';
import { prisma } from '../../src/db';
import { subscribe, createCalendar } from '../../src/services/calendar/calendars';
import { saveDefaultScheduleKind, saveScheduleType, subscribeScheduleKind } from '../../src/services/calendar/work-schedules';
import { BY_POSITION } from '../../src/services/core/ordering';
import { createChart, createDashboard } from '../../src/services/dashboards/dashboards';
import { addFiles, addLink, createFolder } from '../../src/services/library/library';
import { createCategory as createRoutineCategory } from '../../src/services/routines/routines';
import { addItem, attachListEntry, createBaseList, createCategory as createShoppingCategory, createList, createProduct, setItemPurchased, setListClosed, shoppingStorages, shoppingStores } from '../../src/services/shopping/shopping';
import { createView } from '../../src/services/tasks/task-views';
import { setWorkspaceNotifications } from '../../src/services/workspaces/workspaces';
import { calendarCategory, chart, EMPTY_ARTICLE } from './factories';
import { emptyRefs, idOf, loadTreasury, loadTreasurySettings, loadWorkspace, settleWorkspace, type Refs } from './load-workspace';
import { pdfFile } from './mail';
import type { DemoPerso } from './scenario';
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
 * Shopping of the household: stores, storage modes, references and their products, and lists: this Saturday's, made
 * from the missing products; the party's, attached to its task; last Saturday's, bought and attached to its payment.
 * @param {Refs} refs References.
 * @param {Map<string, string>} entries Movements of the story by key.
 * @param {string} today Today.
 * @returns {Promise<void>}
 */
async function seedShopping(refs: Refs, entries: Map<string, string>, today: string): Promise<void> {
  const market = (await shoppingStores.create({ label: 'Marché', color: '#40c057' })).id;
  const supermarket = (await shoppingStores.create({ label: 'Supermarché', color: '#228be6' })).id;
  const pharmacy = (await shoppingStores.create({ label: 'Pharmacie', color: '#fa5252' })).id;
  const fridge = (await shoppingStorages.create({ label: 'Réfrigérateur', color: '#15aabf' })).id;
  const freezer = (await shoppingStorages.create({ label: 'Congélateur', color: '#4c6ef5' })).id;
  const usual = await createBaseList('Courses habituelles');
  const medicine = await createBaseList('Pharmacie');
  /**
   * Creates a category of shopping tied to references.
   * @param {string} label Label.
   * @param {string} color Color.
   * @param {string[]} baseListIds References.
   * @returns {Promise<string>} Category id.
   */
  const shopCategory = async (label: string, color: string, baseListIds: string[]) => (await createShoppingCategory({ label, color, parentId: null, baseListIds })).id;
  const fresh = await shopCategory('Frais', '#82c91e', [usual.id]);
  const grocery = await shopCategory('Épicerie', '#fab005', [usual.id]);
  const care = await shopCategory('Soins', '#fa5252', [medicine.id]);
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
  for (const [baseListId, item, missing] of [
    [usual.id, article('Fruits de saison', fresh, market, { quantity: 2, unit: 'kg', unitPrice: 3.5 }), true],
    [usual.id, article('Lait', fresh, supermarket, { quantity: 6, unit: 'L', unitPrice: 1.1, perishable: true, storageId: fridge, expiresAt: addDays(today, 6) }), true],
    [usual.id, article('Poisson pané', fresh, supermarket, { quantity: 1, unitPrice: 4.2, perishable: true, storageId: freezer, expiresAt: addDays(today, 90), memberIds: [tom] }), false],
    [usual.id, article('Pâtes', grocery, supermarket, { quantity: 3, unit: 'paquets', unitPrice: 1.3 }), true],
    [usual.id, article('Céréales', grocery, supermarket, { quantity: 2, unitPrice: 3.9, memberIds: [lea, tom] }), false],
    [medicine.id, article('Paracétamol', care, pharmacy, { quantity: 1, unit: 'boîte', unitPrice: 2.2 }), true],
    [medicine.id, article('Pansements', care, pharmacy, { quantity: 1, unitPrice: 3.5 }), false],
  ] as const) {
    await createProduct({ ...item, baseListId, missing });
  }
  const saturday = await createList({ label: 'Courses du samedi', taskIds: [], baseListIds: [usual.id, medicine.id] });
  for (const item of (await prisma.shoppingItem.findMany({ where: { listId: saturday.id }, orderBy: BY_POSITION })).slice(0, 2)) await setItemPurchased(item.id, true);
  const party = await createList({ label: 'Anniversaire de Tom', taskIds: [idOf(refs.tasks, 'party', 'tâche')], baseListIds: [] });
  await addItem(party.id, article('Gâteau', grocery, supermarket, { quantity: 1, unitPrice: 18, note: 'Au chocolat, sans noix.' }));
  await addItem(party.id, article('Bougies', grocery, supermarket, { quantity: 1, unitPrice: 2.5 }));
  // Last Saturday's: its items bought, the list closed and attached to the movement of the same amount.
  const last = await createList({ label: 'Courses de samedi dernier', taskIds: [], baseListIds: [] });
  for (const item of LAST_GROCERIES) await addItem(last.id, article(item.label, ['Pâtes'].includes(item.label) ? grocery : fresh, item.label === 'Lait' ? supermarket : market, { quantity: item.quantity, unit: item.unit, unitPrice: item.unitPrice }));
  for (const item of await prisma.shoppingItem.findMany({ where: { listId: last.id } })) await setItemPurchased(item.id, true);
  await setListClosed(last.id, true);
  await attachListEntry(last.id, idOf(entries, 'last-groceries', 'mouvement'));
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
  await seedShopping(refs, entries, today);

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
