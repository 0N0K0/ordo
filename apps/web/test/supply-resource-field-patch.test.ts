import { describe, expect, it } from 'vitest';
import { githubLinkTouchedKeys } from '../src/features/github/lib/touched-keys';
import { mailAccountTouchedKeys, mailSearchTouchedKeys } from '../src/features/mail/lib/touched-keys';
import { sheetTouchedKeys } from '../src/features/sheets/lib/touched-keys';
import { deliveryTouchedKeys, itemTouchedKeys, listTouchedKeys } from '../src/features/shopping/lib/touched-keys';
import { conservationKeeper, conservationPatch } from '../src/features/shopping/lib/conservation';
import { mailQueryKey, mailSearchResultsKey, sheetKey, sheetListsKey, shoppingDataKey, shoppingListsKey, tasksQueryKey } from '../src/api/query-keys';

describe('queries a field of a supply or a resource reloads, its item written from the answer', () => {
  it('an item of a list: its note nothing; its date, the products (the date of its product)', () => {
    expect(itemTouchedKeys({ note: 'Bio' })).toEqual([]);
    expect(itemTouchedKeys({ expiresAt: '2026-12-12' })).toEqual([shoppingDataKey]);
    expect(itemTouchedKeys({ perishable: false, storageId: null })).toEqual([shoppingDataKey]);
  });

  it('a list: its label nothing; its tasks, the lists of each task', () => {
    expect(listTouchedKeys({ label: 'Marché' })).toEqual([]);
    expect(listTouchedKeys({ taskIds: ['task'] })).toEqual([shoppingListsKey]);
  });

  it('a delivery: its label nothing; the items it brings, the lists', () => {
    expect(deliveryTouchedKeys({ label: 'Colis 1' })).toEqual([]);
    expect(deliveryTouchedKeys({ itemIds: ['item'] })).toEqual([shoppingListsKey]);
  });

  it('a sheet: its note and portions nothing; its name, the lists and pages of sheets (lines that contain it); its project, the lists of sheets', () => {
    expect(sheetTouchedKeys({ note: null, portions: 4 })).toEqual([]);
    expect(sheetTouchedKeys({ label: 'Crêpes', note: null })).toEqual([sheetListsKey, sheetKey]);
    expect(sheetTouchedKeys({ projectId: 'project' })).toEqual([sheetListsKey]);
  });

  it('a mail account: its label nothing; its connection, every mail view', () => {
    expect(mailAccountTouchedKeys({ label: 'Atelier', saveSent: false })).toEqual([]);
    expect(mailAccountTouchedKeys({ imapHost: 'mail.atelier.fr', imapPassword: 'secret' })).toEqual([mailQueryKey]);
  });

  it('a search folder: its label nothing; a criterion, the mails it finds', () => {
    expect(mailSearchTouchedKeys({ label: 'Urgent' })).toEqual([]);
    expect(mailSearchTouchedKeys({ unread: true })).toEqual([mailSearchResultsKey]);
  });

  it('a GitHub link: a setting nothing; its iteration field, the tasks (its sprints paired again)', () => {
    expect(githubLinkTouchedKeys({ syncLabels: false })).toEqual([]);
    expect(githubLinkTouchedKeys({ iterationFieldId: 'iteration' })).toEqual([tasksQueryKey]);
  });
});

describe('patch of a product or an item from its panel: its storage with « périssable »', () => {
  const SAVED = { storageId: 'fridge', expiresAt: '2026-12-10' };

  it('unticked, the answer awaited (its storage emptied in the form), ticked again: the storage it had goes with it', () => {
    const keep = conservationKeeper(SAVED);
    expect(keep({ perishable: false }, SAVED)).toEqual({ perishable: false });
    // The answer emptied them: the values as saved now hold none.
    expect(keep({ perishable: true }, { storageId: null, expiresAt: null })).toEqual({ perishable: true, storageId: 'fridge', expiresAt: '2026-12-10' });
  });

  it('another field: that field alone', () => {
    expect(conservationKeeper(SAVED)({ note: 'Bio' }, SAVED)).toEqual({ note: 'Bio' });
    expect(conservationPatch({ note: 'Bio' }, SAVED)).toEqual({ note: 'Bio' });
  });
});
