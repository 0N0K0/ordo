import { addDays, collator, compareMailDates, EMPTY_MAIL_SEARCH, searchKeepsOldest, type MailSearchCriteria, mailSearchCriteriaSchema, type MailSearchSortBy, type MailSearchInput, mailSearchSchema, parseDay } from '@ordo/shared';
import { inTransaction, prisma } from '../../db';
import { nextPositionIn } from '../core/ordering';
import type { MailSearch } from '../../generated/prisma/client';
import { parseInput } from '../../graphql/errors';
import { folderLabel, isInbox, selectableFolders, withImap, withMailbox } from './imap';
import { DONE_KEYWORD, labelKeyword, messageIdsOf, takesKeywords, uidsByKeywords, uidsByMessageIds } from './keywords';
import { PAGE_SIZE, sortedUids, SUMMARY_FETCH, toSummary, type MailSummary } from './reader';
import { labelOrder, storedMarks, type LabelOrder, type MailMarks } from './organize';
import { activeIds, assertActive } from '../core/archive';
import { deleteOrNotFound, findOrNotFound } from '../core/lookup';
import { checkedPatch } from '../core/patch';
import type { SavedFilterRows } from '../core/saved-filters';

/** Folders a search does not look into, with "every folder". */
const SKIPPED = new Set(['\\Trash', '\\Junk', '\\Drafts', '\\Sent']);
/** Folders a search of the mails of a project does not look into: its sent mails are part of it. */
const SKIPPED_FOR_PROJECT = new Set(['\\Trash', '\\Junk', '\\Drafts']);

/** Order of the mails found: latest first by default. */
interface SearchSort {
  by: MailSearchSortBy;
  ascending: boolean;
}
/** Latest mails looked at in each folder. */
const PER_FOLDER = 200;

/** Mail found by a search folder, with where it is. */
export interface MailSearchHit extends MailSummary {
  accountId: string;
  folder: string;
  folderName: string;
}

/**
 * Criteria of a stored search (missing fields at their default), its project read from its column.
 * @param {MailSearch} search Stored search.
 * @returns {MailSearchCriteria} Criteria.
 */
export function searchCriteria(search: MailSearch): MailSearchCriteria {
  const stored = typeof search.criteria === 'object' && !Array.isArray(search.criteria) ? search.criteria : {};
  const parsed = mailSearchCriteriaSchema.safeParse({ ...stored, projectId: search.projectId });
  return parsed.success ? parsed.data : { ...EMPTY_MAIL_SEARCH, state: 'todo', projectId: search.projectId };
}

/**
 * Criteria of a search folder as its JSON column keeps them: all but its project (a column of its own).
 * @param {MailSearchCriteria} criteria Criteria.
 * @returns {Omit<MailSearchCriteria, 'projectId'>} Criteria kept in the JSON column.
 */
function storedCriteria(criteria: MailSearchCriteria): Omit<MailSearchCriteria, 'projectId'> {
  const { projectId: _project, ...stored } = criteria;
  return stored;
}

/**
 * Label and criteria of a search folder, validated.
 * @param {MailSearchInput} input Search.
 * @returns {{ label: string, criteria: MailSearchCriteria }} Label and criteria.
 */
function parseSearch(input: MailSearchInput): { label: string; criteria: MailSearchCriteria } {
  const { label, ...criteria } = parseInput(mailSearchSchema, input) as MailSearchCriteria & { label: string };
  return { label, criteria };
}

/**
 * Checks the boxes and flags a search folder looks in: they exist and are not archived, but those it already had.
 * @param {MailSearchCriteria} criteria Criteria.
 * @param {MailSearchCriteria | null} [kept] Criteria it had. Optional. Default = none.
 * @returns {Promise<void>}
 */
async function assertSearchRefs(criteria: MailSearchCriteria, kept: MailSearchCriteria | null = null): Promise<void> {
  await activeIds(prisma.mailAccount, criteria.accountIds, 'Boîte mail', { keep: kept?.accountIds, field: 'accountIds' });
  await activeIds(prisma.mailLabel, criteria.labelIds, 'Drapeau', { keep: kept?.labelIds, field: 'labelIds' });
}

/**
 * Creates a search folder at the end of the list; its project, if any, must exist in the workspace and not be archived.
 * @param {MailSearchInput} input Search.
 * @returns {Promise<MailSearch>} Search.
 */
export async function createSearch(input: MailSearchInput): Promise<MailSearch> {
  const { label, criteria } = parseSearch(input);
  await assertActive(prisma.project, criteria.projectId, 'Projet');
  await assertSearchRefs(criteria);
  const position = await nextPositionIn('mailSearch');
  return prisma.mailSearch.create({ data: { label, criteria: storedCriteria(criteria), projectId: criteria.projectId, position } });
}

/**
 * Changes some fields of a search folder (`undefined`: unchanged), checked as the whole folder; a project newly
 * chosen must exist in the workspace and not be archived. Its label, its project and its other criteria (one column,
 * written whole when one changes) are written only when given; the folder read locked, in one transaction.
 * @param {string} id Search id.
 * @param {Partial<MailSearchInput>} changes Fields given.
 * @returns {Promise<MailSearch>} Search.
 */
export function updateSearch(id: string, changes: Partial<MailSearchInput>): Promise<MailSearch> {
  return inTransaction(async () => {
    // Read locked: a deletion that drops a mailbox or a flag from its criteria meanwhile waits, or is read here.
    await prisma.$queryRaw`SELECT "id" FROM "MailSearch" WHERE "id" = ${id} FOR UPDATE`;
    const current = await findOrNotFound(prisma.mailSearch, id, 'Dossier de recherche');
    const stored = searchCriteria(current);
    const { values, given } = checkedPatch(mailSearchSchema, { ...stored, label: current.label }, changes);
    const { label, ...criteria } = values as MailSearchCriteria & { label: string };
    // The project it already had stays valid, even archived.
    if (criteria.projectId !== stored.projectId) await assertActive(prisma.project, criteria.projectId, 'Projet');
    // Its boxes and flags: those it already had stay valid even archived.
    await assertSearchRefs(criteria, stored);
    const fields = Object.keys(given);
    return prisma.mailSearch.update({
      where: { id },
      data: {
        ...(fields.includes('label') && { label }),
        ...(fields.includes('projectId') && { projectId: criteria.projectId }),
        ...(fields.some((field) => field !== 'label' && field !== 'projectId') && { criteria: storedCriteria(criteria) }),
      },
    });
  });
}

/**
 * Deletes a search folder (the mails are not touched).
 * @param {string} id Search id.
 * @returns {Promise<void>}
 */
export async function deleteSearch(id: string): Promise<void> {
  await deleteOrNotFound(prisma.mailSearch.deleteMany({ where: { id } }), 'Dossier de recherche');
}

/**
 * Mails of a folder matching criteria: the latest ones by date (the oldest ones when asked), with the IMAP keywords,
 * or with the marks kept in Ordo for servers without keywords.
 * @param {string} accountId Account.
 * @param {string} folder Folder path.
 * @param {string} folderName Folder name.
 * @param {MailSearchCriteria} criteria Criteria.
 * @param {ReadonlyMap<string, MailMarks>} marks Marks kept in Ordo for the account.
 * @param {LabelOrder} order Order of the flags.
 * @param {string[] | null} messageIds Message-IDs the mails must have (those of a project), or null.
 * @param {boolean} oldest Keeps the oldest mails instead of the latest ones.
 * @returns {Promise<MailSearchHit[]>} Mails found.
 */
async function searchFolder(
  accountId: string,
  folder: string,
  folderName: string,
  criteria: MailSearchCriteria,
  marks: ReadonlyMap<string, MailMarks>,
  order: LabelOrder,
  messageIds: string[] | null,
  oldest: boolean,
): Promise<MailSearchHit[]> {
  return withImap(accountId, async (client) => {
    return withMailbox(client, folder, async () => {
      const keywords = takesKeywords(client);
      const search = async (query: object) => new Set(((await client.search(Object.keys(query).length ? query : { all: true }, { uid: true })) || []) as number[]);
      let uids = await search({
        ...(criteria.unread ? { seen: false } : {}),
        ...(criteria.from ? { from: criteria.from } : {}),
        ...(criteria.to ? { to: criteria.to } : {}),
        ...(criteria.subject ? { subject: criteria.subject } : {}),
        ...(criteria.body ? { body: criteria.body } : {}),
        ...(criteria.since ? { since: parseDay(criteria.since) } : {}),
        // BEFORE excludes its day.
        ...(criteria.until ? { before: parseDay(addDays(criteria.until, 1)) } : {}),
      });
      // The state and flags from the keywords of the mails (not by IMAP SEARCH, see uidsByKeywords).
      if (keywords && (criteria.state !== 'all' || criteria.labelIds.length) && uids.size) {
        const kept = await uidsByKeywords(client, [...uids], (has) => {
          if (criteria.state !== 'all' && has(DONE_KEYWORD) !== (criteria.state === 'done')) return false;
          return !criteria.labelIds.length || criteria.labelIds.some((id) => has(labelKeyword(id)));
        });
        uids = new Set(kept);
      }
      // The mails of a project, by their Message-ID header.
      if (messageIds && uids.size) {
        const linked = new Set(await uidsByMessageIds(client, messageIds));
        uids = new Set([...uids].filter((uid) => linked.has(uid)));
      }
      // The text, searched apart (one "or" per search).
      if (criteria.text && uids.size) {
        const text = criteria.text;
        const matching = await search({ or: [{ subject: text }, { from: text }, { to: text }, { body: text }] });
        uids = new Set([...uids].filter((uid) => matching.has(uid)));
      }
      // By date, latest first, or oldest first (not by UID: a mail moved or copied into the folder gets a new one).
      let kept = await sortedUids(client, [...uids], { by: 'date', ascending: oldest });
      // Without keywords, the state and flags from the marks kept in Ordo.
      if (!keywords && (criteria.state !== 'all' || criteria.labelIds.length)) {
        const ids = await messageIdsOf(client, kept.slice(0, PER_FOLDER * 5));
        kept = kept.filter((uid) => {
          const mark = marks.get(ids.get(uid) ?? '');
          const done = mark?.done ?? false;
          if (criteria.state === 'done' && !done) return false;
          if (criteria.state === 'todo' && done) return false;
          return !criteria.labelIds.length || criteria.labelIds.some((id) => mark?.labelIds.includes(id));
        });
      }
      // Every mail of a project (they are few), the first ones in that order otherwise.
      if (!messageIds) kept = kept.slice(0, PER_FOLDER);
      const hits: MailSearchHit[] = [];
      if (!kept.length) return hits;
      for await (const message of client.fetch(kept, SUMMARY_FETCH, { uid: true })) hits.push({ ...toSummary(message, keywords, marks, order), accountId, folder, folderName });
      // Attachments are seen in the structure of the mails.
      return criteria.attachments ? hits.filter((hit) => hit.hasAttachments) : hits;
    });
  });
}

/**
 * A page of the mails of a search folder, latest first.
 * @param {string} id Search id.
 * @param {number} page Page, from 0.
 * @returns {Promise<{ messages: MailSearchHit[], total: number }>} Mails and total count.
 */
export async function searchResults(id: string, page: number): Promise<{ messages: MailSearchHit[]; total: number }> {
  const search = await findOrNotFound(prisma.mailSearch, id, 'Dossier de recherche');
  return runSearch(searchCriteria(search), page);
}

/**
 * A page of the mails matching criteria (advanced search, not saved), latest first.
 * @param {unknown} input Criteria.
 * @param {number} page Page, from 0.
 * @param {SearchSort} [sort] Order of the mails. Optional. Default = latest first.
 * @returns {Promise<{ messages: MailSearchHit[], total: number }>} Mails and total count.
 */
export async function advancedSearch(input: unknown, page: number, sort?: SearchSort): Promise<{ messages: MailSearchHit[]; total: number }> {
  return runSearch(parseInput(mailSearchCriteriaSchema, input), page, sort);
}

/**
 * Text a mail found is sorted on.
 * @param {MailSearchHit} hit Mail.
 * @param {Exclude<MailSearchSortBy, 'date'>} by Field.
 * @returns {string} Text.
 */
function sortText(hit: MailSearchHit, by: Exclude<MailSearchSortBy, 'date'>): string {
  if (by === 'subject') return hit.subject;
  const first = hit.from[0];
  return first?.name || first?.address || '';
}

/**
 * Runs a search across its accounts and folders (the latest mails of each folder, the oldest when sorted oldest
 * first by date; every mail of a project, in the accounts it has mails of); unreachable accounts are left out.
 * @param {MailSearchCriteria} criteria Criteria.
 * @param {number} page Page, from 0.
 * @param {SearchSort} [sort] Order of the mails. Optional. Default = latest first.
 * @returns {Promise<{ messages: MailSearchHit[], total: number }>} Mails and total count.
 */
async function runSearch(criteria: MailSearchCriteria, page: number, sort: SearchSort = { by: 'date', ascending: false }): Promise<{ messages: MailSearchHit[]; total: number }> {
  // The copies of the mails of a project: their Message-IDs, by account.
  const linked = criteria.projectId ? await prisma.mailMessage.findMany({ where: { projectId: criteria.projectId, accountId: { not: null } }, select: { accountId: true, messageId: true } }) : null;
  const linkedIds = new Map<string, string[]>();
  for (const copy of linked ?? []) linkedIds.set(copy.accountId!, [...(linkedIds.get(copy.accountId!) ?? []), copy.messageId]);
  if (linked && !linkedIds.size) return { messages: [], total: 0 };
  const accountFilter = [...(criteria.accountIds.length ? [criteria.accountIds] : []), ...(linked ? [[...linkedIds.keys()]] : [])];
  // The archived accounts are left out of the searches across accounts (searched only when asked by name).
  const accounts = await prisma.mailAccount.findMany({
    where: { AND: [...accountFilter.map((ids) => ({ id: { in: ids } })), ...(criteria.accountIds.length ? [] : [{ archivedAt: null }])] },
    select: { id: true },
  });
  const skipped = linked ? SKIPPED_FOR_PROJECT : SKIPPED;
  const order = await labelOrder();
  const found = await Promise.all(
    accounts.map(async ({ id: accountId }) => {
      try {
        const marks = await storedMarks(accountId);
        const folders = await withImap(accountId, async (client) =>
          selectableFolders(await client.list())
            .filter((folder) => (criteria.scope === 'folder' ? folder.path === criteria.folder : criteria.scope === 'inbox' ? isInbox(folder.path) : !skipped.has(folder.specialUse ?? '')))
            .map((folder) => ({ path: folder.path, name: folderLabel(folder) })),
        );
        const hits: MailSearchHit[] = [];
        for (const folder of folders) hits.push(...(await searchFolder(accountId, folder.path, folder.name, criteria, marks, order, linked ? (linkedIds.get(accountId) ?? []) : null, searchKeepsOldest(sort))));
        return hits;
      } catch (error) {
        console.warn('Dossier de recherche : boîte injoignable.', error);
        return [];
      }
    }),
  );
  const dateKey = (hit: MailSearchHit) => ({ time: hit.date.getTime(), uid: hit.uid });
  // Latest first between equals.
  const all = found.flat().sort((a, b) => {
    if (sort.by === 'date') return compareMailDates(dateKey(a), dateKey(b), sort.ascending);
    const order = collator.compare(sortText(a, sort.by), sortText(b, sort.by));
    return (sort.ascending ? order : -order) || compareMailDates(dateKey(a), dateKey(b));
  });
  return { messages: all.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), total: all.length };
}

/**
 * Copies of the mails of a project kept in Ordo only: without mail account (removed), of an archived account (not read
 * for the project's list, as in `runSearch`), or whose mail is no longer in any folder of its account (deleted on the server; an account out of reach keeps its mails as found). The project's
 * « Mails » tab shows them from their copy.
 * @param {string} projectId Project.
 * @returns {Promise<string[]>} Ids of the copies.
 */
export async function keptMailCopies(projectId: string): Promise<string[]> {
  const copies = await prisma.mailMessage.findMany({ where: { projectId }, select: { id: true, accountId: true, messageId: true, account: { select: { archivedAt: true } } } });
  // The boxes read for the project's list: an archived one is not (its copies are kept, shown from them).
  const byAccount = new Map<string, string[]>();
  for (const copy of copies) if (copy.accountId && !copy.account?.archivedAt) byAccount.set(copy.accountId, [...(byAccount.get(copy.accountId) ?? []), copy.messageId]);
  const found = new Set<string>();
  await Promise.all(
    [...byAccount].map(async ([accountId, messageIds]) => {
      try {
        await withImap(accountId, async (client) => {
          for (const folder of selectableFolders(await client.list()).filter((item) => !SKIPPED_FOR_PROJECT.has(item.specialUse ?? '')))
            await withMailbox(client, folder.path, async () => {
              for (const id of (await messageIdsOf(client, await uidsByMessageIds(client, messageIds))).values()) found.add(`${accountId}:${id}`);
            });
        });
      } catch (error) {
        // Out of reach: its mails are taken as still there (not shown twice once it answers again).
        console.warn('Copies gardées : boîte injoignable.', error);
        for (const id of messageIds) found.add(`${accountId}:${id}`);
      }
    }),
  );
  return copies.filter((copy) => !copy.accountId || copy.account?.archivedAt || !found.has(`${copy.accountId}:${copy.messageId}`)).map((copy) => copy.id);
}

/** Criteria of the search folders (`MailSearch.criteria`: mailboxes, flags), rewritten when a row they cite goes. */
export const MAIL_SEARCH_FILTER_ROWS: SavedFilterRows = {
  table: 'MailSearch',
  column: 'criteria',
  write: (id, criteria) => prisma.mailSearch.update({ where: { id }, data: { criteria } }),
  // A folder of a mailbox gone has no mailbox left: the search goes back to the inboxes, its other criteria kept.
  settled: (_before, after) => {
    const criteria = after as { scope?: unknown; accountIds?: unknown[] };
    return criteria.scope === 'folder' && criteria.accountIds?.length !== 1 ? { ...criteria, scope: 'inbox', folder: null } : after;
  },
};
