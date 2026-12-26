import { toggledIn } from '../../../lib/sets';
import { openFormPanel } from '../../../components/panels/panels';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';

import { Group, Stack, Switch, Text } from '@mantine/core';
import { linkedEntryTotals } from '@ordo/shared';
import { ArrowsLeftRightIcon, ArrowsSplitIcon, FileCsvIcon, FilePdfIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { useMemo, useState, type ReactNode } from 'react';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { EditableDate, EditableText } from '../../../components/data-table/cells/EditableCells';
import { useEntryCellSave } from '../hooks/use-entry-cell-save';
import { type EntryValues } from '../lib/entry-values';
import { bulkCellLabels, type BulkChange, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { useDataView, type FirstTableView, withinFilter } from '../../../components/data-table/views/use-data-view';
import { ROW_ACTIONS_WIDTH, RowActions } from '../../../components/data-table/cells/RowActions';
import { readOnlyCells } from '../../../components/data-table/table/data-table';
import { archiveItemsAction, duplicateRowsAction, rowMenuEntry, type DuplicateOptions } from '../../../components/data-table/selection/selection-actions';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { unarchived } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';

import { treasuryKey, useTreasuryCardDebits, useTreasuryCards, useTreasuryEntries, type ForecastEntry, type TreasuryAccount, type TreasuryEntry } from '../api';
import { debitEntry, isDebitEntry } from '../lib/cards';
import { CardDebitLink } from './CardDebitLink';
import { DetailsToggle, RealizedForecastLink, SettledCell } from './entry-cells';
import { useEntryEnv } from '../hooks/use-entry-env';
import { entryFieldCells } from './entry-columns';
import { EntryLinesTable } from './EntryLinesTable';
import { entryTableColumns } from '../lib/treasury-columns';
import { EntryUrl } from './EntryUrl';
import { StatementForm } from './StatementForm';
import { StatementImport } from './StatementImport';
import * as fmt from '../../../lib/format';
import { useCommentCounts } from '../../comments/api';
import { putOnCardActions } from './put-on-card';
import { SignedAmount, SignedAmountCell } from '../../../components/money/SignedAmount';
import { useDeleteEntries } from '../hooks/use-delete-entries';
import { useSplitMoves } from '../hooks/use-split-moves';
import { compensationEntry } from './open-compensation';
import { usePointedRows } from '../hooks/use-pointing';
import { entryPointable } from '../lib/pointing';
import { AMOUNT_START_FOOTER } from '../lib/start-footers';

interface EntriesPanelProps {
  accounts: TreasuryAccount[];
  /** Account whose entries are shown (the account chosen on the page); null: all. */
  accountId: string | null;
  onEdit: (entry: TreasuryEntry) => void;
  /** « Dupliquer » of an entry (`useEntryDuplicate`). */
  onDuplicate: DuplicateOptions<TreasuryEntry | ForecastEntry, string>;
  /** Actions of the bar of the table, after its views (« Nouveau mouvement »). Optional. */
  actions?: ReactNode;
}

/** The debits of the cards ticked « prélèvement effectué », on any day (`useTreasuryCardDebits`). */
const ALL_DEBITS_DONE = { toMonth: '2999-12', done: { from: '1900-01-01', to: '2999-12-31' } };

/** Width of the actions column. */
const ACTIONS_WIDTH = ROW_ACTIONS_WIDTH;

/** Views made the first time the entries are shown: this month (opened first), this year by month, all by month. */
const ENTRY_VIEWS: FirstTableView[] = [
  { label: 'Ce mois-ci', config: { filter: withinFilter('date', 'thisMonth') } },
  { label: 'Cette année', config: { filter: withinFilter('date', 'thisYear'), groupBy: 'month', sorting: [{ id: 'month', desc: true }] } },
  { label: 'Tous', config: { groupBy: 'month', sorting: [{ id: 'month', desc: true }] } },
];

/**
 * Actual movements in saved views (this month, this year by month, all by default), filtered, sorted, grouped and
 * exported as every table: execution and value dates, payer or payee, category, method, documents settled and linked
 * entries; of the account chosen on the page, or of all; money in and out of what is shown, linked ones offset. A
 * movement on a deferred debit card is not listed (tab of the cards): the debit of its card ticked « prélèvement
 * effectué » is, on the day ticked, computed and read only, its label a link to its period in the tab of the cards. Archived entries are hidden unless the view includes
 * them, and read only; they still count in the balances, the projection and the statements (real money).
 * @param {EntriesPanelProps} props Component props.
 * @returns {JSX.Element} Panel.
 */
export function EntriesPanel({ accounts, accountId, onEdit, onDuplicate, actions }: EntriesPanelProps) {
  // Every entry: the views choose their period and account.
  const { data: entries, isPending } = useTreasuryEntries({ from: '1900-01-01', to: '2999-12-31', accountId: null });
  const deleteEntries = useDeleteEntries();
  const setArchived = useSetArchived('TREASURY_ENTRY', [treasuryKey]);
  const saveEntry = useEntryCellSave();
  const env = useEntryEnv(accounts);
  const entryComments = useCommentCounts(
    'TREASURY_ENTRY',
    (entries ?? []).map((entry) => entry.id),
  );
  // The debit of a card: never pointed (nor kept by a filter on « Pointé »).
  const columns = useMemo(() => entryTableColumns(env, entryComments, isDebitEntry), [env, entryComments]);
  // The debits of the cards ticked « prélèvement effectué », whenever.
  const { data: debits } = useTreasuryCardDebits(ALL_DEBITS_DONE);
  // Every entry is loaded once: those of the account chosen are kept here (an entry moved to another account leaves at
  // once). A movement on a card is not one of its account: the debit of its card stands for it, on the day ticked.
  const loaded = useMemo(() => {
    const labels = new Map(accounts.map((account) => [account.id, account.label]));
    return [
      ...(entries ?? []).filter((entry) => entry.status === 'ACTUAL' && !entry.cardId),
      ...(debits ?? []).flatMap((debit) => (debit.doneOn ? [debitEntry(debit, labels.get(debit.accountId) ?? '')] : [])),
    ].filter((entry) => !accountId || entry.accountId === accountId);
  }, [entries, debits, accounts, accountId]);
  const view = useDataView({ tableKey: 'treasury-entries', getKey: (entry) => entry.id, columns, rows: loaded, title: 'Mouvements', first: ENTRY_VIEWS, startFooter: AMOUNT_START_FOOTER, archived: (entry) => entry.archived });
  // A change made on the bulk selection of a column saves each entry it fits (none: left as it is; archived ones are read only).
  const cellLabelOf = bulkCellLabels(view, (entry) => entry.label);
  const bulk = bulkSaver<TreasuryEntry, Partial<EntryValues>>(view, (entry, change) => !entry.archived && !isDebitEntry(entry) && Object.keys(change).length > 0 && saveEntry(entry, change));
  // Pointed alone, at once (the bulk selection of its column in one save; archived ones are read only).
  const pointed = usePointedRows<TreasuryEntry>(
    view,
    (entry) => (entry.archived || isDebitEntry(entry) ? null : entryPointable(entry)),
    (entry) => cellLabelOf('pointed', entry, 'Pointé'),
  );
  const actual = view.rows;
  const totals = linkedEntryTotals(actual);
  // Split entries whose lines are shown.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const split = actual.filter((entry) => entry.lines.length > 0);
  const allExpanded = split.length > 0 && split.every((entry) => expanded.has(entry.id));
  const toggle = (id: string) => setExpanded((current) => toggledIn(current, id));
  // Put into a split; the entry of a group comes with its split unfolded.
  const { data: cards } = useTreasuryCards();
  const splitMoves = useSplitMoves(accounts, (id) => setExpanded((current) => new Set([...current, id])));
  return (
    <Stack gap="sm">
      <DataTable
        view={view}
        getKey={(entry) => entry.id}
        loading={isPending}
        actionsWidth={ACTIONS_WIDTH}
        framed
        verticalSpacing="xs"
        empty={<EmptyState icon={<ArrowsLeftRightIcon aria-hidden />} message="Aucun mouvement pour le moment." />}
        bar={{
          searchLabel: 'Rechercher (libellé, tiers, documents)',
          actions,
          displayOptions: split.length > 0 && (
            <Switch label="Répartitions dépliées" checked={allExpanded} onChange={(event) => setExpanded(event.currentTarget.checked ? new Set(split.map((entry) => entry.id)) : new Set())} />
          ),
          exports: (
            <ActionButton
              priority="secondary"
              icon={<FilePdfIcon aria-hidden />}
              onClick={() => openFormPanel('Exporter le relevé des mouvements', (close) => <StatementForm accounts={accounts} accountId={accountId} onDone={close} />)}
            >
              Relevé de compte (PDF)
            </ActionButton>
          ),
          tools: (
            <>
              <ActionButton
                priority="secondary"
                icon={<FileCsvIcon aria-hidden />}
                onClick={() => openFormPanel('Importer un relevé bancaire', (close) => <StatementImport accounts={accounts} onDone={close} />, 'lg')}
                disabled={unarchived(accounts).length === 0}
              >
                Importer un relevé
              </ActionButton>
              {actual.length > 0 && (
                <Stack gap={0} ml="auto" align="flex-end">
                  <Text size="sm" c="dimmed">
                    Entrées <SignedAmount size="sm" value={totals.incoming} /> · Sorties <SignedAmount size="sm" value={-totals.outgoing} />
                  </Text>
                  {totals.offset > 0 && (
                    <Text size="xs" c="dimmed">
                      {fmt.money(totals.offset)} compensés par des mouvements liés
                    </Text>
                  )}
                </Stack>
              )}
            </>
          ),
        }}
        isArchived={(entry) => entry.archived}
        // The debit of a card is computed: neither checked nor edited.
        readOnly={isDebitEntry}
        cells={(entry) =>
          isDebitEntry(entry)
            ? {
                ...readOnlyCells(columns, entry),
                label: <CardDebitLink cardId={entry.cardId ?? ''} month={entry.debitMonth ?? ''} label={entry.label} accountId={accountId} />,
                amount: <SignedAmount value={entry.amount} />,
                pointed: null,
              }
            : entry.archived
            ? {
                // Read only: the texts of the columns.
                ...readOnlyCells(columns, entry),
                label: (
                  <Group gap={4} wrap="nowrap">
                    <Text size="sm" truncate>
                      {entry.label}
                    </Text>
                    <ArchivedBadge size="xs" />
                  </Group>
                ),
                settled: <SettledCell entry={entry} />,
                realized: <RealizedForecastLink entry={entry} />,
              }
            : {
                ...entryFieldCells(
                  entry,
                  env,
                  (column) => (row, change) => bulk(column)(row as TreasuryEntry, change as BulkChange<TreasuryEntry, Partial<EntryValues>>),
                  (column, field) => cellLabelOf(column, entry, field),
                ),
                date: <EditableDate value={entry.date} label={cellLabelOf('date', entry, 'Exécution')} onSave={(next) => next && bulk('date')(entry, { date: next })} />,
                label: (
                  <Group gap={4} wrap="nowrap">
                    <EditableText value={entry.label} label={cellLabelOf('label', entry, 'Libellé')} onSave={(label) => label && bulk('label')(entry, { label })} />
                    <EntryUrl url={entry.url} label={entry.label} />
                    {(entry.lines.length > 0 || expanded.has(entry.id)) && <DetailsToggle opened={expanded.has(entry.id)} count={entry.lines.length} label={entry.label} onToggle={() => toggle(entry.id)} />}
                  </Group>
                ),
                settled: <SettledCell entry={entry} />,
                realized: <RealizedForecastLink entry={entry} />,
                amount: <SignedAmountCell value={entry.amount} label={cellLabelOf('amount', entry, 'Montant')} onSave={(change) => bulk('amount')(entry, change)} />,
                pointed: pointed.cell(entry),
              }
        }
        details={(entry) => !entry.archived && !isDebitEntry(entry) && expanded.has(entry.id) && <EntryLinesTable entry={entry} env={env} />}
        actions={(entry) => !isDebitEntry(entry) && (
          <RowActions
            name={entry.label}
            primary={!entry.archived && { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => onEdit(entry) }}
            items={[
              !entry.archived && rowMenuEntry(duplicateRowsAction([entry], onDuplicate)),
              // An entry not split yet: its split opens under it, where its lines are added.
              !entry.archived && entry.lines.length === 0 && !expanded.has(entry.id) && { label: 'Répartir', icon: <ArrowsSplitIcon aria-hidden />, onClick: () => toggle(entry.id) },
              // Archived: copied only.
              rowMenuEntry(splitMoves.moveInto([entry])),
              // A split entry as a whole: by a split in mirror.
              compensationEntry(entry, env),
              archiveEntry({ archived: entry.archived, type: 'Mouvement', label: entry.label }, setArchived, entry.id),
              rowMenuEntry(deleteEntries.movements([entry])),
            ]}
          />
        )}
        selectionLabel={(count) => selectedLabel(count, ['mouvement', 'mouvements'], false)}
        // Archived entries among them: copied only.
        selectionActions={(rows, clear) => [
          // Archived ones are read only.
          pointed.action(rows, 'mouvement'),
          splitMoves.moveInto(rows, clear),
          splitMoves.group(rows, clear),
          ...putOnCardActions(rows, cards ?? [], clear),
          archiveItemsAction(rows, setArchived, { noun: 'mouvement', clear }),
          deleteEntries.movements(rows, clear),
        ]}
      />
    </Stack>
  );
}
