import { Collapse, Fieldset, Group, Title, type TextInputProps } from '@mantine/core';
import { memo, useId, useState, type ReactNode } from 'react';
import { FoldHeading } from '../actions/FoldHeading';
import type { FoldSummary } from '../actions/fold-summary';
import { SaveStatus } from '../feedback/SaveStatus';
import { LabelField } from '../inputs/LabelField';
// The same class as the label field of the other forms: fixed at the top of the scrolled panel.
import { StickyTop } from './StickyTop';
import { usePublishedHeight } from '../../hooks/use-published-height';
import classes from './DetailLayout.module.css';

interface DetailLayoutProps {
  /** Before the title: the state of the item (open or closed, done or to do), its number. Optional. */
  status?: ReactNode;
  /**
   * Props of the title field (« Libellé », required), edited as in every other form; or the title itself, fixed (an
   * item named from its fields, such as an order).
   */
  title: TextInputProps | string;
  /** The title takes the focus when the panel opens (a creation form). Optional. Default = false. */
  focusTitle?: boolean;
  /** « … » menu of the item (`ActionsMenu`): kept usable when the item is read only. Optional. */
  menu?: ReactNode;
  /** Project field, under the title. Optional. */
  project?: ReactNode;
  /** Mentions of the header (« Archivée », « Annulé », where it was postponed to…). Optional. */
  mentions?: ReactNode;
  /** Lines under the header (where it was postponed to, why it is read only…). Optional. */
  notes?: ReactNode;
  /** Whether a save runs (« Enregistrement… » / « Enregistré »); none: no mention (a new item, read only). Optional. */
  saving?: boolean;
  /** Read only (archived…): every field disabled, the menu and the comments excepted. Optional. Default = false. */
  readOnly?: boolean;
  /** Main column: the description, then its groups (`PanelGroup`). */
  main: ReactNode;
  /** Last group of the main column, out of the read-only part (comments stay readable). Optional. */
  comments?: ReactNode;
  /** Right column: its groups (`PanelGroup`). Optional: none (null, false), the main column takes the whole width. */
  side?: ReactNode;
  /**
   * The main column stays in sight under the title line while the side scrolls, when both columns are side by side
   * (the live preview of a chart beside its settings). Optional. Default = false.
   */
  stickyMain?: boolean;
  /** Under the columns: the buttons of a creation form. Optional. */
  footer?: ReactNode;
}

/**
 * Part of a panel made read only by a fieldset that has no box of its own.
 * @param {{ readOnly: boolean, children: ReactNode }} props Read only, content.
 * @returns {JSX.Element} Fieldset.
 */
function Locked({ readOnly, children }: { readOnly: boolean; children: ReactNode }) {
  return (
    <Fieldset variant="unstyled" disabled={readOnly} className={classes.locked}>
      {children}
    </Fieldset>
  );
}

/**
 * Layout of every data form (a task, a routine, an event, an item of the shopping, a mail account, a chart…), the same for all: a header (its state, the editable
 * title (or a fixed one) and its « … » menu; then the project, its mentions and « Enregistré »), a main column (description,
 * relations, comments) and a column of titled groups on the right, which goes under the main one when the panel is
 * narrow (a phone, a panel made narrow); the main column may stay in sight while the side scrolls (`stickyMain`).
 * @param {DetailLayoutProps} props Component props.
 * @returns {JSX.Element} Layout.
 */
export function DetailLayout({ status, title, focusTitle = false, menu, project, mentions, notes, saving, readOnly = false, main, comments, side, stickyMain = false, footer }: DetailLayoutProps) {
  // The height of the title line, under which a sticky main column stops (`--onoko-detail-title-height`); not measured
  // without one.
  const hasSide = side !== undefined && side !== null && side !== false;
  const titleRef = usePublishedHeight<HTMLDivElement>('--onoko-detail-title-height', { target: (element) => (stickyMain ? element.parentElement : null) });
  return (
    <div className={classes.root}>
      {/* The title line stays at the top of the panel while it scrolls. */}
      <StickyTop ref={titleRef} className={classes.line}>
        <Locked readOnly={readOnly}>
          {status}
          {typeof title === 'string' ? (
            <Title order={2} size="h4" className={classes.grow}>
              {title}
            </Title>
          ) : (
            <LabelField sticky={false} className={classes.grow} data-autofocus={focusTitle || undefined} {...title} />
          )}
        </Locked>
        {menu && <div className={classes.end}>{menu}</div>}
      </StickyTop>
      <header className={classes.header}>
        {(project || mentions || saving !== undefined) && (
          <div className={classes.line}>
            {project && (
              <div className={classes.grow}>
                <Locked readOnly={readOnly}>{project}</Locked>
              </div>
            )}
            {(mentions || saving !== undefined) && (
              <div className={classes.end}>
                {mentions}
                {saving !== undefined && <SaveStatus saving={saving} />}
              </div>
            )}
          </div>
        )}
        {notes}
      </header>
      <div className={hasSide ? classes.columns : `${classes.columns} ${classes.single}`}>
        <div className={stickyMain ? `${classes.column} ${classes.stickyMain}` : classes.column}>
          <Locked readOnly={readOnly}>{main}</Locked>
          {comments}
        </div>
        {/* No side: no empty column. */}
        {hasSide && (
          <div className={classes.column}>
            <Locked readOnly={readOnly}>{side}</Locked>
          </div>
        )}
      </div>
      {footer}
    </div>
  );
}

/**
 * Fields of a folded group: kept mounted (their saves go on) but not drawn again while folded, the panel redrawing on
 * each key typed in another field (the label, for example); unfolded, they are drawn again with the values of the form.
 * @param {{ folded: boolean, children: ReactNode }} props Folded, and the fields.
 * @returns {JSX.Element} Fields.
 */
const FoldedFields = memo(
  function FoldedFields({ children }: { folded: boolean; children: ReactNode }) {
    return <>{children}</>;
  },
  (_previous, next) => next.folded,
);

interface PanelGroupProps {
  /** Title of the group (« Classement », « Parties prenantes »…). Optional: a field alone (the place of a task). */
  title?: ReactNode;
  /** Action on the right of the title (shown while the group is unfolded). Optional. */
  action?: ReactNode;
  /** Folds and unfolds by its title (a titled group only). Optional. Default = false. */
  collapsible?: boolean;
  /** Unfolded when the panel opens (a collapsible group). Optional. Default = true. */
  defaultExpanded?: boolean;
  /** What it holds, after its title while folded: its values, or the number of its people or items (`foldSummary`). Optional. */
  summary?: FoldSummary;
  /** A field of the group is in error: unfolded, so its error shows. Optional. Default = false. */
  invalid?: boolean;
  children: ReactNode;
}

/**
 * Group of fields of a panel laid out by `DetailLayout`: a rule above it, its title, then its fields. Collapsible, its
 * title folds and unfolds it (`FoldHeading`, `aria-expanded` and `aria-controls`), and shows its summary while folded;
 * its fields stay mounted (hidden), their saves go on, but are not drawn again while folded (`FoldedFields`: the panel
 * stays quick while typing); a field in error unfolds it (`invalid`).
 * @param {PanelGroupProps} props Component props.
 * @returns {JSX.Element} Group.
 */
export function PanelGroup({ title, action, collapsible = false, defaultExpanded = true, summary, invalid = false, children }: PanelGroupProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  // A field in error unfolds the group, which stays unfolded once the error is fixed.
  if (invalid && !expanded) setExpanded(true);
  const id = useId();
  if (!collapsible || !title) {
    return (
      <section className={classes.group}>
        {title && (
          <Group justify="space-between" gap="xs" wrap="nowrap">
            <Title order={3} size="h5">
              {title}
            </Title>
            {action}
          </Group>
        )}
        {children}
      </section>
    );
  }
  return (
    <section className={classes.group}>
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Title order={3} size="h5" className={classes.foldTitle}>
          <FoldHeading expanded={expanded} onToggle={() => setExpanded(!expanded)} aria-controls={id} summary={expanded ? undefined : summary}>
            {title}
          </FoldHeading>
        </Title>
        {expanded && action}
      </Group>
      <Collapse id={id} expanded={expanded} transitionDuration={150} keepMountedMode="display-none">
        <div className={classes.groupFields}>
          <FoldedFields folded={!expanded}>{children}</FoldedFields>
        </div>
      </Collapse>
    </section>
  );
}
