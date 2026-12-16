import { ACCOUNTING_DOCUMENT_TYPES, companyProfileSchema, documentNumber, type AccountingDocumentType, type CompanyProfileInput } from '@ordo/shared';
import { prisma } from '../../db';
import type { CompanyProfile } from '../../generated/prisma/client';
import { clientError } from '../../graphql/errors';
import { deleteAttachment, storeAttachment } from '../core/attachments';
import { currentWorkspaceId } from '../../workspace-context';
import { requirePro } from '../workspaces/current-workspace';
import { checkedPatch, givenColumns } from '../core/patch';
import { CATEGORY_ID, categoryIdsOf, relinkRows } from '../core/relations';
import type { ReportIssuer } from '../core/pdf-report';
import { currentWorkspaceFields } from '../workspaces/current-workspace';

/**
 * The user's business profile (created empty on first access).
 * @returns {Promise<CompanyProfile>} Profile.
 */
export async function getCompanyProfile(): Promise<CompanyProfile> {
  return prisma.companyProfile.upsert({ where: { workspaceId: currentWorkspaceId() }, create: {}, update: {} });
}

/** Treasury categories set for the payments of invoices (money in) and the refunds of credit notes (money out). */
export interface InvoiceCategories {
  invoiceCategoryIds: string[];
  creditNoteCategoryIds: string[];
}

/**
 * Treasury categories set for the payments of invoices and the refunds of credit notes, each a set (none: no category).
 * @returns {Promise<InvoiceCategories>} Categories.
 */
export async function invoiceCategories(): Promise<InvoiceCategories> {
  // eslint-disable-next-line no-restricted-syntax -- invoiceCategories itself.
  const company = await prisma.companyProfile.findFirst({ select: { invoiceCategories: CATEGORY_ID, creditNoteCategories: CATEGORY_ID } });
  return { invoiceCategoryIds: categoryIdsOf(company?.invoiceCategories ?? []), creditNoteCategoryIds: categoryIdsOf(company?.creditNoteCategories ?? []) };
}

/**
 * Writes the sets of treasury categories of the payments of invoices and of the refunds of credit notes, checked by the
 * treasury; only the sets given are written (the profile is created empty on first access).
 * @param {Partial<InvoiceCategories>} sets Sets given (undefined: unchanged).
 * @returns {Promise<void>}
 */
export async function setInvoiceCategorySets(sets: Partial<InvoiceCategories>): Promise<void> {
  const company = await getCompanyProfile();
  const data = {
    ...(sets.invoiceCategoryIds && { invoiceCategories: relinkRows('categoryId', sets.invoiceCategoryIds) }),
    ...(sets.creditNoteCategoryIds && { creditNoteCategories: relinkRows('categoryId', sets.creditNoteCategoryIds) }),
  };
  if (Object.keys(data).length) await prisma.companyProfile.update({ where: { id: company.id }, data });
}

/**
 * Changes some fields of the business profile (`undefined`: unchanged), checked as the whole profile; only those
 * written.
 * @param {Partial<CompanyProfileInput>} changes Fields given.
 * @returns {Promise<CompanyProfile>} Profile.
 */
export async function updateCompanyProfile(changes: Partial<CompanyProfileInput>): Promise<CompanyProfile> {
  requirePro('société');
  const profile = await getCompanyProfile();
  const { id: _id, workspaceId: _workspace, updatedAt: _updatedAt, logoId: _logoId, ...fields } = profile;
  const stored = { ...fields, address: fields.address as CompanyProfileInput['address'], iban: fields.iban ?? '', bic: fields.bic ?? '' };
  const { values } = checkedPatch(companyProfileSchema, stored, changes);
  return prisma.companyProfile.update({ where: { workspaceId: currentWorkspaceId() }, data: givenColumns({ ...values, address: values.address ?? undefined }, changes) });
}

/**
 * Sets (PNG or JPEG, for the PDF documents) or removes the logo.
 * @param {File | null} file Image, or null to remove it.
 * @returns {Promise<CompanyProfile>} Profile.
 */
export async function setCompanyLogo(file: File | null): Promise<CompanyProfile> {
  requirePro('société');
  const profile = await getCompanyProfile();
  let logoId: string | null = null;
  if (file) {
    const stored = await storeAttachment(file);
    if (stored.mimeType !== 'image/png' && stored.mimeType !== 'image/jpeg') {
      await deleteAttachment(stored.id, true);
      throw clientError('BAD_USER_INPUT', 'Logo en PNG ou JPEG uniquement.');
    }
    logoId = stored.id;
  }
  const updated = await prisma.companyProfile.update({ where: { workspaceId: currentWorkspaceId() }, data: { logoId } });
  // The former logo stays while a final document prints it.
  if (profile.logoId && !(await prisma.accountingDocument.count({ where: { logoId: profile.logoId } }))) await deleteAttachment(profile.logoId, true);
  return updated;
}

export interface SequenceInfo {
  type: AccountingDocumentType;
  year: number;
  nextNumber: number;
  /** Lowest allowed next number: the numbers already given cannot be given again. */
  minimum: number;
}

/**
 * Highest counter already given to a final document of a type in a year (imported documents included).
 * @param {AccountingDocumentType} type Type.
 * @param {number} year Year.
 * @returns {Promise<number>} Counter, 0 when none.
 */
export async function usedCounter(type: AccountingDocumentType, year: number): Promise<number> {
  const rows = await prisma.$queryRaw<{ max: number | null }[]>`
    SELECT MAX("counter") AS max FROM "AccountingDocument" WHERE "workspaceId" = ${currentWorkspaceId()} AND "type"::text = ${type} AND "year" = ${year} AND "counter" IS NOT NULL`;
  // Imported documents numbered in the same format count too: Ordo goes on after them.
  const prefix = documentNumber(type, year, 0).slice(0, -5);
  const imported = await prisma.importedDocument.findMany({ where: { type, number: { startsWith: prefix } }, select: { number: true } });
  const importedMax = Math.max(
    0,
    ...imported
      .map((item) => item.number.slice(prefix.length))
      .filter((digits) => /^\d{5}$/.test(digits))
      .map(Number),
  );
  return Math.max(Number(rows[0]?.max ?? 0), importedMax);
}

/**
 * Numbering of the document types for a year: next numbers and their minimums.
 * @param {number} year Year.
 * @returns {Promise<SequenceInfo[]>} Sequences.
 */
export async function documentSequences(year: number): Promise<SequenceInfo[]> {
  const stored = await prisma.documentSequence.findMany({ where: { year } });
  return Promise.all(
    ACCOUNTING_DOCUMENT_TYPES.map(async (type) => {
      const minimum = (await usedCounter(type, year)) + 1;
      const nextNumber = stored.find((item) => item.type === type)?.nextNumber ?? 1;
      return { type, year, nextNumber: Math.max(nextNumber, minimum), minimum };
    }),
  );
}

/**
 * Sets the number the next final document of a type will get in a year (to continue a numbering started
 * elsewhere). It cannot go back below the numbers already given.
 * @param {AccountingDocumentType} type Type.
 * @param {number} year Year.
 * @param {number} nextNumber Next counter.
 * @returns {Promise<void>}
 */
export async function setSequenceStart(type: AccountingDocumentType, year: number, nextNumber: number): Promise<void> {
  requirePro('facturation');
  if (!Number.isInteger(nextNumber) || nextNumber < 1 || nextNumber > 99_999) {
    throw clientError('BAD_USER_INPUT', 'Numéro invalide (1 à 99 999).');
  }
  const minimum = (await usedCounter(type, year)) + 1;
  if (nextNumber < minimum) throw clientError('BAD_USER_INPUT', `Les numéros jusqu’à ${minimum - 1} sont déjà attribués.`);
  await prisma.documentSequence.upsert({
    where: { workspaceId_type_year: { workspaceId: currentWorkspaceId(), type, year } },
    create: { type, year, nextNumber },
    update: { nextNumber },
  });
}

/**
 * Issuer of the reports (`startReport`): the company with its logo (professional workspace), or else the workspace.
 * @returns {Promise<ReportIssuer>} Name and logo.
 */
export async function reportIssuer(): Promise<ReportIssuer> {
  const company = await prisma.companyProfile.findUnique({ where: { workspaceId: currentWorkspaceId() }, select: { logoId: true } });
  const logo = company?.logoId ? await prisma.attachment.findUnique({ where: { id: company.logoId }, select: { data: true } }) : null;
  return { name: await issuerName(), logo: logo ? Buffer.from(logo.data) : null };
}

/**
 * Name the exports bear: the company (professional workspace), or else the workspace.
 * @returns {Promise<string>} Name.
 */
export async function issuerName(): Promise<string> {
  const company = await prisma.companyProfile.findUnique({ where: { workspaceId: currentWorkspaceId() }, select: { name: true } });
  return company?.name.trim() || (await currentWorkspaceFields({ label: true })).label || 'Ordo';
}
