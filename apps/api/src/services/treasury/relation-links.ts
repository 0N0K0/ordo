import { prisma } from '../../db';
import type { PersonDetailsData } from '../core/person-details';

/**
 * Links a contributor to a relation, or to none, once its caller checked the link (`contributorLink`): the relations it
 * was linked to lose it, the one chosen takes it with the details it is given (`moved`).
 * @param {string} contributorId Contributor.
 * @param {string | null} relationId Relation linked, or none.
 * @param {PersonDetailsData} [moved] Details the relation takes from the contributor. Optional. Default = none.
 * @returns {Promise<void>}
 */
export async function linkRelationToContributor(contributorId: string, relationId: string | null, moved: PersonDetailsData = {}): Promise<void> {
  await prisma.treasuryRelation.updateMany({ where: { contributorId, ...(relationId && { id: { not: relationId } }) }, data: { contributorId: null } });
  if (relationId) await prisma.treasuryRelation.update({ where: { id: relationId }, data: { contributorId, ...moved } });
}
