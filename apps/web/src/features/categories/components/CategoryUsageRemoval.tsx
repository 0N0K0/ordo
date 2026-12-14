import { Loader } from '@mantine/core';
import type { CategoryUsage } from '@ordo/shared';
import { useCategoryUses, type CategoryUses } from '../api';
import { keptBy, keptElsewhere } from '../lib/categories';

/**
 * Message of a usage taken from a category (« Retirer des tâches », a usage unchecked on a category whose
 * sub-categories have it): what loses it, then what the items of that feature having it keep, and those of the other
 * features (counted when the dialog opens, `useCategoryUses`).
 * @param {{ id: string, message: string, usage: CategoryUsage, counted?: CategoryUses }} props Category, what loses the usage (`usageLossMessage`), usage, what uses it when just counted (not read again).
 * @returns {JSX.Element} Message.
 */
export function CategoryUsageRemoval({ id, message, usage, counted }: { id: string; message: string; usage: CategoryUsage; counted?: CategoryUses }) {
  const { data: uses } = useCategoryUses(id, counted);
  return (
    <>
      {message} {uses ? `${keptBy(uses, usage)} ${keptElsewhere(uses, usage)}`.trim() : <Loader size="xs" type="dots" aria-label="Décompte de ce qui l’utilise" />}
    </>
  );
}
