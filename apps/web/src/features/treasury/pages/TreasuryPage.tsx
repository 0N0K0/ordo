import { toggledIn } from '../../../lib/sets';
import { draftTitle } from '../../../lib/drafts';
import { useSearchParam } from '../../../hooks/use-search-params';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { PAGES, documentPath } from '../../../app/pages';
import { SETTINGS_PARAM } from '../../../components/page/page-settings';
import { openFormPanel } from '../../../components/panels/panels';
import { PageHeader } from '../../../components/page/PageHeader';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { DetailSkeleton } from '../../../components/feedback/Skeletons';

import { useEntryCellSave } from '../hooks/use-entry-cell-save';
import { useEntryDuplicate } from '../hooks/use-entry-duplicate';

import { Anchor, Badge, Group, Select, Stack, Text } from '@mantine/core';
import { mapById, movesAccount } from '@ordo/shared';
import { ArrowsSplitIcon, BankIcon, CalendarPlusIcon, CheckIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { DraftBadge } from '../../../components/feedback/DraftBadge';
import { countOf } from '../../../lib/text';
import { draftRowsAction, newDraftEntry } from '../../../components/actions/draft-entries';
import { useSetDraft } from '../../../hooks/use-set-draft';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useState } from 'react';
import { Link } from 'react-router';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { EditableDate, EditableText } from '../../../components/data-table/cells/EditableCells';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { readOnlyCells } from '../../../components/data-table/table/data-table';
import { monthOfDay, parisToday } from '../../../lib/dates';

import {
  treasuryKey,
  useTreasuryCards,
  useForecastEntries,
  useTreasuryProjection,
  type ForecastEntry,
  type ProjectionItem,
  type TreasuryAccount,
  type TreasuryEntry,
} from '../api';
import { EntriesPanel } from '../components/EntriesPanel';
import { DetailsToggle } from '../components/entry-cells';
import { entryFieldCells } from '../components/entry-columns';
import { forecastColumns, forecastPointable, type ForecastRow } from '../lib/treasury-columns';
import { usePointedRows } from '../hooks/use-pointing';
import { useEntryEnv } from '../hooks/use-entry-env';
import { saveEntriesOnce, type AnyEntry, type EntrySave } from '../lib/entry-env';
import { bulkCellLabels, bulkSaver, changeOf } from '../../../components/data-table/selection/bulk-edit';
import type { EntryValues } from '../lib/entry-values';
import { EntryLinesTable } from '../components/EntryLinesTable';
import { occurrenceAmountOf, occurrenceAmounts } from '../lib/realizations';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { EntryUrl } from '../components/EntryUrl';
import { CardsPanel } from '../components/CardsPanel';
import { putOnCardActions } from '../components/put-on-card';
import { ACCOUNT_PARAM, CARDS_TAB, cardPrefill, cardsTabShown } from '../lib/cards';
import { unarchived } from '../../../lib/archive';
import { CardDebitLink } from '../components/CardDebitLink';
import { EntryForm } from '../components/EntryForm';
import { SettingsPanel } from '../components/SettingsPanel';
import { AccountItemForm } from '../components/TreasuryItemForms';
import { BudgetsPanel } from '../components/BudgetsPanel';
import { LoansPanel } from '../components/LoansPanel';
import { PageTabs } from '../../../components/tabs/PageTabs';
import { PageSettings } from '../../../components/page/PageSettings';
import * as fmt from '../../../lib/format';
import { archiveItemsAction, duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { SignedAmount, SignedAmountCell } from '../../../components/money/SignedAmount';
import { useDeleteEntries, useDeleteForecastOccurrence } from '../hooks/use-delete-entries';
import { useSplitMoves } from '../hooks/use-split-moves';
import { compensationEntry } from '../components/open-compensation';
import { RealizeForm } from '../components/RealizeForm';
import { occurrenceEntry } from '../../../components/actions/occurrence-entries';
import { useRecurringInvoices } from '../../accounting/api/documents';
import { useRecurringOccurrenceMenu } from '../../accounting/hooks/use-recurring-occurrence-menu';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';
import { itemSelectProps } from '../../../components/items/item-look';
import { TreasuryDashboard } from '../components/TreasuryDashboard';
import { defaultProjectionPeriod } from '../lib/receivables';
import { chosenAccountId, shownItems } from '../lib/account-balances';
import { useShownAccounts } from '../hooks/use-shown-accounts';
import { AMOUNT_START_FOOTER } from '../lib/start-footers';

/** No account yet. */
const NO_ACCOUNTS: TreasuryAccount[] = [];


type Dialog = { kind: 'entry'; entry?: TreasuryEntry | ForecastEntry; status?: 'ACTUAL' | 'FORECAST'; draft?: boolean; prefill?: Partial<EntryValues> } | { kind: 'realize'; item: ProjectionItem } | null;

/** Tabs of the treasury page: its dashboard first. */
const TREASURY_TABS = ['dashboard', 'forecast', 'entries', 'budgets', 'loans'] as const;

/** Tabs of the treasury page once a deferred debit card exists: its tab after the movements. */
const TREASURY_TABS_WITH_CARDS = ['dashboard', 'forecast', 'entries', CARDS_TAB, 'budgets', 'loans'] as const;

/** Former tabs of the page: the settings and the accounts, in the settings sidebar. */
const TREASURY_MOVED_TABS = { settings: { changes: { [SETTINGS_PARAM]: '1' }, only: true }, accounts: { changes: { [SETTINGS_PARAM]: '1' }, only: true } };

/**
 * Treasury: its dashboard (key figures, balance curve, dashboards of the treasury), expected movements (forecasts,
 * invoices due, coming recurring invoices, debits of the deferred debit cards), actual movements of a month or a year,
 * the deferred debit cards (once one exists), budgets, loans, and the settings
 * (accounts, categories, payment methods, counterparties); the account chosen in the header filters every tab.
 * @returns {JSX.Element} Page.
 */
export function TreasuryPage() {
  const today = parisToday();
  const [settingsParam] = useSearchParam(SETTINGS_PARAM);
  // The old settings and accounts tabs: in the settings sidebar.
  // The tab of the cards: once a card exists.
  const { data: cards } = useTreasuryCards();
  const withCards = cardsTabShown(cards);
  const [tab, setTab] = usePageTab<string>(withCards ? TREASURY_TABS_WITH_CARDS : TREASURY_TABS, TREASURY_TABS[0], TREASURY_MOVED_TABS);
  // The forecast (expected movements) reaches a year ahead; asked as the dashboard asks it by default (one query).
  const { from, until } = defaultProjectionPeriod(today);
  // Each account in the color it has everywhere (its avatar, its balance, its curve).
  const { accounts: stored, colors, isPending: accountsPending } = useShownAccounts();
  // Read by the display bricks (selects, chips of the columns) in the color they have everywhere.
  const accounts = stored && shownItems(stored);
  // Account shown (the address keeps it): its balance, curve, forecast and entries; none: all open accounts.
  const [accountParam, setAccountParam] = useSearchParam(ACCOUNT_PARAM);
  const accountId = chosenAccountId(accounts ?? NO_ACCOUNTS, accountParam);
  // The balance and the curve of each account: for all accounts only.
  const { data: projection } = useTreasuryProjection({ today, from, until, accountId, perAccount: accountId === null }, !accountsPending);
  const { data: forecasts } = useForecastEntries();
  const deleteEntries = useDeleteEntries();
  const deleteForecastOccurrence = useDeleteForecastOccurrence();
  // Recurring invoices, whose occurrences have their actions in the forecast.
  const { data: recurringInvoices } = useRecurringInvoices();
  const recurringById = mapById(recurringInvoices ?? []);
  const recurringOccurrenceMenu = useRecurringOccurrenceMenu();
  const setArchived = useSetArchived('TREASURY_ENTRY', [treasuryKey]);
  const setDraft = useSetDraft('TREASURY_ENTRY');
  const saveEntry = useEntryCellSave();
  const splitMoves = useSplitMoves(accounts ?? NO_ACCOUNTS);

  const env = useEntryEnv(accounts ?? NO_ACCOUNTS);
  const forecastById = mapById(forecasts ?? []);
  const forecastOf = ({ item }: ForecastRow) => (item.entryId ? forecastById.get(item.entryId) : undefined);
  // Rows whose splits are unfolded.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const forecastKey = ({ item, index }: ForecastRow) => `${item.kind}-${item.entryId ?? item.documentId ?? item.importedDocumentId ?? item.recurringInvoiceId ?? item.cardId}-${item.dueDate}-${index}`;
  const unfold = (key: string) => setUnfolded((current) => toggledIn(current, key));
  const columns = forecastColumns(forecastOf, env);
  // Archived forecasts and documents are hidden unless the view includes them (they still count in the balances and the
  // curve: real money).
  const forecastView = useDataView({
    tableKey: 'treasury-forecast',
    getKey: forecastKey,
    columns,
    // A movement on a card does not change the balance: the debit of its card stands for it here; a draft on a card,
    // counted nowhere (nor in its debit), stays here to be made active.
    rows: (projection?.items ?? []).flatMap((item, index) => (movesAccount(item) || item.draft ? [{ item, index }] : [])),
    title: 'Prévisionnel',
    startFooter: AMOUNT_START_FOOTER,
    archived: (row) => row.item.archived || (forecastOf(row)?.archived ?? false),
  });
  /**
   * Saves the forecast entries of rows, each once (a repeating one shows on several rows); rows without entry (an
   * invoice due…) and changes that do not fit are left out.
   * @param {ForecastRow[]} rows Rows.
   * @param {(row: ForecastRow) => Partial<EntryValues>} changeFor Change of each.
   * @returns {void}
   */
  const saveForecasts = (rows: ForecastRow[], changeFor: (row: ForecastRow) => Partial<EntryValues>) => saveEntriesOnce(rows, forecastOf, changeFor, saveEntry);
  const forecastLabel = bulkCellLabels<ForecastRow>(forecastView, (row) => row.item.label);
  // A forecast, each occurrence of a repeated one, an actual entry to come: pointed alone, at once (archived ones read only).
  const forecastPointed = usePointedRows<ForecastRow>(
    forecastView,
    (row) => (forecastOf(row)?.archived ? null : forecastPointable(row, forecastOf(row))),
    (row) => forecastLabel('pointed', row, 'Pointé'),
  );
  const forecastBulk = bulkSaver<ForecastRow, Partial<EntryValues>>(forecastView, (row, change) => saveForecasts([row], () => change), saveForecasts);
  /**
   * Save of a column of a row, as the entry cells call it.
   * @param {ForecastRow} row Row.
   * @returns {(column: string) => EntrySave} Save of a column.
   */
  const forecastSave =
    (row: ForecastRow) =>
    (column: string): EntrySave =>
    (_entry, change) =>
      forecastBulk(column)(row, (target) => {
        const entry = forecastOf(target);
        return entry ? changeOf(change, entry) : {};
      });
  /**
   * Amount of a row of a forecast (`occurrenceAmounts`): that of its occurrence, changed in place when it is the
   * forecast's (an occurrence with an amount of its own, its exception, shows it: it changes from its menu, as its
   * date), with what is still expected under it once a part is realized.
   * @param {ForecastRow} row Row.
   * @param {AnyEntry} entry Its forecast.
   * @param {boolean} [readOnly] Never changed in place (an archived forecast). Optional. Default = false.
   * @returns {JSX.Element} Cell.
   */
  const forecastAmountCell = (row: ForecastRow, entry: AnyEntry, readOnly = false) => {
    const { amount, editable, remaining } = occurrenceAmounts(entry, row.item);
    return (
      <StackedValues align="flex-end" gap={0}>
        {editable && !readOnly ? (
          <SignedAmountCell value={amount} label={forecastLabel('amount', row, 'Montant')} onSave={(change) => forecastSave(row)('amount')(entry, change)} />
        ) : (
          <SignedAmount value={amount} />
        )}
        {remaining !== null && (
          <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
            Reste attendu : <SignedAmount value={remaining} size="xs" c="dimmed" />
          </Text>
        )}
      </StackedValues>
    );
  };
  /**
   * Opens the form of an entry (new or changed) or the realization of a forecast.
   * @param {NonNullable<Dialog>} dialog Form.
   * @returns {void}
   */
  const openDialog = (dialog: NonNullable<Dialog>) =>
    openFormPanel(
      dialog.kind === 'realize'
        ? 'Réaliser la prévision'
        : dialog.entry
          ? 'Modifier le mouvement'
          : dialog.status === 'FORECAST'
            ? draftTitle('Nouvelle prévision', dialog.draft)
            : 'Nouveau mouvement',
      (close) => (dialog.kind === 'entry' ? <EntryForm entry={dialog.entry} status={dialog.status} draft={dialog.draft} prefill={dialog.prefill && { values: dialog.prefill, links: [] }} onDone={close} /> : <RealizeForm item={dialog.item} forecast={dialog.item.entryId ? forecastById.get(dialog.item.entryId) : undefined} onDone={close} />),
      // An entry has a table of lines (its split).
      dialog.kind === 'entry' ? 'lg' : 'md',
    );

  // « Dupliquer » of an entry or a forecast: saved at once, then its form opens.
  const duplicateEntry = useEntryDuplicate((entry) => openDialog({ kind: 'entry', entry }));

  if (accountsPending) return <DetailSkeleton />;

  // A new entry or forecast: in the bar of the tables of entries, where they are listed.
  const newEntry = (
    <ActionButton
      icon={<PlusIcon aria-hidden />}
      onClick={() => openDialog({ kind: 'entry', status: 'ACTUAL' })}
      menu={[
        { label: 'Nouvelle prévision', icon: <CalendarPlusIcon aria-hidden />, onClick: () => openDialog({ kind: 'entry', status: 'FORECAST' }) },
        // Only a forecast may be a draft.
        newDraftEntry(() => openDialog({ kind: 'entry', status: 'FORECAST', draft: true }), draftTitle('Nouvelle prévision', true)),
      ]}
    >
      Nouveau mouvement
    </ActionButton>
  );

  // From the tab of the cards: on the first card not archived (of the account chosen, if it has one), debited this month.
  const openCards = unarchived(cards ?? []);
  const firstCard = openCards.find((card) => card.accountId === accountId) ?? openCards[0];
  const cardValues = firstCard && cardPrefill(firstCard, monthOfDay(today), today);
  const newCardEntry = (
    <ActionButton
      icon={<PlusIcon aria-hidden />}
      disabled={!cardValues}
      onClick={() => openDialog({ kind: 'entry', status: 'ACTUAL', prefill: cardValues })}
      menu={[{ label: 'Nouvelle prévision', icon: <CalendarPlusIcon aria-hidden />, onClick: () => openDialog({ kind: 'entry', status: 'FORECAST', prefill: cardValues }) }]}
    >
      Nouveau mouvement
    </ActionButton>
  );

  if (!accounts?.length) {
    return (
      <Stack gap="md">
        <PageHeader
          title={PAGES.treasury.label}
          actions={
            <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => openFormPanel('Nouveau compte', (close) => <AccountItemForm onDone={() => close()} />)}>
              Nouveau compte
            </ActionButton>
          }
        />
        <EmptyState icon={<BankIcon aria-hidden />} message="Aucun compte. Créez votre compte bancaire avec le solde de votre relevé à une date : les mouvements et le prévisionnel partent de là." />
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      <PageHeader
        title={PAGES.treasury.label}
        actions={
          <Select
            size="xs"
            w={220}
            aria-label="Compte"
            placeholder="Tous les comptes"
            clearable
            {...itemSelectProps(accounts, accountId)}
            value={accountId}
            onChange={setAccountParam}
          />
        }
      />
      <PageTabs
        value={tab}
        onChange={(value) =>
          // The settings sidebar and the account chosen stay as they are.
          setTab(value, { [SETTINGS_PARAM]: settingsParam, [ACCOUNT_PARAM]: accountId }, { only: true })
        }
        keepMounted={false}
      >
        <PageTabs.List>
          <PageTabs.Tab value="dashboard">Tableau de bord</PageTabs.Tab>
          <PageTabs.Tab value="forecast">Prévisionnel</PageTabs.Tab>
          <PageTabs.Tab value="entries">Mouvements</PageTabs.Tab>
          {withCards && <PageTabs.Tab value={CARDS_TAB}>Cartes à débit différé</PageTabs.Tab>}
          <PageTabs.Tab value="budgets">Budgets</PageTabs.Tab>
          <PageTabs.Tab value="loans">Prêts</PageTabs.Tab>
        </PageTabs.List>

        <PageTabs.Panel value="dashboard">
          <TreasuryDashboard accounts={accounts} accountId={accountId} colors={colors} />
        </PageTabs.Panel>

        <PageTabs.Panel value="forecast">
          <DataTable
            framed
            view={forecastView}
            selectionLabel={(count) => selectedLabel(count, ['prévision', 'prévisions'])}
            selectionActions={(rows, clear) => {
              // The forecasts entered (the invoices and recurring invoices to come are not deleted here).
              const entries = [
                ...new Map(
                  rows.flatMap((row) => {
                    const entry = forecastOf(row);
                    return entry ? [[entry.id, entry] as const] : [];
                  }),
                ).values(),
              ];
              const archive = archiveItemsAction(entries, setArchived, { noun: 'prévision', feminine: true, clear });
              return [
                draftRowsAction(entries, setDraft, { label: (count) => countOf(count, 'prévision'), feminine: true, clear }),
                forecastPointed.action(rows, 'mouvement', clear),
                ...putOnCardActions(entries, cards ?? [], clear),
                { ...archive, disabled: entries.length === 0 || archive.disabled },
                {
                  ...deleteEntries.forecasts(entries, clear, entries.length < rows.length ? ' (les factures à venir sélectionnées ne le sont pas)' : ''),
                  disabled: entries.length === 0,
                },
              ];
            }}
            bar={{ searchLabel: 'Rechercher (libellé, tiers)', actions: newEntry }}
            empty={
              <EmptyState
                compact
                message={`Rien d’attendu d’ici le ${fmt.day(until)}. Ajoutez des prévisions (loyer, charges…) : les factures validées non réglées et les factures récurrentes y figurent d’elles-mêmes.`}
              />
            }
            verticalSpacing="xs"
            highlightOnHover
            getKey={forecastKey}
            isArchived={(row) => row.item.archived || (forecastOf(row)?.archived ?? false)}
            // The debit of a card is computed: neither checked nor edited.
            readOnly={(row) => row.item.kind === 'CARD_DEBIT'}
            details={(row) => {
              const entry = forecastOf(row);
              return entry && !entry.archived && unfolded.has(forecastKey(row)) ? <EntryLinesTable entry={entry} env={env} amount={occurrenceAmountOf(entry, row.item.occurrenceDate ?? null)} occurrence={row.item.occurrenceDate ?? null} /> : null;
            }}
            cells={(row) => {
              const { item } = row;
              const entry = forecastOf(row);
              if (entry?.archived) {
                // Read only: the texts of the columns.
                return {
                  ...readOnlyCells(columns, row),
                  amount: forecastAmountCell(row, entry, true),
                  label: (
                    <Group gap={4} wrap="nowrap">
                      <Text size="sm" truncate>
                        {item.label}
                      </Text>
                      <ArchivedBadge size="xs" feminine={entry.status === 'FORECAST'} />
                    </Group>
                  ),
                };
              }
              return {
                ...(entry ? entryFieldCells(entry, env, forecastSave(row), (column, field) => forecastLabel(column, row, field)) : {}),
                date: (
                  <>
                    {/* A repeating forecast moves by its rule (its form), each other entry by its cell. */}
                    {entry && entry.recurrence == null ? (
                      <EditableDate
                        value={item.date}
                        label={forecastLabel('date', row, 'Date')}
                        onSave={(date) => date && forecastSave(row)('date')(entry, (target) => (target.recurrence == null ? { date } : {}))}
                      />
                    ) : (
                      <Text size="sm">{fmt.day(item.date)}</Text>
                    )}
                    {item.overdue && (
                      <Badge size="xs" color={LATE_COLOR} variant="light">
                        Prévu le {fmt.day(item.dueDate)}
                      </Badge>
                    )}
                  </>
                ),
                label: (
                  <>
                    {item.kind === 'CARD_DEBIT' && item.cardId && item.debitMonth ? (
                      // The debit of a card: computed, read only; its movements in the tab of the cards.
                      <CardDebitLink cardId={item.cardId} month={item.debitMonth} label={item.label} accountId={accountId} />
                    ) : item.documentId ? (
                      <Group gap={4} wrap="nowrap">
                        <Anchor component={Link} to={documentPath(item.documentId)} size="sm">
                          {item.label}
                        </Anchor>
                        {item.archived && <ArchivedBadge size="xs" />}
                      </Group>
                    ) : (
                      <Group gap={4} wrap="nowrap">
                        {entry ? (
                          <EditableText value={entry.label} label={forecastLabel('label', row, 'Libellé')} onSave={(label) => label && forecastSave(row)('label')(entry, { label })} />
                        ) : (
                          <Text size="sm">{item.label}</Text>
                        )}
                        {!entry && item.archived && <ArchivedBadge size="xs" />}
                        {entry?.draft && <DraftBadge size="xs" />}
                        <EntryUrl url={entry?.url} label={item.label} />
                        {entry && (entry.lines.length > 0 || unfolded.has(forecastKey(row))) && (
                          <DetailsToggle opened={unfolded.has(forecastKey(row))} count={entry.lines.length} label={item.label} onToggle={() => unfold(forecastKey(row))} />
                        )}
                      </Group>
                    )}
                  </>
                ),
                // An entry: its cell (`entryFieldCells`); else the name of its payer.
                ...(!entry && { payer: <Text size="sm">{item.payerName ?? ''}</Text> }),
                amount: entry ? forecastAmountCell(row, entry) : <SignedAmount value={item.amount} />,
                pointed: forecastPointed.cell(row),
              };
            }}
            actions={(row) => {
              const { item } = row;
              // An occurrence of a recurring invoice: its own actions.
              const recurring = item.recurringInvoiceId ? recurringById.get(item.recurringInvoiceId) : undefined;
              if (recurring && item.occurrenceDate) {
                const { primary, items } = recurringOccurrenceMenu(recurring, item.occurrenceDate);
                return <RowActions name={item.label} primary={primary} items={items} />;
              }
              const entry = item.entryId ? forecastById.get(item.entryId) : undefined;
              if (!entry || (item.kind !== 'ACTUAL' && item.kind !== 'FORECAST')) return null;
              // An actual entry is one dated after today; a forecast is realized, not a draft (made active first).
              const forecast = item.kind === 'FORECAST';
              const realizable = forecast && !entry.draft;
              const archiveItem = archiveEntry({ archived: entry.archived, draft: entry.draft, type: forecast ? 'Prévision' : 'Mouvement', label: entry.label, feminine: forecast }, setArchived, entry.id);
              return (
                <RowActions
                  name={item.label}
                  primary={
                    entry.archived
                      ? undefined
                      : realizable
                        ? { label: 'Réaliser', icon: <CheckIcon aria-hidden />, onClick: () => openDialog({ kind: 'realize', item }) }
                        : { label: forecast ? 'Modifier la prévision' : 'Modifier le mouvement', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openDialog({ kind: 'entry', entry }) }
                  }
                  items={[
                    realizable && !entry.archived && { label: 'Modifier la prévision', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openDialog({ kind: 'entry', entry }) },
                    !entry.archived && rowMenuEntry(duplicateRowsAction([entry], duplicateEntry)),
                    // An entry not split yet: its split opens under it, where its lines are added.
                    !entry.archived &&
                      entry.lines.length === 0 &&
                      !unfolded.has(forecastKey(row)) && { label: 'Répartir', icon: <ArrowsSplitIcon aria-hidden />, onClick: () => unfold(forecastKey(row)) },
                    // Into the split of another entry (a repeated or archived one: copied only; it is realized there by « Réaliser »); never a draft.
                    !entry.draft && rowMenuEntry(splitMoves.moveInto([entry])),
                    // Not repeated (a split one: by a split in mirror).
                    entry.recurrence == null && compensationEntry(entry, env),
                    archiveItem,
                    // A forecast: from this occurrence (this one, it and the following ones, all).
                    forecast ? occurrenceEntry('delete', () => void deleteForecastOccurrence(entry, item.occurrenceDate!)) : rowMenuEntry(deleteEntries.movements([entry])),
                  ]}
                />
              );
            }}
          />
        </PageTabs.Panel>

        <PageTabs.Panel value="entries">
          <EntriesPanel accounts={accounts} accountId={accountId} onEdit={(entry) => openDialog({ kind: 'entry', entry })} onDuplicate={duplicateEntry} actions={newEntry} />
        </PageTabs.Panel>

        {withCards && (
          <PageTabs.Panel value={CARDS_TAB}>
            <CardsPanel
              accounts={accounts}
              accountId={accountId}
              cards={cards ?? []}
              onEdit={(entry) => openDialog({ kind: 'entry', entry })}
              onNew={(status, prefill, draft) => openDialog({ kind: 'entry', status, prefill, draft })}
              onRealize={(item) => openDialog({ kind: 'realize', item })}
              onDuplicate={duplicateEntry}
              actions={newCardEntry}
            />
          </PageTabs.Panel>
        )}

        <PageTabs.Panel value="budgets">
          <BudgetsPanel />
        </PageTabs.Panel>

        <PageTabs.Panel value="loans">
          <LoansPanel />
        </PageTabs.Panel>
      </PageTabs>
      {/* Accounts, categories, payment methods, counterparties: in the settings sidebar. */}
      <PageSettings title="Paramètres de la trésorerie">
        <SettingsPanel />
      </PageSettings>
    </Stack>
  );
}
