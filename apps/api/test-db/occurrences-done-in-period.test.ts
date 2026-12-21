import { beforeEach, describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { setRoutineDone } from '../src/services/routines/routines';
import { schema } from '../src/graphql/schema';
import type { Context } from '../src/graphql/context';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { parisAt, routineFactory, rule } from '../prisma/fixtures/factories';
import { execute, parse } from '../test/schema-graphql';
import { freezeAt, freshWorkspace } from './database';

// The occurrences of the routines of a period (`docs/business-rules/activities/routines.md`, « Requêtes »): with
// doneInPeriod, also those outside the period with a time of the day done within it (the agenda: a moment done shows on
// the day it was done); with dayList on a single day, those too, each time of the day kept to that day, without its days.

let workspace: WorkspaceScope;

/** A signed-in request of the workspace (the session is only checked to be there). */
const context = { req: {} as Request, res: {} as Response, session: {} as Context['session'], enteredWorkspace: null } satisfies Context;

/** An occurrence as the request gives it back. */
interface Occurrence {
  routineId: string;
  date: string;
  days: { date: string }[];
  slots: { done: boolean }[];
}

/**
 * Occurrences of the routines of a period, refused on any error.
 * @param {Record<string, unknown>} variables `from`, `to`, `doneInPeriod`, `dayList`.
 * @returns {Promise<Occurrence[]>} Occurrences.
 */
async function occurrencesOf(variables: Record<string, unknown>): Promise<Occurrence[]> {
  const source = 'query ($from: Date!, $to: Date!, $doneInPeriod: Boolean, $dayList: Boolean) { routineOccurrences(from: $from, to: $to, doneInPeriod: $doneInPeriod, dayList: $dayList) { routineId date days { date } slots { done } } }';
  const result = await runInWorkspace(workspace, async () => execute({ schema, document: parse(source), variableValues: variables, contextValue: context }));
  expect(result.errors).toBeUndefined();
  return (result.data as { routineOccurrences: Occurrence[] }).routineOccurrences;
}

beforeEach(async () => {
  // Thursday 5 November 2026.
  freezeAt(parisAt('2026-11-05', 9));
  workspace = await freshWorkspace();
});

describe('occurrences faites pendant la période', () => {
  it('the occurrence of Monday ticked on Tuesday: given for Tuesday with doneInPeriod or dayList, not without', async () => {
    const id = (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Arroser', startDate: '2026-11-02', recurrence: rule({ weekdays: [1] }) }))).id;
    await runInWorkspace(workspace, () => setRoutineDone(id, true, '2026-11-02', 0, parisAt('2026-11-03', 10)));
    const tuesday = { from: '2026-11-03', to: '2026-11-03' };
    expect((await occurrencesOf(tuesday)).filter((item) => item.routineId === id)).toEqual([]);
    for (const flags of [{ doneInPeriod: true }, { dayList: true }, { doneInPeriod: true, dayList: true }]) {
      expect((await occurrencesOf({ ...tuesday, ...flags })).filter((item) => item.routineId === id)).toEqual([{ routineId: id, date: '2026-11-02', days: [], slots: [{ done: true }] }]);
    }
  });

  it('an occurrence open several days: its days with doneInPeriod on a single day, none with dayList', async () => {
    const id = (await runInWorkspace(workspace, () => routineFactory.create({ label: 'Courses', startDate: '2026-11-01', recurrence: rule({ weekdays: [7] }), opensOn: { mode: 'BEFORE', days: 4 } }))).id;
    const wednesday = { from: '2026-11-04', to: '2026-11-04' };
    expect((await occurrencesOf({ ...wednesday, doneInPeriod: true })).find((item) => item.routineId === id)?.days).toEqual([{ date: '2026-11-04' }]);
    expect((await occurrencesOf({ ...wednesday, dayList: true })).find((item) => item.routineId === id)?.days).toEqual([]);
  });
});
