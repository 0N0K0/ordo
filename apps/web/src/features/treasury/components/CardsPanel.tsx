import { toggledIn } from '../../../lib/sets';
import { Badge, Group, Stack, Text } from '@mantine/core';
import { mapById } from '@ordo/shared';
import { ArrowsSplitIcon, CalendarPlusIcon, CheckIcon, CreditCardIcon, HourglassIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { useMemo, useState, type ReactNode } from 'react';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { EditableDate, EditableText } from '../../../components/data-table/cells/EditableCells';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { readOnlyCells } from '../../../components/data-table/table/data-table';
import { useDataView, type FirstTableView } from '../../../components/data-table/views/use-data-view';
import { bulkCellLabels, bulkSaver, changeOf } from '../../../components/data-table/selection/bulk-edit';
import { duplicateRowsAction, rowMenuEntry, type DuplicateOptions } from '../../../components/data-table/selection/selection-actions';
import { selectedLabel } from '../../../components/data-table/selection/selection-label';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { occurrenceEntry } from '../../../components/actions/occurrence-entries';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { DraftBadge } from '../../../components/feedback/DraftBadge';
import { FEEDBACK_COLORS } from '../../../components/feedback/feedback-colors';
import { newDraftEntry } from '../../../components/actions/draft-entries';
import { draftTitle, withoutDrafts } from '../../../lib/drafts';
import { useSplitMoves } from '../hooks/use-split-moves';
import { putOnCardActions } from './put-on-card';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ON_ERROR } from '../../../components/feedback/notify';
import { SignedAmount, SignedAmountCell } from '../../../components/money/SignedAmount';
import { useParamsRequest } from '../../../hooks/use-search-params';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { monthOfDay, parisToday } from '../../../lib/dates';
import {
  treasuryKey,
  useTreasuryCardDebits,
  useTreasuryEntries,
  useTreasuryMutations,
  type ForecastEntry,
  type ProjectionItem,
  type TreasuryAccount,
  type TreasuryCard,
  type TreasuryEntry,
} from '../api';
import { useEntryEnv } from '../hooks/use-entry-env';
import { useEntryCellSave } from '../hooks/use-entry-cell-save';
import { useDeleteEntries, useDeleteForecastOccurrence } from '../hooks/use-delete-entries';
import { CARD_PARAM, cardPrefill, cardRows, DEBIT_MONTH_PARAM, occurrenceItem, periodFilter, type CardRow } from '../lib/cards';
import { saveEntriesOnce, type AnyEntry } from '../lib/entry-env';
import type { EntryValues } from '../lib/entry-values';
import { defaultProjectionPeriod } from '../lib/receivables';
import { AMOUNT_START_FOOTER } from '../lib/start-footers';
import { CARD_DEBIT_DONE_STATES, cardColumns } from '../lib/treasury-columns';
import { DetailsToggle } from './entry-cells';
import { entryFieldCells } from './entry-columns';
import { EntryLinesTable } from './EntryLinesTable';
import { EntryUrl } from './EntryUrl';
import { occurrenceAmountOf } from '../lib/realizations';

/** Parameters of the address asking for the period of a card (a link from a debit of the forecast or of the movements). */
const PERIOD_PARAMS = [CARD_PARAM, DEBIT_MONTH_PARAM] as const;

/** Views made the first time the tab is shown: every debit, grouped by card. */
const CARD_VIEWS: FirstTableView[] = [{ label: 'Toutes', config: { groupBy: 'card' } }];

/**
 * Movement of a row of the tab (none: a debit).
 * @param {CardRow} row Row.
 * @returns {AnyEntry | undefined} Movement.
 */
const entryOfRow = (row: CardRow): AnyEntry | undefined => (row.kind === 'entry' ? row.entry : undefined);

/** Every entry, as the tab « Mouvements » loads them (the same query). */
const ALL_ENTRIES = { from: '1900-01-01', to: '2999-12-31', accountId: null };

interface CardsPanelProps {
  accounts: TreasuryAccount[];
  /** Account chosen on the page (none: all): the cards debited from it. */
  accountId: string | null;
  cards: readonly TreasuryCard[];
  /** Opens the form of a movement or a forecast. */
  onEdit: (entry: TreasuryEntry | ForecastEntry) => void;
  /** Opens the form of a new movement or forecast with starting values (the card and the month of debit), a draft forecast with `draft`. */
  onNew: (status: 'ACTUAL' | 'FORECAST', values: Partial<EntryValues>, draft?: boolean) => void;
  /** Opens the realization of an occurrence of a forecast. */
  onRealize: (item: ProjectionItem) => void;
  /** « Dupliquer » of a movement or a forecast (`useEntryDuplicate`). */
  onDuplicate: DuplicateOptions<TreasuryEntry | ForecastEntry, string>;
  /** Actions of the bar of the table, after its views (« Nouveau mouvement »). Optional. */
  actions?: ReactNode;
}

/**
 * Deferred debit cards: every debit of every card, by card then month, until the end of the forecast, as a tree: the
 * debit of a month (computed: its total, its day in theory, « Prélèvement effectué » ticked on a day or not, untick
 * possible; a month ticked stays open to changes) with its movements under it, the actual ones and each occurrence still
 * expected of its forecasts (greyed), each with its split, its categories… changed in place as in the other tabs.
 * Filtered, sorted, grouped and exported as every table (grouped by card first). A debit's menu adds a movement or a
 * forecast on its card and month; a link to a period (`?card=…&month=…`) filters its card and month.
 * @param {CardsPanelProps} props Component props.
 * @returns {JSX.Element} Panel.
 */
export function CardsPanel({ accounts, accountId, cards, onEdit, onNew, onRealize, onDuplicate, actions }: CardsPanelProps) {
  const today = parisToday();
  const { until } = defaultProjectionPeriod(today);
  // The draft forecasts listed too (greyed, never counted).
  const { data: debits, isPending } = useTreasuryCardDebits({ toMonth: monthOfDay(until), drafts: true });
  const { data: entries, isPending: entriesPending } = useTreasuryEntries(ALL_ENTRIES);
  const { setCardDebitDone } = useTreasuryMutations();
  const deleteEntries = useDeleteEntries();
  const deleteForecastOccurrence = useDeleteForecastOccurrence();
  const setArchived = useSetArchived('TREASURY_ENTRY', [treasuryKey]);
  const saveEntry = useEntryCellSave();
  const env = useEntryEnv(accounts);
  const cardById = mapById(cards);
  const columns = useMemo(() => cardColumns(cards, entryOfRow, env), [cards, env]);
  const rows = useMemo(() => {
    const shown = (debits ?? []).filter((debit) => !accountId || debit.accountId === accountId);
    return cardRows(shown, mapById<AnyEntry>(entries ?? []));
  }, [debits, entries, accountId]);
  const view = useDataView({
    tableKey: 'treasury-cards',
    getKey: (row) => row.key,
    columns,
    rows,
    title: 'Cartes à débit différé',
    first: CARD_VIEWS,
    startFooter: AMOUNT_START_FOOTER,
    archived: (row) => row.kind === 'entry' && row.entry.archived,
    // A draft, or an occurrence of a month ticked not realized yet: out of the totals, as out of the debit.
    uncounted: (row) => row.kind === 'entry' && !row.counted,
  });
  const splitMoves = useSplitMoves(accounts);
  // A link to the period of a card: its card and month filtered, once the views are read.
  const [period, setPeriod] = useState<{ cardId: string; month: string } | null>(null);
  useParamsRequest(PERIOD_PARAMS, (values) => values.card && values.month && setPeriod({ cardId: values.card, month: values.month }));
  if (period && view.config) {
    view.change((current) => ({ ...current, filter: periodFilter(period.cardId, period.month) }));
    setPeriod(null);
  }
  // Rows whose splits are unfolded.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const unfold = (key: string) => setUnfolded((current) => toggledIn(current, key));
  const labelOf = bulkCellLabels<CardRow>(view, (row) => (row.kind === 'debit' ? row.debit.label : row.entry.label));
  /**
   * Saves the movements of rows, each once (a repeated forecast shows on several rows); debits, archived movements and
   * changes that do not fit are left out.
   * @param {CardRow[]} targets Rows.
   * @param {(row: CardRow) => Partial<EntryValues>} changeFor Change of each.
   * @returns {void}
   */
  const saveRows = (targets: CardRow[], changeFor: (row: CardRow) => Partial<EntryValues>) => saveEntriesOnce(targets, entryOfRow, changeFor, saveEntry);
  const bulk = bulkSaver<CardRow, Partial<EntryValues>>(view, (row, fields) => saveRows([row], () => fields), saveRows);
  /**
   * Save of a column of a row, as the entry cells call it.
   * @param {CardRow} row Row.
   * @returns {(column: string) => (entry: AnyEntry, change: Parameters<typeof changeOf<AnyEntry, Partial<EntryValues>>>[0]) => void} Save of a column.
   */
  const rowSave = (row: CardRow) => (column: string) => (_entry: AnyEntry, fields: Parameters<typeof changeOf<AnyEntry, Partial<EntryValues>>>[0]) =>
    bulk(column)(row, (target) => {
      const entry = entryOfRow(target);
      return entry ? changeOf(fields, entry) : {};
    });
  /**
   * Ticks the debit of a month « prélèvement effectué » on a day, or no longer (null).
   * @param {CardRow} row Row of the debit.
   * @param {string | null} date Day; null: no longer.
   * @returns {void}
   */
  const setDone = (row: CardRow, date: string | null) => setCardDebitDone.mutate({ cardId: row.debit.cardId, month: row.debit.month, date }, ON_ERROR);

  return (
    <Stack gap="sm">
      <DataTable
        view={view}
        getKey={(row) => row.key}
        loading={isPending || entriesPending}
        framed
        verticalSpacing="xs"
        parentKey={(row) => (row.kind === 'entry' ? `${row.debit.cardId}:${row.debit.month}` : null)}
        empty={<EmptyState icon={<CreditCardIcon aria-hidden />} message="Aucun mouvement sur une carte à débit différé. Choisissez la carte dans le formulaire d’un mouvement ou d’une prévision (« Sur une carte »)." />}
        bar={{ searchLabel: 'Rechercher (libellé, tiers)', actions }}
        // A debit is computed: neither checked nor edited (its « Prélèvement effectué » apart).
        readOnly={(row) => row.kind === 'debit'}
        isArchived={(row) => row.kind === 'entry' && row.entry.archived}
        // An occurrence still expected (a draft too): greyed.
        isDone={(row) => row.kind === 'entry' && row.occurrence !== null}
        details={(row) =>
          row.kind === 'entry' && !row.entry.archived && unfolded.has(row.key) ? <EntryLinesTable entry={row.entry} env={env} amount={occurrenceAmountOf(row.entry, row.occurrence)} occurrence={row.occurrence} /> : null
        }
        cells={(row) => {
          if (row.kind === 'debit') {
            const { debit } = row;
            return {
              ...readOnlyCells(columns, row),
              label: (
                <Group gap={4} wrap="nowrap">
                  <Text size="sm" fw={600} truncate>
                    {debit.label}
                  </Text>
                  {debit.archived && <ArchivedBadge size="xs" feminine />}
                </Group>
              ),
              amount: <SignedAmount value={debit.amount} fw={600} />,
              done: (
                <StateButton
                  {...CARD_DEBIT_DONE_STATES}
                  value={Boolean(debit.doneOn)}
                  label={labelOf('done', row, 'Prélèvement effectué')}
                  loading={setCardDebitDone.isPending && setCardDebitDone.variables?.cardId === debit.cardId && setCardDebitDone.variables.month === debit.month}
                  // Ticked today, the day changed in its cell.
                  onChange={(done) => setDone(row, done ? today : null)}
                />
              ),
              doneOn: debit.doneOn ? <EditableDate value={debit.doneOn} label={labelOf('doneOn', row, 'Prélevé le')} nullable onSave={(date) => setDone(row, date)} /> : null,
            };
          }
          const { entry } = row;
          if (entry.archived) {
            return {
              ...readOnlyCells(columns, row),
              label: (
                <Group gap={4} wrap="nowrap">
                  <Text size="sm" truncate>
                    {entry.label}
                  </Text>
                  <ArchivedBadge size="xs" feminine={entry.status === 'FORECAST'} />
                </Group>
              ),
              amount: <SignedAmount value={row.amount} />,
            };
          }
          return {
            ...entryFieldCells(entry, env, rowSave(row), (column, field) => labelOf(column, row, field)),
            label: (
              <Group gap={4} wrap="nowrap">
                <EditableText value={entry.label} label={labelOf('label', row, 'Libellé')} onSave={(label) => label && rowSave(row)('label')(entry, { label })} />
                {entry.draft && <DraftBadge size="xs" />}
                {/* An occurrence of a month ticked: not realized yet, out of its debit. */}
                {!entry.draft && !row.counted && (
                  <Badge size="xs" variant="light" color={FEEDBACK_COLORS.warning} leftSection={<HourglassIcon aria-hidden />}>
                    Pas encore réalisée
                  </Badge>
                )}
                <EntryUrl url={entry.url} label={entry.label} />
                {(entry.lines.length > 0 || unfolded.has(row.key)) && <DetailsToggle opened={unfolded.has(row.key)} count={entry.lines.length} label={entry.label} onToggle={() => unfold(row.key)} />}
              </Group>
            ),
            // An actual movement or a simple forecast: changed in place; an occurrence of a repeated one, by its form.
            amount:
              entry.recurrence == null ? (
                <SignedAmountCell value={row.amount} label={labelOf('amount', row, 'Montant')} onSave={(fields) => rowSave(row)('amount')(entry, fields)} />
              ) : (
                <SignedAmount value={row.amount} />
              ),
          };
        }}
        actions={(row) => {
          if (row.kind === 'debit') {
            const card = cardById.get(row.debit.cardId);
            if (!card || card.archived) return null;
            const values = cardPrefill(card, row.debit.month, today);
            return (
              <RowActions
                name={row.debit.label}
                primary={{ label: 'Nouveau mouvement', icon: <PlusIcon aria-hidden />, onClick: () => onNew('ACTUAL', values) }}
                items={[
                  { label: 'Nouvelle prévision', icon: <CalendarPlusIcon aria-hidden />, onClick: () => onNew('FORECAST', values) },
                  newDraftEntry(() => onNew('FORECAST', values, true), draftTitle('Nouvelle prévision', true)),
                ]}
              />
            );
          }
          const { entry, occurrence } = row;
          const forecast = occurrence !== null;
          // A draft is not realized (made active first).
          const realizable = forecast && !entry.draft;
          return (
            <RowActions
              name={entry.label}
              primary={
                entry.archived
                  ? undefined
                  : realizable
                    ? { label: 'Réaliser', icon: <CheckIcon aria-hidden />, onClick: () => onRealize(occurrenceItem(row, today)) }
                    : { label: forecast ? 'Modifier la prévision' : 'Modifier le mouvement', icon: <PencilSimpleIcon aria-hidden />, onClick: () => onEdit(entry) }
              }
              items={[
                realizable && !entry.archived && { label: 'Modifier la prévision', icon: <PencilSimpleIcon aria-hidden />, onClick: () => onEdit(entry) },
                // A copy stays on its card: not on an archived one.
                !entry.archived && !cardById.get(row.debit.cardId)?.archived && rowMenuEntry(duplicateRowsAction([entry], onDuplicate)),
                !entry.archived && entry.lines.length === 0 && !unfolded.has(row.key) && { label: 'Répartir', icon: <ArrowsSplitIcon aria-hidden />, onClick: () => unfold(row.key) },
                archiveEntry({ archived: entry.archived, type: forecast ? 'Prévision' : 'Mouvement', label: entry.label, feminine: forecast }, setArchived, entry.id),
                forecast ? occurrenceEntry('delete', () => void deleteForecastOccurrence(entry, occurrence)) : rowMenuEntry(deleteEntries.movements([entry as TreasuryEntry])),
              ]}
            />
          );
        }}
        selectionActions={(rows, clear) => {
          // Each movement once (a repeated forecast shows on several rows); drafts are neither moved nor grouped.
          const entries = [...new Map(rows.flatMap((row) => (row.kind === 'entry' ? [[row.entry.id, row.entry] as const] : []))).values()];
          const counted = withoutDrafts(entries);
          return [splitMoves.moveInto(counted, clear), splitMoves.group(counted, clear), ...putOnCardActions(entries, cards, clear)];
        }}
        selectionLabel={(count) => selectedLabel(count, ['mouvement', 'mouvements'], false)}
      />
    </Stack>
  );
}
