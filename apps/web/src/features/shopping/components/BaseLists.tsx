import { countOf, countWith, plural } from '../../../lib/text';
import { moveToIndex } from '../../../api/mutation';
import { SortableTabs } from '../../../components/tabs/SortableTabs';
import { useTabParam } from '../../../components/tabs/use-tab-param';
import { ActionsRow } from '../../../components/actions/ActionsRow';
import { createdId } from '../../../components/settings/settings-api';
import { SettingsItemForm } from '../../../components/settings/SettingsItemForm';
import { ItemAvatar } from '../../../components/items/ItemAvatar';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { BlockSkeleton } from '../../../components/feedback/Skeletons';
import { confirmDestructive } from '../../../components/dialogs/confirm-destructive';
import { openFormPanel } from '../../../components/panels/panels';

import { Group, Stack } from '@mantine/core';
import { shoppingBaseListLabelSchema } from '@ordo/shared';
import { ListBulletsIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';

import { z } from 'zod';
import { archiveEntry } from '../../../components/actions/archive-entries';
import { useSetArchived } from '../../../hooks/use-set-archived';
import { useArchivedToggle } from '../../../hooks/use-archived-toggle';
import { ShowArchivedSwitch } from '../../../components/filters/ShowArchivedSwitch';
import { ArchivedBadge } from '../../../components/feedback/ArchivedBadge';
import { ON_ERROR } from '../../../components/feedback/notify';
import { shoppingKey, useShoppingData, useShoppingMutations, type ShoppingBaseList } from '../api';
import { BaseList } from './BaseList';
import { CountBadge } from '../../../components/feedback/CountBadge';

const schema = z.object({ label: shoppingBaseListLabelSchema });

/**
 * Base lists ("références": food, school supplies, children's clothes…), one tab each, created, renamed, moved and
 * deleted from the menu of its tab, reordered by drag and drop; the products of the one chosen below. An archived one
 * is hidden until « Afficher les archivées », read only.
 * @returns {JSX.Element} Base lists.
 */
export function BaseLists() {
  const { data, isPending } = useShoppingData();
  const mutations = useShoppingMutations();
  const setArchived = useSetArchived('SHOPPING_BASE_LIST', [shoppingKey]);
  const baseLists = data?.shoppingBaseLists ?? [];
  const { shown: tabs, toggle: archivedToggle } = useArchivedToggle(baseLists);
  const [current, select] = useTabParam('base', tabs);

  /**
   * Moves a base list among the others.
   * @param {string} id Base list id.
   * @param {number} target Target index among the tabs shown.
   * @returns {void}
   */
  const move = (id: string, target: number) => {
    // The index among every base list, the archived ones hidden included.
    const index = baseLists.findIndex((baseList) => baseList.id === tabs[target]?.id);
    const order = moveToIndex(baseLists, id, index);
    if (order) mutations.moveBaseList.mutate({ id, index, ids: order.map((baseList) => baseList.id) }, ON_ERROR);
  };

  /**
   * Opens the form of a new or renamed base list.
   * @param {ShoppingBaseList} [baseList] Base list renamed. Optional.
   * @returns {void}
   */
  const openForm = (baseList?: ShoppingBaseList) => {
    // Id of the list created, selected once the form closes.
    let created: string | null = null;
    openFormPanel(
      baseList ? 'Modifier la référence' : 'Nouvelle référence',
      (close) => (
        // eslint-disable-next-line no-restricted-syntax -- the base lists are the tabs of the page, not a settings list.
        <SettingsItemForm<ShoppingBaseList>
          kind="SHOPPING_BASE_LIST"
          shownIn={[shoppingKey]}
          item={baseList}
          colorRequired={false}
          schema={schema}
          create={async ({ label }) => {
            created = createdId(await mutations.createBaseList.mutateAsync({ label }));
            return created;
          }}
          update={(id, { label }) => (label === undefined ? Promise.resolve() : mutations.renameBaseList.mutateAsync({ id, label }))}
          onDone={() => {
            close();
            if (created) select(created);
          }}
        />
      ),
      { panelId: 'shopping-base-list' },
    );
  };

  /**
   * Asks for confirmation before deleting a base list with its products.
   * @param {ShoppingBaseList} baseList Base list.
   * @returns {void}
   */
  const confirmDelete = (baseList: ShoppingBaseList) => {
    const count = (data?.shoppingProducts ?? []).filter((product) => product.baseListId === baseList.id).length;
    confirmDestructive({
      title: 'Supprimer la référence',
      risks: (
        <>
          « {baseList.label} » sera supprimée définitivement{count ? `, avec ${countWith(count, 'produit', ['son', 'ses'])} et ${plural(count, 'son', 'leur')} historique d’achat` : ''}. Les listes
          déjà faites gardent leurs éléments.
        </>
      ),
      run: () => mutations.deleteBaseList.mutateAsync({ id: baseList.id }).then(() => select(null)),
      done: 'Référence supprimée.',
    });
  };

  if (isPending) return <BlockSkeleton height={2} />;
  if (!current) {
    return (
      <Stack gap="md">
        <ActionsRow>
          <ShowArchivedSwitch {...archivedToggle} label="Afficher les archivées" />
          <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => openForm()}>
            Nouvelle référence
          </ActionButton>
        </ActionsRow>
        <EmptyState
          icon={<ListBulletsIcon aria-hidden />}
          message="Aucune référence : créez-en une par sorte d’achats (alimentation, fournitures scolaires, vêtements des enfants…), puis cochez ce qui manque pour générer une liste."
        />
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      <ShowArchivedSwitch {...archivedToggle} label="Afficher les archivées" />
      <SortableTabs
        items={tabs}
        value={current.id}
        onChange={select}
        onMove={move}
        name={(baseList) => baseList.label}
        leftSection={(baseList) => <ItemAvatar name={baseList.label} iconUrl={baseList.iconUrl} color={baseList.color} />}
        label={(baseList) => {
          const missing = (data?.shoppingProducts ?? []).filter((product) => product.baseListId === baseList.id && product.missing).length;
          return (
            <Group gap={6} wrap="nowrap">
              {baseList.label}
              {baseList.archived && <ArchivedBadge feminine size="xs" />}
              <CountBadge count={missing} variant="light" color="orange" label={countOf(missing, 'manquant')} />
            </Group>
          );
        }}
        actions={(baseList) => [
          // Archived: read only.
          ...(baseList.archived ? [] : [{ label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openForm(baseList) }]),
          archiveEntry({ archived: baseList.archived, type: 'Référence', label: baseList.label, feminine: true }, setArchived, baseList.id),
        ]}
        onDelete={confirmDelete}
        add={{ label: 'Nouvelle référence', onClick: () => openForm() }}
      />
      <BaseList key={current.id} baseList={current} />
    </Stack>
  );
}
