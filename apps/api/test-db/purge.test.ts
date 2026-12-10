import { describe, expect, it } from 'vitest';
import { unscopedPrisma } from '../src/db';
import { addSheetItem, checklist, createSheet, setSheetLinks, sheetCategories } from '../src/services/shopping/sheets';
import { createProduct, createUnit } from '../src/services/shopping/shopping';
import { addToStock, createLocation, recordCount } from '../src/services/shopping/stock';
import { startCountdown } from '../src/services/tasks/countdowns';
import { savedCountdowns } from '../src/services/tasks/saved-countdowns';
import { taskAutomations } from '../src/services/tasks/task-automations';
import { runInWorkspace } from '../src/workspace-context';
import { EMPTY_ARTICLE, taskFactory } from '../prisma/fixtures/factories';
import { purgeWorkspace } from '../prisma/fixtures/purge';
import { freshWorkspace, withDisposableUser } from './database';

// The purge of a workspace before its demo data (`purgeWorkspace`) empties every table of the workspace: the task
// rules, the saved and running timers, the sheets and their checklists, the stock, the products, the shopping units included.

/** Tables of the workspace the purge must empty, by their model. */
const TABLES = ['taskAutomation', 'savedCountdown', 'sheetCategory', 'sheet', 'sheetItem', 'checklist', 'checklistItem', 'stockLocation', 'stockLot', 'stockMovement', 'stockCount', 'shoppingProduct', 'shoppingUnit'] as const;

describe('purge d’un espace', () => {
  it('empties its rules, timers, sheets, checklists, stock, products and units', async () => {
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
        const category = await sheetCategories.create({ label: 'Recettes', color: '#fd7e14' });
        const sheet = await createSheet({ label: 'Crêpes', note: '', projectId: null, categoryIds: [category.id] });
        await addSheetItem(sheet.id, { productId: null, label: 'Farine', categoryId: null, quantity: 0.25, unitId: kg.id, note: null, consumable: false, perishable: false, storageId: null, memberIds: [], relationIds: [], optional: false });
        const task = await taskFactory.create({ label: 'Faire des crêpes' });
        await setSheetLinks({ taskId: task.id }, [{ sheetId: sheet.id, multiplier: 1 }]);
        await checklist({ taskId: task.id });
        const place = await createLocation({ label: 'Placard', color: null, parentId: null });
        await addToStock({ productId: rice.id, locationId: place.id, quantity: 2, expiresAt: null });
        await recordCount({ locationId: place.id, note: null, lines: [{ productId: rice.id, locationId: place.id, counted: 1 }] });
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
