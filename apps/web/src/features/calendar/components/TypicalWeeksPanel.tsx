import { List, Stack, Text } from '@mantine/core';
import type { EventInput } from '@fullcalendar/core';
import { NO_TYPICAL_WEEK, slotPlacements, TYPICAL_WEEKS_MAX, typicalWeeks, typicalWeeksRefusal } from '@ordo/shared';
import { FilePdfIcon } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { FormActions } from '../../../components/dialogs/FormActions';
import { NoticeAlert } from '../../../components/feedback/NoticeAlert';
import { ListSkeleton } from '../../../components/feedback/Skeletons';
import { PeriodField } from '../../../components/inputs/PeriodField';
import * as fmt from '../../../lib/format';
import { countOf } from '../../../lib/text';
import { useAsyncAction } from '../../../lib/use-async-action';
import { useScheduleSources } from '../api';
import { scheduleSources, type ShownSlots, slotEvents, slotInstant, slotLook } from '../lib/calendar-events';
import { downloadTypicalWeeksPdf, pdfItems } from '../lib/calendar-pdf';
import { scheduleChoices } from '../lib/layer-label';
import classes from '../pages/CalendarPage.module.css';
import { HiddenChecklist } from './HiddenChecklist';

/**
 * Events of a typical week, as its PDF draws them: the bars, the thin lines and the whole days in the background as
 * the week of the agenda shows them (`slotEvents`), and the hours of each créneau or éphéméride in the background as
 * a block named after it (its own name, not its kind's), drawn with its hours as the events, in the light look of its
 * background (`slotLook`).
 * @param {readonly (ShownSlots & { schedule: { label: string } })[]} sources Créneaux and éphémérides taken into account,
 * with their slots of the week.
 * @returns {EventInput[]} Events.
 */
function typicalWeekEvents(sources: readonly (ShownSlots & { schedule: { label: string } })[]): EventInput[] {
  // The hours in the background become blocks: the bars, the thin lines (a lane) and the whole days stay.
  const kept = slotEvents(sources, false).filter(
    (event) => event.display !== 'background' || typeof event.extendedProps?.slotLane === 'number' || (String(event.start).endsWith('T00:00:00') && String(event.end).endsWith('T00:00:00')),
  );
  const blocks = sources.flatMap((source) => {
    const { print } = slotLook(source, 'background');
    return slotPlacements(source.display, false, source.slots, new Map())
      // A whole day of hours over several days is kept above (drawn once).
      .filter(({ place, wholeDay, slot }) => place === 'background' && !wholeDay && !(slot.start === '00:00' && slot.end === '24:00'))
      .map(({ slot }): EventInput => ({ title: source.schedule.label, start: slotInstant(slot.date, slot.start), end: slotInstant(slot.date, slot.end), extendedProps: { kind: 'slot', print } }));
  });
  return [...kept, ...blocks];
}

interface TypicalWeeksPanelProps {
  /** Period offered first (that of the agenda). */
  period: { from: string; to: string };
  /** Créneaux and éphémérides left out first (those the view of the agenda hides). */
  hidden: readonly string[];
  /** Closes the panel. */
  onClose: () => void;
}

/**
 * Export of the typical weeks of a period: the period, and the créneaux and éphémérides taken into account (of the
 * workspace and of the workspaces it subscribes to, the archived ones apart); the typical weeks they give, counted
 * as they change (`typicalWeeks`, from their rules only), and their PDF, a page each, 6 at most (« Générer » disabled
 * beyond, with the reason). A skeleton until the schedules are read.
 * @param {TypicalWeeksPanelProps} props Component props.
 * @returns {JSX.Element} Panel content.
 */
export function TypicalWeeksPanel({ period, hidden: initiallyHidden, onClose }: TypicalWeeksPanelProps) {
  const [[from, to], setPeriod] = useState<[string, string]>([period.from, period.to]);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set(initiallyHidden));
  const { schedules, foreign, types, defaultKind } = useScheduleSources();
  const loaded = schedules !== undefined && foreign !== undefined && types !== undefined;
  const sources = useMemo(() => scheduleSources(schedules ?? [], foreign ?? [], types ?? [], defaultKind, false), [schedules, foreign, types, defaultKind]);
  const chosen = useMemo(() => sources.filter((source) => !hidden.has(source.schedule.id)), [sources, hidden]);
  const weeks = useMemo(() => typicalWeeks(chosen.map((source) => source.rule), from, to), [chosen, from, to]);
  // « de septembre à décembre 2026 »: the period of the document.
  const months = fmt.monthPeriod(from, to);
  const refusal = weeks.length > TYPICAL_WEEKS_MAX ? typicalWeeksRefusal(weeks.length) : weeks.length ? null : NO_TYPICAL_WEEK;
  // Each typical week drawn as the week of the agenda shows its slots, then as the PDF prints them.
  const { run: generate, loading } = useAsyncAction(
    () =>
      downloadTypicalWeeksPdf({
        title: months,
        weeks: weeks.map((week) => ({
          name: week.name,
          monday: week.weeks[0],
          items: pdfItems(
            typicalWeekEvents(chosen.map((source) => ({ ...source, slots: week.slots.filter((slot) => slot.scheduleId === source.rule.id) }))),
            { closed: classes.closed, archived: classes.archived },
          ),
        })),
      }),
    { success: 'Semaines types exportées.', fallback: 'Export PDF impossible.', onDone: onClose },
  );
  return (
    <Stack gap="sm">
      <Text size="sm">Une page par semaine type : les semaines de la période qui ont les mêmes créneaux et éphémérides, d’après leurs répétitions seules (sans leurs exceptions : jours modifiés, déplacés ou supprimés).</Text>
      <PeriodField label="Période" required value={[from, to]} onChange={([start, end]) => start && end && setPeriod([start, end])} />
      {loaded ? (
        <>
          <HiddenChecklist label="Créneaux et éphémérides" empty="Aucun créneau." choices={scheduleChoices(sources)} hidden={hidden} onChange={(next) => setHidden(new Set(next))} />
          {/* The typical weeks found, by their names, even beyond what a document shows: where they come from. */}
          <NoticeAlert kind={refusal ? 'warning' : 'info'} title={refusal ?? `${countOf(weeks.length, 'semaine type', 'semaines types')}, ${months}`}>
            {weeks.length > 0 && (
              <List size="sm">
                {weeks.map((week) => (
                  <List.Item key={week.weeks[0]}>{week.name}</List.Item>
                ))}
              </List>
            )}
          </NoticeAlert>
        </>
      ) : (
        <ListSkeleton items={4} />
      )}
      <FormActions onCancel={onClose} submitLabel="Générer" submitIcon={<FilePdfIcon aria-hidden />} loading={loading} disabled={!loaded || refusal !== null} onSubmit={() => void generate()} />
    </Stack>
  );
}
