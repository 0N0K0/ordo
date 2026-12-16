import { describe, expect, it } from 'vitest';
import { occurrenceShoppingLists, shoppingOfProjects } from '../src/features/shopping/lib/shopping-format';
import { lostOnDeleteText, scopeLostNote } from '../src/features/time/lib/lost-on-delete';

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

// The confirmation of a deletion of occurrences counts the shopping lists attached to them, which stay.
describe('listes d’achats rattachées aux occurrences supprimées', () => {
  it('tells how many lose their link', () => {
    expect(lostOnDeleteText({ times: 0, comments: 0, shoppingLists: 2 })).toBe('2 listes d’achats rattachées perdront ce lien (elles restent).');
    expect(lostOnDeleteText({ times: 0, comments: 0, shoppingLists: 1 })).toBe('1 liste d’achats rattachée perdra ce lien (elle reste).');
    expect(scopeLostNote({ FOLLOWING: { times: 0, comments: 0, checklists: 0, links: 0, shoppingLists: 3 } })).toBe('Listes d’achats rattachées détachées avec : celle-ci et les suivantes 3 (elles restent).');
  });
});
