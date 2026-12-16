/**
 * Prisma references of records to connect or set in a relation, each id once.
 * @param {Iterable<string>} ids Record ids (duplicates allowed).
 * @returns {{ id: string }[]} References.
 */
export function connectIds(ids: Iterable<string>): { id: string }[] {
  return [...new Set(ids)].map((id) => ({ id }));
}

/** Id of a related row, the only thing read of it (`include: { categories: ID_ONLY }`). */
export const ID_ONLY = { select: { id: true } } as const;

/**
 * Ids of related rows (read with `ID_ONLY`).
 * @param {readonly { id: string }[]} rows Rows.
 * @returns {string[]} Ids.
 */
export function idsOf(rows: readonly { id: string }[]): string[] {
  return rows.map((row) => row.id);
}

/**
 * Rows of a table of links created with the row that holds them, one per id given (each id once): `{ categories:
 * linkRows('categoryId', ids) }` on the creation of a task. The row gives them its key and its workspace.
 * @template {string} K
 * @param {K} key Column of the id linked (`categoryId`).
 * @param {Iterable<string>} ids Ids linked (duplicates allowed).
 * @returns {{ create: Record<K, string>[] }} Nested write.
 */
export function linkRows<K extends string>(key: K, ids: Iterable<string>) {
  return { create: [...new Set(ids)].map((id) => ({ [key]: id }) as Record<K, string>) };
}

/**
 * Links of a row replaced by those of some ids (each id once): its rows of the table of links deleted, then one
 * written per id (`{ categories: relinkRows('categoryId', ids) }` on a change of a task).
 * @template {string} K
 * @param {K} key Column of the id linked (`categoryId`).
 * @param {Iterable<string>} ids Ids linked (duplicates allowed).
 * @returns {{ deleteMany: object, create: Record<K, string>[] }} Nested write.
 */
export function relinkRows<K extends string>(key: K, ids: Iterable<string>) {
  return { deleteMany: {}, ...linkRows(key, ids) };
}

/**
 * Links of a row added and removed (bulk changes): the rows of the ids removed deleted, one written per id added (one
 * already there kept); an id both added and removed is removed.
 * @template {string} K
 * @param {K} key Column of the id linked (`categoryId`).
 * @param {readonly string[]} add Ids added.
 * @param {readonly string[]} remove Ids removed.
 * @returns {object} Nested write.
 */
export function changedLinkRows<K extends string>(key: K, add: readonly string[], remove: readonly string[]) {
  const added = [...new Set(add)].filter((id) => !remove.includes(id));
  return {
    ...(remove.length && { deleteMany: { [key]: { in: [...remove] } } as Record<K, { in: string[] }> }),
    ...(added.length && { createMany: { data: added.map((id) => ({ [key]: id }) as Record<K, string>), skipDuplicates: true } }),
  };
}

/**
 * Ids linked, read from rows of a table of links (selected by their column: `{ sprints: { select: { sprintId: true } } }`).
 * @template {string} K
 * @param {readonly Record<K, string>[] | undefined} rows Rows of links.
 * @param {K} key Column of the id linked (`sprintId`).
 * @returns {string[]} Ids.
 */
export function linkedIds<K extends string>(rows: readonly Record<K, string>[] | undefined, key: K): string[] {
  return (rows ?? []).map((row) => row[key]);
}

/** Contributor of a link (assignee, beneficiary, contributor of a project), the only thing read of it. */
export const CONTRIBUTOR_ID = { select: { contributorId: true } } as const;

/** Relation of a link (beneficiary, assignee of an event), the only thing read of it. */
export const RELATION_ID = { select: { relationId: true } } as const;

/**
 * Ids of the contributors of some links (read with `CONTRIBUTOR_ID`).
 * @param {readonly { contributorId: string }[]} links Links.
 * @returns {string[]} Ids.
 */
export function contributorIdsOf(links: readonly { contributorId: string }[]): string[] {
  return links.map((link) => link.contributorId);
}

/**
 * Ids of the relations of some links (read with `RELATION_ID`).
 * @param {readonly { relationId: string }[]} links Links.
 * @returns {string[]} Ids.
 */
export function relationIdsOf(links: readonly { relationId: string }[]): string[] {
  return links.map((link) => link.relationId);
}

/** Category of a link, the only thing read of it (`include: { categories: CATEGORY_ID }`). */
export const CATEGORY_ID = { select: { categoryId: true } } as const;

/**
 * Ids of the categories of some links (read with `CATEGORY_ID`).
 * @param {readonly { categoryId: string }[]} links Links.
 * @returns {string[]} Ids.
 */
export function categoryIdsOf(links: readonly { categoryId: string }[]): string[] {
  return linkedIds(links, 'categoryId');
}

/**
 * Two ids of a symmetric link (« relative à ») in the order it is stored: the smaller first, so a pair is kept once.
 * @param {string} a One id.
 * @param {string} b The other one.
 * @returns {[string, string]} Stored pair.
 */
export function orderedPair(a: string, b: string): [string, string] {
  // eslint-disable-next-line no-restricted-syntax -- orderedPair itself.
  return a < b ? [a, b] : [b, a];
}

/**
 * Whether a list of ids changes, in any order and each id once (the categories of a row, the rows it links to): what a
 * save of a relation writes again only then.
 * @param {readonly string[]} before Ids stored.
 * @param {readonly string[]} after Ids given.
 * @returns {boolean} Changed.
 */
export function idsChanged(before: readonly string[], after: readonly string[]): boolean {
  const was = new Set(before);
  const now = new Set(after);
  // eslint-disable-next-line no-restricted-syntax -- idsChanged itself.
  return was.size !== now.size || [...now].some((id) => !was.has(id));
}

/** Column of a person in a table of links: a contributor or a relation. */
export type PersonLinkKey = 'contributorId' | 'relationId';

/**
 * A row linked through a table of links of other rows: the name of the relation, the column of the row in the links,
 * and the row's id.
 */
export interface LinkedRow<F extends string> {
  /** Relation of the rows (`beneficiaryRelations`). */
  field: F;
  /** Column of the row in the links (`relationId`). */
  key: PersonLinkKey;
  /** Row linked. */
  id: string;
}

/** Links of one row replaced (`changedLinkRows` of each relation), and its time of last change kept (when it has one). */
export type LinkedRowWrite<F extends string, T extends string> = Record<T | F, object> & { updatedAt?: Date };

/** Reads and writes of the rows of a domain whose links are replaced, given by that domain. */
export interface LinkedRowStore<F extends string, T extends string> {
  /** Rows linked to the row replaced: their id, and their time of last change when they have one. */
  rows: (where: Record<F, { some: Record<string, string> }>) => Promise<{ id: string; updatedAt?: Date }[]>;
  /** Writes the links of one row. */
  write: (id: string, data: LinkedRowWrite<F, T>) => Promise<unknown>;
}

/**
 * Replaces, in the rows linked to a row, that row by another (a relation become a member: the rows it is a beneficiary
 * of get its contributor instead), one row after another: a link to the other one written, the one to the replaced one
 * deleted (a row linked to both keeps the other one once). A person replaced is no change of the row: its time of last change
 * (`updatedAt`, read with it) is written back as it was.
 * @param {LinkedRow<F>} from Row replaced, with the relation it is linked through.
 * @param {LinkedRow<T>} to Row given instead, with the relation it is linked through.
 * @param {LinkedRowStore<F, T>} store Reads and writes of the rows, by their domain.
 * @returns {Promise<void>}
 */
export async function replaceLinkedRow<F extends string, T extends string>(from: LinkedRow<F>, to: LinkedRow<T>, store: LinkedRowStore<F, T>): Promise<void> {
  const rows = await store.rows({ [from.field]: { some: { [from.key]: from.id } } } as Record<F, { some: Record<string, string> }>);
  const links = { [to.field]: changedLinkRows(to.key, [to.id], []), [from.field]: changedLinkRows(from.key, [], [from.id]) } as LinkedRowWrite<F, T>;
  for (const row of rows) await store.write(row.id, row.updatedAt ? { ...links, updatedAt: row.updatedAt } : links);
}
