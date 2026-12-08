import { useTreasuryEntrySearch } from '../api';
import { linkCandidates, type LinkCandidate, type LinkCandidateOptions } from '../lib/lines';

/**
 * Lines and whole entries found by a search, to link (`linkCandidates`).
 * @param {string} search Text searched (2 characters at least).
 * @param {LinkCandidateOptions} options Options (`linkCandidates`).
 * @returns {LinkCandidate[]} Candidates.
 */
export function useLinkCandidates(search: string, options: LinkCandidateOptions): LinkCandidate[] {
  const { data: found } = useTreasuryEntrySearch(search);
  return linkCandidates(found ?? [], options);
}
