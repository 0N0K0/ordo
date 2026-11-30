import { skippedExceptions } from '../../src/dates/rule-exceptions';
import { describe, expect, it, vi } from 'vitest';
import {
  alarmInputSchema,
  alarmRule,
  DURATION_MAX_SECONDS,
  DURATION_MIN_SECONDS,
  durationSchema,
  durationText,
  entrySeconds,
  entryMeets,
  entrySecondsWithin,
  formatClock,
  formatDuration,
  nextOccurrence,
  nextAlarmOccurrence,
  alarmOccurrencesBetween,
  parseDuration,
  previousOccurrence,
  reachedDurationMax,
  TIME_END_IN_FUTURE,
  TIME_START_IN_FUTURE,
  timeEntryFormSchema,
  timeEntryFutureError,
} from '../../src/tasks/time';
import { addDays } from '../../src/dates/days';
import { parisInstant } from '../../src/dates/reminders';
import { rule } from '../rules';
import { prunedExceptions } from '../../src/dates/recurrence';

describe('durations of a time: 1 minute to 24 hours', () => {
  it('bounds are 60 s and 86 400 s', () => {
    expect(DURATION_MIN_SECONDS).toBe(60);
    expect(DURATION_MAX_SECONDS).toBe(86_400);
  });

  it('durationSchema refuses below 1 minute and above 24 hours, in whole seconds', () => {
    expect(durationSchema.safeParse(59).error?.issues[0].message).toBe('Au moins 1 minute.');
    expect(durationSchema.safeParse(86_401).error?.issues[0].message).toBe('24 heures maximum.');
    expect(durationSchema.safeParse(90.5).success).toBe(false);
    expect(durationSchema.safeParse(60).success).toBe(true);
    expect(durationSchema.safeParse(86_400).success).toBe(true);
  });
});

describe('parseDuration: a duration typed in a field', () => {
  it('reads « 1:30 », « 1h30 », « 1 h », « 45 min », « 90 » (minutes), « 1,5 h » (hours)', () => {
    expect(parseDuration('1:30')).toBe(5400);
    expect(parseDuration('1h30')).toBe(5400);
    expect(parseDuration('1 h')).toBe(3600);
    expect(parseDuration('45 min')).toBe(2700);
    expect(parseDuration('90')).toBe(5400);
    expect(parseDuration('1,5 h')).toBe(5400);
    expect(parseDuration(' 2H05 ')).toBe(7500);
  });

  it('refuses out of 1 minute to 24 hours', () => {
    expect(parseDuration('0')).toBeNull();
    expect(parseDuration('0:00')).toBeNull();
    expect(parseDuration('24:00')).toBe(86_400);
    expect(parseDuration('24:01')).toBeNull();
    expect(parseDuration('1441')).toBeNull();
    expect(parseDuration('25 h')).toBeNull();
  });

  it('refuses what it does not understand (minutes over 59 after a colon, words)', () => {
    expect(parseDuration('1:75')).toBeNull();
    expect(parseDuration('une heure')).toBeNull();
    expect(parseDuration('')).toBeNull();
  });

  it('durationText is read back by parseDuration', () => {
    expect(durationText(5)).toBe('0:05');
    expect(parseDuration(durationText(95))).toBe(95 * 60);
  });
});

describe('display of a duration', () => {
  it('« 45 min » under an hour, « 2 h 05 » from an hour, rounded to the minute', () => {
    expect(formatDuration(0)).toBe('0 min');
    expect(formatDuration(2699)).toBe('45 min');
    expect(formatDuration(3570)).toBe('1 h 00');
    expect(formatDuration(7500)).toBe('2 h 05');
  });

  it('a running clock « 1:05:09 », never negative', () => {
    expect(formatClock(3909)).toBe('1:05:09');
    expect(formatClock(-5)).toBe('0:00:00');
  });
});

describe('entrySeconds: live duration of a time', () => {
  const start = '2026-11-23T08:00:00.000Z';
  const base = { startedAt: start, endedAt: null, pausedAt: null, pausedSeconds: 0, duration: null };
  const at = (iso: string) => Date.parse(iso);

  it('the stored duration once stopped', () => {
    expect(entrySeconds({ ...base, endedAt: '2026-11-23T10:00:00.000Z', duration: 1234 })).toBe(1234);
  });

  it('running: up to now, less the previous pauses', () => {
    expect(entrySeconds({ ...base, pausedSeconds: 600 }, at('2026-11-23T09:00:00.000Z'))).toBe(3000);
  });

  it('paused: up to the start of the pause', () => {
    expect(entrySeconds({ ...base, pausedAt: '2026-11-23T08:30:00.000Z' }, at('2026-11-23T12:00:00.000Z'))).toBe(1800);
  });

  it('never negative', () => {
    expect(entrySeconds({ ...base, pausedSeconds: 7200 }, at('2026-11-23T09:00:00.000Z'))).toBe(0);
  });

  it('whole seconds', () => {
    expect(entrySeconds(base, at('2026-11-23T08:00:01.900Z'))).toBe(1);
  });
});

describe('entrySecondsWithin: part of a time in a period', () => {
  const entry = { startedAt: '2026-11-22T22:00:00.000Z', endedAt: '2026-11-23T00:00:00.000Z', pausedAt: null, pausedSeconds: 0, duration: 7200 };

  it('a time past midnight counts on both days, in proportion', () => {
    const midnight = Date.parse('2026-11-23T00:00:00.000Z') - 3600_000;
    expect(entrySecondsWithin(entry, midnight - 86_400_000, midnight)).toBe(3600);
    expect(entrySecondsWithin(entry, midnight, midnight + 86_400_000)).toBe(3600);
  });

  it('its pauses are shared out over the whole time', () => {
    const paused = { ...entry, pausedSeconds: 1200, duration: 6000 };
    expect(entrySecondsWithin(paused, Date.parse('2026-11-22T22:00:00.000Z'), Date.parse('2026-11-22T23:00:00.000Z'))).toBe(3000);
  });

  it('nothing out of the period', () => {
    expect(entrySecondsWithin(entry, Date.parse('2026-11-24T00:00:00.000Z'), Date.parse('2026-11-25T00:00:00.000Z'))).toBe(0);
  });
});

describe('timeEntryFormSchema', () => {
  const values = { projectId: '', routineIds: [], taskIds: [], events: [], description: '', date: '2026-11-23', start: '09:00', duration: '1:30' };

  it('needs a project, a task, a routine or an event', () => {
    expect(timeEntryFormSchema.safeParse(values).error?.issues[0].message).toBe('Choisissez un projet, une tâche, une routine ou un évènement.');
    expect(timeEntryFormSchema.safeParse({ ...values, taskIds: ['t'] }).success).toBe(true);
    expect(timeEntryFormSchema.safeParse({ ...values, events: ['e:2026-11-23'] }).success).toBe(true);
  });

  it('a time over by now: neither its start nor its end after now, read in Paris', () => {
    vi.useFakeTimers({ now: parisInstant('2026-11-25', '10:00') });
    try {
      const withProject = { ...values, projectId: 'p' };
      const issues = (fields: Partial<typeof values>) => timeEntryFormSchema.safeParse({ ...withProject, ...fields }).error?.issues.map(({ path, message }) => ({ path, message }));
      expect(issues({ date: '2026-11-25', start: '10:01', duration: '0:01' })).toEqual([{ path: ['start'], message: TIME_START_IN_FUTURE }]);
      // Its end: under the duration and the start (a start changed alone shows it).
      expect(issues({ date: '2026-11-25', start: '09:30', duration: '0:31' })).toEqual([
        { path: ['duration'], message: TIME_END_IN_FUTURE },
        { path: ['start'], message: TIME_END_IN_FUTURE },
      ]);
      expect(issues({ date: '2026-11-25', start: '09:30', duration: '0:30' })).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('refuses a duration not understood', () => {
    expect(timeEntryFormSchema.safeParse({ ...values, projectId: 'p', duration: '25 h' }).error?.issues[0].message).toBe('Durée attendue : 1:30, 1h30, 90 (minutes) ou 1,5 h.');
  });
});

describe('alarms', () => {
  const alarm = {
    label: 'Pause',
    note: '',
    type: 'REMINDER' as const,
    startDate: '2026-11-23',
    time: '09:00',
    frequency: 'ONCE' as const,
    interval: 1,
    weekdays: [],
    endDate: null,
    minutes: null,
    projectId: null,
    taskId: null,
    enabled: true,
    exceptions: [] as unknown,
  };

  it('a reminder needs a date and a time; a tracking duration needs minutes', () => {
    const messages = alarmInputSchema.safeParse({ ...alarm, startDate: null, time: null }).error?.issues.map((issue) => issue.message);
    expect(messages).toEqual(['La date est requise.', 'L’heure est requise.']);
    expect(alarmInputSchema.safeParse({ ...alarm, type: 'TRACKING_DURATION' }).error?.issues[0].message).toBe('La durée est requise.');
    expect(alarmInputSchema.safeParse({ ...alarm, type: 'TRACKING_DURATION', startDate: null, time: null, minutes: 30 }).success).toBe(true);
  });

  it('the end follows the start', () => {
    expect(alarmInputSchema.safeParse({ ...alarm, endDate: '2026-11-22' }).error?.issues[0].message).toBe('La fin doit suivre le début.');
  });

  it('alarmRule: the common repetition when valid, else the former fields (ONCE: none)', () => {
    expect(alarmRule({ ...alarm })).toBeNull();
    expect(alarmRule({ ...alarm, frequency: 'WEEKLY', interval: 0, weekdays: [1, 3], endDate: '2026-12-31' })).toMatchObject({ frequency: 'WEEKLY', interval: 1, weekdays: [1, 3], until: '2026-12-31' });
    expect(alarmRule({ ...alarm, frequency: 'DAILY', weekdays: [1] })?.weekdays).toEqual([]);
    const recurrence = rule({ frequency: 'MONTHLY' });
    expect(alarmRule({ ...alarm, recurrence })).toEqual(recurrence);
    expect(alarmRule({ ...alarm, frequency: 'DAILY', recurrence: { frequency: 'NOPE' } })?.frequency).toBe('DAILY');
  });

  it('rings at the Paris time, across the change of time', () => {
    const daily = { ...alarm, frequency: 'DAILY' as const };
    // 09:00 in Paris: 08:00 UTC before the change of 2026-10-25, then 08:00 UTC after it (UTC+1).
    expect(nextOccurrence({ ...daily, startDate: '2026-10-23' }, new Date('2026-10-24T08:00:00Z'))?.toISOString()).toBe('2026-10-25T08:00:00.000Z');
    expect(previousOccurrence({ ...daily, startDate: '2026-10-23' }, new Date('2026-10-24T08:00:00Z'))?.toISOString()).toBe('2026-10-24T07:00:00.000Z');
  });

  it('the day of « now » is the Paris day (just after Paris midnight)', () => {
    const once = { ...alarm, startDate: '2026-11-24', time: '00:30' };
    // 23:10 UTC on the 23rd is 00:10 on the 24th in Paris: the alarm of the 24th at 00:30 is still to come.
    expect(nextOccurrence(once, new Date('2026-11-23T23:10:00Z'))?.toISOString()).toBe('2026-11-23T23:30:00.000Z');
    expect(previousOccurrence(once, new Date('2026-11-23T23:40:00Z'))?.toISOString()).toBe('2026-11-23T23:30:00.000Z');
  });

  it('a single alarm rings once, nothing after; previous looks back 2 days only', () => {
    expect(nextOccurrence(alarm, new Date('2026-11-23T09:00:00Z'))).toBeNull();
    expect(previousOccurrence(alarm, new Date('2026-11-26T12:00:00Z'))).toBeNull();
    expect(previousOccurrence(alarm, new Date('2026-11-25T12:00:00Z'))?.toISOString()).toBe('2026-11-23T08:00:00.000Z');
  });

  it('stops after the end of its rule', () => {
    const weekly = { ...alarm, frequency: 'WEEKLY' as const, weekdays: [1], endDate: '2026-11-30' };
    expect(nextOccurrence(weekly, new Date('2026-11-23T09:00:00Z'))?.toISOString()).toBe('2026-11-30T08:00:00.000Z');
    expect(nextOccurrence(weekly, new Date('2026-11-30T09:00:00Z'))).toBeNull();
  });

  describe('occurrences changed alone', () => {
    // Every day at 09:00 from Monday 23 November: Tuesday cancelled, Wednesday moved to Thursday 18:00, Friday at 07:00;
    // kept with the alarm, as the migration writes the former `changed` of its rule.
    const exceptions = [
      { date: '2026-11-24', kind: 'CANCELLED' },
      { date: '2026-11-25', kind: 'MOVED', startDate: '2026-11-26', time: '18:00' },
      { date: '2026-11-27', kind: 'MOVED', time: '07:00' },
    ];
    const daily = { ...alarm, recurrence: rule({ frequency: 'DAILY' }), exceptions };
    it('exceptions left in the rule are not read: only those kept with the alarm', () => {
      const inRule = { ...alarm, recurrence: rule({ frequency: 'DAILY', changed: [{ date: '2026-11-24', cancelled: true }] }) };
      expect(alarmOccurrencesBetween(inRule, '2026-11-24', '2026-11-24')[0].cancelled).toBe(false);
    });
    it('a cancelled one is listed but does not ring; a moved one rings at its new day and time', () => {
      expect(alarmOccurrencesBetween(daily, '2026-11-23', '2026-11-27').map((occurrence) => [occurrence.date, occurrence.at.toISOString(), occurrence.cancelled, occurrence.changed])).toEqual([
        ['2026-11-23', '2026-11-23T08:00:00.000Z', false, false],
        ['2026-11-24', '2026-11-24T08:00:00.000Z', true, false],
        ['2026-11-26', '2026-11-26T08:00:00.000Z', false, false],
        ['2026-11-25', '2026-11-26T17:00:00.000Z', false, true],
        ['2026-11-27', '2026-11-27T06:00:00.000Z', false, true],
      ]);
    });
    it('next and previous follow them', () => {
      expect(nextOccurrence(daily, new Date('2026-11-23T09:00:00Z'))?.toISOString()).toBe('2026-11-26T08:00:00.000Z');
      expect(nextAlarmOccurrence(daily, new Date('2026-11-26T09:00:00Z'))).toMatchObject({ date: '2026-11-25', changed: true });
      expect(previousOccurrence(daily, new Date('2026-11-24T12:00:00Z'))?.toISOString()).toBe('2026-11-23T08:00:00.000Z');
      expect(previousOccurrence(daily, new Date('2026-11-26T18:00:00Z'))?.toISOString()).toBe('2026-11-26T17:00:00.000Z');
    });
    it('a moved one after the end of its rule still rings', () => {
      const ended = { ...alarm, recurrence: rule({ frequency: 'DAILY', until: '2026-11-24' }), exceptions: [{ date: '2026-11-24', kind: 'MOVED', startDate: '2026-12-10' }] };
      expect(nextOccurrence(ended, new Date('2026-11-23T09:00:00Z'))?.toISOString()).toBe('2026-12-10T08:00:00.000Z');
      expect(nextOccurrence(ended, new Date('2026-12-10T09:00:00Z'))).toBeNull();
    });
    it('a rule counted ends after its last occurrence; one starting later is found from its first day', () => {
      const counted = { ...alarm, recurrence: rule({ frequency: 'DAILY', count: 2 }) };
      expect(nextOccurrence(counted, new Date('2026-11-24T09:00:00Z'))).toBeNull();
      const later = { ...alarm, startDate: '2029-06-01', recurrence: rule({ frequency: 'DAILY' }) };
      expect(nextOccurrence(later, new Date('2026-11-24T09:00:00Z'))?.toISOString()).toBe('2029-06-01T07:00:00.000Z');
    });
    it('« 3 fois » with one cancelled: the cancelled one is listed, and a third one rings after (the count lowered by the migration keeps the same ones)', () => {
      // Before: 3 times, Tuesday cancelled taking a place (23, 24 struck, 25). Migrated: 2 times, the same three listed.
      const migrated = { ...alarm, recurrence: rule({ frequency: 'DAILY', count: 2 }), exceptions: [{ date: '2026-11-24', kind: 'CANCELLED' }] };
      expect(alarmOccurrencesBetween(migrated, '2026-11-23', '2026-11-30').map((occurrence) => occurrence.date)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25']);
      const kept = { ...migrated, recurrence: rule({ frequency: 'DAILY', count: 3 }) };
      expect(alarmOccurrencesBetween(kept, '2026-11-23', '2026-11-30').map((occurrence) => occurrence.date)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26']);
    });
    it('a change no longer on a day of the rule is pruned, and one on a « rien » day', () => {
      const pruned = prunedExceptions(rule({ frequency: 'WEEKLY', weekdays: [1], exceptions: skippedExceptions(['2026-11-30']), changed: [{ date: '2026-11-24', cancelled: true }, { date: '2026-11-30', cancelled: true }, { date: '2026-12-07', time: '10:00' }] }), '2026-11-23');
      expect(pruned.exceptions).toEqual([{ date: '2026-11-30', kind: 'NONE' }, { date: '2026-12-07', kind: 'MOVED', time: '10:00' }]);
    });
  });
});

describe('reachedDurationMax: a timer that has run 24 hours, pauses left out', () => {
  const start = '2026-11-23T08:00:00Z';
  const at = (iso: string) => Date.parse(iso);
  const running = { startedAt: start, endedAt: null, pausedAt: null, pausedSeconds: 0, duration: null };

  it('reached at 24 hours exactly, not a second before', () => {
    expect(reachedDurationMax(running, at('2026-11-24T07:59:59Z'))).toBe(false);
    expect(reachedDurationMax(running, at('2026-11-24T08:00:00Z'))).toBe(true);
    expect(reachedDurationMax(running, at('2026-11-24T08:03:00Z'))).toBe(true);
  });

  it('its pauses are left out', () => {
    const paused10min = { ...running, pausedSeconds: 600 };
    expect(reachedDurationMax(paused10min, at('2026-11-24T08:05:00Z'))).toBe(false);
    expect(reachedDurationMax(paused10min, at('2026-11-24T08:10:00Z'))).toBe(true);
  });

  it('paused before 24 hours: it does not get there; paused after: reached', () => {
    expect(reachedDurationMax({ ...running, pausedAt: '2026-11-24T07:00:00Z' }, at('2026-11-25T08:00:00Z'))).toBe(false);
    expect(reachedDurationMax({ ...running, pausedAt: '2026-11-24T08:01:00Z' }, at('2026-11-24T08:02:00Z'))).toBe(true);
  });

  it('stopped: its recorded duration (24 hours at most)', () => {
    expect(reachedDurationMax({ ...running, endedAt: '2026-11-24T08:00:00Z', duration: DURATION_MAX_SECONDS }, at('2026-11-25T00:00:00Z'))).toBe(true);
    expect(reachedDurationMax({ ...running, endedAt: '2026-11-23T09:00:00Z', duration: 3600 }, at('2026-11-25T00:00:00Z'))).toBe(false);
  });
});

describe('timeEntryFutureError: a time added by hand is over by now', () => {
  const now = Date.parse('2026-11-25T10:00:00.000Z');

  it('its start after now, then its end after now; ending right now is fine', () => {
    expect(timeEntryFutureError(new Date('2026-11-25T10:00:01.000Z'), 60, now)).toEqual({ field: 'start', message: TIME_START_IN_FUTURE });
    expect(timeEntryFutureError(new Date('2026-11-25T09:59:30.000Z'), 60, now)).toEqual({ field: 'duration', message: TIME_END_IN_FUTURE });
    expect(timeEntryFutureError(new Date('2026-11-25T09:59:00.000Z'), 60, now)).toBeNull();
  });

  it('across the changes of time in Paris', () => {
    // 2026-03-29 01:30 to 03:30 in Paris is one hour.
    expect(timeEntryFutureError(parisInstant('2026-03-29', '01:30'), 3600, parisInstant('2026-03-29', '03:30').getTime())).toBeNull();
    expect(timeEntryFutureError(parisInstant('2026-03-29', '01:30'), 3601, parisInstant('2026-03-29', '03:30').getTime())?.field).toBe('duration');
  });
});

describe('entryMeets: a time during part of a period', () => {
  const day = (date: string) => [parisInstant(date).getTime(), parisInstant(addDays(date, 1)).getTime()] as const;
  const entry = { startedAt: '2026-11-24T22:30:00.000Z', endedAt: '2026-11-24T23:30:00.000Z', pausedAt: null, pausedSeconds: 0, duration: 3600 };

  it('a time past midnight in Paris meets both days; its end excluded', () => {
    expect(entryMeets(entry, ...day('2026-11-24'))).toBe(true);
    expect(entryMeets(entry, ...day('2026-11-25'))).toBe(true);
    expect(entryMeets({ ...entry, endedAt: '2026-11-24T23:00:00.000Z' }, ...day('2026-11-25'))).toBe(false);
  });

  it('a running timer up to now, a paused one up to its pause', () => {
    const running = { ...entry, endedAt: null, duration: null };
    expect(entryMeets(running, ...day('2026-11-26'), Date.parse('2026-11-26T08:00:00.000Z'))).toBe(true);
    expect(entryMeets({ ...running, pausedAt: '2026-11-24T23:10:00.000Z' }, ...day('2026-11-26'), Date.parse('2026-11-26T08:00:00.000Z'))).toBe(false);
  });

  it('days in Paris around the change of time', () => {
    // 2026-10-25 lasts 25 hours in Paris: 23:30 that day is 22:30 UTC.
    const late = { ...entry, startedAt: '2026-10-25T22:30:00.000Z', endedAt: '2026-10-25T22:50:00.000Z', duration: 1200 };
    expect(entryMeets(late, ...day('2026-10-25'))).toBe(true);
    expect(entryMeets(late, ...day('2026-10-26'))).toBe(false);
  });
});
