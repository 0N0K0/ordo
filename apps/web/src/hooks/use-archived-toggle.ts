import { useMemo, useState } from 'react';
import type { MaybeArchived } from '../lib/archive';

/** Props of the « Afficher les archivés » switch (`ShowArchivedSwitch`), as `useArchivedToggle` gives them. */
export interface ArchivedToggle {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Number of archived elements (none: the switch is not shown). */
  count: number;
}

/**
 * Whether an element is archived (its `archived` field).
 * @param {unknown} item Element.
 * @returns {boolean} Archived.
 */
const isArchivedItem = (item: unknown): boolean => Boolean((item as MaybeArchived).archived);

/** What `useArchivedToggle` gives. */
export interface ArchivedToggleState<T> {
  /** Elements shown: the archived ones only when asked. */
  shown: T[];
  /** Archived elements shown. */
  showArchived: boolean;
  /** Props of the switch: `<ShowArchivedSwitch {...toggle} />`. */
  toggle: ArchivedToggle;
}

export function useArchivedToggle<T extends { archived?: boolean | null }>(items: readonly T[]): ArchivedToggleState<T>;
export function useArchivedToggle<T>(items: readonly T[], isArchived: (item: T) => boolean): ArchivedToggleState<T>;
/**
 * « Afficher les archivés » of a list, a table, a board: the elements shown (the archived ones hidden until asked)
 * and the props of its switch (`ShowArchivedSwitch`), with the number of archived elements.
 * @param {readonly T[]} items Every element.
 * @param {(item: T) => boolean} [isArchived] Whether an element is archived. Optional. Default = its `archived` field.
 * @returns {ArchivedToggleState<T>} Elements shown, state and switch props.
 */
export function useArchivedToggle<T>(items: readonly T[], isArchived: (item: T) => boolean = isArchivedItem): ArchivedToggleState<T> {
  const [showArchived, setShowArchived] = useState(false);
  const shown = useMemo(() => (showArchived ? [...items] : items.filter((item) => !isArchived(item))), [items, showArchived, isArchived]);
  const count = useMemo(() => items.filter(isArchived).length, [items, isArchived]);
  return { shown, showArchived, toggle: { checked: showArchived, onChange: setShowArchived, count } };
}
