import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useInvalidatingMutation } from '../../../api/mutation';
import { useMemo } from 'react';
import { graphql } from '../../../graphql';
import type { CommentTarget, MailLocationInput } from '../../../graphql/graphql';
import { execute } from '../../../api/graphql-client';
import { tasksQueryKey, treasurySettingsKey } from '../../../api/query-keys';

export type { CommentTarget };

/** Root key of the comments queries (lists and counts). */
export const commentsKey = ['comments'] as const;

const CommentsDocument = graphql(`
  query Comments($target: CommentTarget!, $id: String!, $occurrenceDate: Date) {
    comments(target: $target, id: $id, occurrenceDate: $occurrenceDate) {
      id
      body
      createdAt
      githubAuthor
    }
  }
`);

const CommentCountsDocument = graphql(`
  query CommentCounts($target: CommentTarget!, $ids: [String!]!) {
    commentCounts(target: $target, ids: $ids) {
      id
      count
    }
  }
`);

const AddCommentDocument = graphql(`
  mutation AddComment($target: CommentTarget!, $id: String!, $body: String!, $occurrenceDate: Date, $mail: MailLocationInput, $mailCopyId: ID) {
    addComment(target: $target, id: $id, body: $body, occurrenceDate: $occurrenceDate, mail: $mail, mailCopyId: $mailCopyId) {
      id
    }
  }
`);

const UpdateCommentDocument = graphql(`
  mutation UpdateComment($id: ID!, $body: String!) {
    updateComment(id: $id, body: $body) {
      id
    }
  }
`);

const DeleteCommentDocument = graphql(`
  mutation DeleteComment($id: ID!) {
    deleteComment(id: $id)
  }
`);

/**
 * Comments of an item, oldest first; of one occurrence for a routine or an event.
 * @param {CommentTarget} target Kind of item.
 * @param {string | null} id Item (Message-ID for a mail); none: nothing loaded.
 * @param {string | null} [occurrenceDate] Occurrence of a routine or a recurring event (none: a one-off event). Optional.
 * @returns {UseQueryResult} Query state.
 */
export function useComments(target: CommentTarget, id: string | null, occurrenceDate: string | null = null) {
  return useQuery({
    queryKey: [...commentsKey, target, id, occurrenceDate],
    queryFn: async () => (await execute(CommentsDocument, { target, id: id!, occurrenceDate })).comments,
    enabled: id !== null,
  });
}

/**
 * Number of comments of items of a kind, by id (descriptions not counted).
 * @param {CommentTarget} target Kind of items.
 * @param {readonly string[]} ids Items; for routines and events, occurrence keys (`occurrenceKey`, the id alone for a one-off event).
 * @returns {Map<string, number>} Counts.
 */
export function useCommentCounts(target: CommentTarget, ids: readonly string[]): Map<string, number> {
  const sorted = [...new Set(ids)].sort();
  const { data } = useQuery({
    queryKey: [...commentsKey, 'counts', target, sorted],
    queryFn: async () => (await execute(CommentCountsDocument, { target, ids: sorted })).commentCounts,
    enabled: sorted.length > 0,
    placeholderData: (previous) => previous,
  });
  // The same map while the counts stay the same (a dependency of the tables).
  return useMemo(() => new Map((data ?? []).map((item) => [item.id, item.count])), [data]);
}

/** Queries of the items of a kind that hold their number of comments, refreshed along with the threads (`commentCount` of the tasks and of the treasury relations). */
const COUNTED_ON_ITEMS: Partial<Record<CommentTarget, QueryKey>> = { TASK: tasksQueryKey, RELATION: treasurySettingsKey };

/**
 * Adding, changing and deleting the comments of items of a kind (every count and thread refreshed after, and the items
 * that hold their number of comments).
 * @param {CommentTarget} target Kind of the items commented.
 * @returns {object} Mutations.
 */
export function useCommentMutations(target: CommentTarget) {
  const items = COUNTED_ON_ITEMS[target];
  const invalidate = items ? [commentsKey, items] : [commentsKey];
  return {
    add: useInvalidatingMutation((variables: { target: CommentTarget; id: string; body: string; occurrenceDate?: string | null; mail?: MailLocationInput | null }) => execute(AddCommentDocument, variables), {
      invalidate,
    }),
    update: useInvalidatingMutation((variables: { id: string; body: string }) => execute(UpdateCommentDocument, variables), { invalidate }),
    remove: useInvalidatingMutation((id: string) => execute(DeleteCommentDocument, { id }), { invalidate }),
  };
}
