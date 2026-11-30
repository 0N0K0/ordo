import { describe, expect, it } from 'vitest';
import { eventRepetition, eventRuleExceptions, type EventExceptionRow } from '../../src/calendar/calendar';
import { cutSeries, DEFAULT_RECURRENCE, occurrenceDates, ruleApart, ruleEndedBefore, seriesOn, shiftedSeries, type Recurrence } from '../../src/dates/recurrence';
import { ruleExceptions, withExceptions, withoutExceptions } from '../../src/dates/rule-exceptions';

/** « Tous les lundis, 5 fois », its rhythm as an event stores it. */
const MONDAYS = { ...DEFAULT_RECURRENCE, weekdays: [1], count: 5 };

/** First day of the series: Monday 2 November 2026. */
const START = '2026-11-02';

/**
 * Row of the table of the exceptions of an event.
 * @param {string} date Day of its rule.
 * @param {'deleted' | 'cancelled' | 'modified'} kind « Supprimée », « annulée » or « modifiée ».
 * @returns {EventExceptionRow} Row.
 */
const row = (date: string, kind: 'deleted' | 'cancelled' | 'modified'): EventExceptionRow => ({ date, cancelled: kind === 'deleted', calledOff: kind === 'cancelled' });

/**
 * Days of the occurrences of a series, cancelled ones included (shown struck through).
 * @param {Recurrence} rule Rule with its exceptions.
 * @param {string} [start] First day. Optional. Default = Monday 2 November 2026.
 * @returns {string[]} Days.
 */
const days = (rule: Recurrence, start = START): string[] => occurrenceDates(rule, start, start, '2027-03-01');

describe('rule of an event read with its table', () => {
  it('kinds of its rows: deleted alone « supprimée », cancelled « annulée », any other « modifiée »', () => {
    expect(eventRuleExceptions([row('2026-11-09', 'deleted'), row('2026-11-16', 'cancelled'), row('2026-11-23', 'modified'), { date: '2026-11-30', cancelled: true, calledOff: true }])).toEqual([
      { date: '2026-11-09', kind: 'NONE' },
      { date: '2026-11-16', kind: 'CANCELLED' },
      { date: '2026-11-23', kind: 'MOVED' },
      { date: '2026-11-30', kind: 'NONE' },
    ]);
  });

  it('never reads an exception left in the stored rule', () => {
    const rule = eventRepetition({ ...MONDAYS, exceptions: ['2026-11-09'], deletedUncounted: true }, [])!;
    expect(ruleExceptions(rule)).toEqual([]);
    expect(days(rule)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
    expect(eventRepetition(null, [row('2026-11-09', 'deleted')])).toBeNull();
  });

  it('« 5 fois », Monday 9 deleted: 2, 16, 23, 30 and 7 December', () => {
    expect(days(eventRepetition(MONDAYS, [row('2026-11-09', 'deleted')])!)).toEqual(['2026-11-02', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  });

  it('« 5 fois », Monday 9 cancelled: 2, 9 struck through, 16, 23, 30 and 7 December', () => {
    expect(days(eventRepetition(MONDAYS, [row('2026-11-09', 'cancelled')])!)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  });

  it('a modified one takes a place', () => {
    expect(days(eventRepetition(MONDAYS, [row('2026-11-09', 'modified')])!)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']);
  });

  it('« jusqu’au 30 nov. », the 30th cancelled: shown struck through', () => {
    expect(days(eventRepetition({ ...MONDAYS, count: null, until: '2026-11-30' }, [row('2026-11-30', 'cancelled')])!)).toContain('2026-11-30');
  });

  it('given back in « 5 fois »: the last one leaves the series, a cancelled one after it stays shown', () => {
    const before = eventRepetition(MONDAYS, [row('2026-11-09', 'cancelled'), row('2026-12-07', 'cancelled')])!;
    expect(days(before)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    const after = eventRepetition(MONDAYS, [row('2026-12-07', 'cancelled')])!;
    // The 14th leaves (what it holds confirmed first); the 7th, cancelled, stays shown.
    expect(days(after)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
  });
});

describe('a series of an event cut (« Celle-ci et les suivantes ») or moved (« Toutes »), read with its table', () => {
  /**
   * Days of a series cut at a day and moved by some days, both parts (cancelled ones included).
   * @param {readonly EventExceptionRow[]} rows Rows of its table.
   * @param {string} date Occurrence the cut starts at.
   * @param {number} shift Days it moves.
   * @returns {{ before: string[], after: string[] }} Days of the part before and of the new series.
   */
  const cut = (rows: readonly EventExceptionRow[], date: string, shift: number) => {
    const rule = eventRepetition(MONDAYS, rows)!;
    const ended = ruleEndedBefore(rule, START, date)!;
    const series = cutSeries(rule, rule, START, date, shift);
    return { before: days(ended), after: series.flatMap((item) => days(item.rule, item.start)) };
  };

  it('after an occurrence deleted, moved to Tuesday: nothing lost, nothing added', () => {
    const { before, after } = cut([row('2026-11-09', 'deleted')], '2026-11-16', 1);
    expect(before).toEqual(['2026-11-02']);
    expect(after).toEqual(['2026-11-17', '2026-11-24', '2026-12-01', '2026-12-08']);
  });

  it('after an occurrence cancelled, moved to Tuesday: it stays shown before the cut, nothing added', () => {
    const { before, after } = cut([row('2026-11-09', 'cancelled')], '2026-11-16', 1);
    expect(before).toEqual(['2026-11-02', '2026-11-09']);
    expect(after).toEqual(['2026-11-17', '2026-11-24', '2026-12-01', '2026-12-08']);
  });

  it('from an occurrence modified alone (its day in the series, `series`): its exception goes with the new series', () => {
    // Monday 16 moved alone to Wednesday 18; the cut starts at its day in the series, moved to Tuesday.
    const rule = eventRepetition(MONDAYS, [row('2026-11-16', 'modified')])!;
    const [series] = cutSeries(rule, rule, START, '2026-11-16', 1);
    // 2 and 9 before the cut: 3 left, the modified one among them.
    expect(days(series.rule, series.start)).toEqual(['2026-11-17', '2026-11-24', '2026-12-01']);
    expect(ruleExceptions(series.rule)).toContainEqual({ date: '2026-11-17', kind: 'MOVED' });
  });

  it('« Toutes » from an occurrence modified alone: the exceptions follow the series, moved as much', () => {
    const rule = eventRepetition(MONDAYS, [row('2026-11-09', 'cancelled'), row('2026-11-16', 'modified'), row('2026-11-23', 'deleted')])!;
    const own = seriesOn(shiftedSeries(rule, START, 1, null, '2026-11-17'), '2026-11-17');
    expect(ruleExceptions(own.rule)).toEqual([
      { date: '2026-11-10', kind: 'CANCELLED' },
      { date: '2026-11-17', kind: 'MOVED' },
      { date: '2026-11-24', kind: 'NONE' },
    ]);
    // The same occurrences, a day later: 5 that take place, the cancelled one shown.
    expect(days(own.rule, own.start)).toEqual(['2026-11-03', '2026-11-10', '2026-11-17', '2026-12-01', '2026-12-08', '2026-12-15']);
  });

  it('moved with its weekdays changing week apart, a count and a cancelled one after its last: no hidden day comes back', () => {
    // Every 2 weeks on Monday and Friday, 3 times: 2, 6, 16; Friday 20 cancelled, shown after them; moved 3 days.
    const rule = eventRepetition({ ...DEFAULT_RECURRENCE, interval: 2, weekdays: [1, 5], count: 3 }, [row('2026-11-20', 'cancelled')])!;
    expect(days(rule)).toEqual(['2026-11-02', '2026-11-06', '2026-11-16', '2026-11-20']);
    const series = shiftedSeries(rule, START, 3);
    expect(series.length).toBe(2);
    expect(series.flatMap((item) => days(item.rule, item.start)).sort()).toEqual(['2026-11-05', '2026-11-09', '2026-11-19']);
  });

  it('two saves in a row in the panel: the rule the page keeps is the one saved, the second changes nothing', () => {
    // The API cuts the rule given (its rhythm) read with the table; the page does the same with the table it loaded.
    const rows = [row('2026-11-09', 'cancelled')];
    const stored = eventRepetition(MONDAYS, rows)!;
    const given = withExceptions(MONDAYS as Recurrence, eventRuleExceptions(rows));
    const saved = seriesOn(cutSeries(given, stored, START, '2026-11-16', 1), '2026-11-17');
    const kept = withoutExceptions(saved.rule);
    expect(ruleApart(kept).recurrence).toEqual(ruleApart(saved.rule).recurrence);
    expect(kept.count).toBe(4);
    // Second save (« Toutes », nothing moved): the same rule, the same occurrences.
    const again = seriesOn(shiftedSeries(kept, saved.start, 0, null, saved.start), saved.start);
    expect(ruleApart(again.rule).recurrence).toEqual(ruleApart(kept).recurrence);
    expect(days(again.rule, again.start)).toEqual(days(saved.rule, saved.start));
  });
});
