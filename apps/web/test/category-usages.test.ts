import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { invalidatingMutationOptions } from '../src/api/mutation';
import { indexAmongSiblings } from '../src/components/tree/category-tree';
import { categoriesQueryKey } from '../src/api/query-keys';
import { ActionDeclined } from '../src/components/feedback/notify';
import type { CategoryUses } from '../src/features/categories/api';
import {
  confirmingMove,
  createdMessage,
  descendantsLosing,
  existingMadeUsable,
  featureDeletion,
  fromUsage,
  keptBy,
  keptElsewhere,
  removalIn,
  retiredOnly,
  usableElsewhere,
  usageLockedByParent,
  usageLossMessage,
  usagesLostByMove,
  usageUndoIds,
  withUsage,
  withUsageRestored,
} from '../src/features/categories/lib/categories';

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

  it('in a feature, an archived category usable elsewhere has neither « Supprimer » nor « Retirer »; serving only it, the deletion', () => {
    expect(removalIn({ ...of('garden'), archived: false }, 'TASKS')).toBe('REMOVE_USAGE');
    expect(removalIn({ ...of('garden'), archived: true }, 'TASKS')).toBe('NONE');
    expect(removalIn({ ...of('work'), archived: true }, 'TASKS')).toBe('DELETE');
    expect(removalIn({ ...of('work'), archived: false }, 'TASKS')).toBe('DELETE');
  });

  it('serving only a feature but kept by items of another one (counted): « Retirer » there, nothing when archived; kept by items of the feature only, the deletion', () => {
    expect(removalIn({ ...of('work'), archived: false }, 'TASKS', { ...NONE, events: 2 })).toBe('REMOVE_USAGE');
    expect(removalIn({ ...of('work'), archived: true }, 'TASKS', { ...NONE, products: 1 })).toBe('NONE');
    expect(removalIn({ ...of('work'), archived: false }, 'TASKS', { ...NONE, tasks: 5, subCategories: 2 })).toBe('DELETE');
    expect(removalIn({ ...of('work'), archived: false }, 'TASKS', NONE)).toBe('DELETE');
    // Usable elsewhere: as without the counts.
    expect(removalIn({ ...of('garden'), archived: false }, 'TASKS', NONE)).toBe('REMOVE_USAGE');
    expect(removalIn({ ...of('garden'), archived: true }, 'TASKS', NONE)).toBe('NONE');
  });

  it('« Supprimer » in a feature, counted on click: kept elsewhere, « Retirer » announced (archived: told, nothing done); kept by nothing else, the deletion with its counts; a failed count, nothing', async () => {
    /**
     * Runs the click on a category with the given counts, the actions recorded.
     * @param {{ archived: boolean }} state Archived or not.
     * @param {() => Promise<CategoryUses>} count Count of what uses it.
     * @returns {Promise<{ result: CategoryUses | null, retired: CategoryUses[], told: string[][] }>} Result and actions.
     */
    const click = async ({ archived }: { archived: boolean }, count: () => Promise<CategoryUses>) => {
      const retired: CategoryUses[] = [];
      const told: string[][] = [];
      const result = await featureDeletion({ ...of('work'), archived }, 'TASKS', 'Travail', {
        count,
        retire: async (uses) => {
          retired.push(uses);
        },
        tell: (title, line) => told.push([title, line]),
      });
      return { result, retired, told };
    };
    const keptByEvents = { ...NONE, tasks: 2, events: 3 };
    // Active, kept by events: « Retirer des tâches » with the counts read (not read again), no deletion.
    expect(await click({ archived: false }, async () => keptByEvents)).toEqual({ result: null, retired: [keptByEvents], told: [] });
    // Archived, kept by events: an information toast, nothing else.
    expect(await click({ archived: true }, async () => keptByEvents)).toEqual({
      result: null,
      retired: [],
      told: [['« Travail » sert ailleurs', '3 évènements la gardent aussi. Restaurez-la ou supprimez-la depuis la page « Catégories ».']],
    });
    // Kept by tasks only: the deletion, its dialog given the counts.
    const tasksOnly = { ...NONE, tasks: 2 };
    expect(await click({ archived: false }, async () => tasksOnly)).toEqual({ result: tasksOnly, retired: [], told: [] });
    // The count fails: nothing (its failure is told by the count).
    expect(
      await click({ archived: false }, async () => {
        throw new Error('réseau');
      }),
    ).toEqual({ result: null, retired: [], told: [] });
  });

  it('« Retirer des … » says first why it is not a deletion', () => {
    expect(retiredOnly('Sport', 'TASKS')).toBe('« Sport » sert aussi ailleurs : elle est retirée des tâches seulement.');
  });

  it('taken from a feature: what the items of the other features keep, in words', () => {
    expect(keptElsewhere({ ...NONE, tasks: 12, events: 3 }, 'TASKS')).toBe('3 évènements la gardent aussi.');
    expect(keptElsewhere({ ...NONE, events: 1 }, 'TASKS')).toBe('1 évènement la garde aussi.');
    expect(keptElsewhere({ ...NONE, events: 1, products: 2 }, 'TASKS')).toBe('1 évènement et 2 produits la gardent aussi.');
    expect(keptElsewhere({ ...NONE, tasks: 4 }, 'TASKS')).toBe('');
  });

  it('the undo of an uncheck gives the usage back to the category, then to its sub-categories that had it, parents first', () => {
    expect(usageUndoIds(TREE, 'home', 'TASKS')).toEqual(['home', 'garden', 'tools']);
    expect(usageUndoIds(TREE, 'kitchen', 'EVENTS')).toEqual(['kitchen']);
  });

  it('shown at once: an uncheck on the sub-categories too, a check on the category only, an undo on the ids given', () => {
    const unchecked = withUsage(TREE, { id: 'home', usage: 'TASKS', value: false });
    expect(unchecked.filter((category) => category.forTasks).map((category) => category.id)).toEqual(['work']);
    expect(withUsage(unchecked, { id: 'home', usage: 'TASKS', value: true }).filter((category) => category.forTasks).map((category) => category.id)).toEqual(['home', 'work']);
    expect(withUsageRestored(unchecked, { usage: 'TASKS', ids: ['home', 'garden', 'tools'] }).filter((category) => category.forTasks).map((category) => category.id)).toEqual(['home', 'garden', 'tools', 'work']);
  });

  it('an uncheck refused by the server: the categories shown as before', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(categoriesQueryKey, TREE);
    const options = invalidatingMutationOptions(queryClient, () => Promise.reject(new Error('Refusé.')), {
      invalidate: [],
      holds: [categoriesQueryKey],
      optimistic: (client, change: { id: string; usage: 'TASKS'; value: boolean }) => client.setQueryData<typeof TREE>(categoriesQueryKey, (data) => withUsage(data ?? [], change)),
    });
    await new MutationObserver(queryClient, options).mutate({ id: 'home', usage: 'TASKS', value: false }).catch(() => undefined);
    expect(queryClient.getQueryData(categoriesQueryKey)).toEqual(TREE);
  });

  it('a move under another parent declined: nothing sent (the form puts the field back); confirmed or no parent change: sent', async () => {
    const update = vi.fn(async () => true);
    const declined = confirmingMove(update, async () => {
      throw new ActionDeclined();
    });
    await expect(declined('garden', { parentId: 'work' }, {})).rejects.toBeInstanceOf(ActionDeclined);
    expect(update).not.toHaveBeenCalled();
    const confirmMove = vi.fn(async () => undefined);
    const confirmed = confirmingMove(update, confirmMove);
    await confirmed('garden', { parentId: 'work' }, {});
    await confirmed('garden', { label: 'Potager' } as { parentId?: string | null }, {});
    expect(confirmMove).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('moved in a feature: the index among the categories shown there is the one among every sibling the server counts', () => {
    // At the top level: Maison (events), Travail (tasks), Courses (tasks); moved in the tasks: Travail, Courses shown.
    const tree = [
      { ...node('home', null, { forEvents: true }), label: 'Maison', position: 0 },
      { ...node('work', null, { forTasks: true }), label: 'Travail', position: 1 },
      { ...node('shop', null, { forTasks: true }), label: 'Courses', position: 2 },
      { ...node('sport', null, { forTasks: true }), label: 'Sport', position: 3 },
    ];
    const forTasks = (category: { forTasks?: boolean }) => Boolean(category.forTasks);
    // Sport before Travail (the first shown): just before it, Maison staying first.
    expect(indexAmongSiblings(tree, forTasks, 'sport', null, 0)).toBe(1);
    expect(indexAmongSiblings(tree, forTasks, 'sport', null, 1)).toBe(2);
    // After the last one shown.
    expect(indexAmongSiblings(tree, forTasks, 'work', null, 2)).toBe(3);
    // Under a parent with no sibling shown: first.
    expect(indexAmongSiblings(tree, forTasks, 'sport', 'home', 0)).toBe(0);
  });

  it('a creation given back a category already known tells it; a new one tells nothing', () => {
    expect(createdMessage([{ id: 'home' }], { id: 'home', label: 'Maison' }, 'ROUTINES')).toBe('« Maison » existait déjà : elle est maintenant utilisable pour les routines.');
    expect(createdMessage([{ id: 'home' }], { id: 'new', label: 'Voyages' }, 'ROUTINES')).toBeNull();
  });
});
