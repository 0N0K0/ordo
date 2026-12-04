import { addDays, chartConfigSchema, DAY_MS, dayIn, DEFAULT_RECURRENCE, emptyTableFilter, minutesToTime, parisInstant, parseDay, type AlarmInput, type CalendarEventInput, type Recurrence, type RoutineInput, twoDigits, weekdayOfDate, wholeDaysCase } from '@ordo/shared';
import type { z } from 'zod';
import { fakerFR as faker } from '@faker-js/faker';
import { Factory } from 'fishery';
import { prisma, unscopedPrisma } from '../../src/db';
import { BY_POSITION } from '../../src/services/core/ordering';
import { createCalendarEvent, type EventExceptionWritten } from '../../src/services/calendar/calendar-events';
import { createRoutine } from '../../src/services/routines/routines';
import { createAlarm } from '../../src/services/tasks/alarms';
import { createWorkspace } from '../../src/services/workspaces/workspaces';
import { parisToday } from '../../src/today';
import { hashPassword } from '../../src/auth/crypto';
import { randomUUID } from 'node:crypto';
import { createEntry as saveEntry } from '../../src/services/treasury/treasury';
import { createCategory as createTreasuryCategory } from '../../src/services/treasury/treasury-settings';
import { toJson } from '../../src/services/core/json';
import { createWorkSchedule } from '../../src/services/calendar/work-schedules';
import type { Alarm, CalendarEvent, Client, Contributor, Milestone, Prisma, Project, Routine, Task, TaskComment, TimeEntry, Workspace } from '../../src/generated/prisma/client';
import type { WorkspaceKind } from '../../src/generated/prisma/enums';

/** Shade 6 of the Mantine colors, as offered by the app's color pickers. */
export const COLORS = ['#228be6', '#15aabf', '#12b886', '#40c057', '#82c91e', '#fab005', '#fd7e14', '#fa5252', '#e64980', '#be4bdb', '#7950f2', '#4c6ef5'];

const PROJECT_KINDS = ['Site vitrine', 'Boutique en ligne', 'Application mobile', 'Intranet', 'Refonte', 'Audit SEO', 'Identité visuelle', 'Plateforme de réservation'];
/** Titles of sub-projects (phases of their parent). */
export const PHASES = ['Maquettes', 'Développement', 'Recette', 'Contenus', 'Référencement', 'Hébergement', 'Formation', 'Maintenance'];
const MILESTONES = ['Maquettes validées', 'Version bêta', 'Recette', 'Mise en production', 'Lancement', 'Livraison finale'];
const TASK_VERBS = ['Ajouter', 'Corriger', 'Mettre à jour', 'Rédiger', 'Préparer', 'Intégrer', 'Tester', 'Optimiser', 'Configurer', 'Documenter', 'Revoir', 'Valider'];
const TASK_OBJECTS = [
  'la page d’accueil',
  'le formulaire de contact',
  'l’export PDF',
  'les maquettes mobiles',
  'le tunnel de paiement',
  'la recherche',
  'les notifications',
  'l’authentification',
  'le tableau de bord',
  'la fiche client',
  'les traductions',
  'la facturation',
  'la sauvegarde',
  'l’API partenaires',
  'la charte graphique',
  'le cahier de recette',
  'le menu de navigation',
  'les emails transactionnels',
];

/**
 * Calendar date (midnight UTC) of the Paris day of a date, as stored in @db.Date columns.
 * @param {Date} date Any date.
 * @returns {Date} Date at midnight UTC.
 */
export function utcDay(date: Date): Date {
  return parseDay(dayIn(date));
}

/**
 * Whether a date falls on a Saturday or a Sunday in Paris.
 * @param {Date} date Date.
 * @returns {boolean} A weekend day.
 */
const onWeekend = (date: Date): boolean => weekdayOfDate(dayIn(date)) >= 6;

/**
 * Days counted from today, as the fixtures date things: `const day = relativeDay(today); day(-3)`.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {(offset: number) => string} Day `offset` days after today (before when negative), YYYY-MM-DD.
 */
export function relativeDay(today: string): (offset: number) => string {
  return (offset) => addDays(today, offset);
}

/**
 * Instant at a Paris hour of a day (every hour of Ordo is a Paris hour).
 * @param {string} day Day, YYYY-MM-DD.
 * @param {number} hour Hour, 0 to 23.
 * @param {number} [minute] Minute. Optional. Default = 0.
 * @returns {Date} Instant.
 */
export function parisAt(day: string, hour: number, minute = 0): Date {
  return parisInstant(day, `${twoDigits(hour)}:${twoDigits(minute)}`);
}

/**
 * Repetition from the default one with some changes.
 * @param {Partial<Recurrence>} changes Changes.
 * @returns {Recurrence} Repetition.
 */
// eslint-disable-next-line no-restricted-syntax -- rule itself.
export const rule = (changes: Partial<Recurrence>): Recurrence => ({ ...DEFAULT_RECURRENCE, ...changes });

/**
 * Chart configuration from the defaults.
 * @param {Partial<z.input<typeof chartConfigSchema>>} config Changes (defaults filled by the schema).
 * @returns {Prisma.InputJsonValue} Stored configuration.
 */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const chart = (config: Partial<z.input<typeof chartConfigSchema>>) => toJson(chartConfigSchema.parse({ filter: emptyTableFilter(), ...config }));

/**
 * Creates a movement; a split one has its categories on its lines only.
 * @param {Parameters<typeof saveEntry>[0]} input Movement.
 * @returns {ReturnType<typeof saveEntry>} Movement.
 */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const createEntry = (input: Parameters<typeof saveEntry>[0]) => saveEntry(input.lines?.length ? { ...input, categoryId: null } : input);

/** Fields of a movement the fixtures leave empty (no value date, client, counterparty, project, note, repetition, links). */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const EMPTY_ENTRY = {
  valueDate: null,
  clientId: null,
  counterpartyId: null,
  projectId: null,
  note: null,
  recurrence: null,
  allocations: [],
  linkedEntryIds: [],
  libraryDocumentIds: [],
  projectResourceIds: [],
};

/** Fields of a product or a shopping item the fixtures leave empty unless given. */
// eslint-disable-next-line no-restricted-syntax -- the helpers themselves.
export const EMPTY_ARTICLE = { url: null, note: null, quantity: null, unit: null, unitPrice: null };

/**
 * Optional value: present with the given probability.
 * @param {number} probability Probability (0 to 1).
 * @param {() => T} value Value builder.
 * @returns {T | null} Value or null.
 */
export function maybe<T>(probability: number, value: () => T): T | null {
  return faker.datatype.boolean(probability) ? value() : null;
}

/**
 * A few markdown paragraphs, sometimes with a task list.
 * @returns {string} Markdown.
 */
function markdown(): string {
  const parts = [faker.lorem.paragraph()];
  if (faker.datatype.boolean(0.4)) {
    parts.push(faker.helpers.multiple(() => `- [${faker.datatype.boolean() ? 'x' : ' '}] ${faker.lorem.sentence({ min: 3, max: 7 })}`, { count: { min: 2, max: 4 } }).join('\n'));
  }
  if (faker.datatype.boolean(0.3)) parts.push(faker.lorem.paragraph());
  return parts.join('\n\n');
}

export const clientFactory = Factory.define<Prisma.ClientUncheckedCreateInput, object, Client>(({ sequence, onCreate }) => {
  onCreate((data) => prisma.client.create({ data }));
  return {
    name: faker.company.name(),
    color: maybe(0.7, () => faker.helpers.arrayElement(COLORS)),
    position: sequence,
    favorite: faker.datatype.boolean(0.2),
  };
});

export const projectFactory = Factory.define<Prisma.ProjectUncheckedCreateInput, object, Project>(({ sequence, onCreate }) => {
  onCreate((data) => prisma.project.create({ data }));
  const start = faker.date.between({ from: faker.date.recent({ days: 120 }), to: faker.date.soon({ days: 30 }) });
  return {
    label: `${faker.helpers.arrayElement(PROJECT_KINDS)} ${faker.location.city()}`,
    description: maybe(0.6, () => faker.lorem.paragraph()),
    color: maybe(0.5, () => faker.helpers.arrayElement(COLORS)),
    startDate: maybe(0.7, () => utcDay(start)),
    endDate: maybe(0.6, () => utcDay(faker.date.soon({ days: 180, refDate: start }))),
    position: sequence,
    favorite: faker.datatype.boolean(0.15),
  };
});

export const contributorFactory = Factory.define<Prisma.ContributorUncheckedCreateInput, object, Contributor>(({ sequence, onCreate }) => {
  onCreate((data) => prisma.contributor.create({ data }));
  const firstName = faker.person.firstName();
  const lastName = faker.person.lastName();
  return {
    name: `${firstName} ${lastName}`,
    // Sequence suffix: handles are unique.
    handle: `${faker.helpers.slugify(firstName).toLowerCase()}-${sequence}`,
  };
});

export const milestoneFactory = Factory.define<Prisma.MilestoneUncheckedCreateInput, object, Milestone>(({ sequence, onCreate }) => {
  onCreate((data) => prisma.milestone.create({ data }));
  return {
    projectId: '',
    label: faker.helpers.arrayElement(MILESTONES),
    description: maybe(0.5, () => faker.lorem.sentence()),
    dueDate: maybe(0.8, () => utcDay(faker.date.soon({ days: 90 }))),
    position: sequence,
  };
});

export const taskFactory = Factory.define<Prisma.TaskUncheckedCreateInput, object, Task>(({ sequence, onCreate }) => {
  onCreate((data) => prisma.task.create({ data }));
  const start = maybe(0.6, () => faker.date.between({ from: faker.date.recent({ days: 30 }), to: faker.date.soon({ days: 30 }) }));
  const endDate = start ? maybe(0.8, () => utcDay(faker.date.soon({ days: 20, refDate: start }))) : maybe(0.3, () => utcDay(faker.date.soon({ days: 30 })));
  return {
    projectId: '',
    label: `${faker.helpers.arrayElement(TASK_VERBS)} ${faker.helpers.arrayElement(TASK_OBJECTS)}`,
    description: maybe(0.6, markdown),
    effort: maybe(0.7, () => faker.helpers.arrayElement([0.5, 1, 2, 3, 5, 8, 13])),
    startDate: start && utcDay(start),
    endDate,
    // "Date max": the end date or a few days of margin after it, sometimes a deadline without end date.
    deadline: endDate ? maybe(0.8, () => utcDay(faker.date.soon({ days: 5, refDate: endDate }))) : maybe(0.15, () => utcDay(faker.date.soon({ days: 45 }))),
    position: sequence,
  };
});

export const commentFactory = Factory.define<Prisma.TaskCommentUncheckedCreateInput, object, TaskComment>(({ onCreate }) => {
  onCreate((data) => prisma.taskComment.create({ data }));
  return { taskId: '', body: faker.lorem.sentences({ min: 1, max: 3 }), createdAt: faker.date.recent({ days: 20 }) };
});

const WORK_LOG = [
  'Réunion de suivi avec le client',
  'Développement de la fonctionnalité',
  'Corrections suite à la recette',
  'Intégration des maquettes',
  'Rédaction de la documentation',
  'Revue de code et mise en production',
  'Analyse du besoin',
  'Échanges par email et préparation du devis',
];
const WORK_DETAILS = [
  'Points ouverts notés pour la prochaine réunion.',
  'Reste à valider avec le client.',
  'Tests manuels sur mobile et ordinateur.',
  'Quelques ajustements de dernière minute.',
  'Bloqué un moment par un accès manquant.',
];

/**
 * Finished time entry on a working day of the last six weeks, between 8:00 and 18:00 (Paris time),
 * from 15 minutes to 3 h 30. Entries tracked with the timer sometimes include pauses.
 */
export const timeEntryFactory = Factory.define<Prisma.TimeEntryUncheckedCreateInput, object, TimeEntry>(({ onCreate }) => {
  onCreate((data) => prisma.timeEntry.create({ data }));
  let day = faker.date.recent({ days: 42 });
  // Working days only.
  while (onWeekend(day)) day = new Date(day.getTime() - DAY_MS);
  const startedAt = parisInstant(dayIn(day), `${twoDigits(faker.number.int({ min: 8, max: 16 }))}:${twoDigits(faker.helpers.arrayElement([0, 15, 30, 45]))}`);
  const duration = faker.number.int({ min: 1, max: 14 }) * 15 * 60;
  const pausedSeconds = faker.datatype.boolean(0.25) ? faker.number.int({ min: 2, max: 30 }) * 60 : 0;
  const lines = [faker.helpers.arrayElement(WORK_LOG)];
  if (faker.datatype.boolean(0.4)) lines.push(faker.helpers.arrayElement(WORK_DETAILS));
  return {
    projectId: '',
    description: maybe(0.85, () => lines.join('\n')),
    startedAt,
    endedAt: new Date(startedAt.getTime() + (duration + pausedSeconds) * 1000),
    pausedSeconds,
    duration,
  };
});

const EVENT_LABELS = [
  'Rendez-vous client',
  'Atelier de cadrage',
  'Démo du sprint',
  'Appel fournisseur',
  'Revue des maquettes',
  'Déjeuner d’affaires',
  'Point d’avancement',
  'Formation interne',
  'Entretien partenaire',
  'Rétrospective',
];
const PLACES = ['Bureau', 'Salle Ada', 'Salle Turing', 'Chez le client', 'Café du coin', 'Visio'];



/**
 * One-off event on a working day from three weeks ago to five weeks ahead, between 8:00 and 18:00, lasting
 * 30 minutes to 3 hours; sometimes with a place, a video link and reminders; created by the service
 * (`createCalendarEvent`: its checks, its calendar, the first one of the workspace when none is given). A series takes
 * its exceptions written from its list (`written`, transient), as the panel saves them.
 */
export const calendarEventFactory = Factory.define<CalendarEventInput, { written?: readonly EventExceptionWritten[] }, CalendarEvent>(({ onCreate, transientParams }) => {
  onCreate((input) => createCalendarEvent(input, transientParams.written ?? []));
  let day = faker.date.between({ from: new Date(Date.now() - 21 * DAY_MS), to: new Date(Date.now() + 35 * DAY_MS) });
  while (onWeekend(day)) day = new Date(day.getTime() + DAY_MS);
  const start = faker.number.int({ min: 16, max: 34 }) * 30;
  const end = Math.min(start + faker.helpers.arrayElement([30, 60, 60, 90, 120, 180]), 20 * 60);
  const date = dayIn(day);
  const place = faker.helpers.arrayElement(PLACES);
  return {
    label: faker.helpers.arrayElement(EVENT_LABELS),
    description: maybe(0.4, () => faker.lorem.sentences({ min: 1, max: 2 })),
    location: maybe(0.7, () => (place === 'Chez le client' ? faker.location.streetAddress({ useFullAddress: true }) : place)),
    links: place === 'Visio' || faker.datatype.boolean(0.2) ? [{ url: `https://meet.example.com/${faker.string.alphanumeric(10).toLowerCase()}`, label: 'Visio' }] : [],
    allDay: false,
    startDate: date,
    startTime: minutesToTime(start),
    endDate: date,
    endTime: minutesToTime(end),
    recurrence: null,
    reminders: faker.helpers.arrayElement([[], [15], [10], [30, 1440]]).map((before) => ({ before })),
    projectId: null,
    calendarId: null,
    contributorIds: [],
    categoryIds: [],
    taskIds: [],
  };
});

/**
 * Routine created by the service (`createRoutine`: its checks, its inheritance, its exceptions): every day from today,
 * without times of the day, unless given.
 */
export const routineFactory = Factory.define<RoutineInput, object, Routine>(({ sequence, onCreate }) => {
  onCreate((input) => createRoutine(input));
  return {
    label: `Routine ${sequence}`,
    description: null,
    categoryIds: [],
    parentId: null,
    startDate: parisToday(),
    recurrence: rule({ frequency: 'DAILY' }),
    projectId: null,
    assigneeIds: [],
    requiredIds: [],
    relatedIds: [],
    links: [],
    deadTimes: [],
  };
});

/**
 * Account of the app, the one that administers it (made by `npm run user:create`), read only: never changed by the
 * fixtures; null when there is none.
 * @returns {Promise<{ id: string, username: string } | null>} Account.
 */
export const firstAccount = () => unscopedPrisma.user.findFirst({ orderBy: { createdAt: 'asc' }, select: { id: true, username: true } });

/**
 * Account of the app (`firstAccount`), or, on a database without any (the CI), one created once.
 * @returns {Promise<{ id: string, username: string }>} Account.
 */
export async function appAccount(): Promise<{ id: string; username: string }> {
  return (
    (await firstAccount()) ??
    unscopedPrisma.user.create({ data: { username: 'atelier', email: 'contact@atelier-demo.fr', passwordHash: await hashPassword(randomUUID()) }, select: { id: true, username: true } })
  );
}

/** Alarm created by the service (`createAlarm`): a reminder once, today at 09:00, unless given. */
export const alarmFactory = Factory.define<AlarmInput, object, Alarm>(({ sequence, onCreate }) => {
  onCreate((input) => createAlarm(input));
  return {
    label: `Alarme ${sequence}`,
    note: null,
    type: 'REMINDER',
    startDate: parisToday(),
    time: '09:00',
    frequency: 'ONCE',
    interval: 1,
    weekdays: [],
    endDate: null,
    minutes: null,
    projectId: null,
    taskId: null,
    enabled: true,
  };
});

/**
 * First workspace of a kind (in the order of the switcher), created by the service when there is none: the workspaces
 * the fixtures fill, for the seed and the integration tests alike.
 * @param {WorkspaceKind} kind Kind.
 * @param {string} label Label of the one created.
 * @returns {Promise<Workspace>} Workspace.
 */
export const workspaceOf = async (kind: WorkspaceKind, label: string): Promise<Workspace> =>
  (await unscopedPrisma.workspace.findFirst({ where: { kind }, orderBy: BY_POSITION })) ?? (await createWorkspace({ label, kind }));

/** Direction of a treasury category. */
type Direction = 'IN' | 'OUT';

/**
 * Maker of treasury categories (with sub-categories), and their ids by direction and label (« OUT:Repas »).
 * @returns {{ ids: Map<string, string>, category: Function }} Ids, and `category(label, direction, parent?)` that creates one.
 */
export function treasuryCategoryMaker() {
  const ids = new Map<string, string>();
  /**
   * Creates a treasury category, under a parent of the same direction already made.
   * @param {string} label Label.
   * @param {Direction} direction Direction.
   * @param {string} [parent] Label of the parent. Optional. Default = top level.
   * @returns {Promise<void>}
   */
  const category = async (label: string, direction: Direction, parent?: string): Promise<void> => {
    ids.set(`${direction}:${label}`, (await createTreasuryCategory({ label, direction, parentId: parent ? (ids.get(`${direction}:${parent}`) ?? null) : null })).id);
  };
  return { ids, category };
}

/**
 * The treasury categories of the workspace, found by label.
 * @returns {Promise<(label: string, direction?: Direction) => string | null>} Id of a category by its label and direction (default: OUT).
 */
export async function treasuryCategoryIds(): Promise<(label: string, direction?: Direction) => string | null> {
  // eslint-disable-next-line no-restricted-syntax -- the helper itself.
  const categories = await prisma.treasuryCategory.findMany({ select: { id: true, label: true, direction: true } });
  return (label, direction = 'OUT') => categories.find((item) => item.label === label && item.direction === direction)?.id ?? null;
}

/**
 * Creates an agenda category.
 * @param {string} label Label.
 * @param {string} color Color.
 * @param {string | null} parentId Parent. Optional. Default = top level.
 * @param {number} [position] Position among its siblings. Optional. Default = 0.
 * @returns {Promise<string>} Category id.
 */
export const calendarCategory = async (label: string, color: string, parentId: string | null = null, position = 0): Promise<string> =>
  // eslint-disable-next-line no-restricted-syntax -- the helper itself.
  (await prisma.calendarCategory.create({ data: { label, color, parentId, position } })).id;

/**
 * Root project of a client (the first one).
 * @param {readonly Project[]} projects Projects.
 * @param {string} clientId Client.
 * @param {boolean} [activeOnly] Archived ones left out. Optional. Default = false.
 * @returns {Project | null} Project.
 */
export const clientRootProject = (projects: readonly Project[], clientId: string, activeOnly = false): Project | null =>
  // eslint-disable-next-line no-restricted-syntax -- the helper itself.
  projects.find((project) => project.clientId === clientId && project.parentId === null && !(activeOnly && project.archivedAt)) ?? null;

/**
 * Period of a context of the treasury: a whole-day éphéméride of its kind, every day from the first to the
 * last.
 * @param {string} contextId Context.
 * @param {string} startDate First day.
 * @param {string} endDate Last day.
 * @param {string} label Label of the éphéméride.
 * @returns {Promise<void>}
 */
export async function contextPeriod(contextId: string, startDate: string, endDate: string, label: string): Promise<void> {
  const { scheduleTypeId } = await prisma.treasuryContext.findUniqueOrThrow({ where: { id: contextId }, select: { scheduleTypeId: true } });
  await createWorkSchedule({ label, startDate, endDate, cases: [wholeDaysCase()], exceptions: [], typeId: scheduleTypeId, ephemeris: true });
}
