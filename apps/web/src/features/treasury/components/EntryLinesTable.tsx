import { signedText } from '../../../components/money/signed-text';
import { useActiveWorkspace } from '../../workspaces/api';
import { useLiveSource } from '../../../hooks/use-live-value';
import { memberOrRelation, memberOrRelationKey, parsePersonKey, ME_KEY } from '../../../components/people/people-keys';
import { useMemo } from 'react';
import { Group, Stack, Text } from '@mantine/core';
import { ArrowBendUpRightIcon, EqualsIcon, TrashIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { splitAmounts, splitOverrun, splitTotalAmount, type TreasuryLineMode, fromCents, toCents, MONEY_DECIMALS, NUMBER_DECIMALS } from '@ordo/shared';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { EditableDate, EditableMultiSelect, EditableNumber, EditableSelect, EditableText } from '../../../components/data-table/cells/EditableCells';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import * as fmt from '../../../lib/format';
import { categorySetItems } from '../lib/categories';
import { ContextCell, CounterpartyCell, DocumentsCell, LinksCell, ProjectCell, RealizedForecastLink } from './entry-cells';
import { LinkBadge } from './entry-links';
import { EntryUrl } from './EntryUrl';
import { compensationEntry } from './open-compensation';
import { entryLinks, lineLinked, remainderLinks, type AnyEntry } from '../lib/entry-env';
import { type EntryEnv } from '../hooks/use-entry-env';
import { applyDiff, bulkCellLabels, type BulkChange, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { entryValues, linesChange, type EntryValues } from '../lib/entry-values';
import { equalShares, linkKey, newSplitLine, shortLink, splitOverText, valueInMode, type LineValues } from '../lib/lines';
import { entryPatch, lineListChanges, linePatch, linePayload } from '../lib/entry-patch';
import { lineChoices } from '../lib/line-choices';
import { useEntryLineMutations, useTreasuryMutations } from '../api';
import { FEEDBACK_COLORS } from '../../../components/feedback/feedback-colors';
import { notifyWithUndo, onMutationError } from '../../../components/feedback/notify';
import { SignedAmount } from '../../../components/money/SignedAmount';
import { relationWords } from '../../../components/people/people-options';
import { ActionButton } from '../../../components/actions/ActionButton';
import { AddRowButton } from '../../../components/data-table/cells/AddRowField';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { createInPanel } from '../../../components/settings/create-settings-item';
import { useCategoryCreator } from '../hooks/use-settings-items';
import { RelationForm } from './RelationForm';
import { LOAN_STATES, lineColumns, whomKey, type LineRow } from '../lib/treasury-columns';
import { usePointedRows } from '../hooks/use-pointing';
import { linePointable, pointedLine } from '../lib/pointing';
import { AMOUNT_START_FOOTER } from '../lib/start-footers';
import type { SelectionAction } from '../../../components/data-table/selection/SelectionBar';
import { openFormPanel } from '../../../components/panels/panels';
import { transferBlocked } from '../lib/line-transfers';
import { LineTransferForm } from './LineTransferForm';
import { duplicateRowsAction, rowMenuEntry } from '../../../components/data-table/selection/selection-actions';
import { countOf } from '../../../lib/text';

/** Line of a split entry, with its place and signed amount. */
const lineKey = (row: LineRow) => row.line.id ?? String(row.index);

/** Why « Appliquer au mouvement » is disabled under an occurrence of a forecast with an amount of its own. */
const OWN_AMOUNT_HINT = 'Cette occurrence a son propre montant, qui se change depuis son menu : ce bouton changerait le montant de la série.';

/** Key of the line of "me" (no member nor relation). */
const ME = ME_KEY;

/**
 * Split of an entry unfolded under it, as a table like every other (views, search, filters, sorts, groups, columns,
 * footer): its lines are added, changed in place and removed here, each change saving that line alone, its fields
 * changed only, one after the other (`useEntryLineMutations`); its first lines (they split it: its categories, context,
 * project, documents and links go to its first line), equal shares (they replace its lines) and the unlinking of what
 * its lines leave save the entry, in the same queue; what the lines leave
 * (« Non réparti ») is told in its toolbar (in the warning colour, with how much, when the split goes past the amount:
 * `splitOverrun`; never refused), followed by « Appliquer au mouvement », which gives the entry the total of its split
 * as its amount (`splitTotalAmount`; disabled, with why, when no amount is), with the lines of other entries linked to
 * it (« Non réparti lié à : », each unlinked from its cross). An entry that is not split yet shows how to start.
 * @param {{ entry: AnyEntry, env: EntryEnv, amount?: number }} props Component props: `amount`, the signed amount of the
 *   row it is unfolded under, an occurrence of a forecast with an amount of its own (« modifiée ») whose amount does not
 *   follow the series: its lines (those of the series) are shown on it (their amounts, « Non réparti », what goes past
 *   it), as the parts expected when it is realized (`pendingParts`), and saved on the series (a new line takes what the
 *   series leaves; a line changing unit keeps its share of the series); « Appliquer au mouvement » is disabled there
 *   (it would change the amount of the series), shown while something is left. Optional. Default = the amount of the
 *   entry. `occurrence`: the day of the rule of the occurrence of a repeated forecast it is unfolded under: the
 *   pointing of its lines is that of their part in it. Optional. Default = none (a repeated forecast: its lines not
 *   pointed).
 * @returns {JSX.Element} Table.
 */
export function EntryLinesTable({ entry, env, amount = entry.amount, occurrence = null }: { entry: AnyEntry; env: EntryEnv; amount?: number; occurrence?: string | null }) {
  const values = entryValues(entry, { status: entry.status, copy: false, accountId: entry.accountId });
  // Under an occurrence « modifiée »: its lines shown on its own amount, saved on the series (what a new line takes,
  // the share kept when the unit of a line changes).
  const ownAmount = toCents(amount) !== toCents(entry.amount);
  const { amounts, remainder } = splitAmounts(amount, entry.lines);
  const series = ownAmount ? splitAmounts(entry.amount, entry.lines) : { amounts, remainder };
  const sign = entry.amount < 0 ? -1 : 1;
  const { perso } = useActiveWorkspace();
  const rows: LineRow[] = values.lines.map((line, index) => ({
    index,
    line,
    amount: fromCents(amounts[index]),
    documents: entry.lines[index]?.documents ?? [],
    realized: entry.lines[index] ?? null,
    // Only a line once saved is pointed: of a repeated forecast, its part in the occurrence shown.
    pointed: pointedLine(entry, entry.lines[index], occurrence),
  }));
  // Built once for the table, not at each render nor for each line.
  const columns = useMemo(() => lineColumns(env), [env]);
  const choices = useMemo(() => lineChoices(env.settings, perso), [env.settings, perso]);
  const view = useDataView({ tableKey: 'treasury-entry-lines', getKey: lineKey, columns, rows, title: `Répartition de ${entry.label}`, startFooter: AMOUNT_START_FOOTER });
  const lineSaves = useEntryLineMutations(entry.id);
  const { updateEntry } = useTreasuryMutations();
  const members = env.settings?.treasuryMembers ?? [];
  const createCategory = useCategoryCreator(env.settings?.treasuryCategories ?? []);
  // What is left to split of the entry, in its direction (cents): what a new line takes (nothing left: 0).
  const left = Math.max(0, series.remainder * sign);
  // How far the split goes past its amount (cents; allowed): told with its « Non réparti », as information.
  const over = splitOverrun(amount, entry.lines);
  // Lines of other entries linked to what its lines leave (split), unlinked here.
  const linkedToRemainder = remainderLinks(entry);

  /**
   * Saves fields of the entry itself, in the queue of its lines (its fields changed only: `entryPatch`).
   * @param {Partial<EntryValues>} change Fields changed.
   * @param {() => void} [onSaved] Once saved (a toast with « Annuler »). Optional.
   * @returns {void}
   */
  const saveEntry = (change: Partial<EntryValues>, onSaved?: () => void) => {
    updateEntry
      .mutateAsync({ id: entry.id, input: entryPatch(change, values) })
      .then(onSaved)
      .catch(onMutationError);
  };

  // Amount of the entry equal to the total of its split (`splitTotalAmount`), or why there is none; null: equal already.
  const total = splitTotalAmount(entry.amount, entry.lines);
  // Its signed amount as last loaded: what the undo of « Appliquer au mouvement » reads its direction from.
  const liveAmount = useLiveSource(entry.amount);

  /**
   * Gives the entry the total of its split as its amount, its direction kept (its amount alone saved, as when typed),
   * then a toast with « Annuler », which saves back the amount it had.
   * @param {number} amount New signed amount.
   * @returns {void}
   */
  const applyTotal = (amount: number) => {
    const before = Math.abs(entry.amount);
    saveEntry({ amount: Math.abs(amount) }, () =>
      notifyWithUndo(`Montant de « ${entry.label} » : ${signedText(amount, fmt.money)}.`, () =>
        // Its amount alone, in the direction it has by then (never its direction back).
        updateEntry.mutateAsync({ id: entry.id, input: { amount: liveAmount.get() < 0 ? -before : before } }).catch(onMutationError),
      ),
    );
  };

  /**
   * Replaces the lines of the entry, one save of the entry (its first lines split it: see `linesChange`).
   * @param {LineValues[]} lines New lines.
   * @returns {void}
   */
  const setLines = (lines: LineValues[]) => saveEntry(linesChange(values, lines, entryLinks(entry)));

  /**
   * Whether a line is shown by other movements (`lineLinked`): they are reloaded when it changes.
   * @param {LineValues | null} line Line (none: a line added).
   * @param {boolean} [splitChanged] A line added or removed. Optional. Default = false.
   * @returns {boolean} Shown elsewhere.
   */
  const linkedOf = (line: LineValues | null, splitChanged = false) => lineLinked(entry, line, splitChanged);

  /**
   * Adds a line: what is not split yet (nothing left: 0), for me, without context (the user chooses it); the first
   * one splits the entry (saved with it), the others are saved alone.
   * @returns {void}
   */
  const addLine = () => {
    const line = newSplitLine({ value: fromCents(left), memberId: members.find((member) => member.isMe)?.id ?? null, contextId: null });
    if (!values.lines.length) return setLines([line]);
    lineSaves.add.mutateAsync({ input: linePayload(line, values.direction), linked: linkedOf(null, true) }).catch(onMutationError);
  };

  /**
   * Removes a line, once confirmed: its amount is not split any more, its documents and links go with it.
   * @param {LineRow} row Line.
   * @returns {void}
   */
  const removeLine = (row: LineRow) =>
    confirmDestructive({
      title: 'Retirer la ligne',
      risks: `${row.line.label ? `La ligne « ${row.line.label} »` : `La ligne ${row.index + 1}`} est retirée de la répartition de « ${entry.label} » : son montant redevient non réparti, ses pièces justificatives et ses liens sont détachés.`,
      confirmLabel: 'Retirer',
      onConfirm: () => row.line.id && lineSaves.remove.mutateAsync({ lineId: row.line.id, linked: linkedOf(row.line, true) }).catch(onMutationError),
    });

  /**
   * Replaces the lines by an equal share for every member (confirmed when lines are replaced).
   * @returns {void}
   */
  const splitEqually = () => {
    const shares = () => setLines(equalShares(members, null));
    if (values.lines.length === 0) return shares();
    confirmDestructive({
      title: 'Répartir à parts égales',
      risks: `Les lignes de la répartition de « ${entry.label} » sont remplacées par une ligne par membre : leurs catégories, pièces justificatives, liens et leur pointage sont perdus.`,
      confirmLabel: 'Remplacer',
      confirmIcon: <UsersThreeIcon aria-hidden />,
      onConfirm: shares,
    });
  };

  const equalSharesButton = members.length > 1 && (
    <ActionButton priority="tertiary" icon={<UsersThreeIcon aria-hidden />} onClick={splitEqually}>
      Parts égales entre les membres
    </ActionButton>
  );

  /**
   * Saves fields of lines: one save of each line, its fields changed only, its links and documents as what is added
   * and removed (`lineListChanges`: a change made before the answer of another never undoes it; a link between two
   * lines of the entry is one link, written from the line changed: both show it once saved).
   * @param {LineRow[]} changed Lines changed.
   * @param {(row: LineRow) => Partial<LineValues>} changeFor Change of each.
   * @returns {void}
   */
  const saveLines = (changed: LineRow[], changeFor: (row: LineRow) => Partial<LineValues>) => {
    for (const row of changed) {
      const { changes, lists } = lineListChanges(changeFor(row), row.line);
      const input = linePatch(changes, row.line, values.direction);
      if (row.line.id && (Object.keys(input).length || Object.keys(lists).length)) lineSaves.update.mutateAsync({ lineId: row.line.id, input, lists, linked: linkedOf(row.line) }).catch(onMutationError);
    }
  };
  const cellLabelOf = bulkCellLabels(view, (row) => row.line.label ?? `Ligne ${row.index + 1}`);
  const bulk = bulkSaver<LineRow, Partial<LineValues>>(view, (row, change) => saveLines([row], () => change), saveLines);

  /**
   * Saves a cell of a line (and the bulk selection of its column).
   * @param {string} column Column.
   * @param {LineRow} row Line.
   * @param {BulkChange<LineRow, Partial<LineValues>>} change Change.
   * @returns {void}
   */
  const saveLine = (column: string, row: LineRow, change: BulkChange<LineRow, Partial<LineValues>>) => bulk(column)(row, change);

  // Pointed alone, at once, apart from the entry (the bulk selection of its column in one save): a line saved; of a
  // repeated forecast, its part in the occurrence shown.
  const pointed = usePointedRows<LineRow>(
    view,
    (row) => linePointable(entry, row.line.id, row.pointed, occurrence),
    (row) => cellLabelOf('pointed', row, 'Pointé'),
  );

  /**
   * « Transférer… » of the lines selected (those saved): to a new entry or into the split of another one, in the side
   * panel (`LineTransferForm`, closed when the selection changes); disabled, with why, on an archived entry or a
   * repeated forecast (`transferBlocked`).
   * @param {LineRow[]} selected Lines selected.
   * @param {() => void} clear Clears the selection (once transferred).
   * @returns {SelectionAction} Action.
   */
  const transfer = (selected: LineRow[], clear: () => void): SelectionAction => {
    const blocked = transferBlocked(entry);
    const lines = selected.flatMap((row) => (row.line.id ? [{ id: row.line.id, label: row.line.label }] : []));
    return {
      label: 'Transférer…',
      icon: <ArrowBendUpRightIcon aria-hidden />,
      closeOnChange: true,
      disabled: blocked !== null || !lines.length,
      hint: blocked ?? undefined,
      onClick: () =>
        openFormPanel('Transférer des lignes', (close) => (
          <LineTransferForm
            entry={entry}
            lines={lines}
            onDone={(transferred) => {
              close();
              if (transferred) clear();
            }}
          />
        )),
    };
  };

  /**
   * « Dupliquer » of lines (those saved): each copied right after itself (`duplicateTreasuryEntryLines`), with what it
   * carries but its links, the occurrence it realizes and its pointing; the entry keeps its amount (what is not split
   * shrinks, or the split goes past it, told as for any line).
   * @param {LineRow[]} selected Lines.
   * @returns {SelectionAction} Action.
   */
  const duplicate = (selected: LineRow[]): SelectionAction => {
    const saved = selected.filter((row) => Boolean(row.line.id));
    return duplicateRowsAction(saved, {
      duplicate: (row) => lineSaves.duplicate.mutateAsync({ lineIds: [row.line.id!] }),
      done: saved.length === 1 ? 'Ligne dupliquée.' : `${countOf(saved.length, 'ligne')} dupliquées.`,
      disabled: saved.length === 0,
    });
  };

  return (
    <DataTable
      view={view}
      verticalSpacing={4}
      bar={{
        searchLabel: 'Rechercher (libellé, bénéficiaire, catégorie)',
        tools: (
          <>
            {equalSharesButton}
            {remainder !== 0 && (
              <Text size="sm" c={over > 0 ? FEEDBACK_COLORS.warning : 'dimmed'}>
                Non réparti :{' '}
                <Text span inherit fw={600} ff="monospace" c={over > 0 ? FEEDBACK_COLORS.warning : 'var(--mantine-color-text)'}>
                  {signedText(remainder, fmt.moneyCents)}
                </Text>
                {over > 0 && ` — ${splitOverText(over)}`}
              </Text>
            )}
            {(ownAmount ? remainder !== 0 : total) && (
              <ActionButton
                priority="tertiary"
                icon={<EqualsIcon aria-hidden />}
                disabled={ownAmount || !total || total.refusal !== undefined}
                hint={
                  ownAmount || !total
                    ? OWN_AMOUNT_HINT
                    : (total.refusal ?? `Le montant du mouvement devient ${signedText(total.amount, fmt.money)}, le total de la répartition.`)
                }
                onClick={() => !ownAmount && total?.amount !== undefined && applyTotal(total.amount)}
              >
                Appliquer au mouvement
              </ActionButton>
            )}
            {linkedToRemainder.length > 0 && (
              <Group gap={4}>
                <Text size="sm" c="dimmed">
                  Non réparti lié à :
                </Text>
                {linkedToRemainder.map((link) => (
                  <LinkBadge
                    key={link.id}
                    link={link}
                    size="sm"
                    variant="outline"
                    withTooltip
                    onUnlink={() => saveEntry({ linkedLineIds: linkedToRemainder.filter((other) => other !== link).map((other) => other.id) })}
                  >
                    {shortLink(link)}
                  </LinkBadge>
                ))}
              </Group>
            )}
          </>
        ),
      }}
      getKey={lineKey}
      selectionActions={(rows, clear) => [pointed.action(rows, 'ligne'), duplicate(rows), transfer(rows, clear)]}
      empty={
        <EmptyState
          compact
          message="Ce mouvement n’est pas réparti. Répartissez-le par bénéficiaire, catégorie et contexte, en euros ou en pourcentage : une valeur positive va dans son sens, une négative en sens inverse (remboursement inclus dans un achat…). Ce qui reste est « non réparti »."
          action={equalSharesButton}
        />
      }
      addRow={(group) => (group === null ? <AddRowButton label="Ajouter une ligne" onClick={addLine} /> : null)}
      actions={(row) => (
        <RowActions
          name={row.line.label ?? `Ligne ${row.index + 1}`}
          items={[
            // A line saved: the compensation is linked to it.
            row.line.id !== null && compensationEntry(entry, env, { id: row.line.id, label: row.line.label, amount: row.amount, categoryIds: row.line.categoryIds }),
            Boolean(row.line.id) && rowMenuEntry(duplicate([row])),
            { label: 'Retirer', icon: <TrashIcon aria-hidden />, danger: true, onClick: () => removeLine(row) },
          ]}
        />
      )}
      cells={(row) => {
        const { line } = row;
        return {
          label: (
            <Stack gap={0}>
              <EditableText value={line.label} label={cellLabelOf('label', row, 'Libellé')} nullable onSave={(label) => saveLine('label', row, { label })} />
              {row.realized && <RealizedForecastLink entry={row.realized} />}
            </Stack>
          ),
          counterparty: (
            <CounterpartyCell value={line.counterpartyId} env={env} label={cellLabelOf('counterparty', row, 'Tiers')} onSave={(counterpartyId) => saveLine('counterparty', row, { counterpartyId })} />
          ),
          url: (
            <Group gap={4} wrap="nowrap">
              <EditableText value={line.url || null} label={cellLabelOf('url', row, 'Lien')} nullable onSave={(url) => saveLine('url', row, { url: url ?? '' })} />
              <EntryUrl url={line.url} label={line.label ?? entry.label} />
            </Group>
          ),
          whom: (
            <EditableSelect
              value={whomKey(line) === ME ? null : whomKey(line)}
              label={cellLabelOf('whom', row, 'Bénéficiaire')}
              nullable
              data={choices.whom(line.relationId)}
              onCreate={async (relationName) => {
                const id = await createInPanel(relationWords(perso).new, (done) => <RelationForm name={relationName} onDone={done} />);
                return id && memberOrRelationKey({ relationId: id });
              }}
              // A loan is with a relation only.
              onSave={(key) =>
                saveLine('whom', row, (target) => ({
                  ...memberOrRelation(key),
                  loan: parsePersonKey(key)?.kind === 'relation' ? target.line.loan : false,
                }))
              }
            />
          ),
          category: (
            <EditableMultiSelect
              value={line.categoryIds}
              label={cellLabelOf('category', row, 'Catégories')}
              items={categorySetItems(env.paths, line.categoryIds)}
              {...choices.categories(line.categoryIds)}
              onCreate={createCategory}
              nothingFoundMessage="Aucune catégorie : tapez un libellé pour la créer"
              // On a selection: the categories added are added to each line, those removed removed.
              onSave={(categoryIds) => saveLine('category', row, (target) => ({ categoryIds: applyDiff(target.line.categoryIds, line.categoryIds, categoryIds) }))}
            />
          ),
          context: <ContextCell value={line.contextId} env={env} label={cellLabelOf('context', row, 'Contexte')} onSave={(contextId) => saveLine('context', row, { contextId })} />,
          mode: (
            <EditableSelect
              value={line.mode}
              label={cellLabelOf('mode', row, 'Unité')}
              data={[
                { value: 'AMOUNT', label: '€' },
                { value: 'PERCENT', label: '%' },
              ]}
              // The share stays the same when the unit changes.
              onSave={(mode) =>
                mode &&
                saveLine('mode', row, (target) => {
                  if (target.line.mode === mode) return {};
                  return { mode: mode as TreasuryLineMode, value: valueInMode(mode as TreasuryLineMode, fromCents(series.amounts[target.index]) * sign, values.amount) };
                })
              }
            />
          ),
          value: (
            <EditableNumber
              amount={line.mode === 'AMOUNT'}
              decimals={line.mode === 'AMOUNT' ? MONEY_DECIMALS : NUMBER_DECIMALS}
              value={line.value}
              label={cellLabelOf('value', row, 'Valeur')}
              suffix={line.mode === 'PERCENT' ? '%' : undefined}
              signed
              onSave={(value) => value !== null && saveLine('value', row, { value })}
            />
          ),
          amount: <SignedAmount value={row.amount} />,
          pointed: pointed.cell(row),
          loan: (
            <StateButton
              {...LOAN_STATES}
              value={line.loan}
              label={cellLabelOf('loan', row, 'Prêt')}
              readOnly={!line.relationId}
              hint={line.relationId ? undefined : 'Un prêt se fait avec une relation : choisissez-la comme bénéficiaire.'}
              onChange={(loan) => {
                // A loan is with a relation only.
                saveLine('loan', row, (target) => (target.line.relationId ? { loan } : {}));
              }}
            />
          ),
          date: <EditableDate value={line.date} label={cellLabelOf('date', row, 'Date d’achat')} nullable onSave={(date) => saveLine('date', row, { date })} />,
          project: <ProjectCell value={line.projectId} env={env} label={cellLabelOf('project', row, 'Projet')} onSave={(projectId) => saveLine('project', row, { projectId })} />,
          documents: (
            <DocumentsCell
              documents={row.documents}
              env={env}
              label={cellLabelOf('documents', row, 'Pièces justificatives')}
              onSave={(ids) =>
                saveLine('documents', row, (target) => ({
                  libraryDocumentIds: applyDiff(target.line.libraryDocumentIds, line.libraryDocumentIds, ids.libraryDocumentIds),
                  projectResourceIds: applyDiff(target.line.projectResourceIds, line.projectResourceIds, ids.projectResourceIds),
                }))
              }
            />
          ),
          links: (
            <LinksCell
              links={line.links}
              entryId={entry.id}
              lineId={line.id}
              lines
              remainders
              label={cellLabelOf('links', row, 'Mouvements liés')}
              onSave={(links) =>
                saveLine('links', row, (target) => {
                  // Those added here added, those removed here removed, the others of the line kept.
                  const kept = applyDiff(target.line.links.map(linkKey), line.links.map(linkKey), links.map(linkKey));
                  const all = new Map([...target.line.links, ...links].map((link) => [linkKey(link), link]));
                  const next = kept.flatMap((key) => (all.get(key) ? [all.get(key)!] : []));
                  return {
                    links: next,
                    linkedLineIds: next.filter((link) => link.kind === 'line').map((link) => link.id),
                    linkedEntryIds: next.filter((link) => link.kind === 'entry').map((link) => link.id),
                  };
                })
              }
            />
          ),
        };
      }}
    />
  );
}
