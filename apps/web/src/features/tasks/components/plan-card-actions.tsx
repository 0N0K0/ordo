import { PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import type { RowMenuEntry } from '../../../components/actions/ActionsMenu';
import { type ArchiveMutation } from '../../../lib/archive';
import { archiveEntry } from '../../../components/actions/archive-entries';

/** Milestone or sprint, as its menu needs it. */
interface PlanItem {
  id: string;
  label: string;
  archived: boolean;
}

/**
 * Menu of the card of a milestone or a sprint, the same for both: « Modifier » (not when archived), « Archiver » /
 * « Restaurer », « Supprimer »; of an archived project, it is read only with it: none of them.
 * @param {PlanItem} item Milestone or sprint.
 * @param {{ type: string, locked: boolean, setArchived: ArchiveMutation, onEdit: () => void, onDelete: () => void }} options Its type (« Jalon »), whether its project is archived, its archive mutation, its form, its deletion.
 * @returns {RowMenuEntry[]} Menu entries.
 */
export function planCardActions(
  item: PlanItem,
  { type, locked, setArchived, onEdit, onDelete }: { type: string; locked: boolean; setArchived: ArchiveMutation; onEdit: () => void; onDelete: () => void },
): RowMenuEntry[] {
  if (locked) return [];
  return [
    !item.archived && { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: onEdit },
    archiveEntry({ archived: item.archived, type, label: item.label }, setArchived, item.id),
    { label: 'Supprimer', icon: <TrashIcon aria-hidden />, danger: true, onClick: onDelete },
  ];
}
