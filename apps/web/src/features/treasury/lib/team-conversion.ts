import { countOf, plural } from '../../../lib/text';
import type { TreasuryRelation } from '../api';

/**
 * What a relation made a member loses, one sentence each: its name when its contributor has another one (the member
 * is the contributor, never renamed), its lines of loan no longer loans, its description, its comments (a member has
 * none of them).
 * @param {Pick<TreasuryRelation, 'name' | 'loanLineCount' | 'note' | 'commentCount'>} relation Relation.
 * @param {string | null} [contributorName] Name of its contributor, if it has one. Optional. Default = none.
 * @returns {string[]} Losses; none when nothing is lost.
 */
export function relationToMemberLosses(relation: Pick<TreasuryRelation, 'name' | 'loanLineCount' | 'note' | 'commentCount'>, contributorName: string | null = null): string[] {
  const loans = relation.loanLineCount;
  const comments = relation.commentCount;
  return [
    contributorName && contributorName !== relation.name ? `Le nom « ${relation.name} » sera remplacé par « ${contributorName} ».` : '',
    loans ? `${countOf(loans, 'ligne de prêt', 'lignes de prêt')} ${plural(loans, 'ne sera plus un prêt', 'ne seront plus des prêts')} (${plural(loans, 'elle compte', 'elles comptent')} alors dans les budgets).` : '',
    relation.note ? `Sa description sera retirée : « ${relation.note} ».` : '',
    comments ? `${countOf(comments, 'commentaire')} ${plural(comments, 'sera supprimé', 'seront supprimés')}.` : '',
  ].filter(Boolean);
}

/**
 * Name of the member a relation becomes: its contributor's (never renamed), its own when it has none (one is created
 * with it); null while its contributor is not known (the contributors not loaded yet: its name, perhaps lost, unknown).
 * @param {Pick<TreasuryRelation, 'name' | 'contributorId'>} relation Relation.
 * @param {ReadonlyMap<string, string>} contributorNames Names of the contributors loaded, by id.
 * @returns {string | null} Name of the member, or null when not known yet.
 */
export function relationMemberName(relation: Pick<TreasuryRelation, 'name' | 'contributorId'>, contributorNames: ReadonlyMap<string, string>): string | null {
  if (!relation.contributorId) return relation.name;
  return contributorNames.get(relation.contributorId) ?? null;
}
