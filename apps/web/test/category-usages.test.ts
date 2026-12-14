import { describe, expect, it } from 'vitest';
import type { CategoryUses } from '../src/features/categories/api';
import { descendantsLosing, existingMadeUsable, fromUsage, keptBy, usableElsewhere, usageLockedByParent, usageLossMessage, usagesLostByMove } from '../src/features/categories/lib/categories';

// The usages of the categories edited from the page « Catégories » and from the settings of each feature: a box of a
// sub-category disabled for a usage its parent has not, a usage unchecked on a parent announced with the sub-categories
// losing it, a move under a parent announced with the usages lost, « Retirer des … » instead of « Supprimer » when the
// category serves another feature, a creation finding the category of the same label.

/** Nothing uses the category. */
const NONE: CategoryUses = {
  events: 0,
  tasks: 0,
  routines: 0,
  projects: 0,
  lists: 0,
  treasuryEntries: 0,
  treasuryLines: 0,
  treasuryBudgets: 0,
  budgetsDeleted: 0,
  invoiceSettings: 0,
  products: 0,
  shoppingItems: 0,
  subCategories: 0,
};

/**
 * Category of the tree.
 * @param {string} id Id.
 * @param {string | null} parentId Parent.
 * @param {object} usages Its usages.
 * @returns {object} Category.
 */
const node = (id: string, parentId: string | null, usages: { forEvents?: boolean; forTasks?: boolean; forRoutines?: boolean } = {}) => ({ id, parentId, ...usages });

// Maison (events, tasks) › Jardin (events, tasks) › Outils (tasks); Maison › Cuisine (events); Travail (tasks).
const TREE = [
  node('home', null, { forEvents: true, forTasks: true }),
  node('garden', 'home', { forEvents: true, forTasks: true }),
  node('tools', 'garden', { forTasks: true }),
  node('kitchen', 'home', { forEvents: true }),
  node('work', null, { forTasks: true }),
];

/**
 * Category of the tree by its id.
 * @param {string} id Id.
 * @returns {object} Category.
 */
const of = (id: string) => TREE.find((category) => category.id === id)!;

describe('usages of a category', () => {
  it('a box of a sub-category is disabled for a usage its parent has not; never at the top level', () => {
    expect(usageLockedByParent(TREE, of('tools'), 'EVENTS')).toBe(false);
    expect(usageLockedByParent(TREE, of('tools'), 'ROUTINES')).toBe(true);
    expect(usageLockedByParent(TREE, of('kitchen'), 'TASKS')).toBe(false);
    expect(usageLockedByParent(TREE, of('work'), 'EVENTS')).toBe(false);
    expect(usageLockedByParent([...TREE, node('pot', 'kitchen')], node('pot', 'kitchen'), 'TASKS')).toBe(true);
  });

  it('a usage unchecked on a parent: its sub-categories having it, at every level, are announced', () => {
    expect(descendantsLosing(TREE, 'home', 'TASKS').map((category) => category.id)).toEqual(['garden', 'tools']);
    expect(descendantsLosing(TREE, 'home', 'EVENTS').map((category) => category.id)).toEqual(['garden', 'kitchen']);
    expect(descendantsLosing(TREE, 'work', 'TASKS')).toEqual([]);
    expect(usageLossMessage('Maison', ['TASKS'], 3)).toBe('« Maison » et ses 3 sous-catégories ne seront plus utilisables pour : Tâches.');
    expect(usageLossMessage('Maison', ['TASKS'], 1)).toBe('« Maison » et sa sous-catégorie ne seront plus utilisables pour : Tâches.');
  });

  it('moved under another parent: the usages the parent has not are announced, with the sub-categories losing one', () => {
    expect(usagesLostByMove(TREE, 'garden', 'work')).toEqual({ usages: ['EVENTS'], descendants: 0 });
    expect(usageLossMessage('Jardin', ['EVENTS'], 0)).toBe('« Jardin » ne sera plus utilisable pour : Évènements.');
    expect(usagesLostByMove(TREE, 'home', 'work')).toEqual({ usages: ['EVENTS'], descendants: 2 });
    // To the top level, under a parent that has them all, or under the same parent: nothing lost.
    expect(usagesLostByMove(TREE, 'tools', null)).toEqual({ usages: [], descendants: 0 });
    expect(usagesLostByMove(TREE, 'kitchen', 'garden')).toEqual({ usages: [], descendants: 0 });
    expect(usagesLostByMove(TREE, 'tools', 'garden')).toEqual({ usages: [], descendants: 0 });
    expect(usageLossMessage('Maison', ['EVENTS', 'ROUTINES'], 0)).toBe('« Maison » ne sera plus utilisable pour : Évènements et Routines.');
  });

  it('« Supprimer » in a feature: « Retirer des … » when the category serves another one, the deletion when it serves only this one', () => {
    expect(usableElsewhere(of('garden'), 'TASKS')).toBe(true);
    expect(usableElsewhere(of('work'), 'TASKS')).toBe(false);
    expect(`Retirer ${fromUsage('TASKS')}`).toBe('Retirer des tâches');
    expect(`Retirer ${fromUsage('TREASURY')}`).toBe('Retirer de la trésorerie');
  });

  it('removed from a feature: its items keep it, it is no longer offered', () => {
    expect(keptBy({ ...NONE, tasks: 12, events: 3 }, 'TASKS')).toBe('Les 12 tâches qui l’ont la gardent ; elle n’est plus proposée.');
    expect(keptBy({ ...NONE, tasks: 1 }, 'TASKS')).toBe('1 tâche qui l’a la garde ; elle n’est plus proposée.');
    expect(keptBy({ ...NONE, treasuryEntries: 3, treasuryBudgets: 1 }, 'TREASURY')).toBe('3 mouvements et 1 budget qui l’ont la gardent ; elle n’est plus proposée.');
    expect(keptBy({ ...NONE, events: 2 }, 'TASKS')).toBe('Elle n’est plus proposée.');
  });

  it('created in a feature on a label already there: the message telling it is now usable there', () => {
    expect(existingMadeUsable('Santé', 'TASKS')).toBe('« Santé » existait déjà : elle est maintenant utilisable pour les tâches.');
  });
});
