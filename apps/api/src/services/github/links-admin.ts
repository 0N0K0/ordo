import { ancestorsOf, type GithubLinkInput, mapById, REMOVED_FROM_BOARD, subtreeOf } from '@ordo/shared';
import { prisma } from '../../db';
import { Prisma, type GithubProjectLink } from '../../generated/prisma/client';
import { clientError, fieldError, orNotFound } from '../../graphql/errors';
import { encryptSecret } from '../mail/secret';
import { repositoryByName, resolveBoard, viewerLogin, type Board } from './board';
import { FORGOTTEN_TOKEN, githubToken } from './client';
import { currentWorkspaceId } from '../../workspace-context';
import { assertActive } from '../core/archive';
import { toJson } from '../core/json';
import { givenColumns, patchGives } from '../core/patch';

/**
 * Saves the personal access token after checking it on GitHub.
 * @param {string} token Token.
 * @returns {Promise<string>} Login of its owner.
 */
export async function setGithubToken(token: string): Promise<string> {
  const value = token.trim();
  if (!value) throw fieldError('token', 'Le jeton est requis.');
  const login = await viewerLogin(value);
  const data = { token: encryptSecret(value), login };
  await prisma.githubConnection.upsert({ where: { workspaceId: currentWorkspaceId() }, create: data, update: data });
  return login;
}

/**
 * Forgets the token (the links stay, their sync stops); the login is kept as the last one known (`knownGithubLogin`),
 * until another token replaces it.
 * @returns {Promise<void>}
 */
export async function removeGithubToken(): Promise<void> {
  await prisma.githubConnection.updateMany({ where: { workspaceId: currentWorkspaceId() }, data: { token: FORGOTTEN_TOKEN } });
}

/**
 * Board of a URL with its fields, to configure a link.
 * @param {string} url Board URL.
 * @returns {Promise<Board>} Board.
 */
export async function previewBoard(url: string): Promise<Board> {
  return resolveBoard(await githubToken(), url);
}

/**
 * Ancestors and descendants of a project.
 * @param {string} projectId Project.
 * @returns {Promise<{ ancestors: string[], descendants: string[] }>} Ids (the project excluded).
 */
async function relatives(projectId: string): Promise<{ ancestors: string[]; descendants: string[] }> {
  const projects = await prisma.project.findMany({ select: { id: true, parentId: true } });
  const ancestors = ancestorsOf(mapById(projects), projectId).map((project) => project.id);
  return { ancestors, descendants: [...subtreeOf(projects, projectId, false)] };
}

/**
 * Checks of the project of a link: it exists and is not archived, and no project of its tree is linked to a board.
 * @param {string} projectId Project.
 * @returns {Promise<string[]>} Its sub-projects.
 */
async function checkedLinkProject(projectId: string): Promise<string[]> {
  await assertActive(prisma.project, projectId, 'Projet');
  const { ancestors, descendants } = await relatives(projectId);
  const clash = await prisma.githubProjectLink.findFirst({ where: { projectId: { in: [...ancestors, ...descendants] } }, include: { project: { select: { label: true } } } });
  if (clash) throw clientError('BAD_USER_INPUT', `« ${clash.project.label} » est déjà lié à un tableau GitHub : un projet et ses sous-projets partagent un seul tableau.`);
  return descendants;
}

/**
 * Columns of the board of a link, once checked on GitHub (its board read): a board is linked to one project, the
 * fields chosen are fields of the board of the right kind, the correspondences keep the options of their field only.
 * @param {string} token GitHub token.
 * @param {string} projectId Project.
 * @param {GithubLinkInput} input Settings.
 * @returns {Promise<object>} Columns of the board, of its fields, of the type and of the correspondences.
 */
async function checkedBoard(token: string, projectId: string, input: GithubLinkInput) {
  const board = await resolveBoard(token, input.url);
  const other = await prisma.githubProjectLink.findFirst({ where: { githubProjectId: board.id, projectId: { not: projectId } }, include: { project: { select: { label: true } } } });
  if (other) throw clientError('BAD_USER_INPUT', `Ce tableau est déjà lié au projet « ${other.project.label} ».`);

  const check = (fieldId: string | null, types: string[], label: string) => {
    if (!fieldId) return null;
    const field = board.fields.find((item) => item.id === fieldId);
    if (!field || !types.includes(field.dataType)) throw clientError('BAD_USER_INPUT', `Le champ choisi pour ${label} n’est pas un champ adapté du tableau.`);
    return field;
  };
  const status = check(input.statusFieldId, ['SINGLE_SELECT'], 'le statut');
  const priority = check(input.priorityFieldId, ['SINGLE_SELECT'], 'la priorité');
  check(input.iterationFieldId, ['ITERATION'], 'le sprint');
  check(input.startFieldId, ['DATE'], 'le début');
  check(input.endFieldId, ['DATE'], 'la fin');
  check(input.effortFieldId, ['NUMBER'], 'l’effort');
  check(input.deadlineFieldId, ['DATE'], 'l’échéance');
  check(input.timeSpentFieldId, ['NUMBER'], 'le temps passé');
  const typeField = input.typeSource === 'FIELD' ? check(input.typeFieldId, ['SINGLE_SELECT'], 'le type') : null;
  if (input.typeSource === 'FIELD' && !typeField) throw clientError('BAD_USER_INPUT', 'Choisissez le champ du tableau qui porte le type.');
  if (input.typeSource === 'ISSUE_TYPE' && !board.issueTypes.length) {
    throw clientError('BAD_USER_INPUT', 'Ce tableau n’appartient pas à une organisation ayant des types d’issue : choisissez un champ du tableau pour le type.');
  }
  const options = (mapping: Record<string, string>, field: { options: { id: string }[] } | null) =>
    Object.fromEntries(Object.entries(field ? mapping : {}).filter(([, optionId]) => field?.options.some((option) => option.id === optionId)));
  const typeChoices = input.typeSource === 'ISSUE_TYPE' ? { options: board.issueTypes } : typeField;
  return {
    githubProjectId: board.id,
    url: board.url,
    label: board.title,
    statusFieldId: input.statusFieldId,
    priorityFieldId: input.priorityFieldId,
    iterationFieldId: input.iterationFieldId,
    startFieldId: input.startFieldId,
    endFieldId: input.endFieldId,
    effortFieldId: input.effortFieldId,
    deadlineFieldId: input.deadlineFieldId,
    timeSpentFieldId: input.timeSpentFieldId,
    typeSource: input.typeSource,
    typeFieldId: input.typeSource === 'FIELD' ? input.typeFieldId : null,
    statusOptions: toJson(options(input.statusOptions, status)),
    priorityOptions: toJson(options(input.priorityOptions, priority)),
    typeOptions: toJson(options(input.typeOptions, typeChoices)),
  };
}

/**
 * Columns of the repository of the new tasks of a link, once found on GitHub (none: drafts).
 * @param {string} token GitHub token.
 * @param {string | null} name Repository « compte/dépôt ».
 * @returns {Promise<{ repositoryId: string | null, repositoryName: string | null }>} Columns.
 */
async function checkedRepository(token: string, name: string | null): Promise<{ repositoryId: string | null; repositoryName: string | null }> {
  const repository = name?.trim() ? await repositoryByName(token, name) : null;
  return { repositoryId: repository?.id ?? null, repositoryName: repository?.nameWithOwner ?? null };
}

/**
 * Columns of the switches of a link: what is synced and pushed, and whether it syncs by itself (no check on GitHub).
 * @param {Partial<GithubLinkInput>} input Settings.
 * @returns {object} Columns.
 */
const switchColumns = (input: Partial<GithubLinkInput>) => ({
  syncAssignees: input.syncAssignees,
  syncLabels: input.syncLabels,
  pushExisting: input.pushExisting,
  enabled: input.enabled,
  writeIterations: input.writeIterations,
});

/**
 * Columns of the link of a project from all its settings, once checked: its project, its board and its repository
 * read on GitHub.
 * @param {string} projectId Project.
 * @param {GithubLinkInput} input Settings.
 * @returns {Promise<{ data: object, descendants: string[] }>} Columns, and the sub-projects of the project.
 */
async function checkedLink(projectId: string, input: GithubLinkInput) {
  const descendants = await checkedLinkProject(projectId);
  const token = await githubToken();
  const data = { ...(await checkedBoard(token, projectId, input)), ...(await checkedRepository(token, input.repositoryName)), ...switchColumns(input) };
  return { data, descendants };
}

/** What the link forgets of its iteration writes once its sprints are paired again (another board, another iteration field). */
const FORGOTTEN_ITERATIONS = { iterationIds: [], iterationWritePending: Prisma.DbNull, iterationWriteRefusal: null, iterationWriteError: null };

/**
 * Links a project (and its sub-projects) to a GitHub board, or changes all its settings. The fields must be of the
 * board and of the right kind; a project tree has one board.
 * @param {string} projectId Project.
 * @param {GithubLinkInput} input Settings.
 * @returns {Promise<GithubProjectLink>} Link.
 */
export async function saveGithubLink(projectId: string, input: GithubLinkInput): Promise<GithubProjectLink> {
  const { data, descendants } = await checkedLink(projectId, input);
  const current = await prisma.githubProjectLink.findUnique({ where: { projectId } });
  // Another board: the tasks of the previous one are no longer linked. Another iteration field: the sprints are paired
  // again with its iterations, by name. Either way, what the link knew of the iteration writes concerned the former field.
  if (current && current.githubProjectId !== data.githubProjectId) await forgetLinks(projectId);
  else if (current && current.iterationFieldId !== input.iterationFieldId) await forgetSprintLinks([projectId, ...descendants]);
  const forgotten = current && (current.githubProjectId !== data.githubProjectId || current.iterationFieldId !== input.iterationFieldId);
  return current
    ? prisma.githubProjectLink.update({ where: { projectId }, data: { ...data, ...(forgotten && FORGOTTEN_ITERATIONS) } })
    : prisma.githubProjectLink.create({ data: { ...data, projectId } });
}

/** Settings of a link checked on its board (read on GitHub): its fields, its type and their correspondences. */
const BOARD_SETTINGS = [
  'statusFieldId',
  'priorityFieldId',
  'iterationFieldId',
  'startFieldId',
  'endFieldId',
  'effortFieldId',
  'deadlineFieldId',
  'timeSpentFieldId',
  'typeSource',
  'typeFieldId',
  'statusOptions',
  'priorityOptions',
  'typeOptions',
] as const;

/** Columns of a link written together: a field of the board and its options, the type and where it is read. */
const LINK_COLUMNS_TOGETHER = [
  ['statusFieldId', 'statusOptions'],
  ['priorityFieldId', 'priorityOptions'],
  ['typeSource', 'typeFieldId', 'typeOptions'],
] as const;

/**
 * Settings of a link as stored, in the shape of its input.
 * @param {GithubProjectLink} link Link.
 * @returns {GithubLinkInput} Settings.
 */
const storedLink = (link: GithubProjectLink): GithubLinkInput => ({
  url: link.url,
  statusFieldId: link.statusFieldId,
  priorityFieldId: link.priorityFieldId,
  iterationFieldId: link.iterationFieldId,
  startFieldId: link.startFieldId,
  endFieldId: link.endFieldId,
  effortFieldId: link.effortFieldId,
  deadlineFieldId: link.deadlineFieldId,
  timeSpentFieldId: link.timeSpentFieldId,
  typeSource: link.typeSource === 'FIELD' || link.typeSource === 'ISSUE_TYPE' ? link.typeSource : null,
  typeFieldId: link.typeFieldId,
  statusOptions: (link.statusOptions ?? {}) as Record<string, string>,
  priorityOptions: (link.priorityOptions ?? {}) as Record<string, string>,
  typeOptions: (link.typeOptions ?? {}) as Record<string, string>,
  syncAssignees: link.syncAssignees,
  syncLabels: link.syncLabels,
  repositoryName: link.repositoryName,
  pushExisting: link.pushExisting,
  enabled: link.enabled,
  writeIterations: link.writeIterations,
});

/**
 * Changes some settings of the link of a project (`undefined`: unchanged; its board stays), checked as the whole link:
 * its project always; its board read on GitHub only when a setting checked on it is given (a field, the type, a
 * correspondence), its repository only when it is given, nothing on GitHub for a switch. Only the columns of the
 * settings given written (a field of the board with its options, the type with where it is read and its options, the
 * repository with its id). Another iteration field: the sprints are paired again with its iterations, by name.
 * @param {string} projectId Project.
 * @param {Partial<Omit<GithubLinkInput, 'url'>>} changes Settings given.
 * @returns {Promise<GithubProjectLink>} Link.
 */
export async function updateGithubLink(projectId: string, changes: Partial<Omit<GithubLinkInput, 'url'>>): Promise<GithubProjectLink> {
  const current = await orNotFound(prisma.githubProjectLink.findUnique({ where: { projectId } }), 'Lien GitHub');
  const given = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as Partial<GithubLinkInput>;
  const input = { ...storedLink(current), ...given };
  const descendants = await checkedLinkProject(projectId);
  const board = patchGives(given, BOARD_SETTINGS);
  const repository = patchGives(given, ['repositoryName']);
  const token = board || repository ? await githubToken() : null;
  const data = {
    ...(token && board && givenColumns(await checkedBoard(token, projectId, input), given, LINK_COLUMNS_TOGETHER)),
    ...(token && repository && (await checkedRepository(token, input.repositoryName))),
    ...givenColumns(switchColumns(input), given),
  };
  const forgotten = data.iterationFieldId !== undefined && data.iterationFieldId !== current.iterationFieldId;
  if (forgotten) await forgetSprintLinks([projectId, ...descendants]);
  return prisma.githubProjectLink.update({ where: { projectId }, data: { ...data, ...(forgotten && FORGOTTEN_ITERATIONS) } });
}

/**
 * Clears the GitHub links of the tasks, sprints and comments of a project tree. A task off the board keeps its mark (not
 * sent again after a new link) and a comment of someone else its GitHub author (never published under the account
 * connected).
 * @param {string} projectId Project.
 * @returns {Promise<void>}
 */
async function forgetLinks(projectId: string): Promise<void> {
  const tree = [projectId, ...(await relatives(projectId)).descendants];
  await prisma.$transaction([
    prisma.task.updateMany({
      where: { projectId: { in: tree } },
      data: { githubItemId: null, githubContentId: null, githubUrl: null, githubNumber: null, githubSnapshot: Prisma.DbNull },
    }),
    prisma.task.updateMany({ where: { projectId: { in: tree }, githubContentType: { not: REMOVED_FROM_BOARD } }, data: { githubContentType: null } }),
    prisma.taskComment.updateMany({ where: { task: { projectId: { in: tree } } }, data: { githubCommentId: null, githubBody: null } }),
  ]);
  await forgetSprintLinks(tree);
}

/**
 * Resumes the iteration sync of a link stopped after a write GitHub did not keep as sent (« Reprendre »): it goes on at
 * the next sync. Saving the settings does not resume it.
 * @param {string} projectId Linked project.
 * @returns {Promise<void>}
 */
export async function resumeGithubIterations(projectId: string): Promise<void> {
  await orNotFound(prisma.githubProjectLink.findUnique({ where: { projectId } }), 'Lien GitHub');
  await prisma.githubProjectLink.update({ where: { projectId }, data: { iterationWriteError: null } });
}

/**
 * Clears the iterations of the sprints of a project tree and their snapshots.
 * @param {string[]} tree Projects of the tree.
 * @returns {Promise<void>}
 */
async function forgetSprintLinks(tree: string[]): Promise<void> {
  await prisma.sprint.updateMany({ where: { projectId: { in: tree } }, data: { githubIterationId: null, githubSnapshot: Prisma.DbNull } });
}

/**
 * Unlinks a project from its board: tasks and sprints stay in Ordo, items stay on GitHub.
 * @param {string} projectId Project.
 * @returns {Promise<void>}
 */
export async function unlinkGithubProject(projectId: string): Promise<void> {
  await orNotFound(prisma.githubProjectLink.findUnique({ where: { projectId } }), 'Lien GitHub');
  await forgetLinks(projectId);
  await prisma.githubProjectLink.delete({ where: { projectId } });
}

/**
 * Sets (or clears) the GitHub login of a contributor: GitHub assignees with that login are this contributor.
 * @param {string} id Contributor id.
 * @param {string | null} login Login, or null.
 * @returns {Promise<void>}
 */
export async function setContributorGithubLogin(id: string, login: string | null): Promise<void> {
  const value = login?.trim().replace(/^@/, '') || null;
  if (value && !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(value)) throw clientError('BAD_USER_INPUT', 'Login GitHub invalide.');
  await assertActive(prisma.contributor, id, 'Contributeur');
  const taken = value ? await prisma.contributor.findFirst({ where: { githubLogin: { equals: value, mode: 'insensitive' }, id: { not: id } }, select: { name: true } }) : null;
  if (taken) throw clientError('CONFLICT', `Ce login GitHub est déjà celui de ${taken.name}.`);
  await prisma.contributor.update({ where: { id }, data: { githubLogin: value } });
}
