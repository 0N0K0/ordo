import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
// eslint-disable-next-line folders/page-imports -- the page itself, rendered by its test.
import { AlarmsPage } from '../../src/features/alarms/pages/AlarmsPage';
import { openFormPanel } from '../../src/components/panels/panels';
import { CountdownList } from '../../src/features/countdowns/components/CountdownList';
import { useAlarmPage } from '../../src/features/alarms/hooks/use-alarm-page';
import { useItemLaunchers } from '../../src/features/countdowns/hooks/use-saved-countdowns';
import { DeadTimesField } from '../../src/features/countdowns/components/DeadTimesField';
import type { CountdownItem } from '../../src/features/countdowns/lib/countdowns';
import { PAGES } from '../../src/app/pages';
import { Themed } from './themed';

// A timer is launched in place (`docs/ux.md`, « Où se trouvent les formulaires »): « Lancer un minuteur » opens its
// form in a card at the top of the list of timers, never in the side panel; from a popover or « Ajouter › Minuteur »,
// the page « Alarmes » with that card opened. A dead time of an item starts at once, with its own duration.

const start = { mutate: vi.fn(), isPending: false };

vi.mock('../../src/features/countdowns/api', () => ({
  useCountdowns: () => ({ data: [], isPending: false }),
  useSavedCountdowns: () => ({ data: [] }),
  useCountdownMutations: () => ({ start }),
}));
vi.mock('../../src/features/workspaces/api', () => ({ useWorkspaces: () => ({ data: { currentWorkspaceId: 'workspace' } }) }));
vi.mock('../../src/components/panels/panels', async (original) => ({ ...(await original<object>()), openFormPanel: vi.fn() }));
// The page « Alarmes » around the column « Minuteurs »: its other columns left out.
vi.mock('../../src/features/tasks/hooks/use-task-context', () => ({ useTaskContext: () => ({ context: undefined }) }));
vi.mock('../../src/features/alarms/api', () => ({ useAlarms: () => ({ data: [], isPending: true, isFetching: false }) }));
vi.mock('../../src/features/alarms/components/UpcomingReminderList', () => ({ UpcomingReminderList: () => null }));
vi.mock('../../src/features/countdowns/components/SavedCountdownsSettings', () => ({ SavedCountdownsSettings: () => null }));

/** A task with a dead time. */
const ITEM: CountdownItem = { taskId: 'task', subject: 'Lessive', path: '/tasks', linkLabel: 'Voir la tâche' };
/** An occurrence of a routine with a dead time. */
const ROUTINE: CountdownItem = { routineId: 'routine', occurrenceDate: '2026-12-16', subject: 'Ménage', path: '/tasks', linkLabel: 'Ménage' };

/**
 * Where the page « Alarmes » is led: its address.
 * @returns {JSX.Element} Address.
 */
function Landed() {
  const { pathname, search } = useLocation();
  return <output>{`${pathname}${search}`}</output>;
}

/**
 * « Ajouter › Minuteur »: the launch of a timer asked from another place.
 * @returns {JSX.Element} Button.
 */
function AddCountdown() {
  const alarmPage = useAlarmPage();
  return (
    <button type="button" onClick={() => alarmPage.launchCountdown()}>
      Minuteur
    </button>
  );
}

/**
 * The menu entry launching the dead time of an item.
 * @param {{ item: CountdownItem }} props Item (a task, an occurrence of a routine).
 * @returns {JSX.Element} Button.
 */
function DeadTimeEntry({ item }: { item: CountdownItem }) {
  const launchers = useItemLaunchers()({ deadTimes: [{ label: 'Lave-linge', minutes: 90, ringtone: null }] }, item);
  return (
    <button type="button" onClick={launchers.deadTimes[0].launch}>
      {launchers.deadTimes[0].label}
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

  it('the page « Alarmes » asked: the card opened, the address left on its column; asked again, what is typed kept', async () => {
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
        <MemoryRouter initialEntries={[`${PAGES.alarms.path}?countdown=new`]}>
          <AlarmsPage />
          <Address />
          <AddCountdown />
        </MemoryRouter>
      </Themed>,
    );
    expect(screen.getByText('Nouveau minuteur')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('?tab=countdowns');
    fireEvent.change(screen.getByRole('textbox', { name: /Durée/ }), { target: { value: '25' } });
    await act(() => screen.getByRole('button', { name: 'Minuteur' }).click());
    expect((screen.getByRole('textbox', { name: /Durée/ }) as HTMLInputElement).value).toBe('25');
    expect(openFormPanel).not.toHaveBeenCalled();
  });

  it('in a popover, or « Ajouter › Minuteur »: the page « Alarmes », the launch asked', async () => {
    const { unmount } = render(
      <App>
        <CountdownList compact />
      </App>,
    );
    await act(() => screen.getByRole('button', { name: 'Lancer un minuteur' }).click());
    expect(screen.getByRole('status').textContent).toBe('/alarms?countdown=new');
    unmount();
    render(
      <App>
        <AddCountdown />
      </App>,
    );
    await act(() => screen.getByRole('button', { name: 'Minuteur' }).click());
    expect(screen.getByRole('status').textContent).toBe('/alarms?countdown=new');
  });

  it('a dead time from a menu: started at once with its duration and no ringtone of its own, for its item, the page kept', async () => {
    start.mutate.mockClear();
    render(
      <App>
        <DeadTimeEntry item={ITEM} />
        <DeadTimeEntry item={ROUTINE} />
      </App>,
    );
    const [task, routine] = screen.getAllByRole('button', { name: 'Lave-linge (1 h 30)' });
    await act(() => task.click());
    await act(() => routine.click());
    expect(start.mutate).toHaveBeenCalledTimes(2);
    expect(start.mutate.mock.calls[0][0]).toMatchObject({ label: 'Lave-linge', seconds: 5400, ringtone: null, taskId: 'task', subject: 'Lessive', workspaceId: 'workspace' });
    expect(start.mutate.mock.calls[1][0]).toMatchObject({ routineId: 'routine', occurrenceDate: '2026-12-16' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('« Lancer » of a dead time in its field: started at once with its ringtone, the field kept', async () => {
    start.mutate.mockClear();
    render(
      <App>
        <DeadTimesField value={[{ label: 'Lave-linge', minutes: 90, ringtone: 'cloche' }]} onChange={vi.fn()} item={ITEM} />
      </App>,
    );
    await act(() => screen.getByRole('button', { name: 'Lancer « Lave-linge »' }).click());
    expect(start.mutate).toHaveBeenCalledTimes(1);
    expect(start.mutate.mock.calls[0][0]).toMatchObject({ label: 'Lave-linge', seconds: 5400, ringtone: 'cloche', taskId: 'task' });
    expect(screen.getByRole('button', { name: 'Lancer « Lave-linge »' })).toBeTruthy();
    expect(openFormPanel).not.toHaveBeenCalled();
  });
});
