import { describe, expect, it } from 'vitest';
import {
  cutSeries,
  DEFAULT_RECURRENCE,
  lastCountedOccurrence,
  lastOccurrenceTakingPlace,
  occurrenceDates,
  occurrencesBefore,
  prunedExceptions,
  recurrenceSchema,
  repetitionApart,
  ruleEndedBefore,
  shiftedDates,
  storedRecurrence,
  storedRepetition,
  type Recurrence,
} from '../../src/dates/recurrence';
import { bindsHeirs, boundByParent, dayExceptionOn, exceptionOverlapError, ruleExceptionSchema, newOnBoundDays, isOwnException, ownExceptionsBeside, exceptionOn, exceptionsOfKind, itemExceptionsSchema, notTakingPlaceDays, ownExceptionsAfter, ruleExceptions, storedExceptions, skippedDays, withException, withExceptions, withOwnExceptions, withoutException, withSkippedDays } from '../../src/dates/rule-exceptions';

/** A rule as an older version stored it: plain days, and the changes of an alarm apart. */
const OLD = { ...DEFAULT_RECURRENCE, frequency: 'DAILY', exceptions: ['2026-11-25'], changed: [{ date: '2026-11-24', cancelled: true }, { date: '2026-11-26', time: '18:00' }] };

describe('exceptions of a rule: one list, three kinds', () => {
  it('reads an old rule (plain days « rien », the changes of an alarm) at read time, whatever the path', () => {
    const expected = [
      { date: '2026-11-24', kind: 'CANCELLED' },
      { date: '2026-11-25', kind: 'NONE' },
      { date: '2026-11-26', kind: 'MOVED', time: '18:00' },
    ];
    // Raw, as the web gets it.
    expect(ruleExceptions(OLD as unknown as Recurrence)).toEqual(expected);
    // Parsed, as the API saves it: the new shape, `changed` gone.
    const parsed = recurrenceSchema.parse(OLD);
    expect(parsed.exceptions).toEqual(expected);
    expect('changed' in parsed).toBe(false);
  });

  it('only « supprimée » leaves out an occurrence; « annulée » stays shown but takes no place in the count, « modifiée » takes one', () => {
    const rule = recurrenceSchema.parse({ ...OLD, count: 3 });
    expect([...skippedDays(rule)]).toEqual(['2026-11-25']);
    // 23, 24 cancelled (shown, not counted), 25 deleted, 26 moved, 27: three that take place.
    expect(occurrenceDates(rule, '2026-11-23', '2026-11-23', '2026-11-30')).toEqual(['2026-11-23', '2026-11-24', '2026-11-26', '2026-11-27']);
  });

  it('one per day: a « rien » wins over a change of the same day', () => {
    const both = { ...OLD, exceptions: ['2026-11-24'] } as unknown as Recurrence;
    expect(exceptionOn(both, '2026-11-24')).toEqual({ date: '2026-11-24', kind: 'NONE' });
  });

  it('writes: set, « rien », removed, each kind found', () => {
    const rule: Recurrence = { ...DEFAULT_RECURRENCE };
    const moved = withException(rule, { date: '2026-11-24', kind: 'MOVED', time: '07:00' });
    const skipped = withSkippedDays(moved, ['2026-11-24', '2026-11-30']);
    expect(skipped.exceptions).toEqual([
      { date: '2026-11-24', kind: 'NONE' },
      { date: '2026-11-30', kind: 'NONE' },
    ]);
    expect(withoutException(skipped, '2026-11-24').exceptions).toEqual([{ date: '2026-11-30', kind: 'NONE' }]);
    expect(exceptionsOfKind(moved, 'MOVED')).toHaveLength(1);
  });

  it('shifted and pruned with every kind: a moved one moves its new day too; one no longer a day of the rule goes', () => {
    const rule = recurrenceSchema.parse({ ...OLD, changed: [{ date: '2026-11-24', startDate: '2026-11-27' }] });
    expect(shiftedDates(rule, 7).exceptions).toEqual([
      { date: '2026-12-01', kind: 'MOVED', startDate: '2026-12-04' },
      { date: '2026-12-02', kind: 'NONE' },
    ]);
    expect(prunedExceptions(rule, '2026-11-25').exceptions).toEqual([{ date: '2026-11-25', kind: 'NONE' }]);
  });
  it('« rien » and changed alone are counted apart: 5000 « rien » and 500 changes at most', () => {
    const days = Array.from({ length: 5000 }, (_, index) => `${2030 + Math.floor(index / 300)}-01-01`).map((day, index) => day.replace('-01-01', `-${String(1 + Math.floor((index % 300) / 28)).padStart(2, '0')}-${String(1 + (index % 28)).padStart(2, '0')}`));
    expect(recurrenceSchema.safeParse({ ...OLD, exceptions: days }).success).toBe(true);
    expect(recurrenceSchema.safeParse({ ...OLD, exceptions: [...days, '2050-01-01'], changed: [] }).success).toBe(false);
  });
});

describe('number of times: a deleted occurrence never counts', () => {
  it('« tous les lundis, 5 fois » from Monday 2 with Monday 9 deleted: 2, 16, 23, 30 and 7', () => {
    const rule = recurrenceSchema.parse({ ...DEFAULT_RECURRENCE, weekdays: [1], count: 5, exceptions: [{ date: '2026-11-09', kind: 'NONE' }] });
    expect(occurrenceDates(rule, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  });
  it('a series cut (« Celle-ci et les suivantes ») with its number of times changed keeps the one given, deleted days not counted', () => {
    // Weekly from 2026-11-02, 6 times, 11-09 deleted: 11-02, 16, 23, 30, 12-07, 14; from 11-30, 3 times.
    const before = recurrenceSchema.parse({ ...DEFAULT_RECURRENCE, weekdays: [1], count: 6, exceptions: [{ date: '2026-11-09', kind: 'NONE' }] });
    const series = cutSeries({ ...before, count: 3 }, before, '2026-11-02', '2026-11-30', 0);
    expect(series.flatMap((item) => occurrenceDates(item.rule, item.start, item.start, '2027-03-01'))).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
  });
});

describe('number of times: a cancelled occurrence takes no place either', () => {
  const MONDAYS = { ...DEFAULT_RECURRENCE, weekdays: [1], count: 5 };
  it('« tous les lundis, 5 fois » from Monday 2 with Monday 9 cancelled: 2, 9 struck, 16, 23, 30 and 7', () => {
    const rule = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: '2026-11-09', kind: 'CANCELLED' }] });
    expect(occurrenceDates(rule, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
    expect(lastCountedOccurrence(rule, '2026-11-02')).toBe('2026-12-07');
  });
  it('a cancelled one after the last that takes place is still shown, struck through: the series ends on its last one', () => {
    // Monday 9 given back after Monday 7 December was cancelled: the 9th takes a place, the 7th stays shown.
    const rule = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: '2026-12-07', kind: 'CANCELLED' }] });
    expect(occurrenceDates(rule, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
    expect(lastCountedOccurrence(rule, '2026-11-02')).toBe('2026-12-07');
    expect(lastOccurrenceTakingPlace(rule, '2026-11-02')).toBe('2026-11-30');
    // Still a day of the rule: kept when saved.
    expect(prunedExceptions(rule, '2026-11-02').exceptions).toEqual([{ date: '2026-12-07', kind: 'CANCELLED' }]);
    // A day « supprimée » past its last one is none: dropped.
    const deleted = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: '2026-12-07', kind: 'CANCELLED' }, { date: '2026-12-14', kind: 'NONE' }] });
    expect(prunedExceptions(deleted, '2026-11-02').exceptions).toEqual([{ date: '2026-12-07', kind: 'CANCELLED' }]);
  });
  it('with an end date, the last day cancelled is shown struck through', () => {
    const rule = recurrenceSchema.parse({ ...MONDAYS, count: null, until: '2026-11-30', exceptions: [{ date: '2026-11-30', kind: 'CANCELLED' }] });
    expect(occurrenceDates(rule, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
  });
  it('ended before a day (« Celle-ci et les suivantes »): the occurrences before stay, cancelled ones included', () => {
    const rule = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: '2026-11-09', kind: 'CANCELLED' }] });
    expect(occurrencesBefore(rule, '2026-11-02', '2026-11-23')).toBe(2);
    const ended = ruleEndedBefore(rule, '2026-11-02', '2026-11-23')!;
    expect(occurrenceDates(ended, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    // The last one before the cut cancelled: still shown, its count kept.
    const lastCancelled = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: '2026-11-16', kind: 'CANCELLED' }] });
    const cut = ruleEndedBefore(lastCancelled, '2026-11-02', '2026-11-23')!;
    expect(occurrenceDates(cut, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    // A cancelled one from the cut on goes with the following ones: never shown past the end of the part before.
    const after = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: '2026-11-09', kind: 'CANCELLED' }, { date: '2026-11-30', kind: 'CANCELLED' }] });
    const before = ruleEndedBefore(after, '2026-11-02', '2026-11-23')!;
    expect(occurrenceDates(before, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(before.exceptions).toEqual([{ date: '2026-11-09', kind: 'CANCELLED' }]);
    // Cancelled ones after its last that takes place, cut after one of them: no day of the pattern between comes back.
    const trailing = recurrenceSchema.parse({ ...MONDAYS, exceptions: [{ date: '2026-12-14', kind: 'CANCELLED' }, { date: '2026-12-28', kind: 'CANCELLED' }] });
    expect(occurrenceDates(trailing, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-14', '2026-12-28']);
    const cutTrailing = ruleEndedBefore(trailing, '2026-11-02', '2026-12-28')!;
    expect(occurrenceDates(cutTrailing, '2026-11-02', '2026-11-02', '2027-01-31')).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-14']);
  });
});

describe('exceptions kept apart from the rule, with the item', () => {
  it('reads a stored rule and its exceptions once: the same rule for the same row read again', () => {
    const stored = { ...DEFAULT_RECURRENCE, frequency: 'DAILY' };
    const exceptions = [{ date: '2026-11-25', kind: 'NONE' }];
    expect(storedRepetition(stored, exceptions)).toBe(storedRepetition(stored, exceptions));
    expect(storedRepetition(stored, null)).toBe(storedRepetition(stored, undefined));
    // Other exceptions: read apart.
    expect(storedRepetition(stored, [...exceptions])).not.toBe(storedRepetition(stored, exceptions));
  });

  it('reads the rule with the exceptions of the item, never those left in the rule', () => {
    const rule = storedRepetition({ ...DEFAULT_RECURRENCE, frequency: 'DAILY', exceptions: ['2026-11-24'] }, [{ date: '2026-11-25', kind: 'NONE' }])!;
    expect(occurrenceDates(rule, '2026-11-23', '2026-11-23', '2026-11-26')).toEqual(['2026-11-23', '2026-11-24', '2026-11-26']);
    expect(storedRepetition(null, [])).toBeNull();
  });
  it('a period « supprimée » leaves out every occurrence in it, and is kept while it covers one', () => {
    const rule = storedRepetition({ ...DEFAULT_RECURRENCE, weekdays: [1, 3] }, [{ date: '2026-11-03', to: '2026-11-12', kind: 'NONE' }])!;
    expect(occurrenceDates(rule, '2026-11-02', '2026-11-02', '2026-11-18')).toEqual(['2026-11-02', '2026-11-16', '2026-11-18']);
    expect(exceptionOn(rule, '2026-11-09')).toEqual({ date: '2026-11-03', to: '2026-11-12', kind: 'NONE' });
    expect(prunedExceptions(rule, '2026-11-02').exceptions).toEqual([{ date: '2026-11-03', to: '2026-11-12', kind: 'NONE' }]);
    expect(shiftedDates(rule, 7).exceptions).toEqual([{ date: '2026-11-10', to: '2026-11-19', kind: 'NONE' }]);
    // Within a weekend: no Monday nor Wednesday in it, pruned.
    const weekend = storedRepetition({ ...DEFAULT_RECURRENCE, weekdays: [1, 3] }, [{ date: '2026-11-07', to: '2026-11-08', kind: 'NONE' }])!;
    expect(prunedExceptions(weekend, '2026-11-02').exceptions).toEqual([]);
  });
  it('written apart: the rhythm alone in the rule, the exceptions still days of it with the item', () => {
    const { recurrence, exceptions } = repetitionApart({ ...DEFAULT_RECURRENCE, weekdays: [1] }, [{ date: '2026-11-09', kind: 'CANCELLED' }, { date: '2026-11-10', kind: 'NONE' }], '2026-11-02');
    expect('exceptions' in recurrence).toBe(false);
    expect(exceptions).toEqual([{ date: '2026-11-09', kind: 'CANCELLED' }]);
    expect(storedRepetition(recurrence, exceptions)).toEqual(withExceptions(storedRecurrence(recurrence)!, exceptions));
  });
  it('a day of a period stands apart from it to be changed or restored alone; the period is restored whole from its key', () => {
    const period = { date: '2026-11-02', to: '2026-11-16', kind: 'CANCELLED' as const, reason: 'Fermeture' };
    const rule = storedRepetition({ ...DEFAULT_RECURRENCE, weekdays: [1] }, [period])!;
    expect(dayExceptionOn(rule, '2026-11-09')).toEqual({ date: '2026-11-09', kind: 'CANCELLED', reason: 'Fermeture' });
    // Restored alone: the rest of the period kept, with its reason.
    expect(withoutException(rule, '2026-11-09').exceptions).toEqual([
      { ...period, to: '2026-11-08' },
      { ...period, date: '2026-11-10' },
    ]);
    expect(withoutException(rule, '2026-11-02', '2026-11-16').exceptions).toEqual([]);
    // « Supprimée » alone, or another time that day: that day its own, the period around it.
    expect(withSkippedDays(rule, ['2026-11-09']).exceptions).toEqual([{ ...period, to: '2026-11-08' }, { date: '2026-11-09', kind: 'NONE' }, { ...period, date: '2026-11-10' }]);
    expect(withException(rule, { date: '2026-11-16', kind: 'MOVED', time: '18:00' }).exceptions).toEqual([{ ...period, to: '2026-11-15' }, { date: '2026-11-16', kind: 'MOVED', time: '18:00' }]);
    // Within a period « supprimée », a day « supprimée » already is.
    const holidays = storedRepetition({ ...DEFAULT_RECURRENCE, weekdays: [1] }, [{ date: '2026-11-02', to: '2026-11-16', kind: 'NONE' }])!;
    expect(withSkippedDays(holidays, ['2026-11-09']).exceptions).toEqual(holidays.exceptions);
  });
  it('reads the exceptions of an item one by one: an unreadable one is left out, the others kept', () => {
    expect(
      storedExceptions([
        { date: '2026-11-03', kind: 'NONE' },
        { date: 'nope', kind: 'NONE' },
        { date: '2026-11-04', to: '2026-11-06', kind: 'MOVED', time: '18:00', reason: 'Inventaire' },
        { date: '2026-11-10', to: '2026-11-12', kind: 'MOVED', startDate: '2026-11-20' },
      ]),
    ).toEqual([
      { date: '2026-11-03', kind: 'NONE' },
      { date: '2026-11-04', to: '2026-11-06', kind: 'MOVED', time: '18:00', reason: 'Inventaire' },
    ]);
    expect(storedExceptions(null)).toEqual([]);
  });
  it('a period « supprimée », « annulée » or « modifiée », never moved to another day nor ending before it starts; one exception per day', () => {
    expect(itemExceptionsSchema.safeParse([{ date: '2026-11-03', to: '2026-11-05', kind: 'CANCELLED', reason: 'Fermeture' }]).success).toBe(true);
    expect(itemExceptionsSchema.safeParse([{ date: '2026-11-03', to: '2026-11-05', kind: 'MOVED', amount: 120 }]).success).toBe(true);
    expect(itemExceptionsSchema.safeParse([{ date: '2026-11-03', to: '2026-11-05', kind: 'MOVED', startDate: '2026-11-10' }]).success).toBe(false);
    expect(itemExceptionsSchema.safeParse([{ date: '2026-11-03', to: '2026-11-01', kind: 'NONE' }]).success).toBe(false);
    const overlap = itemExceptionsSchema.safeParse([{ date: '2026-08-01', to: '2026-08-10', kind: 'NONE' }, { date: '2026-08-05', kind: 'CANCELLED' }]);
    expect(overlap.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([['1.date', 'Le 5 août 2026 a déjà une exception : changez-la ou choisissez d’autres jours.']]);
    expect(exceptionOverlapError([{ date: '2026-08-01', to: '2026-08-10' }, { date: '2026-08-11', to: '2026-08-12' }])).toBeNull();
    expect(exceptionOverlapError([{ date: '2026-08-05' }, { date: '2026-08-01', to: '2026-08-10' }])?.message).toBe('Le 5 août 2026 a déjà une exception : changez-la ou choisissez d’autres jours.');
  });
  it('a reason (« Motif »), 250 characters at most, on a day or a period', () => {
    expect(ruleExceptionSchema.safeParse({ date: '2026-11-03', kind: 'NONE', reason: 'Férié' }).success).toBe(true);
    expect(ruleExceptionSchema.safeParse({ date: '2026-11-03', kind: 'NONE', reason: 'x'.repeat(251) }).success).toBe(false);
  });
});

/** An exception as the merge of inherited and own ones reads it. */
type Dated = { date: string; to?: string | null; kind: string; startDate?: string };

describe('exceptions inherited plus own ones (`withOwnExceptions`): those of the parent binding it win', () => {
  const cancelled5: Dated = { date: '2026-11-05', kind: 'CANCELLED' };
  const moved5: Dated = { date: '2026-11-05', kind: 'MOVED', startDate: '2026-11-06' };
  const none5: Dated = { date: '2026-11-05', kind: 'NONE' };
  const hours5 = { date: '2026-11-05', kind: 'MOVED', times: [{ fromTime: '10:00', dueTime: '11:00' }] } as Dated;

  it('none of its own: the inherited list itself', () => {
    const inherited = [cancelled5];
    expect(withOwnExceptions(inherited, [])).toBe(inherited);
  });

  it('the same day in both: the parent wins when it takes the occurrence away from its day', () => {
    expect(withOwnExceptions([cancelled5], [moved5])).toEqual([cancelled5]);
    expect(withOwnExceptions([moved5], [none5])).toEqual([moved5]);
    expect(withOwnExceptions([none5], [cancelled5])).toEqual([none5]);
  });

  it('a parent changing only the hours of the day: its own wins that day', () => {
    expect(withOwnExceptions([hours5], [cancelled5])).toEqual([cancelled5]);
    const own = { ...hours5, times: [{ fromTime: '12:00', dueTime: '13:00' }] } as Dated;
    expect(withOwnExceptions([hours5], [own])).toEqual([own]);
    expect(withOwnExceptions([hours5], [{ date: '2026-11-06', kind: 'NONE' }])).toEqual([hours5, { date: '2026-11-06', kind: 'NONE' }]);
  });

  it('other days: both, in order of their day', () => {
    const other: Dated = { date: '2026-11-03', kind: 'NONE' };
    expect(withOwnExceptions([cancelled5], [other])).toEqual([other, cancelled5]);
  });

  it('a period of its own is cut around a day of its parent', () => {
    const period: Dated = { date: '2026-11-01', to: '2026-11-10', kind: 'NONE' };
    expect(withOwnExceptions([moved5], [period])).toEqual([{ date: '2026-11-01', to: '2026-11-04', kind: 'NONE' }, moved5, { date: '2026-11-06', to: '2026-11-10', kind: 'NONE' }]);
    expect(withOwnExceptions<Dated>([{ date: '2026-11-04', to: '2026-11-06', kind: 'NONE' }], [{ ...period, to: '2026-11-05' }])).toEqual([
      { date: '2026-11-01', to: '2026-11-03', kind: 'NONE' },
      { date: '2026-11-04', to: '2026-11-06', kind: 'NONE' },
    ]);
  });

  it('binding: « supprimée », « annulée », moved to another day; not one changing only its hours', () => {
    expect([none5, cancelled5, moved5, hours5].map(bindsHeirs)).toEqual([true, true, true, false]);
  });
});

describe('own exceptions once those it goes by change (`ownExceptionsAfter`)', () => {
  const inherited: Dated = { date: '2026-11-05', kind: 'MOVED', startDate: '2026-11-06' };
  const own: Dated = { date: '2026-11-12', kind: 'NONE' };

  it('one added on a day its parent leaves free becomes its own; those of its parent stay', () => {
    expect(ownExceptionsAfter([inherited], [inherited, own])).toEqual([own]);
  });

  it('one of its parent binding it touched: refused (null): changed, removed, or one written on its day', () => {
    expect(ownExceptionsAfter([inherited], [{ date: '2026-11-05', kind: 'CANCELLED' }, own])).toBeNull();
    expect(ownExceptionsAfter([inherited], [own])).toBeNull();
    const period: Dated = { date: '2026-11-01', to: '2026-11-10', kind: 'NONE' };
    expect(ownExceptionsAfter([period], [{ date: '2026-11-01', to: '2026-11-04', kind: 'NONE' }])).toBeNull();
  });

  it('whatever the order of its keys or a value left out, the one of its parent unchanged', () => {
    expect(ownExceptionsAfter([inherited], [{ startDate: '2026-11-06', kind: 'MOVED', date: '2026-11-05', to: null }])).toEqual([]);
  });

  it('one of its own removed is no longer; a period of its own cut around a day of its parent stays whole', () => {
    expect(ownExceptionsAfter([inherited], [inherited], [own])).toEqual([]);
    const period: Dated = { date: '2026-11-01', to: '2026-11-10', kind: 'NONE' };
    expect(ownExceptionsAfter([inherited], withOwnExceptions([inherited], [period]), [period])).toEqual([period]);
  });

  it('a parent changing only the hours of a day: its own replaces it that day; removed alone, refused', () => {
    const hours5 = { date: '2026-11-05', kind: 'MOVED', times: [{ fromTime: '10:00', dueTime: '11:00' }] } as Dated;
    const cancelled: Dated = { date: '2026-11-05', kind: 'CANCELLED' };
    expect(ownExceptionsAfter([hours5], [cancelled])).toEqual([cancelled]);
    expect(ownExceptionsAfter([hours5], [])).toBeNull();
    expect(ownExceptionsAfter([hours5], [hours5], [cancelled])).toEqual([]);
    // Its own one there removed (the write goes back to the rule): its parent's hours apply again.
    expect(ownExceptionsAfter([hours5], [], [cancelled])).toEqual([]);
  });

  it('a new one of its own on a day its parent binds: refused; one it had, or on a free day, passes', () => {
    const period: Dated = { date: '2026-11-01', to: '2026-11-10', kind: 'NONE' };
    const own7: Dated = { date: '2026-11-07', kind: 'NONE' };
    expect(newOnBoundDays([period], [], [own7])).toBe(true);
    expect(newOnBoundDays([period], [own7], [own7])).toBe(false);
    expect(newOnBoundDays([period], [], [{ date: '2026-11-12', kind: 'NONE' } as Dated])).toBe(false);
  });
});

describe('a change of the whole rhythm of an heir, and its occurrences bound by its parent', () => {
  const period: Dated = { date: '2026-11-01', to: '2026-11-10', kind: 'NONE' };
  const hours12 = { date: '2026-11-12', kind: 'MOVED', times: [{ fromTime: '10:00', dueTime: '11:00' }] } as Dated;

  it('« celle-ci et les suivantes », « toutes » keep its own ones on the days its parent leaves free, never its parent', () => {
    const own: Dated[] = [{ date: '2026-11-05', kind: 'CANCELLED' }, { date: '2026-11-12', kind: 'CANCELLED' }, { date: '2026-11-20', kind: 'NONE' }, period];
    expect(ownExceptionsBeside([period, hours12], own)).toEqual([{ date: '2026-11-12', kind: 'CANCELLED' }, { date: '2026-11-20', kind: 'NONE' }]);
    const ownPeriod: Dated = { date: '2026-11-03', to: '2026-11-08', kind: 'NONE', startDate: undefined };
    expect(ownExceptionsBeside([{ date: '2026-11-05', kind: 'CANCELLED' } as Dated], [ownPeriod])).toEqual([
      { date: '2026-11-03', to: '2026-11-04', kind: 'NONE', startDate: undefined },
      { date: '2026-11-06', to: '2026-11-08', kind: 'NONE', startDate: undefined },
    ]);
  });

  it('a day bound: covered by one of its parent taking it away (a period too); not by one changing only its hours', () => {
    expect(boundByParent([period, hours12], '2026-11-07')).toBe(true);
    expect(boundByParent([period, hours12], '2026-11-12')).toBe(false);
    expect(boundByParent([period, hours12], '2026-11-11')).toBe(false);
  });

  it('its own ones among those it goes by: one of its own, or a piece of one, with the same values', () => {
    const own: Dated = { date: '2026-11-03', to: '2026-11-08', kind: 'NONE' };
    expect(isOwnException([own], { date: '2026-11-03', to: '2026-11-04', kind: 'NONE' } as Dated)).toBe(true);
    expect(isOwnException([own], { date: '2026-11-05', kind: 'CANCELLED' } as Dated)).toBe(false);
  });
});

describe('occurrences not taking place on their own (`notTakingPlaceDays`)', () => {
  it('« annulée » and merged into another occurrence; neither « modifiée » nor « supprimée »', () => {
    const rule = withExceptions({ ...DEFAULT_RECURRENCE, frequency: 'DAILY' } as Recurrence, [
      { date: '2026-11-03', kind: 'CANCELLED' },
      { date: '2026-11-04', kind: 'MOVED', startDate: '2026-11-05', merged: true } as never,
      { date: '2026-11-06', kind: 'MOVED', startDate: '2026-11-07' },
      { date: '2026-11-08', kind: 'NONE' },
    ]);
    expect([...notTakingPlaceDays(rule)].sort()).toEqual(['2026-11-03', '2026-11-04']);
  });

  it('« N fois »: one merged takes no place, the series goes on as much', () => {
    const rule = withExceptions({ ...DEFAULT_RECURRENCE, weekdays: [1], count: 3 } as Recurrence, [{ date: '2026-11-09', kind: 'MOVED', startDate: '2026-11-16', merged: true } as never]);
    expect(lastOccurrenceTakingPlace(rule, '2026-11-02')).toBe('2026-11-23');
    expect(occurrencesBefore(rule, '2026-11-02', '2026-11-17')).toBe(2);
  });
});
