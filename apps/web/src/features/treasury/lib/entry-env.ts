import { personKey } from '../../../components/people/people-keys';
import { storedRepetition } from '@ordo/shared';
import type { BulkChange } from '../../../components/data-table/selection/bulk-edit';
import { useMemo } from 'react';
import { describeRecurrence } from '../../../components/recurrence/describe-recurrence';
import type { TreeOption } from '../../../components/tree/tree-select';
import { useProjectTree } from '../../projects/api';
import { projectFullPath, projectOptions } from '../../projects/lib/tree';
import { useTreasurySettings, type ForecastEntry, type TreasuryAccount, type TreasuryEntry, type TreasurySettings } from '../api';
import { categoryPaths } from './categories';
import type { EntryValues } from './entry-values';
import { linkedEntryLink, linkedEntryName, type LineLink } from './lines';
import { personName } from '../../../components/people/people-options';
import { taggedKey } from '../../../lib/tagged-key';
import { archivedIds } from '../../../lib/archive';
import { payerGroups } from './payers';
import { documentGroups, type DocumentGroup } from '../../documents/lib/document-keys';
import { useDocumentOptions } from '../../documents/api';

/** Entry of a treasury table: actual or forecast. */
export type AnyEntry = TreasuryEntry | ForecastEntry;

/** Saves fields of an entry changed in a cell: the same change for each entry of the bulk selection, or made for each. */
export type EntrySave = (entry: AnyEntry, change: BulkChange<AnyEntry, Partial<EntryValues>>) => void;

/** Saves fields of one entry. */
export type EntryUpdate = (entry: AnyEntry, change: Partial<EntryValues>) => void;

/** Supporting document of an entry or a line. */
export type EntryDocument = TreasuryEntry['documents'][number];

/** Option of a select. */
export interface Choice {
  value: string;
  label: string;
  /** Archived (column filters offer it only while in them). Optional. */
  archived?: boolean;
}

/** What the cells and columns of the treasury tables are named and filled from. */
export interface EntryEnv {
  settings: TreasurySettings | undefined;
  accounts: TreasuryAccount[];
  /** Full names of the categories, by id. */
  paths: Map<string, string>;
  /** Payers and payees ("client:<id>", "tiers:<id>"), grouped. */
  payers: { group: string; items: Choice[] }[];
  /** Names of the payers and payees, by key. */
  payerNames: Map<string, string>;
  /** Projects, in tree order. */
  projects: TreeOption[];
  /** Full names of the projects, by id. */
  projectLabels: Map<string, string>;
  /** Supporting documents ("lib:<id>", "res:<id>"), grouped by place. */
  documents: DocumentGroup[];
  /** Names of the members ("m:"), relations ("r:") and contexts ("c:"). */
  names: Map<string, string>;
  /** Ids of the archived categories, contexts, relations, counterparties and projects (what a new line may not take). */
  archived: Set<string>;
}

/**
 * Everything the treasury tables name and offer: categories, payers, projects, supporting documents, people; what is
 * archived among them.
 * @param {TreasuryAccount[]} accounts Accounts.
 * @returns {EntryEnv} Env.
 */
export function useEntryEnv(accounts: TreasuryAccount[]): EntryEnv {
  const { data: settings } = useTreasurySettings();
  const { data: workspace } = useProjectTree();
  const { data: documentOptions } = useDocumentOptions();
  return useMemo(() => {
    const payers = payerGroups(workspace?.clients ?? [], settings?.treasuryCounterparties ?? []);
    return {
      settings,
      accounts,
      paths: categoryPaths(settings?.treasuryCategories ?? []),
      payers,
      payerNames: new Map(payers.flatMap((group) => group.items.map((item) => [item.value, item.label] as const))),
      projects: projectOptions(workspace, workspace?.projects ?? []),
      projectLabels: new Map((workspace?.projects ?? []).map((project) => [project.id, workspace ? projectFullPath(workspace, project) : project.label])),
      documents: documentGroups(documentOptions ?? []),
      names: new Map([
        ...(settings?.treasuryMembers ?? []).map((member) => [personKey('member', member.id), personName(member)] as const),
        ...(settings?.treasuryRelations ?? []).map((relation) => [personKey('relation', relation.id), relation.name] as const),
        ...(settings?.treasuryContexts ?? []).map((context) => [taggedKey('context', context.id), context.label] as const),
      ]),
      archived: new Set(
        [settings?.treasuryCategories, settings?.treasuryContexts, settings?.treasuryRelations, settings?.treasuryCounterparties, workspace?.projects].flatMap((items) => [...archivedIds(items)]),
      ),
    };
  }, [settings, workspace, documentOptions, accounts]);
}

/**
 * Links of an entry, as the links cell shows them: whole entries, and lines of other entries linked to it.
 * @param {AnyEntry} entry Entry.
 * @returns {LineLink[]} Links.
 */
export const entryLinks = (entry: AnyEntry): LineLink[] => [
  ...entry.linkedEntries.map(linkedEntryLink),
  ...entry.linkedByLines.map((line) => ({ kind: 'line' as const, id: line.id, entryLabel: line.entryLabel, date: line.date, label: line.label ?? null, amount: line.amount })),
];

/**
 * Labels of the movements the lines of an entry are linked to (« Courses › Non réparti » for what the lines of a split
 * one leave).
 * @param {AnyEntry} entry Entry.
 * @returns {string[]} Labels.
 */
export const lineLinkLabels = (entry: AnyEntry): string[] => entry.lines.flatMap((line) => [...line.linkedEntries.map(linkedEntryName), ...line.linkedLines.map((linked) => linked.entryLabel)]);

/**
 * Lines of other entries linked to what the lines of a split entry leave (none when not split).
 * @param {AnyEntry} entry Entry.
 * @returns {LineLink[]} Links.
 */
export const remainderLinks = (entry: AnyEntry): LineLink[] => (entry.lines.length ? entryLinks(entry).filter((link) => link.kind === 'line') : []);

/**
 * Labels of the movements whose lines are linked to what the lines of a split entry leave (none when not split).
 * @param {AnyEntry} entry Entry.
 * @returns {string[]} Labels.
 */
export const remainderLinkLabels = (entry: AnyEntry): string[] => remainderLinks(entry).map((link) => link.entryLabel);

/**
 * Labels of the movements an entry is linked to: its own links (whole entries; split, the lines linked to what its lines
 * leave) and those of its lines.
 * @param {AnyEntry} entry Entry.
 * @returns {string[]} Labels.
 */
export const linkedLabels = (entry: AnyEntry): string[] => [...entry.linkedEntries.map((linked) => linked.label), ...remainderLinkLabels(entry), ...lineLinkLabels(entry)];

/**
 * Rule of a repeating forecast, told in words.
 * @param {AnyEntry} entry Entry.
 * @returns {string} Rule, empty when it does not repeat.
 */
export function recurrenceText(entry: AnyEntry): string {
  if (entry.recurrence == null) return '';
  const rule = storedRepetition(entry.recurrence, entry.exceptions);
  return rule ? describeRecurrence(rule, entry.date) : '';
}
