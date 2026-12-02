import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DayBlocksReadersContext, DaysAheadContext, useDaysAheadSource, type DaysAhead } from '../hooks/use-day-blocks';

/**
 * Places the days ahead (`useDaysAheadSource`) and hands them on (`onChange`); shown only while a screen reads them.
 * @param {{ onChange: (ahead: DaysAhead | null) => void }} props What receives the days ahead (null once it is gone).
 * @returns {null} Nothing shown.
 */
function DaysAheadSource({ onChange }: { onChange: (ahead: DaysAhead | null) => void }) {
  const ahead = useDaysAheadSource();
  useEffect(() => onChange(ahead), [ahead, onChange]);
  useEffect(() => () => onChange(null), [onChange]);
  return null;
}

/**
 * The days ahead placed once for the whole app (`useDaysAheadSource`): the agenda, « Ma journée », the table and the
 * panel of the tasks read the same computation (`useDayBlocks`, `useTaskDayAlerts`). Placed only while one of them is
 * shown; while a new placement waits for what it reads (another last day of the tasks, a new day), the last one with
 * everything loaded stays (the alerts do not blink).
 * @param {{ children: ReactNode }} props Screens.
 * @returns {JSX.Element} Provider.
 */
export function DayBlocksProvider({ children }: { children: ReactNode }) {
  const [readers, setReaders] = useState(0);
  const [ahead, setAhead] = useState<DaysAhead | null>(null);
  const read = useCallback(() => {
    setReaders((count) => count + 1);
    return () => setReaders((count) => count - 1);
  }, []);
  const receive = useCallback((next: DaysAhead | null) => setAhead((last) => (!next || next.ready || !last?.ready ? next : last)), []);
  // The tasks with no day, as a key: the same set while the same tasks are alerts (what reads it is not drawn again).
  const alertKey = ahead?.ready ? [...ahead.placed.unplaced].sort().join(' ') : '';
  const alerts = useMemo<ReadonlySet<string>>(() => new Set(alertKey ? alertKey.split(' ') : []), [alertKey]);
  const control = useMemo(() => ({ read, alerts }), [read, alerts]);
  return (
    <DayBlocksReadersContext.Provider value={control}>
      <DaysAheadContext.Provider value={ahead}>
        {children}
        {readers > 0 && <DaysAheadSource onChange={receive} />}
      </DaysAheadContext.Provider>
    </DayBlocksReadersContext.Provider>
  );
}
