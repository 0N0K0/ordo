import { describe, expect, it } from 'vitest';
import { mergeRisks } from '../src/features/categories/lib/categories';
import type { CategoryUses } from '../src/features/categories/api';

// The confirmation of the merge of a category (« Fusionner avec… »): what passes to the kept one, budgets counted, the
// merged one deleted, its sub-categories moved, the usages united.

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

describe('mergeRisks', () => {
  it('tells what passes to the kept one, the budgets included, and the sub-categories moved', () => {
    expect(mergeRisks({ ...NONE, events: 3, tasks: 2, treasuryBudgets: 1, budgetsDeleted: 1, subCategories: 2 }, 'Alimentation', 'Nourriture')).toBe(
      '3 évènements, 2 tâches et 1 budget passent à « Nourriture » ; « Alimentation » est supprimée. Ses 2 sous-catégories passent sous « Nourriture » ; celles d’un libellé qu’elle a déjà y sont fusionnées. « Nourriture » devient utilisable pour tout ce pour quoi « Alimentation » l’était.',
    );
  });

  it('one item, one sub-category, or nothing at all', () => {
    expect(mergeRisks({ ...NONE, products: 1, subCategories: 1 }, 'A', 'B')).toBe(
      '1 produit passe à « B » ; « A » est supprimée. Sa sous-catégorie passe sous « B » ; elle y est fusionnée si elle en a déjà une de ce libellé. « B » devient utilisable pour tout ce pour quoi « A » l’était.',
    );
    expect(mergeRisks(NONE, 'A', 'B')).toBe('« A » est supprimée. « B » devient utilisable pour tout ce pour quoi « A » l’était.');
  });
});
