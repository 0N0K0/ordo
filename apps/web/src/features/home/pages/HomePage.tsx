import { ActionButton } from '../../../components/actions/ActionButton';
import { PageHeader } from '../../../components/page/PageHeader';
import { Group, SimpleGrid, Stack } from '@mantine/core';
import { addDays, formatDuration } from '@ordo/shared';
import { useLocalStorage } from '@mantine/hooks';
import { ArrowCounterClockwiseIcon, FolderPlusIcon, UserPlusIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { arrayMove } from '@dnd-kit/sortable';
import { useMe } from '../../auth/api';
import { ChronoCard } from '../components/ChronoCard';
import { BillingCard, QuotesCard, TreasuryCard } from '../components/FinanceCards';
import { StatTile } from '../../../components/page/StatTile';
import { balanceIn30Days, IN_30_DAYS } from '../lib/home-data';
import { useMyTodayTasks, useWeekTime } from '../hooks/use-home-data';
import { useBillingSummary } from '../../accounting/hooks/use-billing-summary';
import { MailCard } from '../components/MailCard';
import { SortableGrid } from '../../../components/dnd/SortableGrid';
import { RoutinesCard, ShoppingCard } from '../components/LifeCards';
import { ExpiringLotsCard } from '../../stock/components/ExpiringLotsCard';
import { AgendaCard, TasksCard, TimeCard } from '../components/WorkCards';
import { useMailAccounts, useUnreadMailCount } from '../../mail/api';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { useTreasuryProjection } from '../../treasury/api';
import { useReceivables } from '../../treasury/hooks/use-receivables';
import { useEntityActions } from '../../projects/hooks/use-entity-actions';
import { useActiveWorkspace } from '../../workspaces/api';
import { useToday } from '../../../hooks/use-now';
import * as fmt from '../../../lib/format';
import { OVERDUE_INVOICES_PATH, PAGES, PENDING_QUOTES_PATH } from '../../../app/pages';
import { unarchived } from '../../../lib/archive';
import { LATE_COLOR } from '../../../components/feedback/feedback-colors';

type CardId = 'tasks' | 'routines' | 'agenda' | 'chrono' | 'shopping' | 'expiring' | 'billing' | 'quotes' | 'treasury' | 'mail' | 'time';
const DEFAULT_ORDER: CardId[] = ['tasks', 'routines', 'agenda', 'chrono', 'shopping', 'expiring', 'billing', 'quotes', 'treasury', 'mail', 'time'];

/** Cards a personal workspace does not have (no invoicing). */
const PRO_CARDS = new Set<CardId>(['billing', 'quotes']);

/**
 * Home page: everything at a glance. Quick creation of a client or a project, key figures (tasks, time,
 * mails, invoicing, treasury) linking to their pages, then condensed cards: tasks of the day, routines of the day, agenda,
 * timer and alarms, shopping, lots soon expired, invoicing, quotes, treasury, unread mails and time, reordered by drag and drop
 * (order kept in the browser). A personal workspace has no client, invoicing nor quotes.
 * @returns {JSX.Element} Home page.
 */
export function HomePage() {
  const { data: user } = useMe();
  // Changes at midnight on its own.
  const today = useToday();
  const { context } = useTaskContext();
  const myTasks = useMyTodayTasks(context, today);
  const time = useWeekTime(today);
  const projection = useTreasuryProjection({ today, from: today, until: addDays(today, 90) });
  const at30 = projection.data ? balanceIn30Days(projection.data.series, today) : undefined;
  const accounts = useMailAccounts();
  const hasMail = unarchived(accounts.data ?? []).length > 0;
  const unread = useUnreadMailCount(hasMail);
  const actions = useEntityActions();
  const { perso } = useActiveWorkspace();
  // A personal workspace has no invoicing: its figures are not read.
  const { summary, isError: summaryFailed } = useBillingSummary(today, !perso);
  const receivables = useReceivables(!perso);
  const [storedOrder, setStoredOrder] = useLocalStorage<CardId[]>({ key: 'ordo.home.cards', defaultValue: DEFAULT_ORDER });
  // Cards added since the order was saved go last; removed ones are dropped.
  const order = [...storedOrder.filter((id) => DEFAULT_ORDER.includes(id)), ...DEFAULT_ORDER.filter((id) => !storedOrder.includes(id))];
  const customized = order.join() !== DEFAULT_ORDER.join();
  const shown = perso ? order.filter((id) => !PRO_CARDS.has(id)) : order;
  const cards: Record<CardId, ReactNode> = {
    tasks: <TasksCard context={context} todayTasks={myTasks.tasks} today={today} />,
    routines: <RoutinesCard today={today} />,
    agenda: <AgendaCard today={today} />,
    chrono: <ChronoCard context={context} />,
    shopping: <ShoppingCard />,
    expiring: <ExpiringLotsCard />,
    billing: <BillingCard summary={summary} failed={summaryFailed} today={today} />,
    quotes: <QuotesCard summary={summary} failed={summaryFailed} today={today} />,
    treasury: <TreasuryCard projection={projection.data} today={today} />,
    mail: <MailCard today={today} />,
    time: <TimeCard context={context} time={time} />,
  };

  return (
    <Stack gap="lg">
      <PageHeader
        title={`Bonjour ${user?.username ?? ''}`}
        actions={
          <>
            {!perso && (
              <ActionButton priority="secondary" icon={<UserPlusIcon aria-hidden />} onClick={() => actions.openClientForm()}>
                Nouveau client
              </ActionButton>
            )}
            <ActionButton icon={<FolderPlusIcon aria-hidden />} onClick={() => actions.openProjectForm()}>
              Nouveau projet
            </ActionButton>
          </>
        }
      />

      <SimpleGrid cols={{ base: 2, sm: 3, xl: perso ? 4 : 6 }} spacing="md">
        <StatTile
          label="Tâches du jour"
          value={myTasks.tasks?.length ?? 0}
          hint={myTasks.overdue > 0 ? `${myTasks.overdue} en retard` : 'Aucune en retard'}
          hintColor={myTasks.overdue > 0 ? LATE_COLOR : 'dimmed'}
          to={PAGES.tasks.path}
          loading={!myTasks.tasks}
        />
        <StatTile label="Temps cette semaine" value={formatDuration(time?.week ?? 0)} hint={`Aujourd’hui : ${formatDuration(time?.today ?? 0)}`} to={PAGES.time.path} loading={!time} />
        <StatTile
          label="Mails non lus"
          value={hasMail ? (unread.data ?? '—') : '—'}
          hint={hasMail ? 'Boîte de réception' : 'Aucune boîte configurée'}
          to={PAGES.mail.path}
          loading={accounts.isPending || (hasMail && unread.isPending)}
        />
        {!perso && (
          <>
            <StatTile
              label="À encaisser"
              value={fmt.money(receivables.receivable)}
              hint={receivables.lateTotal > 0 ? `${fmt.money(receivables.lateTotal)} en retard` : 'Rien en retard'}
              hintColor={receivables.lateTotal > 0 ? LATE_COLOR : 'dimmed'}
              to={OVERDUE_INVOICES_PATH}
              loading={receivables.isPending}
              failed={receivables.isError}
            />
            <StatTile label="Devis en attente" value={summary?.pendingQuotes.length ?? 0} hint={`${fmt.money(summary?.pendingQuotesNet ?? 0)} HT`} to={PENDING_QUOTES_PATH} loading={!summary} failed={summaryFailed} />
          </>
        )}
        <StatTile
          label="Trésorerie"
          value={fmt.money(projection.data?.balance ?? 0)}
          hint={at30 ? `${IN_30_DAYS} : ${fmt.money(at30.balance)}` : undefined}
          hintColor={at30 && at30.balance < 0 ? 'red' : 'dimmed'}
          to={PAGES.treasury.path}
          loading={!projection.data}
        />
      </SimpleGrid>

      <SortableGrid
        items={shown.map((id) => ({ id, node: cards[id] }))}
        cols={{ base: 1, md: 2, xl: 3 }}
        // Hidden cards go after the others.
        onMove={(_, from, to) => {
          const ids = arrayMove(shown, from, to);
          setStoredOrder([...ids, ...order.filter((id) => !ids.includes(id))]);
        }}
      />
      {customized && (
        <Group justify="center">
          <ActionButton priority="tertiary" icon={<ArrowCounterClockwiseIcon aria-hidden />} onClick={() => setStoredOrder(DEFAULT_ORDER)}>
            Disposition par défaut
          </ActionButton>
        </Group>
      )}
    </Stack>
  );
}
