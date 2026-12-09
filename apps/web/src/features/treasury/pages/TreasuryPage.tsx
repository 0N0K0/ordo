import { useSearchParam } from '../../../hooks/use-search-params';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { PAGES, documentPath } from '../../../app/pages';
import { SETTINGS_PARAM } from '../../../components/page/page-settings';
import { PeriodNav } from '../../../components/page/PeriodNav';
import { StatTile } from '../../../components/page/StatTile';
import { openFormPanel } from '../../../components/panels/panels';
import { countOf, plural } from '../../../lib/text';
import { PageHeader } from '../../../components/page/PageHeader';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { BlockSkeleton, DetailSkeleton } from '../../../components/feedback/Skeletons';

import { useEntryCellSave } from '../hooks/use-entry-cell-save';
import { useEntryDuplicate } from '../hooks/use-entry-duplicate';

import { SettingsSection } from '../../../components/settings/SettingsSection';
import { Anchor, Badge, Button, ColorSwatch, Group, Popover, SegmentedControl, Select, SimpleGrid, Stack, Text, useMantineTheme } from '@mantine/core';
import { MonthPicker, YearPicker } from '@mantine/dates';
import { addDays, CALENDAR_SCALE_OPTIONS, mapById, calendarEnd, type CalendarScale, calendarStart, shiftCalendar, sumOf } from '@ordo/shared';
import { ArrowsSplitIcon, BankIcon, CalendarPlusIcon, CheckIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { unarchived } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { EditableDate, EditableText } from '../../../components/data-table/cells/EditableCells';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { readOnlyCells } from '../../../components/data-table/table/data-table';
import { parisToday } from '../../../lib/dates';

import {
  treasuryKey,
  useForecastEntries,
  useTreasuryProjection,
  type ForecastEntry,
  type ProjectionItem,
  type TreasuryAccount,
  type TreasuryEntry,
} from '../api';
import { periodName } from '../../../lib/periods';
import { EntriesPanel } from '../components/EntriesPanel';
import { DetailsToggle } from '../components/entry-cells';
import { entryFieldCells } from '../components/entry-columns';
import { forecastColumns, type ForecastRow } from '../lib/treasury-columns';
import { forecastTotals } from '../lib/forecast-totals';
import { inOutSummary } from '../../../components/money/money-totals';
import { useEntryEnv } from '../hooks/use-entry-env';
import { type EntrySave } from '../lib/entry-env';
import { bulkCellLabels, bulkSaver, changeOf } from '../../../components/data-table/selection/bulk-edit';
import type { EntryValues } from '../lib/entry-values';
import { EntryLinesTable } from '../components/EntryLinesTable';
import { EntryUrl } from '../components/EntryUrl';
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
import { signedColor } from '../../../components/money/signed-text';
import { useDeleteEntries, useDeleteForecastOccurrence } from '../hooks/use-delete-entries';
import { useSplitMoves } from '../hooks/use-split-moves';
import { compensationEntry } from '../components/open-compensation';
import { RealizeForm } from '../components/RealizeForm';
import { occurrenceEntry } from '../../../components/actions/occurrence-entries';
import { useRecurringInvoices } from '../../accounting/api/documents';
import { useRecurringOccurrenceMenu } from '../../accounting/hooks/use-recurring-occurrence-menu';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';
import { useActiveWorkspace } from '../../workspaces/api';
import { itemSelectProps } from '../../../components/items/item-look';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { BalanceChart } from '../components/BalanceChart';
import { Refreshing } from '../../../components/feedback/Refreshing';
import { chosenAccountId, shownItems } from '../lib/account-balances';
import { useShownAccounts } from '../hooks/use-shown-accounts';

/** No account yet. */
const NO_ACCOUNTS: TreasuryAccount[] = [];

/** Search parameter of the account chosen on the page (none: all open accounts). */
const ACCOUNT_PARAM = 'account';

/**
 * Key figure of the treasury: an amount (orange below zero, as money out); a skeleton while it first loads.
 * @param {{ label: string, value: number, hint?: string, color?: string, details?: ReactNode, loading?: boolean }} props Component props.
 * @returns {JSX.Element} Tile.
 */
function AmountTile({ label, value, hint, color, details, loading }: { label: string; value: number; hint?: string; color?: string; details?: ReactNode; loading?: boolean }) {
  return <StatTile label={label} value={fmt.money(value)} hint={hint} valueColor={color ?? (value < 0 ? signedColor(value) : undefined)} details={details} loading={loading} />;
}

/**
 * Balance of each account under the total, one under the other: its color, its label and its balance (orange below
 * zero).
 * @param {{ balances: { id: string, label: string, color: string, balance: number }[] }} props Component props.
 * @returns {JSX.Element} Lines.
 */
function AccountBalanceLines({ balances }: { balances: { id: string; label: string; color: string; balance: number }[] }) {
  return (
    <StackedValues>
      {balances.map((account) => (
        <Group key={account.id} gap={6} wrap="nowrap">
          <ColorSwatch color={account.color} size={8} withShadow={false} />
          <Text size="xs" truncate>
            {account.label}
          </Text>
          <Text size="xs" fw={600} c={account.balance < 0 ? signedColor(account.balance) : undefined} style={{ whiteSpace: 'nowrap' }}>
            {fmt.money(account.balance)}
          </Text>
        </Group>
      ))}
    </StackedValues>
  );
}

type Dialog = { kind: 'entry'; entry?: TreasuryEntry | ForecastEntry; status?: 'ACTUAL' | 'FORECAST' } | { kind: 'realize'; item: ProjectionItem } | null;

/** Tabs of the treasury page. */
const TREASURY_TABS = ['forecast', 'entries', 'budgets', 'loans'] as const;

/** Former tabs of the page: the settings and the accounts, in the settings sidebar. */
const TREASURY_MOVED_TABS = { settings: { changes: { [SETTINGS_PARAM]: '1' }, only: true }, accounts: { changes: { [SETTINGS_PARAM]: '1' }, only: true } };

/**
 * Treasury: balance of the accounts, balance curve (actual, then forecast) over a month, a quarter or a
 * calendar year moved with arrows, expected movements (forecasts, invoices due, coming recurring invoices), actual movements of a
 * month or a year, the accounts, and the settings (categories, payment methods, counterparties).
 * @returns {JSX.Element} Page.
 */
export function TreasuryPage() {
  const today = parisToday();
  const [settingsParam] = useSearchParam(SETTINGS_PARAM);
  // The old settings and accounts tabs: in the settings sidebar.
  const [tab, setTab] = usePageTab(TREASURY_TABS, TREASURY_TABS[0], TREASURY_MOVED_TABS);
  // Period of the chart: a month, quarter or calendar year, moved with arrows.
  const [scale, setScale] = useState<CalendarScale>('month');
  const [periodFirst, setPeriodFirst] = useState(() => calendarStart('month', today));
  const [picking, setPicking] = useState(false);
  const from = periodFirst;
  const periodLast = calendarEnd(scale, periodFirst);
  // The forecast (expected movements) always reaches a year ahead, whatever the period shown.
  const until = periodLast > addDays(today, 365) ? periodLast : addDays(today, 365);
  // Each account in the color it has everywhere (its avatar, its balance, its curve).
  const { accounts: stored, colors, isPending: accountsPending } = useShownAccounts();
  // Read by the display bricks (selects, chips of the columns) in the color they have everywhere.
  const accounts = stored && shownItems(stored);
  // Account shown (the address keeps it): its balance, curve, forecast and entries; none: all open accounts.
  const [accountParam, setAccountParam] = useSearchParam(ACCOUNT_PARAM);
  const accountId = chosenAccountId(accounts ?? NO_ACCOUNTS, accountParam);
  // The balance and the curve of each account: for all accounts only.
  const { data: projection, isPending: projectionPending, isPlaceholderData: refreshing } = useTreasuryProjection({ today, from, until, accountId, perAccount: accountId === null }, !accountsPending);
  const theme = useMantineTheme();
  // A personal workspace has no invoicing: nothing to cash in, no due date passed.
  const { perso } = useActiveWorkspace();
  const { data: forecasts } = useForecastEntries();
  const deleteEntries = useDeleteEntries();
  const deleteForecastOccurrence = useDeleteForecastOccurrence();
  // Recurring invoices, whose occurrences have their actions in the forecast.
  const { data: recurringInvoices } = useRecurringInvoices();
  const recurringById = mapById(recurringInvoices ?? []);
  const recurringOccurrenceMenu = useRecurringOccurrenceMenu();
  const setArchived = useSetArchived('TREASURY_ENTRY', [treasuryKey]);
  const saveEntry = useEntryCellSave();
  const splitMoves = useSplitMoves(accounts ?? NO_ACCOUNTS);

  const env = useEntryEnv(accounts ?? NO_ACCOUNTS);
  const forecastById = mapById(forecasts ?? []);
  const forecastOf = ({ item }: ForecastRow) => (item.entryId ? forecastById.get(item.entryId) : undefined);
  // Rows whose splits are unfolded.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const forecastKey = ({ item, index }: ForecastRow) => `${item.kind}-${item.entryId ?? item.documentId ?? item.importedDocumentId ?? item.recurringInvoiceId}-${item.dueDate}-${index}`;
  const unfold = (key: string) =>
    setUnfolded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const columns = forecastColumns(forecastOf, env);
  // Archived forecasts and documents are hidden unless the view includes them (they still count in the balances and the
  // curve: real money).
  const forecastView = useDataView({
    tableKey: 'treasury-forecast',
    getKey: forecastKey,
    columns,
    rows: (projection?.items ?? []).map((item, index) => ({ item, index })),
    title: 'Prévisionnel',
    archived: (row) => row.item.archived || (forecastOf(row)?.archived ?? false),
  });
  /**
   * Saves the forecast entries of rows, each once (a repeating one shows on several rows); rows without entry (an
   * invoice due…) and changes that do not fit are left out.
   * @param {ForecastRow[]} rows Rows.
   * @param {(row: ForecastRow) => Partial<EntryValues>} changeFor Change of each.
   * @returns {void}
   */
  const saveForecasts = (rows: ForecastRow[], changeFor: (row: ForecastRow) => Partial<EntryValues>) => {
    const seen = new Set<string>();
    for (const row of rows) {
      const entry = forecastOf(row);
      // An archived one is read only.
      if (!entry || entry.archived || seen.has(entry.id)) continue;
      seen.add(entry.id);
      const change = changeFor(row);
      if (Object.keys(change).length) saveEntry(entry, change);
    }
  };
  const forecastLabel = bulkCellLabels<ForecastRow>(forecastView, (row) => row.item.label);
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
            ? 'Nouvelle prévision'
            : 'Nouveau mouvement',
      (close) => (dialog.kind === 'entry' ? <EntryForm entry={dialog.entry} status={dialog.status} onDone={close} /> : <RealizeForm item={dialog.item} forecast={dialog.item.entryId ? forecastById.get(dialog.item.entryId) : undefined} onDone={close} />),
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
      menu={[{ label: 'Nouvelle prévision', icon: <CalendarPlusIcon aria-hidden />, onClick: () => openDialog({ kind: 'entry', status: 'FORECAST' }) }]}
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

  const items = projection?.items ?? [];
  const receivable = sumOf(
    items.filter((item) => item.amount > 0 && (item.kind === 'INVOICE' || item.kind === 'IMPORTED')),
    (item) => item.amount,
  );
  const late = items.filter((item) => item.overdue && item.amount > 0 && item.kind !== 'FORECAST');
  const forecastSeries = (projection?.series ?? []).filter((point) => point.forecast && point.date >= from && point.date <= periodLast);
  const lowest = forecastSeries.reduce<(typeof forecastSeries)[number] | null>((low, point) => (!low || point.balance < low.balance ? point : low), null);
  // Balance at the end of the period (actual for a past year).
  const shown = (projection?.series ?? []).filter((point) => point.date >= from && point.date <= periodLast);
  const end = shown.at(-1);
  // All accounts: each one has its balance under the total and its curve, in its color (the same everywhere).
  const looks = new Map(accounts.map((account) => [account.id, { label: account.label, color: colors.get(account.id) ?? theme.colors.gray[6] }]));
  // One open account only: its curve is the total, drawn once.
  const perAccount = accountId || (projection?.accounts.length ?? 0) < 2 ? null : (projection?.accounts ?? null);
  // A personal workspace has no invoicing.
  const invoices = !perso;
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
      {/* The figures of before stay, dimmed, while those of another account or period load. */}
      <Refreshing active={refreshing}>
      <SimpleGrid cols={{ base: 1, xs: 2, md: invoices ? 4 : 2 }} spacing="md">
        <AmountTile
          label="Solde aujourd’hui"
          value={projection?.balance ?? 0}
          loading={projectionPending}
          hint={accountId ? undefined : countOf(unarchived(accounts).length, 'compte')}
          details={
            perAccount ? (
              <AccountBalanceLines balances={perAccount.map((account) => ({ id: account.accountId, label: '', color: 'gray', ...looks.get(account.accountId), balance: account.balance }))} />
            ) : undefined
          }
        />
        {invoices && (
          <>
            <AmountTile label="À encaisser" value={receivable} hint="Factures validées non réglées" color="blue" loading={projectionPending} />
            <AmountTile
              label="En retard"
              value={sumOf(late, (item) => item.amount)}
              hint={`${countOf(late.length, 'échéance')} ${plural(late.length, 'dépassée')}`}
              color={late.length ? LATE_COLOR : undefined}
              loading={projectionPending}
            />
          </>
        )}
        <AmountTile
          label={`${end?.forecast === false ? 'Solde au' : 'Solde prévu au'} ${end ? fmt.day(end.date) : '—'}`}
          value={end?.balance ?? 0}
          loading={projectionPending}
          hint={lowest ? `Point bas ${fmt.money(lowest.balance)} le ${fmt.day(lowest.date)}` : undefined}
        />
      </SimpleGrid>
      </Refreshing>

      <SettingsSection
        title="Évolution du solde"
        actions={
          <Group gap="xs">
            <PeriodNav
              current={periodFirst === calendarStart(scale, today)}
              onToday={() => setPeriodFirst(calendarStart(scale, today))}
              onPrevious={() => setPeriodFirst(shiftCalendar(scale, periodFirst, -1))}
              onNext={() => setPeriodFirst(shiftCalendar(scale, periodFirst, 1))}
            >
              <Popover opened={picking} onChange={setPicking} position="bottom" shadow="md" withArrow>
                <Popover.Target>
                  {/* eslint-disable-next-line no-restricted-syntax -- a period picker showing its value (no icon), small and discreet like a field. */}
                  <Button size="xs" variant="subtle" color="gray" miw={150} onClick={() => setPicking((open) => !open)} aria-label={`Choisir la période (${periodName(scale, periodFirst)})`}>
                    {periodName(scale, periodFirst)}
                  </Button>
                </Popover.Target>
                <Popover.Dropdown>
                  {scale === 'year' ? (
                    <YearPicker
                      value={periodFirst}
                      onChange={(value) => {
                        if (value) setPeriodFirst(calendarStart('year', value));
                        setPicking(false);
                      }}
                    />
                  ) : (
                    // A quarter is chosen by one of its months.
                    <MonthPicker
                      value={periodFirst}
                      onChange={(value) => {
                        if (value) setPeriodFirst(calendarStart(scale, value));
                        setPicking(false);
                      }}
                    />
                  )}
                </Popover.Dropdown>
              </Popover>
            </PeriodNav>
            <SegmentedControl
              size="xs"
              aria-label="Durée de la période"
              data={CALENDAR_SCALE_OPTIONS}
              value={scale}
              // The new period contains the first day of the previous one.
              onChange={(value) => {
                setScale(value as CalendarScale);
                setPeriodFirst(calendarStart(value as CalendarScale, periodFirst));
              }}
            />
          </Group>
        }
      >
        {projectionPending ? (
          <BlockSkeleton height={11} />
        ) : (
          <Refreshing active={refreshing}>
            <BalanceChart series={projection?.series ?? []} accounts={perAccount} labels={looks} from={from} last={periodLast} />
          </Refreshing>
        )}
      </SettingsSection>

      <PageTabs
        value={tab}
        onChange={(value) =>
          // The settings sidebar and the account chosen stay as they are.
          setTab(value, { [SETTINGS_PARAM]: settingsParam, [ACCOUNT_PARAM]: accountId }, { only: true })
        }
        keepMounted={false}
      >
        <PageTabs.List>
          <PageTabs.Tab value="forecast">Prévisionnel</PageTabs.Tab>
          <PageTabs.Tab value="entries">Mouvements</PageTabs.Tab>
          <PageTabs.Tab value="budgets">Budgets</PageTabs.Tab>
          <PageTabs.Tab value="loans">Prêts</PageTabs.Tab>
        </PageTabs.List>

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
              return [
                {
                  ...archiveItemsAction(entries, setArchived, { noun: 'prévision', feminine: true, clear }),
                  disabled: entries.length === 0,
                },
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
            // Money in and out of each group, linked ones offset as in the entries.
            groupSummary={(rows) => inOutSummary(forecastTotals(rows, forecastOf))}
            isArchived={(row) => row.item.archived || (forecastOf(row)?.archived ?? false)}
            details={(row) => {
              const entry = forecastOf(row);
              return entry && !entry.archived && unfolded.has(forecastKey(row)) ? <EntryLinesTable entry={entry} env={env} save={saveEntry} /> : null;
            }}
            cells={(row) => {
              const { item } = row;
              const entry = forecastOf(row);
              if (entry?.archived) {
                // Read only: the texts of the columns.
                return {
                  ...readOnlyCells(columns, row),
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
                    {item.documentId ? (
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
                // An occurrence with an amount of its own (its exception) shows it; it changes from its menu, as its date.
                amount: entry && item.amount === entry.amount ? (
                  <SignedAmountCell value={entry.amount} label={forecastLabel('amount', row, 'Montant')} onSave={(change) => forecastSave(row)('amount')(entry, change)} />
                ) : (
                  <SignedAmount value={item.amount} />
                ),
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
              // An actual entry is one dated after today; a forecast is realized.
              const forecast = item.kind === 'FORECAST';
              const archiveItem = archiveEntry({ archived: entry.archived, type: forecast ? 'Prévision' : 'Mouvement', label: entry.label, feminine: forecast }, setArchived, entry.id);
              return (
                <RowActions
                  name={item.label}
                  primary={
                    entry.archived
                      ? undefined
                      : forecast
                        ? { label: 'Réaliser', icon: <CheckIcon aria-hidden />, onClick: () => openDialog({ kind: 'realize', item }) }
                        : { label: 'Modifier le mouvement', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openDialog({ kind: 'entry', entry }) }
                  }
                  items={[
                    forecast && !entry.archived && { label: 'Modifier la prévision', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openDialog({ kind: 'entry', entry }) },
                    !entry.archived && rowMenuEntry(duplicateRowsAction([entry], duplicateEntry)),
                    // An entry not split yet: its split opens under it, where its lines are added.
                    !entry.archived &&
                      entry.lines.length === 0 &&
                      !unfolded.has(forecastKey(row)) && { label: 'Répartir', icon: <ArrowsSplitIcon aria-hidden />, onClick: () => unfold(forecastKey(row)) },
                    // Into the split of another entry (a repeated or archived one: copied only; it is realized there by « Réaliser »).
                    rowMenuEntry(splitMoves.moveInto([entry])),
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
