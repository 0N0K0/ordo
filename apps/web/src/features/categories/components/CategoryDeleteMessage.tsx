import { Loader } from '@mantine/core';
import { countOf, plural } from '../../../lib/text';
import { useCategoryUses, type CategoryUses } from '../api';
import { joined, usedBy } from '../lib/categories';

/**
 * What deleting a category does to the budgets, in words: those having other categories lose it, those it was the only
 * category of are deleted (« ; 2 budgets perdent cette catégorie ; 1 budget qui n’avait qu’elle sera supprimé »).
 * @param {CategoryUses} uses What uses it.
 * @returns {string} Text, empty without budget.
 */
function budgetLoss(uses: CategoryUses): string {
  const sole = uses.budgetsDeleted;
  const others = uses.treasuryBudgets - sole;
  return [
    others ? `${countOf(others, 'budget')} ${plural(others, 'perd', 'perdent')} cette catégorie` : '',
    sole ? `${countOf(sole, 'budget')} qui n’${plural(sole, 'avait', 'avaient')} qu’elle ${plural(sole, 'sera supprimé', 'seront supprimés')}` : '',
  ]
    .filter(Boolean)
    .map((text) => ` ; ${text}`)
    .join('');
}

/**
 * Message of the confirmation of the deletion of a category, the same in every feature: every item it is taken off,
 * whatever its feature (counted when the dialog opens), the budgets that lose it or are deleted, its sub-categories that
 * go up a level.
 * @param {{ id: string, path: string, counted?: CategoryUses }} props Category, its full name, what uses it when just counted (not read again).
 * @returns {JSX.Element} Message.
 */
export function CategoryDeleteMessage({ id, path, counted }: { id: string; path: string; counted?: CategoryUses }) {
  const { data: uses } = useCategoryUses(id, counted);
  if (!uses) {
    return (
      <>
        « {path} » sera supprimée définitivement. <Loader size="xs" type="dots" aria-label="Décompte de ce qui l’utilise" />
      </>
    );
  }
  const items = usedBy(uses);
  return (
    <>
      « {path} » sera supprimée définitivement
      {items.length ? ` et retirée de ce qui l’a, qui est conservé : ${joined(items)}` : ''}
      {budgetLoss(uses)}.
      {uses.subCategories ? ` ${uses.subCategories > 1 ? `Ses ${countOf(uses.subCategories, 'sous-catégorie')} remontent` : 'Sa sous-catégorie remonte'} d’un niveau.` : ''}
    </>
  );
}
