import { describe, expect, it } from 'vitest';
import { unscopedPrisma } from '../src/db';
import { addListItem, checklist, createList, setListLinks } from '../src/services/shopping/lists';
import { createCategory } from '../src/services/categories/categories';
import { createProduct, createUnit } from '../src/services/shopping/shopping';
import { addToStock, createLocation, moveStock } from '../src/services/shopping/stock';
import { startCountdown } from '../src/services/tasks/countdowns';
import { savedCountdowns } from '../src/services/tasks/saved-countdowns';
import { taskAutomations } from '../src/services/tasks/task-automations';
import { runInWorkspace } from '../src/workspace-context';
import { EMPTY_ARTICLE, taskFactory } from '../prisma/fixtures/factories';
import { purgeWorkspace } from '../prisma/fixtures/purge';
import { freshWorkspace, withDisposableUser } from './database';

// The purge of a workspace before its demo data (`purgeWorkspace`) empties every table of the workspace: the task
// rules, the saved and running timers, the lists and their checklists, the stock, the products, the shopping units included.

/** Tables of the workspace the purge must empty, by their model. */
const TABLES = ['taskAutomation', 'savedCountdown', 'category', 'list', 'listItem', 'checklist', 'checklistItem', 'stockLocation', 'stockLot', 'stockMovement', 'shoppingProduct', 'shoppingUnit'] as const;

describe('purge d’un espace', () => {
  it('empties its rules, timers, lists, checklists, stock, products and units', async () => {
    const workspace = await freshWorkspace();
    // A user of the test alone, deleted at its end: the account that administers the app is never touched.
    await withDisposableUser('test-purge', async (account) => {
      await runInWorkspace(workspace, async () => {
        await taskAutomations.create({ label: 'Archiver les tâches fermées', color: '#228be6', trigger: { event: 'CLOSED' }, actions: [{ kind: 'ARCHIVE' }] });
        await savedCountdowns.create({ label: 'Thé', color: '#40c057', minutes: 4, ringtone: null });
        await startCountdown(account.id, { label: 'Thé', seconds: 240, workspaceId: workspace.id });
        const kg = await createUnit({ label: 'kg' });
        await createProduct({ label: 'Farine', categoryId: null, storeId: null, ...EMPTY_ARTICLE, unitId: kg.id, missing: true });
        const rice = await createProduct({ label: 'Riz', categoryId: null, storeId: null, ...EMPTY_ARTICLE, unitId: kg.id, missing: false }, { stockTracked: true });
        const category = await createCategory({ label: 'Recettes', color: '#fd7e14', parentId: null, forLists: true });
        const list = await createList({ label: 'Crêpes', note: '', projectId: null, categoryIds: [category.id] });
        await addListItem(list.id, { productId: null, label: 'Farine', categoryId: null, quantity: 0.25, unitId: kg.id, note: null, consumable: false, perishable: false, storageId: null, memberIds: [], relationIds: [], optional: false });
        const task = await taskFactory.create({ label: 'Faire des crêpes' });
        await setListLinks({ taskId: task.id }, [{ listId: list.id, multiplier: 1 }]);
        await checklist({ taskId: task.id });
        const place = await createLocation({ label: 'Placard', color: null, parentId: null });
        await addToStock({ productId: rice.id, locationId: place.id, quantity: 2, expiresAt: null });
        await moveStock({ productId: rice.id, locationId: place.id, kind: 'CORRECTION', quantity: -1, lotId: null, expiresAt: null, note: null });
      });

      await runInWorkspace(workspace, purgeWorkspace);

      const where = { workspaceId: workspace.id };
      for (const table of TABLES) {
        const count = await (unscopedPrisma[table] as unknown as { count: (args: object) => Promise<number> }).count({ where });
        expect(count, table).toBe(0);
      }
      expect(await unscopedPrisma.countdown.count({ where })).toBe(0);
      // The account stays.
      expect(await unscopedPrisma.user.count({ where: { id: account.id } })).toBe(1);
    });
  });
});
