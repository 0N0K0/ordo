import { describe, expect, it } from 'vitest';
import { routineOccurrenceLinkSchema, shoppingListFormSchema, shoppingListProject, shoppingListProjectIds } from '../../src/shopping/shopping';
import { shoppingOrderSchema } from '../../src/shopping/orders';

// A shopping list is in a project by its own field, by its tasks or by the routines of the occurrences it is for
// (`docs/business-rules/supplies/shopping.md`, « Projet d’une liste d’achats ou d’une commande »).
describe('projets d’une liste d’achats', () => {
  it('gives its own project first, then those of its tasks and routines, each once', () => {
    expect(shoppingListProjectIds({ projectId: 'house', taskProjectIds: ['garden', null, 'house'], routineProjectIds: ['party', 'garden'] })).toEqual(['house', 'garden', 'party']);
  });

  it('has no project without any of the three ways', () => {
    expect(shoppingListProjectIds({ projectId: null, taskProjectIds: [null], routineProjectIds: [] })).toEqual([]);
    expect(shoppingListProject({ projectId: null, taskProjectIds: [null], routineProjectIds: [] })).toBeNull();
  });

  it('takes its own project as its one project, else the only one its tasks and occurrences give', () => {
    expect(shoppingListProject({ projectId: 'house', taskProjectIds: ['garden'], routineProjectIds: ['party'] })).toBe('house');
    expect(shoppingListProject({ projectId: null, taskProjectIds: ['garden', 'garden'], routineProjectIds: ['garden'] })).toBe('garden');
    expect(shoppingListProject({ projectId: null, taskProjectIds: ['garden'], routineProjectIds: ['party'] })).toBeNull();
  });

  it('checks the occurrences given: a routine and a real day, 50 at most', () => {
    expect(routineOccurrenceLinkSchema.safeParse({ routineId: 'noel', date: '2026-12-25' }).success).toBe(true);
    expect(routineOccurrenceLinkSchema.safeParse({ routineId: 'noel', date: '2026-02-30' }).success).toBe(false);
    const many = Array.from({ length: 51 }, (_, index) => ({ routineId: `r${index}`, date: '2026-12-25' }));
    expect(shoppingListFormSchema.shape.routineOccurrences.safeParse(many).error?.issues[0].message).toBe('50 occurrences au plus.');
  });

  it('gives an order no project by default', () => {
    expect(shoppingOrderSchema.parse({ storeId: null, date: '2026-12-11', number: null, url: null, itemIds: [] }).projectId).toBeNull();
  });
});
