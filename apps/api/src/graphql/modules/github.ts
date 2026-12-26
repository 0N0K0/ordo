import { currentGithubConnection, knownGithubLogin } from '../../services/github/client';
import { done } from '../errors';
import { prisma } from '../../db';
import { sendTasksToGithub, syncGithubProject } from '../../services/github/sync';
import { linksByProject } from '../../services/github/links';
import { pendingGithubCommentDeletionsSummary, type PendingGithubCommentDeletionsSummary } from '../../services/github/comment-deletions';
import { perRequest } from '../batch';
import { GITHUB_TASK_STATES, githubSendRefusal, githubTaskState, shownGithubAuthor, type GithubLinkInput } from '@ordo/shared';
import * as admin from '../../services/github/links-admin';
import { LINK_OPTIONS, optionMap } from '../../services/github/link-options';
import type { Board, BoardField } from '../../services/github/board';
import { builder, type InputFields } from '../builder';
import { patchOf } from '../patch-input';
import { reloaded } from '../reload';
import { subtreeIds } from '../../services/core/trees';

/** Login of the account connected, or of the last one once its token is forgotten, loaded once per request. */
const loginOf = perRequest(knownGithubLogin);

/** GitHub is connected (a token kept), read once per request. */
const connectedOf = perRequest(async () => Boolean(await currentGithubConnection()));

/** GitHub links of the projects, loaded once per request. */
const linksOf = perRequest(linksByProject);

const GithubTaskStateEnum = builder.enumType('GithubTaskState', {
  values: GITHUB_TASK_STATES,
  description: 'Where a task of a project tree linked to a GitHub board stands: on the board, not on GitHub, or removed from the board (not sent again by the sync).',
});

builder.prismaObjectFields('Task', (t) => ({
  githubState: t.field({
    type: GithubTaskStateEnum,
    nullable: true,
    description: 'GitHub state of the task; null outside a project tree linked to a board.',
    resolve: async (task, _args, ctx) => githubTaskState(task, Boolean(task.projectId && (await linksOf(ctx)).has(task.projectId))),
  }),
  githubSendable: t.boolean({
    description: '« Envoyer sur GitHub » is offered (sendTasksToGithub): active, not on GitHub, in a linked tree (automatic or manual sync), GitHub connected, not a draft of a link without repository.',
    resolve: async (task, _args, ctx) => {
      const [links, connected] = await Promise.all([linksOf(ctx), connectedOf(ctx)]);
      const link = task.projectId ? links.get(task.projectId) : undefined;
      return githubSendRefusal({ archived: task.archivedAt !== null, state: githubTaskState(task, Boolean(link)), draftOffBoard: task.draft && !link?.repositoryId }, connected) === null;
    },
  }),
}));

builder.prismaObjectFields('Comment', (t) => ({
  githubAuthor: t.string({
    nullable: true,
    description: 'Author on GitHub of a task comment, when someone else than the connected account (or the last one, once its token is forgotten).',
    // The account is read only for a comment that has a GitHub author (those of the other items never have one).
    resolve: async (comment, _args, ctx) => (comment.githubAuthor ? shownGithubAuthor(comment.githubAuthor, await loginOf(ctx)) : null),
  }),
}));

const SendResultRef = builder.objectRef<Awaited<ReturnType<typeof sendTasksToGithub>>>('GithubSendResult').implement({
  description: 'What « Envoyer sur GitHub » did.',
  fields: (t) => ({
    sent: t.exposeInt('sent', { description: 'Tasks now on GitHub.' }),
    errors: t.exposeStringList('errors', { description: 'Why each other task is not.' }),
  }),
});

const BoardOptionRef = builder.objectRef<{ id: string; name: string }>('GithubBoardOption').implement({
  fields: (t) => ({ id: t.exposeID('id'), name: t.exposeString('name') }),
});

const BoardFieldRef = builder.objectRef<BoardField>('GithubBoardField').implement({
  fields: (t) => ({
    id: t.exposeID('id'),
    name: t.exposeString('name'),
    dataType: t.exposeString('dataType', { description: 'SINGLE_SELECT, ITERATION, DATE, NUMBER, TEXT…' }),
    options: t.field({ type: [BoardOptionRef], resolve: (field) => field.options }),
    iterationCount: t.int({ resolve: (field) => field.iterations.length }),
    issueField: t.boolean({ description: 'Issue field of the organization: values on the issues only (none on drafts).', resolve: (field) => field.issueFieldId !== null }),
  }),
});

const BoardRef = builder.objectRef<Board>('GithubBoard').implement({
  description: 'GitHub Projects (v2) board.',
  fields: (t) => ({
    id: t.exposeID('id'),
    title: t.exposeString('title'),
    url: t.exposeString('url'),
    fields: t.field({ type: [BoardFieldRef], resolve: (board) => board.fields }),
    issueTypes: t.field({ type: [BoardOptionRef], description: 'Issue types of the organization owning the board.', resolve: (board) => board.issueTypes }),
  }),
});

builder.prismaObject('GithubProjectLink', {
  fields: (t) => ({
    id: t.exposeID('id'),
    projectId: t.exposeID('projectId'),
    url: t.exposeString('url'),
    label: t.exposeString('label'),
    statusFieldId: t.exposeString('statusFieldId', { nullable: true }),
    priorityFieldId: t.exposeString('priorityFieldId', { nullable: true }),
    iterationFieldId: t.exposeString('iterationFieldId', { nullable: true }),
    startFieldId: t.exposeString('startFieldId', { nullable: true }),
    endFieldId: t.exposeString('endFieldId', { nullable: true }),
    effortFieldId: t.exposeString('effortFieldId', { nullable: true }),
    deadlineFieldId: t.exposeString('deadlineFieldId', { nullable: true }),
    timeSpentFieldId: t.exposeString('timeSpentFieldId', { nullable: true }),
    typeSource: t.exposeString('typeSource', { nullable: true, description: 'FIELD, ISSUE_TYPE, or null.' }),
    typeFieldId: t.exposeString('typeFieldId', { nullable: true }),
    statusOptions: t.field({ type: 'JSON', description: '{ [ordoStatusId]: optionId }', select: { statusOptions: LINK_OPTIONS.statusOptions }, resolve: (link) => optionMap('statusOptions', link.statusOptions) }),
    priorityOptions: t.field({ type: 'JSON', description: '{ [ordoPriorityId]: optionId }', select: { priorityOptions: LINK_OPTIONS.priorityOptions }, resolve: (link) => optionMap('priorityOptions', link.priorityOptions) }),
    typeOptions: t.field({ type: 'JSON', description: '{ [ordoTypeId]: optionId or issue type id }', select: { typeOptions: LINK_OPTIONS.typeOptions }, resolve: (link) => optionMap('typeOptions', link.typeOptions) }),
    syncAssignees: t.exposeBoolean('syncAssignees'),
    syncLabels: t.exposeBoolean('syncLabels'),
    repositoryName: t.exposeString('repositoryName', { nullable: true }),
    pushExisting: t.exposeBoolean('pushExisting'),
    writeIterations: t.exposeBoolean('writeIterations', { description: 'Sprints written as iterations on GitHub (off: iterations only read and paired).' }),
    iterationWriteRefusal: t.exposeString('iterationWriteRefusal', { nullable: true, description: 'Why GitHub refused the last iteration write (tried again at each sync).' }),
    enabled: t.exposeBoolean('enabled'),
    lastSyncAt: t.expose('lastSyncAt', { type: 'DateTime', nullable: true }),
    lastSyncError: t.exposeString('lastSyncError', { nullable: true }),
    iterationWriteError: t.exposeString('iterationWriteError', {
      nullable: true,
      description: 'Why the iterations are no longer synchronized (GitHub did not keep a write as sent), until resumed (resumeGithubIterations).',
    }),
    lastSyncSummary: t.field({ type: 'JSON', nullable: true, resolve: (link) => link.lastSyncSummary }),
    linkedTaskCount: t.int({
      resolve: async (link) => {
        const tree = await subtreeIds('project', link.projectId);
        return prisma.task.count({ where: { projectId: { in: tree }, githubItemId: { not: null } } });
      },
    }),
  }),
});

/**
 * Settings of a link with a board, besides its address: required for a new link (`required`, the fields of the board
 * left out not synced), or every one optional for a change of some of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the settings are required.
 * @returns {object} Fields.
 */
const linkSettingsFields = <R extends boolean>(t: InputFields, required: R) => ({
  statusFieldId: t.string(),
  priorityFieldId: t.string(),
  iterationFieldId: t.string(),
  startFieldId: t.string(),
  endFieldId: t.string(),
  effortFieldId: t.string(),
  deadlineFieldId: t.string(),
  timeSpentFieldId: t.string({ description: 'Number field receiving the tracked time, in hours (Ordo → GitHub).' }),
  typeSource: t.string({ description: 'FIELD (typeFieldId), ISSUE_TYPE (issue types of the organization), or null.' }),
  typeFieldId: t.string(),
  statusOptions: t.field({ type: 'JSON', required, description: '{ [ordoStatusId]: optionId }' }),
  priorityOptions: t.field({ type: 'JSON', required, description: '{ [ordoPriorityId]: optionId }' }),
  typeOptions: t.field({ type: 'JSON', required, description: '{ [ordoTypeId]: optionId or issue type id }' }),
  syncAssignees: t.boolean({ required }),
  syncLabels: t.boolean({ required }),
  repositoryName: t.string({ description: 'owner/name: new tasks become issues of it; drafts without it.' }),
  pushExisting: t.boolean({ required }),
  writeIterations: t.boolean({ description: 'Sprints written as iterations on GitHub. Default = false.' }),
  enabled: t.boolean({ required }),
});

const LinkInput = builder.inputType('GithubLinkInput', { fields: (t) => ({ url: t.string({ required: true }), ...linkSettingsFields(t, true) }) });

const LinkPatch = builder.inputType('GithubLinkPatch', {
  description: 'Changes of the settings of a link (omitted fields unchanged; a null field of the board: not synced; its board stays).',
  fields: (t) => linkSettingsFields(t, false),
});

const SummaryRef = builder.objectRef<Awaited<ReturnType<typeof syncGithubProject>>>('GithubSyncSummary').implement({
  fields: (t) => ({
    pulledNew: t.exposeInt('pulledNew'),
    pushedNew: t.exposeInt('pushedNew'),
    pulled: t.exposeInt('pulled'),
    pushed: t.exposeInt('pushed'),
    unlinked: t.exposeInt('unlinked'),
    sprints: t.exposeInt('sprints'),
    sprintsPushed: t.exposeInt('sprintsPushed', { description: 'Iterations created or updated on GitHub from the sprints.' }),
    sprintsSkipped: t.exposeInt('sprintsSkipped', { description: 'Sprints not sent: they share a day with another sprint of the project tree, or would with another iteration.' }),
    sprintsBlocked: t.exposeInt('sprintsBlocked', { description: 'Sprints not sent: the iteration writes of the link are stopped (iterationWriteError) or refused by GitHub (iterationWriteRefusal).' }),
    sprintsUnpaired: t.exposeInt('sprintsUnpaired', { description: 'Sprints without iteration while the iterations are not written (writeIterations off).' }),
    renumbered: t.exposeInt('renumbered'),
    comments: t.exposeInt('comments'),
    failed: t.exposeInt('failed', { description: 'Tasks whose sync failed: left as they were, tried again at the next sync.' }),
  }),
});

/**
 * Mapping of the input (only string values kept).
 * @param {unknown} value JSON.
 * @returns {Record<string, string>} Mapping.
 */
const mapping = (value: unknown): Record<string, string> =>
  value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : {};

/**
 * Settings of a link given by its patch, as the service reads them: omitted ones undefined (unchanged), a null field of
 * the board or repository kept (not synced, drafts), a null on the others unchanged.
 * @param {typeof LinkPatch.$inferInput} input GraphQL input.
 * @returns {Partial<Omit<GithubLinkInput, 'url'>>} Changes.
 */
function linkPatch(input: typeof LinkPatch.$inferInput): Partial<Omit<GithubLinkInput, 'url'>> {
  const changes = patchOf(input, [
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
    'repositoryName',
  ]);
  return {
    ...changes,
    typeSource: changes.typeSource === undefined ? undefined : changes.typeSource === 'FIELD' || changes.typeSource === 'ISSUE_TYPE' ? changes.typeSource : null,
    statusOptions: changes.statusOptions === undefined ? undefined : mapping(changes.statusOptions),
    priorityOptions: changes.priorityOptions === undefined ? undefined : mapping(changes.priorityOptions),
    typeOptions: changes.typeOptions === undefined ? undefined : mapping(changes.typeOptions),
  };
}

const PendingCommentDeletionsRef = builder.objectRef<PendingGithubCommentDeletionsSummary>('GithubPendingCommentDeletions').implement({
  description: 'GitHub comments deleted in Ordo and still to delete on GitHub (tried again at every sync).',
  fields: (t) => ({
    count: t.exposeInt('count'),
    oldestAt: t.expose('oldestAt', { type: 'DateTime', description: 'When the oldest one was deleted in Ordo.' }),
    lastError: t.exposeString('lastError', { nullable: true, description: 'Last error of the oldest one that failed; null when none failed yet.' }),
    attempts: t.exposeInt('attempts', { description: 'Failed tries of that one.' }),
  }),
});

builder.queryFields((t) => ({
  githubLogin: t.string({
    nullable: true,
    description: 'Login of the connected GitHub account, or null.',
    resolve: async () => (await currentGithubConnection())?.login ?? null,
  }),
  githubPendingCommentDeletions: t.field({
    type: PendingCommentDeletionsRef,
    nullable: true,
    description: 'Pending GitHub comment deletions of the workspace; null when none.',
    resolve: () => pendingGithubCommentDeletionsSummary(),
  }),
  githubBoard: t.field({
    type: BoardRef,
    description: 'Board of a URL with its fields, to configure a link.',
    args: { url: t.arg.string({ required: true }) },
    resolve: (_root, { url }) => admin.previewBoard(url),
  }),
  githubProjectLink: t.prismaField({
    type: 'GithubProjectLink',
    nullable: true,
    args: { projectId: t.arg.id({ required: true }) },
    resolve: (query, _root, { projectId }) => prisma.githubProjectLink.findUnique({ ...query, where: { projectId } }),
  }),
  githubContributors: t.field({
    type: [
      builder.objectRef<{ id: string; name: string; githubLogin: string | null }>('GithubContributor').implement({
        fields: (f) => ({ id: f.exposeID('id'), name: f.exposeString('name'), githubLogin: f.exposeString('githubLogin', { nullable: true }) }),
      }),
    ],
    // Archived contributors are read only: not offered to be paired.
    resolve: () => prisma.contributor.findMany({ where: { archivedAt: null }, select: { id: true, name: true, githubLogin: true }, orderBy: { name: 'asc' } }),
  }),
}));

builder.mutationFields((t) => ({
  setGithubToken: t.string({
    description: 'Saves the personal access token once checked; returns the login.',
    args: { token: t.arg.string({ required: true }) },
    resolve: (_root, { token }) => admin.setGithubToken(token),
  }),
  removeGithubToken: t.boolean({
    resolve: () => done(admin.removeGithubToken()),
  }),
  saveGithubLink: t.prismaField({
    type: 'GithubProjectLink',
    description: 'Links a project to a board, or changes the settings of its link; gives the link back as saved.',
    args: { projectId: t.arg.id({ required: true }), input: t.arg({ type: LinkInput, required: true }) },
    resolve: (query, _root, { projectId, input }) =>
      reloaded(
        prisma.githubProjectLink,
        query,
        admin.saveGithubLink(projectId, {
          url: input.url,
          statusFieldId: input.statusFieldId ?? null,
          priorityFieldId: input.priorityFieldId ?? null,
          iterationFieldId: input.iterationFieldId ?? null,
          startFieldId: input.startFieldId ?? null,
          endFieldId: input.endFieldId ?? null,
          effortFieldId: input.effortFieldId ?? null,
          deadlineFieldId: input.deadlineFieldId ?? null,
          timeSpentFieldId: input.timeSpentFieldId ?? null,
          typeSource: input.typeSource === 'FIELD' || input.typeSource === 'ISSUE_TYPE' ? input.typeSource : null,
          typeFieldId: input.typeFieldId ?? null,
          statusOptions: mapping(input.statusOptions),
          priorityOptions: mapping(input.priorityOptions),
          typeOptions: mapping(input.typeOptions),
          syncAssignees: input.syncAssignees,
          syncLabels: input.syncLabels,
          repositoryName: input.repositoryName ?? null,
          pushExisting: input.pushExisting,
          writeIterations: input.writeIterations ?? false,
          enabled: input.enabled,
        }),
      ),
  }),
  updateGithubLink: t.prismaField({
    type: 'GithubProjectLink',
    description: 'Changes some settings of the link of a project, checked as the whole link; gives it back as saved.',
    args: { projectId: t.arg.id({ required: true }), input: t.arg({ type: LinkPatch, required: true }) },
    resolve: (query, _root, { projectId, input }) => reloaded(prisma.githubProjectLink, query, admin.updateGithubLink(projectId, linkPatch(input))),
  }),
  resumeGithubIterations: t.boolean({
    description: 'Resumes the iteration sync of a link stopped after a write GitHub did not keep as sent.',
    args: { projectId: t.arg.id({ required: true }) },
    resolve: (_root, { projectId }) => done(admin.resumeGithubIterations(projectId)),
  }),
  unlinkGithubProject: t.boolean({
    args: { projectId: t.arg.id({ required: true }) },
    resolve: (_root, { projectId }) => done(admin.unlinkGithubProject(projectId)),
  }),
  syncGithubProject: t.field({
    type: SummaryRef,
    args: { projectId: t.arg.id({ required: true }) },
    resolve: (_root, { projectId }) => syncGithubProject(projectId),
  }),
  sendTasksToGithub: t.field({
    type: SendResultRef,
    description: '« Envoyer sur GitHub »: sends tasks not on GitHub (never sent, created before the link, removed from the board) by a sync of their link.',
    args: { ids: t.arg.idList({ required: true }) },
    resolve: (_root, { ids }) => sendTasksToGithub(ids.map(String)),
  }),
  setContributorGithubLogin: t.boolean({
    args: { id: t.arg.id({ required: true }), login: t.arg.string() },
    resolve: (_root, { id, login }) => done(admin.setContributorGithubLogin(id, login ?? null)),
  }),
}));
