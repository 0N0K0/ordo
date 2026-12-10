import { memberRelationOptions } from '../../../components/people/people-keys';
import type { PeopleGroup } from '../../../components/people/people-options';
import { treeSelectProps } from '../../../components/tree/tree-select';
import { archivedIds, unarchived } from '../../../lib/archive';
import type { TreasurySettings } from '../api';
import { categoryOptions } from './categories';

/** Choices of the cells of the lines of a split: built once for its table, not for each line. */
export interface LineChoices {
  /** Beneficiaries offered to a line (members, relations not archived, its own relation even when archived). */
  whom: (relationId: string | null) => PeopleGroup[];
  /** Props of the tree select of the categories of a line (those not archived, its own even when archived). */
  categories: (categoryIds: readonly string[]) => ReturnType<typeof treeSelectProps>;
}

/**
 * Choices of the cells of the lines of a split, built once for its table: the same lists for every line, built again
 * only for a line holding an archived relation or category (offered to it alone).
 * @param {TreasurySettings | undefined} settings Settings of the treasury (none while loading).
 * @param {boolean} perso A personal workspace (« Proches » for the relations).
 * @returns {LineChoices} Choices.
 */
export function lineChoices(settings: TreasurySettings | undefined, perso: boolean): LineChoices {
  const members = settings?.treasuryMembers ?? [];
  const relations = settings?.treasuryRelations ?? [];
  const categories = settings?.treasuryCategories ?? [];
  const archivedRelations = archivedIds(relations);
  const archivedCategories = archivedIds(categories);
  /**
   * Beneficiaries offered, a relation archived kept.
   * @param {string | null} relationId Relation kept.
   * @returns {PeopleGroup[]} Options.
   */
  const whomOf = (relationId: string | null) => memberRelationOptions(members, unarchived(relations, relationId), { perso, withMe: false });
  const whom = whomOf(null);
  const offered = treeSelectProps(categoryOptions(categories));
  return {
    whom: (relationId) => (relationId && archivedRelations.has(relationId) ? whomOf(relationId) : whom),
    categories: (categoryIds) => (categoryIds.some((id) => archivedCategories.has(id)) ? treeSelectProps(categoryOptions(categories, undefined, categoryIds)) : offered),
  };
}
