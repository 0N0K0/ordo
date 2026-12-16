import { Anchor, ColorSwatch, Group, Stack, Text, VisuallyHidden, type MantineSize } from '@mantine/core';
import { Children, Fragment, useState, type ReactNode } from 'react';
import { MAX_STACKED, stackedCount } from './stacked';
import { foldAction } from '../../actions/fold-label';

/**
 * Button unfolding or folding values (of a cell, of a multi-select): « X de plus », then « Réduire ».
 * @param {{ hidden: number, expanded: boolean, onToggle: () => void, className?: string, keepFocus?: boolean }} props Values folded, unfolded, toggle, class (optional),
 * and whether the focus stays where it is, in a field (optional, default = false).
 * @returns {JSX.Element} Button.
 */
export function StackedToggle({ hidden, expanded, onToggle, className, keepFocus = false }: { hidden: number; expanded: boolean; onToggle: () => void; className?: string; keepFocus?: boolean }) {
  return (
    <Anchor
      // eslint-disable-next-line no-restricted-syntax -- a link-like toggle among the values of a cell, at their size.
      component="button"
      type="button"
      size="xs"
      className={className}
      aria-expanded={expanded}
      onMouseDown={keepFocus ? (event: React.MouseEvent) => event.preventDefault() : undefined}
      onClick={(event: React.MouseEvent) => {
        // The row does not open, nor the list of a field.
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
    >
      {/* eslint-disable-next-line no-restricted-syntax -- StackedToggle itself. */}
      {expanded ? foldAction(true) : `${hidden} de plus`}
    </Anchor>
  );
}

/**
 * Several values of a cell, one under the other: up to 5; beyond, 4 and « X de plus », unfolded or folded again.
 * @param {{ children: ReactNode, gap?: number, wrap?: (values: ReactNode) => ReactNode, fold?: boolean, align?: 'flex-start' | 'flex-end' }} props Values (each child is one), the gap between them (optional,
 * default = 2), what holds the values shown, « X de plus » kept out of it (the button opening the editor of the cell…; optional),
 * whether they fold beyond 5 (optional, default = true; false: all shown, a box too small for them clips them), and
 * their side (optional, default = « flex-start »; « flex-end »: a column of numbers, aligned right).
 * @returns {JSX.Element | null} Values.
 */
export function StackedValues({
  children,
  gap = 2,
  wrap,
  fold = true,
  align = 'flex-start',
}: {
  children: ReactNode;
  gap?: number;
  wrap?: (values: ReactNode) => ReactNode;
  fold?: boolean;
  align?: 'flex-start' | 'flex-end';
}) {
  const [expanded, setExpanded] = useState(false);
  const values = Children.toArray(children);
  if (!values.length) return null;
  const shown = fold ? stackedCount(values.length, expanded) : values.length;
  const toggle = fold && values.length > MAX_STACKED && <StackedToggle hidden={values.length - shown} expanded={expanded} onToggle={() => setExpanded((value) => !value)} />;
  const list = values.slice(0, shown);
  return (
    <Stack gap={gap} align={align} style={{ minWidth: 0 }}>
      {wrap
        ? wrap(
            <Stack gap={gap} style={{ minWidth: 0 }}>
              {list}
            </Stack>,
          )
        : list}
      {toggle}
    </Stack>
  );
}

interface StackedLinesProps {
  /** Values, a line each. */
  lines: readonly string[];
  /** Size of the text. Optional. Default = « sm ». */
  size?: MantineSize;
  /** Color of the text. Optional. */
  c?: string;
  /** Shown without any line. Optional. Default = nothing. */
  empty?: ReactNode;
  /** What holds the lines shown (the button opening the editor of the cell…), « X de plus » kept out of it. Optional. */
  wrap?: (values: ReactNode) => ReactNode;
  /** Folded beyond 5. Optional. Default = true; false: all shown (the lines of a block of the agenda, clipped by it). */
  fold?: boolean;
  /** Space between the lines. Optional. Default = 2. */
  gap?: number;
  /**
   * Colour of the value of each line (a status, a category…), at the same place as its line: a dot before it; null:
   * none. Optional. Default = no dot.
   */
  colors?: readonly (string | null)[];
  /**
   * Whole text of each line, at the same place (the full path of a value of a tree written by its own label): its
   * title on hover and what assistive technologies read; null: the line itself. Optional.
   */
  fulls?: readonly (string | null)[];
}

/**
 * Several texts of a cell (cases of a repetition, names, zones of a place…), a line each, one under the other: cut
 * when too long (whole on hover), folded beyond 5 unless asked otherwise (`StackedValues`); a line whose value has a
 * colour starts with a dot of that colour; a line with a whole text of its own (`fulls`) has it as its title and as
 * what assistive technologies read (the short text shown hidden from them).
 * @param {StackedLinesProps} props Component props.
 * @returns {JSX.Element | null} Lines.
 */
export function StackedLines({ lines, size = 'sm', c, empty = null, wrap, fold = true, gap, colors, fulls }: StackedLinesProps) {
  if (!lines.length) return <>{wrap ? wrap(empty) : empty}</>;
  return (
    <StackedValues wrap={wrap} fold={fold} gap={gap}>
      {lines.map((line, index) => {
        const full = fulls?.[index];
        const text = full ? (
          <Text component="div" size={size} c={c} truncate title={full} maw="100%">
            <span aria-hidden>{line}</span>
            <VisuallyHidden>{full}</VisuallyHidden>
          </Text>
        ) : (
          <Text component="div" size={size} c={c} truncate title={line} maw="100%">
            {line}
          </Text>
        );
        const color = colors?.[index];
        return color ? (
          // eslint-disable-next-line no-restricted-syntax -- lines of a cell, read only: its place is its key.
          <Group key={index} gap={4} wrap="nowrap" maw="100%">
            <ColorSwatch color={color} size={8} withShadow={false} style={{ flexShrink: 0 }} />
            {text}
          </Group>
        ) : (
          // eslint-disable-next-line no-restricted-syntax -- lines of a cell, read only: its place is its key.
          <Fragment key={index}>{text}</Fragment>
        );
      })}
    </StackedValues>
  );
}
