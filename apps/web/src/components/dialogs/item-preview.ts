import type { ItemLink } from '@ordo/shared';

/**
 * A line of the read preview of an item: the name of a field and its values, one under the other (« Assignés » : Alice,
 * Bob); no name for a yes / no told by the name of its value (« Occupé(e) », « Libre »); links of the item opened in a
 * new tab.
 */
export interface PreviewLine {
  /** Name of the field; null: the values say it alone (a yes / no by the name of its value). */
  label: string | null;
  values: readonly string[];
  /** Links of the item (« Liens »), shown as links. Optional. */
  links?: readonly ItemLink[];
}

/** A group of lines of the preview, titled as the group of its form (« Classement », « Parties prenantes »…). */
export interface PreviewGroup {
  /** Title of the group; null: lines of the header, under the title of the item (its project, its day and hours). */
  title: string | null;
  lines: readonly PreviewLine[];
}

/**
 * A line of the preview from its values: blank values left out (an empty value is not shown in a read view).
 * @param {string | null} label Name of the field (null: the values say it alone).
 * @param {readonly (string | null | undefined | false)[]} values Values (empty ones left out).
 * @returns {PreviewLine} Line.
 */
export function previewLine(label: string | null, values: readonly (string | null | undefined | false)[]): PreviewLine {
  return { label, values: values.filter((value): value is string => typeof value === 'string').map((value) => value.trim()).filter(Boolean) };
}

/**
 * What a preview shows of its groups: the lines with a value (or a link), the groups with a line; an empty value, or a
 * group with none, shows nothing (no « — »).
 * @param {readonly PreviewGroup[]} groups Groups, with their lines.
 * @returns {PreviewGroup[]} Groups shown.
 */
export function shownPreviewGroups(groups: readonly PreviewGroup[]): PreviewGroup[] {
  return groups
    .map((group) => ({ ...group, lines: group.lines.filter((line) => line.values.some((value) => value.trim()) || Boolean(line.links?.length)) }))
    .filter((group) => group.lines.length > 0);
}
