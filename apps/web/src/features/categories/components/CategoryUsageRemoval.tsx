import { Loader } from '@mantine/core';
import type { CategoryUsage } from '@ordo/shared';
import { useCategoryUses } from '../api';
import { keptBy } from '../lib/categories';

/**
 * Message of a usage taken from a category (« Retirer des tâches », a usage unchecked on a category whose
 * sub-categories have it): what loses it, then what the items of that feature having it keep (counted when the dialog
 * opens, `useCategoryUses`).
 * @param {{ id: string, message: string, usage: CategoryUsage }} props Category, what loses the usage (`usageLossMessage`), usage.
 * @returns {JSX.Element} Message.
 */
export function CategoryUsageRemoval({ id, message, usage }: { id: string; message: string; usage: CategoryUsage }) {
  const { data: uses } = useCategoryUses(id);
  return (
    <>
      {message} {uses ? keptBy(uses, usage) : <Loader size="xs" type="dots" aria-label="Décompte de ce qui l’utilise" />}
    </>
  );
}
