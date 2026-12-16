import { mailSearchSortBy, mailSortBy } from '@ordo/shared';
import { done } from '../errors';
import { prisma } from '../../db';
import * as accounts from '../../services/mail/accounts';
import * as drafts from '../../services/mail/drafts';
import * as linked from '../../services/mail/linked';
import * as reader from '../../services/mail/reader';
import * as organize from '../../services/mail/organize';
import * as scheduled from '../../services/mail/scheduled';
import * as searches from '../../services/mail/searches';
import { sendMail } from '../../services/mail/sender';
import { BY_POSITION } from '../../services/core/ordering';
import { builder, type BuilderTypes, type InputFields } from '../builder';
import { labelMutations, labelObject } from '../label-inputs';
import { reloaded } from '../reload';
import { attachmentUrl } from '../../services/core/attachments';
import { unchecked } from '../unchecked';
import { patchOf } from '../patch-input';

labelObject('MailLabel', { description: 'Flag of mails (label, color).' });

builder.prismaObject('MailSearch', {
  description: 'Search folder, kept in Ordo (not on the mail server).',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    criteria: t.field({ type: 'JSON', description: 'accountIds, scope, folder, state, labelIds, unread, text, from, to, subject, body, since, until, attachments, projectId (kept in a column of its own).', resolve: (search) => searches.searchCriteria(search) }),
    position: t.exposeInt('position'),
  }),
});

builder.prismaObject('ScheduledMail', {
  description: 'Mail waiting to be sent at its time (or failed).',
  fields: (t) => ({
    id: t.exposeID('id'),
    accountId: t.exposeID('accountId'),
    sendAt: t.expose('sendAt', { type: 'DateTime' }),
    subject: t.exposeString('subject'),
    to: t.exposeStringList('to'),
    status: t.exposeString('status', { description: 'PENDING, SENDING or FAILED.' }),
    error: t.exposeString('error', { nullable: true }),
  }),
});

builder.prismaObject('MailAccount', {
  description: 'Mailbox settings (passwords are never returned).',
  fields: (t) => ({
    id: t.exposeID('id'),
    label: t.exposeString('label'),
    email: t.exposeString('email'),
    displayName: t.exposeString('displayName', { nullable: true }),
    imapHost: t.exposeString('imapHost'),
    imapPort: t.exposeInt('imapPort'),
    imapSecure: t.exposeBoolean('imapSecure'),
    imapUser: t.exposeString('imapUser'),
    smtpHost: t.exposeString('smtpHost'),
    smtpPort: t.exposeInt('smtpPort'),
    smtpSecure: t.exposeBoolean('smtpSecure'),
    smtpUser: t.exposeString('smtpUser'),
    saveSent: t.exposeBoolean('saveSent'),
    signature: t.exposeString('signature', { nullable: true }),
  }),
});

const MailAddress = builder.objectRef<reader.MailAddress>('MailAddress').implement({
  fields: (t) => ({ name: t.exposeString('name', { nullable: true }), address: t.exposeString('address') }),
});

const MailFolder = builder.objectRef<reader.MailFolder>('MailFolder').implement({
  fields: (t) => ({
    path: t.exposeString('path'),
    name: t.exposeString('name'),
    specialUse: t.exposeString('specialUse', { nullable: true }),
    unseen: t.exposeInt('unseen'),
    depth: t.exposeInt('depth'),
    parent: t.exposeString('parent', { nullable: true }),
    todo: t.exposeInt('todo', { nullable: true, description: 'Mails to do; null for the sent, drafts, archive, trash and junk folders.' }),
  }),
});

/**
 * Fields of a mail in a list (a folder, a search folder).
 * @param {PothosSchemaTypes.ObjectFieldBuilder<BuilderTypes, reader.MailSummary>} t Field builder.
 * @returns {object} Fields.
 */
const summaryFields = (t: PothosSchemaTypes.ObjectFieldBuilder<BuilderTypes, reader.MailSummary>) => ({
  uid: t.exposeInt('uid'),
  subject: t.exposeString('subject'),
  from: t.field({ type: [MailAddress], resolve: (mail) => mail.from }),
  to: t.field({ type: [MailAddress], resolve: (mail) => mail.to }),
  date: t.expose('date', { type: 'DateTime' }),
  seen: t.exposeBoolean('seen'),
  flagged: t.exposeBoolean('flagged'),
  hasAttachments: t.exposeBoolean('hasAttachments'),
  labelIds: t.exposeIDList('labelIds', { description: 'Flags set by the user.' }),
  done: t.exposeBoolean('done', { description: 'Marked as done.' }),
});

const MailSummary = builder.objectRef<reader.MailSummary>('MailSummary').implement({ fields: summaryFields });

const MailPage = builder.objectRef<{ messages: reader.MailSummary[]; total: number }>('MailPage').implement({
  fields: (t) => ({
    messages: t.field({ type: [MailSummary], resolve: (page) => page.messages }),
    total: t.exposeInt('total'),
    pageSize: t.int({ resolve: () => reader.PAGE_SIZE }),
  }),
});

const MailAttachmentInfo = builder.objectRef<reader.MailAttachmentInfo>('MailAttachmentInfo').implement({
  fields: (t) => ({
    index: t.exposeInt('index'),
    filename: t.exposeString('filename'),
    contentType: t.exposeString('contentType'),
    size: t.exposeInt('size'),
    inline: t.exposeBoolean('inline'),
  }),
});

const MailView = builder.objectRef<reader.MailView>('MailView').implement({
  description: 'Message read from the server.',
  fields: (t) => ({
    accountId: t.exposeID('accountId'),
    folder: t.exposeString('folder'),
    uid: t.exposeInt('uid'),
    messageId: t.exposeString('messageId', { nullable: true }),
    inReplyTo: t.exposeString('inReplyTo', { nullable: true }),
    references: t.exposeStringList('references'),
    subject: t.exposeString('subject'),
    from: t.field({ type: [MailAddress], resolve: (mail) => mail.from }),
    to: t.field({ type: [MailAddress], resolve: (mail) => mail.to }),
    cc: t.field({ type: [MailAddress], resolve: (mail) => mail.cc }),
    replyTo: t.field({ type: [MailAddress], resolve: (mail) => mail.replyTo }),
    date: t.expose('date', { type: 'DateTime' }),
    html: t.exposeString('html', { nullable: true }),
    text: t.exposeString('text', { nullable: true }),
    attachments: t.field({ type: [MailAttachmentInfo], resolve: (mail) => mail.attachments }),
    labelIds: t.exposeIDList('labelIds'),
    done: t.exposeBoolean('done'),
    linkedProjectIds: t.idList({
      description: 'Projects this message is linked to.',
      resolve: async (mail) => (mail.messageId ? (await prisma.mailMessage.findMany({ where: { messageId: mail.messageId }, select: { projectId: true } })).map((item) => item.projectId) : []),
    }),
  }),
});

const LinkedMailAttachment = builder.objectRef<{ id: string; filename: string; size: number; contentId: string | null }>('LinkedMailAttachment').implement({
  fields: (t) => ({
    id: t.exposeID('id'),
    filename: t.exposeString('filename'),
    size: t.exposeInt('size'),
    inline: t.boolean({ resolve: (attachment) => attachment.contentId !== null }),
    url: t.string({ resolve: (attachment) => attachmentUrl(attachment) }),
  }),
});

/**
 * Addresses stored as JSON.
 * @param {unknown} value JSON value.
 * @returns {reader.MailAddress[]} Addresses.
 */
const jsonAddresses = (value: unknown) => (Array.isArray(value) ? (value as reader.MailAddress[]) : []);

builder.prismaObject('MailMessage', {
  name: 'LinkedMail',
  description: 'Copy of a mail linked to a project.',
  fields: (t) => ({
    id: t.exposeID('id'),
    projectId: t.exposeID('projectId'),
    accountId: t.exposeID('accountId', { nullable: true }),
    messageId: t.exposeString('messageId'),
    inReplyTo: t.exposeString('inReplyTo', { nullable: true }),
    references: t.exposeStringList('references'),
    subject: t.exposeString('subject'),
    from: t.field({
      type: [MailAddress],
      resolve: (mail) => [{ name: mail.fromName, address: mail.fromAddress }],
    }),
    to: t.field({ type: [MailAddress], resolve: (mail) => jsonAddresses(mail.to) }),
    cc: t.field({ type: [MailAddress], resolve: (mail) => jsonAddresses(mail.cc) }),
    date: t.expose('date', { type: 'DateTime' }),
    html: t.exposeString('html', { nullable: true }),
    text: t.exposeString('text', { nullable: true }),
    sent: t.exposeBoolean('sent'),
    attachments: t.field({
      type: [LinkedMailAttachment],
      select: { attachments: { select: { id: true, filename: true, size: true, contentId: true } } },
      resolve: (mail) => mail.attachments,
    }),
  }),
});

/**
 * Settings of a mail account: all required for a new one (`required`), or every one optional for a change of some of
 * them (omitted: unchanged). An empty password keeps the saved one.
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the settings are required.
 * @returns {object} Fields.
 */
const mailAccountFields = <R extends boolean>(t: InputFields, required: R) => ({
  label: t.string({ required }),
  email: t.string({ required }),
  displayName: t.string({ required }),
  imapHost: t.string({ required }),
  imapPort: t.int({ required }),
  imapSecure: t.boolean({ required }),
  imapUser: t.string({ required }),
  imapPassword: t.string({ required }),
  smtpHost: t.string({ required }),
  smtpPort: t.int({ required }),
  smtpSecure: t.boolean({ required }),
  smtpUser: t.string({ required }),
  smtpPassword: t.string({ required }),
  saveSent: t.boolean({ required }),
});

const MailAccountInput = builder.inputType('MailAccountInput', {
  description: 'Empty passwords keep the saved ones on edition.',
  fields: (t) => mailAccountFields(t, true),
});

const MailAccountPatch = builder.inputType('MailAccountPatch', {
  description: 'Changes of the settings of an account (omitted fields unchanged; an empty password keeps the saved one).',
  fields: (t) => mailAccountFields(t, false),
});

const AttachmentsFromInput = builder.inputType('MailAttachmentsFromInput', {
  description: 'Files of another message to attach again (forward, or files kept from a draft).',
  fields: (t) => ({
    accountId: t.id({ required: true }),
    folder: t.string({ required: true }),
    uid: t.int({ required: true }),
    indexes: t.intList({ description: 'Attachment numbers; omitted: every file that is not an inline image.' }),
  }),
});

export const MailLocationInput = builder.inputType('MailLocationInput', {
  fields: (t) => ({
    accountId: t.id({ required: true }),
    folder: t.string({ required: true }),
    uid: t.int({ required: true }),
  }),
});

/**
 * Fields of a mail written (sent or saved as a draft): its account, recipients, subject, files and thread.
 * @param {InputFields} t Field builder.
 * @returns {object} Fields.
 */
const writtenMailFields = (t: InputFields) => ({
  accountId: t.id({ required: true }),
  to: t.stringList({ required: true }),
  cc: t.stringList(),
  bcc: t.stringList(),
  subject: t.string({ required: true }),
  attachments: t.field({ type: ['File'] }),
  attachmentsFrom: t.field({ type: AttachmentsFromInput }),
  inReplyTo: t.string(),
  references: t.stringList(),
});

const SendMailInput = builder.inputType('SendMailInput', {
  fields: (t) => ({
    ...writtenMailFields(t),
    html: t.string({ required: true, description: 'Body, signature and quote included.' }),
    projectId: t.id({ description: 'Project the mail is written from: the sent mail is linked to it.' }),
    draft: t.field({ type: MailLocationInput, description: 'Draft the mail comes from, deleted once sent.' }),
  }),
});

const SaveDraftInput = builder.inputType('SaveMailDraftInput', {
  fields: (t) => ({
    ...writtenMailFields(t),
    html: t.string({ required: true }),
    projectId: t.id(),
    replace: t.field({ type: MailLocationInput, description: 'Previous version of the draft, replaced.' }),
  }),
});

const MailDeletion = builder.objectRef<reader.MailDeletion>('MailDeletion').implement({
  fields: (t) => ({
    forGood: t.exposeBoolean('forGood'),
    lostComments: t.exposeInt('lostComments'),
  }),
});

const TrashedMails = builder.objectRef<reader.TrashedMails>('TrashedMails').implement({
  fields: (t) => ({
    count: t.exposeInt('count'),
    uids: t.exposeIntList('uids'),
    uidValidity: t.exposeString('uidValidity', { nullable: true }),
    messageIds: t.exposeStringList('messageIds'),
  }),
});

const SavedDraft = builder.objectRef<drafts.SavedDraft>('SavedMailDraft').implement({
  fields: (t) => ({
    accountId: t.exposeID('accountId'),
    folder: t.exposeString('folder'),
    uid: t.exposeInt('uid'),
    attachments: t.field({ type: [MailAttachmentInfo], resolve: (draft) => draft.attachments }),
  }),
});

const MailDraft = builder.objectRef<drafts.DraftView>('MailDraft').implement({
  fields: (t) => ({
    accountId: t.exposeID('accountId'),
    folder: t.exposeString('folder'),
    uid: t.exposeInt('uid'),
    to: t.field({ type: [MailAddress], resolve: (draft) => draft.to }),
    cc: t.field({ type: [MailAddress], resolve: (draft) => draft.cc }),
    bcc: t.field({ type: [MailAddress], resolve: (draft) => draft.bcc }),
    subject: t.exposeString('subject'),
    html: t.exposeString('html', { nullable: true }),
    text: t.exposeString('text', { nullable: true }),
    inReplyTo: t.exposeString('inReplyTo', { nullable: true }),
    references: t.exposeStringList('references'),
    projectId: t.exposeID('projectId', { nullable: true }),
    attachments: t.field({ type: [MailAttachmentInfo], resolve: (draft) => draft.attachments }),
  }),
});

const MailSearchHit = builder.objectRef<searches.MailSearchHit>('MailSearchHit').implement({
  description: 'Mail found by a search folder, with its account and folder.',
  fields: (t) => ({
    accountId: t.exposeID('accountId'),
    folder: t.exposeString('folder'),
    folderName: t.exposeString('folderName'),
    ...summaryFields(t as unknown as Parameters<typeof summaryFields>[0]),
  }),
});

const MailSearchPage = builder.objectRef<{ messages: searches.MailSearchHit[]; total: number }>('MailSearchPage').implement({
  fields: (t) => ({
    messages: t.field({ type: [MailSearchHit], resolve: (page) => page.messages }),
    total: t.exposeInt('total'),
    pageSize: t.int({ resolve: () => reader.PAGE_SIZE }),
  }),
});

/**
 * Fields of a search folder: its label and main criteria required for a new one (`required`), or every one optional
 * for a change of some of them (omitted: unchanged).
 * @param {InputFields} t Field builder.
 * @param {R} required Whether the label and main criteria are required.
 * @returns {object} Fields.
 */
const mailSearchFields = <R extends boolean>(t: InputFields, required: R) => ({
  label: t.string({ required }),
  accountIds: t.idList({ required }),
  scope: t.string({ required, description: 'inbox, all or folder.' }),
  folder: t.string({ description: 'Folder path, with the folder scope.' }),
  state: t.string({ required, description: 'all, todo or done.' }),
  labelIds: t.idList({ required }),
  unread: t.boolean({ required }),
  text: t.string({ required }),
  from: t.string(),
  to: t.string(),
  subject: t.string(),
  body: t.string(),
  since: t.field({ type: 'Date' }),
  until: t.field({ type: 'Date' }),
  attachments: t.boolean(),
  projectId: t.id({ description: 'Only the mails linked to this project (the sent ones too).' }),
});

const MailSearchInput = builder.inputType('MailSearchInput', { fields: (t) => mailSearchFields(t, true) });

const MailSearchPatch = builder.inputType('MailSearchPatch', {
  description: 'Changes of a search folder (omitted fields unchanged; a null optional criterion: none).',
  fields: (t) => mailSearchFields(t, false),
});

builder.queryFields((t) => ({
  mailAccounts: t.prismaField({
    type: ['MailAccount'],
    resolve: (query) => prisma.mailAccount.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  mailFolders: t.field({
    type: [MailFolder],
    args: { accountId: t.arg.id({ required: true }) },
    resolve: (_root, { accountId }) => reader.listFolders(accountId),
  }),
  mailMessages: t.field({
    type: MailPage,
    description: 'A page of a folder, latest first (optionally the unread messages only).',
    args: {
      accountId: t.arg.id({ required: true }),
      folder: t.arg.string({ required: true }),
      page: t.arg.int({ required: true }),
      search: t.arg.string(),
      unread: t.arg.boolean(),
      state: t.arg.string({ description: 'all (default), todo or done.' }),
      sort: t.arg.string({ description: 'date (default), correspondent, subject or size.' }),
      ascending: t.arg.boolean({ description: 'Ascending order (descending by default).' }),
    },
    resolve: (_root, { accountId, folder, page, search, unread, state, sort, ascending }) =>
      reader.listMessages(accountId, folder, Math.max(0, page), search ?? '', unread ?? false, state === 'todo' || state === 'done' ? state : 'all', {
        by: mailSortBy(sort),
        ascending: ascending ?? false,
      }),
  }),
  mailSearches: t.prismaField({
    type: ['MailSearch'],
    resolve: (query) => prisma.mailSearch.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  mailSearchResults: t.field({
    type: MailSearchPage,
    description: 'A page of the mails of a search folder, latest first.',
    args: { id: t.arg.id({ required: true }), page: t.arg.int({ required: true }) },
    resolve: (_root, { id, page }) => searches.searchResults(id, Math.max(0, page)),
  }),
  mailAdvancedSearch: t.field({
    type: MailSearchPage,
    description: 'A page of the mails matching criteria (shared mail search criteria; a project: its linked mails, in every folder), latest first by default; not saved.',
    args: {
      criteria: t.arg({ type: 'JSON', required: true }),
      page: t.arg.int({ required: true }),
      sort: t.arg.string({ description: 'date (default), correspondent or subject.' }),
      ascending: t.arg.boolean({ description: 'Ascending order (descending by default).' }),
    },
    resolve: (_root, { criteria, page, sort, ascending }) => searches.advancedSearch(criteria, Math.max(0, page), { by: mailSearchSortBy(sort), ascending: ascending ?? false }),
  }),
  mailLabels: t.prismaField({
    type: ['MailLabel'],
    resolve: (query) => prisma.mailLabel.findMany({ ...query, orderBy: BY_POSITION }),
  }),
  scheduledMails: t.prismaField({
    type: ['ScheduledMail'],
    description: 'Mails waiting to be sent, and those that failed.',
    resolve: (query) => prisma.scheduledMail.findMany({ ...query, where: { status: { in: ['PENDING', 'SENDING', 'FAILED'] } }, orderBy: { sendAt: 'asc' } }),
  }),
  mailMessage: t.field({
    type: MailView,
    description: 'Opens a message (and marks it as read).',
    args: { accountId: t.arg.id({ required: true }), folder: t.arg.string({ required: true }), uid: t.arg.int({ required: true }) },
    resolve: (_root, { accountId, folder, uid }) => reader.readMessage(accountId, folder, uid),
  }),
  mailDraft: t.field({
    type: MailDraft,
    description: 'Opens a draft to go on writing it.',
    args: { accountId: t.arg.id({ required: true }), folder: t.arg.string({ required: true }), uid: t.arg.int({ required: true }) },
    resolve: (_root, { accountId, folder, uid }) => drafts.readDraft(accountId, folder, uid),
  }),
  todoMailCount: t.int({
    description: 'Mails to do (not marked as done) of every account, in every folder but drafts, sent, archive, junk and trash.',
    resolve: () => reader.todoMails(),
  }),
  unreadMailCount: t.int({
    description: 'Unread mails in the inbox of every account.',
    resolve: () => reader.unreadInboxes(),
  }),
  projectMails: t.prismaField({
    type: ['MailMessage'],
    description: 'Mails linked to a project, latest first.',
    args: { projectId: t.arg.id({ required: true }) },
    resolve: (query, _root, { projectId }) => prisma.mailMessage.findMany({ ...query, where: { projectId }, orderBy: { date: 'desc' } }),
  }),
  mailDeletion: t.field({
    type: MailDeletion,
    description: 'What deleting mails would do: moved to the trash, or deleted for good with some comments.',
    args: { accountId: t.arg.id({ required: true }), folder: t.arg.string({ required: true }), uids: t.arg.intList({ required: true }) },
    resolve: (_root, { accountId, folder, uids }) => reader.mailDeletion(accountId, folder, uids),
  }),
  mailFolderLostComments: t.int({
    description: 'Number of comments lost with a folder deleted (its mails and those of its sub-folders).',
    args: { accountId: t.arg.id({ required: true }), path: t.arg.string({ required: true }) },
    resolve: (_root, { accountId, path }) => organize.folderLostComments(accountId, path),
  }),
  keptProjectMails: t.idList({
    description: 'Copies of the mails of a project kept in Ordo only (no mail account, or the mail gone from the server): shown from their copy.',
    args: { projectId: t.arg.id({ required: true }) },
    resolve: (_root, { projectId }) => searches.keptMailCopies(projectId),
  }),
}));

builder.mutationFields((t) => {
  /**
   * Arguments naming mails of a folder.
   * @returns {object} Account, folder and UIDs.
   */
  const mailsArgs = () => ({ accountId: t.arg.id({ required: true }), folder: t.arg.string({ required: true }), uids: t.arg.intList({ required: true }) });
  return {
    testMailAccount: t.boolean({
      description: 'Connects to the IMAP and SMTP servers; empty passwords use those saved for `id`.',
      args: { input: t.arg({ type: MailAccountInput, required: true }), id: t.arg.id() },
      resolve: (_root, { input, id }) => done(accounts.testMailAccount({ ...input, id: id ?? undefined })),
    }),
    createMailAccount: t.prismaField({
      type: 'MailAccount',
      args: { input: t.arg({ type: MailAccountInput, required: true }) },
      resolve: async (query, _root, { input }) => reloaded(prisma.mailAccount, query, accounts.createMailAccount(input)),
    }),
    updateMailAccount: t.prismaField({
      type: 'MailAccount',
      description: 'Changes some settings of an account, checked as the whole account; gives it back as saved.',
      args: { id: t.arg.id({ required: true }), input: t.arg({ type: MailAccountPatch, required: true }) },
      resolve: async (query, _root, { id, input }) => reloaded(prisma.mailAccount, query, accounts.updateMailAccount(id, patchOf(input, []))),
    }),
    setMailSignature: t.prismaField({
      type: 'MailAccount',
      args: { id: t.arg.id({ required: true }), signature: t.arg.string({ required: true }) },
      resolve: async (query, _root, { id, signature }) => reloaded(prisma.mailAccount, query, accounts.setMailSignature(id, signature)),
    }),
    deleteMailAccount: t.boolean({
      args: { id: t.arg.id({ required: true }) },
      resolve: (_root, { id }) => done(accounts.deleteMailAccount(id)),
    }),
    moveMailAccount: t.boolean({
      args: { id: t.arg.id({ required: true }), index: t.arg.int({ required: true }) },
      resolve: (_root, { id, index }) => done(accounts.moveMailAccount(id, index)),
    }),
    setMailSeen: t.boolean({
      args: { ...mailsArgs(), seen: t.arg.boolean({ required: true }) },
      resolve: (_root, { accountId, folder, uids, seen }) => done(reader.setSeen(accountId, folder, uids, seen)),
    }),
    markMails: t.boolean({
      description: 'Adds or removes a flag (labelId and on), or sets the done state (done), on mails.',
      args: { ...mailsArgs(), labelId: t.arg.id(), on: t.arg.boolean(), done: t.arg.boolean() },
      resolve: (_root, { accountId, folder, uids, labelId, on, done: isDone }) =>
        done(organize.markMails(accountId, folder, uids, labelId ? { labelId: labelId, on: on ?? true } : { done: isDone ?? true })),
    }),
    reportMailSpam: t.string({
      description: 'Reports mails as spam (to the junk folder) or not (back to the inbox); returns the folder they are in.',
      args: { ...mailsArgs(), spam: t.arg.boolean({ required: true }) },
      resolve: (_root, { accountId, folder, uids, spam }) => organize.reportSpam(accountId, folder, uids, spam),
    }),
    moveMails: t.boolean({
      args: { ...mailsArgs(), target: t.arg.string({ required: true }) },
      resolve: (_root, { accountId, folder, uids, target }) => done(organize.moveMails(accountId, folder, uids, target)),
    }),
    createMailFolder: t.string({
      description: 'Creates a folder (under another one, or at the top); returns its path.',
      args: { accountId: t.arg.id({ required: true }), parent: t.arg.string(), name: t.arg.string({ required: true }) },
      resolve: (_root, { accountId, parent, name }) => organize.createFolder(accountId, parent ?? null, name),
    }),
    renameMailFolder: t.string({
      description: 'Renames a folder; returns its new path.',
      args: { accountId: t.arg.id({ required: true }), path: t.arg.string({ required: true }), name: t.arg.string({ required: true }) },
      resolve: (_root, { accountId, path, name }) => organize.renameFolder(accountId, path, name),
    }),
    moveMailFolder: t.string({
      description: 'Moves a folder (and its sub-folders) under another one, or to the top; returns its new path.',
      args: { accountId: t.arg.id({ required: true }), path: t.arg.string({ required: true }), parent: t.arg.string() },
      resolve: (_root, { accountId, path, parent }) => organize.moveFolder(accountId, path, parent ?? null),
    }),
    deleteMailFolder: t.boolean({
      description: 'Deletes a folder and its mails.',
      args: { accountId: t.arg.id({ required: true }), path: t.arg.string({ required: true }) },
      resolve: (_root, { accountId, path }) => done(organize.deleteFolder(accountId, path)),
    }),
    createMailSearch: t.prismaField({
      type: 'MailSearch',
      description: 'Creates a search folder; gives it as saved.',
      args: { input: t.arg({ type: MailSearchInput, required: true }) },
      resolve: (query, _root, { input }) => reloaded(prisma.mailSearch, query, searches.createSearch(unchecked(input))),
    }),
    updateMailSearch: t.prismaField({
      type: 'MailSearch',
      description: 'Changes some fields of a search folder, checked as the whole folder; gives it back as saved.',
      args: { id: t.arg.id({ required: true }), input: t.arg({ type: MailSearchPatch, required: true }) },
      resolve: (query, _root, { id, input }) =>
        reloaded(prisma.mailSearch, query, searches.updateSearch(id, unchecked(patchOf(input, ['folder', 'from', 'to', 'subject', 'body', 'since', 'until', 'attachments', 'projectId'])))),
    }),
    deleteMailSearch: t.boolean({
      args: { id: t.arg.id({ required: true }) },
      resolve: (_root, { id }) => done(searches.deleteSearch(id)),
    }),
    scheduleMail: t.prismaField({
      type: 'ScheduledMail',
      description: 'Schedules a mail (built now, sent at its time); its draft is removed; gives the scheduled mail as saved.',
      args: { input: t.arg({ type: SendMailInput, required: true }), sendAt: t.arg({ type: 'DateTime', required: true }) },
      resolve: (query, _root, { input, sendAt }) => reloaded(prisma.scheduledMail, query, scheduled.scheduleMail(input, sendAt)),
    }),
    sendScheduledMail: t.boolean({
      description: 'Sends a scheduled (or failed) mail now.',
      args: { id: t.arg.id({ required: true }) },
      resolve: (_root, { id }) => done(scheduled.sendScheduled(id)),
    }),
    cancelScheduledMail: t.boolean({
      description: 'Cancels a scheduled mail: it goes back to the drafts.',
      args: { id: t.arg.id({ required: true }) },
      resolve: (_root, { id }) => done(scheduled.cancelScheduled(id)),
    }),
    deleteMails: t.field({
      type: TrashedMails,
      description: 'Moves mails to the trash (deletes them for good from the trash); returns those moved to the trash, to put them back.',
      args: mailsArgs(),
      resolve: (_root, { accountId, folder, uids }) => reader.deleteMessages(accountId, folder, uids),
    }),
    restoreMails: t.int({
      description: 'Puts mails moved to the trash back into the folder they come from (a deletion undone); returns how many.',
      args: {
        accountId: t.arg.id({ required: true }),
        folder: t.arg.string({ required: true }),
        uids: t.arg.intList({ required: true }),
        uidValidity: t.arg.string(),
        messageIds: t.arg.stringList({ required: true }),
      },
      resolve: (_root, { accountId, folder, uids, uidValidity, messageIds }) => reader.restoreMessages(accountId, folder, { uids, uidValidity: uidValidity ?? null, messageIds }),
    }),
    linkMail: t.prismaField({
      type: 'MailMessage',
      description: 'Links a mail to a project (a copy is kept in Ordo).',
      args: {
        accountId: t.arg.id({ required: true }),
        folder: t.arg.string({ required: true }),
        uid: t.arg.int({ required: true }),
        projectId: t.arg.id({ required: true }),
      },
      resolve: async (query, _root, { accountId, folder, uid, projectId }) =>
        reloaded(prisma.mailMessage, query, linked.linkMessage(accountId, folder, uid, projectId)),
    }),
    unlinkMail: t.boolean({
      args: { id: t.arg.id({ required: true }) },
      resolve: (_root, { id }) => done(linked.unlinkMail(id)),
    }),
    saveMailDraft: t.field({
      type: SavedDraft,
      description: 'Saves a draft in the drafts folder of its account, replacing its previous version.',
      args: { input: t.arg({ type: SaveDraftInput, required: true }) },
      resolve: (_root, { input }) => drafts.saveDraft(input),
    }),
    deleteMailDraft: t.boolean({
      description: 'Deletes a draft for good.',
      args: { location: t.arg({ type: MailLocationInput, required: true }) },
      resolve: (_root, { location }) => done(drafts.deleteDraft(location.accountId, location.folder, location.uid)),
    }),
    sendMail: t.idList({
      description: 'Sends a mail; returns the projects it was linked to.',
      args: { input: t.arg({ type: SendMailInput, required: true }) },
      resolve: async (_root, { input }) => (await sendMail(input)).projectIds,
    }),
  };
});

// Deleting a flag also takes it off the marks kept in Ordo.
labelMutations('MailLabel', organize.mailLabels);
