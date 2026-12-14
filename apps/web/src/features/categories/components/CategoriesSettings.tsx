import { ArrowsMergeIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import type { CategoryUsage } from '@ordo/shared';
import { openModal } from '../../../components/panels/open-modal';
import { SettingsList } from '../../../components/settings/SettingsList';
import { useCategories, useCategoryMutations } from '../api';
import { CategoryDeleteMessage } from './CategoryDeleteMessage';
import { CategoryMergeDialog } from './CategoryMergeDialog';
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
  /** Key remembering the folded categories in this browser. Optional. */
  storageKey?: string;
}

/**
 * Settings of the categories in a feature, as every settings list, in a tree: those usable for the feature, added
 * (usable for it; also as a sub-category), edited (label, color, image, parent), archived, reordered and put under
 * another by drag and drop, merged with another one (any usage: « Fusionner avec… », `CategoryMergeDialog`), deleted
 * (their sub-categories go up a level; the confirmation tells every item of every feature it is taken off,
 * `CategoryDeleteMessage`). A category is shared by every feature it is usable for: a change
 * shows everywhere.
 * @param {CategoriesSettingsProps} props Component props.
 * @returns {JSX.Element} Settings.
 */
export function CategoriesSettings({ usage, title = 'Catégories', description, colorRequired = false, counts, usageNoun, storageKey }: CategoriesSettingsProps) {
  const { data, isPending } = useCategories();
  const { remove, move, merge } = useCategoryMutations(usage);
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
      deleteMessage={(category, path) => <CategoryDeleteMessage id={category.id} path={path} />}
      storageKey={storageKey}
      remove={(id) => remove.mutateAsync(id)}
      menuItems={(category) => [
        {
          label: 'Fusionner avec…',
          icon: <ArrowsMergeIcon aria-hidden />,
          inMenu: true,
          onClick: () => openModal('Fusionner la catégorie', (close) => <CategoryMergeDialog category={category} merge={(variables) => merge.mutateAsync(variables)} onClose={close} />),
        },
      ]}
      move={(id, parentId, index) => move.mutateAsync({ id, parentId, index })}
    />
  );
}
