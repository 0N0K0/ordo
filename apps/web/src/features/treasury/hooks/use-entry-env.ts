import { personKey } from '../../../components/people/people-keys';
import { useMemo } from 'react';
import type { TreeOption } from '../../../components/tree/tree-select';
import { useProjectTree } from '../../projects/api';
import { projectFullPath, projectOptions } from '../../projects/lib/tree';
import { useTreasurySettings, type TreasuryAccount, type TreasurySettings } from '../api';
import { categoryPaths } from '../lib/categories';
import { personName } from '../../../components/people/people-options';
import { taggedKey } from '../../../lib/tagged-key';
import { payerGroups } from '../lib/payers';
import { documentGroups, type DocumentGroup } from '../../documents/lib/document-keys';
import { useDocumentOptions } from '../../documents/api';
import type { Choice } from '../lib/entry-env';
import { archivedIds } from '../../../lib/archive';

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
