import type { ItemLink } from '@ordo/shared';
import type { ReactNode } from 'react';
import type { YesNoIcons, YesNoLabels } from '../data-table/table/data-table';

/**
 * A line of the read preview of an item: the name of a field and its values, one under the other (« Assignés » : Alice,
 * Bob); no name for a yes / no, told by its square read icon and the name of its value (« Occupé(e) », « Libre »);
 * links of the item opened in a new tab; or what a reading component of the item draws (its documents, its sheets…).
 */
export interface PreviewLine {
  /** Name of the field; null: the values say it alone (a yes / no by the name of its value). */
  label: string | null;
  values: readonly string[];
  /** Links of the item (« Liens »), shown as links. Optional. */
  links?: readonly ItemLink[];
  /** A yes / no: its square read icon (`YesNoIcon`) before the name of its value. Optional. */
  yesNo?: { value: boolean; labels?: YesNoLabels; icons?: YesNoIcons };
  /** What a reading component draws (documents as badges, sheets, shopping lists), given only when it has something. Optional. */
  content?: ReactNode;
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
    .map((group) => ({ ...group, lines: group.lines.filter((line) => line.values.some((value) => value.trim()) || Boolean(line.links?.length) || Boolean(line.content)) }))
    .filter((group) => group.lines.length > 0);
}

/**
 * Groups with lines added at the end of one of them (what reading components draw: documents, sheets, shopping lists);
 * a group not found is added with them.
 * @param {readonly PreviewGroup[]} groups Groups.
 * @param {string} title Title of the group.
 * @param {readonly PreviewLine[]} lines Lines added.
 * @returns {PreviewGroup[]} Groups.
 */
export function withLines(groups: readonly PreviewGroup[], title: string, lines: readonly PreviewLine[]): PreviewGroup[] {
  if (!lines.length) return [...groups];
  if (!groups.some((group) => group.title === title)) return [...groups, { title, lines }];
  return groups.map((group) => (group.title === title ? { ...group, lines: [...group.lines, ...lines] } : group));
}

/**
 * Whether a preview shows the comments of its item: only when it has some (no comment: no section, nothing said).
 * @param {readonly unknown[] | undefined} comments Comments loaded (none while they load).
 * @returns {boolean} Shown.
 */
export const commentsShown = (comments: readonly unknown[] | undefined): boolean => Boolean(comments?.length);
