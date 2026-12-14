import { ArrowsLeftRightIcon, MinusCircleIcon } from '@phosphor-icons/react';
import { CATEGORY_USAGE_WORDS, type CategoryUsage } from '@ordo/shared';
import { askChoice } from '../../../components/dialogs/ask-choice';
import { ActionDeclined, notifyWithUndo, ON_ERROR, onMutationError } from '../../../components/feedback/notify';
import { categoryPaths } from '../../../components/tree/category-tree';
import { useCategories, useCategoryMutations, type Category } from '../api';
import { CategoryUsageRemoval } from '../components/CategoryUsageRemoval';
import { descendantsLosing, fromUsage, usageLossMessage, usagesLostByMove } from '../lib/categories';

/**
 * Changes of what the categories are usable for, as every screen makes them (the page « Catégories », the settings of
 * a feature): a usage checked at once; a usage unchecked at once with an undo, announced first when sub-categories lose
 * it too (or always, for « Retirer des … »), the undo checking it back on each of them; a category put under another
 * parent announced first when it loses usages (declined: `ActionDeclined`, nothing moves).
 * @param {CategoryUsage} [usage] Feature of the screen. Optional. Default = none (the page « Catégories »).
 * @returns {{ toggleUsage: Function, confirmMove: Function }} Changes.
 */
export function useCategoryUsageChanges(usage?: CategoryUsage) {
  const { data: categories = [] } = useCategories();
  const { setUsage } = useCategoryMutations(usage);
  const paths = categoryPaths(categories);

  /**
   * Checks or unchecks a usage of a category: checked at once; unchecked once announced when its sub-categories lose it
   * too (or when `announce`), then told with an undo checking it back on it and on them.
   * @param {Category} category Category.
   * @param {CategoryUsage} changed Usage.
   * @param {boolean} value Checked.
   * @param {{ announce?: boolean }} [options] Announced even without sub-categories losing it (« Retirer des … »). Optional. Default = false.
   * @returns {Promise<void>} Once done, or declined.
   */
  const toggleUsage = async (category: Category, changed: CategoryUsage, value: boolean, { announce = false }: { announce?: boolean } = {}): Promise<void> => {
    if (value) {
      setUsage.mutate({ id: category.id, usage: changed, value }, ON_ERROR);
      return;
    }
    const path = paths.get(category.id) ?? category.label;
    const losing = descendantsLosing(categories, category.id, changed);
    if (announce || losing.length) {
      const label = `Retirer ${fromUsage(changed)}`;
      const confirmed = await askChoice(label, <CategoryUsageRemoval id={category.id} message={usageLossMessage(path, [changed], losing.length)} usage={changed} />, [
        { value: true, label, icon: <MinusCircleIcon aria-hidden /> },
      ]);
      if (!confirmed) return;
    }
    try {
      await setUsage.mutateAsync({ id: category.id, usage: changed, value: false });
    } catch (error) {
      onMutationError(error as Error);
      return;
    }
    notifyWithUndo(`« ${path} » n’est plus utilisable pour ${CATEGORY_USAGE_WORDS[changed].of}.`, () => {
      // The category first, then its sub-categories (a parent before its children: a child is usable only for what its parent is).
      void [category, ...losing].reduce<Promise<unknown>>((done, each) => done.then(() => setUsage.mutateAsync({ id: each.id, usage: changed, value: true })), Promise.resolve()).catch(onMutationError);
    });
  };

  /**
   * Announces what a category put under another parent loses (the usages the parent has not, on it and its
   * sub-categories) and waits for the answer; nothing lost: nothing asked.
   * @param {string} id Category moved.
   * @param {string | null} parentId New parent (null: the top level).
   * @returns {Promise<void>} Resolved once confirmed (or nothing lost); declined: `ActionDeclined`.
   */
  const confirmMove = async (id: string, parentId: string | null): Promise<void> => {
    const { usages, descendants } = usagesLostByMove(categories, id, parentId);
    if (!usages.length) return;
    const message = `${usageLossMessage(paths.get(id) ?? '', usages, descendants)} Les éléments qui l’ont la gardent.`;
    const confirmed = await askChoice('Déplacer la catégorie', message, [{ value: true, label: 'Déplacer', icon: <ArrowsLeftRightIcon aria-hidden /> }]);
    if (!confirmed) throw new ActionDeclined();
  };

  return { toggleUsage, confirmMove };
}
