import {
  addDays,
  capitalize,
  collator,
  countOf,
  daySchema,
  endAfter,
  formatDay,
  formatOptionalDay,
  formatMoney,
  fromCents,
  longDayText,
  mapById,
  monthOfDate,
  monthOfDay,
  monthText,
  linkedEntryTotals,
  type LinkableEntry,
  type TreasuryLineMode,
  parseDay,
  pathOf,
  plural,
  printedDay,
  splitAmounts,
  splitPayers,
  sumOf,
  toCents,
} from '@ordo/shared';
import { ENTRY_LINKS, LINE_LINKS, lineEntryIds, linkedBothWays, linkingLineIds, type LinksBothWays } from './treasury-links';
import { z } from 'zod';
import { prisma } from '../../db';
import { BY_POSITION } from '../core/ordering';
import { clientError, notFound, parseInput } from '../../graphql/errors';
import { accountBalances } from './treasury';
import { cardDebitLabel, cardDebits } from './treasury-cards';
import { PDF_TABLE, PDF_TEXT, REPORT_MARGIN, type ReportFile, startReport, writeHeading } from '../core/pdf-report';
import { issuerName, reportIssuer } from '../accounting/company';
import { decimalCents, fromDecimal, toDecimal } from '../core/decimal';
import { CATEGORY_ID, categoryIdsOf } from '../core/relations';

/** Period (and account) of a statement. */
const statementSchema = z
  .object({
    from: daySchema('Date de début invalide.'),
    to: daySchema('Date de fin invalide.'),
    /** One account, or all of them. */
    accountId: z.string().nullable(),
  })
  .refine(...endAfter('from', 'to'))
  .refine((period) => period.to <= addDays(period.from, 366 * 10), { path: ['to'], message: 'Dix ans au plus.' });
type StatementInput = z.input<typeof statementSchema>;

// Money in green, money out orange, as on screen.
const COLORS = { ...PDF_TEXT, ...PDF_TABLE, month: PDF_TABLE.group, in: '#2b8a3e', out: '#e8590c' };
const PAD = 4;
const FONT_SIZE = 7.5;

/**
 * Printed amount.
 * @param {number} cents Amount, in cents.
 * @returns {string} Amount in euros.
 */
const money = (cents: number) => formatMoney(cents);

/** Column of the statement table. */
interface Column {
  label: string;
  width: number;
  align: 'left' | 'right';
}

/** An entry of the statement with its links and lines. */
type StatementEntry = {
  id: string;
  date: Date;
  amount: { toNumber(): number };
  links: readonly { toId: string }[];
  linkedBy: readonly { fromId: string }[];
  linkedByLines: readonly { lineId: string }[];
  lines: (LinksBothWays & { id: string; mode: TreasuryLineMode; value: { toNumber(): number }; date: Date | null; linkedEntries: readonly { entryId: string }[] })[];
};

/**
 * Ids as the offset of linked money in and out reads them (`{ id }`).
 * @param {readonly string[]} ids Ids.
 * @returns {{ id: string }[]} Rows.
 */
const asRows = (ids: readonly string[]) => ids.map((id) => ({ id }));

/**
 * An entry of the statement as the offset of linked money in and out reads it: links of either side, amounts in euros.
 * @param {StatementEntry} entry Entry, with its links and lines.
 * @returns {LinkableEntry} Entry with its links.
 */
export function linkableEntry(entry: StatementEntry): LinkableEntry {
  return {
    id: entry.id,
    date: formatDay(entry.date),
    amount: fromDecimal(entry.amount),
    linkedEntries: asRows(linkedBothWays(entry)),
    linkedByLines: asRows(linkingLineIds(entry)),
    lines: entry.lines.map((line) => ({
      id: line.id,
      mode: line.mode,
      value: fromDecimal(line.value),
      date: formatOptionalDay(line.date),
      linkedLines: asRows(linkedBothWays(line)),
      linkedEntries: asRows(lineEntryIds(line)),
    })),
  };
}

/**
 * PDF (A4 landscape) statement of the actual entries of a period, of one account or all: opening balance,
 * entries by execution date with payer or payee, category, method, documents settled, linked entries and
 * supporting documents, their split under them (a muted row per line, and what the lines leave),
 * money out, money in and running balance, a subtotal per month over several months, and the closing balance.
 * Forecasts are left out. The running balance only counts an entry from the opening date of its account, and
 * an account opened during the period adds its opening balance that day.
 * @param {StatementInput} input Period and account.
 * @returns {Promise<ReportFile>} PDF and its file name.
 */
export async function treasuryStatementPdf(input: StatementInput): Promise<ReportFile> {
  const { from, to, accountId } = parseInput(statementSchema, input);
  const accounts = await prisma.treasuryAccount.findMany({ where: accountId ? { id: accountId } : {}, orderBy: BY_POSITION });
  if (accountId && !accounts.length) throw notFound('Compte');
  if (!accounts.length) throw clientError('BAD_USER_INPUT', 'Aucun compte.');
  // Without a company (personal workspace), the statement bears the name of the workspace.
  const owner = await issuerName();
  const movements = await prisma.treasuryEntry.findMany({
    // A movement on a card: the debit of its card stands for it (below).
    where: { status: 'ACTUAL', cardId: null, accountId: { in: accounts.map((account) => account.id) }, date: { gte: parseDay(from), lte: parseDay(to) } },
    select: {
      id: true,
      accountId: true,
      date: true,
      valueDate: true,
      label: true,
      amount: true,
      account: { select: { label: true } },
      categories: CATEGORY_ID,
      context: { select: { scheduleType: { select: { label: true } } } },
      method: { select: { label: true } },
      client: { select: { name: true } },
      counterparty: { select: { name: true } },
      allocations: { select: { document: { select: { number: true } }, importedDocument: { select: { number: true } } } },
      links: { select: { toId: true, to: { select: { label: true } } } },
      linkedBy: { select: { fromId: true, from: { select: { label: true } } } },
      linkedByLines: ENTRY_LINKS.linkedByLines,
      libraryDocuments: { select: { title: true } },
      projectResources: { select: { resource: { select: { label: true } } } },
      lines: {
        orderBy: BY_POSITION,
        select: {
          id: true,
          label: true,
          mode: true,
          value: true,
          categories: CATEGORY_ID,
          loan: true,
          date: true,
          member: { select: { name: true } },
          relation: { select: { name: true } },
          counterparty: { select: { name: true } },
          context: { select: { scheduleType: { select: { label: true } } } },
          project: { select: { label: true } },
          ...LINE_LINKS,
        },
      },
    },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  // The debits of the cards ticked « prélèvement effectué » in the period, as rows of their own (no split, no link).
  const accountLabel = new Map(accounts.map((account) => [account.id, account.label]));
  const debits = await cardDebits({ accountIds: accounts.map((account) => account.id), toMonth: monthOfDay(to), done: { from, to } });
  const debitRows: typeof movements = debits.map((debit) => ({
    id: `card-${debit.cardId}-${debit.month}`,
    accountId: debit.accountId,
    account: { label: accountLabel.get(debit.accountId) ?? '' },
    date: parseDay(debit.date),
    valueDate: parseDay(debit.date),
    label: `${cardDebitLabel(debit.label)} (${monthText(debit.month)})`,
    amount: toDecimal(fromCents(debit.amount)),
    categories: [],
    context: null,
    method: null,
    client: null,
    counterparty: null,
    allocations: [],
    links: [],
    linkedBy: [],
    linkedByLines: [],
    libraryDocuments: [],
    projectResources: [],
    lines: [],
  }));
  const entries = [...movements, ...debitRows].sort((a, b) => a.date.getTime() - b.date.getTime());

  // Category paths ("Parent › Enfant").
  const categories = await prisma.category.findMany({ select: { id: true, label: true, parentId: true } });
  const categoryById = mapById(categories);
  /**
   * Full paths of some categories, one under the other.
   * @param {readonly { categoryId: string }[]} rows Links to the categories.
   * @returns {string} Paths, empty without category.
   */
  const categoryPaths = (rows: readonly { categoryId: string }[]) =>
    categoryIdsOf(rows)
      .map((id) => pathOf(categoryById, id, (category) => category.label))
      .sort(collator.compare)
      .join('\n');

  const openingDates = new Map(accounts.map((account) => [account.id, formatDay(account.openingDate)]));
  const counted = (entry: (typeof entries)[number]) => formatDay(entry.date) >= (openingDates.get(entry.accountId) ?? '');
  const opening = sumOf(await accountBalances(accounts, addDays(from, -1)), (value) => value);
  const closing = sumOf(await accountBalances(accounts, to), (value) => value);
  // Accounts opened during the period: their opening balance, that day.
  const openings = accounts
    .filter((account) => formatDay(account.openingDate) >= from && formatDay(account.openingDate) <= to)
    .map((account) => ({ day: formatDay(account.openingDate), label: account.label, amount: decimalCents(account.openingBalance) }));

  const amounts = entries.map((entry) => decimalCents(entry.amount));
  const incoming = sumOf(
    amounts.filter((amount) => amount > 0),
    (amount) => amount,
  );
  const outgoing = -sumOf(
    amounts.filter((amount) => amount < 0),
    (amount) => amount,
  );
  // Linked money in and out of the period offsetting each other, part by part (each line of a split entry apart).
  const linked = linkedEntryTotals(entries.map(linkableEntry));

  const several = accounts.length > 1;
  const { doc, top, finish } = startReport({
    title: `Relevé du ${printedDay(from)} au ${printedDay(to)}`,
    issuer: await reportIssuer(),
    filename: `Relevé ${several ? 'trésorerie' : accounts[0].label} du ${from} au ${to}`,
  });

  const pageWidth = doc.page.width - 2 * REPORT_MARGIN;
  const fixed: Column[] = [
    { label: 'Exécution', width: 52, align: 'left' },
    { label: 'Valeur', width: 52, align: 'left' },
    { label: 'Libellé', width: 0, align: 'left' },
    { label: 'Émetteur / destinataire', width: 100, align: 'left' },
    { label: 'Catégories', width: 110, align: 'left' },
    { label: 'Moyen', width: 58, align: 'left' },
    ...(several ? [{ label: 'Compte', width: 72, align: 'left' as const }] : []),
    { label: 'Débit', width: 62, align: 'right' },
    { label: 'Crédit', width: 62, align: 'right' },
    { label: 'Solde', width: 66, align: 'right' },
  ];
  const labelIndex = 2;
  fixed[labelIndex].width = pageWidth - sumOf(fixed, (column) => column.width);
  const xs = fixed.map((_, index) => REPORT_MARGIN + sumOf(fixed.slice(0, index), (column) => column.width));
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  let y = top;

  // Title and summary.
  const scope = several ? 'Tous les comptes' : accounts[0].label;
  y =
    writeHeading(
      doc,
      { title: 'Relevé des mouvements', subtitle: [owner, scope, `Du ${longDayText(from)} au ${longDayText(to)}`].filter(Boolean).join(' · ') },
      { x: REPORT_MARGIN, y, width: pageWidth },
    ) + 8;
  const figures = [
    { label: `Solde au ${printedDay(addDays(from, -1))}`, value: opening, color: COLORS.text },
    { label: 'Entrées', value: incoming, color: COLORS.in },
    { label: 'Sorties', value: outgoing, color: COLORS.out },
    { label: `Solde au ${printedDay(to)}`, value: closing, color: COLORS.text },
  ];
  const boxWidth = (pageWidth - 3 * 8) / 4;
  figures.forEach((figure, index) => {
    const x = REPORT_MARGIN + index * (boxWidth + 8);
    doc.roundedRect(x, y, boxWidth, 36, 3).fill(COLORS.fill);
    doc
      .font('regular')
      .fontSize(7)
      .fillColor(COLORS.muted)
      .text(figure.label.toUpperCase(), x + 8, y + 6, { width: boxWidth - 16 });
    doc
      .font('bold')
      .fontSize(11)
      .fillColor(figure.color)
      .text(money(figure.value), x + 8, y + 17, { width: boxWidth - 16 });
  });
  y += 36 + 6;
  const notes = [
    `${countOf(entries.length, 'mouvement')} ${plural(entries.length, 'réel')}, par date d’exécution ; les prévisions ne sont pas incluses.`,
    linked.offset > 0
      ? `Comptées ligne par ligne, ${money(toCents(linked.offset))} d’entrées et de sorties liées se compensent (entrées nettes ${money(toCents(linked.incoming))}, sorties nettes ${money(toCents(linked.outgoing))}).`
      : '',
  ].filter(Boolean);
  doc.font('regular').fontSize(7.5).fillColor(COLORS.muted).text(notes.join(' '), REPORT_MARGIN, y, { width: pageWidth });
  y = doc.y + 8;

  /**
   * Header row (column labels).
   * @returns {void}
   */
  const header = () => {
    doc.font('bold').fontSize(FONT_SIZE);
    const height = FONT_SIZE + 2 * PAD + 2;
    doc.rect(REPORT_MARGIN, y, pageWidth, height).fill(COLORS.fill);
    doc.fillColor(COLORS.text);
    fixed.forEach((column, index) => doc.text(column.label, xs[index] + PAD, y + PAD, { width: column.width - 2 * PAD, align: column.align, lineBreak: false }));
    y += height;
  };

  /**
   * Starts a new page when a row of that height does not fit.
   * @param {number} height Row height.
   * @returns {void}
   */
  const ensure = (height: number) => {
    if (y + height <= bottom()) return;
    doc.addPage();
    y = top;
    header();
  };

  /**
   * Full width row: month heading, opening of an account, totals.
   * @param {string} label Text on the left.
   * @param {string} right Text on the right.
   * @param {string} fill Background.
   * @returns {void}
   */
  const band = (label: string, right: string, fill: string) => {
    doc.font('bold').fontSize(FONT_SIZE);
    const height = FONT_SIZE + 2 * PAD + 2;
    ensure(height + 12);
    doc.rect(REPORT_MARGIN, y, pageWidth, height).fill(fill);
    doc.fillColor(COLORS.text).text(label, REPORT_MARGIN + PAD, y + PAD, { width: pageWidth / 2, lineBreak: false });
    doc.text(right, REPORT_MARGIN + pageWidth / 2, y + PAD, { width: pageWidth / 2 - PAD, align: 'right', lineBreak: false });
    y += height;
  };

  header();
  const byMonth = new Set(entries.map((entry) => monthOfDate(entry.date))).size > 1 || monthOfDay(from) !== monthOfDay(to);
  let running = opening;
  let month = '';
  let pendingOpenings = [...openings];
  if (!entries.length && !openings.length) {
    doc
      .font('regular')
      .fontSize(FONT_SIZE + 0.5)
      .fillColor(COLORS.muted)
      .text('Aucun mouvement sur la période.', REPORT_MARGIN + PAD, y + 8, { width: pageWidth });
  }
  entries.forEach((entry, index) => {
    const day = formatDay(entry.date);
    if (byMonth && monthOfDay(day) !== month) {
      month = monthOfDay(day);
      const ofMonth = entries.map((other, otherIndex) => ({ other, amount: amounts[otherIndex] })).filter(({ other }) => monthOfDate(other.date) === month);
      const monthIn = sumOf(
        ofMonth.filter(({ amount }) => amount > 0),
        ({ amount }) => amount,
      );
      const monthOut = -sumOf(
        ofMonth.filter(({ amount }) => amount < 0),
        ({ amount }) => amount,
      );
      band(capitalize(monthText(month)), `Entrées ${money(monthIn)} · Sorties ${money(monthOut)}`, COLORS.month);
    }
    // Accounts opened by then.
    for (const account of pendingOpenings.filter((item) => item.day <= day)) {
      running += account.amount;
      band(`${printedDay(account.day)} — Ouverture du compte ${account.label}`, `Solde ${money(running)}`, COLORS.fill);
    }
    pendingOpenings = pendingOpenings.filter((item) => item.day > day);
    if (counted(entry)) running += amounts[index];

    const linked = [...entry.links.map((link) => link.to.label), ...entry.linkedBy.map((link) => link.from.label)];
    const supports = [...entry.libraryDocuments.map((item) => item.title), ...entry.projectResources.map((link) => link.resource.label)];
    const documents = entry.allocations.map((allocation) => allocation.document?.number ?? (allocation.importedDocument ? `${allocation.importedDocument.number} (importé)` : '')).filter(Boolean);
    const details = [
      // The context of a whole entry (those of a split one are on its lines).
      entry.context ? `Contexte : ${entry.context.scheduleType.label}` : '',
      documents.length ? `Règle ${documents.join(', ')}` : '',
      linked.length ? `Lié à : ${linked.join(' ; ')}` : '',
      supports.length ? `Pièces : ${supports.join(' ; ')}` : '',
      counted(entry) ? '' : 'Avant l’ouverture du compte : hors solde',
    ]
      .filter(Boolean)
      .join(' · ');
    const cells = [
      printedDay(day),
      printedDay(entry.valueDate),
      entry.label,
      // Split: those of its lines too, one under the other (`splitPayers`).
      splitPayers(
        entry.client?.name ?? entry.counterparty?.name ?? null,
        entry.lines.map((line) => line.counterparty?.name ?? null),
        splitAmounts(fromDecimal(entry.amount), entry.lines.map((line) => ({ mode: line.mode, value: fromDecimal(line.value) }))).remainder,
      )
        .filter(Boolean)
        .join('\n'),
      categoryPaths(entry.categories),
      entry.method?.label ?? '',
      ...(several ? [entry.account.label] : []),
      amounts[index] < 0 ? money(-amounts[index]) : '',
      amounts[index] > 0 ? money(amounts[index]) : '',
      money(running),
    ];
    doc.font('regular').fontSize(FONT_SIZE);
    const labelHeight =
      doc.heightOfString(entry.label, { width: fixed[labelIndex].width - 2 * PAD }) +
      (details ? doc.fontSize(FONT_SIZE - 1).heightOfString(details, { width: fixed[labelIndex].width - 2 * PAD }) + 1 : 0);
    doc.fontSize(FONT_SIZE);
    const height = Math.max(labelHeight, ...cells.map((text, cellIndex) => (cellIndex === labelIndex ? 0 : doc.heightOfString(text, { width: fixed[cellIndex].width - 2 * PAD })))) + 2 * PAD;
    ensure(height);
    cells.forEach((text, cellIndex) => {
      const column = fixed[cellIndex];
      const debit = column.label === 'Débit';
      const credit = column.label === 'Crédit';
      doc
        .font(column.label === 'Solde' ? 'bold' : 'regular')
        .fontSize(FONT_SIZE)
        .fillColor(debit ? COLORS.out : credit ? COLORS.in : column.label === 'Solde' && running < 0 ? COLORS.out : COLORS.text)
        .text(text, xs[cellIndex] + PAD, y + PAD, { width: column.width - 2 * PAD, align: column.align });
    });
    if (details) {
      const labelTop =
        y +
        PAD +
        doc
          .font('regular')
          .fontSize(FONT_SIZE)
          .heightOfString(entry.label, { width: fixed[labelIndex].width - 2 * PAD }) +
        1;
      doc
        .fontSize(FONT_SIZE - 1)
        .fillColor(COLORS.muted)
        .text(details, xs[labelIndex] + PAD, labelTop, { width: fixed[labelIndex].width - 2 * PAD });
    }
    y += height;
    // Split: one muted row per line (and what they leave), under the entry, without balance.
    if (entry.lines.length) {
      const split = splitAmounts(
        fromDecimal(entry.amount),
        entry.lines.map((line) => ({ mode: line.mode, value: fromDecimal(line.value) })),
      );
      const parts = [
        ...entry.lines.map((line, lineIndex) => ({
          text:
            [
              line.label ?? '',
              line.relation ? `pour ${line.relation.name}` : line.member ? `pour ${line.member.name}` : '',
              line.context?.scheduleType.label ?? '',
              line.project ? `projet ${line.project.label}` : '',
              line.loan ? 'prêt' : '',
              line.date ? `le ${printedDay(line.date)}` : '',
            ]
              .filter(Boolean)
              .join(' · ') || 'Ligne',
          category: categoryPaths(line.categories),
          amount: split.amounts[lineIndex],
        })),
        ...(split.remainder ? [{ text: 'Non réparti', category: '', amount: split.remainder }] : []),
      ];
      for (const part of parts) {
        const subCells = cells.map((_, cellIndex) => {
          const column = fixed[cellIndex];
          if (cellIndex === labelIndex) return `↳ ${part.text}`;
          if (column.label === 'Catégories') return part.category;
          if (column.label === 'Débit') return part.amount < 0 ? money(-part.amount) : '';
          if (column.label === 'Crédit') return part.amount > 0 ? money(part.amount) : '';
          return '';
        });
        doc.font('regular').fontSize(FONT_SIZE - 1);
        const subHeight = Math.max(...subCells.map((text, cellIndex) => doc.heightOfString(text, { width: fixed[cellIndex].width - 2 * PAD - (cellIndex === labelIndex ? 8 : 0) }))) + PAD;
        ensure(subHeight);
        subCells.forEach((text, cellIndex) => {
          if (!text) return;
          const column = fixed[cellIndex];
          const indent = cellIndex === labelIndex ? 8 : 0;
          doc
            .font('regular')
            .fontSize(FONT_SIZE - 1)
            .fillColor(COLORS.muted)
            .text(text, xs[cellIndex] + PAD + indent, y + PAD / 2, { width: column.width - 2 * PAD - indent, align: column.align });
        });
        y += subHeight;
      }
    }
    doc
      .moveTo(REPORT_MARGIN, y)
      .lineTo(REPORT_MARGIN + pageWidth, y)
      .lineWidth(0.4)
      .strokeColor(COLORS.border)
      .stroke();
  });
  // Accounts opened after the last entry.
  for (const account of pendingOpenings) {
    running += account.amount;
    band(`${printedDay(account.day)} — Ouverture du compte ${account.label}`, `Solde ${money(running)}`, COLORS.fill);
  }
  y += 4;
  band(`Total de la période · Débit ${money(outgoing)} · Crédit ${money(incoming)}`, `Solde au ${printedDay(to)} : ${money(closing)}`, COLORS.month);

  return finish();
}
