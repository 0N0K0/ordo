import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createCategory, moveCategory, updateCategory } from '../src/services/categories/categories';
import { movePlace, savePlace, updatePlace } from '../src/services/core/geo';
import { createLocation, updateLocation } from '../src/services/shopping/stock';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { freshWorkspace } from './database';

// The settings trees (categories, places, places of the stock) write only the fields whose value changes
// (`treeListService`, `docs/business-rules/cross-cutting/ordering.md`): a change of one field keeps the others as
// stored, two changes of two fields at once both stay, and a change of parent writes what it derives.

let workspace: WorkspaceScope;

beforeEach(async () => {
  workspace = await freshWorkspace();
});

/**
 * Runs a test in the workspace of the test.
 * @param {() => Promise<T>} work Test.
 * @returns {Promise<T>} Its result.
 */
const run = <T,>(work: () => Promise<T>): Promise<T> => runInWorkspace(workspace, work);

describe('settings trees: only the fields that change written', () => {
  // Two changes at once: they may run one after the other (always for the categories, locked); the columns each one
  // writes are checked without database (`test/settings-tree-writes.test.ts`).
  it('two changes of two fields of a place of the stock at once: both kept', async () => {
    await run(async () => {
      const fridge = await createLocation({ label: 'Frigo', color: '#112233', parentId: null });
      // Nothing changed: the place given back as it is.
      expect(await updateLocation(fridge.id, { label: 'Frigo' })).toMatchObject({ id: fridge.id, label: 'Frigo', color: '#112233' });
      await Promise.all([updateLocation(fridge.id, { label: 'Réfrigérateur' }), updateLocation(fridge.id, { color: '#445566' })]);
      expect(await prisma.stockLocation.findUniqueOrThrow({ where: { id: fridge.id }, select: { label: true, color: true } })).toEqual({ label: 'Réfrigérateur', color: '#445566' });
    });
  });

  it('two changes of two fields of a category at once: both kept, its usages untouched', async () => {
    await run(async () => {
      const health = await createCategory({ label: 'Santé', color: '#fa5252', parentId: null, forTasks: true });
      await Promise.all([updateCategory(health.id, { label: 'Soins' }), updateCategory(health.id, { color: '#228be6' }), updateCategory(health.id, { forEvents: true })]);
      expect(await prisma.category.findUniqueOrThrow({ where: { id: health.id }, select: { label: true, color: true, forTasks: true, forEvents: true } })).toEqual({ label: 'Soins', color: '#228be6', forTasks: true, forEvents: true });
    });
  });

  it('a category under another parent: keeps only the usages of its new parent, last among its siblings', async () => {
    await run(async () => {
      const home = await createCategory({ label: 'Maison', parentId: null, forTasks: true });
      const health = await createCategory({ label: 'Santé', parentId: null, forTasks: true, forEvents: true });
      await createCategory({ label: 'Ménage', parentId: home.id, forTasks: true });
      await moveCategory(health.id, home.id);
      expect(await prisma.category.findUniqueOrThrow({ where: { id: health.id }, select: { parentId: true, forTasks: true, forEvents: true, position: true } })).toEqual({ parentId: home.id, forTasks: true, forEvents: false, position: 1 });
      // A usage its new parent lacks is refused.
      await expect(updateCategory(health.id, { forEvents: true })).rejects.toThrow('La catégorie parente n’est pas utilisable pour les évènements.');
    });
  });

  it('a place: a label alone keeps its address; never made a zone, nor a zone a place; a zone under another place', async () => {
    await run(async () => {
      const home = await savePlace(null, { label: 'Maison', address: '1 rue A', lat: 1, lon: 2, parentId: null });
      const office = await savePlace(null, { label: 'Bureau', address: '2 rue B', lat: 3, lon: 4, parentId: null });
      const desk = await savePlace(null, { label: 'Poste', parentId: office.id });
      await updatePlace(office.id, { label: 'Atelier' });
      expect(await prisma.place.findUniqueOrThrow({ where: { id: office.id }, select: { label: true, address: true, lat: true, lon: true } })).toEqual({ label: 'Atelier', address: '2 rue B', lat: 3, lon: 4 });
      await expect(updatePlace(office.id, { parentId: home.id })).rejects.toThrow('Un lieu garde son adresse : il ne peut pas devenir une zone.');
      await expect(updatePlace(desk.id, { parentId: null, address: '3 rue C', lat: 5, lon: 6 })).rejects.toThrow('Une zone n’a pas d’adresse : elle ne peut pas devenir un lieu.');
      // Moved from the list of places: the same refusals, before any check of the address.
      await expect(movePlace(desk.id, null, 0)).rejects.toThrow('Une zone n’a pas d’adresse : elle ne peut pas devenir un lieu.');
      await expect(movePlace(office.id, home.id, 0)).rejects.toThrow('Un lieu garde son adresse : il ne peut pas devenir une zone.');
      await updatePlace(desk.id, { parentId: home.id });
      expect(await prisma.place.findUniqueOrThrow({ where: { id: desk.id }, select: { parentId: true, address: true, lat: true, lon: true } })).toEqual({ parentId: home.id, address: '', lat: null, lon: null });
    });
  });
});
