import { addDays, DEFAULT_LABEL_COLOR, occurrenceDates, weekdayOfDate, type Recurrence } from '@ordo/shared';
import { itemsTotal, ME, relativeDay, rule, weekDay, type DemoPerso } from './scenario';

// The personal workspace: the household of the manager of the agency (« Moi ») with Alex and their children Léa (12)
// and Tom (8); Mamie keeps the children on Wednesday afternoons. The bathroom is being renovated (quotes compared,
// tiles to choose), a week in Ardèche is coming (the agency is closed then), Tom's birthday is next week. The
// household's account receives the pay of the manager, on the days the agency pays it.

/** Monthly rule by day number: rent, pay, bills. */
const MONTHLY = rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' });

/** Items of last Saturday's groceries: the list closed, and its movement of the same amount. */
export const LAST_GROCERIES: { label: string; quantity: number; unit: string | null; unitPrice: number }[] = [
  { label: 'Légumes', quantity: 3, unit: 'kg', unitPrice: 2.8 },
  { label: 'Fruits de saison', quantity: 2, unit: 'kg', unitPrice: 3.5 },
  { label: 'Lait', quantity: 6, unit: 'L', unitPrice: 1.1 },
  { label: 'Pâtes', quantity: 3, unit: 'paquets', unitPrice: 1.3 },
  { label: 'Poulet fermier', quantity: 1, unit: null, unitPrice: 12.9 },
  { label: 'Fromages', quantity: 1, unit: null, unitPrice: 9.6 },
];

/**
 * Days of the household's story: the week in Ardèche (Saturday to the Sunday after next, school holidays), Tom's
 * birthday in nine days and his party the Saturday after.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {{ holidays: object, birthday: string, party: string }} Period and days.
 */
export function persoPeriods(today: string) {
  const w = weekDay(today);
  const birthday = addDays(today, 9);
  return { holidays: { from: w(4, 6), to: w(5, 7) }, birthday, party: addDays(birthday, (13 - weekdayOfDate(birthday)) % 7) };
}

/**
 * The personal workspace of the demo, dated from today.
 * @param {string} today Today, YYYY-MM-DD.
 * @param {{ start: string }} pay First day of the monthly pay of the agency's manager (its professional movement).
 * @returns {DemoPerso} Its data.
 */
export function persoScenario(today: string, pay: { start: string }): DemoPerso {
  const on = relativeDay(today);
  const w = weekDay(today);
  const { holidays, birthday, party } = persoPeriods(today);
  /**
   * Days of a rule falling in the holidays (those it does not take place).
   * @param {Recurrence} repetition Rule.
   * @param {string} start Its first day.
   * @param {string} [to] Last day of the holidays counted. Optional. Default = their last day.
   * @returns {string[]} Days.
   */
  const inHolidays = (repetition: Recurrence, start: string, to = holidays.to) => occurrenceDates(repetition, start, holidays.from, to);
  const schoolDays = rule({ weekdays: [1, 2, 4, 5] });
  const homework = rule({ weekdays: [1, 2, 4] });
  const schoolBags = rule({ weekdays: [1, 2, 3, 4, 7] });
  const saturdays = rule({ weekdays: [6] });
  const sheets = rule({ interval: 2, weekdays: [6] });
  const daily = rule({ frequency: 'DAILY' });
  const piano = rule({ weekdays: [3] });
  // The groceries of the last eight Saturdays: last Saturday's, those of its list.
  const groceries = [64.2, 81.75, 72.4, 95.1, 58.9, 88.3, 76.45];

  return {
    labels: {
      statuses: [
        { label: 'À faire', color: DEFAULT_LABEL_COLOR, category: 'TODO' },
        { label: 'En cours', color: '#228be6', category: 'IN_PROGRESS' },
        { label: 'Fait', color: '#40c057', category: 'DONE' },
        { label: 'Abandonné', color: '#fa5252', category: 'CANCELLED' },
      ],
      priorities: [{ label: 'Urgent', color: '#fa5252' }],
      types: [],
      tags: [
        { label: 'maison', color: '#fd7e14' },
        { label: 'enfants', color: '#7950f2' },
        { label: 'papiers', color: '#fab005' },
      ],
      projectStatuses: [],
      projectCategories: [],
    },
    people: [
      { key: 'alex', name: 'Alex', color: '#e64980', member: true },
      { key: 'lea', name: 'Léa', color: '#7950f2', member: true },
      { key: 'tom', name: 'Tom', color: '#15aabf', member: true },
    ],
    relations: [{ key: 'mamie', name: 'Mamie Jeanne', note: 'Garde les enfants le mercredi après-midi.' }],
    places: [
      { key: 'home', label: 'Maison', address: '8 rue Paul Bert, 69003 Lyon', lat: 45.7578, lon: 4.8511 },
      { key: 'school', label: 'École', address: '24 rue Bonnel, 69003 Lyon', lat: 45.7613, lon: 4.8479 },
      { key: 'conservatory', label: 'Conservatoire', address: '4 montée Cardinal Decourtray, 69005 Lyon', lat: 45.7615, lon: 4.8215 },
      { key: 'dojo', label: 'Dojo', address: '30 rue Servient, 69003 Lyon', lat: 45.7601, lon: 4.8483 },
    ],
    projects: [
      { key: 'bathroom', label: 'Rénovation de la salle de bain', color: '#15aabf', start: w(-8, 6), end: w(8, 7), contributors: ['alex'] },
      { key: 'quotes', label: 'Devis des artisans', parent: 'bathroom', start: w(-8, 6), end: w(-3, 7) },
      { key: 'ardeche', label: 'Vacances en Ardèche', color: '#fab005', start: w(-6, 1), end: holidays.to, contributors: ['alex', 'lea', 'tom'] },
      { key: 'garden', label: 'Jardin', color: '#40c057', start: w(-52, 6), contributors: ['alex', 'tom'] },
      { key: 'birthday', label: 'Anniversaire de Tom', color: '#7950f2', start: w(-2, 1), end: party, contributors: ['alex', 'lea'] },
      { key: 'papers', label: 'Papiers de la maison', start: w(-52, 1), contributors: ['alex'] },
    ],
    milestones: [],
    sprints: [],
    tasks: [
      { key: 'plumber', project: 'quotes', label: 'Demander un devis au plombier', status: 'Fait', closedOn: w(-6, 2), assignees: [ME] },
      { key: 'tiler', project: 'quotes', label: 'Demander un devis au carreleur', status: 'Fait', closedOn: w(-5, 3), assignees: ['alex'] },
      { key: 'compare', project: 'quotes', label: 'Comparer les devis', status: 'Fait', closedOn: w(-3, 6), assignees: [ME, 'alex'], blockedBy: ['plumber', 'tiler'] },
      { key: 'tiles', project: 'bathroom', label: 'Choisir le carrelage', status: 'En cours', assignees: ['alex'], deadline: w(2, 6), priority: 'Urgent', tags: ['maison'] },
      { key: 'basin-order', project: 'bathroom', label: 'Commander la vasque', status: 'À faire', assignees: [ME], deadline: w(3, 5), tags: ['maison'] },
      { key: 'basin', project: 'bathroom', label: 'Poser la nouvelle vasque', status: 'À faire', assignees: ['alex'], start: w(6, 6), end: w(6, 7), tags: ['maison'], blockedBy: ['basin-order'] },
      { key: 'gite', project: 'ardeche', label: 'Réserver le gîte', status: 'Fait', closedOn: w(-5, 2), assignees: [ME] },
      { key: 'car', project: 'ardeche', label: 'Faire réviser la voiture', status: 'À faire', assignees: ['alex'], deadline: w(3, 6) },
      { key: 'bags', project: 'ardeche', label: 'Préparer les valises', status: 'À faire', assignees: [ME, 'lea'], start: addDays(holidays.from, -1), end: addDays(holidays.from, -1), tags: ['enfants'] },
      {
        key: 'passports',
        project: 'ardeche',
        label: 'Renouveler les passeports',
        status: 'Abandonné',
        closedOn: w(-4, 4),
        assignees: [ME],
        tags: ['papiers'],
        comments: [{ on: w(-4, 4), body: 'Pas besoin pour l’Ardèche : les cartes d’identité suffisent.' }],
      },
      { key: 'hedge', project: 'garden', label: 'Tailler la haie', status: 'À faire', assignees: ['alex', 'tom'], start: w(1, 6) },
      { key: 'bulbs', project: 'garden', label: 'Planter les bulbes', status: 'Fait', closedOn: w(-2, 7), assignees: ['tom'] },
      { key: 'party', project: 'birthday', label: 'Préparer l’anniversaire de Tom', status: 'En cours', assignees: [ME], deadline: party, priority: 'Urgent', tags: ['enfants'] },
      { key: 'invites', project: 'birthday', parent: 'party', label: 'Envoyer les invitations', status: 'Fait', closedOn: on(-3), assignees: ['lea'] },
      { key: 'cake', project: 'birthday', parent: 'party', label: 'Commander le gâteau', status: 'À faire', assignees: ['alex'], deadline: addDays(party, -2) },
      { key: 'canteen', project: 'papers', label: 'Payer la cantine', status: 'À faire', assignees: [ME], deadline: w(1, 5), tags: ['papiers'] },
      { key: 'childcare', project: 'papers', label: 'Déclarer les frais de garde', status: 'Fait', closedOn: w(-3, 1), assignees: ['alex'], tags: ['papiers'] },
    ],
    times: [
      { project: 'bathroom', day: w(-2, 6), at: '09:30', minutes: 180, description: 'Dépose de l’ancienne baignoire' },
      { project: 'bathroom', day: w(-1, 6), at: '09:30', minutes: 150, description: 'Préparation des murs' },
      { project: 'garden', tasks: ['bulbs'], day: w(-3, 7), at: '10:00', minutes: 90, description: 'Bulbes du massif' },
      { project: 'garden', tasks: ['bulbs'], day: w(-2, 7), at: '10:00', minutes: 60, description: 'Bulbes de la bordure' },
      { project: 'papers', tasks: ['childcare'], day: w(-3, 1), at: '20:30', minutes: 45, description: 'Déclaration des frais de garde' },
      { project: 'birthday', tasks: ['party'], day: w(-1, 3), at: '20:30', minutes: 30, description: 'Liste des invités' },
      // The garden watered the last evenings (its moment 19:00–20:00).
      ...[6, 5, 4, 3, 2, 1].map((back) => ({ project: 'garden', routine: 'watering', day: on(-back), at: '19:20', minutes: 10, description: 'Arrosage' })),
    ],
    schedules: [
      {
        key: 'evenings',
        label: 'Soirs et week-ends',
        start: w(-8, 1),
        cases: [
          { weekdays: [1, 2, 3, 4, 5], ranges: [['19:00', '22:00']] },
          { weekdays: [6, 7], ranges: [['09:00', '22:00']] },
        ],
      },
      {
        key: 'wednesdays',
        label: 'Mercredis chez Mamie',
        kind: 'childcare',
        start: w(-12, 3),
        cases: [{ weekdays: [3], ranges: [['12:00', '18:00']] }],
        off: [{ from: holidays.from, to: holidays.to, reason: 'Vacances en Ardèche' }],
      },
    ],
    events: [
      {
        key: 'piano',
        label: 'Cours de piano de Léa',
        calendar: 'family',
        categories: ['kids'],
        start: w(-12, 3),
        from: '14:00',
        to: '15:00',
        rule: piano,
        skipped: inHolidays(piano, w(-12, 3)),
        place: 'conservatory',
        travelBefore: 20,
        travelAfter: 20,
        contributors: ['lea'],
        relations: ['mamie'],
      },
      { key: 'judo', label: 'Judo de Tom', calendar: 'family', categories: ['kids'], start: w(-12, 6), from: '10:00', to: '11:00', rule: saturdays, skipped: inHolidays(saturdays, w(-12, 6)), place: 'dojo', contributors: ['tom'] },
      { key: 'tom-birthday', label: 'Anniversaire de Tom', calendar: 'family', categories: ['kids'], start: birthday, rule: rule({ frequency: 'YEARLY' }), tasks: ['party'], reminders: [{ at: '18:00' }] },
      {
        key: 'party',
        label: 'Goûter d’anniversaire de Tom',
        calendar: 'family',
        categories: ['kids'],
        start: party,
        from: '15:00',
        to: '18:00',
        place: 'home',
        project: 'birthday',
        contributors: [ME, 'alex', 'lea'],
        relations: ['mamie'],
        tasks: ['party'],
      },
      {
        key: 'mamie-lunch',
        label: 'Repas chez Mamie',
        calendar: 'family',
        categories: ['leisure'],
        start: w(0, 7),
        from: '12:00',
        to: '15:00',
        location: '3 place Bellecour, 69002 Lyon',
        travelBefore: 25,
        travelAfter: 25,
        relations: ['mamie'],
      },
      { key: 'dentist', label: 'Dentiste : Tom', calendar: 'family', categories: ['health'], start: w(1, 5), from: '17:30', to: '18:00', location: 'Cabinet dentaire des Brotteaux', contributors: ['tom'], reminders: [{ before: 60 }, { before: 1440 }] },
      { key: 'holidays', label: 'Vacances en Ardèche', calendar: 'family', categories: ['leisure'], start: holidays.from, end: holidays.to, project: 'ardeche', contributors: ['alex', 'lea', 'tom'], tasks: ['bags'] },
    ],
    routines: [
      {
        key: 'teeth',
        label: 'Se brosser les dents',
        start: w(-10, 1),
        rule: daily,
        cases: [
          {
            rule: rule({ weekdays: [1, 2, 3, 4, 5] }),
            moments: [
              { from: '07:15', to: '07:45' },
              { from: '20:00', to: '20:30' },
            ],
          },
          {
            rule: rule({ weekdays: [6, 7] }),
            moments: [
              { from: '08:30', to: '09:30' },
              { from: '20:30', to: '21:00' },
            ],
          },
        ],
        categories: ['health'],
        assignees: ['lea', 'tom'],
      },
      {
        key: 'school',
        label: 'Aller chercher les enfants à l’école',
        start: w(-12, 1),
        rule: schoolDays,
        moments: [{ from: '16:20', to: '16:45' }],
        categories: ['kids'],
        assignees: [ME, 'alex'],
        place: 'school',
        travelBefore: 15,
        reminders: [{ before: 20 }],
        skipped: inHolidays(schoolDays, w(-12, 1)),
      },
      { key: 'homework', label: 'Devoirs', start: w(-12, 1), rule: homework, moments: [{ from: '17:30', to: '18:30' }], categories: ['kids'], assignees: ['lea', 'tom'], skipped: inHolidays(homework, w(-12, 1)) },
      {
        key: 'school-bags',
        label: 'Préparer les cartables',
        start: w(-12, 1),
        rule: schoolBags,
        moments: [{ from: '20:00', to: '20:30' }],
        categories: ['kids'],
        assignees: ['lea', 'tom'],
        requires: ['homework'],
        // Not during the holidays, but on their last evening.
        skipped: inHolidays(schoolBags, w(-12, 1), addDays(holidays.to, -1)),
        within: 'evenings',
      },
      {
        key: 'housework',
        label: 'Ménage',
        start: w(-10, 6),
        rule: saturdays,
        moments: [{ from: '10:00', to: '12:00' }],
        categories: ['home'],
        assignees: [ME, 'alex'],
        skipped: inHolidays(saturdays, w(-10, 6)),
        within: 'evenings',
      },
      { key: 'vacuum', label: 'Aspirateur', parent: 'housework', inheritsTiming: true, start: w(-10, 6), rule: saturdays, categories: ['home'] },
      { key: 'sheets', label: 'Changer les draps', parent: 'housework', start: w(-10, 6), rule: sheets, moments: [{ from: '10:00', to: '12:00' }], categories: ['home'], skipped: inHolidays(sheets, w(-10, 6)), within: 'evenings' },
      {
        key: 'watering',
        label: 'Arroser le jardin',
        start: w(-6, 1),
        rule: daily,
        moments: [{ from: '19:00', to: '20:00' }],
        categories: ['home'],
        project: 'garden',
        place: 'home',
        skipped: inHolidays(daily, w(-6, 1)),
        within: 'evenings',
      },
      { key: 'vitamin', label: 'Vitamine D', start: w(-8, 1), rule: MONTHLY, moments: [{ from: '08:00', to: '08:30' }], categories: ['health'], assignees: ['tom'] },
    ],
    alarms: [
      { label: 'Sortir les poubelles', type: 'REMINDER', rule: rule({ weekdays: [2] }), start: w(0, 2), time: '20:30' },
      { label: 'Acheter le cadeau de Tom', type: 'REMINDER', start: addDays(birthday, -4), time: '12:00', task: 'party', project: 'birthday' },
      { label: 'Relevé des compteurs', type: 'REMINDER', rule: MONTHLY, start: on(-20), time: '18:00' },
    ],
    treasury: {
      accounts: [
        { key: 'joint', label: 'Compte joint', opening: 3200, openedOn: on(-120) },
        { key: 'savings', label: 'Livret A', opening: 8000, openedOn: on(-120) },
      ],
      categories: [
        ...['Salaires', 'Allocations', 'Cadeaux reçus'].map((label) => ({ label, direction: 'IN' as const })),
        ...['Logement', 'Alimentation', 'Enfants', 'Loisirs', 'Santé', 'Cadeaux'].map((label) => ({ label, direction: 'OUT' as const })),
        ...['Loyer', 'Énergie'].map((label) => ({ label, direction: 'OUT' as const, parent: 'Logement' })),
        ...['Cantine', 'Activités'].map((label) => ({ label, direction: 'OUT' as const, parent: 'Enfants' })),
      ],
      methods: [
        { label: 'Carte', incoming: false, outgoing: true },
        { label: 'Virement', incoming: true, outgoing: true },
      ],
      counterparties: ['Régie Lyon Centre'],
    },
    contexts: [{ key: 'holidays', label: 'Vacances', color: '#fab005', periods: [{ from: holidays.from, to: holidays.to, label: 'Gîte en Ardèche' }] }],
    budgets: [
      { category: 'Alimentation', amount: 600, from: today, repeatEvery: 1 },
      { category: 'Loisirs', amount: 80, from: today, repeatEvery: 1, member: 'lea' },
      { category: 'Loisirs', amount: 80, from: today, repeatEvery: 1, member: 'tom' },
      { category: 'Loisirs', amount: 900, from: holidays.from, repeatEvery: null, context: 'holidays' },
      { category: 'Salaires', direction: 'IN', amount: 4700, from: today, repeatEvery: 1 },
    ],
    entries: [
      // The pay of the agency's manager, on the days the agency pays it; Alex's salary; rent and bills.
      { account: 'joint', status: 'FORECAST', date: occurrenceDates(MONTHLY, pay.start, on(-115), on(-1))[0] ?? on(-115), label: 'Rémunération (Atelier Ordo)', amount: 2400, category: 'Salaires', method: 'Virement', monthly: 1 },
      { account: 'joint', status: 'FORECAST', date: on(-112), label: 'Salaire d’Alex', amount: 2300, category: 'Salaires', method: 'Virement', monthly: 1 },
      { account: 'joint', status: 'FORECAST', date: on(-115), label: 'Loyer', amount: -980, category: 'Loyer', method: 'Virement', counterparty: 'Régie Lyon Centre', monthly: 1 },
      { account: 'joint', status: 'FORECAST', date: on(-110), label: 'Électricité', amount: -86, category: 'Énergie', method: 'Virement', monthly: 1 },
      { account: 'joint', status: 'FORECAST', date: on(-108), label: 'Cantine', amount: -96, category: 'Cantine', method: 'Virement', monthly: 1 },
      // The groceries of the Saturdays.
      ...groceries.map((amount, index) => ({ account: 'joint', status: 'ACTUAL' as const, date: w(-index - 2, 6), label: 'Courses de la semaine', amount: -amount, category: 'Alimentation', method: 'Carte' })),
      { key: 'last-groceries', account: 'joint', status: 'ACTUAL', date: w(-1, 6), label: 'Courses de la semaine', amount: -itemsTotal(LAST_GROCERIES), category: 'Alimentation', method: 'Carte' },
      // Activities of the children, flowers for Mamie, the gîte.
      {
        account: 'joint',
        status: 'ACTUAL',
        date: on(-40),
        label: 'Inscriptions aux activités',
        amount: -420,
        category: 'Activités',
        method: 'Carte',
        lines: [
          { label: 'Piano', value: -300, member: 'lea' },
          { label: 'Judo', value: -120, member: 'tom' },
        ],
      },
      { account: 'joint', status: 'ACTUAL', date: on(-15), label: 'Fleurs pour Mamie', amount: -35, category: 'Cadeaux', method: 'Carte', lines: [{ value: -35, relation: 'mamie' }] },
      { account: 'joint', status: 'ACTUAL', date: w(-5, 2), label: 'Gîte : acompte', amount: -350, category: 'Loisirs', method: 'Virement', lines: [{ value: 100, percent: true, context: 'holidays' }] },
      { account: 'joint', status: 'FORECAST', date: w(3, 5), label: 'Gîte : solde', amount: -650, category: 'Loisirs', method: 'Virement', lines: [{ value: 100, percent: true, context: 'holidays' }] },
    ],
  };
}

