// Links of the treasury: between two entries (`TreasuryEntryLink`), between two lines (`TreasuryLineLink`), each stored
// once from either side (`from` → `to`) and read both ways, and from a line to a whole entry (`TreasuryLineEntryLink`).

/** What is read of the links of an entry: the entries it links, those linking it, and the lines linking it. */
export const ENTRY_LINKS = {
  links: { select: { toId: true } },
  linkedBy: { select: { fromId: true } },
  linkedByLines: { select: { lineId: true } },
} as const;

/** What is read of the links of a line: the lines it links, those linking it, and the whole entries it links. */
export const LINE_LINKS = {
  links: { select: { toId: true } },
  linkedBy: { select: { fromId: true } },
  linkedEntries: { select: { entryId: true } },
} as const;

/** Links of an entry to entries, or of a line to lines, as read (`ENTRY_LINKS`, `LINE_LINKS`). */
export interface LinksBothWays {
  /** Links stored from it. */
  links: readonly { toId: string }[];
  /** Links stored from the other side. */
  linkedBy: readonly { fromId: string }[];
}

/**
 * Ids of the entries an entry is linked to, or of the lines a line is linked to, whichever side stores the link, each
 * once (a link stored both ways, from older data, is one link).
 * @param {LinksBothWays} row Entry or line, read with its links.
 * @returns {string[]} Ids.
 */
export const linkedBothWays = (row: LinksBothWays): string[] => [...new Set([...row.links.map((link) => link.toId), ...row.linkedBy.map((link) => link.fromId)])];

/**
 * Ids of the lines linked to an entry as a whole (`ENTRY_LINKS`).
 * @param {{ linkedByLines: readonly { lineId: string }[] }} entry Entry, read with its links.
 * @returns {string[]} Line ids.
 */
export const linkingLineIds = (entry: { linkedByLines: readonly { lineId: string }[] }): string[] => entry.linkedByLines.map((link) => link.lineId);

/**
 * Ids of the whole entries a line is linked to (`LINE_LINKS`).
 * @param {{ linkedEntries: readonly { entryId: string }[] }} line Line, read with its links.
 * @returns {string[]} Entry ids.
 */
export const lineEntryIds = (line: { linkedEntries: readonly { entryId: string }[] }): string[] => line.linkedEntries.map((link) => link.entryId);
