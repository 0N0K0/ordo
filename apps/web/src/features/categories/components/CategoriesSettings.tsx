import type { ReactNode } from 'react';
import type { CategoryUsage } from '@ordo/shared';
import { SettingsList } from '../../../components/settings/SettingsList';
import { useCategories, useCategoryMutations, type Category } from '../api';
import { useCategoryItems } from '../hooks/use-category-items';
import { usableCategories } from '../lib/categories';

interface CategoriesSettingsProps {
  /** Feature: the categories usable for it are listed, a new one is usable for it. */
  usage: CategoryUsage;
  /** Title of the list. Optional. Default = « Catégories ». */
  title?: string;
  /** What they do in the feature. */
  description: ReactNode;
  /** A color is required. Optional. Default = not required (the one of its parent). */
  colorRequired?: boolean;
  /** Number of items of the feature in each category. Optional. */
  counts?: ReadonlyMap<string, number>;
  /** What the items are, in the deletion message (« de la tâche », « tâches »). Optional. */
  usageNoun?: { one: string; many: string };
  /** Deletion message, instead of the default one. Optional. */
  deleteMessage?: (category: Category, path: string) => ReactNode;
  /** Key remembering the folded categories in this browser. Optional. */
  storageKey?: string;
}

/**
 * Settings of the categories in a feature, as every settings list, in a tree: those usable for the feature, added
 * (usable for it; also as a sub-category), edited (label, color, image, parent), archived, reordered and put under
 * another by drag and drop, deleted (their sub-categories go up a level). A category is shared by every feature it is
 * usable for: a change shows everywhere.
 * @param {CategoriesSettingsProps} props Component props.
 * @returns {JSX.Element} Settings.
 */
export function CategoriesSettings({ usage, title = 'Catégories', description, colorRequired = false, counts, usageNoun, deleteMessage, storageKey }: CategoriesSettingsProps) {
  const { data, isPending } = useCategories();
  const { remove, move } = useCategoryMutations(usage);
  const kind = useCategoryItems(usage, { colorRequired });
  return (
    <SettingsList
      {...kind}
      nested
      title={title}
      description={description}
      noun="la catégorie"
      feminine
      items={usableCategories(data ?? [], usage)}
      loading={isPending}
      usage={counts}
      usageNoun={usageNoun}
      deleteMessage={deleteMessage}
      storageKey={storageKey}
      remove={(id) => remove.mutateAsync(id)}
      move={(id, parentId, index) => move.mutateAsync({ id, parentId, index })}
    />
  );
}
