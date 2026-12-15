import { prisma } from '../../db';
import { toDecimal } from '../core/decimal';
import { connectIds } from '../core/relations';

/** Actual entry paying an invoice or refunding a credit note, checked by the invoicing. */
export interface PaymentEntry {
  accountId: string;
  /** Day (also its value date). */
  date: Date;
  label: string;
  /** Signed: negative for a refund. */
  amount: number;
  categoryIds: string[];
  methodId: string | null;
  clientId: string | null;
  projectId: string | null;
  /** Document settled. */
  documentId: string;
  /** Amount settled, positive. */
  settled: number;
}

/**
 * Creates the actual entry that pays an invoice or refunds a credit note, settling it (the payment status of the
 * document is recomputed by the caller).
 * @param {PaymentEntry} payment Entry.
 * @returns {Promise<void>}
 */
export async function createPaymentEntry(payment: PaymentEntry): Promise<void> {
  await prisma.treasuryEntry.create({
    data: {
      accountId: payment.accountId,
      status: 'ACTUAL',
      date: payment.date,
      valueDate: payment.date,
      label: payment.label,
      amount: toDecimal(payment.amount),
      categories: { connect: connectIds(payment.categoryIds) },
      methodId: payment.methodId,
      clientId: payment.clientId,
      projectId: payment.projectId,
      allocations: { create: { documentId: payment.documentId, amount: toDecimal(payment.settled) } },
    },
  });
}
