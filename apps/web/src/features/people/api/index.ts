import type { QueryClient } from '@tanstack/react-query';
import type { ContributorLinkValues } from '@ordo/shared';
import { birthdaysQueryKey, tasksQueryKey } from '../../../api/query-keys';
import { patchQuery, touchedKeys, useInvalidatingMutation } from '../../../api/mutation';
import { execute } from '../../../api/graphql-client';
import { replacedById } from '../../../lib/sets';
import { graphql } from '../../../graphql';
import type { ContributorFieldsFragment, TasksDataQuery } from '../../../graphql/graphql';
import { accountingQueryKey } from '../../accounting/api';
import { routinesKey } from '../../routines/api';
import { useTasksData } from '../../tasks/api';
import { withLossConfirmation } from '../../time/components/confirm-loss';
import { linkLossDialog, type LinkLoss } from '../lib/link-loss';

export type Contributor = ContributorFieldsFragment;

graphql(`
  fragment ContributorFields on Contributor {
    id
    archived
    name
    handle
    avatarUrl
    isMe
    projectIds
    link
    relationId
    contactId
    linkName
    birthDate
    birthdayReminders {
      ...ReminderFields
    }
    emails
    phones
    keptDetails
  }
`);

const CreateContributorDocument = graphql(`
  mutation CreateContributor($input: ContributorInput!, $confirmLoss: Boolean) {
    createContributor(input: $input, confirmLoss: $confirmLoss) {
      ...ContributorFields
    }
  }
`);

const UpdateContributorDocument = graphql(`
  mutation UpdateContributor($id: ID!, $input: ContributorUpdateInput!, $confirmLoss: Boolean) {
    updateContributor(id: $id, input: $input, confirmLoss: $confirmLoss) {
      ...ContributorFields
    }
  }
`);

const SetProjectContributorsDocument = graphql(`
  mutation SetProjectContributors($projectId: ID!, $contributorIds: [ID!]!) {
    setProjectContributors(projectId: $projectId, contributorIds: $contributorIds)
  }
`);

const DeleteContributorDocument = graphql(`
  mutation DeleteContributor($id: ID!, $confirmLoss: Boolean) {
    deleteContributor(id: $id, confirmLoss: $confirmLoss)
  }
`);

/**
 * Writes a contributor as saved in the task data (its contributors).
 * @param {QueryClient} queryClient Query client.
 * @param {ContributorFieldsFragment} contributor Contributor saved.
 * @returns {void}
 */
export const writeContributor = (queryClient: QueryClient, contributor: ContributorFieldsFragment) =>
  patchQuery<TasksDataQuery>(queryClient, tasksQueryKey, (data) => ({ ...data, contributors: replacedById(data.contributors, contributor) }));

/**
 * Contributors of the workspace, loaded with the task data (one request: `TasksData`).
 * @returns {Contributor[] | undefined} Contributors, once loaded.
 */
export function useContributors(): Contributor[] | undefined {
  return useTasksData().data?.contributors;
}

/**
 * Creates, updates or deletes a contributor.
 * @returns {object} Contributor mutations.
 */
export function useContributorMutations() {
  // Its birthday added, moved or gone (its link: a membership, a relation): the occurrences of routines lost are
  // confirmed first, as for a change of schedule (with the details of a member a link to a relation or a contact erases), and the routines refreshed with the tasks (the birthdays and the
  // tasks doable now are under them), the members and relations (treasury) with them.
  const people = { invalidate: [tasksQueryKey, routinesKey, accountingQueryKey] };
  return {
    create: useInvalidatingMutation(
      async (input: { name: string; handle: string; avatar?: File | null; projectIds?: string[]; link?: ContributorLinkValues }) =>
        withLossConfirmation(async (confirmLoss) => (await execute(CreateContributorDocument, { input, confirmLoss })).createContributor),
      people,
    ),
    // Written from the answer; its name, handle and avatar reload only the members and relations (treasury) showing them,
    // and its name the birthdays.
    update: useInvalidatingMutation(
      async (variables: { id: string; input: { name?: string; handle?: string; avatar?: File | null; removeAvatar?: boolean; projectIds?: string[]; link?: ContributorLinkValues } }) =>
        withLossConfirmation<ContributorFieldsFragment, LinkLoss>(async (confirmLoss) => (await execute(UpdateContributorDocument, { ...variables, confirmLoss })).updateContributor, linkLossDialog),
      {
        invalidate: ({ input }) => touchedKeys(input, { name: [accountingQueryKey, birthdaysQueryKey], handle: [accountingQueryKey], avatar: [accountingQueryKey], removeAvatar: [accountingQueryKey] }, people.invalidate),
        holds: [tasksQueryKey],
        written: (queryClient, contributor) => writeContributor(queryClient, contributor),
      },
    ),
    // Members and relations (treasury) follow: a relation loses its contributor.
    remove: useInvalidatingMutation(async (variables: { id: string }) => withLossConfirmation(async (confirmLoss) => (await execute(DeleteContributorDocument, { ...variables, confirmLoss })).deleteContributor), {
      invalidate: people.invalidate,
    }),
    setProjectContributors: useInvalidatingMutation(
      async (variables: { projectId: string; contributorIds: string[] }) => (await execute(SetProjectContributorsDocument, variables)).setProjectContributors,
      { invalidate: [tasksQueryKey] },
    ),
  };
}
