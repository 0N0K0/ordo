import { chartPeriodAt, chartPeriodPick, sameChartPeriod, shiftChartPeriod, type ChartConfig } from '@ordo/shared';
import { PeriodNav } from '../../../components/page/PeriodNav';
import { PeriodPicker } from '../../../components/page/PeriodPicker';
import { parisToday } from '../../../lib/dates';
import { periodLabel } from '../lib/aggregate';

interface ChartPeriodNavProps {
  /** Title of the chart, in the hidden labels of the buttons. */
  chart: string;
  /** Period saved in the chart. */
  saved: ChartConfig['period'];
  /** Period shown (the saved one, or the one it was moved to). */
  shown: ChartConfig['period'];
  /** Part of the chart that alone follows its period, after « de » (« de la trésorerie », « des budgets », `periodPartNames`): the buttons say so. Optional. Default = the whole chart. */
  part?: string;
  /** Shows a period, or the saved one again (null). */
  onChange: (period: ChartConfig['period'] | null) => void;
}

/**
 * Period shown by a chart of a dashboard, moved from its card, compact: « Aujourd’hui » back to the saved period, the
 * previous and next periods (a calendar month, quarter or year by one; a rolling period by its length), and the
 * period chosen by a month, a year, or the last day of a rolling period. The saved period does not change. When only
 * its treasury or budgets part follows the period, the buttons name it.
 * @param {ChartPeriodNavProps} props Component props.
 * @returns {JSX.Element} Navigation.
 */
export function ChartPeriodNav({ chart, saved, shown, part, onChange }: ChartPeriodNavProps) {
  const today = parisToday();
  const pick = chartPeriodPick(shown, today);
  /**
   * Shows a period: the saved one again when it covers the same days.
   * @param {ChartConfig['period']} period Period.
   * @returns {void}
   */
  const of = part ? ` ${part}` : '';
  const show = (period: ChartConfig['period']) => onChange(sameChartPeriod(period, saved, today) ? null : period);
  return (
    <PeriodNav
      compact
      item={chart}
      current={shown === saved}
      todayHint={`Revenir à la période enregistrée${of}`}
      labels={{ previous: `Période précédente${of}`, next: `Période suivante${of}` }}
      onToday={() => onChange(null)}
      onPrevious={() => show(shiftChartPeriod(shown, -1, today))}
      onNext={() => show(shiftChartPeriod(shown, 1, today))}
    >
      {pick && (
        <PeriodPicker
          compact
          item={chart}
          label={periodLabel(shown)}
          scale={pick.scale}
          day={pick.day}
          caption={pick.scale === 'day' ? 'Dernier jour de la période' : undefined}
          onChange={(day) => show(chartPeriodAt(shown, day, today))}
        />
      )}
    </PeriodNav>
  );
}
