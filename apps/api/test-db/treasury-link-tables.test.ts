import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/db';
import { createAccount, updateEntry } from '../src/services/treasury/treasury';
import { moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { linkedBothWays, lineEntryIds, linkingLineIds, ENTRY_LINKS, LINE_LINKS } from '../src/services/treasury/treasury-links';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { createEntry, EMPTY_ENTRY, projectFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace } from './database';

// The links of the treasury (`TreasuryEntryLink`, `TreasuryLineLink`, `TreasuryLineEntryLink`, and the documents of
// projects of an entry or a line, `TreasuryEntryProjectResource`, `TreasuryLineProjectResource`, `docs/data-model.md`):
// each holds the workspace on both sides, so the database refuses a link to a row of another workspace; a link goes
// with either row it joins; links written again by the services keep those still given.

let workspace: WorkspaceScope;
let other: WorkspaceScope;
/** Accounts written in the other workspace, deleted with their entries after each test. */
const otherAccounts: string[] = [];
/** Projects written in the other workspace (their documents go with them), deleted after each test. */
const otherProjects: string[] = [];

beforeEach(async () => {
  workspace = await freshWorkspace();
  const { id, kind } = await workspaceOf('PERSO', 'Maison');
  other = { id, kind };
});

afterEach(async () => {
  await runInWorkspace(other, async () => {
    await prisma.treasuryEntry.deleteMany({ where: { accountId: { in: otherAccounts } } });
    await prisma.treasuryAccount.deleteMany({ where: { id: { in: otherAccounts } } });
    await prisma.project.deleteMany({ where: { id: { in: otherProjects } } });
  });
  otherAccounts.length = 0;
  otherProjects.length = 0;
});

/**
 * Runs a function in the workspace of the test.
 * @param {() => Promise<T>} fn Function.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(fn: () => Promise<T>): Promise<T> => runInWorkspace(workspace, fn);

/**
 * An actual entry of an account, with one line when asked.
 * @param {string} accountId Account.
 * @param {string} label Label.
 * @param {boolean} [split] With one line taking all of it. Optional. Default = false.
 * @returns {Promise<{ id: string, lineId: string | null }>} Entry and its line.
 */
async function entryOf(accountId: string, label: string, split = false): Promise<{ id: string; lineId: string | null }> {
  const lines = split ? [{ label, mode: 'AMOUNT' as const, value: -10, memberId: null, categoryIds: [], contextId: null }] : [];
  const { id } = await createEntry({ ...EMPTY_ENTRY, accountId, status: 'ACTUAL', date: '2026-11-03', label, amount: -10, categoryIds: [], methodId: null, lines });
  const line = await prisma.treasuryEntryLine.findFirst({ where: { entryId: id }, select: { id: true } });
  return { id, lineId: line?.id ?? null };
}

/**
 * A new account.
 * @returns {Promise<string>} Its id.
 */
const account = async () => (await createAccount({ label: `Compte ${Date.now()}`, openingBalance: 0, openingDate: '2026-10-01' })).id;

/**
 * An entry not split and an entry split (one line) of the other workspace.
 * @returns {Promise<{ entry: string, line: string }>} The entry, and the line of the split one.
 */
const elsewhere = () =>
  runInWorkspace(other, async () => {
    const accountId = await account();
    otherAccounts.push(accountId);
    const entry = await entryOf(accountId, 'Ailleurs');
    const split = await entryOf(accountId, 'Ailleurs décomposé', true);
    return { entry: entry.id, line: split.lineId as string };
  });

describe('liens de la trésorerie', () => {
  it('refuses a link to an entry or a line of another workspace, each side checked, and a link of a row to itself', async () => {
    const away = await elsewhere();
    await inWorkspace(async () => {
      const accountId = await account();
      const entry = await entryOf(accountId, 'Ici');
      const split = await entryOf(accountId, 'Ici décomposé', true);
      const line = split.lineId as string;
      await expect(prisma.treasuryEntryLink.create({ data: { fromId: entry.id, toId: away.entry } })).rejects.toThrow(/TreasuryEntryLink_toId_workspaceId_fkey/);
      await expect(prisma.treasuryEntryLink.create({ data: { fromId: away.entry, toId: entry.id } })).rejects.toThrow(/TreasuryEntryLink_fromId_workspaceId_fkey/);
      await expect(prisma.treasuryLineLink.create({ data: { fromId: line, toId: away.line } })).rejects.toThrow(/TreasuryLineLink_toId_workspaceId_fkey/);
      await expect(prisma.treasuryLineEntryLink.create({ data: { lineId: line, entryId: away.entry } })).rejects.toThrow(/TreasuryLineEntryLink_entryId_workspaceId_fkey/);
      await expect(prisma.treasuryLineEntryLink.create({ data: { lineId: away.line, entryId: entry.id } })).rejects.toThrow(/TreasuryLineEntryLink_lineId_workspaceId_fkey/);
      // Never to itself.
      await expect(prisma.treasuryEntryLink.create({ data: { fromId: entry.id, toId: entry.id } })).rejects.toThrow(/TreasuryEntryLink_not_self_check/);
      await expect(prisma.treasuryLineLink.create({ data: { fromId: line, toId: line } })).rejects.toThrow(/TreasuryLineLink_not_self_check/);
      // Through the services: the linked entry of another workspace is not found.
      await expect(updateEntry(entry.id, { linkedEntryIds: [away.entry] })).rejects.toThrow('Mouvement lié');
      expect(await prisma.treasuryEntryLink.count({ where: { fromId: entry.id } })).toBe(0);
    });
  });

  it('keeps the links still given when they are written again, and each link goes with either row it joins', async () => {
    await inWorkspace(async () => {
      const accountId = await account();
      const [a, b, c, d] = [await entryOf(accountId, 'A'), await entryOf(accountId, 'B'), await entryOf(accountId, 'C'), await entryOf(accountId, 'D')];
      const split = await entryOf(accountId, 'Décomposé', true);
      const other = await entryOf(accountId, 'Autre décomposé', true);
      const line = split.lineId as string;
      // Linked from the other side: read both ways, then written again from this side.
      await updateEntry(b.id, { linkedEntryIds: [a.id] });
      await updateEntry(a.id, { linkedEntryIds: [b.id, c.id] });
      /**
       * The entries an entry is linked to, both ways, sorted.
       * @param {string} id Entry.
       * @returns {Promise<string[]>} Ids.
       */
      const linkedTo = async (id: string) => linkedBothWays(await prisma.treasuryEntry.findUniqueOrThrow({ where: { id }, select: ENTRY_LINKS })).sort();
      expect(await linkedTo(a.id)).toEqual([b.id, c.id].sort());
      // One kept, one dropped, one added.
      await updateEntry(a.id, { linkedEntryIds: [c.id, d.id] });
      expect(await linkedTo(a.id)).toEqual([c.id, d.id].sort());
      expect(await prisma.treasuryEntryLink.count({ where: { OR: [{ fromId: a.id }, { toId: a.id }] } })).toBe(2);
      // A line linked to a line and to a whole entry, and the line of another entry linked to that whole entry.
      await prisma.treasuryLineLink.create({ data: { fromId: line, toId: other.lineId as string } });
      await prisma.treasuryLineEntryLink.create({ data: { lineId: line, entryId: d.id } });
      const read = await prisma.treasuryEntryLine.findUniqueOrThrow({ where: { id: line }, select: LINE_LINKS });
      expect([linkedBothWays(read), lineEntryIds(read)]).toEqual([[other.lineId], [d.id]]);
      expect(linkingLineIds(await prisma.treasuryEntry.findUniqueOrThrow({ where: { id: d.id }, select: ENTRY_LINKS }))).toEqual([line]);
      // Deleted: their links go with them, the rows linked stay.
      await prisma.treasuryEntry.delete({ where: { id: d.id } });
      await prisma.treasuryEntryLine.delete({ where: { id: other.lineId as string } });
      expect(await linkedTo(a.id)).toEqual([c.id]);
      expect(await prisma.treasuryLineLink.count({ where: { OR: [{ fromId: line }, { toId: line }] } })).toBe(0);
      expect(await prisma.treasuryLineEntryLink.count({ where: { lineId: line } })).toBe(0);
      expect(await prisma.treasuryEntryLine.count({ where: { id: line } })).toBe(1);
    });
  });

  it('documents of projects: one of another workspace refused, those still given kept, a link gone with its document', async () => {
    const away = await runInWorkspace(other, async () => {
      const project = await projectFactory.create({ label: `Projet d’ailleurs ${Date.now()}` });
      otherProjects.push(project.id);
      return (await prisma.projectResource.create({ data: { projectId: project.id, kind: 'LINK', label: 'Devis', url: 'https://example.com/devis' } })).id;
    });
    await inWorkspace(async () => {
      const accountId = await account();
      const project = await projectFactory.create({ label: 'Chantier' });
      /**
       * A link document of the project.
       * @param {string} label Label.
       * @returns {Promise<string>} Its id.
       */
      const resource = async (label: string) => (await prisma.projectResource.create({ data: { projectId: project.id, kind: 'LINK', label, url: `https://example.com/${label}` } })).id;
      const [quote, invoice, receipt] = [await resource('devis'), await resource('facture'), await resource('ticket')];
      const entry = await entryOf(accountId, 'Achat');
      const split = await entryOf(accountId, 'Achat décomposé', true);
      await expect(prisma.treasuryEntryProjectResource.create({ data: { entryId: entry.id, resourceId: away } })).rejects.toThrow(/TreasuryEntryProjectResource_resourceId_workspaceId_fkey/);
      await expect(prisma.treasuryLineProjectResource.create({ data: { lineId: split.lineId as string, resourceId: away } })).rejects.toThrow(/TreasuryLineProjectResource_resourceId_workspaceId_fkey/);
      await expect(updateEntry(entry.id, { projectResourceIds: [away] })).rejects.toThrow('Document du projet');
      /**
       * The documents of projects of the entry, sorted.
       * @returns {Promise<string[]>} Ids.
       */
      const documents = async () => (await prisma.treasuryEntryProjectResource.findMany({ where: { entryId: entry.id }, select: { resourceId: true } })).map((link) => link.resourceId).sort();
      await updateEntry(entry.id, { projectResourceIds: [quote, invoice] });
      await updateEntry(entry.id, { projectResourceIds: [invoice, receipt] });
      expect(await documents()).toEqual([invoice, receipt].sort());
      await prisma.treasuryLineProjectResource.create({ data: { lineId: split.lineId as string, resourceId: receipt } });
      await prisma.projectResource.delete({ where: { id: receipt } });
      expect(await documents()).toEqual([invoice]);
      expect(await prisma.treasuryLineProjectResource.count({ where: { lineId: split.lineId as string } })).toBe(0);
      // The documents of a line saved again: those still given kept.
      const lineId = split.lineId as string;
      /**
       * The line of the split entry with some documents of projects.
       * @param {string[]} projectResourceIds Documents.
       * @returns {object} Line input.
       */
      const lineWith = (projectResourceIds: string[]) => ({ id: lineId, label: 'Achat décomposé', mode: 'AMOUNT' as const, value: -10, memberId: null, categoryIds: [], contextId: null, projectResourceIds });
      await updateEntry(split.id, { lines: [lineWith([quote, invoice])] });
      await updateEntry(split.id, { lines: [lineWith([invoice])] });
      expect((await prisma.treasuryLineProjectResource.findMany({ where: { lineId }, select: { resourceId: true } })).map((link) => link.resourceId)).toEqual([invoice]);
      // An entry moved into the split of another one not split: their documents go to the lines, none left on the entry.
      const target = await entryOf(accountId, 'Relevé');
      await updateEntry(target.id, { projectResourceIds: [quote] });
      await moveEntriesIntoSplit({ entryIds: [entry.id], targetId: target.id });
      expect(await prisma.treasuryEntryProjectResource.count({ where: { entryId: target.id } })).toBe(0);
      const moved = await prisma.treasuryLineProjectResource.findMany({ where: { line: { entryId: target.id } }, select: { resourceId: true } });
      expect(moved.map((link) => link.resourceId).sort()).toEqual([quote, invoice].sort());
      // Its entry deleted: the links of its lines go with them.
      await prisma.treasuryEntry.delete({ where: { id: split.id } });
      expect(await prisma.treasuryLineProjectResource.count({ where: { lineId } })).toBe(0);
      await prisma.treasuryEntry.delete({ where: { id: target.id } });
      expect(await prisma.treasuryLineProjectResource.count({ where: { resourceId: { in: [quote, invoice] } } })).toBe(0);
    });
  });
});
