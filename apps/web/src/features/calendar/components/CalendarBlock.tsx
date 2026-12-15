import { StackedLines } from '../../../components/data-table/cells/StackedValues';
import { YesNoIcon } from '../../../components/data-table/cells/YesNoIcon';
import { WARNING_YES_ICONS } from '../../../components/data-table/table/data-table';
import { ItemKindIcon, type ItemKind } from '../../../components/items/ItemKindIcon';
import { TaskDayAlert } from '../../tasks/components/TaskDayAlert';
import type { BlockLine } from '../lib/block-fields';
import classes from './CalendarBlock.module.css';

interface CalendarBlockProps {
  /** Time of the item, as the agenda writes it. */
  timeText: string;
  /** Label of the item. */
  title: string;
  /** Words of a block past the end of its range (« Dépasse la plage de 09:00–12:00 »); null: within it. */
  overflow: string | null;
  /** A task with no day having time for it. */
  dayAlert: boolean;
  /** Fields chosen by the view, a line each (none: the time and the label alone). */
  lines: readonly BlockLine[];
  /** Kind of the item (an event, a task, a routine), its icon before its time; null: none (a chrono, a delivery…). */
  kind: ItemKind | null;
  /**
   * Colour of the dot of an item at hours of the month (FullCalendar's own dot, drawn again: the content replaces it;
   * hidden on a chip over several days by the CSS of the agenda); none: no dot. Optional.
   */
  dot?: string;
}

/**
 * Content of an item of the agenda drawn by the page: in the month, the dot of an item at hours (as FullCalendar draws
 * it), then the icon of its kind (`ItemKindIcon`, in the colour of the text) and the warning triangles
 * (a block past the end of its range, a task with no day having time for it, named) before its time and label, then
 * the fields chosen by the view one under the other (`StackedLines`, never folded, a dot of the colour of a value that
 * has one); a block too short clips its lines, it never grows.
 * @param {CalendarBlockProps} props Component props.
 * @returns {JSX.Element} Content.
 */
export function CalendarBlock({ timeText, title, overflow, dayAlert, lines, kind, dot }: CalendarBlockProps) {
  return (
    <div className={classes.root}>
      <div className={classes.head}>
        {dot && <div className="fc-daygrid-event-dot" style={{ borderColor: dot }} />}
        {kind && <ItemKindIcon kind={kind} size={14} />}
        {overflow !== null && <YesNoIcon value labels={{ yes: overflow, no: '' }} icons={WARNING_YES_ICONS} size={14} />}
        {dayAlert && <TaskDayAlert size={14} />}
        <span>
          {timeText} {title}
        </span>
      </div>
      {lines.length > 0 && (
        <div className={classes.lines}>
          <StackedLines lines={lines.map((line) => line.text)} colors={lines.map((line) => line.color)} fulls={lines.map((line) => line.full)} size="xs" c="inherit" fold={false} gap={0} />
        </div>
      )}
    </div>
  );
}
