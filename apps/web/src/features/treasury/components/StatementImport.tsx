import { signedText } from '../../../components/money/signed-text';
import { toggledIn } from '../../../lib/sets';
import { unarchived } from '../../../lib/archive';
import { NoticeAlert } from '../../../components/feedback/NoticeAlert';
import { formCallbacks } from '../../../components/feedback/form-feedback';
import { Badge, Checkbox, SegmentedControl, Select, SimpleGrid, Stack, Text } from '@mantine/core';
import { NumberField } from '../../../components/inputs/NumberField';
import { countOf, normalize, plural } from '../../../lib/text';
import { itemSelectProps } from '../../../components/items/item-look';
import { addDays, daysBetween, forecastOccurrences, parseCsv, readStatement, shiftMonth, statementMappingSchema, type StatementMapping, type StatementRow, occurrenceKey } from '@ordo/shared';
import { ArrowLeftIcon, ArrowRightIcon, EyeIcon, FileArrowUpIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { occurringOf, realizesText } from '../lib/realizations';
import { useForecastEntries, useImportStatement, useTreasuryCardDebits, useTreasuryEntries, type TreasuryAccount } from '../api';
import { debitKey, statementDebits, type StatementDebit } from '../lib/cards';
import { monthOfDay } from '../../../lib/dates';
import { BatchMultiSelect } from '../../../components/inputs/BatchMultiSelect';
import * as fmt from '../../../lib/format';
import { DataTable } from '../../../components/data-table/table/DataTable';
import type { DataColumn } from '../../../components/data-table/table/data-table';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { FormActions } from '../../../components/dialogs/FormActions';
import { CsvFileInput } from '../../../components/files/CsvFileInput';
import { readFileText } from '../../../lib/file-text';
import { SignedAmount } from '../../../components/money/SignedAmount';

/** Days between a bank operation and an entry or forecast of the same amount for them to match. */
const DUPLICATE_DAYS = 3;
const FORECAST_DAYS = 7;

/**
 * Column mapping guessed from a statement: separator by count, columns by their header (date, libellé, montant,
 * débit, crédit).
 * @param {string} text Statement.
 * @param {StatementMapping['encoding']} encoding Encoding.
 * @returns {StatementMapping} Mapping.
 */
function guessMapping(text: string, encoding: StatementMapping['encoding']): StatementMapping {
  const sample = text.split(/\r?\n/).slice(0, 20).join('\n');
  const separator = ([';', ',', '\t'] as const).reduce((best, candidate) => (sample.split(candidate).length > sample.split(best).length ? candidate : best), ';' as StatementMapping['separator']);
  const rows = parseCsv(text, separator);
  const headerIndex = Math.max(
    0,
    rows.slice(0, 20).findIndex((cells) => cells.some((cell) => /date/.test(normalize(cell))) && cells.some((cell) => /libel|montant|debit|credit/.test(normalize(cell)))),
  );
  const header = (rows[headerIndex] ?? []).map(normalize);
  const find = (pattern: RegExp) => {
    const index = header.findIndex((cell) => pattern.test(cell));
    return index >= 0 ? index : null;
  };
  const debit = find(/debit/);
  const credit = find(/credit/);
  return {
    separator,
    encoding,
    skipRows: rows[headerIndex] && header.some((cell) => /date/.test(cell)) ? headerIndex + 1 : 0,
    dateColumn: find(/date/) ?? 0,
    dateFormat: 'DD/MM/YYYY',
    labelColumns: [find(/libel|description|operation/) ?? 1],
    amountColumn: debit !== null || credit !== null ? null : (find(/montant|amount/) ?? 2),
    debitColumn: debit,
    creditColumn: credit,
  };
}

/** Operation of the preview: imported or not, as a new entry or realizing a forecast. */
interface PreviewRow extends StatementRow {
  key: number;
  /** An actual entry of the account looks the same (left out by default). */
  duplicate: string | null;
  /** Forecast of the same amount around that day. */
  forecast: { id: string; occurrence: string; label: string } | null;
  /** Debit of a card of the account around that day, not ticked « prélèvement effectué » yet (`statementDebits`). */
  cardDebit: StatementDebit | null;
}

/** Columns of the preview of the import. */
const PREVIEW_COLUMNS: DataColumn<PreviewRow>[] = [
  { id: 'date', label: 'Date', size: 120, required: true, sortValue: (row) => row.date, text: (row) => fmt.day(row.date), filter: { kind: 'date', value: (row) => row.date } },
  { id: 'label', label: 'Libellé', size: 360, locked: true, required: true, sortValue: (row) => row.label, text: (row) => row.label },
  { id: 'amount', label: 'Montant', size: 130, numeric: true, required: true, sortValue: (row) => row.amount, text: (row) => signedText(row.amount), formatTotal: (total) => signedText(total) },
];

interface StatementImportProps {
  accounts: TreasuryAccount[];
  onDone: () => void;
}

/**
 * Import of a bank statement (CSV): file and account, then the columns (guessed, or as mapped at the last import
 * of the account), then a preview where duplicates of entries already there (and of debits of cards ticked) are
 * unticked, forecasts of the same amount are realized and the debits of the deferred debit cards of the account are
 * recognized (their month ticked « prélèvement effectué » on the day of the operation, no entry created; of another
 * amount, proposed unticked). Imported operations are then categorized or split like any entry.
 * @param {StatementImportProps} props Component props.
 * @returns {JSX.Element} Form.
 */
export function StatementImport({ accounts, onDone }: StatementImportProps) {
  const open = unarchived(accounts);
  const [accountId, setAccountId] = useState<string | null>(open[0]?.id ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [mapping, setMapping] = useState<StatementMapping | null>(null);
  const [step, setStep] = useState<'file' | 'columns' | 'preview'>('file');
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [notRealized, setNotRealized] = useState<Set<number>>(new Set());
  // Debits of cards whose choice differs from the default (ticked when of the same amount).
  const [debitToggled, setDebitToggled] = useState<Set<number>>(new Set());
  const importStatement = useImportStatement();
  const account = open.find((item) => item.id === accountId);

  const raw = useMemo(() => (mapping ? parseCsv(text, mapping.separator).slice(0, 12) : []), [text, mapping]);
  const columns = Math.max(0, ...raw.map((cells) => cells.length));
  const columnOptions = Array.from({ length: columns }, (_, index) => ({
    value: String(index),
    label: `Colonne ${index + 1}${raw[mapping?.skipRows ? mapping.skipRows - 1 : -1]?.[index] ? ` — ${raw[(mapping?.skipRows ?? 1) - 1][index]}` : ''}`,
  }));
  const rows = useMemo(() => (mapping && step !== 'file' ? readStatement(text, mapping) : []), [text, mapping, step]);
  // Days of the statement, widened for the duplicates.
  const range = useMemo(
    () =>
      rows.length
        ? {
            from: addDays(
              rows.reduce((min, row) => (row.date < min ? row.date : min), rows[0].date),
              -DUPLICATE_DAYS,
            ),
            to: addDays(
              rows.reduce((max, row) => (row.date > max ? row.date : max), rows[0].date),
              DUPLICATE_DAYS,
            ),
          }
        : null,
    [rows],
  );
  const existing = useTreasuryEntries({ from: range?.from ?? '2000-01-01', to: range?.to ?? '2000-01-01', accountId }, step === 'preview' && range !== null);
  const forecasts = useForecastEntries();
  // The debits of the cards until the month after the statement (a debit of the last days debited early).
  const debits = useTreasuryCardDebits({ toMonth: range ? monthOfDay(shiftMonth(range.to, 1)) : '2000-01' }, step === 'preview' && range !== null);

  // Duplicates (an actual entry of the same amount a few days apart, each used once) and forecasts to realize.
  const preview: PreviewRow[] = useMemo(() => {
    const used = new Set<string>();
    const forecastUsed = new Set<string>();
    // A movement on a card never shows alone on the statement of the bank: the debit of its card does.
    const actual = (existing.data ?? []).filter((entry) => entry.status === 'ACTUAL' && !entry.cardId);
    // The debits of the cards ticked already (an operation imported before ticks its month on its day, whatever its
    // amount: the gap with the computed total is allowed).
    const ticked = (debits.data ?? []).flatMap((debit) => (debit.accountId === accountId && debit.doneOn ? [{ id: debitKey(debit), label: debit.label, amount: debit.amount, date: debit.doneOn }] : []));
    const expected = (forecasts.data ?? [])
      // A draft is not realized: never proposed.
      .filter((entry) => entry.status === 'FORECAST' && !entry.draft && !entry.cardId && entry.accountId === accountId)
      .flatMap((entry) => {
        // Its occurrences still expected near the statement (neither « annulées » nor realized), each at the amount of its
        // parts not realized yet (all of them realized at once by the import).
        const dates = range ? forecastOccurrences(occurringOf(entry), addDays(range.from, -FORECAST_DAYS), addDays(range.to, FORECAST_DAYS)) : [];
        return dates.map((occurrence) => ({ id: entry.id, occurrence: occurrence.date, label: entry.label, amount: occurrence.amount }));
      });
    /**
     * Operation of the statement a debit ticked stands for on its day: of its direction, the closest to its total.
     * @param {{ date: string, amount: number }} debit Debit ticked (its day ticked).
     * @param {readonly StatementRow[]} all Operations.
     * @returns {StatementRow | undefined} Operation.
     */
    const sameDayDebitRow = (debit: { date: string; amount: number }, all: readonly StatementRow[]) =>
      all
        .filter((other) => other.date === debit.date && Math.sign(other.amount) === Math.sign(debit.amount))
        .sort((a, b) => Math.abs(a.amount - debit.amount) - Math.abs(b.amount - debit.amount))[0];
    const matched = rows.map((row, key) => {
      const twin =
        actual.find((entry) => !used.has(entry.id) && Math.abs(entry.amount - row.amount) < 0.005 && Math.abs(daysBetween(entry.date, row.date)) <= DUPLICATE_DAYS) ??
        ticked.find((debit) => !used.has(debit.id) && Math.abs(debit.amount - row.amount) < 0.005 && Math.abs(daysBetween(debit.date, row.date)) <= DUPLICATE_DAYS) ??
        ticked.find((debit) => !used.has(debit.id) && sameDayDebitRow(debit, rows) === row);
      if (twin) used.add(twin.id);
      const planned = twin
        ? undefined
        : expected.find(
            (item) => !forecastUsed.has(occurrenceKey(item.id, item.occurrence)) && Math.abs(item.amount - row.amount) < 0.005 && Math.abs(daysBetween(item.occurrence, row.date)) <= FORECAST_DAYS,
          );
      if (planned) forecastUsed.add(occurrenceKey(planned.id, planned.occurrence));
      return { ...row, key, duplicate: twin ? twin.label : null, forecast: planned ? { id: planned.id, occurrence: planned.occurrence, label: planned.label } : null };
    });
    const cardDebits = accountId ? statementDebits(matched.filter((row) => !row.duplicate && !row.forecast), debits.data ?? [], accountId, FORECAST_DAYS) : new Map<number, StatementDebit>();
    return matched.map((row) => ({ ...row, cardDebit: cardDebits.get(row.key) ?? null }));
  }, [rows, existing.data, forecasts.data, debits.data, accountId, range]);
  /**
   * Whether an operation is ticked as the debit of its card: of the same amount unless unticked, else when ticked.
   * @param {PreviewRow} row Operation.
   * @returns {boolean} The debit of its card.
   */
  const debited = (row: PreviewRow) => row.cardDebit !== null && row.cardDebit.exact !== debitToggled.has(row.key);
  const chosen = preview.filter((row) => (row.duplicate ? excluded.has(row.key) : !excluded.has(row.key)));
  /**
   * Whether an operation is imported: ticked (a duplicate only when ticked by hand).
   * @param {PreviewRow} row Operation.
   * @returns {boolean} Imported.
   */
  const ticked = (row: PreviewRow) => (row.duplicate ? excluded.has(row.key) : !excluded.has(row.key));
  // The first lines of the file, column by column, to map them.
  const rawRows = useMemo(() => raw.map((cells, index) => ({ index, cells })), [raw]);
  const rawColumns = useMemo(
    (): DataColumn<{ index: number; cells: string[] }>[] =>
      Array.from({ length: columns }, (_, index) => ({ id: `c${index}`, label: String(index + 1), size: 110, filter: false, groupable: false, text: (row) => row.cells[index] ?? '' })),
    [columns],
  );
  const rawView = useDataView({ tableKey: 'statement-import-file', columns: rawColumns, rows: rawRows, title: 'Relevé', getKey: (row) => String(row.index) });
  const previewView = useDataView({ tableKey: 'statement-import-preview', columns: PREVIEW_COLUMNS, rows: preview, title: 'Opérations', getKey: (row) => String(row.key) });

  /**
   * Reads the file chosen, with the mapping of the account (or a guessed one).
   * @param {File | null} chosenFile File.
   * @returns {Promise<void>}
   */
  const load = async (chosenFile: File | null) => {
    setFile(chosenFile);
    if (!chosenFile) return;
    const saved = statementMappingSchema.safeParse(account?.csvMapping);
    const read = await readFileText(chosenFile, saved.success ? saved.data.encoding : null);
    setText(read.text);
    setMapping(saved.success ? saved.data : guessMapping(read.text, read.encoding));
  };

  /**
   * Changes the mapping (and re-reads the file when the encoding changes).
   * @param {Partial<StatementMapping>} changes Changes.
   * @returns {void}
   */
  const remap = (changes: Partial<StatementMapping>) => {
    if (!mapping) return;
    const next = { ...mapping, ...changes };
    setMapping(next);
    if (changes.encoding && file) void readFileText(file, changes.encoding).then((read) => setText(read.text));
  };

  /**
   * Imports the operations ticked.
   * @returns {void}
   */
  const submit = () => {
    if (!accountId || !chosen.length) return;
    importStatement.mutate(
      {
        accountId,
        mapping,
        rows: chosen.map((row) => ({
          date: row.date,
          label: row.label,
          amount: row.amount,
          forecastId: row.forecast && !notRealized.has(row.key) ? row.forecast.id : null,
          occurrence: row.forecast && !notRealized.has(row.key) ? row.forecast.occurrence : null,
          cardId: debited(row) ? row.cardDebit!.cardId : null,
          month: debited(row) ? row.cardDebit!.month : null,
        })),
      },
      formCallbacks(
        null,
        ({ created, realized, debited: ticked }: { created: number; realized: number; debited: number }) =>
          `${countOf(created, 'opération')} ${plural(created, 'importée')}${realized ? `, ${countOf(realized, 'prévision')} ${plural(realized, 'réalisée')}` : ''}${
            ticked ? `, ${countOf(ticked, 'prélèvement')} de carte ${plural(ticked, 'coché')} « prélèvement effectué »` : ''
          }.`,
        onDone,
      ),
    );
  };

  if (step === 'file' || !mapping) {
    return (
      <Stack gap="sm">
        <Select label="Compte" required {...itemSelectProps(open, accountId)} value={accountId} onChange={setAccountId} allowDeselect={false} />
        <CsvFileInput label="Relevé (CSV)" placeholder="Choisir le fichier exporté par la banque" value={file} onChange={(chosen) => void load(chosen)} />
        <Text size="xs" c="dimmed">
          Les colonnes sont devinées, ou reprises du dernier import de ce compte. Le prélèvement d’une carte à débit différé du compte est reconnu : son mois est coché « prélèvement effectué » à la
          date de l’opération, sans créer de mouvement.
        </Text>
        <FormActions onCancel={onDone} submitLabel="Suivant" submitIcon={<ArrowRightIcon aria-hidden />} disabled={!accountId || !file || !mapping} onSubmit={() => setStep('columns')} />
      </Stack>
    );
  }

  if (step === 'columns') {
    const single = mapping.amountColumn !== null;
    return (
      <Stack gap="sm">
        <DataTable
          view={rawView}
          getKey={(row) => String(row.index)}
          toolbar={false}
          maxHeight={320}
          withColumnBorders
          fz="xs"
          verticalSpacing={2}
          isDone={(row) => row.index < mapping.skipRows}
          cells={(row) => Object.fromEntries(Array.from({ length: columns }, (_, index) => [`c${index}`, row.cells[index] ?? '']))}
          actions={() => null}
          actionsWidth={8}
        />
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
          <Select
            label="Séparateur"
            data={[
              { value: ';', label: 'Point-virgule' },
              { value: ',', label: 'Virgule' },
              { value: '\t', label: 'Tabulation' },
            ]}
            value={mapping.separator}
            onChange={(value) => value && remap({ separator: value as StatementMapping['separator'] })}
            allowDeselect={false}
          />
          <Select
            label="Encodage"
            description="Accents mal affichés : essayez l’autre."
            data={[
              { value: 'utf-8', label: 'UTF-8' },
              { value: 'windows-1252', label: 'Windows (ANSI)' },
            ]}
            value={mapping.encoding}
            onChange={(value) => value && remap({ encoding: value as StatementMapping['encoding'] })}
            allowDeselect={false}
          />
          <NumberField label="Lignes à ignorer au début" allowDecimal={false} min={0} max={50} value={mapping.skipRows} onChange={(value) => remap({ skipRows: typeof value === 'number' ? value : 0 })} />
          <Select label="Date" data={columnOptions} value={String(mapping.dateColumn)} onChange={(value) => value && remap({ dateColumn: Number(value) })} allowDeselect={false} />
          <Select
            label="Format de date"
            data={['DD/MM/YYYY', 'DD/MM/YY', 'DD-MM-YYYY', 'YYYY-MM-DD'].map((value) => ({ value, label: value.replace('DD', 'JJ').replace('YYYY', 'AAAA').replace('YY', 'AA') }))}
            value={mapping.dateFormat}
            onChange={(value) => value && remap({ dateFormat: value as StatementMapping['dateFormat'] })}
            allowDeselect={false}
          />
          <BatchMultiSelect
            label="Libellé"
            description="Plusieurs colonnes sont mises bout à bout."
            data={columnOptions}
            value={mapping.labelColumns.map(String)}
            onChange={(values) => remap({ labelColumns: values.map(Number) })}
          />
        </SimpleGrid>
        <SegmentedControl
          data={[
            { value: 'single', label: 'Une colonne montant (signé)' },
            { value: 'split', label: 'Colonnes débit et crédit' },
          ]}
          value={single ? 'single' : 'split'}
          onChange={(value) =>
            remap(
              value === 'single'
                ? { amountColumn: mapping.debitColumn ?? 0, debitColumn: null, creditColumn: null }
                : { amountColumn: null, debitColumn: mapping.amountColumn ?? 0, creditColumn: null },
            )
          }
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          {single ? (
            <Select label="Montant" data={columnOptions} value={String(mapping.amountColumn)} onChange={(value) => value && remap({ amountColumn: Number(value) })} allowDeselect={false} />
          ) : (
            <>
              <Select
                label="Débit"
                clearable
                data={columnOptions}
                value={mapping.debitColumn === null ? null : String(mapping.debitColumn)}
                onChange={(value) => remap({ debitColumn: value === null ? null : Number(value) })}
              />
              <Select
                label="Crédit"
                clearable
                data={columnOptions}
                value={mapping.creditColumn === null ? null : String(mapping.creditColumn)}
                onChange={(value) => remap({ creditColumn: value === null ? null : Number(value) })}
              />
            </>
          )}
        </SimpleGrid>
        <Text size="sm" c={rows.length ? 'dimmed' : 'red'}>
          {rows.length ? `${countOf(rows.length, 'opération')} ${plural(rows.length, 'lue')}.` : 'Aucune opération lue : vérifiez les colonnes et le format de date.'}
        </Text>
        <FormActions
          onCancel={() => setStep('file')}
          cancelLabel="Retour"
          cancelIcon={<ArrowLeftIcon aria-hidden />}
          submitLabel="Aperçu"
          submitIcon={<EyeIcon aria-hidden />}
          disabled={!rows.length || !mapping.labelColumns.length}
          onSubmit={() => setStep('preview')}
        />
      </Stack>
    );
  }

  const duplicates = preview.filter((row) => row.duplicate).length;
  return (
    <Stack gap="sm">
      {duplicates > 0 && (
        <NoticeAlert kind="warning">
          {duplicates} {plural(duplicates, 'opération')} {plural(duplicates, 'semble', 'semblent')} déjà {plural(duplicates, 'saisie')} (même montant à {DUPLICATE_DAYS} jours près) :{' '}
          {plural(duplicates, 'décochée')}.
        </NoticeAlert>
      )}
      <DataTable
        view={previewView}
        getKey={(row) => String(row.key)}
        toolbar={false}
        maxHeight="55vh"
        verticalSpacing={4}
        isDone={(row) => !ticked(row)}
        leading={{
          width: 36,
          header: (
            <Checkbox
              size="xs"
              aria-label="Tout cocher"
              checked={chosen.length === preview.length}
              indeterminate={chosen.length > 0 && chosen.length < preview.length}
              onChange={(event) =>
                setExcluded(
                  event.currentTarget.checked ? new Set(preview.filter((row) => row.duplicate).map((row) => row.key)) : new Set(preview.filter((row) => !row.duplicate).map((row) => row.key)),
                )
              }
            />
          ),
          cell: (row) => <Checkbox size="xs" aria-label={`Importer « ${row.label} »`} checked={ticked(row)} onChange={() => setExcluded((current) => toggledIn(current, row.key))} />,
        }}
        cells={(row) => ({
          date: <span style={{ whiteSpace: 'nowrap' }}>{fmt.day(row.date)}</span>,
          label: (
            <>
              <Text size="sm">{row.label}</Text>
              {row.duplicate && (
                <Badge size="xs" variant="light" color="yellow">
                  Déjà saisie ? « {row.duplicate} »
                </Badge>
              )}
              {row.forecast && (
                <Checkbox
                  size="xs"
                  mt={4}
                  label={realizesText(row.forecast.label, row.forecast.occurrence)}
                  checked={!notRealized.has(row.key)}
                  onChange={() => setNotRealized((current) => toggledIn(current, row.key))}
                />
              )}
              {row.cardDebit && (
                <Checkbox
                  size="xs"
                  mt={4}
                  label={`${row.cardDebit.label} de ${fmt.month(`${row.cardDebit.month}-01`)} : coché « prélèvement effectué » à cette date${row.cardDebit.exact ? '' : ` (calculé : ${signedText(row.cardDebit.amount)})`}`}
                  checked={debited(row)}
                  onChange={() => setDebitToggled((current) => toggledIn(current, row.key))}
                />
              )}
            </>
          ),
          amount: <SignedAmount value={row.amount} />,
        })}
        actions={() => null}
        actionsWidth={8}
      />
      <FormActions
        onCancel={() => setStep('columns')}
        cancelLabel="Retour"
        cancelIcon={<ArrowLeftIcon aria-hidden />}
        submitIcon={<FileArrowUpIcon aria-hidden />}
        submitLabel={`Importer ${countOf(chosen.length, 'opération')}`}
        loading={importStatement.isPending || existing.isFetching || debits.isFetching}
        disabled={!chosen.length}
        onSubmit={submit}
      />
    </Stack>
  );
}
