import { ArrowsLeftRightIcon, MinusCircleIcon } from '@phosphor-icons/react';
import { CATEGORY_USAGE_WORDS, type CategoryUsage } from '@ordo/shared';
import { askChoice } from '../../../components/dialogs/ask-choice';
import { ActionDeclined, notifyWithUndo, ON_ERROR, onMutationError } from '../../../components/feedback/notify';
import { categoryPaths } from '../../../components/tree/category-tree';
import { useQueryClient } from '@tanstack/react-query';
import { categoriesQueryKey, useCategories, type Category, type CategoryUses, type useCategoryMutations } from '../api';
import { CategoryUsageRemoval } from '../components/CategoryUsageRemoval';
import { descendantsLosing, fromUsage, retiredOnly, usageLossMessage, usageUndoIds, usagesLostByMove } from '../lib/categories';

/**
 * Changes of what the categories are usable for, as every screen makes them (the page « Catégories », the settings of
 * a feature): a usage checked at once; a usage unchecked at once with an undo, announced first when sub-categories lose
 * it too (or always, for « Retirer des … »), the undo giving it back to it and to them in one request
 * (`restoreUsage`, `usageUndoIds`); a category put under another parent announced first when it loses usages (declined:
 * `ActionDeclined`, nothing moves).
 * @param {Pick<ReturnType<typeof useCategoryMutations>, 'setUsage' | 'restoreUsage'>} mutations Mutations of the screen (`useCategoryMutations`).
 * @returns {{ toggleUsage: Function, confirmMove: Function }} Changes.
 */
export function useCategoryUsageChanges({ setUsage, restoreUsage }: Pick<ReturnType<typeof useCategoryMutations>, 'setUsage' | 'restoreUsage'>) {
  const queryClient = useQueryClient();
  const { data: categories = [] } = useCategories();
  const paths = categoryPaths(categories);

  /**
   * Checks or unchecks a usage of a category: checked at once; unchecked once announced when its sub-categories lose it
   * too (or when `announce`: « Retirer des … », which says first why it is not a deletion), then told with an undo
   * checking it back on it and on them (those that had it when it was unchecked, read as shown then).
   * @param {Category} category Category.
   * @param {CategoryUsage} changed Usage.
   * @param {boolean} value Checked.
   * @param {{ announce?: boolean, counted?: CategoryUses }} [options] Announced even without sub-categories losing it (« Retirer des … »); what uses it when just counted (not read again). Optional. Default = not announced, read when the announcement opens.
   * @returns {Promise<void>} Once done, or declined.
   */
  const toggleUsage = async (category: Category, changed: CategoryUsage, value: boolean, { announce = false, counted }: { announce?: boolean; counted?: CategoryUses } = {}): Promise<void> => {
    if (value) {
      setUsage.mutate({ id: category.id, usage: changed, value }, ON_ERROR);
      return;
    }
    const path = paths.get(category.id) ?? category.label;
    const losing = descendantsLosing(categories, category.id, changed);
    if (announce || losing.length) {
      const label = `Retirer ${fromUsage(changed)}`;
      const message = `${announce ? `${retiredOnly(path, changed)} ` : ''}${usageLossMessage(path, [changed], losing.length)}`;
      const confirmed = await askChoice(label, <CategoryUsageRemoval id={category.id} message={message} usage={changed} counted={counted} />, [
        { value: true, label, icon: <MinusCircleIcon aria-hidden /> },
      ]);
      if (!confirmed) return;
    }
    // The sub-categories it takes away, read as shown now (other boxes may have changed while it was announced).
    const undone = usageUndoIds(queryClient.getQueryData<Category[]>(categoriesQueryKey) ?? categories, category.id, changed);
    try {
      await setUsage.mutateAsync({ id: category.id, usage: changed, value: false });
    } catch (error) {
      onMutationError(error as Error);
      return;
    }
    notifyWithUndo(`« ${path} » n’est plus utilisable pour ${CATEGORY_USAGE_WORDS[changed].of}.`, () => restoreUsage.mutate({ usage: changed, ids: undone }, ON_ERROR));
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
