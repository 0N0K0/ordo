import { beforeEach, describe, expect, it } from 'vitest';
import { unscopedPrisma } from '../src/db';
import { setTableColumnDefaults, tableColumnDefaults } from '../src/services/workspaces/workspaces';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { freshWorkspace } from './database';

// Columns new views of a table start with in a workspace (`docs/business-rules/cross-cutting/workspaces.md`): their
// order, those hidden, those pinned and the column of the tree, saved and read back; a value stored before the pinned
// columns read with none.

let workspace: WorkspaceScope;

beforeEach(async () => {
  workspace = await freshWorkspace();
  await unscopedPrisma.workspace.update({ where: { id: workspace.id }, data: { tableColumns: { tasks: { columnOrder: ['label', 'due'], hiddenColumns: ['due'] } } } });
});

/**
 * Runs a test in the workspace of the test.
 * @param {() => Promise<T>} work Test.
 * @returns {Promise<T>} Its result.
 */
const run = <T,>(work: () => Promise<T>): Promise<T> => runInWorkspace(workspace, work);

describe('colonnes des nouvelles vues : colonnes figées et colonne de l’arbre', () => {
  it('a value stored before them has no column pinned and the label as the column of the tree', async () => {
    await run(async () => {
      expect(await tableColumnDefaults('tasks')).toEqual({ columnOrder: ['label', 'due'], hiddenColumns: ['due'], pinnedColumns: [], treeColumn: null });
    });
  });

  it('saved and read back', async () => {
    await run(async () => {
      const saved = { columnOrder: ['label', 'due', 'state'], hiddenColumns: [], pinnedColumns: ['due'], treeColumn: 'state' };
      expect(await setTableColumnDefaults('tasks', saved)).toEqual(saved);
      expect(await tableColumnDefaults('tasks')).toEqual(saved);
      // Sent without them (an older screen): none pinned, the label.
      await setTableColumnDefaults('tasks', { columnOrder: ['label'], hiddenColumns: [] });
      expect(await tableColumnDefaults('tasks')).toEqual({ columnOrder: ['label'], hiddenColumns: [], pinnedColumns: [], treeColumn: null });
    });
  });

  it('an invalid value is refused, not saved as none', async () => {
    await run(async () => {
      await expect(setTableColumnDefaults('tasks', { columnOrder: [], hiddenColumns: [], pinnedColumns: ['x'.repeat(65)] })).rejects.toThrow();
      expect(await tableColumnDefaults('tasks')).toMatchObject({ columnOrder: ['label', 'due'] });
    });
  });
});
