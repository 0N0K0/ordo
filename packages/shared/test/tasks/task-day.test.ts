import { describe, expect, it } from 'vitest';
import { isTaskOpenOn, isTaskOverdue, taskDayReasons, taskDaySpan, taskOpensOn, taskPlacement, type DayTask } from '../../src/tasks/task-day';

const TODAY = '2026-11-25';

/**
 * Open task for a test, without dates nor status, with some fields changed.
 * @param {Partial<DayTask>} fields Fields changed.
 * @returns {DayTask} Task.
 */
const task = (fields: Partial<DayTask> = {}): DayTask => ({ startDate: null, endDate: null, effectiveMinDate: null, dueDay: null, statusCategory: null, closedAt: null, ...fields });

describe('isTaskOverdue', () => {
  it('the « Échéance » it goes by strictly before today, and not closed', () => {
    expect(isTaskOverdue({ dueDay: '2026-11-24' }, TODAY)).toBe(true);
    expect(isTaskOverdue({ dueDay: TODAY }, TODAY)).toBe(false);
    expect(isTaskOverdue({ dueDay: '2026-11-24', closed: true }, TODAY)).toBe(false);
    expect(isTaskOverdue({ dueDay: null }, TODAY)).toBe(false);
  });
});

describe('taskPlacement', () => {
  it('a start without end in the past goes on up to today; late shows today', () => {
    expect(taskPlacement({ startDate: '2026-11-20', endDate: null, dueDay: null }, TODAY).span).toEqual({ start: '2026-11-20', end: TODAY, kind: 'open' });
    expect(taskPlacement({ startDate: null, endDate: null, dueDay: '2026-11-20' }, TODAY)).toEqual({ span: null, deadline: TODAY, overdue: true });
  });

  it('begun or to begin, open: from its start to its « Échéance » (carried by the span)', () => {
    // Its « Échéance » stays apart (moved on its own).
    expect(taskPlacement({ startDate: '2026-11-20', endDate: null, dueDay: '2026-11-30' }, TODAY)).toEqual({ span: { start: '2026-11-20', end: '2026-11-30', kind: 'open' }, deadline: '2026-11-30', overdue: false });
    // A « Début » after its « Échéance »: its start alone, its « Échéance » apart.
    expect(taskPlacement({ startDate: '2026-11-28', endDate: null, dueDay: '2026-11-27' }, TODAY)).toEqual({ span: { start: '2026-11-28', end: '2026-11-28', kind: 'open' }, deadline: '2026-11-27', overdue: false });
    expect(taskPlacement({ startDate: '2026-11-28', endDate: null, dueDay: '2026-12-24' }, TODAY).span).toEqual({ start: '2026-11-28', end: '2026-12-24', kind: 'open' });
    expect(taskPlacement({ startDate: '2026-11-28', endDate: null, dueDay: null }, TODAY).span).toEqual({ start: '2026-11-28', end: '2026-11-28', kind: 'open' });
    // Late: up to today, in its lateness.
    expect(taskPlacement({ startDate: '2026-11-10', endDate: null, dueDay: '2026-11-20' }, TODAY)).toEqual({ span: { start: '2026-11-10', end: TODAY, kind: 'open' }, deadline: null, overdue: true });
  });

  it('finished (a « Fin »): its real days, start to end, its « Échéance » apart', () => {
    expect(taskPlacement({ startDate: '2026-11-20', endDate: '2026-11-22', dueDay: '2026-11-30' }, TODAY)).toEqual({ span: { start: '2026-11-20', end: '2026-11-22', kind: 'dates' }, deadline: '2026-11-30', overdue: false });
    // Closed without « Fin »: up to today; to come, its start alone.
    expect(taskPlacement({ startDate: '2026-11-20', endDate: null, dueDay: '2026-11-30', closed: true }, TODAY).span).toEqual({ start: '2026-11-20', end: TODAY, kind: 'open' });
    expect(taskPlacement({ startDate: '2026-11-28', endDate: null, dueDay: '2026-11-30', closed: true }, TODAY).span).toEqual({ start: '2026-11-28', end: '2026-11-28', kind: 'open' });
  });
});

describe('taskOpensOn: first day a task is to be done', () => {
  it('its « Début » when after its « Ouverture » or without one, else its « Ouverture »', () => {
    // To come: the later of the two.
    expect(taskOpensOn({ effectiveMinDate: '2026-11-23', startDate: '2026-11-28' }, '2026-11-22')).toBe('2026-11-28');
    expect(taskOpensOn({ effectiveMinDate: null, startDate: '2026-11-28' }, '2026-11-22')).toBe('2026-11-28');
    expect(taskOpensOn({ effectiveMinDate: '2026-11-30', startDate: '2026-11-28' }, '2026-11-22')).toBe('2026-11-30');
    // Begun (past or today), even before its « Ouverture »: its « Début ».
    expect(taskOpensOn({ effectiveMinDate: '2026-11-23', startDate: '2026-11-20' }, TODAY)).toBe('2026-11-20');
    expect(taskOpensOn({ effectiveMinDate: '2026-11-30', startDate: TODAY }, TODAY)).toBe(TODAY);
    expect(taskOpensOn({ effectiveMinDate: '2026-11-23', startDate: null }, TODAY)).toBe('2026-11-23');
    expect(taskOpensOn({ effectiveMinDate: null, startDate: null }, TODAY)).toBeNull();
  });

  it('« Faisable maintenant »: not before a « Début » to come, nor before its « Ouverture »', () => {
    const tree = { effectiveMinDate: '2026-11-23', startDate: '2026-11-28' };
    expect(isTaskOpenOn(tree, '2026-11-25')).toBe(false);
    expect(isTaskOpenOn(tree, '2026-11-28')).toBe(true);
    expect(isTaskOpenOn({ ...tree, startDate: null }, '2026-11-25')).toBe(true);
    expect(isTaskOpenOn({ ...tree, startDate: null }, '2026-11-22')).toBe(false);
    expect(isTaskOpenOn({ effectiveMinDate: null, startDate: null }, '2026-11-22')).toBe(true);
    // Begun before its « Ouverture »: doable.
    expect(isTaskOpenOn({ effectiveMinDate: '2026-11-30', startDate: '2026-11-24' }, TODAY)).toBe(true);
  });
});

describe('taskDayReasons: why a task shows on a day of « Ma journée »', () => {
  it('late on today only', () => {
    expect(taskDayReasons(task({ dueDay: '2026-11-20' }), TODAY, TODAY)).toEqual(['late']);
    expect(taskDayReasons(task({ dueDay: '2026-11-20' }), '2026-11-26', TODAY)).toEqual([]);
    expect(taskDayReasons(task({ dueDay: '2026-11-20' }), '2026-11-20', TODAY)).toEqual(['due']);
  });

  it('due the day of the « Échéance » it goes by; open and not begun: to do over « Ouverture » – « Échéance »', () => {
    const open = task({ effectiveMinDate: '2026-11-24', dueDay: '2026-11-27' });
    expect(taskDayReasons(open, '2026-11-23', TODAY)).toEqual([]);
    expect(taskDayReasons(open, TODAY, TODAY)).toEqual(['todo']);
    expect(taskDayReasons(open, '2026-11-26', TODAY)).toEqual(['todo']);
    expect(taskDayReasons(open, '2026-11-27', TODAY)).toEqual(['due', 'todo']);
    expect(taskDayReasons(open, '2026-11-28', TODAY)).toEqual([]);
    // An « Ouverture » alone opens no period.
    expect(taskDayReasons(task({ effectiveMinDate: '2026-11-01' }), TODAY, TODAY)).toEqual([]);
  });

  it('in progress by the category of its status', () => {
    expect(taskDayReasons(task({ statusCategory: 'IN_PROGRESS' }), TODAY, TODAY)).toEqual(['inProgress']);
    // Never a day to come; a past day only with one of its times that day, in Paris.
    expect(taskDayReasons(task({ statusCategory: 'IN_PROGRESS' }), '2026-11-26', TODAY)).toEqual([]);
    const time = { startedAt: '2026-11-23T23:30:00.000Z', endedAt: '2026-11-24T00:30:00.000Z', pausedAt: null, pausedSeconds: 0, duration: 3600 };
    const worked = task({ statusCategory: 'IN_PROGRESS', times: [time] });
    expect(taskDayReasons(worked, '2026-11-24', TODAY)).toEqual(['inProgress']);
    expect(taskDayReasons(worked, '2026-11-23', TODAY)).toEqual([]);
    expect(taskDayReasons({ ...worked, statusCategory: 'TODO' }, '2026-11-24', TODAY)).toEqual([]);
    // A timer still running since yesterday evening: yesterday too.
    const running = { ...time, startedAt: '2026-11-24T20:00:00.000Z', endedAt: null, duration: null };
    expect(taskDayReasons(task({ statusCategory: 'IN_PROGRESS', times: [running] }), '2026-11-24', TODAY, Date.parse('2026-11-25T08:00:00.000Z'))).toEqual(['inProgress']);
    expect(taskDayReasons(task({ statusCategory: 'TODO' }), TODAY, TODAY)).toEqual([]);
  });

  it('a « Début » to come: nothing between its « Ouverture » and it, to do on it, then in progress to its « Échéance »', () => {
    // « Acheter le sapin », open the last week of November, begun on the 28th, due on Christmas eve; seen on the 22nd.
    const tree = task({ effectiveMinDate: '2026-11-23', startDate: '2026-11-28', dueDay: '2026-12-24' });
    const seenOn = '2026-11-22';
    for (const day of ['2026-11-23', '2026-11-25', '2026-11-27']) expect(taskDayReasons(tree, day, seenOn)).toEqual([]);
    expect(taskDayReasons(tree, '2026-11-28', seenOn)).toEqual(['todo']);
    expect(taskDayReasons(tree, '2026-11-29', seenOn)).toEqual(['inProgress']);
    expect(taskDayReasons(tree, '2026-12-24', seenOn)).toEqual(['due', 'inProgress']);
    expect(taskDayReasons(tree, '2026-12-25', seenOn)).toEqual([]);
    // Without « Ouverture »: the same, from its « Début ».
    expect(taskDayReasons({ ...tree, effectiveMinDate: null }, '2026-11-27', seenOn)).toEqual([]);
    expect(taskDayReasons({ ...tree, effectiveMinDate: null }, '2026-11-28', seenOn)).toEqual(['todo']);
    // Without « Échéance »: its « Début » alone.
    expect(taskDayReasons({ ...tree, dueDay: null }, '2026-11-28', seenOn)).toEqual(['todo']);
    expect(taskDayReasons({ ...tree, dueDay: null }, '2026-11-29', seenOn)).toEqual([]);
  });

  it('begun and not finished: in progress from its « Début » to its « Échéance », never before its « Début »', () => {
    const begun = task({ effectiveMinDate: '2026-11-15', startDate: '2026-11-20', dueDay: '2026-11-30' });
    expect(taskDayReasons(begun, '2026-11-18', TODAY)).toEqual([]);
    expect(taskDayReasons(begun, '2026-11-20', TODAY)).toEqual(['inProgress']);
    expect(taskDayReasons(begun, TODAY, TODAY)).toEqual(['inProgress']);
    expect(taskDayReasons(begun, '2026-11-30', TODAY)).toEqual(['due', 'inProgress']);
    expect(taskDayReasons(begun, '2026-12-01', TODAY)).toEqual([]);
    // A « Début » to come before its « Ouverture »: from its « Ouverture », as « Faisable maintenant » and its block.
    const early = task({ effectiveMinDate: '2026-11-30', startDate: '2026-11-28', dueDay: '2026-12-05' });
    expect(taskDayReasons(early, '2026-11-28', TODAY)).toEqual([]);
    expect(taskDayReasons(early, '2026-11-30', TODAY)).toEqual(['todo']);
    expect(taskDayReasons(early, '2026-12-01', TODAY)).toEqual(['inProgress']);
    // Begun before its « Ouverture »: in progress from its « Début ».
    const begunEarly = task({ effectiveMinDate: '2026-11-30', startDate: '2026-11-22', dueDay: '2026-12-05' });
    expect(taskDayReasons(begunEarly, '2026-11-21', TODAY)).toEqual([]);
    expect(taskDayReasons(begunEarly, '2026-11-22', TODAY)).toEqual(['inProgress']);
    expect(taskDayReasons(begunEarly, TODAY, TODAY)).toEqual(['inProgress']);
    // Begun today: in progress today.
    expect(taskDayReasons(task({ startDate: TODAY, dueDay: '2026-11-30' }), TODAY, TODAY)).toEqual(['inProgress']);
    // Without « Échéance »: up to today.
    const goesOn = task({ startDate: '2026-11-10' });
    expect(taskDayReasons(goesOn, TODAY, TODAY)).toEqual(['inProgress']);
    expect(taskDayReasons(goesOn, '2026-11-26', TODAY)).toEqual([]);
  });

  it('a « Début » to come after its « Échéance »: not on its « Échéance », late today, to do on its « Début »', () => {
    const after = task({ effectiveMinDate: '2026-11-20', startDate: '2026-11-28', dueDay: '2026-11-24' });
    expect(taskDayReasons(after, '2026-11-24', TODAY)).toEqual([]);
    expect(taskDayReasons(after, TODAY, TODAY)).toEqual(['late']);
    expect(taskDayReasons(after, '2026-11-28', TODAY)).toEqual(['todo']);
    // Not yet late: nothing on its « Échéance » either.
    expect(taskDayReasons(after, '2026-11-24', '2026-11-22')).toEqual([]);
  });

  it('the status « En cours » does not show it before a « Début » to come (not doable now): on its « Début » alone', () => {
    expect(taskDayReasons(task({ statusCategory: 'IN_PROGRESS', startDate: '2026-12-02', dueDay: '2026-12-10' }), '2026-12-02', TODAY)).toEqual(['todo']);
    expect(taskDayReasons(task({ statusCategory: 'IN_PROGRESS', effectiveMinDate: '2026-11-20', startDate: '2026-11-28', dueDay: '2026-12-05' }), TODAY, TODAY)).toEqual([]);
  });

  it('late past its « Échéance », not finished in time', () => {
    const late = task({ effectiveMinDate: '2026-11-10', startDate: '2026-11-12', dueDay: '2026-11-20' });
    expect(taskDayReasons(late, TODAY, TODAY)).toEqual(['late', 'inProgress']);
    expect(taskDayReasons(task({ effectiveMinDate: '2026-11-10', dueDay: '2026-11-20' }), TODAY, TODAY)).toEqual(['late']);
  });

  it('finished (a « Fin »): no longer to do nor in progress by its dates', () => {
    const finished = task({ effectiveMinDate: '2026-11-20', startDate: '2026-11-21', endDate: '2026-11-24', dueDay: '2026-11-30' });
    for (const day of ['2026-11-21', '2026-11-24', TODAY, '2026-11-29']) expect(taskDayReasons(finished, day, TODAY)).toEqual([]);
    expect(taskDayReasons(task({ effectiveMinDate: '2026-11-20', endDate: '2026-11-24', dueDay: '2026-11-30' }), TODAY, TODAY)).toEqual([]);
  });

  it('a closed task only the day it was closed, in Paris, whatever its dates', () => {
    const closed = task({ dueDay: TODAY, statusCategory: 'IN_PROGRESS', closedAt: '2026-11-24T23:30:00Z' });
    // 00:30 in Paris on the 25th.
    expect(taskDayReasons(closed, TODAY, TODAY)).toEqual(['done']);
    expect(taskDayReasons(closed, '2026-11-24', TODAY)).toEqual([]);
    expect(taskDayReasons({ ...closed, cancelled: true }, TODAY, TODAY)).toEqual(['cancelled']);
    expect(taskDayReasons({ ...closed, closedAt: new Date('2026-11-25T22:59:00Z') }, TODAY, TODAY)).toEqual(['done']);
    expect(taskDayReasons({ ...closed, closedAt: new Date('2026-11-25T23:00:00Z') }, TODAY, TODAY)).toEqual([]);
  });

  it('the Paris day of the closing around the changes of time', () => {
    // 2026-03-29: 02:00 becomes 03:00 (UTC+2 after); 2026-10-25: 03:00 becomes 02:00 (UTC+1 after).
    const closedAt = (instant: string) => task({ closedAt: instant });
    expect(taskDayReasons(closedAt('2026-03-28T23:00:00Z'), '2026-03-29', '2026-03-30')).toEqual(['done']);
    expect(taskDayReasons(closedAt('2026-03-29T21:59:00Z'), '2026-03-29', '2026-03-30')).toEqual(['done']);
    expect(taskDayReasons(closedAt('2026-03-29T22:00:00Z'), '2026-03-30', '2026-03-30')).toEqual(['done']);
    expect(taskDayReasons(closedAt('2026-10-24T22:00:00Z'), '2026-10-25', '2026-10-26')).toEqual(['done']);
    expect(taskDayReasons(closedAt('2026-10-25T22:59:00Z'), '2026-10-25', '2026-10-26')).toEqual(['done']);
    expect(taskDayReasons(closedAt('2026-10-25T23:00:00Z'), '2026-10-26', '2026-10-26')).toEqual(['done']);
  });
});

describe('taskDaySpan: days a task may take its day on', () => {
  const TODAY = '2026-09-17';

  it('runs from its « Ouverture » (today once past) to its real « Échéance »', () => {
    expect(taskDaySpan({ effectiveMinDate: '2026-09-15', startDate: null, endDate: null, dueDay: '2026-09-19' }, TODAY)).toEqual({ from: TODAY, to: '2026-09-19', due: true });
    expect(taskDaySpan({ effectiveMinDate: '2026-09-18', startDate: null, endDate: null, dueDay: '2026-09-19' }, TODAY)).toEqual({ from: '2026-09-18', to: '2026-09-19', due: true });
  });

  it('without « Ouverture » (or one after its « Échéance »): the day of its « Échéance » only', () => {
    expect(taskDaySpan({ effectiveMinDate: null, startDate: null, endDate: null, dueDay: '2026-09-19' }, TODAY)).toEqual({ from: '2026-09-19', to: '2026-09-19', due: true });
    expect(taskDaySpan({ effectiveMinDate: '2026-09-20', startDate: null, endDate: null, dueDay: '2026-09-19' }, TODAY)).toEqual({ from: '2026-09-19', to: '2026-09-19', due: true });
  });

  it('a draft: none (it counts nowhere)', () => {
    expect(taskDaySpan({ effectiveMinDate: '2026-09-15', startDate: null, endDate: null, dueDay: '2026-09-19', draft: true }, TODAY)).toBeNull();
  });

  it('late: today only', () => {
    expect(taskDaySpan({ effectiveMinDate: '2026-09-01', startDate: null, endDate: null, dueDay: '2026-09-10' }, TODAY)).toEqual({ from: TODAY, to: TODAY, due: true });
  });

  it('an « Ouverture » without « Échéance »: up to the last day ahead, with no alert; neither date: none', () => {
    expect(taskDaySpan({ effectiveMinDate: '2026-09-20', startDate: null, endDate: null, dueDay: null }, TODAY)).toEqual({ from: '2026-09-20', to: '2026-11-16', due: false });
    expect(taskDaySpan({ effectiveMinDate: null, startDate: null, endDate: null, dueDay: null }, TODAY)).toBeNull();
  });

  it('past the days ahead: cut, with no alert; all after them: none', () => {
    expect(taskDaySpan({ effectiveMinDate: null, startDate: null, endDate: null, dueDay: '2026-12-01' }, TODAY)).toBeNull();
    expect(taskDaySpan({ effectiveMinDate: '2026-11-10', startDate: null, endDate: null, dueDay: '2026-12-01' }, TODAY)).toEqual({ from: '2026-11-10', to: '2026-11-16', due: false });
  });

  it('starts on its « Début » when after its « Ouverture »; without « Ouverture », from its « Début »', () => {
    // « Acheter le sapin »: open on the 23rd, begun on the 28th; seen on the 22nd.
    const tree = { effectiveMinDate: '2026-11-23', startDate: '2026-11-28', endDate: null, dueDay: '2026-12-24' };
    expect(taskDaySpan(tree, '2026-11-22')).toEqual({ from: '2026-11-28', to: '2026-12-24', due: true });
    expect(taskDaySpan({ ...tree, effectiveMinDate: null }, '2026-11-22')).toEqual({ from: '2026-11-28', to: '2026-12-24', due: true });
    // Begun: from today.
    expect(taskDaySpan(tree, '2026-11-30')).toEqual({ from: '2026-11-30', to: '2026-12-24', due: true });
    // A « Début » to come before its « Ouverture »: from its « Ouverture ».
    expect(taskDaySpan({ ...tree, startDate: '2026-11-20' }, '2026-11-18')).toEqual({ from: '2026-11-23', to: '2026-12-24', due: true });
    // Begun before its « Ouverture »: from today.
    expect(taskDaySpan({ ...tree, startDate: '2026-11-20' }, '2026-11-21')).toEqual({ from: '2026-11-21', to: '2026-12-24', due: true });
    // A « Début » to come after its « Échéance »: that day alone, late or not.
    expect(taskDaySpan({ ...tree, startDate: '2026-12-26' }, '2026-11-22')).toEqual({ from: '2026-12-26', to: '2026-12-26', due: true });
    expect(taskDaySpan({ ...tree, startDate: '2026-12-26' }, '2026-12-25')).toEqual({ from: '2026-12-26', to: '2026-12-26', due: true });
    // Its first day an « Ouverture » after a « Début » to come, both after its « Échéance »: that first day.
    expect(taskDaySpan({ ...tree, effectiveMinDate: '2026-12-28', startDate: '2026-12-26' }, '2026-11-22')).toEqual({ from: '2026-12-28', to: '2026-12-28', due: true });
    // Its « Début » come, late: today.
    expect(taskDaySpan({ ...tree, startDate: '2026-12-26' }, '2026-12-27')).toEqual({ from: '2026-12-27', to: '2026-12-27', due: true });
    // Finished (a « Fin »): none.
    expect(taskDaySpan({ ...tree, endDate: '2026-11-29' }, '2026-11-22')).toBeNull();
  });

  it('closed (done or cancelled) or archived: none', () => {
    expect(taskDaySpan({ effectiveMinDate: null, startDate: null, endDate: null, dueDay: '2026-09-19', closed: true }, TODAY)).toBeNull();
    expect(taskDaySpan({ effectiveMinDate: null, startDate: null, endDate: null, dueDay: '2026-09-10', closed: true }, TODAY)).toBeNull();
    expect(taskDaySpan({ effectiveMinDate: null, startDate: null, endDate: null, dueDay: '2026-09-19', archived: true }, TODAY)).toBeNull();
  });
});
