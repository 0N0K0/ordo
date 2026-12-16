import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
// eslint-disable-next-line folders/page-imports -- the page itself, rendered by its test.
import { AlarmsPage } from '../../src/features/alarms/pages/AlarmsPage';
import { openFormPanel } from '../../src/components/panels/panels';
import { CountdownList } from '../../src/features/countdowns/components/CountdownList';
import { useAlarmPage, type AlarmPageState } from '../../src/features/alarms/hooks/use-alarm-page';
import { PAGES } from '../../src/app/pages';
import { Themed } from './themed';

// A timer is launched in place (`docs/ux.md`, « Où se trouvent les formulaires »): « Lancer un minuteur » opens its
// form in a card at the top of the list of timers, never in the side panel; from a popover or another page, the page
// « Alarmes » with that card opened, a dead time of an item given by the navigation.

vi.mock('../../src/features/countdowns/api', () => ({
  useCountdowns: () => ({ data: [], isPending: false }),
  useSavedCountdowns: () => ({ data: [] }),
  useCountdownMutations: () => ({ start: { mutate: vi.fn(), isPending: false } }),
}));
vi.mock('../../src/features/workspaces/api', () => ({ useWorkspaces: () => ({ data: { currentWorkspaceId: 'workspace' } }) }));
vi.mock('../../src/components/panels/panels', async (original) => ({ ...(await original<object>()), openFormPanel: vi.fn() }));
// The page « Alarmes » around the column « Minuteurs »: its other columns left out.
vi.mock('../../src/features/tasks/hooks/use-task-context', () => ({ useTaskContext: () => ({ context: undefined }) }));
vi.mock('../../src/features/alarms/api', () => ({ useAlarms: () => ({ data: [], isPending: true, isFetching: false }) }));
vi.mock('../../src/features/alarms/components/UpcomingReminderList', () => ({ UpcomingReminderList: () => null }));
vi.mock('../../src/features/countdowns/components/SavedCountdownsSettings', () => ({ SavedCountdownsSettings: () => null }));

/** A dead time of a task, launched from its menu. */
const LAUNCH = {
  item: { taskId: 'task', subject: 'Lessive', path: '/tasks', linkLabel: 'Voir la tâche' },
  deadTimes: [{ label: 'Lave-linge', minutes: 90 }],
  deadTime: { label: 'Lave-linge', minutes: 90 },
};

/**
 * Where the page « Alarmes » is led: its address and what the navigation gives.
 * @returns {JSX.Element} Address.
 */
function Landed() {
  const { pathname, search, state } = useLocation();
  return <output>{`${pathname}${search} ${(state as AlarmPageState | null)?.countdownLaunch?.item?.subject ?? '-'}`}</output>;
}

/**
 * A button launching a dead time from another place (a menu of a task).
 * @param {{ launch?: typeof LAUNCH }} props Dead time launched. Optional. Default = the one of « Lessive ».
 * @returns {JSX.Element} Button.
 */
function DeadTimeMenu({ launch = LAUNCH }: { launch?: typeof LAUNCH }) {
  const alarmPage = useAlarmPage();
  return (
    <button type="button" onClick={() => alarmPage.launchCountdown(launch)}>
      Lave-linge
    </button>
  );
}

/**
 * The app routed at « / », the page « Alarmes » showing where it was led.
 * @param {{ children: ReactNode }} props Page at « / ».
 * @returns {JSX.Element} App.
 */
function App({ children }: { children: ReactNode }) {
  return (
    <Themed>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={children} />
          <Route path={PAGES.alarms.path} element={<Landed />} />
        </Routes>
      </MemoryRouter>
    </Themed>
  );
}

describe('launching a timer', () => {
  it('« Lancer un minuteur »: its form in place, the button waiting while it is open, closed by « Annuler »', async () => {
    render(
      <App>
        <CountdownList />
      </App>,
    );
    /**
     * The button « Lancer un minuteur », as rendered now.
     * @returns {HTMLButtonElement} Button.
     */
    const launcher = () => screen.getByRole('button', { name: 'Lancer un minuteur' }) as HTMLButtonElement;
    await act(() => launcher().click());
    expect(screen.getByText('Nouveau minuteur')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lancer' })).toBeTruthy();
    expect(launcher().disabled || launcher().dataset.disabled === 'true').toBe(true);
    await act(() => screen.getByRole('button', { name: 'Annuler' }).click());
    expect(screen.queryByText('Nouveau minuteur')).toBeNull();
    expect(launcher().disabled).toBe(false);
    expect(openFormPanel).not.toHaveBeenCalled();
  });

  it('a dead time given by the page: its form prefilled, titled with its item', () => {
    render(
      <App>
        <CountdownList launching={LAUNCH} onLaunchingChange={vi.fn()} />
      </App>,
    );
    expect(screen.getByText('Temps mort · Lessive')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: /Durée/ }) as HTMLInputElement).value).toBe('1:30');
  });

  it('the page « Alarmes » asked: the card of the dead time opened, the address left on its column; a card open kept', async () => {
    /**
     * The address of the page, as it is now.
     * @returns {JSX.Element} Address.
     */
    function Address() {
      const { search } = useLocation();
      return <output>{search}</output>;
    }
    render(
      <Themed>
        <MemoryRouter initialEntries={[{ pathname: PAGES.alarms.path, search: '?countdown=new', state: { countdownLaunch: LAUNCH } satisfies AlarmPageState }]}>
          <AlarmsPage />
          <Address />
          <DeadTimeMenu launch={{ ...LAUNCH, item: { ...LAUNCH.item, taskId: 'other', subject: 'Vaisselle' } }} />
        </MemoryRouter>
      </Themed>,
    );
    expect(screen.getByText('Temps mort · Lessive')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: /Durée/ }) as HTMLInputElement).value).toBe('1:30');
    expect(screen.getByRole('status').textContent).toBe('?tab=countdowns');
    expect(openFormPanel).not.toHaveBeenCalled();
    // Another dead time asked meanwhile: the card open kept, with what is typed in it.
    await act(() => screen.getByRole('button', { name: 'Lave-linge' }).click());
    expect(screen.getByText('Temps mort · Lessive')).toBeTruthy();
    expect(screen.queryByText('Temps mort · Vaisselle')).toBeNull();
  });

  it('in a popover, or from another place: the page « Alarmes », the launch asked with its dead time', async () => {
    const { unmount } = render(
      <App>
        <CountdownList compact />
      </App>,
    );
    await act(() => screen.getByRole('button', { name: 'Lancer un minuteur' }).click());
    expect(screen.getByRole('status').textContent).toBe('/alarms?countdown=new -');
    unmount();
    render(
      <App>
        <DeadTimeMenu />
      </App>,
    );
    await act(() => screen.getByRole('button', { name: 'Lave-linge' }).click());
    expect(screen.getByRole('status').textContent).toBe('/alarms?countdown=new Lessive');
  });
});
