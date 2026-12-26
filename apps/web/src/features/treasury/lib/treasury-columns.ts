import { linkedEntryTotals, type TREASURY_ENTRY_STATUSES } from '@ordo/shared';
import { booleanColumn } from '../../../components/data-table/table/boolean-column';
import { draftColumn } from '../../../components/data-table/table/draft-column';
import { LATE_GROUP_LABELS, multiValues, WARNING_YES_ICONS, type DataColumn, type YesNoStates } from '../../../components/data-table/table/data-table';
import { monthColumn } from '../../../components/data-table/table/month-column';
import { stateColumn, type ColumnState } from '../../../components/data-table/table/state-column';
import { inOutParts, inOutSum } from '../../../components/money/money-totals';
import { signedText } from '../../../components/money/signed-text';
import { memberOrRelationKey, personKey, ME_KEY } from '../../../components/people/people-keys';
import { meName, personName, type RelationWords } from '../../../components/people/people-options';
import * as fmt from '../../../lib/format';
import { FORECAST_LOOK, REAL_LOOK } from '../../../lib/chart-colors';
import { IMPORTED_LOOK } from '../../accounting/lib/labels';
import { commentColumn } from '../../comments/components/comment-column';
import type { ForecastEntry, ProjectionItem, TreasuryEntry } from '../api';
import { categoriesColumn } from './categories';
import { contextColumn } from './contexts';
import { forecastTotals } from './forecast-totals';
import { IN_OUT_NAMES } from './direction';
import { entryFieldColumns } from '../components/entry-columns';
import type { AnyEntry } from './entry-env';
import type { EntryEnv } from '../hooks/use-entry-env';
import type { LineValues } from './lines';
import { entryPointable, POINTED_STATES, type PointableItem } from './pointing';
import { realizedForecastText } from './realizations';
import { labelledProjectNames, projectColumn } from '../../projects/lib/project-column';
import type { CardRow } from './cards';
import { itemChoices } from '../../../components/items/item-look';


/** States of « Prêt » of a line, in its column and on its state buttons: an advance (a warning) or final. */
export const LOAN_STATES: YesNoStates = {
  labels: { yes: 'Avancé', no: 'Définitif' },
  icons: WARNING_YES_ICONS,
  toggleLabels: { yes: 'Marquer comme prêt (avancé)', no: 'Marquer comme définitif' },
};
/** Origin of a row of the forecast. */
type ForecastOrigin = 'FORECAST' | 'ACTUAL' | 'INVOICE' | 'CREDIT_NOTE' | 'IMPORTED' | 'RECURRING_INVOICE' | 'CARD_DEBIT';

/** Origins of a row of the forecast, in their order, with their name and badge colour; an imported document as in the documents. */
const FORECAST_ORIGINS: ColumnState<ForecastOrigin>[] = [
  { id: 'FORECAST', label: 'Prévision', color: 'grape' },
  { id: 'ACTUAL', label: 'À venir', color: 'gray' },
  { id: 'INVOICE', label: 'Facture', color: 'blue' },
  { id: 'CREDIT_NOTE', label: 'Avoir', color: 'orange' },
  { id: 'IMPORTED', ...IMPORTED_LOOK },
  { id: 'RECURRING_INVOICE', label: 'Récurrente', color: 'teal' },
  { id: 'CARD_DEBIT', label: 'Carte', color: 'indigo' },
];

/**
 * Origin of an expected movement: its kind, a forecast when unknown.
 * @param {ProjectionItem} item Expected movement.
 * @returns {ForecastOrigin} Origin.
 */
const forecastOrigin = (item: ProjectionItem): ForecastOrigin => FORECAST_ORIGINS.find(({ id }) => id === item.kind)?.id ?? 'FORECAST';

/** Row of the forecast: an expected movement. */
export type ForecastRow = { item: ProjectionItem };

/**
 * Key of a row of the forecast: its kind, what it comes from (entry, document, imported document, recurring invoice or
 * card) and, for an occurrence, its day (`occurrenceDate`) or, for the debit of a card, its month; never its place in
 * the projection, which changes as soon as a row is added or removed before it (a line transferred to a new forecast,
 * entries put into a split): the rows unfolded and checked stay so.
 * @param {ForecastRow} row Row.
 * @returns {string} Key.
 */
export const forecastKey = ({ item }: ForecastRow): string =>
  `${item.kind}-${item.entryId ?? item.documentId ?? item.importedDocumentId ?? item.recurringInvoiceId ?? item.cardId}-${item.occurrenceDate ?? item.debitMonth ?? ''}`;

/**
 * Column « Pointé » of a table of entries, of their occurrences or of their lines (`booleanColumn` of the states
 * `POINTED_STATES`): its filter and groups « Pointé » / « Non pointé », changed in bulk; empty for a row that cannot be
 * pointed.
 * @param {(row: R) => boolean | null} value Pointing of a row; null: it cannot be pointed.
 * @returns {DataColumn<R>} Column.
 */
export const pointedColumn = <R>(value: (row: R) => boolean | null): DataColumn<R> =>
  booleanColumn<R>({ id: 'pointed', bulk: true, groupable: true, label: 'Pointé', size: 90, states: POINTED_STATES, value });

/**
 * A row of the forecast as an item to point: a forecast (a repeated one, its occurrence of the row) or an actual entry
 * to come; none for a document due or a recurring invoice.
 * @param {ForecastRow} row Row.
 * @param {ForecastEntry | undefined} entry Its entry.
 * @returns {PointableItem | null} Item.
 */
export const forecastPointable = ({ item }: ForecastRow, entry: ForecastEntry | undefined): PointableItem | null =>
  entry && (item.kind === 'FORECAST' || item.kind === 'ACTUAL') ? entryPointable(entry, item.occurrenceDate ?? null) : null;

/**
 * Columns of the forecast: date, label, origin, overdue, draft, the columns every table of entries shares (those of an
 * entry: none for an invoice due or a recurring invoice), amount, pointed (a forecast, each occurrence of a repeated one,
 * an actual entry to come).
 * @param {(row: ForecastRow) => ForecastEntry | undefined} entryOf Entry of a row.
 * @param {EntryEnv} env Names.
 * @returns {DataColumn<ForecastRow>[]} Columns.
 */
export function forecastColumns(entryOf: (row: ForecastRow) => ForecastEntry | undefined, env: EntryEnv): DataColumn<ForecastRow>[] {
  return [
    monthColumn('month', 'Mois', ({ item }) => item.date),
    {
      id: 'date',
      label: 'Date d’exécution',
      size: 140,
      required: true,
      bulk: true,
      sortValue: ({ item }) => item.date,
      text: ({ item }) => fmt.day(item.date),
      filter: { kind: 'date', value: ({ item }) => item.date },
    },
    { id: 'label', label: 'Libellé', size: 320, locked: true, required: true, bulk: true, sortValue: ({ item }) => item.label, text: ({ item }) => item.label },
    stateColumn<ForecastRow, ForecastOrigin>({ id: 'origin', label: 'Origine', size: 130, required: true, states: FORECAST_ORIGINS, value: ({ item }) => forecastOrigin(item), groupable: true }),
    booleanColumn<ForecastRow>({ id: 'overdue', label: 'En retard', size: 110, hiddenByDefault: true, groupable: true, groupLabels: LATE_GROUP_LABELS, icons: WARNING_YES_ICONS, value: ({ item }) => Boolean(item.overdue) }),
    // Only a forecast is a draft or active (not an invoice due, a recurring invoice to come, an actual entry to come).
    draftColumn<ForecastRow>({ value: ({ item }) => (item.kind === 'FORECAST' && item.entryId ? Boolean(item.draft) : null), feminine: true }),
    ...entryFieldColumns<ForecastRow>(entryOf, env, { payerName: ({ item }) => item.payerName ?? '', recurrence: true }),
    {
      id: 'amount',
      bulk: true,
      required: true,
      label: 'Montant',
      size: 130,
      numeric: true,
      sortValue: ({ item }) => item.amount,
      // A draft counts in no total.
      totalValue: ({ item }) => (item.draft ? null : item.amount),
      // Its sum: money in and money out apart, linked ones offset as in the entries; its average, its median: signed.
      sumParts: (rows) => inOutParts(forecastTotals(rows, entryOf), IN_OUT_NAMES),
      formatTotal: (total) => signedText(total),
      text: ({ item }) => signedText(item.amount),
      filter: { kind: 'number', value: ({ item }) => item.amount },
    },
    pointedColumn<ForecastRow>((row) => forecastPointable(row, entryOf(row))?.pointed ?? null),
  ];
}

/**
 * Columns of the entries: month (to group), execution date, label, amount, documents settled, the occurrence of a
 * forecast realized, pointed (ticked off against a statement), then the columns every table of entries shares.
 * @param {EntryEnv} env Names.
 * @param {(entry: TreasuryEntry) => boolean} [unpointable] Rows that cannot be pointed (empty « Pointé »: the debit of a card). Optional. Default = none.
 * @returns {DataColumn<TreasuryEntry>[]} Columns.
 */
export function entryColumns(env: EntryEnv, unpointable: (entry: TreasuryEntry) => boolean = () => false): DataColumn<TreasuryEntry>[] {
  return [
    monthColumn('month', 'Mois', (entry) => entry.date),
    {
      id: 'date',
      bulk: true,
      required: true,
      label: 'Date d’exécution',
      size: 130,
      sortValue: (entry) => entry.date,
      text: (entry) => fmt.day(entry.date),
      filter: { kind: 'date', value: (entry) => entry.date },
    },
    { id: 'label', label: 'Libellé', size: 300, locked: true, required: true, bulk: true, sortValue: (entry) => entry.label, text: (entry) => entry.label },
    ...entryFieldColumns<TreasuryEntry>((entry) => entry, env, { payerName: (entry) => entry.payerName ?? '', allEntries: true }),
    {
      id: 'settled',
      label: 'Documents réglés',
      size: 200,
      hiddenByDefault: true,
      ...multiValues((entry) => entry.allocations.map((allocation) => allocation.documentLabel)),
      filter: { kind: 'boolean', value: (entry) => entry.allocations.length > 0 },
    },
    {
      id: 'realized',
      label: 'Prévision réalisée',
      size: 260,
      hiddenByDefault: true,
      sortValue: (entry) => realizedForecastText(entry),
      text: (entry) => realizedForecastText(entry) ?? '',
      filter: { kind: 'boolean', value: (entry) => entry.realizedForecast != null },
    },
    {
      id: 'amount',
      bulk: true,
      required: true,
      label: 'Montant',
      size: 130,
      numeric: true,
      sortValue: (entry) => entry.amount,
      // Its sum: money in and money out apart, linked ones offset; its average, its median: signed.
      sumParts: (entries) => inOutParts(linkedEntryTotals(entries), IN_OUT_NAMES),
      formatTotal: (total) => signedText(total),
      text: (entry) => signedText(entry.amount),
      filter: { kind: 'number', value: (entry) => entry.amount },
    },
    pointedColumn<TreasuryEntry>((entry) => (unpointable(entry) ? null : entry.pointed)),
  ];
}

/**
 * Columns of the table of the entries, with their comments.
 * @param {EntryEnv} env Names.
 * @param {Map<string, number>} comments Comments of each entry.
 * @param {(entry: TreasuryEntry) => boolean} [unpointable] Rows that cannot be pointed (`entryColumns`). Optional.
 * @returns {DataColumn<TreasuryEntry>[]} Columns.
 */
export const entryTableColumns = (env: EntryEnv, comments: Map<string, number>, unpointable?: (entry: TreasuryEntry) => boolean): DataColumn<TreasuryEntry>[] => [
  ...entryColumns(env, unpointable),
  commentColumn<TreasuryEntry>(
    comments,
    (entry) => entry.id,
    (entry) => entry.note,
  ),
];

/** Row of the split of an entry: a line, its amount, its supporting documents. */
export interface LineRow {
  index: number;
  line: LineValues;
  /** Signed amount (€). */
  amount: number;
  /** Supporting documents, as stored. */
  documents: AnyEntry['lines'][number]['documents'];
  /** Occurrence of a forecast it realizes, as stored (none: a new line). */
  realized: Pick<AnyEntry['lines'][number], 'realizedForecast' | 'realizedDate' | 'realizedPartLabel'> | null;
  /** Ticked off against a statement, as stored (`pointedLine`); null: not saved yet, or a line of a repeated forecast shown out of an occurrence. */
  pointed: boolean | null;
}

/**
 * Key of a line in the table.
 * @param {LineRow} row Line.
 * @returns {string} Key.
 */
/** Key of the line of "me" (no member nor relation). */
const ME = ME_KEY;

/**
 * Key of the person a line is for.
 * @param {LineValues} line Line.
 * @returns {string} "m:<id>", "r:<id>", or ME.
 */
export const whomKey = (line: LineValues) => memberOrRelationKey(line) ?? ME;

/**
 * Columns of the lines of an entry.
 * @param {EntryEnv} env Names.
 * @returns {DataColumn<LineRow>[]} Columns.
 */
export function lineColumns(env: EntryEnv): DataColumn<LineRow>[] {
  const me = env.settings?.treasuryMembers.find((member) => member.isMe);
  const whomName = (row: LineRow) => (whomKey(row.line) === ME ? meName(me) : (env.names.get(whomKey(row.line)) ?? ''));
  const counterparties = env.settings?.treasuryCounterparties ?? [];
  const counterpartyNames = new Map(counterparties.map((counterparty) => [counterparty.id, counterparty.name]));
  const counterpartyOf = (row: LineRow) => (row.line.counterpartyId ? (counterpartyNames.get(row.line.counterpartyId) ?? '') : '');
  const whomChoices = [
    ...(env.settings?.treasuryMembers ?? []).map((member) => ({ value: member.isMe ? ME : personKey('member', member.id), label: personName(member) })),
    ...(env.settings?.treasuryRelations ?? []).map((relation) => ({ value: personKey('relation', relation.id), label: relation.name, archived: relation.archived })),
  ];
  return [
    { id: 'label', bulk: true, label: 'Libellé', size: 200, locked: true, sortValue: (row) => row.line.label ?? null, text: (row) => row.line.label ?? '' },
    {
      id: 'whom',
      bulk: true,
      // « Moi » without member nor relation, the everyday context without context: never empty.
      required: true,
      label: 'Bénéficiaire',
      size: 170,
      sortValue: whomName,
      text: whomName,
      filter: { kind: 'choice', value: (row) => whomKey(row.line), options: whomChoices },
      groupable: true,
    },
    categoriesColumn<LineRow>(env.settings?.treasuryCategories ?? [], env.paths, (row) => row.line.categoryIds),
    contextColumn<LineRow>(env.settings?.treasuryContexts ?? [], (row) => [row.line.contextId], { required: true }),
    { id: 'mode', bulk: true, label: 'Unité', size: 80, sortValue: (row) => row.line.mode, text: (row) => (row.line.mode === 'PERCENT' ? '%' : '€'), filter: false },
    { id: 'value', bulk: true, label: 'Valeur', size: 110, numeric: true, sortValue: (row) => row.line.value, text: (row) => fmt.number(row.line.value), filter: false },
    {
      id: 'amount',
      label: 'Montant',
      size: 120,
      required: true,
      numeric: true,
      sortValue: (row) => row.amount,
      // Its sum: money in and money out apart; its average, its median: signed.
      sumParts: inOutSum((row) => row.amount, IN_OUT_NAMES),
      formatTotal: (total) => signedText(total),
      text: (row) => signedText(row.amount),
      filter: { kind: 'number', value: (row) => row.amount },
    },
    pointedColumn<LineRow>((row) => row.pointed),
    booleanColumn<LineRow>({ id: 'loan', bulk: true, label: 'Prêt', size: 80, states: LOAN_STATES, value: (row) => row.line.loan }),
    {
      id: 'date',
      bulk: true,
      label: 'Date',
      size: 130,
      sortValue: (row) => row.line.date,
      text: (row) => (row.line.date ? fmt.day(row.line.date) : ''),
      filter: { kind: 'date', value: (row) => row.line.date },
    },
    {
      id: 'counterparty',
      bulk: true,
      label: 'Tiers',
      size: 180,
      sortValue: (row) => counterpartyOf(row) || null,
      text: counterpartyOf,
      filter: {
        kind: 'choice',
        value: (row) => row.line.counterpartyId,
        options: counterparties.map((counterparty) => ({ value: counterparty.id, label: counterparty.name, archived: counterparty.archived })),
      },
      groupable: true,
    },
    { id: 'url', label: 'Lien', size: 200, hiddenByDefault: true, sortValue: (row) => row.line.url || null, text: (row) => row.line.url },
    projectColumn<LineRow>(labelledProjectNames(env.projectLabels, env.projects), (row) => row.line.projectId),
    {
      id: 'documents',
      bulk: true,
      label: 'Pièces justificatives',
      size: 220,
      ...multiValues((row) => row.documents.map((document) => document.label)),
      filter: { kind: 'boolean', value: (row) => row.documents.length > 0 },
    },
    {
      id: 'links',
      bulk: true,
      label: 'Relative à un autre mouvement',
      size: 240,
      ...multiValues((row) => row.line.links.map((link) => link.entryLabel)),
      filter: { kind: 'boolean', value: (row) => row.line.links.length > 0 },
    },
  ];
}

/** Status of an entry or of one of its lines: done or expected. */
export type EntryStatus = (typeof TREASURY_ENTRY_STATUSES)[number];

/** Statuses of an entry, in their order, with the names and colours of the actual and forecast curves. */
const ENTRY_STATUSES: ColumnState<EntryStatus>[] = [
  { id: 'ACTUAL', label: REAL_LOOK.label, color: 'blue' },
  { id: 'FORECAST', label: FORECAST_LOOK.label, color: 'grape' },
];

/**
 * Column « État » of the rows of entries or of their lines: « Réel » or « Prévu » in its badge, filtered and grouped by
 * it; empty for a row without status (a relation of the loans).
 * @param {(row: R) => EntryStatus | null} value Status of a row; null: none.
 * @returns {DataColumn<R>} Column.
 */
export const entryStatusColumn = <R>(value: (row: R) => EntryStatus | null): DataColumn<R> =>
  stateColumn<R, EntryStatus>({ id: 'status', label: 'État', size: 100, states: ENTRY_STATUSES, value, groupable: true });

/** Balances of a relation in the loans: of the actual lines, of the forecast ones, of both. */
type LoanBalances = { balance: number; forecastBalance: number; totalBalance: number };

/** Row of the loans: a relation (what it owes or is owed), or one of its loan lines under it. */
export type LoanRow =
  | ({ kind: 'relation'; key: string; relationId: string; name: string; out: number; in: number } & LoanBalances)
  | { kind: 'line'; key: string; relationId: string; name: string; status: EntryStatus; date: string; label: string; amount: number };

/**
 * Column of a balance of the relations in the loans: positive, the relation owes; negative, it is owed.
 * @param {keyof LoanBalances} id Balance.
 * @param {string} label Name of the column.
 * @returns {DataColumn<LoanRow>} Column.
 */
const loanBalanceColumn = (id: keyof LoanBalances, label: string): DataColumn<LoanRow> => ({
  id,
  label,
  size: 170,
  numeric: true,
  sortValue: (row) => (row.kind === 'relation' ? row[id] : null),
  text: (row) => (row.kind === 'relation' ? fmt.money(row[id]) : ''),
  filter: { kind: 'number', value: (row) => (row.kind === 'relation' ? row[id] : null) },
  formatTotal: (total) => signedText(total),
});

/**
 * Columns of the loans, the relation told with the word of the workspace (« Relation » or « Proche »): its balances
 * (actual, forecast, total), what went out to it and came in from it; its lines, actual or forecast.
 * @param {RelationWords} words Words of the relations.
 * @returns {DataColumn<LoanRow>[]} Columns.
 */
export const loanColumns = (words: RelationWords): DataColumn<LoanRow>[] => [
  {
    id: 'name',
    label: `${words.noun} / ligne`,
    size: 260,
    locked: true,
    required: true,
    sortValue: (row) => (row.kind === 'relation' ? row.name : row.label),
    text: (row) => (row.kind === 'relation' ? row.name : row.label),
  },
  loanBalanceColumn('balance', 'Solde réel'),
  loanBalanceColumn('forecastBalance', 'Solde prévu'),
  loanBalanceColumn('totalBalance', 'Solde total'),
  {
    id: 'out',
    label: 'Sorti vers elle',
    size: 140,
    numeric: true,
    sortValue: (row) => (row.kind === 'relation' ? row.out : null),
    // Money gone out to the relation: written as money out.
    text: (row) => (row.kind === 'relation' ? signedText(-row.out) : ''),
    formatTotal: (total) => signedText(-total),
  },
  {
    id: 'in',
    label: 'Reçu d’elle',
    size: 140,
    numeric: true,
    sortValue: (row) => (row.kind === 'relation' ? row.in : null),
    text: (row) => (row.kind === 'relation' ? signedText(row.in) : ''),
    formatTotal: (total) => signedText(total),
  },
  entryStatusColumn<LoanRow>((row) => (row.kind === 'line' ? row.status : null)),
  {
    id: 'date',
    label: 'Date',
    size: 120,
    sortValue: (row) => (row.kind === 'line' ? row.date : null),
    text: (row) => (row.kind === 'line' ? fmt.day(row.date) : ''),
    filter: { kind: 'date', value: (row) => (row.kind === 'line' ? row.date : null) },
  },
  {
    id: 'amount',
    label: 'Montant',
    size: 130,
    numeric: true,
    sortValue: (row) => (row.kind === 'line' ? row.amount : null),
    text: (row) => (row.kind === 'line' ? signedText(row.amount) : ''),
    filter: { kind: 'number', value: (row) => (row.kind === 'line' ? row.amount : null) },
    formatTotal: (total) => signedText(total),
  },
];


/** States of « Prélèvement effectué » of the debit of a card, in its column and on its state button. */
export const CARD_DEBIT_DONE_STATES: YesNoStates = {
  labels: { yes: 'Prélevé', no: 'À prélever' },
  toggleLabels: { yes: 'Marquer comme prélevé', no: 'Marquer comme à prélever' },
};

/** A card as the columns of its tab name it. */
interface NamedCard {
  id: string;
  label: string;
  color?: string | null;
  iconUrl?: string | null;
  archived: boolean;
}

/**
 * Columns of the tab of the deferred debit cards: card (to group and filter), month of debit, date (of a debit: its day
 * in theory; of a movement: its day, an occurrence's), label, status (actual or expected), the columns every table of
 * entries shares (a movement's), amount (the total under each column counts the movements, never the debits standing
 * for them), « Prélèvement effectué » and the day ticked (a debit's).
 * @param {readonly NamedCard[]} cards Cards, in their order.
 * @param {(row: CardRow) => AnyEntry | undefined} entryOf Movement of a row (none: a debit).
 * @param {EntryEnv} env Names.
 * @returns {DataColumn<CardRow>[]} Columns.
 */
export function cardColumns(cards: readonly NamedCard[], entryOf: (row: CardRow) => AnyEntry | undefined, env: EntryEnv): DataColumn<CardRow>[] {
  const names = new Map(cards.map((card) => [card.id, card.label]));
  const cardName = (row: CardRow) => names.get(row.debit.cardId) ?? '';
  return [
    {
      id: 'card',
      label: 'Carte',
      size: 180,
      required: true,
      sortValue: (row) => cards.findIndex((card) => card.id === row.debit.cardId),
      text: cardName,
      filter: { kind: 'choice', value: (row) => row.debit.cardId, options: itemChoices(cards) },
      groupable: true,
    },
    { ...monthColumn<CardRow>('debitMonth', 'Mois de prélèvement', (row) => `${row.debit.month}-01`, 170), hiddenByDefault: false },
    {
      id: 'date',
      label: 'Date',
      size: 130,
      required: true,
      sortValue: (row) => (row.kind === 'debit' ? row.debit.day : row.date),
      text: (row) => fmt.day(row.kind === 'debit' ? row.debit.day : row.date),
      filter: { kind: 'date', value: (row) => (row.kind === 'debit' ? row.debit.day : row.date) },
    },
    { id: 'label', label: 'Libellé', size: 320, locked: true, required: true, bulk: true, sortValue: (row) => (row.kind === 'debit' ? row.debit.label : row.entry.label), text: (row) => (row.kind === 'debit' ? row.debit.label : row.entry.label) },
    entryStatusColumn<CardRow>((row) => (row.kind === 'debit' ? (row.debit.status as EntryStatus) : row.occurrence ? 'FORECAST' : 'ACTUAL')),
    ...entryFieldColumns<CardRow>(entryOf, env, { payerName: (row) => entryOf(row)?.payerName ?? '', recurrence: true }),
    {
      id: 'amount',
      bulk: true,
      required: true,
      label: 'Montant',
      size: 130,
      numeric: true,
      sortValue: (row) => (row.kind === 'debit' ? row.debit.amount : row.amount),
      // Its sum: the movements, money in and money out apart (the debit of a month is their total).
      sumParts: inOutSum((row) => (row.kind === 'entry' ? row.amount : 0), IN_OUT_NAMES),
      formatTotal: (total) => signedText(total),
      text: (row) => signedText(row.kind === 'debit' ? row.debit.amount : row.amount),
      filter: { kind: 'number', value: (row) => (row.kind === 'debit' ? row.debit.amount : row.amount) },
    },
    booleanColumn<CardRow>({ id: 'done', label: 'Prélèvement effectué', size: 120, groupable: false, states: CARD_DEBIT_DONE_STATES, value: (row) => (row.kind === 'debit' ? Boolean(row.debit.doneOn) : null) }),
    {
      id: 'doneOn',
      label: 'Prélevé le',
      size: 130,
      sortValue: (row) => (row.kind === 'debit' ? (row.debit.doneOn ?? null) : null),
      text: (row) => (row.kind === 'debit' && row.debit.doneOn ? fmt.day(row.debit.doneOn) : ''),
      filter: { kind: 'date', value: (row) => (row.kind === 'debit' ? (row.debit.doneOn ?? null) : null) },
    },
  ];
}
