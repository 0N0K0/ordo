import { beforeEach, describe, expect, it } from 'vitest';
import { chartConfigSchema, DEFAULT_LABEL_COLOR, defaultChartConfig } from '@ordo/shared';
import { inTransaction, prisma } from '../src/db';
import { taskStatuses } from '../src/services/tasks/task-labels';
import { createCalendar, deleteCalendar } from '../src/services/calendar/calendars';
import { deleteScheduleType, updateScheduleType } from '../src/services/calendar/work-schedules';
import { deletePlace, savePlace } from '../src/services/core/geo';
import { forgetFilterValues } from '../src/services/workspaces/saved-filters';
import { deleteMailAccount } from '../src/services/mail/accounts';
import { deleteProject } from '../src/services/projects/projects';
import { deleteRelation, relationToMember, saveContext, saveRelation } from '../src/services/treasury/treasury-team';
import { createContributor, deleteContributor } from '../src/services/people/contributors';
import { createSprint, deleteSprint as deletingSprint } from '../src/services/tasks/sprints';
import { createChart, createDashboard } from '../src/services/dashboards/dashboards';
import { createUnit, deleteUnit } from '../src/services/shopping/shopping';
import { mailLabels } from '../src/services/mail/organize';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { projectFactory, workspaceOf } from '../prisma/fixtures/factories';
import { freshWorkspace, withDisposableUser } from './database';

// A row deleted leaves the saved filters of its workspace (views of the tables and of the agenda, charts, « Ma
// journée », mail search folders), in the same transaction; a relation made a member is replaced by its contributor in
// the form of each column of people; a filter emptied that way stays, without value; the other workspaces are left as
// they are (`docs/business-rules/cross-cutting/archiving.md`, « Filtres enregistrés »).

let workspace: WorkspaceScope;

beforeEach(async () => {
  workspace = await freshWorkspace();
});

/**
 * Runs a piece of work in the workspace of the test.
 * @param {() => Promise<T>} work Work.
 * @returns {Promise<T>} Result.
 */
const run = <T>(work: () => Promise<T>) => runInWorkspace(workspace, work);

/**
 * A condition of a filter on a column.
 * @param {string} field Column.
 * @param {string} operator Operator.
 * @param {string | string[]} value Value.
 * @returns {object} Condition.
 */
const condition = (field: string, operator: string, value: string | string[]) => ({ type: 'condition', id: field, field, operator, value });

/**
 * A view of a table saved with one group of conditions, written as stored.
 * @param {object[]} children Conditions.
 * @param {object} [more] Other settings. Optional.
 * @returns {Promise<{ id: string }>} View.
 */
const viewWith = (children: object[], more: object = {}) =>
  prisma.taskView.create({ data: { label: 'Vue', kind: 'TABLE', tableKey: 'tasks', config: { filter: { type: 'group', id: 'root', combinator: 'and', children }, ...more } } });

/**
 * Configuration of a view, as stored.
 * @param {string} id View.
 * @returns {Promise<unknown>} Config.
 */
const configOf = async (id: string) => (await prisma.taskView.findUniqueOrThrow({ where: { id } })).config;

/** Connection of a mail account of a test (never opened). */
const CONNECTION = { imapHost: 'imap', imapPort: 993, imapUser: 'u', imapPassword: 'p', smtpHost: 'smtp', smtpPort: 465, smtpUser: 'u', smtpPassword: 'p' };

describe('suppression : ids retirés des filtres enregistrés', () => {
  it('drops a deleted status from the views, the emptied condition kept without value, the others kept', async () => {
    await run(async () => {
      const done = await taskStatuses.create({ label: 'Faite', color: '#40c057' });
      const todo = await taskStatuses.create({ label: 'À faire', color: DEFAULT_LABEL_COLOR });
      const view = await viewWith([condition('status', 'in', [done.id, todo.id]), condition('status', 'notIn', [done.id])]);
      await taskStatuses.remove(done.id);
      expect(await configOf(view.id)).toMatchObject({
        filter: { children: [{ field: 'status', operator: 'in', value: [todo.id] }, { field: 'status', operator: 'notIn', value: [] }] },
      });
    });
  });

  it('drops a deleted calendar from the views of the agenda and from « Ma journée »', async () => {
    await withDisposableUser('filtres-ma-journee', async (user) => {
      await run(async () => {
        const kept = await createCalendar({ label: 'Perso', color: '#228be6' });
        const gone = await createCalendar({ label: 'Travail', color: '#fa5252' });
        const view = await prisma.taskView.create({ data: { label: 'Agenda', kind: 'TABLE', tableKey: 'calendar', config: { hiddenCalendarIds: [gone.id, kept.id] } } });
        const settings = await prisma.userWorkspaceSettings.create({ data: { userId: user.id, myDay: { hiddenCalendarIds: [gone.id], hiddenScheduleIds: [] } } });
        await deleteCalendar(gone.id);
        expect(await configOf(view.id)).toEqual({ hiddenCalendarIds: [kept.id] });
        expect((await prisma.userWorkspaceSettings.findUniqueOrThrow({ where: { id: settings.id } })).myDay).toEqual({ hiddenCalendarIds: [], hiddenScheduleIds: [] });
      });
    });
  });

  it('drops a deleted mailbox from the search folders', async () => {
    await run(async () => {
      const account = await prisma.mailAccount.create({ data: { label: 'Boîte des tests de filtres', email: 'filtres@example.org', ...CONNECTION } });
      const search = await prisma.mailSearch.create({ data: { label: 'Factures', criteria: { accountIds: [account.id, 'cother0000000000000000001'], text: 'facture' } } });
      await deleteMailAccount(account.id);
      expect((await prisma.mailSearch.findUniqueOrThrow({ where: { id: search.id } })).criteria).toEqual({ accountIds: ['cother0000000000000000001'], text: 'facture' });
    });
  });

  it('drops a deleted project, its sub-projects and its sprints from the views and the charts', async () => {
    await run(async () => {
      const project = await projectFactory.create({ label: 'Site' });
      const sub = await projectFactory.create({ label: 'Maquettes', parentId: project.id });
      const sprint = await createSprint(sub.id, { label: 'S1', startDate: '2026-11-02', endDate: '2026-11-13' });
      const other = await projectFactory.create({ label: 'Autre' });
      const view = await viewWith([condition('project', 'inTree', [sub.id, other.id]), condition('sprint', 'in', [sprint.id])]);
      const dashboard = await createDashboard('Suivi', null);
      // eslint-disable-next-line no-restricted-syntax -- a configuration as stored, reduced to what the deletion rewrites.
      const chart = await prisma.dashboardChart.create({
        data: { dashboardId: dashboard.id, label: 'Burndown', config: { type: 'burndown', sprintId: sprint.id, filter: { type: 'group', id: 'root', combinator: 'and', children: [condition('project', 'in', [project.id])] } } },
      });
      await deleteProject(project.id);
      expect(await configOf(view.id)).toMatchObject({ filter: { children: [{ value: [other.id] }, { value: [] }] } });
      expect((await prisma.dashboardChart.findUniqueOrThrow({ where: { id: chart.id } })).config).toEqual({
        type: 'burndown',
        filter: { type: 'group', id: 'root', combinator: 'and', children: [condition('project', 'in', [])] },
      });
    });
  });

  it('drops a deleted relation and a deleted contributor, in their tagged keys too', async () => {
    await run(async () => {
      const relation = await saveRelation(null, { name: 'Lucie' });
      const contributor = await createContributor({ name: 'Paul', handle: 'paul-filtres' });
      const view = await viewWith([condition('beneficiaries', 'anyOf', [`r:${relation.id}`, `c:${contributor.id}`]), condition('assignees', 'anyOf', [contributor.id])]);
      await deleteRelation(relation.id);
      await deleteContributor(contributor.id);
      expect(await configOf(view.id)).toMatchObject({ filter: { children: [{ value: [] }, { value: [] }] } });
    });
  });

  it('sends a folder search of a deleted mailbox back to the inboxes, and drops a deleted flag', async () => {
    await run(async () => {
      const account = await prisma.mailAccount.create({ data: { label: 'Boîte des tests de dossiers', email: 'dossiers@example.org', ...CONNECTION } });
      const flag = await mailLabels.create({ label: 'Urgent', color: DEFAULT_LABEL_COLOR });
      const search = await prisma.mailSearch.create({ data: { label: 'Archives', criteria: { accountIds: [account.id], scope: 'folder', folder: 'Archives', labelIds: [flag.id], text: 'devis' } } });
      await mailLabels.remove(flag.id);
      await deleteMailAccount(account.id);
      expect((await prisma.mailSearch.findUniqueOrThrow({ where: { id: search.id } })).criteria).toEqual({ accountIds: [], scope: 'inbox', folder: null, labelIds: [], text: 'devis' });
    });
  });

  it('keeps the sprint of a burndown that would no longer validate without it, and drops a deleted unit', async () => {
    await run(async () => {
      const project = await projectFactory.create({ label: 'Site' });
      const sprint = await createSprint(project.id, { label: 'S1', startDate: '2026-11-02', endDate: '2026-11-13' });
      const dashboard = await createDashboard('Suivi', null);
      const chart = await createChart(dashboard.id, { label: 'Burndown', wide: false, config: { ...defaultChartConfig('tasks'), type: 'burndown', sprintId: sprint.id } });
      await deletingSprint(sprint.id);
      const config = (await prisma.dashboardChart.findUniqueOrThrow({ where: { id: chart.id } })).config;
      expect(config).toMatchObject({ type: 'burndown', sprintId: sprint.id });
      expect(chartConfigSchema.safeParse(config).success).toBe(true);
      const unit = await createUnit({ label: 'sachet' });
      const view = await viewWith([condition('unit', 'in', [unit.id])]);
      await deleteUnit(unit.id);
      expect(await configOf(view.id)).toMatchObject({ filter: { children: [{ value: [] }] } });
    });
  });

  it('leaves the saved filters of another workspace as they are', async () => {
    const other = await workspaceOf('PERSO', 'Maison');
    const scope = { id: other.id, kind: other.kind };
    const status = await run(() => taskStatuses.create({ label: 'Annulée', color: DEFAULT_LABEL_COLOR }));
    const view = await runInWorkspace(scope, () => viewWith([condition('status', 'in', [status.id])]));
    try {
      await run(() => taskStatuses.remove(status.id));
      expect(await runInWorkspace(scope, () => configOf(view.id))).toMatchObject({ filter: { children: [{ value: [status.id] }] } });
    } finally {
      await runInWorkspace(scope, () => prisma.taskView.delete({ where: { id: view.id } }));
    }
  });
});

describe('lieux, contextes partagés, « Ma journée » enregistrée en même temps', () => {
  it('drops a deleted place and its zones', async () => {
    await run(async () => {
      const home = await savePlace(null, { label: 'Maison', address: '1 rue A', lat: 1, lon: 2, parentId: null });
      const kitchen = await savePlace(null, { label: 'Cuisine', address: '', lat: null, lon: null, parentId: home.id });
      const office = await savePlace(null, { label: 'Bureau', address: '2 rue B', lat: 3, lon: 4, parentId: null });
      const view = await viewWith([condition('place', 'in', [home.id, kitchen.id, office.id])]);
      await deletePlace(home.id, forgetFilterValues);
      expect(await configOf(view.id)).toMatchObject({ filter: { children: [{ value: [office.id] }] } });
    });
  });

  it('drops the contexts a kind no longer shares from the saved filters of the other workspaces', async () => {
    const other = await workspaceOf('PERSO', 'Maison');
    const scope = { id: other.id, kind: other.kind };
    const context = await run(() => saveContext(null, { label: 'Vacances partagées', color: '#fab005' }));
    await run(() => updateScheduleType(context.scheduleTypeId, { sharedContext: true }));
    const there = await runInWorkspace(scope, () => prisma.treasuryContext.findFirstOrThrow({ where: { scheduleTypeId: context.scheduleTypeId } }));
    const view = await runInWorkspace(scope, () => viewWith([condition('context', 'in', [there.id])]));
    try {
      await run(() => updateScheduleType(context.scheduleTypeId, { sharedContext: false }));
      expect(await runInWorkspace(scope, () => prisma.treasuryContext.count({ where: { id: there.id } }))).toBe(0);
      expect(await runInWorkspace(scope, () => configOf(view.id))).toMatchObject({ filter: { children: [{ value: [] }] } });
    } finally {
      await runInWorkspace(scope, () => prisma.taskView.delete({ where: { id: view.id } }));
    }
  });

  it('drops the contexts of a shared kind deleted from the saved filters of the other workspaces', async () => {
    const other = await workspaceOf('PERSO', 'Maison');
    const scope = { id: other.id, kind: other.kind };
    const context = await run(() => saveContext(null, { label: 'Fêtes partagées', color: '#fab005' }));
    await run(() => updateScheduleType(context.scheduleTypeId, { sharedContext: true }));
    const there = await runInWorkspace(scope, () => prisma.treasuryContext.findFirstOrThrow({ where: { scheduleTypeId: context.scheduleTypeId } }));
    const view = await runInWorkspace(scope, () => viewWith([condition('context', 'in', [there.id])]));
    try {
      await run(() => deleteScheduleType(context.scheduleTypeId));
      expect(await runInWorkspace(scope, () => configOf(view.id))).toMatchObject({ filter: { children: [{ value: [] }] } });
    } finally {
      await runInWorkspace(scope, () => prisma.taskView.delete({ where: { id: view.id } }));
    }
  });

  it('keeps a setting of « Ma journée » saved while a calendar it hides is deleted', async () => {
    await withDisposableUser('filtres-verrou', async (user) => {
      await run(async () => {
        await createCalendar({ label: 'Perso', color: '#228be6' });
        const gone = await createCalendar({ label: 'Travail', color: '#fa5252' });
        await prisma.userWorkspaceSettings.create({ data: { userId: user.id, myDay: { hiddenCalendarIds: [gone.id] } } });
        // A save of the settings, as `updateMyDaySettings` makes it (row read locked, then written), still open while
        // the calendar is deleted: the deletion waits for it, then reads what it saved.
        let locked!: () => void;
        let release!: () => void;
        const read = new Promise<void>((resolve) => (locked = resolve));
        const held = new Promise<void>((resolve) => (release = resolve));
        const saved = inTransaction(async () => {
          const [row] = await prisma.$queryRaw<{ id: string; myDay: { tasks?: boolean } }[]>`SELECT "id", "myDay" FROM "UserWorkspaceSettings" WHERE "userId" = ${user.id} FOR UPDATE`;
          locked();
          await held;
          await prisma.userWorkspaceSettings.update({ where: { id: row.id }, data: { myDay: { ...row.myDay, tasks: false } } });
        });
        await read;
        const deleted = deleteCalendar(gone.id);
        await new Promise((resolve) => setTimeout(resolve, 300));
        release();
        await Promise.all([saved, deleted]);
        expect((await prisma.userWorkspaceSettings.findFirstOrThrow({ where: { userId: user.id } })).myDay).toEqual({ hiddenCalendarIds: [], tasks: false });
      });
    });
  });
});

describe('relation transformée en membre : id remplacé dans les filtres enregistrés', () => {
  it('gives each column of people the key of the contributor in its own form, and drops it elsewhere', async () => {
    await run(async () => {
      const relation = await saveRelation(null, { name: 'Lucie' });
      const key = `r:${relation.id}`;
      const view = await viewWith([
        condition('beneficiaries', 'anyOf', [key]),
        condition('assignees', 'anyOf', [key]),
        condition('whom', 'in', [key, 'me']),
        condition('loanTo', 'in', [key]),
      ]);
      const member = await relationToMember(relation.id);
      expect(await configOf(view.id)).toMatchObject({
        filter: {
          children: [{ value: [`c:${member.id}`] }, { value: [member.id] }, { value: [`m:${member.id}`, 'me'] }, { value: [] }],
        },
      });
    });
  });
});
