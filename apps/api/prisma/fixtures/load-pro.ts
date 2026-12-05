import { emptyTableFilter } from '@ordo/shared';
import { createCalendar } from '../../src/services/calendar/calendars';
import { saveScheduleType } from '../../src/services/calendar/work-schedules';
import { createCategory as createRoutineCategory } from '../../src/services/routines/routines';
import { createView } from '../../src/services/tasks/task-views';
import { setTableColumnDefaults, setWorkspaceNotifications } from '../../src/services/workspaces/workspaces';
import { loadClients, seedAccounting } from './accounting';
import { seedDashboards } from './dashboards';
import { calendarCategory } from './factories';
import { seedLibrary } from './library';
import { emptyRefs, idOf, loadTreasury, loadTreasurySettings, loadWorkspace, settleWorkspace, type Refs } from './load-workspace';
import { setInvoiceCategories } from '../../src/services/treasury/treasury-settings';
import { seedMailbox } from './mail';
import type { DemoPro } from './scenario';
import { seedShopping } from './shopping';

/**
 * Calendar of the agency and the categories of its events.
 * @param {Refs} refs References (filled).
 * @returns {Promise<void>}
 */
async function seedAgenda(refs: Refs): Promise<void> {
  refs.calendars.set('work', (await createCalendar({ label: 'Travail', color: '#228be6' })).id);
  refs.calendarCategories.set('meetings', await calendarCategory('Réunions', '#4c6ef5'));
  const clients = await calendarCategory('Clients', '#15aabf');
  refs.calendarCategories.set('clients', clients);
  refs.calendarCategories.set('appointments', await calendarCategory('Rendez-vous', '#12b886', clients));
  refs.calendarCategories.set('training', await calendarCategory('Formation', '#82c91e'));
  refs.calendarCategories.set('fairs', await calendarCategory('Salons', '#be4bdb'));
  refs.calendarCategories.set('admin', await calendarCategory('Administratif', '#fab005'));
  // On-call duty: a kind of its own (color, display).
  refs.scheduleKinds.set('on-call', (await saveScheduleType(null, { label: 'Astreinte', color: '#fd7e14', dayDisplay: 'SLOT_BORDER', dayBar: true, monthDisplay: 'BORDER' })).id);
  /**
   * Creates a category of routines.
   * @param {string} key Key in the story.
   * @param {string} label Label.
   * @param {string} color Color.
   * @param {string | null} [parentId] Parent. Optional. Default = top level.
   * @returns {Promise<string>} Category id.
   */
  const category = async (key: string, label: string, color: string, parentId: string | null = null): Promise<string> => {
    const { id } = await createRoutineCategory({ label, color, parentId });
    refs.routineCategories.set(key, id);
    return id;
  };
  const office = await category('office', 'Bureau', '#228be6');
  await category('paperwork', 'Administratif', '#fab005', office);
  await category('tidying', 'Rangement', '#12b886', office);
  await category('health', 'Santé', '#fa5252');
  await category('learning', 'Apprentissage', '#7950f2');
}

/**
 * Views of the task table (home page and the Fournil), columns of new views, notifications.
 * @param {Refs} refs References.
 * @param {string} workspaceId Workspace.
 * @returns {Promise<void>}
 */
async function seedSettings(refs: Refs, workspaceId: string): Promise<void> {
  await setTableColumnDefaults('tasks', {
    columnOrder: ['title', 'status', 'priority', 'assignees', 'deadline', 'project', 'effort', 'trackedTime', 'tags', 'type', 'startDate', 'endDate', 'parent', 'milestone', 'sprint', 'blockedBy', 'blocking', 'related', 'comments', 'createdAt', 'updatedAt'],
    hiddenColumns: ['blocking', 'related', 'milestone', 'createdAt', 'updatedAt', 'type'],
  });
  await setWorkspaceNotifications(workspaceId, ['MAILS']);
  /**
   * Condition of a filter of the views.
   * @param {string} id Id.
   * @param {string} field Column.
   * @param {string} operator Operator.
   * @param {string | string[] | null} [value] Value. Optional. Default = none.
   * @returns {object} Condition.
   */
  const condition = (id: string, field: string, operator: string, value: string | string[] | null = null) => ({ type: 'condition', id, field, operator, value });
  const filter = (...children: ReturnType<typeof condition>[]) => ({ ...emptyTableFilter(), children });
  const tasksView = { kind: 'TABLE' as const, tableKey: 'tasks' };
  await createView({ ...tasksView, label: 'Toutes les tâches', config: { filter: emptyTableFilter() } });
  if (refs.me) {
    await createView({
      ...tasksView,
      label: 'Mes tâches',
      config: { filter: filter(condition('mine', 'assignees', 'anyOf', [refs.me]), condition('open', 'closed', 'isFalse')), sorting: [{ id: 'deadline', desc: false }] },
    });
  }
  await createView({ ...tasksView, label: 'En retard', config: { filter: filter(condition('late', 'overdue', 'isTrue')), groupBy: 'project', hiddenColumns: ['tags', 'effort', 'trackedTime'] } });
  await createView({ ...tasksView, label: 'Par priorité', config: { filter: filter(condition('open', 'closed', 'isFalse')), groupBy: 'priority', options: { events: true, eventPeriod: 'next:30' } } });
  const fournil = idOf(refs.projects, 'fournil', 'projet');
  await createView({ ...tasksView, label: 'Tableau', projectId: fournil, config: { filter: emptyTableFilter(), groupBy: 'status' } });
  await createView({ ...tasksView, label: 'Sprint en cours', projectId: fournil, config: { filter: filter(condition('sprint', 'sprint', 'anyOf', ['current'])), groupBy: 'assignees' } });
}

/**
 * The professional workspace of the story (the current one, purged), through the services: people, clients, projects,
 * tasks, time, calendar, routines, alarms, treasury, accounting, dashboards, views, shopping, library, then the
 * archives and the past dates; its mailbox last (on GreenMail).
 * @param {DemoPro} pro Story of the workspace.
 * @param {object} context Context.
 * @param {string} context.workspaceId Workspace.
 * @param {{ id: string, username: string } | null} context.user App user.
 * @param {string} context.today Today.
 * @param {Date} context.now Now.
 * @returns {Promise<Refs>} Its references (its calendar is subscribed to by the personal workspace).
 */
export async function loadPro(pro: DemoPro, { workspaceId, user, today, now }: { workspaceId: string; user: { id: string; username: string } | null; today: string; now: Date }): Promise<Refs> {
  const refs = emptyRefs();
  await loadWorkspace(pro, refs, {
    user,
    today,
    now,
    beforeProjects: async () => {
      await loadClients(pro, refs);
      await seedAgenda(refs);
    },
  });
  // The library first: its invoice supports a line of a movement.
  const documents = await seedLibrary(refs);
  const settings = await loadTreasurySettings(pro);
  // The payments of the invoices and the refunds of the credit notes go to these categories.
  await setInvoiceCategories({ invoiceCategoryId: settings.category('Prestations', 'IN'), creditNoteCategoryId: settings.category('Remboursements clients', 'OUT') });
  await loadTreasury(pro, refs, settings, today, documents);
  await seedAccounting(pro, refs, settings, today);
  await seedDashboards(refs);
  await seedSettings(refs, workspaceId);
  await seedShopping(refs, today);
  await settleWorkspace(pro, refs, today);
  await seedMailbox(pro, refs, today);
  return refs;
}
