import { DEFAULT_SCHEDULE_KIND_LABEL, mapById, readScheduleCases, readScheduleExceptions } from '@ordo/shared';
import type { DataColumn } from '../../../components/data-table/table/data-table';
import { stateColumn, type ColumnState } from '../../../components/data-table/table/state-column';
import { itemChoices } from '../../../components/items/item-look';
import * as fmt from '../../../lib/format';
import { PERIOD_STATES, periodState, type PeriodState } from '../../../lib/periods';
import { useCommentCounts } from '../../comments/api';
import { commentColumn } from '../../comments/components/comment-column';
import { useDefaultScheduleKind, useScheduleTypes, useWorkSchedules, type ScheduleType, type WorkSchedule } from '../api';
import { describeScheduleCase } from '../lib/schedule-text';

/** State of a schedule today (the values kept in the saved views' filters). */
export type ScheduleState = 'CURRENT' | 'UPCOMING' | 'PAST';
/** State of its period, for its label and color. */
const PERIOD_OF: Record<ScheduleState, PeriodState> = { CURRENT: 'current', UPCOMING: 'upcoming', PAST: 'past' };
const STATE_OF: Record<PeriodState, ScheduleState> = { current: 'CURRENT', upcoming: 'UPCOMING', past: 'PAST' };
/** States of a schedule, in their order, with the label and the colour of their period. */
const SCHEDULE_STATES: ColumnState<ScheduleState>[] = (['CURRENT', 'UPCOMING', 'PAST'] as const).map((id) => ({ id, ...PERIOD_STATES[PERIOD_OF[id]] }));

/** Row of the table of the schedules: a schedule, its state today, its exceptions. */
export type ScheduleRow = { schedule: WorkSchedule; state: ScheduleState; exceptions: ReturnType<typeof readScheduleExceptions> };
/** Kind filter value of the schedules without kind. */
export const NO_KIND = 'none';
/** Kind of the éphémérides without kind (there is no default kind of éphémérides). */
export const NO_KIND_LABEL = 'Sans type';
/** Kind filter value of the éphémérides without kind, in the table of both natures (the créneaux without kind: `NO_KIND`). */
export const NO_EPHEMERIS_KIND = 'none-ephemeris';

/**
 * Nature of a schedule, as the column « Nature » names it: its cell (`label`), its filter and its groups (`group`); the
 * values kept in the saved views' filters.
 */
const NATURES = [
  { value: 'SLOT', label: 'Créneau', group: 'Créneaux', ephemeris: false },
  { value: 'EPHEMERIS', label: 'Éphéméride', group: 'Éphémérides', ephemeris: true },
] as const;

/**
 * State of a schedule on a day: current, upcoming or past.
 * @param {WorkSchedule} schedule Schedule.
 * @param {string} today YYYY-MM-DD.
 * @returns {ScheduleState} State.
 */
export function scheduleState(schedule: WorkSchedule, today: string): ScheduleState {
  return STATE_OF[periodState(schedule.startDate, schedule.endDate ?? null, today)];
}

/**
 * Rows of the table of the créneaux or of the éphémérides: each schedule with its state today and its exceptions (also
 * filtered in the calendar).
 * @param {readonly WorkSchedule[]} schedules Schedules.
 * @param {string} today YYYY-MM-DD.
 * @returns {ScheduleRow[]} Rows.
 */
export function scheduleRows(schedules: readonly WorkSchedule[], today: string): ScheduleRow[] {
  // eslint-disable-next-line no-restricted-syntax -- scheduleRows itself.
  return schedules.map((schedule) => ({ schedule, state: scheduleState(schedule, today), exceptions: readScheduleExceptions(schedule.exceptions) }));
}

/** Columns of the table of the créneaux, of the éphémérides or of both, with what they read. */
interface ScheduleColumns {
  columns: DataColumn<ScheduleRow>[];
  /** Schedules of that nature (of both: all). */
  schedules: WorkSchedule[] | undefined;
  /** Kinds of that nature (of both: all). */
  types: ScheduleType[] | undefined;
  /** Kind of the créneaux without kind. */
  defaultKind: ReturnType<typeof useDefaultScheduleKind>['data'];
  /** Every kind, by id. */
  typeById: Map<string, ScheduleType>;
  /**
   * Name of the schedules of a nature without kind: the working hours for the créneaux, « Sans type » for the
   * éphémérides.
   * @param {boolean} ephemeris An éphéméride.
   * @returns {string} Name.
   */
  defaultLabelOf: (ephemeris: boolean) => string;
}

/**
 * Columns of the table of the créneaux and éphémérides (`null`: both, with their nature), or of one nature (the
 * filters of the calendar), with their kinds and comments: in the table, and in the settings of the calendar.
 * @param {boolean | null} [nature=null] The éphémérides (true), the créneaux (false) or both (null). Optional.
 * @returns {ScheduleColumns} Columns, with the schedules and kinds they read.
 */
export function useScheduleColumns(nature: boolean | null = null): ScheduleColumns {
  const { data: allSchedules } = useWorkSchedules();
  const schedules = nature === null ? allSchedules : allSchedules?.filter((schedule) => schedule.ephemeris === nature);
  const { data: allTypes } = useScheduleTypes();
  const types = nature === null ? allTypes : allTypes?.filter((type) => type.ephemeris === nature);
  const { data: defaultKind } = useDefaultScheduleKind();
  const typeById = mapById(allTypes ?? []);
  /**
   * Name of the schedules of a nature without kind.
   * @param {boolean} ephemeris An éphéméride.
   * @returns {string} Name.
   */
  const defaultLabelOf = (ephemeris: boolean) => (ephemeris ? NO_KIND_LABEL : (defaultKind?.label ?? DEFAULT_SCHEDULE_KIND_LABEL));
  /**
   * Filter value of the schedules of a nature without kind: in the table of both natures one value for each (the
   * éphémérides alone, in the filters of the calendar, keep `NO_KIND`).
   * @param {boolean} ephemeris An éphéméride.
   * @returns {string} Value.
   */
  const noKindOf = (ephemeris: boolean) => (nature === null && ephemeris ? NO_EPHEMERIS_KIND : NO_KIND);
  const noKindOptions = (nature === null ? [false, true] : [nature]).map((ephemeris) => ({ value: noKindOf(ephemeris), label: defaultLabelOf(ephemeris) }));
  /**
   * Name of the kind of a schedule.
   * @param {WorkSchedule} schedule Schedule.
   * @returns {string} Name.
   */
  const kindLabel = (schedule: WorkSchedule) => (schedule.typeId ? (typeById.get(schedule.typeId)?.label ?? '') : defaultLabelOf(schedule.ephemeris));
  const scheduleComments = useCommentCounts(
    'SCHEDULE',
    (schedules ?? []).map((schedule) => schedule.id),
  );
  /**
   * Nature of a schedule (`NATURES`).
   * @param {WorkSchedule} schedule Schedule.
   * @returns {(typeof NATURES)[number]} Nature.
   */
  const natureOf = (schedule: WorkSchedule) => NATURES.find((item) => item.ephemeris === schedule.ephemeris)!;
  const natureColumn: DataColumn<ScheduleRow> = {
    id: 'nature',
    required: true,
    label: 'Nature',
    size: 120,
    sortValue: ({ schedule }) => natureOf(schedule).label,
    text: ({ schedule }) => natureOf(schedule).label,
    filter: { kind: 'choice', value: ({ schedule }) => natureOf(schedule).value, options: NATURES.map(({ value, group }) => ({ value, label: group })) },
    groupable: true,
  };
  const columns: DataColumn<ScheduleRow>[] = [
    ...(nature === null ? [natureColumn] : []),
    { id: 'label', required: true, label: 'Libellé', size: 220, locked: true, bulk: true, sortValue: ({ schedule }) => schedule.label, text: ({ schedule }) => schedule.label },
    {
      id: 'type',
      required: true,
      bulk: true,
      label: 'Type',
      size: 160,
      sortValue: ({ schedule }) => kindLabel(schedule),
      text: ({ schedule }) => kindLabel(schedule),
      filter: {
        kind: 'choice',
        value: ({ schedule }) => schedule.typeId ?? noKindOf(schedule.ephemeris),
        options: [...noKindOptions, ...itemChoices(types ?? [])],
      },
      groupable: true,
    },
    {
      id: 'start',
      required: true,
      bulk: true,
      label: 'Début',
      size: 120,
      sortValue: ({ schedule }) => schedule.startDate,
      text: ({ schedule }) => fmt.day(schedule.startDate),
      filter: { kind: 'date', value: ({ schedule }) => schedule.startDate },
    },
    {
      id: 'end',
      bulk: true,
      label: 'Fin',
      size: 120,
      sortValue: ({ schedule }) => (schedule.endDate ? schedule.endDate : '9999-12-31'),
      text: ({ schedule }) => (schedule.endDate ? fmt.day(schedule.endDate) : 'Sans fin'),
      filter: { kind: 'date', value: ({ schedule }) => schedule.endDate || null },
    },
    {
      id: 'hours',
      label: 'Horaires',
      size: 320,
      text: ({ schedule, exceptions }) =>
        [...readScheduleCases(schedule.cases, schedule.startDate).map((item) => describeScheduleCase(item, schedule.startDate)), ...exceptions.flatMap((exception) => (exception.reason ? [exception.reason] : []))]
          .filter(Boolean)
          .join(' ; '),
    },
    stateColumn<ScheduleRow, ScheduleState>({ id: 'state', required: true, label: 'État', size: 110, states: SCHEDULE_STATES, value: ({ state: rowState }) => rowState, groupable: true }),
    commentColumn<ScheduleRow>(scheduleComments, ({ schedule }) => schedule.id),
  ];
  return { columns, schedules, types, defaultKind, typeById, defaultLabelOf };
}
