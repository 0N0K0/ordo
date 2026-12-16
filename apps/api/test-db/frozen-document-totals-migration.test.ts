import { describe, expect, it } from 'vitest';
import { computeTotals, sumOf, toCents, type AccountingLineInput, type DiscountType } from '@ordo/shared';
import type { Prisma } from '../src/generated/prisma/client';
import { freshWorkspace } from './database';
import { MIGRATION_TEST_TIMEOUT, migratedRows, undoneOnError } from './migration-run';

// The migration that freezes the totals of the final documents: its own SQL (read from the migration file, never copied
// here) run over documents written as they were before it, on the database as it was right before it, all in one
// transaction rolled back afterwards (`migratedRows`; nothing stays). What it stores is what the app computes
// (`computeTotals`) from the same lines.

/** Folder of the migration tested. */
const MIGRATION = '20261216100000_frozen_document_totals';

/** A line of a document of the test. */
type Line = Pick<AccountingLineInput, 'kind' | 'quantity' | 'unitPrice' | 'vatRate' | 'discountType' | 'discountValue'>;

/** A document of the test. */
interface Doc {
  id: string;
  status: 'FINAL' | 'DRAFT' | 'TEMPLATE';
  vatApplicable: boolean;
  globalDiscountType: DiscountType | null;
  globalDiscountValue: number | null;
  lines: Line[];
}

/**
 * A line of a kind, of a quantity, a unit price and a rate, and its discount.
 * @param {Line['kind']} kind Kind.
 * @param {number} quantity Quantity.
 * @param {number} unitPrice Unit price.
 * @param {number} vatRate VAT rate.
 * @param {[DiscountType, number]} [discount] Discount. Optional.
 * @returns {Line} Line.
 */
const line = (kind: Line['kind'], quantity: number, unitPrice: number, vatRate: number, discount?: [DiscountType, number]): Line => ({
  kind,
  quantity,
  unitPrice,
  vatRate,
  discountType: discount?.[0] ?? null,
  discountValue: discount?.[1] ?? null,
});

/** Documents of before: every kind of line, the roundings of a half, the overall discount spread, deductions. */
const DOCUMENTS: Doc[] = [
  {
    id: 'f-mixed',
    status: 'FINAL',
    vatApplicable: true,
    globalDiscountType: 'PERCENT',
    globalDiscountValue: 7.5,
    lines: [
      line('ITEM', 3, 0.725, 20, ['PERCENT', 10]),
      line('ITEM', 1, 1.005, 5.5, ['AMOUNT', 0.33]),
      line('ITEM', 2, 100, 10),
      line('TEXT', 1, 0, 0),
      line('DISBURSEMENT', 1, 12.34, 0),
      line('DEDUCTION', 1, 50, 20),
      line('ITEM', 7, 13.33333, 2.1),
    ],
  },
  { id: 'f-no-vat', status: 'FINAL', vatApplicable: false, globalDiscountType: 'AMOUNT', globalDiscountValue: 3.333, lines: [line('ITEM', 1, 99.99, 20), line('ITEM', 3, 12.5, 10)] },
  // The lowest rate has only a deduction: it takes the rest of the overall discount.
  { id: 'f-deduction-last', status: 'FINAL', vatApplicable: true, globalDiscountType: 'AMOUNT', globalDiscountValue: 5, lines: [line('ITEM', 1, 100, 20), line('ITEM', 1, 33.33, 10), line('DEDUCTION', 1, 10, 5.5)] },
  // A base of −0,25 € at 10 %: −2,5 cents, a half rounded up (−2).
  { id: 'f-negative-half', status: 'FINAL', vatApplicable: true, globalDiscountType: null, globalDiscountValue: null, lines: [line('ITEM', 1, 1, 10), line('DEDUCTION', 1, 1.25, 10)] },
  // A discount larger than the line, an overall discount of 100 %, a discount of 1,005 € (100,49… cents once a floating number).
  { id: 'f-discounts', status: 'FINAL', vatApplicable: true, globalDiscountType: 'PERCENT', globalDiscountValue: 100, lines: [line('ITEM', 1, 10, 20, ['AMOUNT', 50]), line('ITEM', 2, 4, 20, ['AMOUNT', 1.005])] },
  { id: 'f-draft', status: 'DRAFT', vatApplicable: true, globalDiscountType: null, globalDiscountValue: null, lines: [line('ITEM', 1, 10, 20)] },
  { id: 'f-template', status: 'TEMPLATE', vatApplicable: true, globalDiscountType: null, globalDiscountValue: null, lines: [line('ITEM', 1, 10, 20)] },
];

/** A document read after the migration. */
interface DocumentRow {
  id: string;
  itemsNet: string | null;
  globalDiscount: string | null;
  deductions: string | null;
  disbursements: string | null;
  vatTotals: unknown;
  totalNet: string;
  totalVat: string;
}

/** A line read after the migration. */
interface LineRow {
  documentId: string;
  position: number;
  gross: string | null;
  discount: string | null;
  net: string | null;
}

/**
 * Cents of a stored amount (null kept).
 * @param {string | null} value Stored amount.
 * @returns {number | null} Cents.
 */
const cents = (value: string | null) => (value === null ? null : toCents(Number(value)));

describe('migration des totaux figés des documents définitifs', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('stores on each final document and its lines the totals the app computes, nothing on drafts and models; then refuses a final document without them', async () => {
    const { id: workspaceId } = await freshWorkspace();
    const after = await migratedRows(
      MIGRATION,
      async (tx: Prisma.TransactionClient) => {
        await tx.$executeRawUnsafe(`INSERT INTO "Client" ("id", "name", "updatedAt", "workspaceId") VALUES ('f-client', 'Boulangerie Martin', now(), $1)`, workspaceId);
        for (const document of DOCUMENTS) {
          await tx.$executeRawUnsafe(
            `INSERT INTO "AccountingDocument" ("id", "type", "status", "issueDate", "clientId", "vatApplicable", "globalDiscountType", "globalDiscountValue", "totalNet", "totalVat", "totalGross", "updatedAt", "workspaceId")
             VALUES ($1, 'INVOICE', $2::"AccountingDocumentStatus", '2026-11-02', 'f-client', $3, $4::"DiscountType", $5, $6, $7, $8, now(), $9)`,
            document.id,
            document.status,
            document.vatApplicable,
            document.globalDiscountType,
            document.globalDiscountValue,
            // The totals stored by the app at the last save.
            computeTotals(document).totalNet / 100,
            computeTotals(document).totalVat / 100,
            computeTotals(document).totalGross / 100,
            workspaceId,
          );
          for (const [position, item] of document.lines.entries()) {
            await tx.$executeRawUnsafe(
              `INSERT INTO "AccountingLine" ("id", "documentId", "position", "kind", "label", "quantity", "unitPrice", "vatRate", "discountType", "discountValue", "workspaceId")
               VALUES ($1, $2, $3, $4::"AccountingLineKind", 'Ligne', $5, $6, $7, $8::"DiscountType", $9, $10)`,
              `${document.id}-${position}`,
              document.id,
              position,
              item.kind,
              item.quantity,
              item.unitPrice,
              item.vatRate,
              item.discountType,
              item.discountValue,
              workspaceId,
            );
          }
        }
      },
      async (tx) => {
        const documents = await tx.$queryRawUnsafe<DocumentRow[]>(
          `SELECT "id", "itemsNet"::text AS "itemsNet", "globalDiscount"::text AS "globalDiscount", "deductions"::text AS "deductions", "disbursements"::text AS "disbursements", "vatTotals",
                  "totalNet"::text AS "totalNet", "totalVat"::text AS "totalVat"
           FROM "AccountingDocument" WHERE "workspaceId" = $1 ORDER BY "id"`,
          workspaceId,
        );
        const lines = await tx.$queryRawUnsafe<LineRow[]>(
          `SELECT "documentId", "position", "gross"::text AS "gross", "discount"::text AS "discount", "net"::text AS "net" FROM "AccountingLine" WHERE "workspaceId" = $1 ORDER BY "documentId", "position"`,
          workspaceId,
        );
        /**
         * Runs a statement, telling whether a check of the database refused it.
         * @param {string} sql Statement.
         * @param {RegExp} check Name of the check expected.
         * @returns {Promise<string>} « refused » or what happened.
         */
        const refusal = (sql: string, check: RegExp) =>
          undoneOnError(tx, () => tx.$executeRawUnsafe(sql)).then(
            () => 'accepted',
            (error: Error) => (check.test(error.message) ? 'refused' : error.message),
          );
        return {
          documents,
          lines,
          finalWithout: await refusal(`UPDATE "AccountingDocument" SET "status" = 'FINAL' WHERE "id" = 'f-draft'`, /AccountingDocument_frozen_totals_check/),
          draftWith: await refusal(`UPDATE "AccountingDocument" SET "status" = 'DRAFT' WHERE "id" = 'f-mixed'`, /AccountingDocument_frozen_totals_check/),
          lineHalf: await refusal(`UPDATE "AccountingLine" SET "net" = NULL WHERE "id" = 'f-mixed-0'`, /AccountingLine_frozen_amounts_check/),
        };
      },
    );
    for (const document of DOCUMENTS) {
      const row = after.documents.find((item) => item.id === document.id);
      const lines = after.lines.filter((item) => item.documentId === document.id);
      if (document.status !== 'FINAL') {
        expect(row).toMatchObject({ id: document.id, itemsNet: null, globalDiscount: null, deductions: null, disbursements: null, vatTotals: null });
        expect(lines.every((item) => item.gross === null && item.discount === null && item.net === null)).toBe(true);
        continue;
      }
      const totals = computeTotals(document);
      expect({ id: document.id, lines: lines.map((item) => ({ gross: cents(item.gross), discount: cents(item.discount), net: cents(item.net) })) }).toEqual({ id: document.id, lines: totals.lines });
      expect({ id: document.id, itemsNet: cents(row!.itemsNet), globalDiscount: cents(row!.globalDiscount), deductions: cents(row!.deductions), disbursements: cents(row!.disbursements), vat: row!.vatTotals }).toEqual({
        id: document.id,
        itemsNet: totals.itemsNet,
        globalDiscount: totals.globalDiscount,
        deductions: totals.deductions,
        disbursements: totals.disbursements,
        vat: totals.vat,
      });
      // Its totals kept agree with what is frozen.
      const vat = row!.vatTotals as { vat: number }[];
      expect([cents(row!.totalNet), cents(row!.totalVat)]).toEqual([totals.itemsNet - totals.globalDiscount - totals.deductions, sumOf(vat, (item) => item.vat)]);
    }
    // The half of a cent of a negative base rounded as the app rounds it.
    expect(after.documents.find((item) => item.id === 'f-negative-half')?.vatTotals).toEqual([{ rate: 10, base: -25, vat: -2 }]);
    expect(after.finalWithout).toBe('refused');
    expect(after.draftWith).toBe('refused');
    expect(after.lineHalf).toBe('refused');
  });
});
