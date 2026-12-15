import { InlineActions, type RowMenuEntry } from '../actions/ActionsMenu';
import { Group, Text, ThemeIcon } from '@mantine/core';
import { ArchiveIcon, ArrowCounterClockwiseIcon, CheckIcon, PencilSimpleIcon, PlusIcon, TagIcon, TrashIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { capitalize, agreed } from '@ordo/shared';
import { archivedMessage } from '../../lib/archive';
import { archiveWithUndo } from '../actions/archive-entries';
import { useSetArchived } from '../../hooks/use-set-archived';
import { useArchivedToggle } from '../../hooks/use-archived-toggle';
import { ON_ERROR, onMutationError } from '../feedback/notify';
import { CategoryTree, type TreeColumn } from '../tree/CategoryTree';
import { categoryTree, indexAmongSiblings } from '../tree/category-tree';
import { confirmDestructive } from '../dialogs/confirm-destructive';
import { EmptyState } from '../feedback/EmptyState';
import { ListSkeleton } from '../feedback/Skeletons';
import { ShowArchivedSwitch } from '../filters/ShowArchivedSwitch';
import { ListCard } from '../items/ListCard';
import { ArchivedBadge } from '../feedback/ArchivedBadge';
import { useReorderSettingsItems } from './settings-api';
import { useLiveSource } from '../../hooks/use-live-value';
import { SettingsItemForm, type SettingsItem, type SettingsItemKind, type SettingsItemValues } from './SettingsItemForm';
import { SettingsSection } from './SettingsSection';
import { SubSection } from '../page/SubSection';
import { ActionButton } from '../actions/ActionButton';

interface SettingsListProps<C extends SettingsItem, E extends object> extends SettingsItemKind<C, E> {
  title: string;
  /** Short line under its title, telling it apart from a list of the same title (« Utilisables pour les listes »). Optional. */
  subtitle?: ReactNode;
  description: ReactNode;
  /** « le statut », « la catégorie », « le magasin »: in the messages. */
  noun: string;
  /** The noun is feminine: the messages agree with it (« archivée », « supprimée »). Optional. Default = false. */
  feminine?: boolean;
  items: readonly C[];
  /** A tree: items under others, moved under another by drag and drop. Optional. Default = false. */
  nested?: boolean;
  /** Number of rows of each item. Optional. */
  usage?: ReadonlyMap<string, number>;
  /** What the rows are, in the deletion message: one after « de » (« de la tâche », « de l’article »), several (« tâches »). Optional. */
  usageNoun?: { one: string; many: string };
  /** Deletes an item. */
  remove: (id: string) => Promise<unknown>;
  /** Puts an item under a parent (null: top level) at an index among its siblings; none: the order of the list is saved as is. Optional. */
  move?: (id: string, parentId: string | null, index: number) => Promise<unknown>;
  /** Badges after the name. Optional. */
  renderBadges?: (item: C) => ReactNode;
  /** Color of the avatar of an item when it is shown in another one than its own elsewhere (an account without color: the color of its curve). Optional. */
  avatarColor?: (item: C) => string | null | undefined;
  /** Deletion message, instead of the default one. Optional. */
  deleteMessage?: (item: C, path: string) => ReactNode;
  /** Deletion that loses nothing (the opposite action undoes it): « Cette action est irréversible. » left out, and its toast instead of « « X » supprimé. ». Optional. Default = irreversible. */
  reversibleDelete?: (item: C, path: string) => string;
  /** Key remembering the folded items of a tree in this browser. Optional. */
  storageKey?: string;
  /** Buttons of a row of the list of its own (export…), before the common ones. Optional. */
  renderActions?: (item: C) => ReactNode;
  /** Columns of a row of its own after its name, under a header row (the usages of a category). Optional. */
  columns?: readonly TreeColumn<C>[];
  /** Entry of a row in place of « Supprimer » (a category taken from one feature only: « Retirer des tâches »); null: « Supprimer »; false: none. Optional. */
  deleteEntry?: (item: C, path: string) => RowMenuEntry | null;
  /**
   * Asked when « Supprimer » is clicked, before the confirmation: false, the deletion is not confirmed (the item handled
   * otherwise: a category kept by items of another feature taken from this one only). Optional. Default = confirmed.
   */
  beforeDelete?: (item: C, path: string) => Promise<boolean>;
  /** Entries of the « … » menu of a row of its own (a conversion…), before « Supprimer ». Optional. */
  menuItems?: (item: C) => readonly RowMenuEntry[];
  /** Buttons of the header of the list of its own, before « Ajouter ». Optional. */
  headerActions?: ReactNode;
  /** Why an item cannot be deleted (the last calendar…); nothing: it can. Optional. */
  undeletable?: (item: C) => string | null;
  /** Rows while the list loads. Optional. */
  loading?: boolean;
  /** The parent is chosen in the form (else only by drag and drop). Optional. Default = true. */
  withParent?: boolean;
  /** Whether an item may go under a parent (null: the top level); refused drops are not shown. Optional. */
  canMove?: (item: C, parentId: string | null) => boolean;
  /**
   * In a column of a page (the saved timers of « Alarmes »), not in a settings card: its title as a small heading, no
   * description. Optional. Default = false.
   */
  plain?: boolean;
  /** Message without any item (what they are, in a column of a page). Optional. Default = « Aucun élément pour le moment. ». */
  emptyMessage?: ReactNode;
  /** Given a function opening the form of a new item with starting values (a map click…). Optional. */
  adderRef?: { current: ((values: Partial<SettingsItemValues<E>>) => void) | null };
}

/**
 * Settings list, flat or tree (every one of the app): each item with its avatar (its image, or its initials on its
 * color), its name and number of uses; added (at the top; a sub-item under its parent) and edited (name, color, image,
 * parent, fields of the list) in place, in its row, never in the side panel (the item followed as the list refreshes), archived or restored (with an undo), deleted once confirmed, reordered — and in a tree put under another — by
 * drag and drop. An archive that loses something for good (`archiveRisk`, read on the items reloaded just before, the
 * « Archiver » entry loading meanwhile) is confirmed first. Archived items are hidden behind « Afficher les archivés » (shown when there are some), with their
 * badge, read only (neither edited nor moved, nor given sub-items).
 * @param {SettingsListProps<C, E>} props Component props.
 * @returns {JSX.Element} List.
 */
export function SettingsList<C extends SettingsItem, E extends object = Record<string, never>>({
  kind,
  title,
  subtitle,
  description,
  noun,
  feminine = false,
  items,
  nested = false,
  withColor = true,
  colorRequired,
  labelPlaceholder,
  labelField,
  usage,
  usageNoun,
  schema,
  extra,
  create,
  update,
  shownIn,
  remove,
  move,
  renderBadges,
  avatarColor,
  deleteMessage,
  reversibleDelete,
  storageKey,
  renderActions,
  columns,
  deleteEntry,
  beforeDelete,
  menuItems,
  headerActions,
  undeletable,
  loading = false,
  withParent = true,
  canMove,
  adderRef,
  plain = false,
  emptyMessage,
  confirmLoss,
  archiveRisk,
}: SettingsListProps<C, E>) {
  const reorder = useReorderSettingsItems(shownIn);
  const setArchived = useSetArchived(kind, undefined, confirmLoss);
  const { shown, showArchived, toggle: archivedToggle } = useArchivedToggle(items);
  // The form of an item follows the list (a panel renders once): values changed elsewhere are taken.
  const liveItems = useLiveSource(items);

  /** What is edited in place: an item in its row, or a new one (at the top, or under its parent in a tree). */
  // `seq`: each new item opened is a new form (its starting values are read when it opens).
  const [editing, setEditing] = useState<{ itemId?: string; parentId?: string | null; initial?: Partial<SettingsItemValues<E>>; seq: number } | null>(null);

  /**
   * Opens the form of an item in place, in its row (again: closes it), or of a new one (at the top of the list, or
   * under its parent).
   * @param {{ item?: C, parentId?: string | null, initial?: object }} [options] Item edited, or parent and starting values of a new one. Optional.
   * @returns {void}
   */
  const openForm = ({ item, parentId = null, initial }: { item?: C; parentId?: string | null; initial?: Partial<SettingsItemValues<E>> } = {}) =>
    setEditing((current) => (item ? (current?.itemId === item.id ? null : { itemId: item.id, seq: current?.seq ?? 0 }) : { parentId, initial, seq: (current?.seq ?? 0) + 1 }));

  /**
   * Form of an item edited in place, or of a new one: the same as everywhere (`SettingsItemForm`), closed once
   * created, cancelled or done.
   * @param {C} [item] Item edited; none: a new one. Optional.
   * @returns {JSX.Element} Form.
   */
  const formOf = (item?: C) => (
    <SettingsItemForm<C, E>
      key={item ? item.id : `new-${editing?.seq ?? 0}`}
      kind={kind}
      item={item}
      parentId={item ? undefined : (editing?.parentId ?? null)}
      tree={nested ? items : undefined}
      liveItems={liveItems}
      withParent={withParent}
      initial={item ? undefined : editing?.initial}
      withColor={withColor}
      colorRequired={colorRequired}
      labelPlaceholder={labelPlaceholder}
      labelField={labelField}
      schema={schema}
      extra={extra}
      create={create}
      update={update}
      shownIn={shownIn}
      onDone={() => setEditing(null)}
    />
  );
  // A new item at the top of the list (under its parent in a tree: in its row).
  const adding = editing && !editing.itemId ? editing : null;


  // The opening of a new item with starting values, for the page (a click on its map…).
  useEffect(() => {
    if (!adderRef) return;
    adderRef.current = (initial) => openForm({ initial });
    return () => {
      adderRef.current = null;
    };
  });

  /**
   * Moves an item: with the move of its list, else by saving the new order of the flat list.
   * @param {string} id Item.
   * @param {string | null} parentId New parent.
   * @param {number} index Index among its new siblings.
   * @returns {void}
   */
  const handleMove = (id: string, parentId: string | null, index: number) => {
    // The index is among the siblings shown: the archived ones hidden keep their place among all of them.
    const fullIndex = indexAmongSiblings(items, (other) => showArchived || !other.archived, id, parentId, index);
    if (move) {
      move(id, parentId, fullIndex).catch(onMutationError);
      return;
    }
    const order = categoryTree(items)
      .map(({ category }) => category)
      .filter((other) => other.id !== id);
    const siblings = order.filter((other) => (other.parentId ?? null) === parentId);
    const ids = order.map((other) => other.id);
    // Before the sibling now at that index among all of them, else after the last one (first when there is none).
    const before = siblings[fullIndex];
    const last = siblings[siblings.length - 1];
    ids.splice(before ? ids.indexOf(before.id) : last ? ids.indexOf(last.id) + 1 : 0, 0, id);
    reorder.mutate({ kind, ids }, ON_ERROR);
  };

  // Item whose archive risk is being reloaded: its « Archiver » entry loads.
  const [checking, setChecking] = useState<string | null>(null);

  /**
   * Archives or restores an item, told with an undo; an archive that loses something for good (`archiveRisk`) is read
   * on the items reloaded from the server just before (a subscription made meanwhile is not missed; a failed reload
   * archives nothing), confirmed first, then told without undo.
   * @param {C} item Item.
   * @param {string} path Its full name.
   * @returns {Promise<void>} Once archived, restored, or asked.
   */
  const toggleArchived = async (item: C, path: string) => {
    /**
     * Archives or restores the item; archived, its form closes (only once it really is: a confirmation declined, a
     * failed reload, leaves it open).
     * @returns {void}
     */
    const toggle = () => {
      if (!item.archived && editing?.itemId === item.id) setEditing(null);
      void archiveWithUndo(setArchived, { ids: [item.id], archived: !item.archived, label: `« ${path} »`, feminine });
    };
    if (item.archived || !archiveRisk) return toggle();
    setChecking(item.id);
    let reloaded: readonly C[] | undefined;
    try {
      reloaded = await archiveRisk.reload();
    } catch (error) {
      onMutationError(error as Error);
      return;
    } finally {
      // Another row may be checking meanwhile: only its own loading ends.
      setChecking((current) => (current === item.id ? null : current));
    }
    // Gone from the server meanwhile: nothing left to lose, the archive tells why it fails.
    const fresh = reloaded?.find((other) => other.id === item.id);
    const risk = fresh ? archiveRisk.risk(fresh) : null;
    if (!risk) return toggle();
    // No undo: restoring it does not bring back what is lost.
    confirmDestructive({
      title: `Archiver ${noun}`,
      risks: risk,
      confirmLabel: 'Archiver',
      confirmIcon: <ArchiveIcon aria-hidden />,
      run: () => setArchived.mutateAsync({ ids: [item.id], archived: true }),
      done: archivedMessage(`« ${path} »`, true, { feminine }),
    });
  };

  /**
   * Asks for confirmation before deleting an item.
   * @param {C} item Item.
   * @param {string} path Its full name.
   * @returns {void}
   */
  const confirmDelete = (item: C, path: string) => {
    const used = usage?.get(item.id) ?? 0;
    confirmDestructive({
      title: `Supprimer ${noun}`,
      risks: (
        <>
          {deleteMessage?.(item, path) ?? (
            <>
              « {path} » sera {agreed('supprimé', feminine)} définitivement
              {used && usageNoun ? ` et ${agreed('retiré', feminine)} ${used === 1 ? `${usageNoun.one} qui l’utilise` : `des ${used} ${usageNoun.many} qui l’utilisent`}` : ''}.
              {nested ? ' Ses sous-éléments remonteront d’un niveau.' : ''}
            </>
          )}
        </>
      ),
      run: () => remove(item.id),
      reversible: Boolean(reversibleDelete),
      done: reversibleDelete?.(item, path) ?? `« ${path} » ${agreed('supprimé', feminine)}.`,
    });
  };

  // An item whose « Supprimer » is being checked (`beforeDelete`): its entry spins, another click is ignored meanwhile.
  const [checkingDelete, setCheckingDelete] = useState<string | null>(null);
  const deleteAsked = useRef(false);

  /**
   * « Supprimer » clicked: asks `beforeDelete` first (once at a time: a click meanwhile is ignored), then the confirmation.
   * @param {C} item Item.
   * @param {string} path Its full name.
   * @returns {Promise<void>} Once asked.
   */
  const askDelete = async (item: C, path: string): Promise<void> => {
    if (!beforeDelete) return confirmDelete(item, path);
    if (deleteAsked.current) return;
    deleteAsked.current = true;
    setCheckingDelete(item.id);
    try {
      if (await beforeDelete(item, path)) confirmDelete(item, path);
    } finally {
      deleteAsked.current = false;
      setCheckingDelete(null);
    }
  };

  const actions = (
    <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
      <ShowArchivedSwitch {...archivedToggle} />
      {headerActions}
      <ActionButton priority={plain ? 'secondary' : undefined} size={plain ? 'xs' : undefined} icon={<PlusIcon aria-hidden />} onClick={() => openForm()}>
        Ajouter
      </ActionButton>
    </Group>
  );
  const content = (
    <>
      {adding && !adding.parentId && <ListCard>{formOf()}</ListCard>}
      {loading ? (
        <ListSkeleton items={3} />
      ) : shown.length === 0 ? (
        <Group gap="sm">
          <ThemeIcon variant="light" color="gray" radius="xl">
            <TagIcon aria-hidden />
          </ThemeIcon>
          <EmptyState compact message={items.length === 0 ? (emptyMessage ?? 'Aucun élément pour le moment.') : 'Tous les éléments sont archivés.'} />
        </Group>
      ) : (
        <CategoryTree
          noun={capitalize(noun.replace(/^(le |la |l’)/, ''))}
          feminine={feminine}
          categories={shown}
          nested={nested}
          storageKey={storageKey}
          renderMeta={
            usage
              ? ({ category }) => (
                  <Text size="xs" c="dimmed">
                    {usage.get(category.id) || ''}
                  </Text>
                )
              : undefined
          }
          renderBadges={(item) => (
            <>
              {item.archived && <ArchivedBadge feminine={feminine} size="xs" />}
              {renderBadges?.(item)}
            </>
          )}
          locked={(item) => item.archived}
          colorOf={avatarColor}
          columns={columns}
          renderBody={({ category }) =>
            editing?.itemId === category.id && !category.archived ? formOf(category) : adding?.parentId === category.id ? formOf() : null
          }
          renderActions={({ category, path }) => (
            <>
              {renderActions?.(category)}
              <InlineActions
                name={path}
                items={[
                  nested && !category.archived && { label: 'Ajouter un sous-élément', icon: <PlusIcon aria-hidden />, onClick: () => openForm({ parentId: category.id }) },
                  !category.archived &&
                    (editing?.itemId === category.id
                      ? { label: 'Terminer la modification', icon: <CheckIcon aria-hidden />, onClick: () => setEditing(null) }
                      : { label: 'Modifier', icon: <PencilSimpleIcon aria-hidden />, onClick: () => openForm({ item: category }) }),
                  {
                    // eslint-disable-next-line no-restricted-syntax -- told with the noun of the list (archiveEntry tells its type).
                    label: category.archived ? 'Restaurer' : 'Archiver',
                    icon: category.archived ? <ArrowCounterClockwiseIcon aria-hidden /> : <ArchiveIcon aria-hidden />,
                    onClick: () => void toggleArchived(category, path),
                    loading: checking === category.id,
                    // In the « … » menu, never a button.
                    inMenu: true,
                  },
                  ...(menuItems?.(category) ?? []),
                  deleteEntry?.(category, path) ?? {
                    label: 'Supprimer',
                    icon: <TrashIcon aria-hidden />,
                    danger: true,
                    disabled: Boolean(undeletable?.(category)),
                    hint: undeletable?.(category) ?? undefined,
                    loading: checkingDelete === category.id,
                    onClick: () => void askDelete(category, path),
                  },
                ]}
              />
            </>
          )}
          onMove={handleMove}
          canMove={(id, parentId) => {
            // Nothing goes under an archived item (read only).
            if (parentId && items.find((other) => other.id === parentId)?.archived) return false;
            const item = items.find((other) => other.id === id);
            return !item || !canMove || canMove(item, parentId);
          }}
        />
      )}
    </>
  );
  // In a column of a page: a small heading, no card.
  if (plain)
    return (
      <SubSection title={title} action={actions} gap="xs">
        {content}
      </SubSection>
    );
  return (
    <SettingsSection title={title} subtitle={subtitle} description={description} actions={actions}>
      {content}
    </SettingsSection>
  );
}
