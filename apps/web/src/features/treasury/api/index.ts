import { categoriesShownFor } from '../../categories/lib/categories';
import { listsKey, shoppingKey, stockKey, treasuryBudgetChartKey, treasuryBudgetsKey, treasuryCardDebitsKey, treasuryCardsKey, TREASURY_ENTRY_KEYS, treasuryKey, treasuryLoansKey, treasuryProjectionKey, treasurySettingsKey } from '../../../api/query-keys';
import type { PersonDetailsValues } from '../../../components/people/person-details';
import { keepPreviousData, useQuery, type QueryClient } from '@tanstack/react-query';
import { patchQuery, touchedKeys, useInvalidatingMutation, writeInLists } from '../../../api/mutation';
import { draftRefusalKey } from '../../../api/drafts';
import { notifySuccess, notifyWithUndo, onMutationError } from '../../../components/feedback/notify';
import { mergedUnpointed, NOTHING_UNPOINTED, unpointedItems, unpointedText, withPointing, type PointedItems, type Unpointed } from '../lib/pointing';
import { cachedEntry, entryQueue, heldEntry, withLineBack, withLineFields } from './entry-cache';
import type { LineListChanges } from '../lib/entry-patch';
import type { TreasuryBudgetInput, TreasuryCardInput, TreasuryCounterpartyInput, TreasuryEntryInput, TreasuryEntryLineInput, TreasuryPaymentMethodInput } from '@ordo/shared';
import { graphql } from '../../../graphql';
import type {
  ForecastEntriesQuery,
  TreasuryAccountsQuery,
  TreasuryEntriesQuery,
  TreasuryProjectionQuery,
  TreasurySettingsQuery,
  TreasuryBudgetsQuery,
  TreasuryBudgetChartQuery,
  TreasuryLoansQuery,
  TreasuryCardsQuery,
  TreasuryCardDebitsQuery,
} from '../../../graphql/graphql';
import { execute, executeLong } from '../../../api/graphql-client';
import { budgetTouchedKeys, entryTouchedKeys, lineSetTouchedKeys, lineTouchedKeys, relationTouchedKeys } from '../lib/touched-keys';
import { replacedById } from '../../../lib/sets';
import { accountingQueryKey } from '../../accounting/api';
import { tasksQueryKey } from '../../tasks/api';
import { writeContributor } from '../../people/api';
import { projectTreeQueryKey } from '../../projects/api';
import { calendarQueryKey, SLOT_DEPENDENT_KEYS } from '../../calendar/api';
import { withLossConfirmation } from '../../time/components/confirm-loss';
import { commentsKey } from '../../comments/api';
import { linkLossDialog } from '../../people/lib/link-loss';

export type TreasuryAccount = TreasuryAccountsQuery['treasuryAccounts'][number];
export type TreasuryEntry = TreasuryEntriesQuery['treasuryEntries'][number];
export type ForecastEntry = ForecastEntriesQuery['forecastEntries'][number];
export type TreasuryProjection = TreasuryProjectionQuery['treasuryProjection'];
export type ProjectionItem = TreasuryProjection['items'][number];
export type BalancePoint = TreasuryProjection['series'][number];
export type TreasurySettings = TreasurySettingsQuery;
export type TreasuryCategory = TreasurySettingsQuery['treasuryCategories'][number];
export type TreasuryPaymentMethod = TreasurySettingsQuery['treasuryPaymentMethods'][number];
export type TreasuryCounterparty = TreasurySettingsQuery['treasuryCounterparties'][number];
/** Counterparty as an item of a settings list: its name as its label (a counterparty keeps a name, as a person). */
export type TreasuryCounterpartyItem = TreasuryCounterparty & { label: string };

/**
 * Counterparties as items of a settings list (which show and edit a label).
 * @param {readonly TreasuryCounterparty[]} counterparties Counterparties.
 * @returns {TreasuryCounterpartyItem[]} Items.
 */
export function counterpartyItems(counterparties: readonly TreasuryCounterparty[]): TreasuryCounterpartyItem[] {
  return counterparties.map((counterparty) => ({ ...counterparty, label: counterparty.name }));
}
export type TreasuryMember = TreasurySettingsQuery['treasuryMembers'][number];
export type TreasuryContext = TreasurySettingsQuery['treasuryContexts'][number];
export type TreasuryRelation = TreasurySettingsQuery['treasuryRelations'][number];
export type TreasuryEntryLine = TreasuryEntry['lines'][number];
export type TreasuryCard = TreasuryCardsQuery['treasuryCards'][number];
export type TreasuryCardDebit = TreasuryCardDebitsQuery['treasuryCardDebits'][number];

export { treasuryKey, treasurySettingsKey };

graphql(`
  fragment TreasuryEntryFields on TreasuryEntry {
    id
    archived
    draft
    accountId
    accountLabel
    status
    date
    valueDate
    label
    amount
    pointed
    pointedOccurrences
    categoryIds
    contextId
    methodId
    methodLabel
    cardId
    debitMonth
    clientId
    counterpartyId
    payerName
    linkedEntries {
      id
      date
      label
      amount
      status
    }
    projectId
    note
    url
    recurrence
    exceptions
    realizedForecast {
      id
      label
    }
    realizedDate
    realizedPartLabel
    realizations {
      id
      date
      occurrence
      lineId
      entryLabel
      part
      partLineId
      partLabel
      partExpected
      partWithRest
    }
    lines {
      id
      label
      mode
      value
      memberId
      relationId
      loan
      pointed
      pointedOccurrences
      date
      categoryIds
      contextId
      projectId
      counterpartyId
      url
      realizedForecast {
        id
        label
      }
      realizedDate
      realizedPartLabel
      documents {
        ...LinkedDocumentFields
      }
      linkedLines {
        id
        entryId
        entryLabel
        date
        label
        amount
        status
      }
      linkedEntries {
        id
        date
        label
        amount
        status
        remainder
      }
    }
    linkedByLines {
      id
      entryId
      entryLabel
      date
      label
      amount
      status
    }
    allocations {
      id
      amount
      documentId
      importedDocumentId
      documentLabel
    }
    documents {
      ...LinkedDocumentFields
    }
  }
`);

const AccountsDocument = graphql(`
  query TreasuryAccounts {
    treasuryAccounts {
      id
      label
      color
      iconUrl
      openingBalance
      openingDate
      archived
      csvMapping
      entryCount
      collectionCount
      navBadge
      defaultCollection
      balance
    }
  }
`);

const EntriesDocument = graphql(`
  query TreasuryEntries($from: Date!, $to: Date!, $accountId: ID) {
    treasuryEntries(from: $from, to: $to, accountId: $accountId) {
      ...TreasuryEntryFields
    }
  }
`);

const EntryDocument = graphql(`
  query TreasuryEntry($id: ID!) {
    treasuryEntry(id: $id) {
      ...TreasuryEntryFields
    }
  }
`);

const ForecastEntriesDocument = graphql(`
  query ForecastEntries {
    forecastEntries {
      ...TreasuryEntryFields
    }
  }
`);

const ProjectionDocument = graphql(`
  query TreasuryProjection($from: Date!, $until: Date!, $accountId: ID, $perAccount: Boolean) {
    treasuryProjection(from: $from, until: $until, accountId: $accountId, perAccount: $perAccount) {
      balance
      series {
        date
        balance
        forecast
      }
      accounts {
        accountId
        balance
        series {
          date
          balance
          forecast
        }
      }
      items {
        date
        dueDate
        label
        payerName
        amount
        kind
        overdue
        entryId
        documentId
        importedDocumentId
        recurringInvoiceId
        occurrenceDate
        accountId
        archived
        cardId
        debitMonth
        debitDoneOn
        draft
        parts {
          amount
          contextId
        }
      }
    }
  }
`);

graphql(`
  fragment TreasuryRelationFields on TreasuryRelation {
    id
    archived
    name
    note
    contributorId
    birthDate
    birthdayReminders {
      ...ReminderFields
    }
    emails
    phones
    lineCount
    loanLineCount
    budgetCount
    commentCount
  }
`);

const SettingsDocument = graphql(`
  query TreasurySettings {
    treasuryCategories: categories {
      ...CategoryFields
      treasuryEntryCount
      treasuryLineCount
      treasuryBudgetCount
    }
    treasuryPaymentMethods {
      id
      archived
      label
      color
      iconUrl
      position
      incoming
      outgoing
      entryCount
    }
    treasuryCounterparties {
      id
      name
      color
      iconUrl
      position
      note
      archived
      entryCount
    }
    treasuryMembers {
      id
      name
      handle
      avatarUrl
      isMe
    }
    treasuryContexts {
      id
      scheduleTypeId
      archived
      label
      color
      iconUrl
      position
      workspaceLabel
      entryCount
      lineCount
      budgetCount
    }
    treasuryRelations {
      ...TreasuryRelationFields
    }
  }
`);

const EntrySearchDocument = graphql(`
  query TreasuryEntrySearch($text: String!) {
    treasuryEntrySearch(text: $text, limit: 20) {
      id
      date
      label
      amount
      status
      recurrence
      archived
      draft
      accountLabel
      lines {
        id
        label
        mode
        value
      }
    }
  }
`);

const CreateMethod = graphql(`
  mutation CreateTreasuryPaymentMethod($input: TreasuryPaymentMethodInput!) {
    createTreasuryPaymentMethod(input: $input) {
      id
    }
  }
`);
const UpdateMethod = graphql(`
  mutation UpdateTreasuryPaymentMethod($id: ID!, $input: TreasuryPaymentMethodPatch!) {
    updateTreasuryPaymentMethod(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteMethod = graphql(`
  mutation DeleteTreasuryPaymentMethod($id: ID!) {
    deleteTreasuryPaymentMethod(id: $id)
  }
`);
const CreateCounterparty = graphql(`
  mutation CreateTreasuryCounterparty($input: TreasuryCounterpartyInput!) {
    createTreasuryCounterparty(input: $input) {
      id
    }
  }
`);
const UpdateCounterparty = graphql(`
  mutation UpdateTreasuryCounterparty($id: ID!, $input: TreasuryCounterpartyPatch!) {
    updateTreasuryCounterparty(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteCounterparty = graphql(`
  mutation DeleteTreasuryCounterparty($id: ID!) {
    deleteTreasuryCounterparty(id: $id)
  }
`);

const CreateAccount = graphql(`
  mutation CreateTreasuryAccount($input: TreasuryAccountInput!) {
    createTreasuryAccount(input: $input) {
      id
    }
  }
`);
const UpdateAccount = graphql(`
  mutation UpdateTreasuryAccount($id: ID!, $input: TreasuryAccountPatch!) {
    updateTreasuryAccount(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteAccount = graphql(`
  mutation DeleteTreasuryAccount($id: ID!) {
    deleteTreasuryAccount(id: $id)
  }
`);
const CreateEntry = graphql(`
  mutation CreateTreasuryEntry($input: TreasuryEntryInput!, $draft: Boolean) {
    createTreasuryEntry(input: $input, draft: $draft) {
      id
    }
  }
`);
const UpdateEntry = graphql(`
  mutation UpdateTreasuryEntry($id: ID!, $input: TreasuryEntryPatch!) {
    updateTreasuryEntry(id: $id, input: $input) {
      ...TreasuryEntryFields
    }
  }
`);
const AddEntryLine = graphql(`
  mutation AddTreasuryEntryLine($entryId: ID!, $input: TreasuryEntryLineInput!) {
    addTreasuryEntryLine(entryId: $entryId, input: $input) {
      ...TreasuryEntryFields
    }
  }
`);
const DuplicateEntryLines = graphql(`
  mutation DuplicateTreasuryEntryLines($lineIds: [ID!]!) {
    duplicateTreasuryEntryLines(lineIds: $lineIds) {
      ...TreasuryEntryFields
    }
  }
`);
const UpdateEntryLine = graphql(`
  mutation UpdateTreasuryEntryLine($id: ID!, $input: TreasuryEntryLinePatch!, $lists: TreasuryEntryLineLists) {
    updateTreasuryEntryLine(id: $id, input: $input, lists: $lists) {
      ...TreasuryEntryFields
    }
  }
`);
const RemoveEntryLine = graphql(`
  mutation RemoveTreasuryEntryLine($id: ID!) {
    removeTreasuryEntryLine(id: $id) {
      ...TreasuryEntryFields
    }
  }
`);
const PointItems = graphql(`
  mutation PointTreasuryItems(
    $entryIds: [ID!]
    $lineIds: [ID!]
    $occurrences: [TreasuryPointedOccurrenceInput!]
    $lineOccurrences: [TreasuryPointedLineOccurrenceInput!]
    $pointed: Boolean!
  ) {
    pointTreasuryItems(entryIds: $entryIds, lineIds: $lineIds, occurrences: $occurrences, lineOccurrences: $lineOccurrences, pointed: $pointed) {
      ...TreasuryEntryFields
    }
  }
`);
const DeleteEntry = graphql(`
  mutation DeleteTreasuryEntry($id: ID!) {
    deleteTreasuryEntry(id: $id)
  }
`);
const RealizeForecast = graphql(`
  mutation RealizeTreasuryForecast($id: ID!, $occurrence: Date!, $date: Date!, $amount: Float!, $intoEntryId: ID, $partLineIds: [ID!], $partRest: Boolean) {
    realizeTreasuryForecast(id: $id, occurrence: $occurrence, date: $date, amount: $amount, intoEntryId: $intoEntryId, partLineIds: $partLineIds, partRest: $partRest) {
      id
    }
  }
`);
const MoveIntoSplit = graphql(`
  mutation MoveTreasuryEntriesIntoSplit($entryIds: [ID!]!, $targetId: ID!, $copy: Boolean) {
    moveTreasuryEntriesIntoSplit(entryIds: $entryIds, targetId: $targetId, copy: $copy) {
      id
      label
    }
  }
`);
const TransferLines = graphql(`
  mutation TransferTreasuryEntryLines($lineIds: [ID!]!, $targetId: ID!) {
    transferTreasuryEntryLines(lineIds: $lineIds, targetId: $targetId) {
      id
      label
    }
  }
`);
const TransferLinesToNewEntry = graphql(`
  mutation TransferTreasuryEntryLinesToNewEntry($lineIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $cardId: ID, $debitMonth: String) {
    transferTreasuryEntryLinesToNewEntry(lineIds: $lineIds, accountId: $accountId, date: $date, label: $label, cardId: $cardId, debitMonth: $debitMonth) {
      id
      label
    }
  }
`);
const GroupEntries = graphql(`
  mutation GroupTreasuryEntries($entryIds: [ID!]!, $accountId: ID!, $date: Date!, $label: String!, $amount: Float!, $copy: Boolean) {
    groupTreasuryEntries(entryIds: $entryIds, accountId: $accountId, date: $date, label: $label, amount: $amount, copy: $copy) {
      id
      label
    }
  }
`);

const CardsDocument = graphql(`
  query TreasuryCards {
    treasuryCards {
      id
      label
      color
      iconUrl
      position
      archived
      accountId
      methodId
      debitDay
      entryCount
    }
  }
`);

graphql(`
  fragment TreasuryCardDebitFields on TreasuryCardDebit {
    cardId
    label
    accountId
    month
    day
    doneOn
    date
    status
    amount
    archived
    entries {
      id
    }
    occurrences {
      entryId
      occurrence
      amount
      counted
    }
  }
`);

const CardDebitsDocument = graphql(`
  query TreasuryCardDebits($toMonth: String!, $doneFrom: Date, $doneTo: Date, $drafts: Boolean) {
    treasuryCardDebits(toMonth: $toMonth, doneFrom: $doneFrom, doneTo: $doneTo, drafts: $drafts) {
      ...TreasuryCardDebitFields
    }
  }
`);

const CreateCard = graphql(`
  mutation CreateTreasuryCard($input: TreasuryCardInput!) {
    createTreasuryCard(input: $input) {
      id
    }
  }
`);
const UpdateCard = graphql(`
  mutation UpdateTreasuryCard($id: ID!, $input: TreasuryCardPatch!) {
    updateTreasuryCard(id: $id, input: $input) {
      id
    }
  }
`);
const DeleteCard = graphql(`
  mutation DeleteTreasuryCard($id: ID!) {
    deleteTreasuryCard(id: $id)
  }
`);
const SetCardDebitDone = graphql(`
  mutation SetTreasuryCardDebitDone($cardId: ID!, $month: String!, $date: Date) {
    setTreasuryCardDebitDone(cardId: $cardId, month: $month, date: $date) {
      cardId
    }
  }
`);

/**
 * Deferred debit cards: not archived first, then by position.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasuryCards() {
  return useQuery({ queryKey: treasuryCardsKey, queryFn: async () => (await execute(CardsDocument)).treasuryCards });
}

/**
 * Debits of the cards by card then month: of every month until a month (its movements by id, its occurrences still
 * expected, counted or not), or only those ticked « prélèvement effectué » on a day of a range (`done`: the months left
 * aside); the occurrences of draft forecasts listed too with `drafts` (never counted).
 * @param {{ toMonth: string, done?: { from: string, to: string }, drafts?: boolean }} variables Last month (YYYY-MM), days ticked, drafts listed.
 * @param {boolean} [enabled] Loaded (else left aside). Optional. Default = true.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasuryCardDebits(variables: { toMonth: string; done?: { from: string; to: string }; drafts?: boolean }, enabled = true) {
  return useQuery({
    queryKey: [...treasuryCardDebitsKey, variables],
    queryFn: async () =>
      (await execute(CardDebitsDocument, { toMonth: variables.toMonth, doneFrom: variables.done?.from ?? null, doneTo: variables.done?.to ?? null, drafts: variables.drafts ?? null }))
        .treasuryCardDebits,
    enabled,
  });
}

/**
 * Treasury accounts with their balance today.
 * @param {boolean} [enabled] Loaded (else left aside). Optional. Default = true.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasuryAccounts(enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...treasuryKey, 'accounts'],
    queryFn: async () => (await execute(AccountsDocument)).treasuryAccounts,
  });
}

/**
 * Entries between two dates, latest first.
 * @param {{ from: string, to: string, accountId: string | null }} filter Period and account.
 * @param {boolean} [enabled] Loaded (else left aside). Optional. Default = true.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasuryEntries(filter: { from: string; to: string; accountId: string | null }, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...treasuryKey, 'entries', filter],
    queryFn: async () => (await execute(EntriesDocument, filter)).treasuryEntries,
  });
}

const SetBadgeAccount = graphql(`
  mutation SetTreasuryBadgeAccount($accountId: ID) {
    setTreasuryBadgeAccount(accountId: $accountId)
  }
`);

const SetDefaultCollectionAccount = graphql(`
  mutation SetDefaultCollectionAccount($accountId: ID) {
    setDefaultCollectionAccount(accountId: $accountId)
  }
`);

const InvoiceCategoriesDocument = graphql(`
  query InvoiceTreasuryCategories {
    invoiceTreasuryCategories {
      invoiceCategoryIds
      creditNoteCategoryIds
    }
  }
`);

const SetInvoiceCategories = graphql(`
  mutation SetInvoiceTreasuryCategories($invoiceCategoryIds: [ID!], $creditNoteCategoryIds: [ID!]) {
    setInvoiceTreasuryCategories(invoiceCategoryIds: $invoiceCategoryIds, creditNoteCategoryIds: $creditNoteCategoryIds)
  }
`);

/**
 * Treasury categories of the payments of invoices and of the refunds of credit notes (the budgets they count in).
 * @returns {UseQueryResult} Query state.
 */
export function useInvoiceTreasuryCategories() {
  return useQuery({ queryKey: [...treasuryKey, 'invoice-categories'], queryFn: async () => (await execute(InvoiceCategoriesDocument)).invoiceTreasuryCategories });
}

/** Query of the treasury settings (also fetched on demand: a relation opened from its birthday). */
export const treasurySettingsQuery = {
  queryKey: treasurySettingsKey,
  // Every category, those not usable for the treasury read as archived (shown on the entries having them, never offered).
  queryFn: async (): Promise<TreasurySettingsQuery> => {
    const settings = await execute(SettingsDocument);
    return { ...settings, treasuryCategories: categoriesShownFor(settings.treasuryCategories, 'TREASURY') };
  },
};

/**
 * Treasury settings: categories, payment methods and counterparties.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasurySettings() {
  return useQuery(treasurySettingsQuery);
}

/**
 * Entries whose label contains a text (at least 2 characters), to link them.
 * @param {string} text Text searched.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasuryEntrySearch(text: string) {
  const trimmed = text.trim();
  return useQuery({
    enabled: trimmed.length >= 2,
    queryKey: [...treasuryKey, 'search', trimmed],
    queryFn: async () => (await execute(EntrySearchDocument, { text: trimmed })).treasuryEntrySearch,
  });
}

/**
 * One entry, an actual entry or a forecast (opened from a link).
 * @param {string} id Entry.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasuryEntry(id: string) {
  return useQuery({ queryKey: [...treasuryKey, 'entry', id], queryFn: async () => (await execute(EntryDocument, { id })).treasuryEntry });
}

/**
 * Forecast entries (repeated ones included once).
 * @returns {UseQueryResult} Query state.
 */
export function useForecastEntries() {
  return useQuery({ queryKey: [...treasuryKey, 'forecasts'], queryFn: async () => (await execute(ForecastEntriesDocument)).forecastEntries });
}

/**
 * Balance over a period: actual until today, forecast after, with the expected movements; of one account (its entries
 * and the documents collected on it), or of all open accounts; the balance and the curve of each account when asked
 * (`perAccount`). The data of the previous variables stay shown while the next ones load (another account, period).
 * Today is the API's (in Paris); the one given here only keys the query, so that it is read again on a new day.
 * @param {{ today: string, from: string, until: string, accountId?: string | null, perAccount?: boolean }} variables Today, period, account (none: all open accounts), curve of each account.
 * @param {boolean} [enabled] Loaded (else left aside). Optional. Default = true.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasuryProjection(variables: { today: string; from: string; until: string; accountId?: string | null; perAccount?: boolean }, enabled = true) {
  return useQuery({
    enabled,
    placeholderData: keepPreviousData,
    queryKey: [...treasuryProjectionKey, variables],
    queryFn: async () => {
      const { from, until, accountId, perAccount } = variables;
      return (await execute(ProjectionDocument, { from, until, accountId, perAccount })).treasuryProjection;
    },
  });
}

/**
 * Writes an entry as saved in the queries holding it (`TREASURY_ENTRY_KEYS`).
 * @param {QueryClient} queryClient Query client.
 * @param {TreasuryEntry} entry Entry saved.
 * @returns {void}
 */
function writeEntry(queryClient: QueryClient, entry: TreasuryEntry): void {
  TREASURY_ENTRY_KEYS.forEach((queryKey) => writeInLists(queryClient, queryKey, entry));
  patchQuery<TreasuryEntry>(queryClient, [...treasuryKey, 'entry', entry.id], () => entry);
}

/**
 * A pointing (ticked off against a statement): entries, lines, occurrences of repeated forecasts and parts of their lines
 * whose pointing changes (pointed, or no longer), and the entries holding them.
 */
export interface Pointing extends PointedItems {
  pointed: boolean;
  /** Entries changed: those pointed, and those of the lines and occurrences pointed (shown changed at once). */
  holderIds: string[];
}

/**
 * Points entries, lines, occurrences of repeated forecasts and parts of their lines, or no longer; gives the entries
 * changed.
 * @param {Pointing} pointing Pointing.
 * @returns {Promise<TreasuryEntry[]>} Entries saved.
 */
const pointItems = async ({ entryIds, lineIds, occurrences, lineOccurrences, pointed }: Pointing): Promise<TreasuryEntry[]> =>
  (await execute(PointItems, { entryIds, lineIds, occurrences, lineOccurrences, pointed })).pointTreasuryItems;

/** Time the saves of a change (a bulk selection) are waited for, to tell what they unpointed in one toast (ms). */
const UNPOINTED_WAIT_MS = 400;

/** What the saves not told yet unpointed, and when they are told. */
const untold: { unpointed: Unpointed; timer?: ReturnType<typeof setTimeout> } = { unpointed: NOTHING_UNPOINTED };

/**
 * Tells what saves of entries unpointed, in one toast for the saves of a change (those answered less than
 * `UNPOINTED_WAIT_MS` apart: a bulk selection), with one « Annuler » pointing again all those that can be as they are
 * now (its failure told in a toast, the table gone or not); none, without « Annuler ».
 * @param {Unpointed} unpointed What a save unpointed.
 * @param {(pointing: Pointing) => Promise<unknown>} repoint Points again (the `point` mutation).
 * @returns {void}
 */
function tellUnpointed(unpointed: Unpointed, repoint: (pointing: Pointing) => Promise<unknown>): void {
  if (!unpointed.names.length) return;
  untold.unpointed = mergedUnpointed(untold.unpointed, unpointed);
  if (untold.timer !== undefined) clearTimeout(untold.timer);
  untold.timer = setTimeout(() => {
    const told = untold.unpointed;
    untold.unpointed = NOTHING_UNPOINTED;
    untold.timer = undefined;
    const { entryIds, lineIds, occurrences, lineOccurrences, holderIds } = told;
    // Nothing that can be pointed again as it is now (a forecast repeating now, or no longer): told without « Annuler ».
    if (!holderIds.length) notifySuccess(unpointedText(told));
    else notifyWithUndo(unpointedText(told), () => void repoint({ entryIds, lineIds, occurrences, lineOccurrences, holderIds, pointed: true }).catch(onMutationError));
  }, UNPOINTED_WAIT_MS);
}

/**
 * Writes an entry saved after a change of its fields; what the change unpointed (its amount, day or account changed; a
 * line, its amount or day), compared with the entry of the cache, is told (`tellUnpointed`).
 * @param {QueryClient} queryClient Query client.
 * @param {TreasuryEntry} entry Entry saved.
 * @param {(pointing: Pointing) => Promise<unknown>} repoint Points again (the `point` mutation).
 * @returns {void}
 */
function writeChangedEntry(queryClient: QueryClient, entry: TreasuryEntry, repoint: (pointing: Pointing) => Promise<unknown>): void {
  const unpointed = unpointedItems(cachedEntry<TreasuryEntry>(queryClient, entry.id), entry);
  writeEntry(queryClient, entry);
  tellUnpointed(unpointed, repoint);
}

/**
 * Shows the items of a pointing pointed or not in the entries of the cache holding them.
 * @param {QueryClient} queryClient Query client.
 * @param {Pointing} pointing Pointing (its items: those whose pointing changes).
 * @param {boolean} pointed Pointed, or no longer.
 * @returns {void}
 */
function showPointing(queryClient: QueryClient, pointing: Pointing, pointed: boolean): void {
  for (const id of pointing.holderIds) {
    const entry = cachedEntry<TreasuryEntry>(queryClient, id);
    if (entry) writeEntry(queryClient, withPointing(entry, pointing, pointed));
  }
}

/**
 * Mutation refreshing the accounting data once done.
 * @param {(variables: TVariables) => Promise<TResult>} mutationFn Request.
 * @returns {UseMutationResult} Mutation state.
 */
function useTreasuryMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  return useInvalidatingMutation(mutationFn, { invalidate: [accountingQueryKey] });
}

interface AccountValues {
  label: string;
  openingBalance: number;
  openingDate: string;
}

/** What entries moved into a split change: the treasury and documents, their shopping lists and comments (now the target's). */
const MOVED_ENTRY_KEYS = [accountingQueryKey, shoppingKey, commentsKey];

/**
 * Pointing of entries and lines: shown at once, saved alone, touching nothing else but the refusals foreseen of a
 * change of state (a forecast pointed is not made a draft); on an error, its items only put back (their pointing
 * changed: the opposite), another pointing saved meanwhile kept.
 * @returns {UseMutationResult<TreasuryEntry[], Error, Pointing>} Mutation state.
 */
function usePointMutation() {
  return useInvalidatingMutation(pointItems, {
    invalidate: [draftRefusalKey],
    holds: TREASURY_ENTRY_KEYS,
    optimistic: (client, pointing) => showPointing(client, pointing, pointing.pointed),
    rollback: (client, pointing) => showPointing(client, pointing, !pointing.pointed),
    written: (client, entries) => entries.forEach((entry) => writeEntry(client, entry)),
  });
}

/**
 * Changes an entry of the cache (each query holding it), when loaded whole.
 * @param {QueryClient} queryClient Query client.
 * @param {string} id Entry.
 * @param {(entry: TreasuryEntry) => TreasuryEntry} change Entry changed.
 * @returns {void}
 */
function changeCachedEntry(queryClient: QueryClient, id: string, change: (entry: TreasuryEntry) => TreasuryEntry): void {
  const entry = cachedEntry<TreasuryEntry>(queryClient, id);
  if (entry) writeEntry(queryClient, change(entry));
}

/** A change of some fields of a line of a split, as sent. */
export interface LineChange {
  lineId: string;
  input: Partial<TreasuryEntryLineInput>;
  /** Its links and documents changed by what is added and removed (`lineListChanges`). Optional. */
  lists?: LineListChanges;
  /** The line or its entry is shown by other movements (linked, realizing a forecast: `lineLinked`): they are reloaded (`lineTouchedKeys`). */
  linked: boolean;
}

/**
 * Request of a change of some fields of an entry (`updateTreasuryEntry`): the entry as saved.
 * @param {{ id: string, input: Partial<TreasuryEntryInput> }} variables Entry and fields changed.
 * @returns {Promise<TreasuryEntry>} Entry saved.
 */
const updateEntryRequest = async (variables: { id: string; input: Partial<TreasuryEntryInput> }) => (await execute(UpdateEntry, variables as never)).updateTreasuryEntry;

/**
 * Saves of the lines of a split entry, line by line and field by field, one after the other (a queue per entry: two
 * quick changes never overwrite each other), each giving back the entry as saved, written in the cache (its other
 * lines too: a link between two of its lines shows on both); what a line touches besides is reloaded in the background
 * (`lineTouchedKeys`, `lineSetTouchedKeys`), never the accounts nor the documents. A change or a removal shows at
 * once, its fields only put back on an error; a line added shows once saved. Its links and documents are sent as
 * what is added and removed (`lists`): a change made before the answer of another never undoes it. The changes of the
 * entry itself (`useTreasuryMutations().updateEntry`) go in the same queue (`entryQueue`).
 * @param {string} entryId Entry.
 * @returns {object} Mutations: `add`, `update`, `duplicate` (copies right after their lines, shown once saved), `remove`.
 */
export function useEntryLineMutations(entryId: string) {
  const point = usePointMutation();
  const shared = {
    holds: TREASURY_ENTRY_KEYS,
    written: (client: QueryClient, entry: TreasuryEntry) => writeChangedEntry(client, entry, (pointing) => point.mutateAsync(pointing)),
    background: true,
    queue: entryQueue(entryId),
  };
  return {
    add: useInvalidatingMutation(
      async ({ input }: { input: TreasuryEntryLineInput; linked: boolean }) => (await execute(AddEntryLine, { entryId, input } as never)).addTreasuryEntryLine,
      { ...shared, invalidate: ({ linked }) => lineSetTouchedKeys(linked) },
    ),
    update: useInvalidatingMutation(async ({ lineId, input, lists }: LineChange) => (await execute(UpdateEntryLine, { id: lineId, input, lists } as never)).updateTreasuryEntryLine, {
      ...shared,
      invalidate: ({ input, lists, linked }) => lineTouchedKeys({ ...input, ...Object.fromEntries(Object.keys(lists ?? {}).map((field) => [field, []])) }, linked),
      optimistic: (client, { lineId, input }) => changeCachedEntry(client, entryId, (entry) => withLineFields(entry, lineId, input)),
      // Its fields only put back as they were before the first change still waiting.
      rollback: (client, { lineId, input }, before) => {
        const held = heldEntry<TreasuryEntry>(before, entryId)?.lines.find((line) => line.id === lineId);
        if (held) changeCachedEntry(client, entryId, (entry) => withLineFields(entry, lineId, Object.fromEntries(Object.keys(input).map((field) => [field, held[field as keyof typeof held]]))));
      },
    }),
    // Copies of lines, each right after its line (their links not copied).
    duplicate: useInvalidatingMutation(async ({ lineIds }: { lineIds: string[] }) => (await execute(DuplicateEntryLines, { lineIds })).duplicateTreasuryEntryLines, {
      ...shared,
      invalidate: () => lineSetTouchedKeys(false),
    }),
    remove: useInvalidatingMutation(async ({ lineId }: { lineId: string; linked: boolean }) => (await execute(RemoveEntryLine, { id: lineId })).removeTreasuryEntryLine, {
      ...shared,
      invalidate: ({ linked }) => lineSetTouchedKeys(linked),
      optimistic: (client, { lineId }) => changeCachedEntry(client, entryId, (entry) => ({ ...entry, lines: entry.lines.filter((line) => line.id !== lineId) })),
      // The line put back in its place.
      rollback: (client, { lineId }, before) => {
        const held = heldEntry<TreasuryEntry>(before, entryId);
        if (held) changeCachedEntry(client, entryId, (entry) => withLineBack(entry, held, lineId));
      },
    }),
  };
}

/**
 * Accounts and entries edition.
 * @returns {object} Mutations.
 */
export function useTreasuryMutations() {
  const point = usePointMutation();
  return {
    setInvoiceCategories: useTreasuryMutation(
      async (variables: { invoiceCategoryIds?: string[]; creditNoteCategoryIds?: string[] }) => (await execute(SetInvoiceCategories, variables)).setInvoiceTreasuryCategories,
    ),
    // Roles of the accounts (null: none): the account of the badge of the menu, of collection by default.
    setBadgeAccount: useTreasuryMutation(async (accountId: string | null) => (await execute(SetBadgeAccount, { accountId })).setTreasuryBadgeAccount),
    setDefaultCollectionAccount: useTreasuryMutation(async (accountId: string | null) => (await execute(SetDefaultCollectionAccount, { accountId })).setDefaultCollectionAccount),
    createAccount: useTreasuryMutation(async (input: AccountValues) => (await execute(CreateAccount, { input })).createTreasuryAccount),
    updateAccount: useTreasuryMutation(async (variables: { id: string; input: Partial<AccountValues> }) => (await execute(UpdateAccount, variables)).updateTreasuryAccount),
    deleteAccount: useTreasuryMutation(async (id: string) => (await execute(DeleteAccount, { id })).deleteTreasuryAccount),
    // Deferred debit cards: changing the account or the payment method of one moves its movements and its debits.
    createCard: useTreasuryMutation(async (input: TreasuryCardInput) => (await execute(CreateCard, { input })).createTreasuryCard),
    updateCard: useTreasuryMutation(async (variables: { id: string; input: Partial<TreasuryCardInput> }) => (await execute(UpdateCard, variables)).updateTreasuryCard),
    deleteCard: useTreasuryMutation(async (id: string) => (await execute(DeleteCard, { id })).deleteTreasuryCard),
    // A month of a card ticked « prélèvement effectué » on a day (null: no longer): the balances follow.
    setCardDebitDone: useTreasuryMutation(
      async (variables: { cardId: string; month: string; date: string | null }) => (await execute(SetCardDebitDone, variables)).setTreasuryCardDebitDone,
    ),
    // A forecast created as a draft with `draft`.
    createEntry: useTreasuryMutation(async ({ draft, ...input }: TreasuryEntryInput & { draft?: boolean }) => (await execute(CreateEntry, { input, draft } as never)).createTreasuryEntry),
    // Some fields: the entry written from the answer; those that change balances, budgets or documents reload them.
    // In the queue of the entry (`entryQueue`), with the saves of its lines.
    updateEntry: useInvalidatingMutation(updateEntryRequest, {
      queue: ({ id }) => entryQueue(id),
      invalidate: ({ input }) => entryTouchedKeys(input),
      holds: TREASURY_ENTRY_KEYS,
      written: (client, entry) => writeChangedEntry(client, entry, (pointing) => point.mutateAsync(pointing)),
    }),
    point,
    deleteEntry: useTreasuryMutation(async (id: string) => (await execute(DeleteEntry, { id })).deleteTreasuryEntry),
    createMethod: useTreasuryMutation(async (input: TreasuryPaymentMethodInput) => (await execute(CreateMethod, { input })).createTreasuryPaymentMethod),
    updateMethod: useTreasuryMutation(async (variables: { id: string; input: Partial<TreasuryPaymentMethodInput> }) => (await execute(UpdateMethod, variables)).updateTreasuryPaymentMethod),
    deleteMethod: useTreasuryMutation(async (id: string) => (await execute(DeleteMethod, { id })).deleteTreasuryPaymentMethod),
    createCounterparty: useTreasuryMutation(async (input: TreasuryCounterpartyInput) => (await execute(CreateCounterparty, { input } as never)).createTreasuryCounterparty),
    updateCounterparty: useTreasuryMutation(async (variables: { id: string; input: Partial<TreasuryCounterpartyInput> }) => (await execute(UpdateCounterparty, variables as never)).updateTreasuryCounterparty),
    deleteCounterparty: useTreasuryMutation(async (id: string) => (await execute(DeleteCounterparty, { id })).deleteTreasuryCounterparty),
    // A new actual entry, or lines of an actual entry (`intoEntryId`).
    realize: useTreasuryMutation(
      async (variables: { id: string; occurrence: string; date: string; amount: number; intoEntryId?: string | null; partLineIds?: string[] | null; partRest?: boolean | null }) =>
        (await execute(RealizeForecast, variables)).realizeTreasuryForecast,
    ),
    // The entries become lines of an actual entry, then are deleted (their shopping lists go with them); copied, they stay.
    moveIntoSplit: useInvalidatingMutation(
      async (variables: { entryIds: string[]; targetId: string; copy: boolean }) => (await execute(MoveIntoSplit, variables)).moveTreasuryEntriesIntoSplit,
      { invalidate: MOVED_ENTRY_KEYS },
    ),
    // A new entry whose lines the entries become (copied: they stay).
    group: useInvalidatingMutation(
      async (variables: { entryIds: string[]; accountId: string; date: string; label: string; amount: number; copy: boolean }) => (await execute(GroupEntries, variables)).groupTreasuryEntries,
      { invalidate: MOVED_ENTRY_KEYS },
    ),
    // Lines of a split go into the split of another entry, with all they carry; both keep their amount.
    transferLines: useTreasuryMutation(async (variables: { lineIds: string[]; targetId: string }) => (await execute(TransferLines, variables)).transferTreasuryEntryLines),
    // Lines of a split become the split of a new entry (its amount their total); the entry they leave keeps its amount.
    transferLinesToNewEntry: useTreasuryMutation(
      async (variables: { lineIds: string[]; accountId: string; date: string; label: string; cardId: string | null; debitMonth: string | null }) =>
        (await execute(TransferLinesToNewEntry, variables)).transferTreasuryEntryLinesToNewEntry,
    ),
  };
}

const AddMember = graphql(`
  mutation AddTreasuryMember($contributorId: ID, $name: String, $confirmLoss: Boolean) {
    addTreasuryMember(contributorId: $contributorId, name: $name, confirmLoss: $confirmLoss) {
      id
    }
  }
`);

const RemoveMember = graphql(`
  mutation RemoveTreasuryMember($contributorId: ID!, $confirmLoss: Boolean) {
    removeTreasuryMember(contributorId: $contributorId, confirmLoss: $confirmLoss)
  }
`);

const UpdateMember = graphql(`
  mutation UpdateTreasuryMember($contributorId: ID!, $input: TreasuryMemberDetailsInput!, $confirmLoss: Boolean) {
    updateTreasuryMember(contributorId: $contributorId, input: $input, confirmLoss: $confirmLoss) {
      ...ContributorFields
    }
  }
`);

const CreateRelation = graphql(`
  mutation CreateTreasuryRelation($input: TreasuryRelationInput!, $confirmLoss: Boolean) {
    createTreasuryRelation(input: $input, confirmLoss: $confirmLoss) {
      id
    }
  }
`);

const UpdateRelation = graphql(`
  mutation UpdateTreasuryRelation($id: ID!, $input: TreasuryRelationPatch!, $confirmLoss: Boolean) {
    updateTreasuryRelation(id: $id, input: $input, confirmLoss: $confirmLoss) {
      ...TreasuryRelationFields
    }
  }
`);

const DeleteRelation = graphql(`
  mutation DeleteTreasuryRelation($id: ID!, $confirmLoss: Boolean) {
    deleteTreasuryRelation(id: $id, confirmLoss: $confirmLoss)
  }
`);

const TurnMemberIntoRelation = graphql(`
  mutation TurnTreasuryMemberIntoRelation($contributorId: ID!, $confirmLoss: Boolean) {
    turnTreasuryMemberIntoRelation(contributorId: $contributorId, confirmLoss: $confirmLoss) {
      id
    }
  }
`);

const TurnRelationIntoMember = graphql(`
  mutation TurnTreasuryRelationIntoMember($id: ID!, $confirmLoss: Boolean) {
    turnTreasuryRelationIntoMember(id: $id, confirmLoss: $confirmLoss) {
      id
    }
  }
`);

const SaveContext = graphql(`
  mutation SaveTreasuryContext($id: ID, $input: LabelColorInput!) {
    saveTreasuryContext(id: $id, input: $input) {
      id
    }
  }
`);

/** Values of a relation: its fields and its details. */
export type RelationValues = { name: string; note: string | null; contributorId: string | null } & PersonDetailsValues;

/**
 * Members of the team or household, relations, contexts (a new one is a kind of éphémérides of the calendar).
 * A member is a contributor: adding one also refreshes the contributors of the tasks and projects. The birthdays
 * follow the members and the relations (added, moved or gone): the occurrences of routines lost are confirmed first,
 * and what depends on them refreshed; a contributor linked to a relation shows its details (the contributors refreshed).
 * @returns {object} Mutations.
 */
export function useTreasuryTeamMutations() {
  const people = { invalidate: [accountingQueryKey, tasksQueryKey, projectTreeQueryKey, ...SLOT_DEPENDENT_KEYS] };
  return {
    addMember: useInvalidatingMutation(
      async (variables: { contributorId?: string; name?: string }) => withLossConfirmation(async (confirmLoss) => (await execute(AddMember, { ...variables, confirmLoss })).addTreasuryMember),
      people,
    ),
    removeMember: useInvalidatingMutation(
      async (contributorId: string) => withLossConfirmation(async (confirmLoss) => (await execute(RemoveMember, { contributorId, confirmLoss })).removeTreasuryMember),
      people,
    ),
    // Written from the answer (its contributor): its addresses and phones touch nothing else; its birthday, what follows it.
    updateMember: useInvalidatingMutation(
      async (variables: { contributorId: string; input: Partial<PersonDetailsValues> }) =>
        withLossConfirmation(async (confirmLoss) => (await execute(UpdateMember, { ...variables, confirmLoss })).updateTreasuryMember),
      {
        invalidate: ({ input }) => touchedKeys(input, { emails: [], phones: [] }, people.invalidate),
        holds: [tasksQueryKey],
        written: (queryClient, contributor) => writeContributor(queryClient, contributor),
      },
    ),
    createRelation: useInvalidatingMutation(
      async (input: RelationValues) => withLossConfirmation(async (confirmLoss) => (await execute(CreateRelation, { input, confirmLoss })).createTreasuryRelation, linkLossDialog),
      people,
    ),
    // Written from the answer (in the settings); what its fields touch reloaded (`relationTouchedKeys`).
    updateRelation: useInvalidatingMutation(
      async (variables: { id: string; input: Partial<RelationValues> }) =>
        withLossConfirmation(async (confirmLoss) => (await execute(UpdateRelation, { ...variables, confirmLoss })).updateTreasuryRelation, linkLossDialog),
      {
        invalidate: ({ input }) => relationTouchedKeys(input, people.invalidate),
        holds: [treasurySettingsKey],
        written: (queryClient, relation) =>
          patchQuery<TreasurySettingsQuery>(queryClient, treasurySettingsKey, (data) => ({ ...data, treasuryRelations: replacedById(data.treasuryRelations, relation) })),
      },
    ),
    deleteRelation: useInvalidatingMutation(async (id: string) => withLossConfirmation(async (confirmLoss) => (await execute(DeleteRelation, { id, confirmLoss })).deleteTreasuryRelation), people),
    // A member made a relation: gives the relation; its lines and budgets go with it.
    memberToRelation: useInvalidatingMutation(
      async (contributorId: string) => withLossConfirmation(async (confirmLoss) => (await execute(TurnMemberIntoRelation, { contributorId, confirmLoss })).turnTreasuryMemberIntoRelation),
      people,
    ),
    // A relation made a member: gives the member; its events, beneficiaries and people of the supplies go to it too.
    relationToMember: useInvalidatingMutation(
      async (id: string) => withLossConfirmation(async (confirmLoss) => (await execute(TurnRelationIntoMember, { id, confirmLoss })).turnTreasuryRelationIntoMember),
      { invalidate: [...people.invalidate, calendarQueryKey, shoppingKey, stockKey, listsKey] },
    ),
    saveContext: useInvalidatingMutation(async (variables: { id: string | null; input: { label: string; color: string } }) => (await execute(SaveContext, variables)).saveTreasuryContext, {
      invalidate: [treasuryKey, calendarQueryKey],
    }),
  };
}

graphql(`
  fragment TreasuryBudgetFields on TreasuryBudget {
    id
    archived
    draft
    month
    memberId
    relationId
    contextId
    categoryIds
    amount
    repeatEvery
    repeatUntil
  }
`);

const BudgetsDocument = graphql(`
  query TreasuryBudgets($from: String!, $to: String!) {
    treasuryBudgets {
      ...TreasuryBudgetFields
    }
    treasuryBudgetReport(from: $from, to: $to) {
      month
      memberId
      relationId
      contextId
      categoryIds
      budget
      actual
      forecast
      budgeted
    }
  }
`);

const CreateBudget = graphql(`
  mutation CreateTreasuryBudget($input: TreasuryBudgetInput!, $draft: Boolean) {
    createTreasuryBudget(input: $input, draft: $draft) {
      ...TreasuryBudgetFields
    }
  }
`);

const UpdateBudget = graphql(`
  mutation UpdateTreasuryBudget($id: ID!, $input: TreasuryBudgetPatch!) {
    updateTreasuryBudget(id: $id, input: $input) {
      ...TreasuryBudgetFields
    }
  }
`);


const DeleteBudget = graphql(`
  mutation DeleteTreasuryBudget($id: ID!) {
    deleteTreasuryBudget(id: $id)
  }
`);

export type TreasuryBudget = TreasuryBudgetsQuery['treasuryBudgets'][number];
export type BudgetReportRow = TreasuryBudgetsQuery['treasuryBudgetReport'][number];

/**
 * Budgets, and their comparison with the movements of a range of months.
 * @param {string} from First month (YYYY-MM).
 * @param {string} to Last month (YYYY-MM).
 * @returns {UseQueryResult<TreasuryBudgetsQuery>} Query state.
 */
export function useTreasuryBudgets(from: string, to: string) {
  return useQuery({ queryKey: [...treasuryBudgetsKey, from, to], queryFn: () => execute(BudgetsDocument, { from, to }), placeholderData: (previous) => previous });
}

const BudgetChartDocument = graphql(`
  query TreasuryBudgetChart($from: String, $to: String!) {
    treasuryBudgetChart(from: $from, to: $to) {
      kind
      month
      memberId
      relationId
      contextId
      categoryIds
      direction
      budget
      actual
      forecast
    }
  }
`);

export type BudgetChartRow = TreasuryBudgetChartQuery['treasuryBudgetChart'][number];

/**
 * Rows of the budget charts over a range of months (the budgets of the report, what no budget covers, the totals), under
 * their own key (`treasuryBudgetChartKey`, reloaded by the budgets and the entries changed), the previous ones kept
 * while another range loads (a period moved from the card of a chart).
 * @param {string | null} from First month (YYYY-MM); null: from the first month of a budget or a movement.
 * @param {string} to Last month (YYYY-MM).
 * @param {boolean} [enabled] Whether to load them. Optional. Default = true.
 * @returns {UseQueryResult<BudgetChartRow[]>} Query state.
 */
export function useTreasuryBudgetChart(from: string | null, to: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...treasuryBudgetChartKey, from, to],
    queryFn: async () => (await execute(BudgetChartDocument, { from, to })).treasuryBudgetChart,
    placeholderData: (previous) => previous,
  });
}

/**
 * Budgets query of the cache with a budget saved written in it; another query under the key (none), unchanged.
 * @param {unknown} data Data of a query under the key of the budgets.
 * @param {TreasuryBudget} budget Budget saved.
 * @returns {unknown} Data.
 */
export function withBudgetWritten<T>(data: T, budget: TreasuryBudget): T {
  if (!data || typeof data !== 'object' || !('treasuryBudgets' in data)) return data;
  const budgets = data as unknown as TreasuryBudgetsQuery;
  return { ...budgets, treasuryBudgets: replacedById(budgets.treasuryBudgets, budget) } as T;
}

/**
 * Budgets creation, change and deletion.
 * @returns {object} Mutations.
 */
export function useTreasuryBudgetMutations() {
  return {
    // Created as a draft with `draft`.
    create: useTreasuryMutation(async ({ draft, ...input }: TreasuryBudgetInput & { draft?: boolean }) => (await execute(CreateBudget, { input, draft })).createTreasuryBudget),
    // Some fields of a budget and its repetitions: written from the answer, the comparison of the budgets reloaded
    // (`budgetTouchedKeys`).
    update: useInvalidatingMutation(async (variables: { id: string; input: Partial<TreasuryBudgetInput> }) => (await execute(UpdateBudget, variables as never)).updateTreasuryBudget, {
      invalidate: ({ input }) => budgetTouchedKeys(input),
      holds: [treasuryBudgetsKey],
      written: (queryClient, budget) => queryClient.setQueriesData<TreasuryBudgetsQuery>({ queryKey: treasuryBudgetsKey }, (data) => withBudgetWritten(data, budget)),
    }),
    remove: useTreasuryMutation(async (id: string) => (await execute(DeleteBudget, { id })).deleteTreasuryBudget),
  };
}

const LoansDocument = graphql(`
  query TreasuryLoans($until: Date!) {
    treasuryLoans(until: $until) {
      relationId
      balance
      forecastBalance
      totalBalance
      out
      in
      items {
        lineId
        entryId
        status
        date
        label
        amount
      }
    }
  }
`);

const ImportStatement = graphql(`
  mutation ImportTreasuryStatement($accountId: ID!, $mapping: JSON, $rows: [TreasuryStatementRowInput!]!) {
    importTreasuryStatement(accountId: $accountId, mapping: $mapping, rows: $rows)
  }
`);

export type RelationLoans = TreasuryLoansQuery['treasuryLoans'][number];

/**
 * Loans with the relations, both ways: of the actual entries, and of the forecasts for each occurrence still expected
 * until a day (that of the forecast), overdue ones included.
 * @param {string} until Last day of the forecast occurrences.
 * @returns {UseQueryResult} Query state.
 */
export function useTreasuryLoans(until: string) {
  return useQuery({ queryKey: [...treasuryLoansKey, until], queryFn: async () => (await execute(LoansDocument, { until })).treasuryLoans });
}

/**
 * Import of the operations of a bank statement (new entries, forecasts realized, or debits of cards ticked « prélèvement effectué »).
 * @returns {UseMutationResult} Mutation state.
 */
export function useImportStatement() {
  return useTreasuryMutation(
    async (variables: {
      accountId: string;
      mapping: unknown;
      rows: { date: string; label: string; amount: number; forecastId: string | null; occurrence: string | null; cardId: string | null; month: string | null }[];
    }) => (await executeLong(ImportStatement, variables)).importTreasuryStatement as { created: number; realized: number; debited: number },
  );
}
