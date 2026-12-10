import { signedText } from '../../../components/money/signed-text';
import { useActiveWorkspace } from '../../workspaces/api';
import { memberOrRelation, memberOrRelationKey, memberRelationOptions, parsePersonKey, ME_KEY } from '../../../components/people/people-keys';
import { unarchived } from '../../../lib/archive';
import { Group, Stack, Text } from '@mantine/core';
import { TrashIcon, UsersThreeIcon } from '@phosphor-icons/react';
import { SPLIT_OVER_AMOUNT, splitAmounts, splitExceeds, type TreasuryLineMode, fromCents } from '@ordo/shared';
import { DataTable } from '../../../components/data-table/table/DataTable';
import { EditableDate, EditableMultiSelect, EditableNumber, EditableSelect, EditableText } from '../../../components/data-table/cells/EditableCells';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import { useDataView } from '../../../components/data-table/views/use-data-view';
import { treeSelectProps } from '../../../components/tree/tree-select';
import * as fmt from '../../../lib/format';
import { categoryOptions, categorySetItems } from '../lib/categories';
import { ContextCell, CounterpartyCell, DocumentsCell, LinksCell, ProjectCell, RealizedForecastLink } from './entry-cells';
import { LinkBadge } from './entry-links';
import { EntryUrl } from './EntryUrl';
import { compensationEntry } from './open-compensation';
import { entryLinks, remainderLinks, type AnyEntry, type EntryUpdate } from '../lib/entry-env';
import { type EntryEnv } from '../hooks/use-entry-env';
import { applyDiff, bulkCellLabels, type BulkChange, bulkSaver } from '../../../components/data-table/selection/bulk-edit';
import { entryValues, linesChange } from '../lib/entry-values';
import { equalShares, linkKey, newSplitLine, shortLink, symmetricLinks, valueInMode, type LineValues } from '../lib/lines';
import { SignedAmount } from '../../../components/money/SignedAmount';
import { relationWords } from '../../../components/people/people-options';
import { ActionButton } from '../../../components/actions/ActionButton';
import { AddItemButton } from '../../../components/actions/AddItemButton';
import { AddRowButton } from '../../../components/data-table/cells/AddRowField';
import { RowActions } from '../../../components/data-table/cells/RowActions';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { createInPanel } from '../../../components/settings/create-settings-item';
import { useCategoryCreator } from '../hooks/use-settings-items';
import { RelationForm } from './TeamPanel';
import { LOAN_STATES, lineColumns, whomKey, type LineRow } from '../lib/treasury-columns';
import { usePointing, type PointableItem } from '../hooks/use-pointing';
import { POINTED_STATES } from '../lib/pointing';
import { inOutGroupSummary } from '../../../components/money/money-totals';

/** Line of a split entry, with its place and signed amount. */
const lineKey = (row: LineRow) => row.line.id ?? String(row.index);

/** Key of the line of "me" (no member nor relation). */
const ME = ME_KEY;

/**
 * Split of an entry unfolded under it, as a table like every other (views, search, filters, sorts, groups, columns,
 * footer): its lines are added, changed in place and removed here, each change saving the entry; what the lines leave
 * (« Non réparti ») is told in its toolbar (in the error colour, with the refusal, when the split goes past the amount:
 * `splitExceeds`), with the lines of other entries linked to it (« Non réparti lié à : »,
 * each unlinked from its cross). An entry that is not split yet shows how to start.
 * @param {{ entry: AnyEntry, env: EntryEnv, save: EntryUpdate }} props Component props.
 * @returns {JSX.Element} Table.
 */
export function EntryLinesTable({ entry, env, save }: { entry: AnyEntry; env: EntryEnv; save: EntryUpdate }) {
  const values = entryValues(entry, { status: entry.status, copy: false, accountId: entry.accountId });
  const { amounts, remainder } = splitAmounts(entry.amount, entry.lines);
  const sign = entry.amount < 0 ? -1 : 1;
  const { perso } = useActiveWorkspace();
  const rows: LineRow[] = values.lines.map((line, index) => ({
    index,
    line,
    amount: fromCents(amounts[index]),
    documents: entry.lines[index]?.documents ?? [],
    realized: entry.lines[index] ?? null,
    // Only a line of an actual entry, once saved, is pointed.
    pointed: entry.status === 'ACTUAL' ? (entry.lines[index]?.pointed ?? null) : null,
  }));
  const view = useDataView({ tableKey: 'treasury-entry-lines', getKey: lineKey, columns: lineColumns(env), rows, title: `Répartition de ${entry.label}` });
  const members = env.settings?.treasuryMembers ?? [];
  const createCategory = useCategoryCreator(env.settings?.treasuryCategories ?? []);
  // What is left to split, in the direction of the entry (cents): what a new line takes.
  const left = remainder * sign;
  // A split stored past its amount (refused at its next change of amount or lines): told with its « Non réparti ».
  const over = splitExceeds(entry.amount, entry.lines);
  // Lines of other entries linked to what its lines leave (split), unlinked here.
  const linkedToRemainder = remainderLinks(entry);

  /**
   * Replaces the lines of the entry (its first lines split it: see `linesChange`).
   * @param {LineValues[]} lines New lines.
   * @returns {void}
   */
  const setLines = (lines: LineValues[]) => {
    save(entry, linesChange(values, lines, entryLinks(entry)));
  };

  /**
   * Adds a line: what is not split yet, for me, without context (the user chooses it).
   * @returns {void}
   */
  const addLine = () =>
    setLines([...values.lines, newSplitLine({ value: fromCents(left), memberId: members.find((member) => member.isMe)?.id ?? null, contextId: null })]);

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
      onConfirm: () => setLines(values.lines.filter((_, position) => position !== row.index)),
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

  // A line takes what is left: nothing left, nothing to add (a line of no value is refused).
  const addHint = left > 0 ? undefined : 'Tout le montant est réparti : réduisez une ligne pour en ajouter une.';
  const equalSharesButton = members.length > 1 && (
    <ActionButton priority="tertiary" icon={<UsersThreeIcon aria-hidden />} onClick={splitEqually}>
      Parts égales entre les membres
    </ActionButton>
  );
  const categories = env.settings?.treasuryCategories ?? [];

  /**
   * Saves fields of lines, the other lines kept: one save of the entry.
   * @param {LineRow[]} changed Lines changed.
   * @param {(row: LineRow) => Partial<LineValues>} changeFor Change of each.
   * @returns {void}
   */
  const saveLines = (changed: LineRow[], changeFor: (row: LineRow) => Partial<LineValues>) => {
    const byIndex = new Map(changed.map((row) => [row.index, changeFor(row)]));
    // Links between its own lines, the same on both sides.
    save(entry, { lines: symmetricLinks(values.lines, values.lines.map((line, position) => (byIndex.has(position) ? { ...line, ...byIndex.get(position) } : line))) });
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

  /**
   * Lines that can be pointed (of an actual entry, saved), as items to point.
   * @param {readonly LineRow[]} lines Lines.
   * @returns {PointableItem[]} Items.
   */
  const pointable = (lines: readonly LineRow[]): PointableItem[] =>
    lines.flatMap((row) => (row.line.id && row.pointed !== null ? [{ entryId: entry.id, lineId: row.line.id, pointed: row.pointed }] : []));
  // Pointed alone, at once, apart from the entry (the bulk selection of its column in one save).
  const pointing = usePointing();
  const pointedBulk = bulkSaver<LineRow, boolean>(
    view,
    (row, pointed) => pointing.save(pointable([row]), pointed),
    (rows, changeFor) => pointing.save(pointable(rows), changeFor(rows[0])),
  );

  return (
    <DataTable
      view={view}
      verticalSpacing={4}
      groupSummary={inOutGroupSummary((row) => row.amount)}
      bar={{
        searchLabel: 'Rechercher (libellé, bénéficiaire, catégorie)',
        tools: (
          <>
            {equalSharesButton}
            {remainder !== 0 && (
              <Text size="sm" c={over ? 'var(--mantine-color-error)' : 'dimmed'}>
                Non réparti :{' '}
                <Text span inherit fw={600} ff="monospace" c={over ? 'var(--mantine-color-error)' : 'var(--mantine-color-text)'}>
                  {signedText(remainder, fmt.moneyCents)}
                </Text>
                {over && ` — ${SPLIT_OVER_AMOUNT}`}
              </Text>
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
                    onUnlink={() => save(entry, { linkedLineIds: linkedToRemainder.filter((other) => other !== link).map((other) => other.id) })}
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
      selectionActions={(rows) => [pointing.action(pointable(rows), 'ligne')]}
      empty={
        <EmptyState
          compact
          message="Ce mouvement n’est pas réparti. Répartissez-le par bénéficiaire, catégorie et contexte, en euros ou en pourcentage : une valeur positive va dans son sens, une négative en sens inverse (remboursement inclus dans un achat…). Ce qui reste est « non réparti »."
          action={
            <Group gap="xs">
              <AddItemButton onClick={addLine} disabled={left <= 0}>
                Ajouter une ligne
              </AddItemButton>
              {equalSharesButton}
            </Group>
          }
        />
      }
      addRow={(group) => (group === null ? <AddRowButton label="Ajouter une ligne" onClick={addLine} disabled={left <= 0} title={addHint} /> : null)}
      actions={(row) => (
        <RowActions
          name={row.line.label ?? `Ligne ${row.index + 1}`}
          items={[
            // A line saved: the compensation is linked to it.
            row.line.id !== null && compensationEntry(entry, env, { id: row.line.id, label: row.line.label, amount: row.amount, categoryIds: row.line.categoryIds }),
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
              data={memberRelationOptions(env.settings?.treasuryMembers ?? [], unarchived(env.settings?.treasuryRelations ?? [], line.relationId), { perso, withMe: false })}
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
              {...treeSelectProps(categoryOptions(categories, undefined, line.categoryIds))}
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
                  return { mode: mode as TreasuryLineMode, value: valueInMode(mode as TreasuryLineMode, target.amount * sign, values.amount) };
                })
              }
            />
          ),
          value: (
            <EditableNumber
              amount={line.mode === 'AMOUNT'}
              value={line.value}
              label={cellLabelOf('value', row, 'Valeur')}
              suffix={line.mode === 'PERCENT' ? '%' : undefined}
              signed
              onSave={(value) => value !== null && saveLine('value', row, { value })}
            />
          ),
          amount: <SignedAmount value={row.amount} />,
          pointed: row.pointed !== null && (
            <StateButton {...POINTED_STATES} value={row.pointed} label={cellLabelOf('pointed', row, 'Pointé')} onChange={(pointed) => pointedBulk('pointed')(row, pointed)} />
          ),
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
