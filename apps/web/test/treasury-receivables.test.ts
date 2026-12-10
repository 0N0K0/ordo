import { describe, expect, it } from 'vitest';
import type { ProjectionItem } from '../src/features/treasury/api';
import { receivablesOf } from '../src/features/treasury/lib/receivables';

/**
 * An expected movement of the projection.
 * @param {ProjectionItem['kind']} kind Kind.
 * @param {number} amount Amount.
 * @param {boolean} [overdue] Late. Optional.
 * @returns {ProjectionItem} Movement.
 */
const item = (kind: ProjectionItem['kind'], amount: number, overdue = false) => ({ kind, amount, overdue, date: '2026-12-10', label: kind }) as unknown as ProjectionItem;

describe('receivablesOf', () => {
  it('counts the invoices of Ordo and the imported ones still due, not the credit notes, recurring invoices nor forecasts', () => {
    const items = [item('INVOICE', 100), item('IMPORTED', 50), item('CREDIT_NOTE', -30), item('RECURRING_INVOICE', 200), item('FORECAST', 400), item('ACTUAL', 70)];
    expect(receivablesOf(items).receivable).toBe(150);
  });

  it('counts as late the expected money in past due, a forecast or a payment out left out', () => {
    const items = [item('INVOICE', 100, true), item('IMPORTED', 50, true), item('INVOICE', 20), item('FORECAST', 400, true), item('IMPORTED', -10, true)];
    const { late, lateTotal, receivable } = receivablesOf(items);
    expect(late.map((entry) => entry.amount)).toEqual([100, 50]);
    expect(lateTotal).toBe(150);
    // The late ones are part of the money to cash in.
    expect(receivable).toBe(170);
  });

  it('counts as late an invoice without due date expected on its issue date, and an imported invoice past due', () => {
    // The projection expects a document without due date on its issue date: passed, it is late.
    const withoutDueDate = { ...item('INVOICE', 300, true), dueDate: '2026-11-10' } as ProjectionItem;
    const imported = { ...item('IMPORTED', 100, true), dueDate: '2026-11-15' } as ProjectionItem;
    const { late, lateTotal, receivable } = receivablesOf([withoutDueDate, imported, item('IMPORTED', -50, true)]);
    expect(late).toEqual([withoutDueDate, imported]);
    expect(lateTotal).toBe(400);
    expect(receivable).toBe(400);
  });

  it('is zero without expected movements', () => {
    expect(receivablesOf([])).toEqual({ receivable: 0, late: [], lateTotal: 0 });
  });
});
