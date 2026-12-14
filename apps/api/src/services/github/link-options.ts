import { prisma } from '../../db';
import type { Prisma } from '../../generated/prisma/client';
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
 * Rows of the correspondences of a link, read with it (`include` or `select`), each in the order of its Ordo list
 * (`BY_POSITION`: position, then label): the Ordo value of an option shared by several is the first of the list.
 */
export const LINK_OPTIONS = {
  statusOptions: { select: { statusId: true, optionId: true }, orderBy: BY_POSITION.map((status) => ({ status })) },
  priorityOptions: { select: { priorityId: true, optionId: true }, orderBy: BY_POSITION.map((priority) => ({ priority })) },
  typeOptions: { select: { typeId: true, optionId: true }, orderBy: BY_POSITION.map((type) => ({ type })) },
} as const satisfies Prisma.GithubProjectLinkInclude;

/** A link read with the rows of its correspondences (`LINK_OPTIONS`). */
export type LinkOptionRows = Prisma.GithubProjectLinkGetPayload<{ select: typeof LINK_OPTIONS }>;

/** Column of the Ordo value of the rows of each kind of correspondence. */
const ORDO_COLUMN = { statusOptions: 'statusId', priorityOptions: 'priorityId', typeOptions: 'typeId' } as const;

/**
 * One correspondence of a link as a map, from its rows, in their order.
 * @param {K} kind Kind of correspondence.
 * @param {LinkOptionRows[K]} rows Its rows.
 * @returns {Record<string, string>} Option by Ordo id.
 */
export function optionMap<K extends LinkOptionKind>(kind: K, rows: LinkOptionRows[K]): Record<string, string> {
  return Object.fromEntries((rows as readonly Record<string, string>[]).map((row) => [row[ORDO_COLUMN[kind]]!, row.optionId!]));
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
 * Ordo value of each option of a correspondence: the first of those sharing it, in the order of the map.
 * @param {Record<string, string>} options Option by Ordo id.
 * @returns {Map<string, string>} Ordo id by option.
 */
const reversed = (options: Record<string, string>): Map<string, string> =>
  new Map(
    Object.entries(options)
      .reverse()
      .map(([ordoId, optionId]) => [optionId, ordoId]),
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
 * Correspondences of a link as a sync uses them: Ordo id → option, and option → Ordo id (the first value of the list
 * of those sharing an option); no type without a source of the type.
 * @param {LinkOptionRows & { typeSource: string | null }} link Link read with the rows of its correspondences.
 * @returns {OptionCorrespondences} Correspondences, both ways.
 */
export function optionCorrespondences(link: LinkOptionRows & { typeSource: string | null }): OptionCorrespondences {
  const { statusOptions, priorityOptions, typeOptions } = linkOptions(link);
  const typeOption = link.typeSource ? typeOptions : {};
  return {
    statusOption: statusOptions,
    optionStatus: reversed(statusOptions),
    priorityOption: priorityOptions,
    optionPriority: reversed(priorityOptions),
    typeOption,
    optionType: reversed(typeOption),
  };
}

/**
 * Ordo ids of the entries of a correspondence that still exist, read by the reader of their list.
 * @param {Record<string, string>} options Option by Ordo id.
 * @param {(ids: string[]) => Promise<{ id: string }[]>} existing Reads those of some ids that exist.
 * @returns {Promise<[string, string][]>} Entries kept.
 */
async function kept(options: Record<string, string>, existing: (ids: string[]) => Promise<{ id: string }[]>): Promise<[string, string][]> {
  const entries = Object.entries(options);
  if (!entries.length) return [];
  const known = new Set((await existing(entries.map(([ordoId]) => ordoId))).map((row) => row.id));
  return entries.filter(([ordoId]) => known.has(ordoId));
}

/**
 * Replaces the rows of the correspondences given of a link (a kind left undefined stays as stored); an Ordo value that
 * no longer exists is left out. To run in the transaction of the write of the link.
 * @param {string} linkId Link.
 * @param {Partial<LinkOptions>} options Correspondences given.
 * @returns {Promise<void>}
 */
export async function writeLinkOptions(linkId: string, options: Partial<LinkOptions>): Promise<void> {
  if (options.statusOptions) {
    const entries = await kept(options.statusOptions, (ids) => prisma.taskStatus.findMany({ where: { id: { in: ids } }, select: { id: true } }));
    await prisma.githubStatusOption.deleteMany({ where: { linkId } });
    if (entries.length) await prisma.githubStatusOption.createMany({ data: entries.map(([statusId, optionId]) => ({ linkId, statusId, optionId })) });
  }
  if (options.priorityOptions) {
    const entries = await kept(options.priorityOptions, (ids) => prisma.taskPriority.findMany({ where: { id: { in: ids } }, select: { id: true } }));
    await prisma.githubPriorityOption.deleteMany({ where: { linkId } });
    if (entries.length) await prisma.githubPriorityOption.createMany({ data: entries.map(([priorityId, optionId]) => ({ linkId, priorityId, optionId })) });
  }
  if (options.typeOptions) {
    const entries = await kept(options.typeOptions, (ids) => prisma.taskType.findMany({ where: { id: { in: ids } }, select: { id: true } }));
    await prisma.githubTypeOption.deleteMany({ where: { linkId } });
    if (entries.length) await prisma.githubTypeOption.createMany({ data: entries.map(([typeId, optionId]) => ({ linkId, typeId, optionId })) });
  }
}
