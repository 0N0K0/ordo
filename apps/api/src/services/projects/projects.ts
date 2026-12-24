import { refuseDraftsMovedUnderGithub } from '../github/links';
import { ancestorsOf, dateSchema, descriptionSchema, mapById, MAX_PROJECT_DEPTH, optionalColorSchema, parseOptionalDay, projectLabelSchema, subtreeOf, TREE_LOOP_MESSAGE } from '@ordo/shared';
import { deletingFilterValues } from '../workspaces/saved-filters';
import { z } from 'zod';
import { prisma } from '../../db';
import { usableCategoryIds } from '../categories/usable';
import type { Prisma, Project } from '../../generated/prisma/client';
import { fieldError, notFound, parseField, parseInput, rethrowUnique } from '../../graphql/errors';
import { assertLabelFree } from '../core/labels';
import { assertActive, refuseArchived, isArchivedAs, cascadeArchive, type CascadeRows, findActive, archivedRows, type ArchiveWrites } from '../core/archive';
import { deleteOrphanIcons, resolveIconUpdate, storeIcon } from '../core/icons';
import { BY_POSITION, moveInOrder, nextPositionIn } from '../core/ordering';
import { findOrNotFound } from '../core/lookup';
import { assertDateRange } from '../core/date-range';
import { categoryIdsOf, linkRows, relinkRows } from '../core/relations';
import { releaseProjectTasks } from '../tasks/tasks';
import { projectTimeGoneWhere, releaseProjectTime } from '../tasks/time-entries';
import { automated } from '../tasks/task-automation-engine';

/** Minimal project shape used to reason about the tree. */
interface TreeProject {
  id: string;
  parentId: string | null;
  clientId: string | null;
  archivedAt: Date | null;
  archivedByCascade: boolean;
  iconId: string | null;
}

/** In-memory view of every project (a single user's data stays small). */
class ProjectTree {
  readonly byId: Map<string, TreeProject>;
  private readonly childrenOf = new Map<string | null, TreeProject[]>();

  /**
   * @param {TreeProject[]} projects Every project.
   */
  constructor(projects: TreeProject[]) {
    this.byId = mapById(projects);
    for (const project of projects) {
      const siblings = this.childrenOf.get(project.parentId) ?? [];
      siblings.push(project);
      this.childrenOf.set(project.parentId, siblings);
    }
  }

  /**
   * Loads the tree from the database.
   * @returns {Promise<ProjectTree>} Tree.
   */
  static async load(): Promise<ProjectTree> {
    return new ProjectTree(
      await prisma.project.findMany({
        select: { id: true, parentId: true, clientId: true, archivedAt: true, archivedByCascade: true, iconId: true },
      }),
    );
  }

  /**
   * Ancestors of a project, closest first.
   * @param {string} id Project id.
   * @returns {TreeProject[]} Ancestors.
   */
  ancestors(id: string): TreeProject[] {
    return ancestorsOf(this.byId, id);
  }

  /**
   * Level of a project: 1 for a root project.
   * @param {string} id Project id.
   * @returns {number} Depth.
   */
  depth(id: string): number {
    return this.ancestors(id).length + 1;
  }

  /**
   * Every descendant of a project.
   * @param {string} id Project id.
   * @returns {TreeProject[]} Descendants.
   */
  descendants(id: string): TreeProject[] {
    return [...subtreeOf([...this.byId.values()], id, false)].map((descendant) => this.byId.get(descendant)!);
  }

  /**
   * Number of levels of the sub-tree rooted at a project (1 without children).
   * @param {string} id Project id.
   * @returns {number} Height.
   */
  height(id: string): number {
    const children = this.childrenOf.get(id) ?? [];
    return 1 + Math.max(0, ...children.map((child) => this.height(child.id)));
  }
}

/**
 * Loads a project or throws NOT_FOUND.
 * @param {string} id Project id.
 * @returns {Promise<Project>} Project.
 */
function findProject(id: string): Promise<Project> {
  return findOrNotFound(prisma.project, id, 'Projet');
}

/**
 * Checks that a project can be attached to the given client.
 * @param {string | null} clientId Target client, or null for "no client".
 * @returns {Promise<void>}
 */
async function assertAttachableClient(clientId: string | null): Promise<void> {
  if (!clientId) return;
  await assertActive(prisma.client, clientId, 'Client', { field: 'clientId' });
}

/**
 * Checks that a project (or a new one) can be placed under a parent, and returns the inherited client.
 * @param {ProjectTree} tree Project tree.
 * @param {string} parentId Target parent.
 * @param {string | null} movedId Moved project, or null for a new project.
 * @returns {string | null} Client of the parent.
 */
function assertParent(tree: ProjectTree, parentId: string, movedId: string | null): string | null {
  const parent = tree.byId.get(parentId);
  if (!parent) throw notFound('Projet parent');
  refuseArchived(parent, 'parentId');
  if (movedId && (parentId === movedId || tree.ancestors(parentId).some((ancestor) => ancestor.id === movedId))) {
    throw fieldError('parentId', TREE_LOOP_MESSAGE);
  }
  const height = movedId ? tree.height(movedId) : 1;
  if (tree.depth(parentId) + height > MAX_PROJECT_DEPTH) {
    throw fieldError('parentId', `Les projets sont limités à ${MAX_PROJECT_DEPTH} niveaux.`);
  }
  return parent.clientId;
}

/**
 * Checks that every category exists, and that one newly given is neither archived nor unusable for the projects (those
 * the project already has stay valid).
 * @param {string[]} categoryIds Category ids.
 * @param {string | null} [projectId] Project updated: its current categories are kept. Optional.
 * @returns {Promise<void>}
 */
async function assertCategories(categoryIds: string[], projectId: string | null = null): Promise<void> {
  const keep = projectId ? categoryIdsOf(await prisma.projectCategory.findMany({ where: { projectId }, select: { categoryId: true } })) : [];
  await usableCategoryIds('PROJECTS', categoryIds, { keep, field: 'categoryIds' });
}

/**
 * Siblings filter: same parent, or same client for root projects.
 * @param {string | null} parentId Parent project.
 * @param {string | null} clientId Client (used for root projects only).
 * @returns {Prisma.ProjectWhereInput} Where clause.
 */
function siblingsWhere(parentId: string | null, clientId: string | null): Prisma.ProjectWhereInput {
  return parentId ? { parentId } : { parentId: null, clientId };
}

/** Refusal of a project label already taken among its siblings (archived ones included). */
export const PROJECT_TAKEN = 'Un projet porte déjà ce libellé.';

/**
 * Refuses a label taken among the siblings a project would have (`siblingsWhere`, archived ones included); the base
 * refuses one written at the same time (`rethrowUnique`, same message).
 * @param {string} label Label.
 * @param {string | null} parentId Parent project.
 * @param {string | null} clientId Client (root projects only).
 * @param {string} [exceptId] Project itself. Optional.
 * @returns {Promise<void>}
 */
const assertProjectLabelFree = (label: string, parentId: string | null, clientId: string | null, exceptId?: string): Promise<void> =>
  assertLabelFree('project', label, { message: PROJECT_TAKEN, exceptId, where: siblingsWhere(parentId, clientId) });

interface ProjectDetailsInput {
  description?: string | null;
  statusId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  color?: string | null;
}

const detailsSchema = z.object({
  description: descriptionSchema.optional(),
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional(),
  color: optionalColorSchema.optional(),
});

/**
 * Validates the optional details of a project (undefined: unchanged, null: cleared).
 * @param {ProjectDetailsInput} input Raw details.
 * @param {{ startDate: Date | null, endDate: Date | null, statusId: string | null }} [current] Current dates (to check the range) and status (kept even if archived) on update. Optional.
 * @returns {Promise<object>} Prisma data for the details.
 */
async function parseDetails(input: ProjectDetailsInput, current?: { startDate: Date | null; endDate: Date | null; statusId: string | null }) {
  const details = parseInput(detailsSchema, {
    description: input.description,
    startDate: input.startDate,
    endDate: input.endDate,
    color: input.color,
  });

  assertDateRange(details, current);

  await assertActive(prisma.projectStatus, input.statusId, 'Statut', { keep: current?.statusId, field: 'statusId' });

  return {
    description: details.description,
    color: details.color,
    statusId: input.statusId,
    startDate: parseOptionalDay(details.startDate),
    endDate: parseOptionalDay(details.endDate),
  };
}

/**
 * Creates a project at the end of its sibling list. A sub-project inherits the client of its parent.
 * @param {object} input Project input.
 * @param {string} input.label Label.
 * @param {string | null} [input.clientId] Client of a root project. Optional.
 * @param {string | null} [input.parentId] Parent project. Optional.
 * @param {string[] | null} [input.categoryIds] Categories. Optional.
 * @param {File | null} [input.icon] Icon file. Optional.
 * @returns {Promise<Project>} Created project.
 */
export async function createProject(
  input: ProjectDetailsInput & {
    label: string;
    clientId?: string | null;
    parentId?: string | null;
    categoryIds?: string[] | null;
    icon?: File | null;
  },
): Promise<Project> {
  const { label } = parseInput(z.object({ label: projectLabelSchema }), input);
  const parentId = input.parentId ?? null;
  const clientId = parentId ? assertParent(await ProjectTree.load(), parentId, null) : (input.clientId ?? null);
  if (!parentId) await assertAttachableClient(clientId);
  const categoryIds = input.categoryIds ?? [];
  await assertCategories(categoryIds);
  const details = await parseDetails(input);
  await assertProjectLabelFree(label, parentId, clientId);
  const iconId = input.icon ? await storeIcon(input.icon) : null;

  return prisma.project.create({
    data: {
      ...details,
      label,
      clientId,
      parentId,
      iconId,
      position: await nextPositionIn('project', siblingsWhere(parentId, clientId)),
      categories: linkRows('categoryId', categoryIds),
    },
  }).catch((error: unknown) => rethrowUnique(error, PROJECT_TAKEN));
}

/**
 * Places a project (and its sub-tree) under a new parent or client, at an index among its new siblings, with its label
 * (refused when one of them has it: `PROJECT_TAKEN`).
 * @param {ProjectTree} tree Project tree.
 * @param {Project} project Moved project.
 * @param {string | null} parentId New parent.
 * @param {string | null} clientId New client (ignored when a parent is given).
 * @param {number} index Target index among the active siblings.
 * @param {string} [label] Its label there (renamed while moved). Optional. Default = its label.
 * @returns {Promise<void>}
 */
async function placeProject(tree: ProjectTree, project: Project, parentId: string | null, clientId: string | null, index: number, label = project.label): Promise<void> {
  const targetClientId = parentId ? assertParent(tree, parentId, project.id) : clientId;
  if (!parentId && targetClientId !== project.clientId) await assertAttachableClient(targetClientId);
  await assertProjectLabelFree(label, parentId, targetClientId, project.id);

  const siblings = await prisma.project.findMany({
    where: { ...siblingsWhere(parentId, targetClientId), archivedAt: null },
    orderBy: BY_POSITION,
    select: { id: true },
  });
  const order = moveInOrder(
    siblings.map((sibling) => sibling.id),
    project.id,
    index,
  );
  const descendantIds = tree.descendants(project.id).map((descendant) => descendant.id);
  // A board mirrors every task of its tree: no draft moved into it.
  if (parentId !== project.parentId) await refuseDraftsMovedUnderGithub(parentId, [project.id, ...descendantIds]);

  await prisma
    .$transaction([
      ...order.map((id, position) =>
        prisma.project.update({
          where: { id },
          data: id === project.id ? { position, parentId, clientId: targetClientId, label, archivedByCascade: false } : { position },
        }),
      ),
      // Sub-projects follow the client of their root.
      prisma.project.updateMany({ where: { id: { in: descendantIds } }, data: { clientId: targetClientId } }),
    ])
    .catch((error: unknown) => rethrowUnique(error, PROJECT_TAKEN));
}

/**
 * Updates a project (not an archived one: restore it first). Changing its parent or client moves it, with its sub-projects, to the end of the new list.
 * @param {string} id Project id.
 * @param {object} input Changes; undefined leaves a field unchanged, null clears it.
 * @param {string | null} [input.label] New label. Optional.
 * @param {string | null} [input.clientId] New client of a root project, null for no client. Optional.
 * @param {string | null} [input.parentId] New parent, null to make it a root project. Optional.
 * @param {string[] | null} [input.categoryIds] New categories. Optional.
 * @param {File | null} [input.icon] New icon file. Optional.
 * @param {boolean | null} [input.removeIcon] Removes the current icon. Optional.
 * @returns {Promise<Project>} Updated project.
 */
export const updateProject = automated(async function updateProject(
  id: string,
  input: ProjectDetailsInput & {
    label?: string | null;
    clientId?: string | null;
    parentId?: string | null;
    categoryIds?: string[] | null;
    icon?: File | null;
    removeIcon?: boolean | null;
  },
): Promise<Project> {
  const project = await findActive(prisma.project, id, 'Projet');
  const label = parseField('label', projectLabelSchema.optional(), input.label ?? undefined);

  const parentId = input.parentId === undefined ? project.parentId : input.parentId;
  const clientId = parentId ? project.clientId : input.clientId === undefined ? project.clientId : input.clientId;
  // Checked before anything is written (a move is written at once).
  if (input.categoryIds) await assertCategories(input.categoryIds, id);
  const details = await parseDetails(input, project);
  const moved = parentId !== project.parentId || (!parentId && clientId !== project.clientId);
  // Moved: placed with its new label; renamed only: its label checked among its siblings.
  if (moved) await placeProject(await ProjectTree.load(), project, parentId, clientId, Number.MAX_SAFE_INTEGER, label ?? project.label);
  else if (label !== undefined && label !== project.label) await assertProjectLabelFree(label, parentId, clientId, id);
  const iconId = await resolveIconUpdate(project.iconId, input);

  const updated = await prisma.project.update({
    where: { id },
    data: {
      ...details,
      label,
      iconId,
      ...(input.categoryIds && { categories: relinkRows('categoryId', input.categoryIds) }),
    },
  }).catch((error: unknown) => rethrowUnique(error, PROJECT_TAKEN));
  if (iconId !== undefined) await deleteOrphanIcons([project.iconId]);
  return updated;
});

/**
 * Adds or removes a project from the favorites; refused when it is archived.
 * @param {string} id Project id.
 * @param {boolean} favorite Favorite flag.
 * @returns {Promise<Project>} Updated project.
 */
export async function setProjectFavorite(id: string, favorite: boolean): Promise<Project> {
  // Archived: read only, its favourite too.
  await findActive(prisma.project, id, 'Projet');
  return prisma.project.update({ where: { id }, data: { favorite } });
}

/** Writes of the projects archived or restored in cascade (`cascadeArchive`). */
const PROJECT_CASCADE_ROWS: CascadeRows<Project> = {
  writeMany: (where, data) => prisma.project.updateMany({ where, data }),
  writeOne: (id, data) => prisma.project.update({ where: { id }, data }),
};

/**
 * Archives a project with its active sub-projects, or restores it with the sub-projects archived along.
 * Restoring a project inside an archived parent or client restores those ancestors too (alone).
 * @param {string} id Project id.
 * @param {boolean} archived Target state.
 * @returns {Promise<Project>} Updated project.
 */
export async function setProjectArchived(id: string, archived: boolean): Promise<Project> {
  const project = await findProject(id);
  if (isArchivedAs(project, archived)) return project;
  const tree = await ProjectTree.load();
  const descendantIds = tree.descendants(id).map((descendant) => descendant.id);
  if (archived) return cascadeArchive<Project>(PROJECT_CASCADE_ROWS, id, true, { descendantIds });

  // Archived ancestors come back alone: their other sub-projects stay archived on their own.
  const ancestorIds = tree
    .ancestors(id)
    .filter((ancestor) => ancestor.archivedAt)
    .map((ancestor) => ancestor.id);
  const client = project.clientId ? await prisma.client.findUnique({ where: { id: project.clientId }, select: { archivedAt: true } }) : null;
  const clientId = client?.archivedAt ? project.clientId : null;
  return cascadeArchive<Project>(PROJECT_CASCADE_ROWS, id, false, {
    descendantIds,
    ancestorIds,
    // Projects archived along with a restored client too.
    alongWith: clientId ? [{ clientId }] : [],
    restoreAlso: clientId ? [prisma.client.update({ where: { id: clientId }, data: { archivedAt: null } })] : [],
  });
}

/**
 * Takes out of projects about to be deleted what outlives them: their tasks (`releaseProjectTasks`) and
 * their time, without project (`releaseProjectTime`: only the time left with nothing attached is
 * deleted); their alarms are kept by the database (`onDelete: SetNull`).
 * @param {string[]} projectIds Projects deleted (a project and its sub-projects, or the projects of a client).
 * @returns {Promise<void>}
 */
export async function releaseProjects(projectIds: string[]): Promise<void> {
  await releaseProjectTasks(projectIds);
  await releaseProjectTime(projectIds);
}

/**
 * Ids of projects deleted and of the rows the database deletes with them (their milestones and sprints), to drop from
 * the saved filters (`deletingFilterValues`), read before the deletion.
 * @param {string[]} projectIds Projects deleted.
 * @returns {Promise<string[]>} Ids.
 */
export async function projectRowIds(projectIds: string[]): Promise<string[]> {
  const where = { projectId: { in: projectIds } };
  const [milestones, sprints] = await Promise.all([prisma.milestone.findMany({ where, select: { id: true } }), prisma.sprint.findMany({ where, select: { id: true } })]);
  return [...projectIds, ...milestones.map((row) => row.id), ...sprints.map((row) => row.id)];
}

/**
 * Deletes a project and its whole sub-tree. Their tasks are not deleted: they leave the project, as in a transfer out
 * of any project (`releaseProjects`).
 * @param {string} id Project id.
 * @returns {Promise<void>}
 */
export const deleteProject = automated(async function deleteProject(id: string): Promise<void> {
  const project = await findProject(id);
  const tree = await ProjectTree.load();
  const descendants = tree.descendants(id);
  const iconIds = [project.iconId, ...descendants.map((descendant) => descendant.iconId)];
  await releaseProjects([id, ...descendants.map((descendant) => descendant.id)]);
  // Sub-projects are removed by the ON DELETE CASCADE of the parent relation, their milestones and sprints with them.
  await deletingFilterValues(() => projectRowIds([id, ...descendants.map((descendant) => descendant.id)]), () => prisma.project.delete({ where: { id } }));
  await deleteOrphanIcons(iconIds);
});

/**
 * What the deletion of projects takes with them and what leaves them, counted for its confirmation (`releaseProjects`
 * and the database cascades). Deleted with them: their milestones, sprints, GitHub links, views, dashboards, resources,
 * mail copies, mail search folders, the times left with nothing attached (not billed) and the comments of those times.
 * Left without project: their tasks, their other times, routines, events, alarms, lists, shopping lists and orders (by
 * their own field), accounting documents (imported ones included), treasury entries (the entry or one of its lines in a
 * project) and scheduled mails.
 */
export interface ProjectLosses {
  milestones: number;
  sprints: number;
  githubLinks: number;
  views: number;
  dashboards: number;
  resources: number;
  mails: number;
  mailSearches: number;
  times: number;
  comments: number;
  tasks: number;
  keptTimes: number;
  routines: number;
  events: number;
  alarms: number;
  lists: number;
  shoppingLists: number;
  shoppingOrders: number;
  documents: number;
  treasuryEntries: number;
  scheduledMails: number;
}

/**
 * Counts what the deletion of projects takes with them and what leaves them (see `ProjectLosses`).
 * @param {string[]} projectIds Projects deleted (a project and its sub-projects, or the projects of a client).
 * @returns {Promise<ProjectLosses>} Numbers.
 */
export async function projectLosses(projectIds: string[]): Promise<ProjectLosses> {
  const inProjects = { projectId: { in: projectIds } };
  const timesGone = projectTimeGoneWhere(projectIds);
  const [milestones, sprints, githubLinks, views, dashboards, resources, mails, mailSearches, times, comments, tasks, allTimes, routines, events, alarms, lists, shoppingLists, shoppingOrders, documents, imported, treasuryEntries, scheduledMails] =
    await Promise.all([
      prisma.milestone.count({ where: inProjects }),
      prisma.sprint.count({ where: inProjects }),
      prisma.githubProjectLink.count({ where: inProjects }),
      prisma.taskView.count({ where: inProjects }),
      prisma.dashboard.count({ where: inProjects }),
      prisma.projectResource.count({ where: inProjects }),
      prisma.mailMessage.count({ where: inProjects }),
      prisma.mailSearch.count({ where: inProjects }),
      prisma.timeEntry.count({ where: timesGone }),
      prisma.comment.count({ where: { timeEntry: { is: timesGone } } }),
      prisma.task.count({ where: inProjects }),
      prisma.timeEntry.count({ where: inProjects }),
      prisma.routine.count({ where: inProjects }),
      prisma.calendarEvent.count({ where: inProjects }),
      prisma.alarm.count({ where: inProjects }),
      prisma.list.count({ where: inProjects }),
      prisma.shoppingList.count({ where: inProjects }),
      prisma.shoppingOrder.count({ where: inProjects }),
      prisma.accountingDocument.count({ where: inProjects }),
      prisma.importedDocument.count({ where: inProjects }),
      // A split entry leaves the project by one of its lines too.
      prisma.treasuryEntry.count({ where: { OR: [inProjects, { lines: { some: inProjects } }] } }),
      prisma.scheduledMail.count({ where: inProjects }),
    ]);
  return {
    milestones,
    sprints,
    githubLinks,
    views,
    dashboards,
    resources,
    mails,
    mailSearches,
    times,
    comments,
    tasks,
    keptTimes: allTimes - times,
    routines,
    events,
    alarms,
    lists,
    shoppingLists,
    shoppingOrders,
    documents: documents + imported,
    treasuryEntries,
    scheduledMails,
  };
}

/**
 * What the deletion of a project takes with it and its sub-projects, and what leaves them (`projectLosses`).
 * @param {string} id Project id.
 * @returns {Promise<ProjectLosses>} Numbers.
 */
export async function projectDeletionLosses(id: string): Promise<ProjectLosses> {
  await findProject(id);
  const tree = await ProjectTree.load();
  return projectLosses([id, ...tree.descendants(id).map((descendant) => descendant.id)]);
}

/**
 * Moves a project (not an archived one), with its sub-projects, to an index under a parent project (not archived) or at
 * the root of a client.
 * @param {string} id Project id.
 * @param {object} target Destination.
 * @param {string | null} target.parentId Parent project, or null for a root project.
 * @param {string | null} target.clientId Client of a root project (ignored when a parent is given).
 * @param {number} target.index Target index among the active siblings.
 * @returns {Promise<void>}
 */
export const moveProject = automated(async function moveProject(id: string, { parentId, clientId, index }: { parentId: string | null; clientId: string | null; index: number }): Promise<void> {
  const project = await findActive(prisma.project, id, 'Projet');
  await placeProject(await ProjectTree.load(), project, parentId, clientId, index);
});

/** Writes of the archive of the elements of the projects (their statuses) archived through the generic mutation (`setArchived`). */
export const PROJECTS_ARCHIVE_WRITES = {
  PROJECT_STATUS: (ids, archivedAt) => prisma.projectStatus.updateMany(archivedRows(ids, archivedAt)),
} satisfies Partial<ArchiveWrites>;
