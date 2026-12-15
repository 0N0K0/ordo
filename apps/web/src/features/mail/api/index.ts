import { keepPreviousData, useIsFetching, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { patchQuery, useInvalidatingMutation, writeInLists } from '../../../api/mutation';
import { keptMailsKey, mailQueryKey, mailSearchResultsKey } from '../../../api/query-keys';
import { mailAccountTouchedKeys, mailSearchTouchedKeys } from '../lib/touched-keys';
import { replacedById } from '../../../lib/sets';
import { graphql } from '../../../graphql';
import type { DeleteMailsMutation, LinkedMailFieldsFragment, MailDraftQuery, SaveMailDraftInput, MailAccountFieldsFragment, MailAccountInput, MailViewFieldsFragment, SendMailInput } from '../../../graphql/graphql';
import type { MailSearchCriteria, MailSearchInput, MailSearchSortBy } from '@ordo/shared';
import { execute, executeLong } from '../../../api/graphql-client';
import { MAIL_CHECK_MS, requestMailCheck } from '../lib/mail-check';

export type MailAccount = MailAccountFieldsFragment;
export type MailView = MailViewFieldsFragment;
export type LinkedMail = LinkedMailFieldsFragment;
export type MailDraft = MailDraftQuery['mailDraft'];
/** Mails moved to the trash by a deletion (`deleteMails`): how many, and how to find them there to put them back. */
export type TrashedMails = DeleteMailsMutation['deleteMails'];
export type { MailAccountInput, SaveMailDraftInput, SendMailInput };

graphql(`
  fragment MailAccountFields on MailAccount {
    id
    archived
    label
    email
    displayName
    imapHost
    imapPort
    imapSecure
    imapUser
    smtpHost
    smtpPort
    smtpSecure
    smtpUser
    saveSent
    signature
  }
`);

graphql(`
  fragment MailViewFields on MailView {
    accountId
    folder
    uid
    labelIds
    done
    messageId
    inReplyTo
    references
    subject
    from {
      name
      address
    }
    to {
      name
      address
    }
    cc {
      name
      address
    }
    replyTo {
      name
      address
    }
    date
    html
    text
    attachments {
      index
      filename
      contentType
      size
      inline
    }
    linkedProjectIds
  }
`);

graphql(`
  fragment LinkedMailFields on LinkedMail {
    id
    projectId
    accountId
    messageId
    inReplyTo
    references
    subject
    from {
      name
      address
    }
    to {
      name
      address
    }
    cc {
      name
      address
    }
    date
    html
    text
    sent
    attachments {
      id
      filename
      size
      inline
      url
    }
  }
`);

const MailAccountsDocument = graphql(`
  query MailAccounts {
    mailAccounts {
      ...MailAccountFields
    }
  }
`);

const MailFoldersDocument = graphql(`
  query MailFolders($accountId: ID!) {
    mailFolders(accountId: $accountId) {
      path
      name
      specialUse
      unseen
      depth
      parent
      todo
    }
  }
`);

const MailMessagesDocument = graphql(`
  query MailMessages($accountId: ID!, $folder: String!, $page: Int!, $search: String, $unread: Boolean, $state: String, $sort: String, $ascending: Boolean) {
    mailMessages(accountId: $accountId, folder: $folder, page: $page, search: $search, unread: $unread, state: $state, sort: $sort, ascending: $ascending) {
      total
      pageSize
      messages {
        uid
        subject
        from {
          name
          address
        }
        to {
          name
          address
        }
        date
        seen
        flagged
        hasAttachments
        labelIds
        done
      }
    }
  }
`);

const MailMessageDocument = graphql(`
  query MailMessage($accountId: ID!, $folder: String!, $uid: Int!) {
    mailMessage(accountId: $accountId, folder: $folder, uid: $uid) {
      ...MailViewFields
    }
  }
`);

const UnreadMailCountDocument = graphql(`
  query UnreadMailCount {
    unreadMailCount
  }
`);

const TodoMailCountDocument = graphql(`
  query TodoMailCount {
    todoMailCount
  }
`);

const ProjectMailsDocument = graphql(`
  query ProjectMails($projectId: ID!) {
    projectMails(projectId: $projectId) {
      ...LinkedMailFields
    }
  }
`);

const KeptProjectMailsDocument = graphql(`
  query KeptProjectMails($projectId: ID!) {
    keptProjectMails(projectId: $projectId)
  }
`);

const TestMailAccountDocument = graphql(`
  mutation TestMailAccount($input: MailAccountInput!, $id: ID) {
    testMailAccount(input: $input, id: $id)
  }
`);

const CreateMailAccountDocument = graphql(`
  mutation CreateMailAccount($input: MailAccountInput!) {
    createMailAccount(input: $input) {
      id
    }
  }
`);

const UpdateMailAccountDocument = graphql(`
  mutation UpdateMailAccount($id: ID!, $input: MailAccountPatch!) {
    updateMailAccount(id: $id, input: $input) {
      ...MailAccountFields
    }
  }
`);

const SetMailSignatureDocument = graphql(`
  mutation SetMailSignature($id: ID!, $signature: String!) {
    setMailSignature(id: $id, signature: $signature) {
      ...MailAccountFields
    }
  }
`);

const DeleteMailAccountDocument = graphql(`
  mutation DeleteMailAccount($id: ID!) {
    deleteMailAccount(id: $id)
  }
`);

const MoveMailAccountDocument = graphql(`
  mutation MoveMailAccount($id: ID!, $index: Int!) {
    moveMailAccount(id: $id, index: $index)
  }
`);

const SetMailSeenDocument = graphql(`
  mutation SetMailSeen($accountId: ID!, $folder: String!, $uids: [Int!]!, $seen: Boolean!) {
    setMailSeen(accountId: $accountId, folder: $folder, uids: $uids, seen: $seen)
  }
`);

const DeleteMailsDocument = graphql(`
  mutation DeleteMails($accountId: ID!, $folder: String!, $uids: [Int!]!) {
    deleteMails(accountId: $accountId, folder: $folder, uids: $uids) {
      count
      uids
      uidValidity
      messageIds
    }
  }
`);

const RestoreMailsDocument = graphql(`
  mutation RestoreMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $uidValidity: String, $messageIds: [String!]!) {
    restoreMails(accountId: $accountId, folder: $folder, uids: $uids, uidValidity: $uidValidity, messageIds: $messageIds)
  }
`);

const MailDeletionDocument = graphql(`
  query MailDeletion($accountId: ID!, $folder: String!, $uids: [Int!]!) {
    mailDeletion(accountId: $accountId, folder: $folder, uids: $uids) {
      forGood
      lostComments
    }
  }
`);

const MailFolderLostCommentsDocument = graphql(`
  query MailFolderLostComments($accountId: ID!, $path: String!) {
    mailFolderLostComments(accountId: $accountId, path: $path)
  }
`);

const LinkMailDocument = graphql(`
  mutation LinkMail($accountId: ID!, $folder: String!, $uid: Int!, $projectId: ID!) {
    linkMail(accountId: $accountId, folder: $folder, uid: $uid, projectId: $projectId) {
      id
    }
  }
`);

const UnlinkMailDocument = graphql(`
  mutation UnlinkMail($id: ID!) {
    unlinkMail(id: $id)
  }
`);

const MailDraftDocument = graphql(`
  query MailDraft($accountId: ID!, $folder: String!, $uid: Int!) {
    mailDraft(accountId: $accountId, folder: $folder, uid: $uid) {
      accountId
      folder
      uid
      to {
        address
      }
      cc {
        address
      }
      bcc {
        address
      }
      subject
      html
      text
      inReplyTo
      references
      projectId
      attachments {
        index
        filename
        size
        inline
      }
    }
  }
`);

/**
 * Loads a draft to go on writing it.
 * @param {{ accountId: string, folder: string, uid: number }} location Draft.
 * @returns {Promise<MailDraft>} Draft.
 */
export async function fetchMailDraft(location: { accountId: string; folder: string; uid: number }): Promise<MailDraft> {
  return (await executeLong(MailDraftDocument, location)).mailDraft;
}

const SaveMailDraftDocument = graphql(`
  mutation SaveMailDraft($input: SaveMailDraftInput!) {
    saveMailDraft(input: $input) {
      accountId
      folder
      uid
      attachments {
        index
        filename
        size
        inline
      }
    }
  }
`);

const DeleteMailDraftDocument = graphql(`
  mutation DeleteMailDraft($location: MailLocationInput!) {
    deleteMailDraft(location: $location)
  }
`);

const SendMailDocument = graphql(`
  mutation SendMail($input: SendMailInput!) {
    sendMail(input: $input)
  }
`);

const MailLabelsDocument = graphql(`
  query MailLabels {
    mailLabels {
      ...MailLabelFields
    }
  }
`);

graphql(`
  fragment MailLabelFields on MailLabel {
    id
    archived
    label
    color
    iconUrl
    position
  }
`);

const ScheduledMailsDocument = graphql(`
  query ScheduledMails {
    scheduledMails {
      id
      accountId
      sendAt
      subject
      to
      status
      error
    }
  }
`);

const MarkMailsDocument = graphql(`
  mutation MarkMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $labelId: ID, $on: Boolean, $done: Boolean) {
    markMails(accountId: $accountId, folder: $folder, uids: $uids, labelId: $labelId, on: $on, done: $done)
  }
`);

const ReportMailSpamDocument = graphql(`
  mutation ReportMailSpam($accountId: ID!, $folder: String!, $uids: [Int!]!, $spam: Boolean!) {
    reportMailSpam(accountId: $accountId, folder: $folder, uids: $uids, spam: $spam)
  }
`);

const MoveMailsDocument = graphql(`
  mutation MoveMails($accountId: ID!, $folder: String!, $uids: [Int!]!, $target: String!) {
    moveMails(accountId: $accountId, folder: $folder, uids: $uids, target: $target)
  }
`);

const CreateMailFolderDocument = graphql(`
  mutation CreateMailFolder($accountId: ID!, $parent: String, $name: String!) {
    createMailFolder(accountId: $accountId, parent: $parent, name: $name)
  }
`);

const RenameMailFolderDocument = graphql(`
  mutation RenameMailFolder($accountId: ID!, $path: String!, $name: String!) {
    renameMailFolder(accountId: $accountId, path: $path, name: $name)
  }
`);

const DeleteMailFolderDocument = graphql(`
  mutation DeleteMailFolder($accountId: ID!, $path: String!) {
    deleteMailFolder(accountId: $accountId, path: $path)
  }
`);

const CreateMailLabelDocument = graphql(`
  mutation CreateMailLabel($input: LabelColorInput!) {
    createMailLabel(input: $input) {
      id
    }
  }
`);

const UpdateMailLabelDocument = graphql(`
  mutation UpdateMailLabel($id: ID!, $input: LabelColorPatch!) {
    updateMailLabel(id: $id, input: $input) {
      ...MailLabelFields
    }
  }
`);

const DeleteMailLabelDocument = graphql(`
  mutation DeleteMailLabel($id: ID!) {
    deleteMailLabel(id: $id)
  }
`);

const ScheduleMailDocument = graphql(`
  mutation ScheduleMail($input: SendMailInput!, $sendAt: DateTime!) {
    scheduleMail(input: $input, sendAt: $sendAt)
  }
`);

const SendScheduledMailDocument = graphql(`
  mutation SendScheduledMail($id: ID!) {
    sendScheduledMail(id: $id)
  }
`);

const CancelScheduledMailDocument = graphql(`
  mutation CancelScheduledMail($id: ID!) {
    cancelScheduledMail(id: $id)
  }
`);

graphql(`
  fragment MailSearchFields on MailSearch {
    id
    label
    criteria
    position
  }
`);

const MailSearchesDocument = graphql(`
  query MailSearches {
    mailSearches {
      ...MailSearchFields
    }
  }
`);

const MailSearchResultsDocument = graphql(`
  query MailSearchResults($id: ID!, $page: Int!) {
    mailSearchResults(id: $id, page: $page) {
      total
      pageSize
      messages {
        accountId
        folder
        folderName
        uid
        subject
        from {
          name
          address
        }
        to {
          name
          address
        }
        date
        seen
        flagged
        hasAttachments
        labelIds
        done
      }
    }
  }
`);

const MailAdvancedSearchDocument = graphql(`
  query MailAdvancedSearch($criteria: JSON!, $page: Int!, $sort: String, $ascending: Boolean) {
    mailAdvancedSearch(criteria: $criteria, page: $page, sort: $sort, ascending: $ascending) {
      total
      pageSize
      messages {
        accountId
        folder
        folderName
        uid
        subject
        from {
          name
          address
        }
        to {
          name
          address
        }
        date
        seen
        flagged
        hasAttachments
        labelIds
        done
      }
    }
  }
`);

const MoveMailFolderDocument = graphql(`
  mutation MoveMailFolder($accountId: ID!, $path: String!, $parent: String) {
    moveMailFolder(accountId: $accountId, path: $path, parent: $parent)
  }
`);

const CreateMailSearchDocument = graphql(`
  mutation CreateMailSearch($input: MailSearchInput!) {
    createMailSearch(input: $input)
  }
`);

const UpdateMailSearchDocument = graphql(`
  mutation UpdateMailSearch($id: ID!, $input: MailSearchPatch!) {
    updateMailSearch(id: $id, input: $input) {
      ...MailSearchFields
    }
  }
`);

const DeleteMailSearchDocument = graphql(`
  mutation DeleteMailSearch($id: ID!) {
    deleteMailSearch(id: $id)
  }
`);

export type MailSearch = Awaited<ReturnType<typeof fetchSearches>>[number];

/**
 * Search folders.
 * @returns {Promise<object[]>} Searches, in order.
 */
async function fetchSearches() {
  return (await execute(MailSearchesDocument)).mailSearches;
}

export type MailLabel = Awaited<ReturnType<typeof fetchLabels>>[number];
export type ScheduledMail = Awaited<ReturnType<typeof fetchScheduled>>[number];

/**
 * Flags of mails.
 * @returns {Promise<object[]>} Flags, in order.
 */
async function fetchLabels() {
  return (await execute(MailLabelsDocument)).mailLabels;
}

/**
 * Scheduled mails (waiting or failed).
 * @returns {Promise<object[]>} Mails, by time.
 */
async function fetchScheduled() {
  return (await execute(ScheduledMailsDocument)).scheduledMails;
}

export { mailQueryKey };

/** Key of the mail accounts. */
const mailAccountsKey = [...mailQueryKey, 'accounts'];
/** Key of the search folders. */
const mailSearchesKey = [...mailQueryKey, 'searches'];
/** Key of the flags. */
const mailLabelsKey = [...mailQueryKey, 'labels'];

/**
 * Search folders.
 * @returns {UseQueryResult} Query state.
 */
export function useMailSearches() {
  return useQuery({ queryKey: mailSearchesKey, queryFn: fetchSearches });
}

/**
 * A page of the mails of a search folder, or of an advanced search, optionally sorted (fetched every 10 minutes).
 * @param {object | null} params Search (or criteria, and order) and page; null when none is open.
 * @returns {UseQueryResult} Query state.
 */
export function useMailSearchResults(params: { id: string; page: number } | { criteria: MailSearchCriteria; page: number; sort?: MailSearchSortBy; ascending?: boolean } | null) {
  return useQuery({
    queryKey: [...mailSearchResultsKey, params],
    queryFn: async () =>
      params && 'criteria' in params
        ? (await executeLong(MailAdvancedSearchDocument, { criteria: params.criteria, page: params.page, sort: params.sort, ascending: params.ascending })).mailAdvancedSearch
        : (await executeLong(MailSearchResultsDocument, params as { id: string; page: number })).mailSearchResults,
    enabled: params !== null,
    placeholderData: keepPreviousData,
    refetchInterval: MAIL_CHECK_MS,
    retry: false,
  });
}

/**
 * Search folders: create, update, delete.
 * @returns {object} Mutations.
 */
export function useMailSearchMutations() {
  return {
    create: useMailMutation(async (input: MailSearchInput) => (await execute(CreateMailSearchDocument, { input })).createMailSearch),
    // Some fields: the folder written from the answer; its criteria, its mails found again (its label, nothing).
    update: useInvalidatingMutation(async (variables: { id: string; input: Partial<MailSearchInput> }) => (await execute(UpdateMailSearchDocument, variables)).updateMailSearch, {
      invalidate: ({ input }) => mailSearchTouchedKeys(input),
      holds: [mailSearchesKey],
      written: (queryClient, search) => patchQuery<MailSearch[]>(queryClient, mailSearchesKey, (list) => replacedById(list, search)),
    }),
    remove: useMailMutation(async (id: string) => (await execute(DeleteMailSearchDocument, { id })).deleteMailSearch),
  };
}

/**
 * Flags of mails.
 * @returns {UseQueryResult} Query state.
 */
export function useMailLabels() {
  return useQuery({ queryKey: mailLabelsKey, queryFn: fetchLabels });
}

/**
 * Scheduled mails (refreshed every minute: they leave once sent).
 * @returns {UseQueryResult} Query state.
 */
export function useScheduledMails() {
  return useQuery({ queryKey: [...mailQueryKey, 'scheduled'], queryFn: fetchScheduled, refetchInterval: 60_000 });
}

/**
 * Configured mail accounts.
 * @returns {UseQueryResult} Query state.
 */
export function useMailAccounts() {
  return useQuery({
    queryKey: mailAccountsKey,
    queryFn: async () => (await execute(MailAccountsDocument)).mailAccounts,
  });
}

/**
 * Folders of an account, with their unread counts (fetched every 10 minutes).
 * @param {string | null} accountId Account.
 * @returns {UseQueryResult} Query state.
 */
export function useMailFolders(accountId: string | null) {
  return useQuery({
    queryKey: [...mailQueryKey, 'folders', accountId],
    queryFn: async () => (await executeLong(MailFoldersDocument, { accountId: accountId! })).mailFolders,
    enabled: accountId !== null,
    refetchInterval: MAIL_CHECK_MS,
    retry: false,
  });
}

/**
 * A page of a folder, latest first (fetched every 10 minutes).
 * @param {object | null} params Account, folder, page and search; null when nothing is selected.
 * @returns {UseQueryResult} Query state.
 */
export function useMailMessages(params: { accountId: string; folder: string; page: number; search: string; state?: 'all' | 'todo' | 'done'; sort?: string; ascending?: boolean } | null) {
  return useQuery({
    queryKey: [...mailQueryKey, 'messages', params],
    queryFn: async () => (await executeLong(MailMessagesDocument, params!)).mailMessages,
    enabled: params !== null,
    placeholderData: keepPreviousData,
    refetchInterval: MAIL_CHECK_MS,
    retry: false,
  });
}

/**
 * Unread mails of the inbox of every account, latest first (fetched every 10 minutes).
 * @param {string[]} accountIds Accounts.
 * @returns {{ data: { accountId: string, message: object }[] | undefined, isPending: boolean, error: Error | null }} Mails, loading state and first error.
 */
export function useUnreadMails(accountIds: string[]) {
  return useQueries({
    queries: accountIds.map((accountId) => ({
      queryKey: [...mailQueryKey, 'unread-messages', accountId],
      queryFn: async () => (await executeLong(MailMessagesDocument, { accountId, folder: 'INBOX', page: 0, search: '', unread: true })).mailMessages,
      refetchInterval: MAIL_CHECK_MS,
      retry: false,
    })),
    combine: (results) => ({
      // An unreachable account leaves out its mails, not the others.
      data: results.every((result) => result.data || result.error)
        ? results.flatMap((result, index) => (result.data?.messages ?? []).map((message) => ({ accountId: accountIds[index], message }))).sort((a, b) => b.message.date.localeCompare(a.message.date))
        : undefined,
      isPending: results.some((result) => result.isPending),
      error: results.find((result) => result.error)?.error ?? null,
    }),
  });
}

/**
 * A message read from the server (opening it marks it as read).
 * @param {object | null} params Account, folder and UID.
 * @returns {UseQueryResult} Query state.
 */
export function useMailMessage(params: { accountId: string; folder: string; uid: number } | null) {
  return useQuery({
    queryKey: [...mailQueryKey, 'message', params],
    queryFn: async () => (await executeLong(MailMessageDocument, params!)).mailMessage,
    enabled: params !== null,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/**
 * Unread mails in every inbox, for the sidebar (fetched every 10 minutes).
 * @param {boolean} enabled Whether accounts exist.
 * @returns {UseQueryResult} Query state.
 */
export function useUnreadMailCount(enabled: boolean) {
  return useQuery({
    queryKey: [...mailQueryKey, 'unread'],
    queryFn: async () => (await executeLong(UnreadMailCountDocument)).unreadMailCount,
    enabled,
    refetchInterval: MAIL_CHECK_MS,
    retry: false,
  });
}

/**
 * Mails to do in every account (every folder but drafts, sent, archive, junk and trash), for the sidebar
 * (fetched every 10 minutes).
 * @param {boolean} enabled Whether accounts exist.
 * @returns {UseQueryResult} Query state.
 */
export function useTodoMailCount(enabled: boolean) {
  return useQuery({
    queryKey: [...mailQueryKey, 'todo'],
    queryFn: async () => (await execute(TodoMailCountDocument)).todoMailCount,
    enabled,
    refetchInterval: MAIL_CHECK_MS,
    retry: false,
  });
}

/**
 * Mails linked to a project.
 * @param {string} projectId Project.
 * @returns {UseQueryResult} Query state.
 */
export function useProjectMails(projectId: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...mailQueryKey, 'project', projectId],
    queryFn: async () => (await execute(ProjectMailsDocument, { projectId })).projectMails,
  });
}

/**
 * Copies of the mails of a project kept in Ordo only (no box any more, or the mail gone from the server), latest first:
 * read from their copy.
 * @param {string} projectId Project.
 * @returns {LinkedMail[]} Copies (none while loading).
 */
export function useKeptProjectMails(projectId: string): LinkedMail[] {
  const { data: copies } = useProjectMails(projectId);
  // Every folder of its boxes read: not reloaded with the other mail queries (see keptMailsKey).
  const { data: kept } = useQuery({
    queryKey: [...keptMailsKey, projectId],
    queryFn: async () => new Set((await executeLong(KeptProjectMailsDocument, { projectId })).keptProjectMails),
    staleTime: MAIL_CHECK_MS,
    refetchOnWindowFocus: false,
  });
  return (copies ?? []).filter((copy) => kept?.has(copy.id));
}

/**
 * Mutation refreshing the mail data once done.
 * @param {(variables: TVariables) => Promise<TResult>} mutationFn Request.
 * @returns {UseMutationResult} Mutation state.
 */
function useMailMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  return useInvalidatingMutation(mutationFn, { invalidate: [mailQueryKey] });
}

/**
 * Mutation refreshing the mail data and the copies of the projects kept in Ordo only once done: what moves a mail out
 * of a box or back, or changes a copy (a mail sent may be copied into projects).
 * @param {(variables: TVariables) => Promise<TResult>} mutationFn Request.
 * @returns {UseMutationResult} Mutation state.
 */
function useMailMoveMutation<TVariables, TResult>(mutationFn: (variables: TVariables) => Promise<TResult>) {
  return useInvalidatingMutation(mutationFn, { invalidate: [mailQueryKey, keptMailsKey] });
}

/**
 * Mail account settings.
 * @returns {object} Mutations.
 */
export function useMailAccountMutations() {
  return {
    test: useMutation({
      mutationFn: async (variables: { input: MailAccountInput; id?: string }) => (await executeLong(TestMailAccountDocument, variables)).testMailAccount,
    }),
    create: useMailMutation(async (input: MailAccountInput) => (await executeLong(CreateMailAccountDocument, { input })).createMailAccount),
    // Some settings: the account written from the answer; its connection, every mail view reloaded (folders, mails).
    update: useInvalidatingMutation(async (variables: { id: string; input: Partial<MailAccountInput> }) => (await executeLong(UpdateMailAccountDocument, variables)).updateMailAccount, {
      invalidate: ({ input }) => mailAccountTouchedKeys(input),
      holds: [mailAccountsKey],
      written: (queryClient, account) => patchQuery<MailAccount[]>(queryClient, mailAccountsKey, (list) => replacedById(list, account)),
    }),
    // Its signature touches only its account: written from the answer, nothing reloaded.
    setSignature: useInvalidatingMutation(async (variables: { id: string; signature: string }) => (await execute(SetMailSignatureDocument, variables)).setMailSignature, {
      invalidate: [],
      holds: [mailAccountsKey],
      written: (queryClient, account) => patchQuery<MailAccount[]>(queryClient, mailAccountsKey, (list) => replacedById(list, account)),
    }),
    remove: useMailMoveMutation(async (id: string) => (await execute(DeleteMailAccountDocument, { id })).deleteMailAccount),
    move: useMailMutation(async (variables: { id: string; index: number }) => (await execute(MoveMailAccountDocument, variables)).moveMailAccount),
  };
}

/**
 * Actions on mails: read state, deletion (to the trash: the Message-IDs moved, to put them back with `restore`),
 * project links, sending.
 * @returns {object} Mutations.
 */
export function useMailActions() {
  return {
    setSeen: useMailMutation(async (variables: { accountId: string; folder: string; uids: number[]; seen: boolean }) => (await executeLong(SetMailSeenDocument, variables)).setMailSeen),
    remove: useMailMoveMutation(async (variables: { accountId: string; folder: string; uids: number[] }) => (await executeLong(DeleteMailsDocument, variables)).deleteMails),
    restore: useMailMoveMutation(
      async (variables: { accountId: string; folder: string } & Omit<TrashedMails, 'count'>) => (await executeLong(RestoreMailsDocument, variables)).restoreMails,
    ),
    link: useMailMoveMutation(async (variables: { accountId: string; folder: string; uid: number; projectId: string }) => (await executeLong(LinkMailDocument, variables)).linkMail),
    unlink: useMailMoveMutation(async (id: string) => (await execute(UnlinkMailDocument, { id })).unlinkMail),
    send: useMailMoveMutation(async (input: SendMailInput) => (await executeLong(SendMailDocument, { input })).sendMail),
    saveDraft: useMailMutation(async (input: SaveMailDraftInput) => (await executeLong(SaveMailDraftDocument, { input })).saveMailDraft),
    deleteDraft: useMailMutation(async (location: { accountId: string; folder: string; uid: number }) => (await executeLong(DeleteMailDraftDocument, { location })).deleteMailDraft),
    mark: useMailMutation(
      async (variables: { accountId: string; folder: string; uids: number[]; labelId?: string; on?: boolean; done?: boolean }) => (await executeLong(MarkMailsDocument, variables)).markMails,
    ),
    spam: useMailMoveMutation(async (variables: { accountId: string; folder: string; uids: number[]; spam: boolean }) => (await executeLong(ReportMailSpamDocument, variables)).reportMailSpam),
    move: useMailMoveMutation(async (variables: { accountId: string; folder: string; uids: number[]; target: string }) => (await executeLong(MoveMailsDocument, variables)).moveMails),
    schedule: useMailMoveMutation(async (variables: { input: SendMailInput; sendAt: string }) => (await execute(ScheduleMailDocument, variables)).scheduleMail),
    sendScheduled: useMailMoveMutation(async (id: string) => (await executeLong(SendScheduledMailDocument, { id })).sendScheduledMail),
    cancelScheduled: useMailMutation(async (id: string) => (await execute(CancelScheduledMailDocument, { id })).cancelScheduledMail),
  };
}

/**
 * What deleting mails would do, asked right before (not cached): moved to the trash, or deleted for good with some
 * comments.
 * @param {{ accountId: string, folder: string, uids: number[] }} mails Mails of a folder.
 * @returns {Promise<{ forGood: boolean, lostComments: number }>} Deletion.
 */
export async function fetchMailDeletion(mails: { accountId: string; folder: string; uids: number[] }): Promise<{ forGood: boolean; lostComments: number }> {
  return (await executeLong(MailDeletionDocument, mails)).mailDeletion;
}

/**
 * Number of comments lost with a folder deleted (its mails and those of its sub-folders), asked right before.
 * @param {{ accountId: string, path: string }} folder Folder.
 * @returns {Promise<number>} Comments.
 */
export async function fetchFolderLostComments(folder: { accountId: string; path: string }): Promise<number> {
  return (await executeLong(MailFolderLostCommentsDocument, folder)).mailFolderLostComments;
}

/**
 * Folders of an account: create, rename, delete.
 * @returns {object} Mutations.
 */
export function useMailFolderMutations() {
  return {
    create: useMailMutation(async (variables: { accountId: string; parent: string | null; name: string }) => (await executeLong(CreateMailFolderDocument, variables)).createMailFolder),
    rename: useMailMutation(async (variables: { accountId: string; path: string; name: string }) => (await executeLong(RenameMailFolderDocument, variables)).renameMailFolder),
    remove: useMailMoveMutation(async (variables: { accountId: string; path: string }) => (await executeLong(DeleteMailFolderDocument, variables)).deleteMailFolder),
    move: useMailMutation(async (variables: { accountId: string; path: string; parent: string | null }) => (await executeLong(MoveMailFolderDocument, variables)).moveMailFolder),
  };
}

/**
 * Flags of mails: create, update, delete.
 * @returns {object} Mutations.
 */
export function useMailLabelMutations() {
  return {
    create: useMailMutation(async (input: { label: string; color: string }) => (await execute(CreateMailLabelDocument, { input })).createMailLabel),
    // Its label or its color: the flag written from the answer, nothing reloaded (the mails show it from the flags).
    update: useInvalidatingMutation(async (variables: { id: string; input: Partial<{ label: string; color: string }> }) => (await execute(UpdateMailLabelDocument, variables)).updateMailLabel, {
      invalidate: [],
      holds: [mailLabelsKey],
      written: (queryClient, flag) => writeInLists(queryClient, mailLabelsKey, flag),
    }),
    remove: useMailMutation(async (id: string) => (await execute(DeleteMailLabelDocument, { id })).deleteMailLabel),
  };
}

/**
 * Fetches the mails now ("Relever"): the mail views reload (folders, lists, counts) and the new mails are announced.
 * @returns {{ refresh: () => void, fetching: boolean }} Fetch, and whether mails are being fetched.
 */
export function useMailRefresh() {
  const queryClient = useQueryClient();
  const fetching = useIsFetching({ queryKey: mailQueryKey }) > 0;
  return {
    refresh: () => {
      requestMailCheck();
      void queryClient.invalidateQueries({ queryKey: mailQueryKey });
    },
    fetching,
  };
}
