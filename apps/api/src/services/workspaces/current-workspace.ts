import type { z } from 'zod';
import { prisma, unscopedPrisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
import { currentWorkspace, currentWorkspaceId } from '../../workspace-context';
import { clientError } from '../../graphql/errors';
import { checkedPatch } from '../core/patch';

/**
 * Fields of the workspace of the current request or job (its label, its settings…); inside `inTransaction`, read in
 * that transaction (a workspace being created is seen).
 * @param {S} select Fields read.
 * @returns {Promise<Prisma.WorkspaceGetPayload<{ select: S }>>} Fields.
 */
export function currentWorkspaceFields<S extends Prisma.WorkspaceSelect>(select: S): Promise<Prisma.WorkspaceGetPayload<{ select: S }>> {
  // eslint-disable-next-line no-restricted-syntax -- currentWorkspaceFields itself.
  return prisma.workspace.findUniqueOrThrow({ where: { id: currentWorkspaceId() }, select });
}

/**
 * Changes a setting stored on the columns of the current workspace (the default kind of the schedules, the look of the
 * birthdays…), field by field: the setting as stored with the
 * fields given, checked as a whole (`checkedPatch`: a value invalid refused under its field), then the columns of the
 * fields given only written (a field omitted stays as stored).
 * @param {S} schema Schema of the whole setting.
 * @param {z.input<S>} stored Setting as stored, in the shape of the schema.
 * @param {Partial<z.input<S>>} changes Fields given.
 * @param {{ columns: Record<string, string>, select: Sel, stored?: (field: string, value: unknown) => unknown }} options Column of each field, columns read back, value stored of a field checked (none: as checked). `stored` optional.
 * @returns {Promise<Prisma.WorkspaceGetPayload<{ select: Sel }>>} Columns read back.
 */
export async function patchCurrentWorkspaceSetting<S extends z.ZodType<Record<string, unknown>, Record<string, unknown>>, Sel extends Prisma.WorkspaceSelect>(
  schema: S,
  stored: z.input<S>,
  changes: Partial<z.input<S>>,
  { columns, select, stored: storedValue = (_field, value) => value }: { columns: Record<string, string>; select: Sel; stored?: (field: string, value: unknown) => unknown },
): Promise<Prisma.WorkspaceGetPayload<{ select: Sel }>> {
  const { given } = checkedPatch(schema, stored, changes);
  const data = Object.fromEntries(Object.entries(given).map(([field, value]) => [columns[field], storedValue(field, value)]));
  return unscopedPrisma.workspace.update({ where: { id: currentWorkspaceId() }, data, select });
}

/**
 * Refuses an action a personal workspace does not have (invoicing, clients, company).
 * @param {string} what What is refused ("facturation"…).
 * @returns {void}
 */
export function requirePro(what: string): void {
  if (currentWorkspace().kind !== 'PRO') throw clientError('BAD_USER_INPUT', `Indisponible dans un espace personnel (${what}).`);
}
