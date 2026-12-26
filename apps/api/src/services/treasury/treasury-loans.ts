import { forecastOccurrences, formatDay, fromCents, LEVEL, lineCents } from '@ordo/shared';
import type { TreasuryEntryStatus } from '../../generated/prisma/client';
import { prisma } from '../../db';
import { fromDecimal } from '../core/decimal';
import { NOT_DRAFT } from '../core/drafts';
import { BY_POSITION } from '../core/ordering';
import { occurringForecast, REALIZATIONS } from './treasury-occurrences';

/** A loan line: money lent or borrowed, or repaid, with a relation; of an actual entry, or of an occurrence of a forecast. */
export interface LoanItem {
  lineId: string;
  entryId: string;
  /** Actual (done) or forecast (expected). */
  status: TreasuryEntryStatus;
  /** Day of the line: its own or its entry's (actual); the day of the occurrence expected (forecast, overdue ones included). */
  date: string;
  /** Label of the entry, and of the line if any. */
  label: string;
  /** Signed amount of the line: negative when money went out (lent, or a debt repaid); of a forecast, what is still expected of it. */
  amount: number;
}

/** Loans with a relation, both ways. */
export interface RelationLoans {
  relationId: string;
  /** What the relation owes (positive) or is owed (negative), of the actual lines. */
  balance: number;
  /** The same, of the forecast lines still expected. */
  forecastBalance: number;
  /** Actual and forecast together. */
  totalBalance: number;
  /** Money that went out to them (lent, or debts repaid) and came in from them (borrowed, or loans repaid back), actual and forecast. */
  out: number;
  in: number;
  items: LoanItem[];
}

/** Sums of a relation, in cents, while its lines are read. */
type LoanSums = { relationId: string; balance: number; forecastBalance: number; out: number; in: number; items: LoanItem[] };

/**
 * Loans with the relations, both ways, from the lines marked as loans: those of the actual entries, and those of the
 * forecasts (archived ones included, as everywhere, drafts left out; of the open accounts, as the forecast of all accounts reads them) for each occurrence still
 * expected until `until`, overdue ones included (`forecastOccurrences`: a part realized by an actual entry or a line of
 * one counts as actual only). Money out to a relation lends to it (or repays it), money in from it borrows (or is
 * repaid). The balances say who owes whom: of the actual lines, of the forecast ones, of both.
 * @param {string} today Today: the forecast occurrences overdue before it are kept.
 * @param {string} until Last day of the forecast occurrences.
 * @returns {Promise<RelationLoans[]>} Loans by relation, largest total balance first.
 */
export async function relationLoans(today: string, until: string): Promise<RelationLoans[]> {
  const [lines, forecasts] = await Promise.all([
    prisma.treasuryEntryLine.findMany({
      where: { loan: true, relationId: { not: null }, entry: { status: 'ACTUAL' } },
      select: { id: true, label: true, mode: true, value: true, date: true, relationId: true, entry: { select: { id: true, label: true, date: true, amount: true } } },
    }),
    prisma.treasuryEntry.findMany({
      where: { status: 'FORECAST', ...NOT_DRAFT, account: { archivedAt: null }, lines: { some: { loan: true, relationId: { not: null } } } },
      select: {
        id: true,
        label: true,
        date: true,
        amount: true,
        recurrence: true,
        exceptions: true,
        ...REALIZATIONS,
        lines: { orderBy: BY_POSITION, select: { id: true, label: true, mode: true, value: true, loan: true, relationId: true } },
      },
    }),
  ]);
  const byRelation = new Map<string, LoanSums>();
  /**
   * Adds a loan line to its relation.
   * @param {string} relationId Relation.
   * @param {number} cents Signed amount, in cents.
   * @param {Omit<LoanItem, 'amount'>} item The line, its amount apart.
   * @returns {void}
   */
  const add = (relationId: string, cents: number, item: Omit<LoanItem, 'amount'>) => {
    const loans = byRelation.get(relationId) ?? { relationId, balance: 0, forecastBalance: 0, out: 0, in: 0, items: [] };
    if (item.status === 'ACTUAL') loans.balance -= cents;
    else loans.forecastBalance -= cents;
    if (cents < 0) loans.out -= cents;
    else loans.in += cents;
    loans.items.push({ ...item, amount: fromCents(cents) });
    byRelation.set(relationId, loans);
  };
  for (const line of lines) {
    const cents = lineCents(fromDecimal(line.entry.amount), { mode: line.mode, value: fromDecimal(line.value) });
    add(line.relationId!, cents, {
      lineId: line.id,
      entryId: line.entry.id,
      status: 'ACTUAL',
      date: formatDay(line.date ?? line.entry.date),
      label: [line.entry.label, line.label].filter(Boolean).join(LEVEL),
    });
  }
  for (const forecast of forecasts) {
    // Each occurrence still expected, its loan lines not realized (`pending.lines`, in the order of the lines).
    for (const { date, pending } of forecastOccurrences(occurringForecast(forecast), today, until, true)) {
      forecast.lines.forEach((line, index) => {
        const cents = pending.lines[index];
        if (!line.loan || !line.relationId || cents == null) return;
        add(line.relationId, cents, { lineId: line.id, entryId: forecast.id, status: 'FORECAST', date, label: [forecast.label, line.label].filter(Boolean).join(LEVEL) });
      });
    }
  }
  return [...byRelation.values()]
    .map((loans) => ({
      relationId: loans.relationId,
      balance: fromCents(loans.balance),
      forecastBalance: fromCents(loans.forecastBalance),
      totalBalance: fromCents(loans.balance + loans.forecastBalance),
      out: fromCents(loans.out),
      in: fromCents(loans.in),
      items: loans.items.sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .sort((a, b) => Math.abs(b.totalBalance) - Math.abs(a.totalBalance));
}
