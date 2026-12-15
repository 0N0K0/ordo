import { ArrowsMergeIcon, MinusCircleIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { CATEGORY_USAGE_FIELDS, CATEGORY_USAGE_WORDS, CATEGORY_USAGES, parentNotUsableMessage, usableFor, type CategoryUsage } from '@ordo/shared';
import { StateButton } from '../../../components/data-table/cells/StateButton';
import type { YesNoStates } from '../../../components/data-table/table/data-table';
import { openModal } from '../../../components/panels/open-modal';
import { SettingsList } from '../../../components/settings/SettingsList';
import type { TreeColumn } from '../../../components/tree/CategoryTree';
import { indexAmongSiblings } from '../../../components/tree/category-tree';
import { ARCHIVED_MESSAGE } from '../../../lib/archive';
import { notifyInfo } from '../../../components/feedback/notify';
import { useRef } from 'react';
import { useCategories, useCategoryMutations, useCountCategoryUses, type Category, type CategoryUses } from '../api';
import { CategoryDeleteMessage } from './CategoryDeleteMessage';
import { CategoryMergeDialog } from './CategoryMergeDialog';
import { categoryItemsKind } from '../hooks/use-category-items';
import { useCategoryUsageChanges } from '../hooks/use-category-usage-changes';
import { featureDeletion, fromUsage, removalIn, usableCategories, usageLockedByParent } from '../lib/categories';

interface CategoriesSettingsProps {
  /** Feature: the categories usable for it are listed, a new one is usable for it. Optional. Default = none: every category, with a column per usage (the page « Catégories »). */
  usage?: CategoryUsage;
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
 * States of the box of a usage: « Utilisable » (a green check) or « Non utilisable » (an empty gray round).
 * @param {CategoryUsage} usage Usage.
 * @returns {YesNoStates} States.
 */
const usageStates = (usage: CategoryUsage): YesNoStates => ({
  labels: { yes: 'Utilisable', no: 'Non utilisable' },
  toggleLabels: { yes: `Rendre utilisable pour ${CATEGORY_USAGE_WORDS[usage].of}`, no: `Retirer ${fromUsage(usage)}` },
});

/**
 * Settings of the categories, as every settings list, in a tree, titled « Catégories »: in a feature, those usable for
 * it (its subtitle says so: « Utilisables pour les listes »); on the page
 * « Catégories » (no `usage`), every one, with a state button per usage (« Évènements » … « Achats »), changed in place
 * (`useCategoryUsageChanges`: unchecked with an undo, announced when sub-categories lose it too; disabled, with why, on a
 * sub-category whose parent has not the usage, and on an archived one). Added (usable for the feature; also as a
 * sub-category), edited (label, color, image, parent), archived, reordered and put under another by drag and drop (what
 * it loses under its new parent announced first), merged with another one (any usage: « Fusionner avec… »,
 * `CategoryMergeDialog`), deleted (their sub-categories go up a level; the confirmation tells every item of every feature
 * it is taken off, `CategoryDeleteMessage`). In a feature, a category usable for another one too is not deleted but
 * taken from it (« Retirer des tâches », announced with what keeps it; archived, it has no deletion there); one usable
 * for it only but kept by items of another feature (counted when « Supprimer » is clicked, `removalIn`) is taken from it
 * the same way (archived: told, nothing done). A category is shared by every feature it is usable for: a change shows
 * everywhere.
 * @param {CategoriesSettingsProps} props Component props.
 * @returns {JSX.Element} Settings.
 */
export function CategoriesSettings({ usage, description, colorRequired = false, counts, usageNoun, storageKey }: CategoriesSettingsProps) {
  const { data, isPending } = useCategories();
  const categories = data ?? [];
  const mutations = useCategoryMutations(usage);
  const { remove, move, merge } = mutations;
  const { toggleUsage, confirmMove } = useCategoryUsageChanges(mutations);
  const kind = categoryItemsKind(mutations, confirmMove, { colorRequired });
  const countUses = useCountCategoryUses();
  // Counts read when « Supprimer » was clicked, given to the confirmation that follows (read once).
  const counted = useRef(new Map<string, CategoryUses>());
  const columns: TreeColumn<Category>[] | undefined = usage
    ? undefined
    : CATEGORY_USAGES.map((each) => ({
        key: each,
        header: CATEGORY_USAGE_WORDS[each].label,
        cell: ({ category, path }) => {
          const locked = usageLockedByParent(categories, category, each);
          return (
            <StateButton
              {...usageStates(each)}
              value={Boolean(category[CATEGORY_USAGE_FIELDS[each]])}
              label={`${CATEGORY_USAGE_WORDS[each].label} de « ${path} »`}
              readOnly={category.archived || locked}
              hint={category.archived ? ARCHIVED_MESSAGE : locked ? parentNotUsableMessage(each) : undefined}
              onChange={(value) => void toggleUsage(category, each, value)}
            />
          );
        },
      }));
  return (
    <SettingsList
      {...kind}
      nested
      title="Catégories"
      subtitle={usage && `Utilisables pour ${CATEGORY_USAGE_WORDS[usage].of}`}
      description={description}
      noun="la catégorie"
      feminine
      items={usage ? usableCategories(categories, usage) : categories}
      loading={isPending}
      usage={counts}
      usageNoun={usageNoun}
      columns={columns}
      deleteMessage={(category, path) => <CategoryDeleteMessage id={category.id} path={path} counted={counted.current.get(category.id)} />}
      deleteEntry={(category) => {
        const removal = usage ? removalIn(category, usage) : 'DELETE';
        if (removal === 'DELETE' || !usage) return null;
        // Archived and usable elsewhere: restored or deleted from the page « Catégories ».
        if (removal === 'NONE') return false;
        return { label: `Retirer ${fromUsage(usage)}`, icon: <MinusCircleIcon aria-hidden />, onClick: () => void toggleUsage(category, usage, false, { announce: true }) };
      }}
      beforeDelete={
        usage &&
        (async (category, path) => {
          // Kept by items of another feature (counted now): taken from this one only, deleted from the page « Catégories ».
          const uses = await featureDeletion(category, usage, path, {
            count: countUses,
            retire: (uses) => toggleUsage(category, usage, false, { announce: true, counted: uses }),
            tell: (title, line) => notifyInfo({ title, lines: [line] }),
          });
          if (uses) counted.current.set(category.id, uses);
          else counted.current.delete(category.id);
          return uses !== null;
        })
      }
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
      move={async (id, parentId, index) => {
        await confirmMove(id, parentId);
        // In a feature, the index is among the categories usable for it: the server counts every sibling.
        return move.mutateAsync({ id, parentId, index: usage ? indexAmongSiblings(categories, (other) => usableFor(other, usage), id, parentId, index) : index });
      }}
    />
  );
}
