import { describe, expect, it } from 'vitest';
import { occurrenceShoppingLists, shoppingOfProjects } from '../src/features/shopping/lib/shopping-format';

// The « Achats » tab of a project: its shopping lists (by any of their projects) and its orders (by their own), and
// those of its sub-projects; the shopping lists of an occurrence of a routine (`docs/features/supplies/shopping.md`).
describe('achats d’un projet', () => {
  const tree = new Set(['house', 'kitchen']);

  it('keeps the lists one of whose projects is in the tree', () => {
    const lists = [
      { id: 'own', projectIds: ['kitchen'] },
      { id: 'by-task', projectIds: ['garden', 'house'] },
      { id: 'other', projectIds: ['garden'] },
      { id: 'none', projectIds: [] },
    ];
    expect(shoppingOfProjects(lists, tree).map((list) => list.id)).toEqual(['own', 'by-task']);
  });

  it('keeps the orders whose own project is in the tree', () => {
    const orders = [
      { id: 'a', projectId: 'kitchen' },
      { id: 'b', projectId: null },
      { id: 'c', projectId: 'garden' },
    ];
    expect(shoppingOfProjects(orders, tree).map((order) => order.id)).toEqual(['a']);
  });

  it('finds the lists of an occurrence by its routine and its day, the archived ones left out', () => {
    const lists = [
      { id: 'xmas', archived: false, routineOccurrences: [{ routineId: 'noel', date: '2026-12-25' }] },
      { id: 'last-year', archived: false, routineOccurrences: [{ routineId: 'noel', date: '2025-12-25' }] },
      { id: 'old', archived: true, routineOccurrences: [{ routineId: 'noel', date: '2026-12-25' }] },
    ];
    expect(occurrenceShoppingLists(lists, { routineId: 'noel', date: '2026-12-25' }).map((list) => list.id)).toEqual(['xmas']);
  });
});
