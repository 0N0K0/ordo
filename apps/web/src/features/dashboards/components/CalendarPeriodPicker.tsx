import { LabeledField } from '../../../components/inputs/LabeledField';
import { SegmentedControl, Select } from '@mantine/core';
import { YearPickerInput } from '@mantine/dates';
import { MonthField } from '../../../components/inputs/MonthField';
import { CALENDAR_PERIOD, CALENDAR_SCALE_OPTIONS, calendarStart, type CalendarScale, type ChartConfig } from '@ordo/shared';
import { parisToday } from '../../../lib/dates';
import { calendarParts, ROLLING_PERIOD_OPTIONS } from '../lib/aggregate';
import { relativePeriodName } from '../../../lib/periods';

/** Name of a chosen period of each scale. */
const CHOSEN: Record<CalendarScale, string> = { month: 'Mois choisi', quarter: 'Trimestre choisi', year: 'Année choisie' };

/**
 * Which period of a scale: the current one, the previous one or a chosen one.
 * @param {CalendarScale} scale Scale.
 * @returns {{ value: string, label: string }[]} Options.
 */
const which = (scale: CalendarScale) => [
  { value: '0', label: relativePeriodName(scale, false) },
  { value: '-1', label: relativePeriodName(scale, true) },
  { value: 'chosen', label: CHOSEN[scale] },
];

/**
 * Period of a chart (invoicing, treasury): a calendar month, quarter or year — the current one (follows the date), the
 * previous one, or a chosen one (a quarter by one of its months) — or a rolling period (« 3 derniers mois »…, the same
 * as the task charts), shown and kept as it is saved.
 * @param {{ value: ChartConfig['period'], onChange: (period: ChartConfig['period']) => void }} props Period and update.
 * @returns {JSX.Element} Picker.
 */
export function CalendarPeriodPicker({ value, onChange }: { value: ChartConfig['period']; onChange: (period: ChartConfig['period']) => void }) {
  const calendar = CALENDAR_PERIOD.test(value);
  const { scale, anchor } = calendarParts(value);
  const chosen = calendar && anchor !== '0' && anchor !== '-1';
  const today = parisToday();
  const set = (nextScale: CalendarScale, nextAnchor: string) => onChange(`${nextScale}:${nextAnchor}` as ChartConfig['period']);
  return (
    <LabeledField label="Période">
      {/* A rolling period has no scale: one of the calendar ones is chosen in the list. */}
      {calendar && (
        <SegmentedControl
          size="xs"
          data={CALENDAR_SCALE_OPTIONS}
          value={scale}
          // A chosen period keeps its first day, on the new scale.
          onChange={(next) => set(next as CalendarScale, chosen ? calendarStart(next as CalendarScale, anchor) : anchor)}
        />
      )}
      <Select
        aria-label="Quelle période"
        allowDeselect={false}
        data={[
          { group: 'Calendaire', items: which(scale) },
          { group: 'Glissante', items: ROLLING_PERIOD_OPTIONS },
        ]}
        value={calendar ? (chosen ? 'chosen' : anchor) : value}
        onChange={(next) => {
          if (!next) return;
          if (ROLLING_PERIOD_OPTIONS.some((option) => option.value === next)) onChange(next as ChartConfig['period']);
          else set(scale, next === 'chosen' ? calendarStart(scale, today) : next);
        }}
      />
      {chosen &&
        (scale === 'year' ? (
          <YearPickerInput aria-label="Année" value={anchor} onChange={(date) => date && set(scale, calendarStart(scale, date))} />
        ) : (
          <MonthField aria-label={scale === 'quarter' ? 'Un mois du trimestre' : 'Mois'} value={anchor} onChange={(date) => date && set(scale, calendarStart(scale, date))} />
        ))}
    </LabeledField>
  );
}
