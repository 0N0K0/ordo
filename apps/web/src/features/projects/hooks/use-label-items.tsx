import { labelFormSchema } from '@ordo/shared';
import { listMutations } from '../../../components/settings/settings-api';
import type { SettingsItemKind } from '../../../components/settings/SettingsItemForm';
import { useCreateProjectStatus, useDeleteProjectStatus, useUpdateProjectStatus, type ProjectStatus } from '../api';
import { projectTreeQueryKey } from '../api';

/** Deletion of an item of a list, besides its form (the settings list deletes it). */
type WithRemove = { remove: (id: string) => Promise<unknown> };

/**
 * Statuses of the projects, for their settings list and their form (a creation from a select too): label, color and image.
 * @returns {SettingsItemKind<ProjectStatus> & WithRemove} List and form, and the deletion.
 */
export function useProjectStatusItems(): SettingsItemKind<ProjectStatus> & WithRemove {
  const create = useCreateProjectStatus();
  const update = useUpdateProjectStatus();
  const remove = useDeleteProjectStatus();
  return { kind: 'PROJECT_STATUS', shownIn: [projectTreeQueryKey], schema: labelFormSchema, ...listMutations({ create, update, remove }, undefined) };
}
