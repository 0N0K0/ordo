import type { Prisma } from '../../generated/prisma/client';
import { modelDelegate } from '../core/delegate';
import { BY_POSITION } from '../core/ordering';

/**
 * Correspondences of a link with a board: the option of the board (or the issue type of its organization) paired with
 * each Ordo status, priority and type, by Ordo id. Several Ordo values may share one option.
 */
export interface LinkOptions {
  statusOptions: Record<string, string>;
  priorityOptions: Record<string, string>;
  typeOptions: Record<string, string>;
}

/** A kind of correspondence of a link. */
export type LinkOptionKind = keyof LinkOptions;

/**
 * Tables of each kind of correspondence: the model of its rows, the column and relation of its Ordo value in them, the
 * model of the Ordo list.
 */
const OPTION_TABLES = {
  statusOptions: { rows: 'githubStatusOption', column: 'statusId', relation: 'status', values: 'taskStatus' },
  priorityOptions: { rows: 'githubPriorityOption', column: 'priorityId', relation: 'priority', values: 'taskPriority' },
  typeOptions: { rows: 'githubTypeOption', column: 'typeId', relation: 'type', values: 'taskType' },
} as const satisfies Record<LinkOptionKind, { rows: string; column: string; relation: string; values: string }>;

/** Kinds of correspondences of a link, in the order they are written. */
const KINDS = Object.keys(OPTION_TABLES) as LinkOptionKind[];

/** Whether the Ordo value of a row is archived, read with the row. */
const ARCHIVED = { select: { archivedAt: true } } as const;

/**
 * Rows of the correspondences of a link, read with it (`include` or `select`), each in the order of its Ordo list
 * (`BY_POSITION`: position, then label), with whether its Ordo value is archived.
 */
export const LINK_OPTIONS = {
  statusOptions: { select: { statusId: true, optionId: true, status: ARCHIVED }, orderBy: BY_POSITION.map((status) => ({ status })) },
  priorityOptions: { select: { priorityId: true, optionId: true, priority: ARCHIVED }, orderBy: BY_POSITION.map((priority) => ({ priority })) },
  typeOptions: { select: { typeId: true, optionId: true, type: ARCHIVED }, orderBy: BY_POSITION.map((type) => ({ type })) },
} as const satisfies Prisma.GithubProjectLinkInclude;

/** A link read with the rows of its correspondences (`LINK_OPTIONS`). */
export type LinkOptionRows = Prisma.GithubProjectLinkGetPayload<{ select: typeof LINK_OPTIONS }>;

/** One row of a correspondence, whatever its kind. */
interface Pair {
  ordoId: string;
  optionId: string;
  archived: boolean;
}

/**
 * Rows of one correspondence of a link, whatever its kind, in their order.
 * @param {K} kind Kind of correspondence.
 * @param {LinkOptionRows[K]} rows Its rows.
 * @returns {Pair[]} Ordo value, option and whether the value is archived.
 */
function pairs<K extends LinkOptionKind>(kind: K, rows: LinkOptionRows[K]): Pair[] {
  const { column, relation } = OPTION_TABLES[kind];
  return (rows as readonly Record<string, unknown>[]).map((row) => ({
    ordoId: row[column] as string,
    optionId: row.optionId as string,
    archived: Boolean((row[relation] as { archivedAt: Date | null }).archivedAt),
  }));
}

/**
 * One correspondence of a link as a map, from its rows, in their order.
 * @param {K} kind Kind of correspondence.
 * @param {LinkOptionRows[K]} rows Its rows.
 * @returns {Record<string, string>} Option by Ordo id.
 */
export function optionMap<K extends LinkOptionKind>(kind: K, rows: LinkOptionRows[K]): Record<string, string> {
  return Object.fromEntries(pairs(kind, rows).map(({ ordoId, optionId }) => [ordoId, optionId]));
}

/**
 * Correspondences of a link as maps, from its rows.
 * @param {LinkOptionRows} link Link read with the rows of its correspondences.
 * @returns {LinkOptions} Correspondences.
 */
export const linkOptions = (link: LinkOptionRows): LinkOptions => ({
  statusOptions: optionMap('statusOptions', link.statusOptions),
  priorityOptions: optionMap('priorityOptions', link.priorityOptions),
  typeOptions: optionMap('typeOptions', link.typeOptions),
});

/**
 * Ordo value of each option of a correspondence, as a sync pulls it from GitHub: of the values sharing the option, the
 * first not archived in the order of the Ordo list; the first archived only when all of them are.
 * @param {Pair[]} rows Rows of the correspondence, in the order of the Ordo list.
 * @returns {Map<string, string>} Ordo id by option.
 */
const pulledBack = (rows: Pair[]): Map<string, string> =>
  new Map(
    [...rows.filter((row) => !row.archived), ...rows.filter((row) => row.archived)]
      .reverse()
      .map(({ ordoId, optionId }) => [optionId, ordoId]),
  );

/** What a sync translates statuses, priorities and types with, both ways. */
export interface OptionCorrespondences {
  statusOption: Record<string, string>;
  optionStatus: Map<string, string>;
  priorityOption: Record<string, string>;
  optionPriority: Map<string, string>;
  /** Type id → option (FIELD) or issue type (ISSUE_TYPE), and back. */
  typeOption: Record<string, string>;
  optionType: Map<string, string>;
}

/**
 * Correspondences of a link as a sync uses them: Ordo id → option, and option → Ordo id (`pulledBack`: the first value
 * not archived of those sharing an option); no type without a source of the type.
 * @param {LinkOptionRows & { typeSource: string | null }} link Link read with the rows of its correspondences.
 * @returns {OptionCorrespondences} Correspondences, both ways.
 */
export function optionCorrespondences(link: LinkOptionRows & { typeSource: string | null }): OptionCorrespondences {
  const types = link.typeSource ? pairs('typeOptions', link.typeOptions) : [];
  return {
    statusOption: optionMap('statusOptions', link.statusOptions),
    optionStatus: pulledBack(pairs('statusOptions', link.statusOptions)),
    priorityOption: optionMap('priorityOptions', link.priorityOptions),
    optionPriority: pulledBack(pairs('priorityOptions', link.priorityOptions)),
    typeOption: Object.fromEntries(types.map(({ ordoId, optionId }) => [ordoId, optionId])),
    optionType: pulledBack(types),
  };
}

/** The few methods of the rows of a correspondence `writeLinkOptions` uses. */
interface OptionRowsDelegate {
  deleteMany(args: { where: { linkId: string } }): Promise<unknown>;
  createMany(args: { data: Record<string, string>[] }): Promise<unknown>;
}

/** The method of an Ordo list `writeLinkOptions` uses. */
interface OrdoValuesDelegate {
  findMany(args: { where: { id: { in: string[] } }; select: { id: true } }): Promise<{ id: string }[]>;
}

/**
 * Replaces the rows of the correspondences given of a link (a kind left undefined stays as stored); an Ordo value that
 * does not exist in the workspace is left out. To run in the transaction of the write of the link.
 * @param {string} linkId Link.
 * @param {Partial<LinkOptions>} options Correspondences given.
 * @returns {Promise<void>}
 */
export async function writeLinkOptions(linkId: string, options: Partial<LinkOptions>): Promise<void> {
  for (const kind of KINDS) {
    const given = options[kind];
    if (!given) continue;
    const { rows, column, values } = OPTION_TABLES[kind];
    const entries = Object.entries(given);
    const known = entries.length
      ? new Set((await modelDelegate<OrdoValuesDelegate>(values).findMany({ where: { id: { in: entries.map(([ordoId]) => ordoId) } }, select: { id: true } })).map((row) => row.id))
      : new Set<string>();
    const kept = entries.filter(([ordoId]) => known.has(ordoId));
    const table = modelDelegate<OptionRowsDelegate>(rows);
    await table.deleteMany({ where: { linkId } });
    if (kept.length) await table.createMany({ data: kept.map(([ordoId, optionId]) => ({ linkId, [column]: ordoId, optionId })) });
  }
}
