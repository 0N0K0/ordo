import { fromCents, lineCents } from '@ordo/shared';
import { useTreasuryEntrySearch } from '../api';
import { linkKey, type LineLink, type LinkCandidate, type SplitTargetKind } from '../lib/lines';

/**
 * Lines and whole entries found by a search, to link: not the entry edited (the other lines of the line edited, `lineId`,
 * yes), nor linked already. A split entry is
 * linked through its lines (when lines may be linked), an entry without lines as a whole. To choose the entry others go
 * into the split of (`into`): each as a whole, split or not, actual entries only (`actual`), or forecasts not repeated
 * too (`notRepeated`: entries copied).
 * @param {string} search Text searched (2 characters at least).
 * @param {object} options Options.
 * @param {string | null} options.entryId Entry edited (its own lines are left out, but for a line edited).
 * @param {string | null} [options.lineId=null] Line edited: the other lines of its entry are offered. Optional. Default = none.
 * @param {readonly Pick<LineLink, 'kind' | 'id'>[]} options.links Links already made (entries left out).
 * @param {boolean} [options.lines=true] Lines of other entries may be linked. Optional. Default = true.
 * @param {SplitTargetKind | null} [options.into=null] Entries as a whole, split ones too, of this kind. Optional. Default = links.
 * @returns {LinkCandidate[]} Candidates.
 */
export function useLinkCandidates(
  search: string,
  {
    entryId,
    lineId = null,
    links,
    lines = true,
    into = null,
  }: { entryId: string | null; lineId?: string | null; links: readonly Pick<LineLink, 'kind' | 'id'>[]; lines?: boolean; into?: SplitTargetKind | null },
): LinkCandidate[] {
  const { data: found } = useTreasuryEntrySearch(search);
  const linked = new Set(links.map(linkKey));
  return (found ?? [])
    .filter((item) => (item.id !== entryId || lineId !== null) && (!into || item.status === 'ACTUAL' || (into === 'notRepeated' && item.recurrence == null)))
    .flatMap((item): LinkCandidate[] => {
      const base = { entryLabel: item.label, date: item.date, accountLabel: item.accountLabel };
      const own = item.id === entryId;
      if (!own && (!item.lines.length || into)) return [{ ...base, kind: 'entry', id: item.id, label: null, amount: item.amount }];
      return lines
        ? item.lines.filter((other) => other.id !== lineId).map((other) => ({ ...base, kind: 'line', id: other.id, label: other.label ?? null, amount: fromCents(lineCents(item.amount, other)) }))
        : [];
    })
    .filter((link) => !linked.has(linkKey(link)));
}
