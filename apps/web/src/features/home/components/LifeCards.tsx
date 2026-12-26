import { withoutDrafts } from '../../../lib/drafts';
import { collator } from '../../../lib/text';
import { IconAction } from '../../../components/actions/IconAction';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { Badge, Group, Text } from '@mantine/core';
import { ArrowBendUpRightIcon, ArrowsClockwiseIcon, BasketIcon, CheckCircleIcon } from '@phosphor-icons/react';

import { useRoutinesData, type Routine } from '../../routines/api';
import { useRoutineColumns } from '../../routines/hooks/use-routine-columns';
import { useDefaultTableView, useViewRows } from '../../../components/data-table/views/use-default-view';
import { viewPath } from '../../../components/data-table/views/use-saved-views';
import { useMemo } from 'react';
import { useNow } from '../../../hooks/use-now';
import { RoutineDoneToggles } from '../../routines/components/DoneToggle';
import { scheduleOf, currentRoutineState, movableOccurrence, routineAtOccurrence, routinesToDo, waitingFor, windowOf, windowText } from '../../routines/lib/routine-format';
import { useRoutineDayEntries } from '../../routines/hooks/use-routine-day-entries';
import { usePostponeRoutine } from '../../routines/hooks/use-routine-move';
import { useShoppingData, useShoppingLists } from '../../shopping/api';
import classes from '../../../components/cards/CardList.module.css';
import tile from '../../../components/page/StatTile.module.css';
import { CardFigure, SummaryCard } from '../../../components/cards/SummaryCard';
import { CardList, CardRow } from '../../../components/cards/CardList';
import { leftToBuy } from '../../shopping/lib/shopping-format';
import { LateBadge } from '../../../components/feedback/LateBadge';
import { shoppingListPath, PAGES, STOCK_PRODUCTS_PATH } from '../../../app/pages';
import { WaitingIcon } from '../../../components/feedback/WaitingIcon';
import { unarchived } from '../../../lib/archive';
import { viewList, viewNote, type ViewItem } from '../lib/home-data';

/**
 * Whether a routine is archived (left out, as the routine table does until « Afficher les archivées » is on).
 * @param {Routine} routine Routine.
 * @returns {boolean} Archived.
 */
const isArchivedRoutine = (routine: Routine): boolean => routine.archived;

/**
 * Routines of the default view of the routines page (its filter, search, sorts and groups), archived ones left out;
 * without any view yet, those left to do today (late ones first). Ticked and postponed from the card.
 * @param {{ today: string }} props Component props.
 * @param {string} props.today Today.
 * @returns {JSX.Element} Card.
 */
export function RoutinesCard({ today }: { today: string }) {
  const { data } = useRoutinesData();
  const postpone = usePostponeRoutine();
  const routines = useMemo(() => data?.routines ?? [], [data]);
  const categories = useMemo(() => data?.routineCategories ?? [], [data]);
  const { view, isPending } = useDefaultTableView('routines');
  // Refreshed every minute, as the « Échéance » cell: the window shown is that of the next moment to do.
  const minute = useNow(true, 60_000);
  const instant = useMemo(() => new Date(minute), [minute]);
  // The times of the day « Ma journée » lists today: a routine is of the day with one still to do.
  const { entries, loading: entriesLoading, failed } = useRoutineDayEntries(today, instant, !view);
  const toDo = useMemo(() => routinesToDo(entries), [entries]);
  // The states of its view read at the same instant as the list of the day.
  const { columns, byId } = useRoutineColumns(routines, categories, today, instant);
  // A draft counts nowhere: not on the home page.
  const counted = useMemo(() => withoutDrafts(routines), [routines]);
  const shown = useViewRows({ view, columns, rows: counted, archived: isArchivedRoutine });
  const list = useMemo(() => {
    if (view) return viewList(shown, (routine) => routine.id);
    // Each as the occurrence it has a moment to do in shows it (the next one already open, its current one done).
    const todo = unarchived(routines)
      .filter((routine) => toDo.has(routine.id))
      .map((routine) => routineAtOccurrence(routine, toDo.get(routine.id)))
      // Late ones first, then by time to leave (or to do it by), those of any time of the day last.
      .sort(
        (a, b) =>
          (a.currentDueDate ?? '').localeCompare(b.currentDueDate ?? '') ||
          (scheduleOf(a, instant).leaveAt ?? windowOf(a, instant).fromTime ?? windowOf(a, instant).dueTime ?? '99').localeCompare(scheduleOf(b, instant).leaveAt ?? windowOf(b, instant).fromTime ?? windowOf(b, instant).dueTime ?? '99') ||
          collator.compare(a.label, b.label),
      );
    return { items: todo.map((routine): ViewItem<Routine> => ({ key: routine.id, group: '', row: routine })), group: undefined };
  }, [view, shown, routines, instant, toDo]);
  const loading = !data || isPending || (view !== null && columns.length === 0) || (view === null && entriesLoading);

  return (
    <SummaryCard
      title={view ? 'Routines' : 'Routines du jour'}
      icon={<ArrowsClockwiseIcon aria-hidden />}
      to={view ? viewPath(PAGES.routines.path, 'routines', view.id) : PAGES.routines.path}
      loading={loading}
      failed={view === null && failed}
      note={!isPending && viewNote(view, 'Routines', 'routines du jour')}
    >
      {list.items.length === 0 && <EmptyState compact icon={<CheckCircleIcon aria-hidden />} message={view ? 'Aucune routine dans cette vue.' : 'Toutes les routines du jour sont faites.'} />}
      {list.items.length > 0 && (
        <CardList
          items={list.items}
          group={list.group}
          render={({ key, row: routine }) => {
            const waiting = waitingFor(routine, byId);
            // A routine that has sub-routines (a group) is never late.
            const late = currentRoutineState(routine, instant) === 'late';
            // The window of its next moment to do (`windowOf`).
            const window = windowOf(routine, instant);
            return (
              <Group key={key} justify="space-between" wrap="nowrap" gap="xs" className={`${tile.tile} ${classes.row}`}>
                <Group gap="xs" wrap="nowrap" miw={0}>
                  <RoutineDoneToggles routine={routine} />
                  <Text size="sm" truncate>
                    {routine.label}
                  </Text>
                </Group>
                <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                  <WaitingIcon waiting={waiting} />
                  {late && routine.currentDueDate && <LateBadge due={routine.currentDueDate} today={today} />}
                  {(window.fromTime || window.dueTime) && (
                    <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                      {[scheduleOf(routine, instant).leaveAt && `départ ${scheduleOf(routine, instant).leaveAt}`, windowText(window)].filter(Boolean).join(' · ')}
                    </Text>
                  )}
                  {movableOccurrence(routine) && (
                    <IconAction label="Reporter au lendemain" size="sm" item={routine.label} onClick={() => postpone(routine)}>
                      <ArrowBendUpRightIcon aria-hidden />
                    </IconAction>
                  )}
                </Group>
              </Group>
            );
          }}
        />
      )}
    </SummaryCard>
  );
}

/**
 * Shopping: products missing, and the open lists with what is left to buy in each (the drafts left out: they count
 * nowhere).
 * @returns {JSX.Element} Card.
 */
export function ShoppingCard() {
  const { data } = useShoppingData();
  const { data: shoppingLists } = useShoppingLists();
  // The archived products and lists apart.
  const missing = unarchived(data?.shoppingProducts ?? []).filter((product) => product.missing).length;
  const open = withoutDrafts(unarchived(shoppingLists ?? []))
    .filter((list) => !list.closed)
    .map((list) => ({ list, left: leftToBuy(list.items).length }))
    .sort((a, b) => b.list.createdAt.localeCompare(a.list.createdAt));

  return (
    <SummaryCard title="Achats" icon={<BasketIcon aria-hidden />} to={PAGES.shopping.path} loading={!data || !shoppingLists}>
      <Group gap="xl">
        <CardFigure label="Produits manquants" value={missing} color={missing ? 'orange' : undefined} to={STOCK_PRODUCTS_PATH} />
        <CardFigure label="Listes d’achats en cours" value={open.length} />
      </Group>
      {open.length === 0 ? (
        <EmptyState compact icon={<BasketIcon aria-hidden />} message="Aucune liste en cours." />
      ) : (
        <CardList
          items={open}
          render={({ list, left }) => (
            <CardRow
              key={list.id}
              to={shoppingListPath(list.id)}
              label={list.label}
              value={
                <Badge variant="light" color={left ? undefined : 'green'}>
                  {left ? `${left} à acheter` : 'Tout acheté'}
                </Badge>
              }
            />
          )}
        />
      )}
    </SummaryCard>
  );
}
