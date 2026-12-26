import {
  ArrowLeftIcon,
  ArrowLineLeftIcon,
  ArrowLineRightIcon,
  ArrowRightIcon,
  EyeSlashIcon,
  FunnelIcon,
  PushPinIcon,
  PushPinSlashIcon,
  RowsIcon,
  SelectionAllIcon,
  SortAscendingIcon,
  SortDescendingIcon,
  XIcon,
} from '@phosphor-icons/react';
import { ActionsMenu } from '../../actions/ActionsMenu';
import { PIN_LABELS } from '../table/column-pinning';

/** Where a column is moved. */
export type ColumnMove = 'start' | 'left' | 'right' | 'end';

/** Optional actions of a column menu, offered when the table has them. */
export interface ColumnMenuExtras {
  /** Selects the cells of the column (bulk editing). Optional. */
  onSelect?: () => void;
  /** Opens the filters on this column. Optional. */
  onFilter?: () => void;
  /** Groups by the values of this column, or stops. Optional. */
  group?: { active: boolean; onToggle: () => void };
}

interface ColumnHeaderMenuProps extends ColumnMenuExtras {
  label: string;
  /** Sort of the column, null when sortable but not sorted, undefined when not sortable. */
  sort: { desc: boolean } | null | undefined;
  /** Sorts by this column only (or removes its sort, with null). */
  onSortBy: (desc: boolean | null) => void;
  /** Hides the column; undefined when it cannot be. */
  onHide?: () => void;
  /** Index among the shown columns, and their number. */
  index: number;
  count: number;
  onMove: (where: ColumnMove) => void;
  /** The column is pinned on the left (it stays in view while the table scrolls sideways). Optional. Default = false. */
  pinned?: boolean;
  /** Pins the column, or no longer; undefined when the table pins none (the documents library). Optional. */
  onPin?: () => void;
}

/**
 * Menu of a column header, the same on every table: select its cells, sort, filter, group, pin, hide and move it
 * (among the columns of its side: pinned or not).
 * @param {ColumnHeaderMenuProps} props Component props.
 * @returns {JSX.Element} Menu.
 */
export function ColumnHeaderMenu({ label, sort, onSortBy, onSelect, onFilter, group, onHide, index, count, onMove, pinned = false, onPin }: ColumnHeaderMenuProps) {
  return (
    <ActionsMenu
      about={`la colonne « ${label} »`}
      position="bottom-start"
      width={240}
      inRow
      size="xs"
      items={[
        onSelect && { label: 'Sélectionner la colonne', icon: <SelectionAllIcon aria-hidden />, onClick: onSelect },
        onSelect && 'divider',
        sort !== undefined && { label: 'Trier par ordre croissant', icon: <SortAscendingIcon aria-hidden />, onClick: () => onSortBy(false) },
        sort !== undefined && { label: 'Trier par ordre décroissant', icon: <SortDescendingIcon aria-hidden />, onClick: () => onSortBy(true) },
        sort && { label: 'Retirer ce tri', icon: <XIcon aria-hidden />, onClick: () => onSortBy(null) },
        onFilter && { label: 'Filtrer selon cette colonne', icon: <FunnelIcon aria-hidden />, onClick: onFilter },
        group && { label: group.active ? 'Ne plus grouper' : 'Grouper selon les valeurs', icon: <RowsIcon aria-hidden />, onClick: group.onToggle },
        onPin && { label: pinned ? PIN_LABELS.unpin : PIN_LABELS.pin, icon: pinned ? <PushPinSlashIcon aria-hidden /> : <PushPinIcon aria-hidden />, onClick: onPin },
        onHide && { label: 'Masquer la colonne', icon: <EyeSlashIcon aria-hidden />, onClick: onHide },
        'divider',
        { section: 'Déplacer' },
        { label: 'Au début', icon: <ArrowLineLeftIcon aria-hidden />, disabled: index <= 0, onClick: () => onMove('start') },
        { label: 'À gauche', icon: <ArrowLeftIcon aria-hidden />, disabled: index <= 0, onClick: () => onMove('left') },
        { label: 'À droite', icon: <ArrowRightIcon aria-hidden />, disabled: index === count - 1, onClick: () => onMove('right') },
        { label: 'À la fin', icon: <ArrowLineRightIcon aria-hidden />, disabled: index === count - 1, onClick: () => onMove('end') },
      ]}
    />
  );
}
