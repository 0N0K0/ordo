import { Text } from '@mantine/core';
import { itemChoices, itemSelectProps } from '../../../components/items/item-look';
import type { ReactNode } from 'react';
import { EditableDate, EditableMultiSelect, EditableSelect } from '../../../components/data-table/cells/EditableCells';
import { multiValues, type DataColumn } from '../../../components/data-table/table/data-table';
import { applyDiff } from '../../../components/data-table/selection/bulk-edit';
import { StackedValues } from '../../../components/data-table/cells/StackedValues';
import { treeSelectProps } from '../../../components/tree/tree-select';
import * as fmt from '../../../lib/format';
import { categoriesColumn, categoryOptions, categorySetItems, categorySetPaths } from '../lib/categories';
import { ContextCell, DocumentsCell, LinksCell, PayerCell, ProjectCell, RecurrenceCell } from './entry-cells';
import { contextColumn } from '../lib/contexts';
import { taggedKey } from '../../../lib/tagged-key';
import { EVERYDAY_CONTEXT } from '@ordo/shared';
import { entryLinks, lineLinkLabels, linkedLabels, recurrenceText, remainderLinkLabels, type AnyEntry, type EntrySave } from '../lib/entry-env';
import { type EntryEnv } from '../hooks/use-entry-env';
import { entryPayerKeys } from '../lib/payers';
import { monthColumn } from '../../../components/data-table/table/month-column';
import { labelledProjectNames, projectsColumn } from '../../projects/lib/project-column';

/** Value of the rows without a value in a choice filter. */
const NONE = 'none';

/**
 * Categories or projects of an entry: its own, or those of its lines.
 * @param {AnyEntry | undefined} entry Entry (none: none).
 * @param {'categoryIds' | 'projectId'} field Field read.
 * @returns {string[]} Ids, each once.
 */
const entryRefs = (entry: AnyEntry | undefined, field: 'categoryIds' | 'projectId'): string[] => {
  if (!entry) return [];
  const own = (item: { categoryIds: string[]; projectId?: string | null }) => (field === 'categoryIds' ? item.categoryIds : item.projectId ? [item.projectId] : []);
  return [...new Set(entry.lines.length ? entry.lines.flatMap(own) : own(entry))];
};

/**
 * Contexts of an entry: its own, or those of its lines (split); null: everyday spending.
 * @param {AnyEntry | undefined} entry Entry (none: none).
 * @returns {(string | null)[]} Contexts, each once.
 */
const entryContexts = (entry: AnyEntry | undefined): (string | null)[] => {
  if (!entry) return [];
  return [...new Set(entry.lines.length ? entry.lines.map((line) => line.contextId ?? null) : [entry.contextId ?? null])];
};

/**
 * Supporting documents of an entry and of its lines.
 * @param {AnyEntry} entry Entry.
 * @returns {AnyEntry['documents']} Documents.
 */
const allDocuments = (entry: AnyEntry) => [...entry.documents, ...entry.lines.flatMap((line) => line.documents)];

/**
 * Columns a table of entries (actual or expected) shares: account, value date, categories, payment method, payer or
 * payee, project, supporting documents, linked entries, and the repetition of a forecast.
 * @param {(row: R) => AnyEntry | undefined} entryOf Entry of a row (none: an invoice due…).
 * @param {EntryEnv} env Names.
 * @param {{ payerName: (row: R) => string, recurrence?: boolean, allEntries?: boolean }} options Name of the payer of a row (with or without entry), a
 *   repetition column, and whether every row is an entry (its account and value date are then never empty).
 * @returns {DataColumn<R>[]} Columns.
 */
export function entryFieldColumns<R>(
  entryOf: (row: R) => AnyEntry | undefined,
  env: EntryEnv,
  options: { payerName: (row: R) => string; recurrence?: boolean; allEntries?: boolean },
): DataColumn<R>[] {
  const documentNames = (row: R) => {
    const entry = entryOf(row);
    return entry ? allDocuments(entry).map((document) => document.label) : [];
  };
  const linkNames = (row: R) => {
    const entry = entryOf(row);
    return entry ? linkedLabels(entry) : [];
  };
  const valueDate = (row: R) => {
    const entry = entryOf(row);
    return entry ? (entry.valueDate ?? entry.date) : null;
  };
  const payerNames = (row: R) => {
    const entry = entryOf(row);
    if (!entry) return [options.payerName(row)].filter(Boolean);
    return entryPayerKeys(entry).flatMap((key) => (key ? [env.payerNames.get(key) ?? ''] : [])).filter(Boolean);
  };
  const columns: DataColumn<R>[] = [
    {
      id: 'account',
      bulk: true,
      required: options.allEntries,
      label: 'Compte',
      size: 150,
      sortValue: (row) => entryOf(row)?.accountLabel ?? null,
      text: (row) => entryOf(row)?.accountLabel ?? '',
      filter: {
        kind: 'choice',
        value: (row) => entryOf(row)?.accountId ?? null,
        options: itemChoices(env.accounts),
      },
      groupable: true,
    },
    {
      id: 'valueDate',
      required: options.allEntries,
      bulk: true,
      label: 'Date de valeur',
      size: 130,
      hiddenByDefault: true,
      sortValue: valueDate,
      text: (row) => (valueDate(row) ? fmt.day(valueDate(row)!) : ''),
      filter: { kind: 'date', value: valueDate },
    },
    monthColumn('valueMonth', 'Mois de valeur', valueDate),
    {
      id: 'payer',
      bulk: true,
      label: 'Émetteur / destinataire',
      size: 200,
      sortValue: (row) => payerNames(row).join(', ') || null,
      // Its own, or those of its lines (split), one under the other; a row without entry, its own name.
      ...multiValues(payerNames),
      filter: {
        kind: 'choices',
        value: (row) => {
          const entry = entryOf(row);
          return entry ? entryPayerKeys(entry).map((key) => key ?? NONE) : [];
        },
        options: [{ value: NONE, label: 'Aucun' }, ...env.payers.flatMap((group) => group.items)],
      },
      groupable: true,
    },
    categoriesColumn<R>(env.settings?.treasuryCategories ?? [], env.paths, (row) => entryRefs(entryOf(row), 'categoryIds')),
    // Its own context, or those of its lines (split); none: « Quotidien ».
    contextColumn<R>(env.settings?.treasuryContexts ?? [], (row) => entryContexts(entryOf(row))),
    {
      id: 'method',
      bulk: true,
      label: 'Moyen de paiement',
      size: 150,
      hiddenByDefault: true,
      sortValue: (row) => entryOf(row)?.methodLabel ?? null,
      text: (row) => entryOf(row)?.methodLabel ?? '',
      filter: {
        kind: 'choice',
        value: (row) => entryOf(row)?.methodId ?? null,
        options: itemChoices(env.settings?.treasuryPaymentMethods ?? []),
      },
      groupable: true,
    },
    projectsColumn<R>(labelledProjectNames(env.projectLabels, env.projects), (row) => entryRefs(entryOf(row), 'projectId'), { hiddenByDefault: true }),
    {
      id: 'documents',
      bulk: true,
      label: 'Pièces justificatives',
      size: 220,
      hiddenByDefault: true,
      ...multiValues(documentNames),
      filter: { kind: 'boolean', value: (row) => Boolean(entryOf(row) && allDocuments(entryOf(row)!).length) },
    },
    {
      id: 'links',
      bulk: true,
      label: 'Mouvements liés',
      size: 220,
      hiddenByDefault: true,
      // Its links and those of its lines, as the cell.
      ...multiValues(linkNames),
      filter: { kind: 'boolean', value: (row) => Boolean(entryOf(row) && (linkedLabels(entryOf(row)!).length || entryOf(row)!.linkedByLines.length)) },
    },
  ];
  if (options.recurrence) {
    columns.push({
      id: 'recurrence',
      bulk: true,
      label: 'Répétition',
      size: 220,
      sortValue: (row) => {
        const entry = entryOf(row);
        return entry ? recurrenceText(entry) || null : null;
      },
      text: (row) => {
        const entry = entryOf(row);
        return entry ? recurrenceText(entry) : '';
      },
      filter: { kind: 'boolean', value: (row) => entryOf(row)?.recurrence != null },
    });
  }
  return columns;
}

/**
 * Cells of the shared columns of an entry, changed in place (and on the bulk selection of their column: the entries a
 * change does not fit, split or of the other direction, are left as they are); on a deferred debit card, its account
 * and payment method are the card's, read only; split entries have their category,
 * project, documents and links on their lines.
 * @param {AnyEntry} entry Entry.
 * @param {EntryEnv} env Names and options.
 * @param {(column: string) => EntrySave} save Save of a column.
 * @param {(column: string, field: string) => string} labelOf Accessible label of the cell of a column (bulkCellLabels).
 * @returns {Record<string, ReactNode>} Cells by column id.
 */
export function entryFieldCells(entry: AnyEntry, env: EntryEnv, save: (column: string) => EntrySave, labelOf: (column: string, field: string) => string): Record<string, ReactNode> {
  const split = entry.lines.length > 0;
  /**
   * Values a split entry has on its lines, one under the other (read only: changed on the lines), and those of what its
   * lines leave after them (its links).
   * @param {string[]} values Names.
   * @param {string[]} [remainder] Names of what its lines leave (« Liés à son non réparti »). Optional. Default = none.
   * @returns {JSX.Element} Cell.
   */
  const onLines = (values: string[], remainder: string[] = []) =>
    values.length || remainder.length ? (
      <StackedValues>
        {[...[...new Set(values)].map((value) => ({ value, title: 'Sur les lignes' })), ...[...new Set(remainder)].map((value) => ({ value, title: 'Liés à son non réparti' }))].map(({ value, title }) => (
          <Text key={`${title}:${value}`} size="sm" title={title} truncate>
            {value}
          </Text>
        ))}
      </StackedValues>
    ) : (
      <Text size="xs" c="dimmed">
        Sur les lignes
      </Text>
    );
  const valueDate = entry.valueDate ?? entry.date;
  const categories = env.settings?.treasuryCategories ?? [];
  const methods = env.settings?.treasuryPaymentMethods ?? [];
  return {
    // On a deferred debit card: the card's account and payment method, read only (a selection leaves it as it is).
    account: entry.cardId ? (
      <Text size="sm" truncate>
        {entry.accountLabel}
      </Text>
    ) : (
      <EditableSelect
        value={entry.accountId}
        label={labelOf('account', 'Compte')}
        {...itemSelectProps(env.accounts, entry.accountId)}
        onSave={(accountId) => accountId && save('account')(entry, (row) => (row.cardId ? {} : { accountId }))}
      />
    ),
    valueDate: <EditableDate value={valueDate} label={labelOf('valueDate', 'Date de valeur')} nullable onSave={(next) => save('valueDate')(entry, { valueDate: next })} />,
    // Split: those of its lines (its own changed in its form).
    payer: split ? (
      onLines(entryPayerKeys(entry).map((key) => (key ? (env.payerNames.get(key) ?? '') : 'Aucun')))
    ) : (
      <PayerCell entry={entry} env={env} label={labelOf('payer', entry.amount < 0 ? 'Destinataire' : 'Émetteur')} save={save('payer')} />
    ),
    category: split ? (
      onLines(categorySetPaths(env.paths, entryRefs(entry, 'categoryIds')))
    ) : (
      <EditableMultiSelect
        value={entry.categoryIds}
        label={labelOf('category', 'Catégories')}
        items={categorySetItems(env.paths, entry.categoryIds)}
        {...treeSelectProps(categoryOptions(categories, undefined, entry.categoryIds))}
        nothingFoundMessage="Aucune catégorie (ajoutez-en dans les paramètres)"
        // On a selection: the categories added are added to each entry, those removed removed (a split one left as it is).
        onSave={(categoryIds) => save('category')(entry, (row) => (row.lines.length ? {} : { categoryIds: applyDiff(row.categoryIds, entry.categoryIds, categoryIds) }))}
      />
    ),
    context: split ? (
      onLines(entryContexts(entry).map((id) => (id ? (env.names.get(taggedKey('context', id)) ?? '') : EVERYDAY_CONTEXT)))
    ) : (
      // On a selection: given to each entry not split.
      <ContextCell value={entry.contextId ?? null} env={env} label={labelOf('context', 'Contexte')} onSave={(contextId) => save('context')(entry, (row) => (row.lines.length ? {} : { contextId }))} />
    ),
    method: entry.cardId ? (
      <Text size="sm" truncate>
        {entry.methodLabel ?? ''}
      </Text>
    ) : (
      <EditableSelect
        value={entry.methodId ?? null}
        label={labelOf('method', 'Moyen de paiement')}
        nullable
        {...itemSelectProps(
          methods.filter((method) => (entry.amount < 0 ? method.outgoing : method.incoming) || method.id === entry.methodId),
          entry.methodId,
        )}
        onSave={(methodId) =>
          save('method')(entry, (row) => {
            const method = methods.find((item) => item.id === methodId);
            return row.cardId || (method && !(row.amount < 0 ? method.outgoing : method.incoming)) ? {} : { methodId };
          })
        }
      />
    ),
    project: split ? (
      onLines(entryRefs(entry, 'projectId').map((id) => env.projectLabels.get(id) ?? ''))
    ) : (
      <ProjectCell value={entry.projectId ?? null} env={env} label={labelOf('project', 'Projet')} onSave={(projectId) => save('project')(entry, (row) => (row.lines.length ? {} : { projectId }))} />
    ),
    documents: split ? (
      onLines(entry.lines.flatMap((line) => line.documents.map((document) => document.label)))
    ) : (
      <DocumentsCell
        documents={entry.documents}
        env={env}
        label={labelOf('documents', 'Pièces justificatives')}
        onSave={(ids) =>
          save('documents')(entry, (row) => {
            if (row.lines.length) return {};
            const of = (source: string, target: AnyEntry) => target.documents.filter((document) => document.source === source).map((document) => document.id);
            return {
              libraryDocumentIds: applyDiff(of('LIBRARY', row), of('LIBRARY', entry), ids.libraryDocumentIds),
              projectResourceIds: applyDiff(of('PROJECT', row), of('PROJECT', entry), ids.projectResourceIds),
            };
          })
        }
      />
    ),
    links: split ? (
      onLines(lineLinkLabels(entry), remainderLinkLabels(entry))
    ) : (
      <LinksCell
        links={entryLinks(entry)}
        entryId={entry.id}
        lines
        label={labelOf('links', 'Mouvements liés')}
        onSave={(links) =>
          save('links')(entry, (row) =>
            row.lines.length
              ? {}
              : {
                  linkedEntryIds: applyDiff(
                    row.linkedEntries.map((linked) => linked.id),
                    entry.linkedEntries.map((linked) => linked.id),
                    links.filter((link) => link.kind === 'entry').map((link) => link.id),
                  ).filter((id) => id !== row.id),
                  // Lines of split entries: linked to it as a whole.
                  linkedLineIds: applyDiff(
                    row.linkedByLines.map((line) => line.id),
                    entry.linkedByLines.map((line) => line.id),
                    links.filter((link) => link.kind === 'line').map((link) => link.id),
                  ),
                },
          )
        }
      />
    ),
    recurrence: entry.status === 'FORECAST' ? <RecurrenceCell entry={entry} save={save('recurrence')} /> : null,
  };
}
