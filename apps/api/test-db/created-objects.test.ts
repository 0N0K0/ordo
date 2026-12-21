import { beforeEach, describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { defaultChartConfig, EMPTY_MAIL_SEARCH } from '@ordo/shared';
import { createAccount } from '../src/services/treasury/treasury';
import { createCategory } from '../src/services/categories/categories';
import { createDocument, defaultFields } from '../src/services/accounting/accounting-documents';
import { createClient } from '../src/services/projects/clients';
import { createProduct, createShoppingList, setItemPurchased } from '../src/services/shopping/shopping';
import { addToStock } from '../src/services/shopping/stock';
import { prisma } from '../src/db';
import { createEntry, EMPTY_ARTICLE, EMPTY_ENTRY, parisAt, projectFactory, routineFactory, rule, taskFactory } from '../prisma/fixtures/factories';
import { schema } from '../src/graphql/schema';
import type { Context } from '../src/graphql/context';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { execute, parse } from '../test/schema-graphql';
import { freezeAt, freshWorkspace } from './database';

// A mutation that creates or changes an item gives it back as saved, with the fields the request asks for, never its id
// alone nor `true` (`docs/business-rules/cross-cutting/errors.md`, `reloaded`).

/** An item given back by a mutation: its id and the fields asked for. */
type Item = { id: string } & Record<string, unknown>;

let workspace: WorkspaceScope;

/** A signed-in request of the workspace (the session is only checked to be there). */
const context = { req: {} as Request, res: {} as Response, session: {} as Context['session'], enteredWorkspace: null } satisfies Context;

/**
 * Runs a GraphQL request in the workspace of the test, refused on any error.
 * @param {string} source Request.
 * @param {Record<string, unknown>} [variables] Its variables. Optional.
 * @returns {Promise<Record<string, Item>>} Its data: each mutation's item.
 */
async function request(source: string, variables: Record<string, unknown> = {}): Promise<Record<string, Item>> {
  const result = await runInWorkspace(workspace, async () => execute({ schema, document: parse(source), variableValues: variables, contextValue: context }));
  expect(result.errors).toBeUndefined();
  return result.data as Record<string, Item>;
}

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

describe('mutations de création', () => {
  it('give the item created as saved: an account, a dashboard and its charts (copied, moved), a search folder', async () => {
    const { createTreasuryAccount: account } = await request(
      'mutation ($input: TreasuryAccountInput!) { createTreasuryAccount(input: $input) { id label openingBalance } }',
      { input: { label: 'Banque', openingBalance: 12.5, openingDate: '2026-01-01' } },
    );
    expect(account).toMatchObject({ label: 'Banque', openingBalance: 12.5 });

    const { createDashboard: dashboard } = await request('mutation { createDashboard(label: "Suivi", section: GENERAL) { id label section } }');
    expect(dashboard).toMatchObject({ label: 'Suivi', section: 'GENERAL' });
    const { createDashboardChart: chart } = await request(
      'mutation ($dashboardId: ID!, $input: DashboardChartInput!) { createDashboardChart(dashboardId: $dashboardId, input: $input) { id dashboardId label } }',
      { dashboardId: dashboard.id, input: { label: 'Tâches', config: defaultChartConfig('tasks'), wide: false } },
    );
    expect(chart).toMatchObject({ dashboardId: dashboard.id, label: 'Tâches' });
    const { duplicateDashboardChart: copy } = await request('mutation ($id: ID!) { duplicateDashboardChart(id: $id) { id dashboardId label } }', { id: chart.id });
    expect(copy).toMatchObject({ dashboardId: dashboard.id, label: 'Tâches' });
    expect(copy.id).not.toBe(chart.id);
    const { createDashboard: other } = await request('mutation { createDashboard(label: "Autre", section: GENERAL) { id } }');
    const { transferDashboardChart: target } = await request('mutation ($id: ID!, $dashboardId: ID) { transferDashboardChart(id: $id, dashboardId: $dashboardId) { id label charts { id } } }', {
      id: copy.id,
      dashboardId: other.id,
    });
    expect(target).toEqual({ id: other.id, label: 'Autre', charts: [{ id: copy.id }] });

    const { createMailSearch: search } = await request('mutation ($input: MailSearchInput!) { createMailSearch(input: $input) { id label } }', {
      input: { ...EMPTY_MAIL_SEARCH, label: 'Chantier' },
    });
    expect(search).toMatchObject({ label: 'Chantier' });
  });

  it('give the item each one is about, not another: a member turned into a relation and back (the same contributor), a forecast realized into an entry (that entry), a context, a budget', async () => {
    const { addTreasuryMember: paul } = await request('mutation { addTreasuryMember(name: "Paul") { id name } }');
    const { turnTreasuryMemberIntoRelation: relation } = await request('mutation ($id: ID!) { turnTreasuryMemberIntoRelation(contributorId: $id) { id name contributorId } }', { id: paul.id });
    expect(relation).toMatchObject({ name: 'Paul', contributorId: paul.id });
    const { turnTreasuryRelationIntoMember: member } = await request('mutation ($id: ID!) { turnTreasuryRelationIntoMember(id: $id) { id name } }', { id: relation.id });
    expect(member).toEqual({ id: paul.id, name: 'Paul' });

    const { card, forecast, categoryId } = await runInWorkspace(workspace, async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const entry = { ...EMPTY_ENTRY, accountId, categoryIds: [], methodId: null };
      return {
        card: await createEntry({ ...entry, status: 'ACTUAL', date: '2026-11-30', label: 'Prélèvement carte', amount: -1000 }),
        forecast: await createEntry({ ...entry, status: 'FORECAST', date: '2026-11-05', label: 'Loyer', amount: -800 }),
        categoryId: (await createCategory({ label: 'Loyer', parentId: null, forTreasury: true })).id,
      };
    });
    const { realizeTreasuryForecast: into } = await request(
      'mutation ($id: ID!, $intoEntryId: ID) { realizeTreasuryForecast(id: $id, occurrence: "2026-11-05", date: "2026-11-05", amount: -800, intoEntryId: $intoEntryId) { id status label } }',
      { id: forecast.id, intoEntryId: card.id },
    );
    expect(into).toEqual({ id: card.id, status: 'ACTUAL', label: 'Prélèvement carte' });

    const { saveTreasuryContext: context } = await request('mutation { saveTreasuryContext(input: { label: "Vacances", color: "#fab005" }) { id label color } }');
    expect(context).toMatchObject({ label: 'Vacances', color: '#fab005' });
    const { createTreasuryBudget: budget } = await request('mutation ($input: TreasuryBudgetInput!) { createTreasuryBudget(input: $input) { id month amount contextId } }', {
      input: { month: '2026-11', categoryIds: [categoryId], amount: -300, contextId: context.id },
    });
    expect(budget).toMatchObject({ month: '2026-11', amount: -300, contextId: context.id });
  });

  it('give a list, its item changed and its copy; a place and a zone as `places` gives them; an account changed', async () => {
    const { createList: list } = await request('mutation { createList(input: { label: "Valise", categoryIds: [] }) { id label } }');
    expect(list).toMatchObject({ label: 'Valise' });
    const { addListItem: item } = await request('mutation ($listId: ID!) { addListItem(listId: $listId, input: { label: "Pull" }) { id label } }', { listId: list.id });
    expect(item).toMatchObject({ label: 'Pull' });
    const { updateListItem: changed } = await request('mutation ($id: ID!) { updateListItem(id: $id, input: { label: "Pull chaud" }) { id label } }', { id: item.id });
    expect(changed).toEqual({ id: item.id, label: 'Pull chaud' });
    const { duplicateList: copy } = await request('mutation ($id: ID!) { duplicateList(id: $id) { id } }', { id: list.id });
    expect(copy.id).not.toBe(list.id);

    const { savePlace: home } = await request('mutation { savePlace(input: { label: "Maison", address: "1 rue de Paris", lat: 48.85, lon: 2.35 }) { id label path } }');
    expect(home).toMatchObject({ label: 'Maison', path: 'Maison' });
    const { savePlace: kitchen } = await request('mutation ($parentId: ID!) { savePlace(input: { label: "Cuisine", parentId: $parentId }) { id path lat } }', { parentId: home.id });
    // A zone takes the point of the place it is in.
    expect(kitchen).toMatchObject({ path: 'Maison › Cuisine', lat: 48.85 });
    const { updatePlace: renamed } = await request('mutation ($id: ID!) { updatePlace(id: $id, input: { label: "Logis" }) { id label path } }', { id: home.id });
    expect(renamed).toEqual({ id: home.id, label: 'Logis', path: 'Logis' });

    const accountId = await runInWorkspace(workspace, async () => (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id);
    const { updateTreasuryAccount: account } = await request('mutation ($id: ID!) { updateTreasuryAccount(id: $id, input: { label: "Banque" }) { id label } }', { id: accountId });
    expect(account).toEqual({ id: accountId, label: 'Banque' });
  });

  it('give the new item of a conversion, and the event saved: a new one after a split of the series', async () => {
    const task = await runInWorkspace(workspace, () => taskFactory.create({ label: 'Arroser' }));
    const { convertTaskToRoutine: routine } = await request('mutation ($id: ID!) { convertTaskToRoutine(id: $id, confirm: true) { id label } }', { id: task.id });
    expect(routine).toMatchObject({ label: 'Arroser' });
    const { convertRoutineToTask: back } = await request('mutation ($id: ID!) { convertRoutineToTask(id: $id, confirm: true) { id label } }', { id: routine.id });
    expect(back).toMatchObject({ label: 'Arroser' });

    const event = { allDay: true, categoryIds: [], contributorIds: [], links: [], reminders: [], startDate: '2026-11-02', endDate: '2026-11-02' };
    const { createCalendarEvent: created } = await request('mutation ($input: CalendarEventInput!) { createCalendarEvent(input: $input) { id label startDate } }', {
      input: { ...event, label: 'Yoga', recurrence: rule({ frequency: 'WEEKLY' }) },
    });
    expect(created).toMatchObject({ label: 'Yoga', startDate: '2026-11-02' });
    const { updateCalendarEvent: following } = await request(
      'mutation ($id: ID!, $input: CalendarEventInput!) { updateCalendarEvent(id: $id, input: $input, scope: FOLLOWING, occurrenceDate: "2026-11-16") { id label startDate } }',
      { id: created.id, input: { ...event, label: 'Pilates', startDate: '2026-11-16', endDate: '2026-11-16', recurrence: rule({ frequency: 'WEEKLY' }) } },
    );
    expect(following).toMatchObject({ label: 'Pilates', startDate: '2026-11-16' });
    expect(following.id).not.toBe(created.id);
  });

  it('give the product an item is saved as, not the item; a lot merged into another: that other lot', async () => {
    const listId = await runInWorkspace(workspace, async () => (await createShoppingList({ label: 'Courses', taskIds: [], missing: false })).id);
    const { addShoppingItem: item } = await request('mutation ($listId: ID) { addShoppingItem(shoppingListId: $listId, input: { label: "Farine", memberIds: [], relationIds: [] }) { id label } }', { listId });
    const { saveShoppingItemAsProduct: product } = await request('mutation ($id: ID!) { saveShoppingItemAsProduct(id: $id) { id label } }', { id: item.id });
    expect(product).toMatchObject({ label: 'Farine' });
    expect(product.id).not.toBe(item.id);

    const { fridge, cellar } = await runInWorkspace(workspace, async () => {
      const [fridgeId, cellarId] = [(await prisma.stockLocation.create({ data: { label: 'Frigo' } })).id, (await prisma.stockLocation.create({ data: { label: 'Cave' } })).id];
      const milk = await createProduct({ label: 'Lait', categoryId: null, storeId: null, ...EMPTY_ARTICLE, missing: false }, { stockTracked: true });
      await addToStock({ productId: milk.id, locationId: fridgeId, quantity: 2, expiresAt: null });
      await addToStock({ productId: milk.id, locationId: cellarId, quantity: 6, expiresAt: null });
      return { fridge: await prisma.stockLot.findFirstOrThrow({ where: { locationId: fridgeId } }), cellar: await prisma.stockLot.findFirstOrThrow({ where: { locationId: cellarId } }) };
    });
    const { updateStockLot: merged } = await request('mutation ($id: ID!, $locationId: ID) { updateStockLot(id: $id, input: { locationId: $locationId }) { id quantity } }', {
      id: cellar.id,
      locationId: fridge.locationId,
    });
    expect(merged).toEqual({ id: fridge.id, quantity: 8 });
  });

  it('give the link and the files added to a project, in their order; the lot a quantity goes into (none without quantity)', async () => {
    const projectId = await runInWorkspace(workspace, async () => (await projectFactory.create({ label: 'Site' })).id);
    const { addProjectLink: link } = await request('mutation ($projectId: ID!) { addProjectLink(projectId: $projectId, label: "Maquette", url: "https://example.org") { id label kind } }', { projectId });
    expect(link).toMatchObject({ label: 'Maquette', kind: 'LINK' });
    const file = (name: string) => new File([Uint8Array.from([0x25, 0x50, 0x44, 0x46])], name, { type: 'application/pdf' });
    const { addProjectFiles: files } = (await request('mutation ($projectId: ID!, $files: [File!]!) { addProjectFiles(projectId: $projectId, files: $files) { id label } }', {
      projectId,
      files: [file('b.pdf'), file('a.pdf')],
    })) as unknown as { addProjectFiles: Item[] };
    expect(files.map((item) => item.label)).toEqual(['b.pdf', 'a.pdf']);

    const { productId, locationId } = await runInWorkspace(workspace, async () => ({
      productId: (await createProduct({ label: 'Riz', categoryId: null, storeId: null, ...EMPTY_ARTICLE, missing: false })).id,
      locationId: (await prisma.stockLocation.create({ data: { label: 'Placard' } })).id,
    }));
    const { addToStock: followed } = await request('mutation ($input: StockAddInput!) { addToStock(input: $input) { id } }', { input: { productId, locationId } });
    expect(followed).toBeNull();
    const { addToStock: lot } = await request('mutation ($input: StockAddInput!) { addToStock(input: $input) { id quantity locationId } }', { input: { productId, locationId, quantity: 3 } });
    expect(lot).toMatchObject({ quantity: 3, locationId });
    const { addToStock: same } = await request('mutation ($input: StockAddInput!) { addToStock(input: $input) { id quantity } }', { input: { productId, locationId, quantity: 2 } });
    expect(same).toEqual({ id: lot.id, quantity: 5 });

    // An item bought put in the stock goes into the lot of its product of that date there: that lot is given back.
    const itemId = await runInWorkspace(workspace, async () => {
      const list = await createShoppingList({ label: 'Semaine', taskIds: [], missing: false });
      const item = await prisma.shoppingItem.create({ data: { shoppingListId: list.id, holderId: list.id, label: 'Riz', productId, typedQuantity: 1 } });
      await setItemPurchased(item.id, true);
      return item.id;
    });
    const { addStockPurchase: bought } = await request('mutation ($input: StockPurchaseInput!) { addStockPurchase(input: $input) { id quantity } }', {
      input: { shoppingItemId: itemId, quantity: 4, locationId },
    });
    expect(bought).toEqual({ id: lot.id, quantity: 9 });
  });

  it('give the files attached to a document, in their order', async () => {
    const documentId = await runInWorkspace(workspace, async () => {
      const client = await createClient({ name: 'Boulangerie Martin', color: '#fab005', icon: null });
      const fields = await defaultFields('INVOICE', client.id, '2026-11-02');
      return (await createDocument('INVOICE', { ...fields, label: 'Maquettes', lines: [] })).id;
    });
    const file = (name: string) => new File([Uint8Array.from([0x25, 0x50, 0x44, 0x46])], name, { type: 'application/pdf' });
    const { addAccountingAttachments: attachments } = (await request('mutation ($id: ID!, $files: [File!]!) { addAccountingAttachments(id: $id, files: $files) { id filename } }', {
      id: documentId,
      files: [file('devis.pdf'), file('bon.pdf')],
    })) as unknown as { addAccountingAttachments: Item[] };
    expect(attachments.map((item) => item.filename)).toEqual(['devis.pdf', 'bon.pdf']);
  });
});

describe('déplacements dans un arbre', () => {
  it('give the item moved as saved, under its new parent: a task, a project, a routine', async () => {
    const { parent, task, home, garden, morning, coffee } = await runInWorkspace(workspace, async () => ({
      parent: await taskFactory.create({ label: 'Maison' }),
      task: await taskFactory.create({ label: 'Peindre' }),
      home: await projectFactory.create({ label: 'Maison' }),
      garden: await projectFactory.create({ label: 'Jardin' }),
      morning: await routineFactory.create({ label: 'Matin' }),
      coffee: await routineFactory.create({ label: 'Café' }),
    }));
    const { moveTask } = await request('mutation ($id: ID!, $parentId: ID) { moveTask(id: $id, parentId: $parentId) { id parentId } }', { id: task.id, parentId: parent.id });
    expect(moveTask).toEqual({ id: task.id, parentId: parent.id });
    const { moveProject } = await request('mutation ($id: ID!, $parentId: ID) { moveProject(id: $id, parentId: $parentId, index: 0) { id parentId } }', { id: garden.id, parentId: home.id });
    expect(moveProject).toEqual({ id: garden.id, parentId: home.id });
    const { moveRoutine } = await request('mutation ($id: ID!, $parentId: ID) { moveRoutine(id: $id, parentId: $parentId) { id parentId } }', { id: coffee.id, parentId: morning.id });
    expect(moveRoutine).toEqual({ id: coffee.id, parentId: morning.id });
  });

  it('a move refused gives an error, nothing moved', async () => {
    const task = await runInWorkspace(workspace, () => taskFactory.create({ label: 'Peindre' }));
    const result = await runInWorkspace(workspace, async () =>
      execute({ schema, document: parse('mutation ($id: ID!) { moveTask(id: $id, beforeId: "cmissing000000000000000000") { id } }'), variableValues: { id: task.id }, contextValue: context }),
    );
    expect(result.errors?.[0]?.message).toBe('Tâche introuvable.');
    expect(result.data).toBeNull();
  });
});
