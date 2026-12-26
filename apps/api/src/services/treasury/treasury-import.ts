import { parseDay, statementImportSchema, type StatementImportInput } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { clientError, IMPORT_TIMEOUT_REFUSAL, orNotFound, parseInput, rethrowTimeout } from '../../graphql/errors';
import { realizeForecast } from './treasury';
import { tickCardDebitOnce } from './treasury-cards';
import { lockEntries } from './treasury-locks';
import { assertActive } from '../core/archive';
import { toDecimal } from '../core/decimal';
import { toJson } from '../core/json';

/** Refusal of realizing, from the statement of an account, a forecast on a card of another account. */
export const CARD_OF_OTHER_ACCOUNT = 'Une prévision sur une carte d’un autre compte ne se réalise pas depuis ce relevé.';

/** Refusal of ticking, from the statement of an account, the debit of a card of another account. */
export const CARD_DEBIT_OF_OTHER_ACCOUNT = 'Le prélèvement d’une carte d’un autre compte ne se coche pas depuis ce relevé.';

/** Refusal of a debit of a card ticked « prélèvement effectué » already (since the preview). */
export const CARD_DEBIT_DONE_ALREADY = 'Ce prélèvement de carte est déjà coché « prélèvement effectué ».';

/** What an import did: entries created, forecasts realized, debits of cards ticked. */
export interface StatementImported {
  created: number;
  realized: number;
  debited: number;
}

/** Time an import may take before it is rolled back (a statement of a few thousand operations). */
const STATEMENT_IMPORT_TIMEOUT = 120_000;

/**
 * Imports the operations of a bank statement into an account (chosen and checked in the preview): each one
 * realizes its forecast, or is the debit of a deferred debit card (its month ticked « prélèvement effectué » on its
 * day, no entry created), or becomes a new actual entry, to categorize or split afterwards. The column mapping is
 * kept on the account for its next statements. All or nothing: one operation refused, none is imported.
 * @param {StatementImportInput} input Account, mapping and operations.
 * @returns {Promise<StatementImported>} Entries created, forecasts realized, debits of cards ticked.
 */
export async function importStatement(input: StatementImportInput): Promise<StatementImported> {
  const data = parseInput(statementImportSchema, input);
  // All or nothing: an operation refused (a forecast realized elsewhere since the preview…) leaves the account as it
  // was, so that the statement can be imported again without any entry twice.
  return inTransaction(() => importedRows(data), STATEMENT_IMPORT_TIMEOUT).catch((error: unknown) => rethrowTimeout(error, IMPORT_TIMEOUT_REFUSAL));
}

/**
 * Ticks the month of a card « prélèvement effectué » on the day of the operation of a statement that is its debit: the
 * card exists (archived or not), is debited from the account of the statement, and the month is not ticked already
 * (`tickCardDebitOnce`).
 * @param {string} accountId Account of the statement.
 * @param {{ cardId: string, month: string }} debit Card and month debited.
 * @param {string} date Day of the operation.
 * @returns {Promise<void>}
 */
async function tickCardDebit(accountId: string, debit: { cardId: string; month: string }, date: string): Promise<void> {
  const card = await orNotFound(prisma.treasuryCard.findUnique({ where: { id: debit.cardId }, select: { accountId: true } }), 'Carte');
  if (card.accountId !== accountId) throw clientError('BAD_USER_INPUT', CARD_DEBIT_OF_OTHER_ACCOUNT);
  await tickCardDebitOnce({ ...debit, date }, CARD_DEBIT_DONE_ALREADY);
}

/**
 * Writes the operations of a statement (`importStatement`, in its transaction).
 * @param {ReturnType<typeof statementImportSchema.parse>} data Account, mapping and operations, checked.
 * @returns {Promise<StatementImported>} Entries created, forecasts realized, debits of cards ticked.
 */
async function importedRows(data: ReturnType<typeof statementImportSchema.parse>): Promise<StatementImported> {
  await assertActive(prisma.treasuryAccount, data.accountId, 'Compte');
  if (data.mapping) await prisma.treasuryAccount.update({ where: { id: data.accountId }, data: { csvMapping: toJson(data.mapping) } });
  // Every forecast of the statement locked once, in the order of their ids, before any is realized (each realization
  // locks only its own then: already held).
  await lockEntries(data.rows.map((row) => row.forecastId));
  let created = 0;
  let realized = 0;
  let debited = 0;
  for (const row of data.rows) {
    if (row.cardDebit) {
      await tickCardDebit(data.accountId, row.cardDebit, row.date);
      debited += 1;
      continue;
    }
    if (row.forecastId) {
      const entry = await realizeForecast(row.forecastId, row.occurrence ?? row.date, { date: row.date, amount: row.amount });
      // A forecast on a card of another account: its account is the card's.
      if (entry.cardId && entry.accountId !== data.accountId) throw clientError('BAD_USER_INPUT', CARD_OF_OTHER_ACCOUNT);
      // The bank label is kept with the realized forecast's own; on another account than the forecast's, no longer what
      // was ticked off.
      await prisma.treasuryEntry.update({
        where: { id: entry.id },
        data: { accountId: data.accountId, note: [entry.note, `Relevé : ${row.label}`].filter(Boolean).join('\n'), ...(entry.accountId !== data.accountId && { pointed: false }) },
      });
      realized += 1;
      continue;
    }
    await prisma.treasuryEntry.create({
      data: { accountId: data.accountId, status: 'ACTUAL', date: parseDay(row.date), valueDate: parseDay(row.date), label: row.label, amount: toDecimal(row.amount) },
    });
    created += 1;
  }
  return { created, realized, debited };
}
