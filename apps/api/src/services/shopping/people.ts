import { assertBeneficiaries } from '../core/beneficiaries';
import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { connectIds, replaceLinkedRow } from '../core/relations';

/** Include of the people (members, relations) of a product, an item or a list item. */
export const withPeople = { members: { select: { id: true } }, relations: { select: { id: true } } } as const;

/** A record read with its people (`withPeople`). */
export type WithPeople = { members: { id: string }[]; relations: { id: string }[] };

/**
 * People of a product or an item, connected on creation or replacing the previous ones (duplicates count once).
 * @param {{ memberIds?: readonly string[] | null, relationIds?: readonly string[] | null }} input Members and relations chosen.
 * @param {'connect' | 'set'} mode Creation or update.
 * @returns {object} Relation data.
 */
export const peopleData = (input: { memberIds?: readonly string[] | null; relationIds?: readonly string[] | null }, mode: 'connect' | 'set') => ({
  members: { [mode]: connectIds(input.memberIds ?? []) },
  relations: { [mode]: connectIds(input.relationIds ?? []) },
});

/**
 * Ids of the people of a record read with `withPeople`.
 * @param {WithPeople} record Product, item or list item, with its people.
 * @returns {{ memberIds: string[], relationIds: string[] }} Members and relations.
 */
export const peopleIds = (record: WithPeople): { memberIds: string[]; relationIds: string[] } => ({
  memberIds: record.members.map((member) => member.id),
  relationIds: record.relations.map((relation) => relation.id),
});

/**
 * Checks the people a product, an item or a list item is for: beneficiaries, so any contributor and any relation.
 * @param {{ memberIds?: readonly string[] | null, relationIds?: readonly string[] | null }} input Contributors and relations chosen.
 * @returns {Promise<void>}
 */
export async function assertPeople(input: { memberIds?: readonly string[] | null; relationIds?: readonly string[] | null }): Promise<void> {
  await assertBeneficiaries({ contributorIds: input.memberIds, relationIds: input.relationIds }, { field: 'memberIds', keep: 'all' });
}

/**
 * Gives the shopping products, the shopping items and the list items a relation is for its contributor instead (a
 * relation become a member), in the transaction of its caller; a product keeps its time of last change.
 * @param {string} relationId Relation replaced.
 * @param {string} contributorId Its contributor.
 * @returns {Promise<void>}
 */
export async function replaceRelationInShopping(relationId: string, contributorId: string): Promise<void> {
  const from = { field: 'relations', id: relationId } as const;
  const to = { field: 'members', id: contributorId } as const;
  await replaceLinkedRow(from, to, {
    rows: (where: Prisma.ShoppingProductWhereInput) => prisma.shoppingProduct.findMany({ where, select: { id: true, updatedAt: true } }),
    write: (id, data) => prisma.shoppingProduct.update({ where: { id }, data }),
  });
  await replaceLinkedRow(from, to, {
    rows: (where: Prisma.ShoppingItemWhereInput) => prisma.shoppingItem.findMany({ where, select: { id: true } }),
    write: (id, data) => prisma.shoppingItem.update({ where: { id }, data }),
  });
  await replaceLinkedRow(from, to, {
    rows: (where: Prisma.ListItemWhereInput) => prisma.listItem.findMany({ where, select: { id: true } }),
    write: (id, data) => prisma.listItem.update({ where: { id }, data }),
  });
}
