import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addLine, realizeForecast, removeLine, updateEntry, updateLine } from '../src/services/treasury/treasury';
import { lockEntries } from '../src/services/treasury/treasury-locks';
import { moveEntriesIntoSplit } from '../src/services/treasury/treasury-moves';
import { importStatement } from '../src/services/treasury/treasury-import';
import { inTransaction } from '../src/db';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer, type CountedQuery } from './query-counter';

/**
 * A decimal as Prisma reads it (only its number is used).
 * @param {number} value Value.
 * @returns {{ toNumber: () => number }} Decimal.
 */
const decimal = (value: number) => ({ toNumber: () => value });

/**
 * A line of a split as stored, in amount, with what its services read of it.
 * @param {string} id Line id.
 * @param {number} value Signed amount.
 * @param {number} position Rank.
 * @param {Record<string, unknown>} [fields] Fields that differ. Optional. Default = none.
 * @returns {Record<string, unknown>} Line.
 */
const storedLine = (id: string, value: number, position: number, fields: Record<string, unknown> = {}) => ({
  id,
  position,
  label: null,
  mode: 'AMOUNT',
  value: decimal(value),
  memberId: 'me',
  relationId: null,
  loan: false,
  date: null,
  contextId: 'daily',
  projectId: null,
  counterpartyId: null,
  url: null,
  pointed: false,
  pointedOccurrences: [],
  realizedForecastId: null,
  realizedDate: null,
  realizedPart: 'WHOLE',
  realizedLineId: null,
  realizedExpected: null,
  realizedWithRest: false,
  categories: [{ categoryId: 'food' }],
  libraryDocuments: [],
  projectResources: [],
  links: [],
  linkedBy: [],
  linkedEntries: [],
  ...fields,
});

/**
 * An actual entry of money out as stored, split in lines.
 * @param {Record<string, unknown>[]} lines Its lines.
 * @param {Record<string, unknown>} [fields] Fields that differ. Optional. Default = none.
 * @returns {Record<string, unknown>} Entry.
 */
const storedEntry = (lines: Record<string, unknown>[], fields: Record<string, unknown> = {}) => ({
  id: 'entry',
  accountId: 'account',
  status: 'ACTUAL',
  date: new Date('2026-11-02T00:00:00Z'),
  valueDate: new Date('2026-11-02T00:00:00Z'),
  label: 'Courses',
  amount: decimal(-100),
  contextId: null,
  methodId: null,
  clientId: null,
  counterpartyId: null,
  projectId: null,
  note: null,
  url: null,
  pointed: false,
  pointedOccurrences: [],
  recurrence: null,
  exceptions: [],
  archivedAt: null,
  categories: [],
  libraryDocuments: [],
  projectResources: [],
  links: [],
  linkedBy: [],
  allocations: [],
  lines,
  realizations: [],
  lineRealizations: [],
  ...fields,
});

/**
 * Ten lines of −10 € each: the whole −100 € split; one of them with other fields.
 * @param {number} [changed] The line that differs. Optional. Default = none.
 * @param {Record<string, unknown>} [fields] Its fields that differ (its value: `value`, a number). Optional. Default = none.
 * @returns {Record<string, unknown>[]} Lines.
 */
const tenLines = (changed = -1, fields: Record<string, unknown> = {}) =>
  Array.from({ length: 10 }, (_, index) => {
    const { value = -10, ...others } = index === changed ? fields : {};
    return storedLine(`line-${index}`, value as number, index, others);
  });

const ROWS: Record<string, Record<string, unknown> | Record<string, unknown>[]> = {};

// The client of the services, read on each use: the fake one of the test, set below; the transactions started, told
// in the queries (« transaction »).
const fake = vi.hoisted(() => ({ client: {} as object, began: (): void => undefined, open: 0 }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: async (work: () => Promise<unknown>) => {
    fake.began();
    fake.open += 1;
    try {
      return await work();
    } finally {
      fake.open -= 1;
    }
  },
  inOpenTransaction: () => fake.open > 0,
  afterCommit: (job: () => void) => job(),
}));

vi.mock('../src/services/accounting/document-tracking', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/services/accounting/document-tracking')>()),
  syncPaymentStatus: async () => undefined,
}));

vi.mock('../src/services/core/delegate', () => ({
  modelDelegate: (model: string, client: object = fake.client) => Reflect.get(client, model),
}));

const rows = rowsAnswer(ROWS);
// The lock of an entry (`FOR UPDATE`) gives the entry stored, if any.
const counter = countingClient((model, operation, args) =>
  model === '$raw' ? (Array.isArray(ROWS.treasuryEntry) ? ROWS.treasuryEntry : [ROWS.treasuryEntry]).map((entry) => ({ id: entry.id })) : rows(model, operation, args),
);
fake.client = counter.client;
fake.began = () => counter.queries.push({ model: 'transaction', operation: 'begin', args: null });

/** The transaction, the lock of the entry, then its read: what every save of a line starts with. */
const LOCKED = ['transaction.begin', '$raw.$queryRaw', 'treasuryEntry.findUnique'];

/**
 * Runs a save in a personal workspace: the queries it sends (« model.operation ») and the writes of lines.
 * @param {() => Promise<unknown>} save Save.
 * @returns {Promise<{ queries: string[], writes: CountedQuery[] }>} Queries, and the writes of lines.
 */
async function saveOf(save: () => Promise<unknown>): Promise<{ queries: string[]; writes: CountedQuery[] }> {
  counter.reset();
  await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, save);
  return {
    queries: counter.queries.map((query) => `${query.model}.${query.operation}`),
    writes: counter.queries.filter((query) => query.model === 'treasuryEntryLine' && /^(create|update|delete)/.test(query.operation)),
  };
}

/**
 * Fields a write of a line sets.
 * @param {CountedQuery} write Write.
 * @returns {string[]} Fields.
 */
const writtenFields = (write: CountedQuery | undefined): string[] => Object.keys((write?.args as { data?: object } | undefined)?.data ?? {});

/**
 * What a save refused tells: its message and the message of each field (none: not refused).
 * @param {() => Promise<unknown>} save Save.
 * @returns {Promise<string>} Message, and the fields refused as JSON.
 */
async function refusal(save: () => Promise<unknown>): Promise<string> {
  try {
    await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, save);
    return '';
  } catch (error) {
    return `${(error as Error).message} ${JSON.stringify((error as { extensions?: unknown }).extensions ?? {})}`;
  }
}

describe('a line saved alone: the queries it sends, what it writes, the rules of its split', () => {
  beforeEach(() => {
    for (const key of Object.keys(ROWS)) delete ROWS[key];
    ROWS.treasuryEntry = storedEntry(tenLines());
    ROWS.category = [
      { id: 'food', archivedAt: null, forTreasury: true },
      { id: 'gifts', archivedAt: null, forTreasury: true },
      { id: 'old', archivedAt: new Date('2026-10-01T00:00:00Z'), forTreasury: true },
    ];
    ROWS.treasuryContext = [{ id: 'daily', scheduleType: { archivedAt: null } }, { id: 'holidays', scheduleType: { archivedAt: null } }];
  });

  it('its label, in a split of 10 lines: the entry read once, that line written alone, its label only', async () => {
    const { queries, writes } = await saveOf(() => updateLine('line-3', { label: 'Pain' }));
    expect(queries).toEqual([...LOCKED, 'treasuryEntryLine.update']);
    expect((writes[0].args as { where: unknown }).where).toEqual({ id: 'line-3' });
    expect(writtenFields(writes[0])).toEqual(['label']);
  });

  it('the same value again: nothing written', async () => {
    const { queries } = await saveOf(() => updateLine('line-3', { contextId: 'daily', categoryIds: ['food'] }));
    expect(queries).toEqual(LOCKED);
  });

  it('a new category or context: that value only read, then written; one the entry holds already: not read', async () => {
    const categories = await saveOf(() => updateLine('line-3', { categoryIds: ['food', 'gifts'] }));
    expect(categories.queries).toEqual([...LOCKED, 'category.findMany', 'treasuryEntryLine.update']);
    expect((counter.queries[3].args as { where: unknown }).where).toEqual({ id: { in: ['gifts'] } });
    expect(writtenFields(categories.writes[0])).toEqual(['categories']);
    const context = await saveOf(() => updateLine('line-3', { contextId: 'holidays' }));
    expect(context.queries).toEqual([...LOCKED, 'treasuryContext.findMany', 'treasuryEntryLine.update']);
    ROWS.treasuryEntry = storedEntry(tenLines(9, { contextId: 'holidays' }));
    expect((await saveOf(() => updateLine('line-3', { contextId: 'holidays' }))).queries).toEqual([...LOCKED, 'treasuryEntryLine.update']);
  });

  it('each rule of a line, checked as the whole line: refused', async () => {
    expect(await refusal(() => updateLine('line-3', { relationId: 'granny' }))).toContain('Un membre ou une relation, pas les deux.');
    expect(await refusal(() => updateLine('line-3', { loan: true }))).toContain('Un prêt se fait avec une relation.');
    expect(await refusal(() => updateLine('line-3', { categoryIds: ['old'] }))).toContain('lines.3.categoryIds');
    expect(await refusal(() => updateLine('line-3', { memberId: 'nobody' }))).toContain('Membre introuvable');
    expect(await refusal(() => updateLine('line-3', { linkedLineIds: ['line-3'] }))).toContain('Une ligne ne se lie pas à elle-même.');
    expect(await refusal(() => updateLine('line-3', { linkedEntryIds: ['entry'] }))).toContain('Une ligne ne se lie pas à son propre mouvement');
  });

  it('a category archived the entry holds already: kept valid', async () => {
    ROWS.treasuryEntry = storedEntry(tenLines(9, { categories: [{ categoryId: 'old' }] }));
    await expect(saveOf(() => updateLine('line-3', { categoryIds: ['old'] }))).resolves.toBeTruthy();
  });

  it('an archived entry, or a line not found: refused', async () => {
    ROWS.treasuryEntry = storedEntry(tenLines(), { archivedAt: new Date('2026-11-01T00:00:00Z') });
    expect(await refusal(() => updateLine('line-3', { label: 'Pain' }))).toContain('archivé');
    expect(await refusal(() => removeLine('line-3'))).toContain('archivé');
    ROWS.treasuryEntry = [];
    expect(await refusal(() => updateLine('line-3', { label: 'Pain' }))).toContain('Ligne introuvable');
    expect(await refusal(() => addLine('entry', { label: null, mode: 'AMOUNT', value: -5, memberId: null, contextId: null }))).toContain('Mouvement introuvable');
  });

  it('its value past the amount of the entry, or further past it: saved, that line alone', async () => {
    const { queries } = await saveOf(() => updateLine('line-3', { value: -11 }));
    expect(queries).toEqual([...LOCKED, 'treasuryEntryLine.update']);
    ROWS.treasuryEntry = storedEntry(tenLines(9, { value: -30 }));
    await expect(saveOf(() => updateLine('line-3', { label: 'Pain' }))).resolves.toBeTruthy();
    await expect(saveOf(() => updateLine('line-9', { value: -35 }))).resolves.toBeTruthy();
  });

  it('a line added: created after the others, alone, even when it takes the split past the amount', async () => {
    const past = await saveOf(() => addLine('entry', { label: null, mode: 'AMOUNT', value: -5, memberId: null, contextId: null }));
    expect(past.queries).toEqual([...LOCKED, 'treasuryEntryLine.create']);
    ROWS.treasuryEntry = storedEntry(tenLines().filter((line) => line.id !== 'line-9'));
    const { queries, writes } = await saveOf(() => addLine('entry', { id: 'ignored', label: 'Pain', mode: 'AMOUNT', value: -5, memberId: null, contextId: null }));
    expect(queries).toEqual([...LOCKED, 'treasuryEntryLine.create']);
    expect((writes[0].args as { data: { position: number; entryId: string } }).data).toMatchObject({ entryId: 'entry', position: 9, label: 'Pain' });
  });

  it('a line of 0 added to a split fully split: saved at 0, then its value changed', async () => {
    // −100 € = 10 lines of −10 €: nothing left to split.
    const added = await saveOf(() => addLine('entry', { label: null, mode: 'AMOUNT', value: 0, memberId: null, contextId: null }));
    expect(added.queries).toEqual([...LOCKED, 'treasuryEntryLine.create']);
    expect(Number((added.writes[0].args as { data: { value: unknown } }).data.value)).toBe(0);
    ROWS.treasuryEntry = storedEntry([...tenLines(), storedLine('zero', 0, 10)]);
    const filled = await saveOf(() => updateLine('zero', { value: -4 }));
    expect(filled.queries).toEqual([...LOCKED, 'treasuryEntryLine.update']);
    // Back to 0: saved too.
    await expect(saveOf(() => updateLine('line-3', { value: 0 }))).resolves.toBeTruthy();
  });

  it('a line removed: deleted alone, even when the lines left go past the amount', async () => {
    const { queries } = await saveOf(() => removeLine('line-3'));
    expect(queries).toEqual([...LOCKED, 'treasuryEntryLine.delete']);
    // −100 € = −120 € + 20 €: without the 20 €, the split goes past it.
    ROWS.treasuryEntry = storedEntry([storedLine('big', -120, 0), storedLine('back', 20, 1)]);
    expect((await saveOf(() => removeLine('back'))).queries).toEqual([...LOCKED, 'treasuryEntryLine.delete']);
  });

  it('a link to another line of the entry: one write, from that line (the link is one row, seen from both lines)', async () => {
    const { writes } = await saveOf(() => updateLine('line-3', { linkedLineIds: ['line-4'] }));
    expect(writes).toHaveLength(1);
    expect((writes[0].args as { data: unknown }).data).toEqual({ links: { createMany: { data: [{ toId: 'line-4' }], skipDuplicates: true } } });
    // Linked from the other side already: unchanged, nothing written; unlinked, one write from it.
    ROWS.treasuryEntry = storedEntry(tenLines(3, { linkedBy: [{ fromId: 'line-4' }] }));
    expect((await saveOf(() => updateLine('line-3', { linkedLineIds: ['line-4'] }))).writes).toHaveLength(0);
    const unlinked = await saveOf(() => updateLine('line-3', { linkedLineIds: [] }));
    // Removed the way it is stored (from the other line): disconnected there only.
    expect((unlinked.writes[0].args as { data: unknown }).data).toEqual({ linkedBy: { deleteMany: { fromId: { in: ['line-4'] } } } });
  });

  it('two changes of links one after the other, the second from a list not yet refreshed: what the first removed stays removed, nothing linked twice', async () => {
    // A–B stored from B (B → A); X removes it from A.
    ROWS.treasuryEntry = storedEntry(tenLines(3, { linkedBy: [{ fromId: 'line-4' }] }));
    const removal = await saveOf(() => updateLine('line-3', {}, { linkedLineIds: { added: [], removed: ['line-4'] } }));
    expect((removal.writes[0].args as { data: unknown }).data).toEqual({ linkedBy: { deleteMany: { fromId: { in: ['line-4'] } } } });
    // Y, from B as shown before (still linked to A), adds a link to C: only C connected, A not linked again.
    ROWS.treasuryEntry = storedEntry(tenLines());
    const addition = await saveOf(() => updateLine('line-4', {}, { linkedLineIds: { added: ['line-5'], removed: [] } }));
    expect(addition.writes.map((write) => (write.args as { data: unknown }).data)).toEqual([{ links: { createMany: { data: [{ toId: 'line-5' }], skipDuplicates: true } } }]);
    // A link stored the other way already: never connected again from this side.
    ROWS.treasuryEntry = storedEntry(tenLines(3, { linkedBy: [{ fromId: 'line-4' }] }));
    expect((await saveOf(() => updateLine('line-3', {}, { linkedLineIds: { added: ['line-4'], removed: [] } }))).writes).toHaveLength(0);
  });

  it('a line not in the entry locked: « Ligne introuvable »', async () => {
    expect(await refusal(() => updateLine('missing', { label: 'Pain' }))).toContain('Ligne introuvable');
  });

  it('a line pointed: unpointed when its amount or day changes, not for its label; its occurrence realized kept', async () => {
    ROWS.treasuryEntry = storedEntry(tenLines(3, { pointed: true, realizedForecastId: 'rent', realizedDate: new Date('2026-11-01T00:00:00Z') }));
    expect(writtenFields((await saveOf(() => updateLine('line-3', { label: 'Pain' }))).writes[0])).toEqual(['label']);
    expect(writtenFields((await saveOf(() => updateLine('line-3', { value: -5 }))).writes[0])).toEqual(['value', 'pointed']);
    expect(writtenFields((await saveOf(() => updateLine('line-3', { date: '2026-10-30' }))).writes[0])).toEqual(['date', 'pointed']);
  });

  it('a whole split sent with its entry: only the line that differs written', async () => {
    const lines = tenLines().map((line, index) => ({
      id: line.id as string,
      label: index === 3 ? 'Pain' : null,
      mode: 'AMOUNT' as const,
      value: -10,
      memberId: 'me',
      contextId: 'daily',
      categoryIds: ['food'],
    }));
    const { writes } = await saveOf(() => updateEntry('entry', { lines }));
    expect(writes).toHaveLength(1);
    expect(writtenFields(writes[0])).toEqual(['label']);
  });

  it('a whole split sent with its entry: a link between two of its lines kept once, written again only when one side changes', async () => {
    ROWS.treasuryEntry = storedEntry([storedLine('a', -50, 0, { links: [{ toId: 'b' }] }), storedLine('b', -50, 1, { linkedBy: [{ fromId: 'a' }] })]);
    const sent = (id: string, linkedLineIds: string[], label: string | null = null) => ({ id, label, mode: 'AMOUNT' as const, value: -50, memberId: 'me', contextId: 'daily', categoryIds: ['food'], linkedLineIds });
    expect((await saveOf(() => updateEntry('entry', { lines: [sent('a', ['b']), sent('b', ['a'], 'Pain')] }))).writes.map(writtenFields)).toEqual([['label']]);
    // Unlinked on both sides: one disconnection, the way it is stored; given on one side only: kept, nothing written.
    const unlinked = await saveOf(() => updateEntry('entry', { lines: [sent('a', []), sent('b', [])] }));
    expect(unlinked.writes.map((write) => (write.args as { data: unknown }).data)).toEqual([{ links: { deleteMany: { toId: { in: ['b'] } } } }]);
    expect((await saveOf(() => updateEntry('entry', { lines: [sent('a', []), sent('b', ['a'])] }))).writes).toHaveLength(0);
    // Linked again from the other side: connected once (never both ways).
    ROWS.treasuryEntry = storedEntry([storedLine('a', -50, 0), storedLine('b', -50, 1)]);
    const linked = await saveOf(() => updateEntry('entry', { lines: [sent('a', ['b']), sent('b', ['a'])] }));
    expect(linked.writes.map((write) => (write.args as { data: unknown }).data)).toEqual([{ links: { create: [{ toId: 'b' }] } }]);
  });
  it('each save in one transaction, its entry locked first (FOR NO KEY UPDATE, in its workspace), then read; a change of the entry too', async () => {
    for (const save of [() => updateLine('line-3', { label: 'Pain' }), () => removeLine('line-3'), () => updateEntry('entry', { label: 'Marché' })]) {
      const { queries } = await saveOf(save);
      expect(queries.slice(0, 3)).toEqual(LOCKED);
      const sql = (counter.queries[1].args as string[]).join('?');
      expect(sql).toContain('FOR NO KEY UPDATE');
      expect(sql).not.toMatch(/FOR UPDATE/);
      expect(sql).toContain('"workspaceId"');
    }
    ROWS.treasuryEntry = storedEntry(tenLines().filter((line) => line.id !== 'line-9'));
    expect((await saveOf(() => addLine('entry', { label: null, mode: 'AMOUNT', value: -5, memberId: null, contextId: null }))).queries.slice(0, 3)).toEqual(LOCKED);
  });

  it('its documents and links by what is added and removed: applied to the line as stored, the others kept', async () => {
    ROWS.treasuryEntry = storedEntry(tenLines(3, { libraryDocuments: [{ id: 'invoice' }], linkedBy: [{ fromId: 'line-4' }] }));
    const counting = countingClient((model, operation, args) => (model === 'libraryDocument' && operation === 'count' ? 1 : model === '$raw' ? [{ id: 'entry' }] : rows(model, operation, args)));
    fake.client = counting.client;
    try {
      await runInWorkspace({ id: 'workspace', kind: 'PERSO' }, () => updateLine('line-3', {}, { libraryDocumentIds: { added: ['receipt'], removed: [] } }));
      const write = counting.queries.find((query) => query.model === 'treasuryEntryLine' && query.operation === 'update');
      // The document of an earlier change kept (never overwritten by a list not yet refreshed).
      expect((write?.args as { data: unknown }).data).toEqual({ libraryDocuments: { set: [{ id: 'invoice' }, { id: 'receipt' }] } });
    } finally {
      fake.client = counter.client;
    }
    // A link given from the other line, not removed: kept, nothing written.
    expect((await saveOf(() => updateLine('line-3', {}, { linkedLineIds: { added: [], removed: [] } }))).writes).toHaveLength(0);
    const unlinked = await saveOf(() => updateLine('line-3', {}, { linkedLineIds: { added: [], removed: ['line-4'] } }));
    expect((unlinked.writes[0].args as { data: unknown }).data).toEqual({ linkedBy: { deleteMany: { fromId: { in: ['line-4'] } } } });
  });

  it('an entry linked to a line: read again (it may be deleted meanwhile), « Mouvement lié introuvable » when gone', async () => {
    ROWS.treasuryEntry = storedEntry(tenLines(3, { linkedEntries: [{ entryId: 'other-entry' }] }));
    expect(await refusal(() => updateLine('line-3', { label: 'Pain' }))).toContain('Mouvement lié introuvable');
  });

  it('a line of another entry linked: read again (it may be deleted meanwhile), « Ligne liée introuvable » when gone', async () => {
    ROWS.treasuryEntry = storedEntry(tenLines(3, { links: [{ toId: 'elsewhere' }] }));
    expect(await refusal(() => updateLine('line-3', { label: 'Pain' }))).toContain('Ligne liée introuvable');
  });
  it('several entries locked at once, each once, in the order of their ids (no deadlock between two saves)', async () => {
    await saveOf(() => inTransaction(() => lockEntries(['b', 'a', null, 'a'])));
    const [, lock] = counter.queries;
    expect((lock.args as string[]).join('?')).toMatch(/ORDER BY "id" FOR NO KEY UPDATE/);
    expect(counter.queries).toHaveLength(2);
    // Outside a transaction: refused (the lock would be released at once).
    expect(await refusal(() => lockEntries(['a']))).toContain('hors transaction');
  });

  it('two ways stored for one link between two lines (old data): both disconnected when it is removed', async () => {
    ROWS.treasuryEntry = storedEntry([storedLine('a', -50, 0, { links: [{ toId: 'b' }], linkedBy: [{ fromId: 'b' }] }), storedLine('b', -50, 1, { links: [{ toId: 'a' }], linkedBy: [{ fromId: 'a' }] })]);
    const sent = (id: string) => ({ id, label: null, mode: 'AMOUNT' as const, value: -50, memberId: 'me', contextId: 'daily', categoryIds: ['food'], linkedLineIds: [] });
    const whole = await saveOf(() => updateEntry('entry', { lines: [sent('a'), sent('b')] }));
    expect(whole.writes.map((write) => [(write.args as { where: { id: string } }).where.id, (write.args as { data: unknown }).data])).toEqual([
      ['a', { links: { deleteMany: { toId: { in: ['b'] } } } }],
      ['b', { links: { deleteMany: { toId: { in: ['a'] } } } }],
    ]);
    const alone = await saveOf(() => updateLine('a', {}, { linkedLineIds: { added: [], removed: ['b'] } }));
    expect((alone.writes[0].args as { data: unknown }).data).toEqual({ links: { deleteMany: { toId: { in: ['b'] } } }, linkedBy: { deleteMany: { fromId: { in: ['b'] } } } });
  });

  it('a realization into an entry, and entries put into a split: the forecast, the target and the entries moved locked first, together', async () => {
    counter.reset();
    await refusal(() => realizeForecast('entry', '2026-11-02', { date: '2026-11-02', amount: -100 }, 'target'));
    expect(counter.queries.map((query) => `${query.model}.${query.operation}`).slice(0, 2)).toEqual(['transaction.begin', '$raw.$queryRaw']);
    expect(counter.queries[1].values).toContainEqual(['entry', 'target']);
    counter.reset();
    await refusal(() => moveEntriesIntoSplit({ entryIds: ['moved'], targetId: 'target' }));
    expect(counter.queries[1].values).toContainEqual(['target', 'moved']);
  });
  it('a statement imported: all its forecasts locked once, together, before any is realized', async () => {
    ROWS.treasuryAccount = { id: 'account', archivedAt: null };
    counter.reset();
    const row = (forecastId: string | null) => ({ date: '2026-11-02', label: 'CB', amount: -10, forecastId, occurrence: null });
    await refusal(() => importStatement({ accountId: 'account', mapping: null, rows: [row('f2'), row(null), row('f1')] }));
    const locks = counter.queries.filter((query) => query.model === '$raw');
    expect(locks[0].values).toContainEqual(['f2', 'f1']);
  });
});
