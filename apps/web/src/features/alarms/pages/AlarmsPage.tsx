import { ALARM_PARAMS, COUNTDOWN_PARAMS, PAGES } from '../../../app/pages';
import { useLocation } from 'react-router';
import type { CountdownLaunch } from '../../countdowns/components/CountdownForm';
import type { AlarmPageState } from '../hooks/use-alarm-page';
import { NoticeAlert } from '../../../components/feedback/NoticeAlert';
import { PageHeader } from '../../../components/page/PageHeader';
import { ActionButton } from '../../../components/actions/ActionButton';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { Stack, Text } from '@mantine/core';
import { AlarmIcon, BellIcon, BellRingingIcon, PlusIcon, TimerIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { notifyError } from '../../../components/feedback/notify';
import { useTaskContext } from '../../tasks/hooks/use-task-context';
import { AlarmList } from '../components/AlarmList';
import type { AlarmDefaults } from '../components/AlarmForm';
import { useParamsRequest } from '../../../hooks/use-search-params';
import { useAlarms } from '../api';
import classes from './AlarmsPage.module.css';
import { SubSection } from '../../../components/page/SubSection';
import { CountdownList } from '../../countdowns/components/CountdownList';
import { SavedCountdownsSettings } from '../../countdowns/components/SavedCountdownsSettings';
import { PageTabs } from '../../../components/tabs/PageTabs';
import { usePageTab } from '../../../components/tabs/use-page-tab';
import { useIsBelowDesktop } from '../../../hooks/use-is-phone';
import { UpcomingReminderList } from '../components/UpcomingReminderList';

/** Columns of the page, side by side on a large screen, tabs on a narrow one. */
const ALARM_COLUMNS = ['alarms', 'countdowns', 'reminders'] as const;
type AlarmColumn = (typeof ALARM_COLUMNS)[number];

/** Title and icon of each column (its tab on a narrow screen). */
const COLUMN_TITLES: Record<AlarmColumn, { label: string; icon: ReactNode }> = {
  alarms: { label: 'Alarmes', icon: <AlarmIcon aria-hidden /> },
  countdowns: { label: 'Minuteurs', icon: <TimerIcon aria-hidden /> },
  reminders: { label: 'Rappels à venir', icon: <BellRingingIcon aria-hidden /> },
};

/** Parameters of the address opening a card: an alarm to edit (`?edit=`), a new alarm (`?new=1`) of a task (`&task=`). */
const REQUEST_PARAMS = [ALARM_PARAMS.edit, ALARM_PARAMS.add, ALARM_PARAMS.task] as const;
/** The column « Alarmes » shown with the card asked (the tab by default, on a narrow screen). */
const ALARMS_TAB = { tab: null };
/** Parameter of the address opening the launch of a timer (`?countdown=new`). */
const COUNTDOWN_REQUEST_PARAMS = [COUNTDOWN_PARAMS.launch] as const;
/** The column « Minuteurs » shown with the launch asked (its tab, on a narrow screen). */
const COUNTDOWNS_TAB = { tab: 'countdowns' };

/** The column « Alarmes »: its alarms, a new one being created (its values), the one edited, and their opening. */
interface AlarmsColumnProps {
  context: ReturnType<typeof useTaskContext>['context'];
  adding: AlarmDefaults | null;
  setAdding: (adding: AlarmDefaults | null) => void;
  editing: string | null;
  setEditing: (id: string | null) => void;
  /** Alarm asked by the address (`?edit=`), to look for once the alarms are loaded (none: none). */
  asked: string | null;
  /** The alarm asked looked for: missing (deleted meanwhile, another workspace) or not. */
  onAskedChecked: (missing: boolean) => void;
}

/**
 * Alarms of the workspace, one card each, edited in place: skeleton while loading, « Aucune alarme. » (with « Nouvelle
 * alarme ») when none; a new alarm in a card at the top (`adding`); the alarm edited opened in its card (`editing`);
 * the alarm asked by the address looked for once the alarms are loaded and up to date (`asked`, `onAskedChecked`).
 * @param {AlarmsColumnProps} props Component props.
 * @returns {JSX.Element} Column.
 */
function AlarmsColumn({ context, adding, setAdding, editing, setEditing, asked, onAskedChecked }: AlarmsColumnProps) {
  const { data: alarms, isPending, isFetching } = useAlarms();
  const missing = asked !== null && !isPending && !isFetching ? !alarms?.some((alarm) => alarm.id === asked) : null;
  useEffect(() => {
    if (missing !== null) onAskedChecked(missing);
  }, [missing, onAskedChecked]);
  if (isPending || !context) return <ListSkeleton items={3} lines={2} />;
  // A new alarm of a task: its task, project and label (an unknown task: none).
  const task = adding?.taskId ? context.taskById.get(adding.taskId) : undefined;
  const defaults = adding && (task ? { taskId: task.id, projectId: task.projectId, label: task.label } : { ...adding, taskId: null });
  if (!alarms?.length && !adding)
    return (
      <EmptyState
        icon={<AlarmIcon aria-hidden />}
        message="Aucune alarme."
        action={
          <ActionButton priority="secondary" size="xs" icon={<PlusIcon aria-hidden />} onClick={() => setAdding({})}>
            Nouvelle alarme
          </ActionButton>
        }
      />
    );
  return <AlarmList alarms={alarms ?? []} context={context} adding={defaults} onAdded={() => setAdding(null)} editing={editing} onEdit={setEditing} />;
}

/**
 * Alarms page, in three columns of cards (tabs on a narrow screen): « Alarmes » (one-off and recurring reminders,
 * alarms when no timer runs, alarms during the timer), « Minuteurs » (the timers of the user running, then the saved
 * timers of the workspace) and « Rappels à venir » (the reminders of the next occurrence of the events, tasks and
 * routines, for 30 days). They ring while Ordo is open in a tab. The saved timers of the workspace are managed in
 * their column (`SavedCountdownsSettings` in place); the page has no settings of its own. An alarm is edited and
 * created here only, in its card: the other pages link to it (`alarmEditPath`: `?edit=<id>`, the alarm opened in its
 * card; `newAlarmPath`: `?new=1`, `&task=<id>`, a new alarm at the top, its task, project and label prefilled), the
 * request taken once and removed from the address (`useParamsRequest`), the column « Alarmes » shown; an alarm asked
 * that is not there (deleted meanwhile): « Alarme introuvable. », nothing opened; a new alarm asked while one is open:
 * the open one kept, with what is typed in it. A timer is launched here, in a card at the top of the column
 * « Minuteurs », when another place asks it (`newCountdownPath`: `?countdown=new`, the dead time of an item given by the
 * navigation, `AlarmPageState`), the column « Minuteurs » shown; one already open is kept.
 * @returns {JSX.Element} Page.
 */
export function AlarmsPage() {
  const { context } = useTaskContext();
  const [permission, setPermission] = useState(() => ('Notification' in window ? Notification.permission : 'denied'));
  const narrow = useIsBelowDesktop();
  const [tab, setTab] = usePageTab(ALARM_COLUMNS);

  // A new alarm in a card at the top of its column (its tab shown on a narrow screen), with its values (its task…).
  const [adding, setAdding] = useState<AlarmDefaults | null>(null);
  // The alarm edited in its card.
  const [editing, setEditing] = useState<string | null>(null);
  // The timer being launched in a card at the top of the column « Minuteurs » (a dead time of an item, or not).
  const [launching, setLaunching] = useState<CountdownLaunch | null>(null);
  const location = useLocation();
  // The alarm asked by the address, until the alarms loaded tell whether it is there.
  const [asked, setAsked] = useState<string | null>(null);
  /**
   * The alarm asked looked for: missing, told and closed.
   * @param {boolean} missing Not among the alarms.
   * @returns {void}
   */
  const onAskedChecked = useCallback((missing: boolean) => {
    setAsked(null);
    if (!missing) return;
    notifyError('Alarme introuvable.');
    setEditing(null);
  }, []);
  /**
   * Opens the card of a new alarm.
   * @param {AlarmDefaults} [defaults] Its values. Optional. Default = none.
   * @returns {void}
   */
  const startAdding = (defaults: AlarmDefaults = {}) => {
    setAdding(defaults);
    if (narrow) setTab('alarms');
  };
  // Asked by another page: an alarm opened in its card, or a new one (of a task).
  useParamsRequest(
    REQUEST_PARAMS,
    ({ edit, new: add, task }) => {
      if (edit) {
        setEditing(edit);
        setAsked(edit);
      }
      // A new alarm already open keeps what is typed in it.
      if (add) setAdding((current) => current ?? (task ? { taskId: task } : {}));
    },
    ALARMS_TAB,
  );
  // Asked by another page: a timer to launch, a dead time of an item given by the navigation.
  useParamsRequest(
    COUNTDOWN_REQUEST_PARAMS,
    // A launch already open keeps what is typed in it.
    () => setLaunching((current) => current ?? (location.state as AlarmPageState | null)?.countdownLaunch ?? {}),
    COUNTDOWNS_TAB,
  );

  const columns: Record<AlarmColumn, ReactNode> = {
    alarms: <AlarmsColumn context={context} adding={adding} setAdding={(value) => (value ? startAdding(value) : setAdding(null))} editing={editing} setEditing={setEditing} asked={asked} onAskedChecked={onAskedChecked} />,
    countdowns: (
      <Stack gap="md">
        <CountdownList withSaved={false} launching={launching} onLaunchingChange={setLaunching} />
        <SavedCountdownsSettings plain />
      </Stack>
    ),
    reminders: <UpcomingReminderList />,
  };

  return (
    <Stack gap="lg" className={classes.root}>
      <PageHeader
        title={PAGES.alarms.label}
        actions={
          <ActionButton icon={<PlusIcon aria-hidden />} onClick={() => startAdding()} disabled={!context || adding !== null}>
            Nouvelle alarme
          </ActionButton>
        }
      />

      {permission === 'default' && (
        <NoticeAlert kind="info" title="Notifications du navigateur">
          <Stack gap="xs" align="flex-start">
            <Text size="sm">Autorisez-les pour voir les alarmes même quand l’onglet d’Ordo n’est pas au premier plan.</Text>
            <ActionButton priority="secondary" size="xs" icon={<BellIcon aria-hidden />} onClick={() => void Notification.requestPermission().then(setPermission)}>
              Autoriser les notifications
            </ActionButton>
          </Stack>
        </NoticeAlert>
      )}

      {narrow ? (
        <PageTabs value={tab} onChange={(value) => setTab(value as AlarmColumn)} keepMounted={false}>
          <PageTabs.List>
            {ALARM_COLUMNS.map((column) => (
              <PageTabs.Tab key={column} value={column} leftSection={COLUMN_TITLES[column].icon}>
                {COLUMN_TITLES[column].label}
              </PageTabs.Tab>
            ))}
          </PageTabs.List>
          {ALARM_COLUMNS.map((column) => (
            <PageTabs.Panel key={column} value={column} className={classes.tab}>
              {columns[column]}
            </PageTabs.Panel>
          ))}
        </PageTabs>
      ) : (
        <div className={classes.columns}>
          {ALARM_COLUMNS.map((column) => (
            <SubSection key={column} title={COLUMN_TITLES[column].label} gap="sm">
              {columns[column]}
            </SubSection>
          ))}
        </div>
      )}
    </Stack>
  );
}
