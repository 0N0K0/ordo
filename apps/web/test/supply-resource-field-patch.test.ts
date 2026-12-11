import { describe, expect, it } from 'vitest';
import { githubLinkTouchedKeys } from '../src/features/github/lib/touched-keys';
import { mailAccountTouchedKeys, mailSearchTouchedKeys } from '../src/features/mail/lib/touched-keys';
import { listTouchedKeys } from '../src/features/lists/lib/touched-keys';
import { itemTouchedKeys, shoppingListTouchedKeys, orderTouchedKeys } from '../src/features/shopping/lib/touched-keys';
import { conservationKeeper, conservationPatch } from '../src/features/shopping/lib/conservation';
import { expectedDeliveriesKey, mailQueryKey, mailSearchResultsKey, listKey, allListsKey, shoppingDataKey, shoppingListsKey, shoppingOrdersKey, tasksQueryKey } from '../src/api/query-keys';

describe('queries a field of a supply or a resource reloads, its item written from the answer', () => {
  it('an item of a list: its note nothing; its date, the products (the date of its product); its label, the deliveries shown', () => {
    expect(itemTouchedKeys({ note: 'Bio' })).toEqual([]);
    expect(itemTouchedKeys({ label: 'Lait' })).toEqual([expectedDeliveriesKey]);
    expect(itemTouchedKeys({ expiresAt: '2026-12-12' })).toEqual([shoppingDataKey]);
    expect(itemTouchedKeys({ perishable: false, storageId: null })).toEqual([shoppingDataKey]);
  });

  it('a list: its label, the deliveries shown (the name of its orders); its tasks, the lists of each task', () => {
    expect(shoppingListTouchedKeys({ label: 'Marché' })).toEqual([expectedDeliveriesKey]);
    expect(shoppingListTouchedKeys({ taskIds: ['task'] })).toEqual([shoppingListsKey]);
  });

  it('an order or a delivery: every field, the deliveries shown; the items it takes, the lists and the orders; its store, the orders', () => {
    expect(orderTouchedKeys({ label: 'Colis 1' })).toEqual([expectedDeliveriesKey]);
    expect(orderTouchedKeys({ number: '4521' })).toEqual([expectedDeliveriesKey]);
    expect(orderTouchedKeys({ windowTo: '2026-12-12T18:00:00.000Z' })).toEqual([expectedDeliveriesKey]);
    expect(orderTouchedKeys({ itemIds: ['item'] })).toEqual([shoppingListsKey, shoppingOrdersKey, expectedDeliveriesKey]);
    expect(orderTouchedKeys({ storeId: 'store' })).toEqual([shoppingOrdersKey, expectedDeliveriesKey]);
  });

  it('a list: its note and portions nothing; its name, the lists and pages of lists (lines that contain it); its project, the lists of lists', () => {
    expect(listTouchedKeys({ note: null, portions: 4 })).toEqual([]);
    expect(listTouchedKeys({ label: 'Crêpes', note: null })).toEqual([allListsKey, listKey]);
    expect(listTouchedKeys({ projectId: 'project' })).toEqual([allListsKey]);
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
