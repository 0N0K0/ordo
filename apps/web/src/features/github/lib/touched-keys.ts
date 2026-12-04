import type { QueryKey } from '@tanstack/react-query';
import type { GithubLinkPatch } from '../../../graphql/graphql';
import { touchedKeys } from '../../../lib/mutation';
import { tasksQueryKey } from '../../../lib/query-keys';

/**
 * Queries a change of some settings of the link of a project reloads besides the link written from its answer: its
 * iteration field, the tasks (its sprints are paired again with the iterations, by name); the others, nothing (they
 * act at the next sync).
 * @param {GithubLinkPatch} input Settings sent.
 * @returns {QueryKey[]} Keys.
 */
export function githubLinkTouchedKeys(input: GithubLinkPatch): QueryKey[] {
  return touchedKeys(input, { iterationFieldId: [tasksQueryKey] }, []);
}
