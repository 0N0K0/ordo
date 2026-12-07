import { Group, Stack, Text } from '@mantine/core';
import { Fragment, type ReactNode } from 'react';
import { YesNoIcon } from '../data-table/cells/YesNoIcon';
import { ItemLinks } from '../items/ItemLinks';
import { MarkdownView } from '../markdown/MarkdownView';
import type { ReferenceTargets } from '../markdown/remark-references';
import { PanelGroup } from '../panels/DetailLayout';
import { shownPreviewGroups, type PreviewGroup, type PreviewLine } from './item-preview';
import classes from './ItemPreview.module.css';

interface ItemPreviewProps {
  /** State button of the item (done or to do…), before its mentions. Optional. */
  status?: ReactNode;
  /** Mentions of the item (« Annulé », « Reporté », « Archivé », « Lecture seule »…), falsy ones left out. Optional. */
  badges?: readonly ReactNode[];
  /** Its lines, by group; the group without title first, under the header (its project, its day and hours). */
  groups: readonly PreviewGroup[];
  /** Description (markdown); empty: not shown. Optional. */
  description?: string | null;
  /** What the references of the description lead to. */
  targets: ReferenceTargets;
  /** Comments, read only, under their title. Optional. */
  comments?: { title: string; thread: ReactNode };
  /** Buttons of its footer (`FormActions`: « Fermer », then « Modifier »). */
  actions: ReactNode;
}

/**
 * Lines of a group: the name of each field, its values one under the other.
 * @param {{ lines: readonly PreviewLine[] }} props Lines.
 * @returns {JSX.Element} Lines.
 */
function PreviewLines({ lines }: { lines: readonly PreviewLine[] }) {
  return (
    <dl className={classes.lines}>
      {lines.map((line, index) => (
        // eslint-disable-next-line no-restricted-syntax -- lines of a preview, read only: its place is its key.
        <div key={`${line.label ?? ''}-${index}`} className={classes.line}>
          {line.label && (
            <Text component="dt" size="sm" c="dimmed" className={classes.label}>
              {line.label}
            </Text>
          )}
          <dd className={`${classes.values} ${line.label ? '' : classes.whole}`}>
            <Stack gap={2}>
              {line.values.map((value, position) =>
                line.yesNo ? (
                  // eslint-disable-next-line no-restricted-syntax -- values of a preview, read only: its place is its key.
                  <Group key={`${value}-${position}`} gap={6} wrap="nowrap">
                    <YesNoIcon value={line.yesNo.value} labels={line.yesNo.labels} icons={line.yesNo.icons} size={16} decorative />
                    <Text size="sm">{value}</Text>
                  </Group>
                ) : (
                  // eslint-disable-next-line no-restricted-syntax -- values of a preview, read only: its place is its key.
                  <Text key={`${value}-${position}`} size="sm">
                    {value}
                  </Text>
                ),
              )}
              {line.links && <ItemLinks links={line.links} />}
              {line.content}
            </Stack>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Read preview of an item, in a modal (an event, an occurrence of a routine, a task of the calendar): its state button
 * and mentions, the lines of its header (its project, its day and hours), its description, every value it has grouped
 * as in its form (an empty value, or a group without any, not shown), its comments, then its footer (« Fermer »,
 * « Modifier » which opens its panel). Each kind of item gives its lines; the title of the modal names the item.
 * @param {ItemPreviewProps} props Component props.
 * @returns {JSX.Element} Preview.
 */
export function ItemPreview({ status, badges, groups, description, targets, comments, actions }: ItemPreviewProps) {
  const shown = shownPreviewGroups(groups);
  const head = shown.filter((group) => group.title === null);
  const titled = shown.filter((group) => group.title !== null);
  const mentions = (badges ?? []).filter(Boolean);
  return (
    <Stack gap="md">
      {(status || mentions.length > 0) && (
        <Group gap="xs" wrap="wrap">
          {status}
          {mentions.map((mention, index) => (
            // eslint-disable-next-line no-restricted-syntax -- mentions of a preview, read only: its place is its key.
            <Fragment key={index}>{mention}</Fragment>
          ))}
        </Group>
      )}
      {head.map((group, index) => (
        // eslint-disable-next-line no-restricted-syntax -- lines of a preview, read only: its place is its key.
        <PreviewLines key={index} lines={group.lines} />
      ))}
      {description?.trim() && <MarkdownView targets={targets}>{description}</MarkdownView>}
      {titled.map((group) => (
        <PanelGroup key={group.title} title={group.title}>
          <PreviewLines lines={group.lines} />
        </PanelGroup>
      ))}
      {comments && <PanelGroup title={comments.title}>{comments.thread}</PanelGroup>}
      {actions}
    </Stack>
  );
}
