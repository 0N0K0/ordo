import { addDays, directionOf, isInvoice, lineageOf, occurrenceDates, parisInstant, type Recurrence, sharePeople, sumOf, timeToMinutes, weekdayOfDate } from '@ordo/shared';
import { ME, type DemoEntry, type DemoPro, type DemoProject, type DemoRoutine, type DemoTask, type DemoWorkspace } from './scenario';
import { proScenario } from './scenario-pro';
import { persoScenario } from './scenario-perso';

// Coherence of the demo story, checked on its data alone (no database): what the seed loads makes sense together.

/** The whole story: the professional and the personal workspaces. */
export interface DemoScenario {
  pro: DemoPro;
  perso: DemoWorkspace;
}

/**
 * The demo story, dated from today: the household is paid by the agency on the days the agency pays.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {DemoScenario} Both workspaces.
 */
export function demoScenario(today: string): DemoScenario {
  const pro = proScenario(today);
  const pay = pro.entries.find((entry) => entry.label === 'Rémunération de la gérante');
  return { pro, perso: persoScenario(today, { start: pay?.date ?? today }) };
}

/** Earliest instant a time of the day may be planned at (an alarm, a reminder): nobody is woken up by the demo. */
const EARLIEST = '07:00';
/** Latest one. */
const LATEST = '21:30';

/**
 * Whether a rule has an occurrence on a day.
 * @param {Recurrence} repetition Rule.
 * @param {string} start Its first day.
 * @param {string} day Day.
 * @returns {boolean} An occurrence of the rule.
 */
const occursOn = (repetition: Recurrence, start: string, day: string): boolean => occurrenceDates(repetition, start, day, day).includes(day);

/**
 * Whether a day lies in a period (bounds optional, included).
 * @param {string} day Day.
 * @param {string} [from] First day. Optional.
 * @param {string} [to] Last day. Optional.
 * @returns {boolean} In it.
 */
const within = (day: string, from?: string, to?: string): boolean => (!from || from <= day) && (!to || day <= to);

/**
 * Problems of one workspace of the story: references to what it does not hold (another workspace's included), tasks
 * out of their projects, dates that do not fit, exceptions out of their rules, invoices without the client of their
 * project, time spent before its project began, moments out of their schedules, alarms at odd hours…
 * @param {DemoWorkspace & Partial<DemoPro>} space Workspace.
 * @param {string} today Today, YYYY-MM-DD.
 * @param {Date} now Now.
 * @returns {string[]} Problems, empty when coherent.
 */
export function scenarioIssues(space: DemoWorkspace & Partial<DemoPro>, today: string, now: Date): string[] {
  const issues: string[] = [];
  /**
   * Notes a problem when a condition fails.
   * @param {boolean} ok Condition.
   * @param {string} message Problem.
   * @returns {void}
   */
  const expect = (ok: boolean, message: string): void => {
    if (!ok) issues.push(message);
  };
  /**
   * Items by their key, a key twice noted.
   * @param {readonly T[]} items Items.
   * @param {string} what What they are, in the message.
   * @returns {Map<string, T>} Items by key.
   */
  const keyed = <T extends { key: string }>(items: readonly T[], what: string) => {
    const map = new Map(items.map((item) => [item.key, item]));
    expect(map.size === items.length, `${what} : clés en double.`);
    return map;
  };
  const people = new Set([ME, ...space.people.map((person) => person.key)]);
  const relations = new Set(space.relations.map((relation) => relation.key));
  const places = new Set(space.places.map((place) => place.key));
  const contexts = keyed(space.contexts, 'Contextes');
  const projects = keyed(space.projects, 'Projets');
  const clients = keyed(space.clients ?? [], 'Clients');
  const milestones = keyed(space.milestones, 'Jalons');
  const sprints = keyed(space.sprints, 'Sprints');
  const tasks = keyed(space.tasks, 'Tâches');
  const events = keyed(space.events, 'Évènements');
  const routines = keyed(space.routines, 'Routines');
  const schedules = keyed(space.schedules, 'Créneaux');
  const documents = keyed(space.documents ?? [], 'Documents');
  const statuses = new Map(space.labels.statuses.map((status) => [status.label, status.category]));
  const labelled = (list: readonly { label: string }[]) => new Set(list.map((item) => item.label));
  const [priorities, types, tags, projectStatuses, projectCategories] = [space.labels.priorities, space.labels.types, space.labels.tags, space.labels.projectStatuses, space.labels.projectCategories].map(labelled);

  // Projects as a tree (keys as ids): a project and its parents up to its root.
  const tree = new Map(space.projects.map((project) => [project.key, { ...project, id: project.key, parentId: project.parent ?? null }]));
  const lineage = (key: string): DemoProject[] => lineageOf(tree, key);
  const rootOf = (key: string) => lineage(key).at(-1)?.key ?? key;
  const clientOf = (key: string) => lineage(key).at(-1)?.client;
  const contributorsOf = (key: string) => new Set([ME, ...lineage(key).flatMap((project) => project.contributors ?? [])]);
  // Archived itself, with an archived parent, or of an archived client: read only.
  const archived = (key: string) => lineage(key).some((project) => project.archivedOn) || Boolean(clients.get(clientOf(key) ?? '')?.archivedOn);
  const closed = (task: DemoTask) => ['DONE', 'CANCELLED'].includes(statuses.get(task.status) ?? '');
  const sameTree = (a: string, b: string) => rootOf(a) === rootOf(b);

  // --- Projects --------------------------------------------------------------------------------------------
  for (const project of space.projects) {
    const parent = project.parent ? projects.get(project.parent) : undefined;
    expect(!project.parent || Boolean(parent), `Projet « ${project.label} » : parent inconnu.`);
    expect(!project.client || clients.has(project.client), `Projet « ${project.label} » : client inconnu.`);
    expect(!(project.parent && project.client), `Sous-projet « ${project.label} » : son client est celui de sa racine.`);
    expect(!project.status || projectStatuses.has(project.status), `Projet « ${project.label} » : statut inconnu.`);
    expect((project.categories ?? []).every((category) => projectCategories.has(category)), `Projet « ${project.label} » : catégorie inconnue.`);
    expect((project.contributors ?? []).every((person) => people.has(person) && person !== ME), `Projet « ${project.label} » : contributeur inconnu.`);
    expect(!project.start || !project.end || project.start <= project.end, `Projet « ${project.label} » : fin avant son début.`);
    if (parent) expect(within(project.start ?? parent.start ?? '', parent.start) && (!parent.end || (project.end ?? '') <= parent.end), `Sous-projet « ${project.label} » : hors des dates de son parent.`);
  }
  for (const milestone of space.milestones) {
    const project = projects.get(milestone.project);
    expect(Boolean(project) && within(milestone.due, project?.start, project?.end), `Jalon « ${milestone.label} » : hors des dates de son projet.`);
  }
  for (const sprint of space.sprints) {
    const project = projects.get(sprint.project);
    expect(Boolean(project) && !project?.parent, `Sprint « ${sprint.label} » : d’un projet racine.`);
    expect(sprint.start <= sprint.end && within(sprint.start, project?.start, project?.end) && within(sprint.end, project?.start, project?.end), `Sprint « ${sprint.label} » : hors des dates de son projet.`);
  }

  // --- Tasks -----------------------------------------------------------------------------------------------
  const seen = new Set<string>();
  for (const task of space.tasks) {
    const what = `Tâche « ${task.label} »`;
    const project = projects.get(task.project);
    expect(Boolean(project), `${what} : projet inconnu.`);
    expect(statuses.has(task.status), `${what} : statut inconnu.`);
    expect(!task.priority || priorities.has(task.priority), `${what} : priorité inconnue.`);
    expect(!task.type || types.has(task.type), `${what} : type inconnu.`);
    expect((task.tags ?? []).every((tag) => tags.has(tag)), `${what} : étiquette inconnue.`);
    const allowed = contributorsOf(task.project);
    expect((task.assignees ?? []).every((person) => allowed.has(person)), `${what} : assignée hors des contributeurs de son projet.`);
    expect(!task.parent || tasks.get(task.parent)?.project === task.project, `${what} : sa parente est d’un autre projet.`);
    expect(closed(task) === Boolean(task.closedOn), `${what} : fermée sans date de fermeture, ou l’inverse.`);
    if (task.closedOn) expect(task.closedOn <= today && within(task.closedOn, project?.start), `${what} : fermée hors de son projet ou dans le futur.`);
    expect(!archived(task.project) || closed(task), `${what} : ouverte dans un projet ou un client archivé.`);
    expect(!task.archived || closed(task), `${what} : archivée sans être fermée.`);
    for (const day of [task.start, task.end, task.deadline]) if (day) expect(within(day, project?.start, project?.end), `${what} : dates hors de son projet.`);
    expect(!task.start || !task.end || task.start <= task.end, `${what} : fin avant son début.`);
    expect(!task.milestone || milestones.get(task.milestone)?.project === rootOf(task.project), `${what} : jalon d’un autre projet.`);
    const planned = (task.sprints ?? []).map((key) => sprints.get(key));
    expect(planned.every((sprint) => sprint?.project === rootOf(task.project)), `${what} : sprint d’un autre projet.`);
    if (planned.length && planned.every((sprint) => sprint && sprint.end < today)) {
      expect(planned.some((sprint) => sprint && task.closedOn && within(task.closedOn, sprint.start, sprint.end)), `${what} : planifiée dans des sprints finis sans y avoir été fermée.`);
    }
    // A task depends only on tasks listed before it: no cycle.
    expect((task.blockedBy ?? []).every((key) => seen.has(key) && sameTree(tasks.get(key)!.project, task.project)), `${what} : dépend d’une tâche inconnue, plus loin dans la liste ou d’un autre projet.`);
    for (const comment of task.comments ?? []) expect(comment.on <= today && within(comment.on, project?.start) && (!task.closedOn || comment.on <= task.closedOn), `${what} : commentaire hors de sa vie.`);
    seen.add(task.key);
  }

  /**
   * Whether a moment falls in the ranges of a schedule on a day: none on its days off, those of a day with other
   * hours, else those of its cases on that weekday.
   * @param {string} scheduleKey Schedule.
   * @param {string} day Day.
   * @param {{ from: string, to: string }} moment Moment.
   * @returns {boolean} In a range.
   */
  const inSchedule = (scheduleKey: string, day: string, moment: { from: string; to: string }): boolean => {
    const schedule = schedules.get(scheduleKey);
    if (!schedule || schedule.off?.some((period) => within(day, period.from, period.to))) return false;
    const changed = schedule.changed?.find((item) => item.day === day);
    const ranges = changed ? changed.ranges : schedule.cases.filter((item) => item.weekdays.includes(weekdayOfDate(day))).flatMap((item) => item.ranges);
    return ranges.some(([from, to]) => from <= moment.from && moment.to <= to);
  };
  /**
   * Rules and moments of a routine: its cases, else its rule with its moments; those of its parent when it takes its « quand ».
   * @param {DemoRoutine} routine Routine.
   * @returns {{ rule: Recurrence, moments: { from: string, to: string, optional?: boolean }[] }[]} Cases.
   */
  const casesOf = (routine: DemoRoutine): { rule: Recurrence; moments: { from: string; to: string; optional?: boolean }[] }[] => {
    const timing = routine.inheritsTiming && routine.parent ? (routines.get(routine.parent) ?? routine) : routine;
    return timing.cases ?? [{ rule: timing.rule, moments: timing.moments ?? [] }];
  };
  /**
   * Moments of a routine on a day it takes place (none: no occurrence that day).
   * @param {DemoRoutine} routine Routine.
   * @param {string} day Day.
   * @returns {{ from: string, to: string }[]} Moments.
   */
  const momentsOn = (routine: DemoRoutine, day: string) => {
    const timing = routine.inheritsTiming && routine.parent ? (routines.get(routine.parent) ?? routine) : routine;
    if (day < timing.start || timing.skipped?.includes(day)) return [];
    return casesOf(routine).flatMap((item) => (occursOn(item.rule, timing.start, day) ? item.moments : []));
  };

  // --- Time spent ------------------------------------------------------------------------------------------
  const spans: { day: string; from: number; to: number; what: string }[] = [];
  for (const time of space.times) {
    const what = `Temps du ${time.day} à ${time.at} (« ${time.description} »)`;
    const project = time.project ? projects.get(time.project) : undefined;
    expect(Boolean(time.project || time.routine || time.event), `${what} : ni projet, ni routine, ni évènement.`);
    if (time.project) {
      expect(Boolean(project?.start) && project!.start! <= time.day, `${what} : avant le début de son projet.`);
      expect(!archived(time.project) || (project?.end ?? '') >= time.day, `${what} : sur un projet archivé.`);
    }
    const start = timeToMinutes(time.at);
    const end = new Date(parisInstant(time.day, time.at).getTime() + time.minutes * 60_000);
    expect(end.getTime() <= now.getTime() && time.minutes >= 1 && time.minutes <= 24 * 60, `${what} : pas encore fini, ou de moins d’une minute ou plus de 24 heures.`);
    for (const key of time.tasks ?? []) {
      const task = tasks.get(key);
      expect(Boolean(task) && task!.project === time.project, `${what} : tâche d’un autre projet.`);
      expect(Boolean(task) && within(time.day, task?.start, task?.closedOn), `${what} : tâche pas commencée ou déjà fermée.`);
    }
    if (time.event) {
      const event = events.get(time.event.key);
      expect(event?.project === time.project, `${what} : évènement d’un autre projet.`);
      expect(Boolean(event?.rule) && occursOn(event!.rule!, event!.start, time.event.occurrence) && !event!.skipped?.includes(time.event.occurrence), `${what} : pas une occurrence de son évènement.`);
    }
    if (time.routine) {
      const routine = routines.get(time.routine);
      expect(Boolean(routine) && routine!.project === time.project && !routine!.archivedOn, `${what} : routine inconnue, archivée ou d’un autre projet.`);
      const moments = routine ? momentsOn(routine, time.day) : [];
      // Within a moment of that day, done by its end: the routine is ticked when the time ends (never before).
      expect(moments.some((moment) => timeToMinutes(moment.from) <= start && start + time.minutes <= timeToMinutes(moment.to)), `${what} : hors des moments de sa routine ce jour-là.`);
      expect(!space.routines.some((item) => item.parent === time.routine), `${what} : sur une routine parente, jamais cochée.`);
      expect(!routine?.archivedOn || time.day < routine.archivedOn, `${what} : après l’archivage de sa routine.`);
    }
    spans.push({ day: time.day, from: start, to: start + time.minutes, what });
  }
  // Never two times over each other.
  spans.sort((a, b) => a.day.localeCompare(b.day) || a.from - b.from);
  for (const [index, span] of spans.entries()) {
    const previous = spans[index - 1];
    expect(!previous || previous.day !== span.day || previous.to <= span.from, `${span.what} : chevauche un autre temps.`);
  }

  // --- Calendar --------------------------------------------------------------------------------------------
  for (const event of space.events) {
    const what = `Évènement « ${event.label} »`;
    expect(!event.end || event.start <= event.end, `${what} : fin avant son début.`);
    expect(!event.from === !event.to && (!event.from || !event.to || event.from < event.to), `${what} : horaires incohérents.`);
    expect(!event.place || places.has(event.place), `${what} : lieu inconnu.`);
    expect((event.relations ?? []).every((key) => relations.has(key)), `${what} : relation inconnue.`);
    if (event.project) {
      expect(projects.has(event.project), `${what} : projet inconnu.`);
      const allowed = contributorsOf(event.project);
      expect((event.contributors ?? []).every((person) => allowed.has(person)), `${what} : contributeur hors de son projet.`);
      expect((event.tasks ?? []).every((key) => tasks.has(key) && lineage(tasks.get(key)!.project).some((item) => item.key === event.project)), `${what} : tâche hors de son projet et de ses sous-projets.`);
    } else {
      expect((event.contributors ?? []).every((person) => people.has(person)), `${what} : contributeur inconnu.`);
      expect((event.tasks ?? []).every((key) => tasks.has(key)), `${what} : tâche inconnue.`);
    }
    // A task is about an event of one of its assignees (or either side has nobody).
    expect((event.tasks ?? []).every((key) => sharePeople(tasks.get(key)?.assignees ?? [], event.contributors ?? [])), `${what} : sans contributeur en commun avec une de ses tâches.`);
    const days = [...(event.skipped ?? []), ...(event.moved ? [event.moved.occurrence] : [])];
    expect(days.every((day) => Boolean(event.rule) && occursOn(event.rule!, event.start, day)), `${what} : exception hors des jours de sa règle.`);
    expect(new Set(days).size === days.length, `${what} : deux exceptions le même jour.`);
    expect(!event.postponedTo || (!event.rule && event.postponedTo > event.start), `${what} : report d’un évènement répété ou vers le passé.`);
  }
  for (const schedule of space.schedules) {
    expect(schedule.cases.every((item) => item.weekdays.length > 0 && item.ranges.every(([from, to]) => from < to)), `Créneau « ${schedule.label} » : cas sans jour ou plage à l’envers.`);
  }

  // --- Routines --------------------------------------------------------------------------------------------
  for (const routine of space.routines) {
    const what = `Routine « ${routine.label} »`;
    const parent = routine.parent ? routines.get(routine.parent) : undefined;
    expect(!routine.parent || Boolean(parent), `${what} : parente inconnue.`);
    expect(!routine.inheritsTiming || (Boolean(parent) && !routine.moments && !routine.cases), `${what} : hérite du « quand » de sa parente et en a un à elle.`);
    expect(
      (routine.requires ?? []).every((key) => {
        const required = routines.get(key);
        return Boolean(required) && (routine.project && required!.project ? rootOf(routine.project) === rootOf(required!.project) : !routine.project && !required!.project);
      }),
      `${what} : dépend d’une routine inconnue ou d’une autre arborescence de projets.`,
    );
    expect(!routine.reminders?.some((reminder) => reminder.before !== undefined) || casesOf(routine).some((item) => item.moments.length > 0), `${what} : rappel avant ses moments sans moment.`);
    expect(!routine.archivedOn || routine.archivedOn <= today, `${what} : archivée dans le futur.`);
    expect(!routine.place || places.has(routine.place), `${what} : lieu inconnu.`);
    const allowed = routine.project ? contributorsOf(routine.project) : people;
    expect(!routine.project || projects.has(routine.project), `${what} : projet inconnu.`);
    expect((routine.assignees ?? []).every((person) => allowed.has(person)), `${what} : assignée hors des contributeurs de son projet.`);
    const cases = casesOf(routine);
    expect(cases.every((item) => item.moments.every((moment) => moment.from < moment.to) && (!item.moments.length || item.moments.some((moment) => !moment.optional))), `${what} : moment à l’envers ou tous facultatifs.`);
    expect(
      (routine.skipped ?? []).every((day) => cases.some((item) => occursOn(item.rule, routine.start, day))),
      `${what} : occurrence supprimée hors des jours de sa règle.`,
    );
    if (routine.within) {
      // Each moment falls in the schedule on every day of the last and next weeks it takes place.
      const days = cases.flatMap((item) => occurrenceDates(item.rule, routine.start, addDays(today, -21), addDays(today, 62)).filter((day) => !routine.skipped?.includes(day)).map((day) => ({ day, moments: item.moments })));
      expect(
        schedules.has(routine.within) && days.every(({ day, moments }) => moments.every((moment) => inSchedule(routine.within!, day, moment))),
        `${what} : moment hors du créneau « ${schedules.get(routine.within)?.label ?? routine.within} ».`,
      );
    }
  }

  // --- Alarms ----------------------------------------------------------------------------------------------
  for (const alarm of space.alarms) {
    const what = `Alarme « ${alarm.label} »`;
    const tracking = alarm.type === 'TRACKING_DURATION';
    expect(tracking ? Boolean(alarm.minutes) && !alarm.start && !alarm.rule : Boolean(alarm.start && alarm.time), `${what} : sans jour et heure, ou durée d’un chrono sans durée.`);
    expect(!alarm.time || (EARLIEST <= alarm.time && alarm.time <= LATEST), `${what} : sonne à une heure sans raison (${alarm.time}).`);
    expect(tracking || Boolean(alarm.rule) || (alarm.start ?? '') >= today, `${what} : une fois, dans le passé.`);
    expect(!alarm.rule || alarm.rule.frequency !== 'WEEKLY' || !alarm.rule.weekdays.length || alarm.rule.weekdays.includes(weekdayOfDate(alarm.start ?? today)), `${what} : hebdomadaire, son premier jour hors de ses jours.`);
    if (alarm.task) {
      const task = tasks.get(alarm.task);
      expect(Boolean(task) && !closed(task!) && task!.project === alarm.project, `${what} : tâche fermée ou d’un autre projet.`);
      expect(Boolean(alarm.rule) || !task?.deadline || (alarm.start ?? '') <= task.deadline, `${what} : sonne après l’échéance de sa tâche.`);
    }
  }

  // --- Treasury ----------------------------------------------------------------------------------------------
  const entries = new Map<string, DemoEntry>();
  const accounts = new Map(space.treasury.accounts.map((account) => [account.key, account]));
  const methods = new Map(space.treasury.methods.map((method) => [method.label, method]));
  const categories = new Set(space.treasury.categories.map((category) => `${category.direction}:${category.label}`));
  expect(space.treasury.categories.every((category) => !category.parent || categories.has(`${category.direction}:${category.parent}`)), 'Catégories de trésorerie : parent inconnu ou d’un autre sens.');
  for (const entry of space.entries) {
    const what = `Mouvement « ${entry.label} » du ${entry.date}`;
    const incoming = entry.amount > 0;
    const account = accounts.get(entry.account);
    expect(entry.amount !== 0 && Boolean(account) && account!.openedOn <= entry.date, `${what} : nul, d’un compte inconnu ou avant son ouverture.`);
    expect(categories.has(`${directionOf(entry.amount)}:${entry.category}`), `${what} : catégorie inconnue ou de l’autre sens.`);
    const method = entry.method ? methods.get(entry.method) : undefined;
    expect(!entry.method || (Boolean(method) && (incoming ? method!.incoming : method!.outgoing)), `${what} : moyen de paiement inconnu ou de l’autre sens.`);
    expect(!entry.counterparty || (space.treasury.counterparties.includes(entry.counterparty) && !entry.client), `${what} : tiers inconnu, ou client et tiers à la fois.`);
    expect(!entry.monthly || entry.status === 'FORECAST', `${what} : seul un mouvement prévu se répète.`);
    expect(entry.status === 'FORECAST' || entry.date <= today, `${what} : réel dans le futur.`);
    expect(entry.status === 'ACTUAL' || Boolean(entry.monthly) || entry.date > today, `${what} : prévu dans le passé.`);
    expect(!entry.client || clients.has(entry.client), `${what} : client inconnu.`);
    expect(!entry.project || (projects.has(entry.project) && (!entry.client || clientOf(entry.project) === entry.client)), `${what} : projet inconnu ou d’un autre client.`);
    const linked = entry.linkedTo ? entries.get(entry.linkedTo) : undefined;
    expect(!entry.linkedTo || (Boolean(linked) && !linked!.lines?.length), `${what} : lié à un mouvement inconnu, plus loin dans la liste ou décomposé.`);
    const lines = entry.lines ?? [];
    expect(!lines.length || (!entry.project && !entry.linkedTo), `${what} : décomposé, avec un projet ou un lien hors de ses lignes.`);
    expect(
      lines.every(
        (line) =>
          line.value !== 0 &&
          !(line.member && line.relation) &&
          (!line.loan || Boolean(line.relation)) &&
          (!line.member || people.has(line.member)) &&
          (!line.relation || relations.has(line.relation)) &&
          (!line.context || contexts.has(line.context)),
      ),
      `${what} : ligne nulle, d’un membre et d’une relation, prêt sans relation, ou bénéficiaire ou contexte inconnu.`,
    );
    // Its lines share it all: no part of it left without its category.
    const shared = sumOf(lines, (line) => (line.percent ? (entry.amount * line.value) / 100 : line.value));
    expect(!lines.length || (lines.every((line) => line.percent || Math.sign(line.value) === Math.sign(entry.amount)) && Math.abs(shared - entry.amount) < 0.005), `${what} : ses lignes ne le répartissent pas en entier.`);
    if (entry.key) entries.set(entry.key, entry);
  }
  for (const budget of space.budgets) {
    expect((!budget.member || people.has(budget.member)) && (!budget.relation || relations.has(budget.relation)) && (!budget.context || contexts.has(budget.context)), `Budget « ${budget.category} » : bénéficiaire ou contexte inconnu.`);
    expect(categories.has(`${budget.direction ?? 'OUT'}:${budget.category}`) && budget.amount > 0, `Budget « ${budget.category} » : catégorie inconnue ou montant nul.`);
  }

  // --- Accounting ------------------------------------------------------------------------------------------
  for (const document of space.documents ?? []) {
    const what = `Document « ${document.label} »`;
    const client = clients.get(document.client);
    expect(Boolean(client) && clientOf(document.project) === document.client, `${what} : son projet n’est pas de son client.`);
    expect(!client?.archivedOn || document.date < client.archivedOn, `${what} : client archivé à sa date.`);
    expect(document.date <= today, `${what} : daté dans le futur.`);
    // `finalizeDocument`: a company client's SIREN or SIRET is printed on every final document.
    expect(document.draft || client?.kind !== 'COMPANY' || Boolean(client.sirenStem), `${what} : client société sans SIREN ni SIRET.`);
    const source = document.from ? documents.get(document.from) : undefined;
    expect(!document.from || (Boolean(source) && source!.client === document.client && source!.date <= document.date && !source!.draft), `${what} : fait d’un document inconnu, brouillon, d’un autre client ou plus récent.`);
    const invoice = isInvoice(document.type);
    expect(
      !source || (source.type === 'QUOTE' ? invoice : isInvoice(source.type) && document.type === 'CREDIT_NOTE'),
      `${what} : ne peut pas être fait de ce document.`,
    );
    expect(document.from ? document.type !== 'QUOTE' : ['QUOTE', 'INVOICE'].includes(document.type), `${what} : un acompte ou un avoir se fait d’un autre document.`);
    expect(document.type !== 'DEPOSIT_INVOICE' || (document.depositPercent ?? 0) > 0, `${what} : acompte sans pourcentage.`);
    expect(!document.depositPercent || document.depositPercent <= 100, `${what} : acompte au-delà de 100 %.`);
    expect(!document.depositAmount || document.type === 'QUOTE', `${what} : acompte en montant hors d’un devis.`);
    expect(!document.discountPercent || (document.discountPercent > 0 && document.discountPercent < 100), `${what} : remise hors de 0 à 100 %.`);
    expect(!document.dueDate || document.dueDate >= document.date, `${what} : échéance avant sa date.`);
    expect(!document.payments?.length || document.type !== 'QUOTE', `${what} : un devis ne se règle pas.`);
    expect(!document.reminders?.length || (invoice && !document.draft), `${what} : relance d’un document qui n’est pas une facture validée.`);
    expect(!document.recurringFrom || (document.type === 'INVOICE' && !document.draft), `${what} : récurrente sans être une facture validée.`);
    expect(!document.billsTime || document.type === 'INVOICE', `${what} : seule une facture facture du temps.`);
    expect((!document.accepted && !document.refused) || !document.draft, `${what} : accepté ou refusé en brouillon.`);
    expect(!document.accepted || (document.type === 'QUOTE' && document.date <= document.accepted && document.accepted <= today), `${what} : accepté hors de sa vie.`);
    for (const payment of document.payments ?? []) expect(!document.draft && document.date <= payment.on && payment.on <= today && payment.share > 0 && payment.share <= 1, `${what} : règlement hors de sa vie.`);
    for (const reminder of document.reminders ?? []) expect(document.date < reminder.on && reminder.on <= today, `${what} : relance hors de sa vie.`);
    if (document.billsTime) expect(space.times.some((time) => time.project === document.project && time.day < document.date), `${what} : facture des temps sans temps passé avant elle.`);
    if (document.recurringFrom) expect(document.date < document.recurringFrom && document.recurringFrom <= today, `${what} : facture récurrente hors de sa vie.`);
  }
  for (const imported of space.imported ?? []) {
    expect(!imported.client || clients.has(imported.client), `Document importé ${imported.number} : client inconnu.`);
    expect(!imported.paidOn || (!imported.settled && imported.date <= imported.paidOn && imported.paidOn <= today), `Document importé ${imported.number} : réglé hors de sa vie.`);
  }
  return issues;
}

