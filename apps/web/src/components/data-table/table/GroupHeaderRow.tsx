import { ColorSwatch, Table, Text } from '@mantine/core';

import type { ReactNode } from 'react';
import classes from './DataTable.module.css';
import { FoldHeading } from '../../actions/FoldHeading';

interface GroupHeaderRowProps {
  label: string;
  count: number;
  /** What the group tells of the state of its rows (the purchases done), after its count; never a total (in its footer). Optional. */
  summary?: ReactNode;
  /** Number of cells of a row. */
  span: number;
  collapsed: boolean;
  onToggle: () => void;
  /** Color of the group (a category). Optional. */
  color?: string | null;
  /** Depth in a tree of groups (indented). Optional. Default = 0. */
  depth?: number;
  /** Props of its row (measured, a drop target…). Optional. */
  trProps?: Record<string, unknown>;
}

/**
 * Heading of a group of rows, the same in every table: folds its rows, tells their number (and a summary); its content
 * stays at the start of the visible area while the table scrolls sideways.
 * @param {GroupHeaderRowProps} props Component props.
 * @returns {JSX.Element} Row.
 */
export function GroupHeaderRow({ label, count, summary, span, collapsed, onToggle, color = null, depth = 0, trProps }: GroupHeaderRowProps) {
  return (
    <Table.Tr {...trProps} className={classes.groupRow} data-depth={depth}>
      <Table.Td colSpan={span} className={classes.acrossCell}>
        <div className={classes.stuckStart} style={depth ? { paddingInlineStart: `calc(var(--table-horizontal-spacing, var(--mantine-spacing-xs)) + ${depth} * var(--mantine-spacing-lg))` } : undefined}>
          <FoldHeading
            expanded={!collapsed}
            onToggle={onToggle}
            count={count}
            icon={color && <ColorSwatch color={color} size={12} />}
            aside={
              summary && (
                <Text size="sm" c="dimmed">
                  {summary}
                </Text>
              )
            }
          >
            <Text size="sm" fw={depth === 0 ? 700 : 600}>
              {label}
            </Text>
          </FoldHeading>
        </div>
      </Table.Td>
    </Table.Tr>
  );
}
