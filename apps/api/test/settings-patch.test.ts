import { readMyDaySettings } from '@ordo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateMyDaySettings } from '../src/services/calendar/my-day-settings';
import { unchecked } from '../src/graphql/unchecked';
import { saveBirthdayLook, saveDefaultScheduleKind } from '../src/services/calendar/work-schedules';
import { runInWorkspace } from '../src/workspace-context';
import { countingClient, rowsAnswer } from './query-counter';

// Settings saved field by field (`docs/ux.md`, « Où se trouvent les formulaires »): the schedules without kind and the
// birthdays display (`docs/business-rules/activities/calendar.md`) and « Ma journée »
// (`docs/business-rules/activities/my-day.md`) take the fields changed only, the others kept as stored.

/** Workspace of the test: its schedules without kind as stored (« Garde », orange, a bar, a border in the month), its birthdays shown in violet. */
const WORKSPACE = {
  id: 'w',
  scheduleLabel: 'Garde',
  scheduleColor: '#fd7e14',
  scheduleDayDisplay: 'SLOT_BACKGROUND',
  scheduleDayBar: true,
  scheduleMonthDisplay: 'BORDER',
  birthdayShown: true,
  birthdayColor: '#7950f2',
};

/** « Ma journée » as stored: the routines hidden, a calendar left out. */
const MY_DAY = { ...readMyDaySettings(null), routines: false, hiddenCalendarIds: ['perso'] };

// The client of the services, read on each use: the fake one of the test, set below.
const fake = vi.hoisted(() => ({ client: {} as object }));

vi.mock('../src/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/db')>()),
  prisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  unscopedPrisma: new Proxy({}, { get: (_target, key) => Reflect.get(fake.client, key) }),
  inTransaction: (work: () => Promise<unknown>) => work(),
}));

/** Row of « Ma journée » of the user the locked read finds (none: never saved). */
const stored = { rows: [{ id: 'settings', myDay: MY_DAY }] as { id: string; myDay: unknown }[] };
const rows = rowsAnswer({ workspace: WORKSPACE, contributor: { id: 'me' } });
const counter = countingClient((model, operation, args) => (model === '$raw' ? stored.rows : rows(model, operation, args)));
fake.client = counter.client;

/**
 * Data of the write of a model a save sends.
 * @param {string} model Model.
 * @param {string} operation Operation.
 * @returns {Record<string, unknown> | undefined} Data written.
 */
const writeOf = (model: string, operation: string) => (counter.queries.find((query) => query.model === model && query.operation === operation)?.args as { data?: Record<string, unknown> } | undefined)?.data;

/**
 * Runs a save in the workspace of the test.
 * @param {() => Promise<T>} save Save.
 * @returns {Promise<T>} Its result.
 */
const inWorkspace = <T>(save: () => Promise<T>) => runInWorkspace({ id: 'w', kind: 'PERSO' }, save);

beforeEach(() => {
  counter.reset();
  stored.rows = [{ id: 'settings', myDay: MY_DAY }];
});

describe('créneaux sans type, champ par champ', () => {
  it('writes the field given only', async () => {
    await inWorkspace(() => saveDefaultScheduleKind({ dayBar: false }));
    expect(writeOf('workspace', 'update')).toEqual({ scheduleDayBar: false });
  });

  it('an empty label is stored as none (« Travail »); a null color clears it', async () => {
    await inWorkspace(() => saveDefaultScheduleKind({ label: '' }));
    expect(writeOf('workspace', 'update')).toEqual({ scheduleLabel: null });
    counter.reset();
    await inWorkspace(() => saveDefaultScheduleKind({ color: null }));
    expect(writeOf('workspace', 'update')).toEqual({ scheduleColor: null });
  });

  it('refuses an invalid value under its field, nothing written', async () => {
    await expect(inWorkspace(() => saveDefaultScheduleKind({ color: 'orange' }))).rejects.toMatchObject({ extensions: { fields: { color: expect.any(String) } } });
    expect(writeOf('workspace', 'update')).toBeUndefined();
  });
});

describe('affichage des anniversaires, champ par champ', () => {
  it('writes the field given only; a null color clears it', async () => {
    await inWorkspace(() => saveBirthdayLook({ shown: false }));
    expect(writeOf('workspace', 'update')).toEqual({ birthdayShown: false });
    counter.reset();
    await inWorkspace(() => saveBirthdayLook({ color: null }));
    expect(writeOf('workspace', 'update')).toEqual({ birthdayColor: null });
  });

  it('refuses an invalid color under its field, nothing written', async () => {
    await expect(inWorkspace(() => saveBirthdayLook({ color: 'violet' }))).rejects.toMatchObject({ extensions: { fields: { color: expect.any(String) } } });
    expect(writeOf('workspace', 'update')).toBeUndefined();
  });
});

describe('réglages de « Ma journée », champ par champ', () => {
  it('keeps the settings stored that the change does not give, its row read locked then written', async () => {
    const saved = await inWorkspace(() => updateMyDaySettings('user', { tasks: false }));
    expect(saved).toEqual({ ...MY_DAY, tasks: false });
    expect(counter.queries.map((query) => `${query.model}.${query.operation}`)).toEqual(['contributor.findFirst', '$raw.$queryRaw', 'userWorkspaceSettings.update']);
    const [lock] = counter.queries.filter((query) => query.model === '$raw');
    // The SQL of the read (its template strings): the row locked.
    expect(JSON.stringify(lock.args)).toContain('FOR UPDATE');
    expect(writeOf('userWorkspaceSettings', 'update')).toEqual({ myDay: { ...MY_DAY, tasks: false } });
  });

  it('a first save, no row yet: created with the defaults and the field given', async () => {
    stored.rows = [];
    const saved = await inWorkspace(() => updateMyDaySettings('user', { routines: false }));
    expect(saved).toEqual({ ...readMyDaySettings(null), routines: false });
    expect(writeOf('userWorkspaceSettings', 'create')).toEqual({ userId: 'user', myDay: { ...readMyDaySettings(null), routines: false } });
  });

  it('« Compléments d’information » kind by kind: the kind sent changed, the others kept as stored', async () => {
    stored.rows = [{ id: 'settings', myDay: { ...MY_DAY, blockFields: { events: ['calendar'], routines: ['priority'], tasks: [] } } }];
    const saved = await inWorkspace(() => updateMyDaySettings('user', { blockFields: { tasks: ['status'] } }));
    expect(saved.blockFields).toEqual({ events: ['calendar'], routines: ['priority'], tasks: ['status'] });
    expect(writeOf('userWorkspaceSettings', 'update')).toEqual({ myDay: { ...MY_DAY, blockFields: { events: ['calendar'], routines: ['priority'], tasks: ['status'] } } });
  });

  it('refuses an invalid change of « Compléments d’information » under its field, nothing written', async () => {
    for (const blockFields of [{ tasks: 'status' }, { tasks: [3] }, { notes: ['x'] }, ['status']]) {
      await expect(inWorkspace(() => updateMyDaySettings('user', { blockFields: unchecked(blockFields) }))).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    }
    expect(writeOf('userWorkspaceSettings', 'update')).toBeUndefined();
  });
});
