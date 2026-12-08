import { prisma } from '../../db';
import { orNotFound } from '../../graphql/errors';
import { refuseArchived } from '../core/archive';

/**
 * Roles of a treasury account, each held by one account at most in a workspace (partial unique indexes): the account
 * of the badge of the menu (`navBadge`), the account invoices and credit notes are collected on by default
 * (`defaultCollection`).
 */
export type AccountRole = 'navBadge' | 'defaultCollection';

/**
 * Account holding a role: an archived one is read as none.
 * @param {AccountRole} role Role.
 * @returns {Promise<string | null>} Account id, or null.
 */
export async function accountWithRole(role: AccountRole): Promise<string | null> {
  const account = await prisma.treasuryAccount.findFirst({ where: { [role]: true, archivedAt: null }, select: { id: true } });
  return account?.id ?? null;
}

/**
 * Gives a role to an account (taken from the account that held it), or to none (null). The account is looked up in the
 * workspace (« Compte introuvable. ») and refused when archived (« Élément archivé… »), under `accountId`.
 * @param {AccountRole} role Role.
 * @param {string | null} accountId Account, or null for none.
 * @returns {Promise<string | null>} Account holding the role.
 */
export async function setAccountRole(role: AccountRole, accountId: string | null): Promise<string | null> {
  if (accountId) refuseArchived(await orNotFound(prisma.treasuryAccount.findUnique({ where: { id: accountId }, select: { archivedAt: true } }), 'Compte', 'accountId'), 'accountId');
  // The one holding it first lets it go: one at most in the workspace.
  await prisma.$transaction([
    prisma.treasuryAccount.updateMany({ where: { [role]: true, ...(accountId && { id: { not: accountId } }) }, data: { [role]: false } }),
    ...(accountId ? [prisma.treasuryAccount.update({ where: { id: accountId }, data: { [role]: true }, select: { id: true } })] : []),
  ]);
  return accountId;
}

/**
 * Account of collection a new document copies from another one (a copy, the model of a recurring invoice, an invoice it
 * issues): that account while it is open, else the account of collection by default.
 * @param {string | null} accountId Account of the document copied.
 * @returns {Promise<string | null>} Account of collection of the new document.
 */
export async function copiedCollectionAccount(accountId: string | null): Promise<string | null> {
  const open = accountId ? await prisma.treasuryAccount.findFirst({ where: { id: accountId, archivedAt: null }, select: { id: true } }) : null;
  return open ? open.id : accountWithRole('defaultCollection');
}
