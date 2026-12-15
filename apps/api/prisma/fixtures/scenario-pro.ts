import { addDays, DEFAULT_LABEL_COLOR, minutesToTime, occurrenceDates, timeToMinutes, weekdayOfDate, yearOfDay } from '@ordo/shared';
import { daysFrom, ME, relativeDay, rule, weekDay, type DemoPro, type DemoTask, type DemoTime } from './scenario';


// The professional workspace: « Atelier Ordo », a small web agency in Lyon. The manager (« Moi ») runs it with Camille
// (developer), Hugo (designer) and Inès (work-study student); Paul, a freelance copywriter, writes for one project.
// - Le Fournil de la Croix-Rousse (bakery): its online shop is being built (mock-ups done, development in sprints, the
//   launch in four weeks), on a quote with a deposit.
// - Cabinet dentaire des Brotteaux: its site went live six weeks ago (invoiced, paid); its maintenance runs since, a
//   recurring invoice every month, extra hours billed by the hour; an older performance audit is archived.
// - Les Ateliers du Rhône (industry): the quote of an HR intranet is waiting for an answer, the project starts later.
// - Julie Fontaine (photographer): a first quote refused, a simpler one sent.
// - Librairie Le Passage: site delivered and paid half a year ago, the shop closed since (client archived).
// - The agency itself: its own site (paused) and its management (VAT, insurance, the trade fair coming).

/** Working hours of the agency: Monday to Thursday 09:00–12:30 and 14:00–18:00, Friday 09:00–12:30. */
const MORNING: [string, string] = ['09:00', '12:30'];
const AFTERNOON: [string, string] = ['14:00', '18:00'];

/**
 * Time spent on a project over a period: one entry on some working days (every `every` days of work), on its tasks in
 * turn, in the morning (from 09:30) or the afternoon (from 14:00, never on a Friday).
 * @param {object} plan Plan.
 * @param {string} plan.project Project.
 * @param {string} plan.from First day.
 * @param {string} plan.to Last day (days before today only).
 * @param {string[]} plan.tasks Tasks worked on, in turn (none: the project alone).
 * @param {string[]} plan.descriptions What was done, in turn.
 * @param {number} plan.every One working day out of `every`.
 * @param {number} plan.shift First of them (0 to every − 1).
 * @param {boolean} plan.afternoon In the afternoon (else the morning).
 * @param {object} context Context.
 * @param {string} context.today Today.
 * @param {readonly string[]} context.away Days nobody works (the seminar).
 * @param {(task: string, day: string) => boolean} context.open Whether a task is worked on a day (begun, not closed yet).
 * @returns {DemoTime[]} Time entries.
 */
function workTimes(
  plan: { project: string; from: string; to: string; tasks: string[]; descriptions: string[]; every: number; shift: number; afternoon: boolean },
  { today, away, open }: { today: string; away: readonly string[]; open: (task: string, day: string) => boolean },
): DemoTime[] {
  const days = daysFrom(plan.from, plan.to < today ? plan.to : addDays(today, -1)).filter((day) => weekdayOfDate(day) <= 5 && !away.includes(day));
  return days
    .filter((day, index) => index % plan.every === plan.shift && !(plan.afternoon && weekdayOfDate(day) === 5))
    .map((day, index) => {
      // The tasks of the plan open that day, in turn.
      const tasks = plan.tasks.filter((task) => open(task, day));
      return {
      project: plan.project,
      tasks: tasks.length ? [tasks[index % tasks.length]] : [],
      day,
      at: plan.afternoon ? '14:00' : '09:30',
      // 1 h 30 to 3 h, within the morning (until 12:30) or the afternoon (until 18:00).
      minutes: 90 + 30 * (index % 4),
      description: plan.descriptions[index % plan.descriptions.length],
      };
    });
}

/**
 * Days of the story of the agency: the VAT of the quarter, declared on the Thursday of next week; the trade fair the
 * week after; the agency closed for a week in five weeks; the team seminar two weeks ago.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {{ vatDay: string, fair: object, closed: object, seminar: object }} Days and periods (first and last day).
 */
export function proPeriods(today: string) {
  const w = weekDay(today);
  return { vatDay: w(1, 4), fair: { from: w(2, 2), to: w(2, 4) }, closed: { from: w(5, 1), to: w(5, 5) }, seminar: { from: w(-2, 4), to: w(-2, 5) } };
}

/**
 * The professional workspace of the demo, dated from today.
 * @param {string} today Today, YYYY-MM-DD.
 * @returns {DemoPro} Its data.
 */
export function proScenario(today: string): DemoPro {
  const on = relativeDay(today);
  const w = weekDay(today);
  const { vatDay, fair, closed, seminar } = proPeriods(today);
  const away = daysFrom(seminar.from, seminar.to);
  const holidayWeekdays = (weekdays: number[]) => daysFrom(closed.from, closed.to).filter((day) => weekdays.includes(weekdayOfDate(day)));
  const monthlyReview = rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY' });

  const scenario: DemoPro = {
    labels: {
      statuses: [
        { label: 'À faire', color: DEFAULT_LABEL_COLOR, category: 'TODO' },
        { label: 'En cours', color: '#228be6', category: 'IN_PROGRESS' },
        { label: 'En revue', color: '#be4bdb', category: 'IN_PROGRESS' },
        { label: 'Terminé', color: '#40c057', category: 'DONE' },
        { label: 'Annulé', color: '#fa5252', category: 'CANCELLED' },
      ],
      priorities: [
        { label: 'Basse', color: '#15aabf' },
        { label: 'Moyenne', color: '#fab005' },
        { label: 'Haute', color: '#fd7e14' },
        { label: 'Urgente', color: '#fa5252' },
      ],
      types: [
        { label: 'Fonctionnalité', color: '#4c6ef5' },
        { label: 'Bug', color: '#fa5252' },
        { label: 'Amélioration', color: '#12b886' },
        { label: 'Documentation', color: '#82c91e' },
      ],
      taskCategories: [
        { label: 'frontend', color: '#228be6' },
        { label: 'backend', color: '#7950f2' },
        { label: 'design', color: '#e64980' },
        { label: 'client', color: '#fd7e14' },
        { label: 'dette technique', color: DEFAULT_LABEL_COLOR },
      ],
      projectStatuses: [
        { label: 'Prospect', color: '#fab005' },
        { label: 'En cours', color: '#228be6' },
        { label: 'En pause', color: '#fd7e14' },
        { label: 'Terminé', color: '#40c057' },
      ],
      projectCategories: [
        { label: 'Web', color: '#228be6' },
        { label: 'Mobile', color: '#40c057' },
        { label: 'Conseil', color: '#fd7e14' },
        { label: 'Design', color: '#e64980' },
        { label: 'Maintenance', color: '#15aabf' },
      ],
    },
    people: [
      { key: 'camille', name: 'Camille Roux', color: '#7950f2', member: true },
      { key: 'hugo', name: 'Hugo Lefèvre', color: '#e64980', member: true },
      { key: 'ines', name: 'Inès Garnier', color: '#15aabf', member: true },
      // A freelancer: a contributor of the projects he writes for, not a member of the team.
      { key: 'paul', name: 'Paul Girard', color: '#fd7e14', member: false },
    ],
    relations: [
      { key: 'comptable', name: 'Cabinet comptable Durand', note: 'Avances de frais remboursées à chaque bilan.' },
      { key: 'julien', name: 'Julien Petit (atelier voisin)', note: 'Matériel prêté de temps en temps.' },
    ],
    places: [
      { key: 'bureau', label: 'Bureau', address: '12 rue de la République, 69002 Lyon', lat: 45.7615, lon: 4.8357 },
      { key: 'fournil', label: 'Le Fournil de la Croix-Rousse', address: '12 rue d’Austerlitz, 69004 Lyon', lat: 45.7745, lon: 4.8315 },
      { key: 'rhone', label: 'Les Ateliers du Rhône', address: '20 cours Émile Zola, 69100 Villeurbanne', lat: 45.7699, lon: 4.8803 },
    ],
    clients: [
      {
        key: 'fournil',
        name: 'Le Fournil de la Croix-Rousse',
        color: '#fab005',
        kind: 'COMPANY',
        street: '12 rue d’Austerlitz',
        postalCode: '69004',
        city: 'Lyon',
        email: 'contact@fournil-demo.fr',
        phone: '04 78 28 14 52',
        website: 'https://www.fournil-demo.fr',
        sirenStem: '84123456',
        activityCode: '10.71C',
        services: [],
        contacts: [
          { firstName: 'Marc', lastName: 'Dubois', email: 'marc.dubois@fournil-demo.fr', jobTitle: 'Gérant', phone: '06 12 34 56 78' },
          { firstName: 'Élodie', lastName: 'Dubois', email: 'elodie.dubois@fournil-demo.fr', jobTitle: 'Responsable de la boutique', phone: '06 23 45 67 89' },
        ],
        favorite: true,
      },
      {
        key: 'cabinet',
        name: 'Cabinet dentaire des Brotteaux',
        color: '#15aabf',
        kind: 'COMPANY',
        street: '45 boulevard des Brotteaux',
        postalCode: '69006',
        city: 'Lyon',
        email: 'contact@dentaire-brotteaux-demo.fr',
        phone: '04 78 52 63 74',
        website: 'https://www.dentaire-brotteaux-demo.fr',
        sirenStem: '79345678',
        activityCode: '86.23Z',
        services: ['Accueil', 'Comptabilité'],
        contacts: [
          { firstName: 'Sophie', lastName: 'Lambert', email: 'sophie.lambert@dentaire-brotteaux-demo.fr', jobTitle: 'Chirurgienne-dentiste', phone: '04 78 52 63 70' },
          { firstName: 'Karine', lastName: 'Petit', email: 'accueil@dentaire-brotteaux-demo.fr', jobTitle: 'Secrétaire médicale', phone: '04 78 52 63 74', service: 'Accueil' },
          { firstName: 'Thomas', lastName: 'Mercier', email: 'compta@dentaire-brotteaux-demo.fr', jobTitle: 'Comptable', phone: '04 78 52 63 75', service: 'Comptabilité' },
        ],
      },
      {
        key: 'rhone',
        name: 'Les Ateliers du Rhône',
        color: '#4c6ef5',
        kind: 'COMPANY',
        street: '20 cours Émile Zola',
        postalCode: '69100',
        city: 'Villeurbanne',
        email: 'contact@ateliers-rhone-demo.fr',
        phone: '04 72 44 10 20',
        website: 'https://www.ateliers-rhone-demo.fr',
        sirenStem: '42876543',
        activityCode: '25.62B',
        services: ['Ressources humaines', 'Informatique'],
        contacts: [
          { firstName: 'Nadia', lastName: 'Benali', email: 'nadia.benali@ateliers-rhone-demo.fr', jobTitle: 'Directrice des ressources humaines', phone: '04 72 44 10 31', service: 'Ressources humaines' },
          { firstName: 'Vincent', lastName: 'Roche', email: 'vincent.roche@ateliers-rhone-demo.fr', jobTitle: 'DSI', phone: '04 72 44 10 42', service: 'Informatique' },
        ],
      },
      {
        key: 'julie',
        name: 'Julie Fontaine',
        color: '#e64980',
        kind: 'INDIVIDUAL',
        firstName: 'Julie',
        lastName: 'Fontaine',
        street: '7 rue Mercière',
        postalCode: '69002',
        city: 'Lyon',
        email: 'julie.fontaine@photo-demo.fr',
        phone: '06 45 67 89 01',
        services: [],
        contacts: [{ firstName: 'Julie', lastName: 'Fontaine', email: 'julie.fontaine@photo-demo.fr', jobTitle: 'Photographe', phone: '06 45 67 89 01' }],
      },
      {
        key: 'librairie',
        name: 'Librairie Le Passage',
        color: '#82c91e',
        kind: 'COMPANY',
        street: '3 rue du Plat',
        postalCode: '69002',
        city: 'Lyon',
        email: 'contact@librairie-passage-demo.fr',
        phone: '04 78 37 21 09',
        sirenStem: '51234987',
        activityCode: '47.61Z',
        services: [],
        contacts: [{ firstName: 'Bernard', lastName: 'Leroy', email: 'bernard.leroy@librairie-passage-demo.fr', jobTitle: 'Libraire', phone: '04 78 37 21 09' }],
        // The shop closed: its client and projects archived.
        archivedOn: w(-8, 1),
      },
    ],
    projects: [
      {
        key: 'fournil',
        label: 'Boutique en ligne du Fournil',
        client: 'fournil',
        status: 'En cours',
        categories: ['Web'],
        color: '#fab005',
        start: w(-10, 1),
        end: w(4, 5),
        contributors: ['camille', 'hugo', 'ines', 'paul'],
        description: 'Vente en ligne du pain et des viennoiseries, **retrait en boutique** sur créneau, paiement en ligne.',
        favorite: true,
      },
      { key: 'fournil-design', label: 'Maquettes', parent: 'fournil', status: 'Terminé', categories: ['Design'], start: w(-10, 1), end: w(-6, 5) },
      { key: 'fournil-dev', label: 'Développement', parent: 'fournil', status: 'En cours', start: w(-6, 1), end: w(3, 5) },
      { key: 'fournil-launch', label: 'Mise en ligne', parent: 'fournil', status: 'En cours', start: w(0, 1), end: w(4, 5) },
      {
        key: 'cabinet-site',
        label: 'Site du cabinet',
        client: 'cabinet',
        status: 'Terminé',
        categories: ['Web'],
        color: '#15aabf',
        start: w(-22, 1),
        end: w(-6, 5),
        contributors: ['camille', 'hugo'],
        description: 'Site vitrine avec prise de rendez-vous en ligne.',
      },
      { key: 'cabinet-maintenance', label: 'Maintenance du site', client: 'cabinet', status: 'En cours', categories: ['Maintenance'], start: w(-5, 1), contributors: ['camille'] },
      { key: 'cabinet-audit', label: 'Audit de performance', client: 'cabinet', status: 'Terminé', categories: ['Conseil'], start: w(-25, 1), end: w(-24, 5), contributors: ['camille'], archivedOn: w(-20, 1) },
      {
        key: 'rhone-intranet',
        label: 'Intranet RH',
        client: 'rhone',
        status: 'Prospect',
        categories: ['Web'],
        color: '#4c6ef5',
        start: w(3, 1),
        end: w(14, 5),
        description: 'Intranet des ressources humaines : congés, notes de frais, annuaire.',
      },
      { key: 'julie-portfolio', label: 'Portfolio en ligne', client: 'julie', status: 'Prospect', categories: ['Web', 'Design'] },
      { key: 'librairie-site', label: 'Site vitrine de la librairie', client: 'librairie', status: 'Terminé', categories: ['Web'], start: w(-32, 1), end: w(-26, 5), contributors: ['camille', 'hugo'] },
      { key: 'atelier-site', label: 'Site de l’atelier', status: 'En pause', categories: ['Web'], start: w(-12, 1), contributors: ['hugo', 'ines'] },
      { key: 'atelier-admin', label: 'Gestion de l’atelier', status: 'En cours', start: w(-52, 1), contributors: ['ines'] },
    ],
    milestones: [
      { key: 'f-mockups-ok', project: 'fournil', label: 'Maquettes validées', due: w(-6, 5) },
      { key: 'f-beta', project: 'fournil', label: 'Version bêta', due: w(1, 5), description: 'Boutique complète sur le serveur de recette, ouverte au Fournil.' },
      { key: 'f-live', project: 'fournil', label: 'Mise en ligne', due: w(4, 3) },
      { key: 'c-live', project: 'cabinet-site', label: 'Mise en ligne du site', due: w(-6, 3) },
    ],
    sprints: [
      { key: 's1', project: 'fournil', label: 'Sprint 1', start: w(-4, 1), end: w(-3, 5), goal: 'Catalogue et page d’accueil.' },
      { key: 's2', project: 'fournil', label: 'Sprint 2', start: w(-2, 1), end: w(-1, 5), goal: 'Panier, commande et pages produits.' },
      { key: 's3', project: 'fournil', label: 'Sprint 3', start: w(0, 1), end: w(1, 5), goal: 'Livrer la version bêta et corriger les retours de recette.' },
      { key: 's4', project: 'fournil', label: 'Sprint 4', start: w(2, 1), end: w(3, 5), goal: 'Recette avec le Fournil et préparation de la mise en ligne.' },
    ],
    tasks: [
      // Le Fournil: mock-ups (done).
      { key: 'f-kickoff', project: 'fournil-design', label: 'Atelier de cadrage avec le Fournil', status: 'Terminé', closedOn: w(-10, 3), assignees: [ME], milestone: 'f-mockups-ok', effort: 2, type: 'Documentation', categories: ['client'] },
      { key: 'f-brand', project: 'fournil-design', label: 'Charte graphique : couleurs et typographies', status: 'Terminé', closedOn: w(-9, 5), assignees: ['hugo'], milestone: 'f-mockups-ok', effort: 3, categories: ['design'], archived: true },
      { key: 'f-home-mockups', project: 'fournil-design', label: 'Maquettes de la page d’accueil', status: 'Terminé', closedOn: w(-8, 4), assignees: ['hugo'], milestone: 'f-mockups-ok', effort: 5, categories: ['design'] },
      { key: 'f-order-mockups', project: 'fournil-design', label: 'Maquettes du tunnel de commande', status: 'Terminé', closedOn: w(-7, 2), assignees: ['hugo'], milestone: 'f-mockups-ok', effort: 5, categories: ['design'] },
      {
        key: 'f-mobile-mockups',
        project: 'fournil-design',
        label: 'Maquettes mobiles',
        status: 'Terminé',
        closedOn: w(-6, 3),
        assignees: ['hugo'],
        milestone: 'f-mockups-ok',
        effort: 3,
        categories: ['design'],
        comments: [{ on: w(-6, 3), body: 'Validées par Marc et Élodie en réunion, avec le menu simplifié.' }],
      },
      // Le Fournil: development, sprint by sprint.
      { key: 'f-setup', project: 'fournil-dev', label: 'Mettre en place le projet et le serveur de recette', status: 'Terminé', closedOn: w(-4, 2), assignees: ['camille'], sprints: ['s1'], effort: 3, type: 'Fonctionnalité', categories: ['backend'] },
      { key: 'f-catalog', project: 'fournil-dev', label: 'Catalogue des produits', status: 'Terminé', closedOn: w(-3, 4), assignees: ['camille'], sprints: ['s1'], effort: 8, type: 'Fonctionnalité', categories: ['backend'] },
      { key: 'f-home', project: 'fournil-dev', label: 'Intégrer la page d’accueil', status: 'Terminé', closedOn: w(-3, 5), assignees: ['ines'], sprints: ['s1'], effort: 5, type: 'Fonctionnalité', categories: ['frontend'] },
      { key: 'f-cart', project: 'fournil-dev', label: 'Panier et tunnel de commande', status: 'Terminé', closedOn: w(-1, 4), assignees: ['camille'], sprints: ['s2'], effort: 8, type: 'Fonctionnalité', categories: ['backend', 'frontend'] },
      { key: 'f-product-pages', project: 'fournil-dev', label: 'Intégrer les pages produits', status: 'Terminé', closedOn: w(-1, 3), assignees: ['ines'], sprints: ['s2'], effort: 5, type: 'Fonctionnalité', categories: ['frontend'] },
      { key: 'f-price-bug', project: 'fournil-dev', label: 'Corriger l’affichage des prix sur mobile', status: 'Terminé', closedOn: w(-2, 3), assignees: ['ines'], sprints: ['s2'], effort: 1, type: 'Bug', priority: 'Haute', categories: ['frontend'], archived: true },
      {
        key: 'f-payment',
        project: 'fournil-dev',
        label: 'Paiement en ligne',
        status: 'En revue',
        assignees: ['camille'],
        // Not finished in sprint 2: it goes on in sprint 3.
        sprints: ['s2', 's3'],
        milestone: 'f-beta',
        start: w(-2, 3),
        end: w(0, 3),
        deadline: w(1, 5),
        effort: 5,
        priority: 'Haute',
        type: 'Fonctionnalité',
        categories: ['backend'],
        description: 'Paiement par carte via le prestataire de la banque du Fournil.\n\n- [x] Compte de test\n- [x] Paiement et annulation\n- [ ] Remboursement depuis l’administration',
        comments: [
          { on: w(-1, 4), body: 'Le remboursement reste à brancher : la banque doit ouvrir l’accès à son API.' },
          { on: w(0, 1), body: 'Accès reçu, la revue de code est prévue avec Inès.' },
        ],
      },
      {
        key: 'f-pickup',
        project: 'fournil-dev',
        label: 'Retrait en boutique : choix du créneau',
        status: 'En cours',
        assignees: ['camille'],
        sprints: ['s3'],
        milestone: 'f-beta',
        start: w(0, 1),
        end: w(1, 3),
        deadline: w(1, 5),
        effort: 5,
        priority: 'Haute',
        type: 'Fonctionnalité',
        categories: ['backend', 'frontend'],
      },
      {
        key: 'f-order-bug',
        project: 'fournil-dev',
        label: 'Formulaire de commande : erreur sur mobile',
        status: 'À faire',
        assignees: ['ines'],
        sprints: ['s3'],
        milestone: 'f-beta',
        deadline: on(2),
        effort: 1,
        priority: 'Urgente',
        type: 'Bug',
        categories: ['frontend', 'client'],
        description: 'Signalé par Marc : le bouton « Commander » ne répond pas sur certains téléphones.',
        comments: [{ on: on(-1), body: 'Reproduit sur un téléphone de test : le champ du créneau reste vide.' }],
      },
      { key: 'f-banner', project: 'fournil-dev', label: 'Page produit : variante plus claire du bandeau', status: 'En cours', assignees: ['hugo'], sprints: ['s3'], start: w(0, 1), end: w(0, 5), effort: 2, type: 'Amélioration', categories: ['design'] },
      { key: 'f-emails', project: 'fournil-dev', label: 'Emails de confirmation de commande', status: 'À faire', assignees: ['camille'], sprints: ['s3'], milestone: 'f-beta', effort: 3, type: 'Fonctionnalité', categories: ['backend'] },
      { key: 'f-emails-text', project: 'fournil-dev', parent: 'f-emails', label: 'Rédiger les textes des emails', status: 'À faire', assignees: ['paul'], effort: 1, type: 'Documentation' },
      { key: 'f-emails-templates', project: 'fournil-dev', parent: 'f-emails', label: 'Intégrer les modèles d’email', status: 'À faire', assignees: ['camille'], effort: 2, blockedBy: ['f-emails-text'] },
      { key: 'f-seo', project: 'fournil-dev', label: 'Référencement : balises et plan du site', status: 'Annulé', closedOn: w(-1, 2), assignees: ['ines'], type: 'Amélioration', comments: [{ on: w(-1, 2), body: 'Reporté après la mise en ligne, hors du devis.' }] },
      { key: 'f-load-tests', project: 'fournil-dev', label: 'Tests de charge avant la mise en ligne', status: 'À faire', assignees: ['camille'], sprints: ['s4'], start: w(3, 1), end: w(3, 3), effort: 3, categories: ['backend'], blockedBy: ['f-pickup'] },
      // Le Fournil: the launch.
      { key: 'f-product-sheets', project: 'fournil-launch', label: 'Rédiger les descriptions des produits', status: 'En cours', assignees: ['paul'], start: w(0, 1), end: w(2, 5), effort: 3, type: 'Documentation' },
      { key: 'f-acceptance', project: 'fournil-launch', label: 'Recette avec le Fournil', status: 'À faire', assignees: [ME, 'hugo'], sprints: ['s4'], milestone: 'f-live', start: w(3, 2), end: w(3, 2), effort: 2, categories: ['client'] },
      { key: 'f-training', project: 'fournil-launch', label: 'Former l’équipe du Fournil au catalogue', status: 'À faire', assignees: [ME], milestone: 'f-live', start: w(4, 1), end: w(4, 1), deadline: w(4, 3), effort: 1, categories: ['client'] },
      { key: 'f-go-live', project: 'fournil-launch', label: 'Mettre la boutique en ligne', status: 'À faire', assignees: ['camille'], milestone: 'f-live', deadline: w(4, 3), effort: 2, priority: 'Haute', blockedBy: ['f-load-tests', 'f-acceptance'] },
      // Cabinet dentaire: the site (done), the maintenance (going on), the audit (archived).
      { key: 'c-mockups', project: 'cabinet-site', label: 'Maquettes du site du cabinet', status: 'Terminé', closedOn: w(-18, 3), assignees: ['hugo'], effort: 5, categories: ['design'] },
      { key: 'c-pages', project: 'cabinet-site', label: 'Intégration des pages', status: 'Terminé', closedOn: w(-12, 5), assignees: ['camille'], effort: 8, categories: ['frontend'] },
      {
        key: 'c-booking',
        project: 'cabinet-site',
        label: 'Prise de rendez-vous en ligne',
        status: 'Terminé',
        closedOn: w(-8, 4),
        assignees: ['camille'],
        effort: 8,
        categories: ['backend'],
        comments: [{ on: w(-9, 2), body: 'Le cabinet garde son agenda actuel : synchronisation par export iCal.' }],
      },
      { key: 'c-launch', project: 'cabinet-site', label: 'Mise en ligne du site', status: 'Terminé', closedOn: w(-6, 3), assignees: ['camille'], milestone: 'c-live', effort: 2 },
      { key: 'm-access', project: 'cabinet-maintenance', label: 'Créer un accès pour la secrétaire du cabinet', status: 'À faire', assignees: ['camille'], deadline: on(3), effort: 1, priority: 'Haute', categories: ['client'] },
      { key: 'm-updates', project: 'cabinet-maintenance', label: 'Mises à jour de sécurité du mois', status: 'Terminé', closedOn: on(-6), assignees: ['camille'], effort: 1, type: 'Amélioration' },
      { key: 'm-backup', project: 'cabinet-maintenance', label: 'Vérifier la restauration des sauvegardes', status: 'En cours', assignees: ['camille'], effort: 1, categories: ['dette technique'] },
      { key: 'a-measure', project: 'cabinet-audit', label: 'Mesurer les temps de chargement', status: 'Terminé', closedOn: w(-25, 3), assignees: ['camille'], effort: 2 },
      { key: 'a-report', project: 'cabinet-audit', label: 'Rédiger le rapport d’audit', status: 'Terminé', closedOn: w(-24, 4), assignees: [ME], effort: 2, type: 'Documentation' },
      // Les Ateliers du Rhône: preparing the project, once the quote is signed.
      { key: 'r-workshop', project: 'rhone-intranet', label: 'Préparer l’atelier de cadrage', status: 'À faire', assignees: [ME], start: w(3, 1), deadline: w(3, 3), effort: 1, categories: ['client'] },
      { key: 'r-needs', project: 'rhone-intranet', label: 'Recenser les besoins des équipes RH', status: 'À faire', assignees: [ME], deadline: w(4, 5), effort: 2, blockedBy: ['r-workshop'] },
      // Librairie (archived with its client).
      { key: 'l-mockups', project: 'librairie-site', label: 'Maquettes de la librairie', status: 'Terminé', closedOn: w(-30, 2), assignees: ['hugo'], effort: 3 },
      { key: 'l-site', project: 'librairie-site', label: 'Intégration et mise en ligne', status: 'Terminé', closedOn: w(-26, 4), assignees: ['camille'], effort: 5 },
      // The agency.
      { key: 's-references', project: 'atelier-site', label: 'Nouvelle page « Références »', status: 'En cours', assignees: ['hugo'], start: w(-12, 1), effort: 3, categories: ['design'] },
      { key: 's-images', project: 'atelier-site', label: 'Optimiser les images', status: 'À faire', assignees: ['ines'], effort: 1, categories: ['dette technique'] },
      { key: 'g-fair', project: 'atelier-admin', label: 'Préparer le stand du salon', status: 'En cours', assignees: [ME, 'ines'], deadline: addDays(fair.from, -1), effort: 2, priority: 'Moyenne' },
      { key: 'g-vat', project: 'atelier-admin', label: 'Déclarer la TVA du trimestre', status: 'À faire', assignees: [ME], deadline: vatDay, priority: 'Haute' },
      { key: 'g-insurance', project: 'atelier-admin', label: 'Renouveler l’assurance RC Pro', status: 'Terminé', closedOn: on(-20), assignees: [ME] },
      { key: 'g-hiring', project: 'atelier-admin', label: 'Recruter un·e alternant·e', status: 'Terminé', closedOn: w(-12, 2), assignees: [ME] },
      { key: 'g-review', project: 'atelier-admin', label: 'Préparer l’entretien annuel de Camille', status: 'À faire', assignees: [ME], deadline: w(6, 1) },
    ],
    times: [],
    schedules: [
      {
        key: 'hours',
        label: 'Horaires de l’atelier',
        start: w(-52, 1),
        cases: [
          { weekdays: [1, 2, 3, 4], ranges: [MORNING, AFTERNOON] },
          { weekdays: [5], ranges: [MORNING] },
        ],
        off: [{ from: closed.from, to: closed.to, reason: 'Congés de l’atelier' }],
        changed: [
          {
            day: w(3, 4),
            reason: 'Formation accessibilité',
            ranges: [
              ['08:30', '12:30'],
              ['13:30', '18:00'],
            ],
          },
        ],
      },
      // The maintenance contracts: on call one Saturday morning out of four.
      { key: 'on-call', label: 'Astreintes de maintenance', kind: 'on-call', start: w(-4, 6), cases: [{ weekdays: [6], every: 4, ranges: [['10:00', '12:00']] }] },
    ],
    events: [
      {
        key: 'team-meeting',
        label: 'Point équipe',
        calendar: 'work',
        categories: ['meetings'],
        start: w(-12, 1),
        from: '09:30',
        to: '10:00',
        rule: rule({ weekdays: [1] }),
        // None during the holidays; next week, on Tuesday.
        skipped: [closed.from],
        moved: { occurrence: w(1, 1), day: w(1, 2), from: '11:00', to: '11:30', label: 'Point équipe (décalé au mardi)' },
        place: 'bureau',
        contributors: ['camille', 'hugo', 'ines'],
        reminders: [{ before: 10 }],
      },
      {
        key: 'stand-up',
        label: 'Stand-up du Fournil',
        calendar: 'work',
        categories: ['meetings'],
        start: w(-4, 1),
        from: '09:00',
        to: '09:15',
        rule: rule({ weekdays: [1, 2, 3, 4, 5], until: w(4, 5) }),
        skipped: [...away, ...daysFrom(fair.from, fair.to)],
        location: 'Visio',
        links: [{ url: 'https://meet.example.com/fournil-standup', label: 'Visio' }],
        project: 'fournil',
        contributors: ['camille', 'hugo', 'ines'],
      },
      {
        key: 'monthly-review',
        label: 'Revue mensuelle',
        calendar: 'work',
        categories: ['meetings'],
        start: w(-8, 2),
        from: '14:00',
        to: '15:30',
        rule: monthlyReview,
        // Not while the agency is closed nor during the trade fair.
        skipped: [...occurrenceDates(monthlyReview, w(-8, 2), closed.from, closed.to), ...occurrenceDates(monthlyReview, w(-8, 2), fair.from, fair.to)],
        place: 'bureau',
        reminders: [{ before: 30 }, { before: 1440 }],
      },
      { key: 'vat', label: 'Déclaration de TVA', calendar: 'work', categories: ['admin'], start: vatDay, rule: rule({ frequency: 'MONTHLY', interval: 3, monthlyMode: 'WEEKDAY' }), reminders: [{ before: 1440 }] },
      {
        key: 'english',
        label: 'Cours d’anglais',
        calendar: 'work',
        categories: ['training'],
        start: w(-4, 3),
        from: '12:30',
        to: '13:30',
        rule: rule({ interval: 2, weekdays: [3], count: 10 }),
        // The lesson of the trade fair week is not taken.
        skipped: [addDays(fair.from, 1)],
        location: 'Visio',
      },
      {
        key: 'acceptance',
        label: 'Recette au Fournil',
        calendar: 'work',
        categories: ['appointments'],
        start: w(3, 2),
        from: '14:00',
        to: '16:30',
        place: 'fournil',
        travelBefore: 20,
        travelAfter: 20,
        project: 'fournil',
        contributors: ['hugo', 'camille'],
        tasks: ['f-acceptance'],
        description: 'Recette de la boutique **sur place**, avec Marc et Élodie.',
        reminders: [{ before: 30 }],
      },
      {
        key: 'code-review',
        label: 'Revue de code : paiement en ligne',
        calendar: 'work',
        categories: ['meetings'],
        start: w(-1, 4),
        from: '15:00',
        to: '16:00',
        location: 'Visio',
        project: 'fournil',
        contributors: ['camille', 'ines'],
        tasks: ['f-payment'],
      },
      { key: 'sprint-demo', label: 'Démo du sprint 2', calendar: 'work', categories: ['meetings'], start: w(-1, 5), from: '11:00', to: '12:00', place: 'bureau', project: 'fournil', contributors: ['camille', 'hugo', 'ines'] },
      {
        key: 'rhone-quote',
        label: 'Présentation du devis aux Ateliers du Rhône',
        calendar: 'work',
        categories: ['appointments'],
        start: w(-2, 2),
        from: '10:00',
        to: '11:30',
        place: 'rhone',
        travelBefore: 25,
        travelAfter: 25,
        project: 'rhone-intranet',
      },
      {
        key: 'rhone-workshop',
        label: 'Atelier de cadrage : intranet RH',
        calendar: 'work',
        categories: ['appointments'],
        start: w(1, 3),
        from: '09:30',
        to: '12:00',
        place: 'rhone',
        project: 'rhone-intranet',
        description: 'Annulé par les Ateliers du Rhône : le devis n’est pas encore signé.',
        calledOff: true,
      },
      { key: 'julie-call', label: 'Appel avec Julie Fontaine', calendar: 'work', categories: ['appointments'], start: w(-1, 2), from: '16:00', to: '16:30', location: 'Téléphone', project: 'julie-portfolio' },
      { key: 'accountant', label: 'Rendez-vous avec le cabinet comptable', calendar: 'work', categories: ['admin'], start: w(1, 2), from: '10:00', to: '11:00', relations: ['comptable'], postponedTo: w(1, 4), reminders: [{ before: 60 }] },
      {
        key: 'lunch-julien',
        label: 'Déjeuner avec Julien',
        calendar: 'work',
        categories: [],
        start: w(0, 4),
        from: '12:30',
        to: '14:00',
        location: 'Les Halles Paul Bocuse, 102 cours Lafayette, 69003 Lyon',
        relations: ['julien'],
      },
      { key: 'fair', label: 'Salon du numérique', calendar: 'work', categories: ['fairs'], start: fair.from, end: fair.to, location: 'Paris Expo, porte de Versailles', reminders: [{ before: 1440 }] },
      { key: 'holidays', label: 'Congés de l’atelier', calendar: 'work', categories: ['admin'], start: closed.from, end: closed.to },
      { key: 'seminar', label: 'Séminaire d’équipe', calendar: 'work', categories: ['meetings'], start: seminar.from, end: seminar.to, contributors: ['camille', 'hugo', 'ines'] },
    ],
    routines: [
      {
        key: 'mail',
        label: 'Relever le courrier',
        start: w(-12, 1),
        rule: rule({ weekdays: [1, 2, 3, 4, 5] }),
        moments: [{ from: '09:00', to: '09:30' }],
        categories: ['paperwork'],
        assignees: [ME],
        place: 'bureau',
        skipped: holidayWeekdays([1, 2, 3, 4, 5]),
        within: 'hours',
      },
      {
        key: 'timesheet',
        label: 'Saisir les temps de la semaine',
        start: w(-12, 5),
        rule: rule({ weekdays: [5] }),
        moments: [{ from: '11:30', to: '12:30' }],
        categories: ['paperwork'],
        assignees: [ME],
        reminders: [{ before: 30 }],
        skipped: holidayWeekdays([5]),
        within: 'hours',
      },
      {
        key: 'billing',
        label: 'Préparer la facturation du mois',
        start: w(-12, 1),
        rule: rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY' }),
        moments: [{ from: '14:00', to: '17:00' }],
        description: 'Relever les temps passés, vérifier les acomptes, puis émettre les factures.',
        skipped: occurrenceDates(rule({ frequency: 'MONTHLY', monthlyMode: 'WEEKDAY' }), w(-12, 1), closed.from, closed.to),
        categories: ['paperwork'],
        assignees: [ME],
        requires: ['timesheet'],
        within: 'hours',
      },
      {
        key: 'backup',
        label: 'Sauvegarde des postes',
        start: w(-8, 1),
        rule: rule({ weekdays: [1, 2, 3, 4, 5] }),
        cases: [
          { rule: rule({ weekdays: [1, 2, 3, 4] }), moments: [{ from: '17:30', to: '18:00' }] },
          { rule: rule({ weekdays: [5] }), moments: [{ from: '12:00', to: '12:30' }] },
        ],
        categories: ['tidying'],
        description: 'Avant de partir, chacun lance la sauvegarde de son poste.',
        skipped: holidayWeekdays([1, 2, 3, 4, 5]),
        within: 'hours',
      },
      {
        key: 'breaks',
        label: 'Pauses actives',
        start: w(-6, 1),
        rule: rule({ weekdays: [1, 2, 3, 4, 5] }),
        cases: [
          {
            rule: rule({ weekdays: [1, 2, 3, 4] }),
            moments: [
              { from: '10:30', to: '10:45' },
              { from: '15:30', to: '15:45' },
              { from: '17:00', to: '17:15', optional: true },
            ],
          },
          { rule: rule({ weekdays: [5] }), moments: [{ from: '10:30', to: '10:45' }] },
        ],
        categories: ['health'],
        skipped: holidayWeekdays([1, 2, 3, 4, 5]),
        within: 'hours',
      },
      {
        key: 'cleaning',
        label: 'Ménage du bureau',
        start: w(-10, 1),
        rule: rule({ weekdays: [1, 4] }),
        moments: [{ from: '17:00', to: '17:30' }],
        categories: ['tidying'],
        assignees: ['camille', 'hugo'],
        skipped: holidayWeekdays([1, 4]),
        within: 'hours',
      },
      { key: 'bins', label: 'Vider les poubelles', parent: 'cleaning', inheritsTiming: true, start: w(-10, 1), rule: rule({ weekdays: [1, 4] }), categories: ['tidying'] },
      {
        key: 'coffee',
        label: 'Nettoyer la machine à café',
        parent: 'cleaning',
        start: w(-10, 4),
        rule: rule({ interval: 2, weekdays: [4] }),
        moments: [{ from: '17:00', to: '17:30' }],
        categories: ['tidying'],
        within: 'hours',
      },
      { key: 'plants', label: 'Arroser les plantes', start: w(-10, 1), rule: rule({ weekdays: [1] }), moments: [{ from: '12:00', to: '12:30' }], categories: ['tidying'], skipped: holidayWeekdays([1]), within: 'hours' },
      {
        key: 'fournil-point',
        label: 'Point d’avancement avec le Fournil',
        start: w(-10, 4),
        rule: rule({ weekdays: [4], until: w(4, 5) }),
        moments: [{ from: '11:00', to: '11:30' }],
        project: 'fournil',
        assignees: [ME],
        skipped: daysFrom(fair.from, fair.to).filter((day) => weekdayOfDate(day) === 4),
        within: 'hours',
      },
      { key: 'watch', label: 'Veille techno', start: w(-20, 2), rule: rule({ weekdays: [2] }), moments: [{ from: '08:30', to: '09:00' }], categories: ['learning'], archivedOn: on(-7) },
    ],
    alarms: [
      { label: 'Échéance : formulaire de commande sur mobile', type: 'REMINDER', start: on(1), time: '10:00', task: 'f-order-bug', project: 'fournil-dev' },
      { label: 'Relancer les devis en attente', type: 'REMINDER', rule: rule({ weekdays: [1] }), start: w(0, 1), time: '11:00', note: 'Voir l’onglet « Devis » de la facturation.' },
      { label: 'Préparer la déclaration de TVA', type: 'REMINDER', rule: rule({ frequency: 'MONTHLY', interval: 3, monthlyMode: 'WEEKDAY' }), start: addDays(vatDay, -2), time: '14:00', task: 'g-vat', project: 'atelier-admin' },
      { label: 'Pense à lancer un chrono', type: 'NOT_TRACKING', rule: rule({ weekdays: [1, 2, 3, 4, 5] }), start: w(-1, 1), time: '10:00' },
      { label: 'Chrono lancé depuis 2 h', type: 'TRACKING_DURATION', start: null, time: null, minutes: 120 },
      { label: 'Sauvegarde mensuelle du serveur', type: 'REMINDER', rule: rule({ frequency: 'MONTHLY', monthlyMode: 'DAY' }), start: w(-4, 5), time: '12:00', enabled: false },
    ],
    treasury: {
      accounts: [
        { key: 'bank', label: 'Compte courant pro', opening: 45000, openedOn: on(-180) },
        { key: 'savings', label: 'Livret pro', opening: 20000, openedOn: on(-180) },
      ],
      categories: [
        ...['Ventes', 'Subventions', 'Remboursements de frais', 'Divers (entrée)'].map((label) => ({ label })),
        ...['Prestations', 'Ventes de produits'].map((label) => ({ label, parent: 'Ventes' })),
        ...['Locaux', 'Salaires', 'Charges sociales', 'Impôts et taxes', 'Équipement', 'Frais de fonctionnement', 'Remboursements clients', 'Divers (sortie)'].map((label) => ({ label })),
        { label: 'Loyer', parent: 'Locaux' },
        { label: 'TVA', parent: 'Impôts et taxes' },
        ...['Matériel', 'Logiciels'].map((label) => ({ label, parent: 'Équipement' })),
        ...['Frais bancaires', 'Déplacements', 'Repas'].map((label) => ({ label, parent: 'Frais de fonctionnement' })),
      ],
      methods: [
        { label: 'Virement', incoming: true, outgoing: true },
        { label: 'Chèque', incoming: true, outgoing: true },
        { label: 'Prélèvement', incoming: false, outgoing: true },
        { label: 'Carte', incoming: false, outgoing: true },
        { label: 'Espèces', incoming: true, outgoing: true },
      ],
      counterparties: ['Agence immobilière du Centre', 'URSSAF', 'DGFiP', 'Banque Populaire', 'Agence de services et de paiement', 'SNCF', 'Boulanger'],
    },
    contexts: [
      { key: 'fair', label: 'Salon', color: '#be4bdb', periods: [{ from: fair.from, to: fair.to, label: 'Salon du numérique' }] },
      { key: 'seminar', label: 'Séminaire', color: '#fd7e14', periods: [{ from: seminar.from, to: seminar.to, label: 'Séminaire d’équipe' }] },
    ],
    budgets: [
      { category: 'Logiciels', amount: 100, from: on(-90), repeatEvery: 1 },
      { category: 'Repas', amount: 150, from: on(-90), repeatEvery: 1 },
      { category: 'Matériel', amount: 300, from: on(-90), repeatEvery: 3, member: 'hugo' },
      { category: 'Repas', amount: 400, from: fair.from, repeatEvery: null, context: 'fair' },
      { category: 'Prestations', direction: 'IN', amount: 6000, from: on(-90), repeatEvery: 1 },
    ],
    documents: [
      // Le Fournil: quote with a deposit, then the mock-ups invoiced once validated; the next one in draft.
      {
        key: 'q-fournil',
        type: 'QUOTE',
        client: 'fournil',
        project: 'fournil',
        date: w(-11, 2),
        label: 'Boutique en ligne avec retrait en boutique',
        introduction: 'Suite à notre rendez-vous, voici notre proposition pour la boutique en ligne du Fournil.',
        conclusion: 'Le planning détaillé sera validé ensemble lors de l’atelier de cadrage.',
        billingSchedule: 'Acompte à la commande, maquettes à leur validation, solde à la mise en ligne',
        depositPercent: 30,
        lines: [
          { section: 'Conception' },
          { item: 'Maquettes', quantity: 1 },
          { section: 'Réalisation' },
          { item: 'Journée de développement', quantity: 15 },
          { item: 'Formation', quantity: 1 },
          { section: 'Exploitation (première année)' },
          { item: 'Hébergement', quantity: 12 },
          { item: 'Nom de domaine', quantity: 1 },
        ],
        accepted: w(-10, 4),
      },
      { key: 'd-fournil', type: 'DEPOSIT_INVOICE', client: 'fournil', project: 'fournil', date: w(-10, 5), label: 'Acompte de 30 %', from: 'q-fournil', depositPercent: 30, payments: [{ on: w(-9, 3), share: 1 }] },
      {
        key: 'i-fournil-mockups',
        type: 'INVOICE',
        client: 'fournil',
        project: 'fournil',
        date: w(-6, 5),
        label: 'Maquettes validées',
        lines: [{ item: 'Maquettes', quantity: 1 }],
        payments: [{ on: w(-4, 2), share: 0.5 }],
        reminders: [
          { on: w(-3, 1), note: 'Relance par mail' },
          { on: w(-1, 2), note: 'Appel : solde promis sous quinzaine' },
        ],
      },
      { key: 'i-fournil-draft', type: 'INVOICE', client: 'fournil', project: 'fournil', date: on(-2), label: 'Développement : situation', lines: [{ item: 'Journée de développement', quantity: 6 }], draft: true },
      // Cabinet dentaire: the audit (a day credited back), the site, the maintenance (monthly, extra hours by the hour).
      {
        key: 'i-audit',
        type: 'INVOICE',
        client: 'cabinet',
        project: 'cabinet-audit',
        date: w(-24, 5),
        label: 'Audit de performance',
        lines: [
          { item: 'Journée de conseil', quantity: 2 },
          // The train to the second practice, paid by the agency (its movement), billed at cost.
          { item: 'Frais de déplacement', quantity: 1, unitPrice: 38.4, description: 'Aller-retour Lyon – Grenoble (cabinet secondaire)' },
        ],
        payments: [{ on: w(-23, 1), share: 1 }],
      },
      {
        key: 'c-audit',
        type: 'CREDIT_NOTE',
        client: 'cabinet',
        project: 'cabinet-audit',
        date: w(-23, 3),
        label: 'Avoir : journée de restitution annulée',
        from: 'i-audit',
        lines: [{ item: 'Journée de conseil', quantity: 1 }],
        payments: [{ on: w(-22, 5), share: 1 }],
      },
      {
        key: 'q-cabinet',
        type: 'QUOTE',
        client: 'cabinet',
        project: 'cabinet-site',
        date: w(-23, 2),
        label: 'Site du cabinet avec prise de rendez-vous',
        billingSchedule: 'En une fois, à la mise en ligne',
        lines: [
          { item: 'Maquettes', quantity: 1 },
          { item: 'Journée de développement', quantity: 10 },
        ],
        accepted: w(-22, 1),
      },
      { key: 'i-cabinet', type: 'INVOICE', client: 'cabinet', project: 'cabinet-site', date: w(-6, 4), label: 'Site du cabinet', from: 'q-cabinet', payments: [{ on: w(-4, 3), share: 1 }] },
      {
        key: 'i-maintenance',
        type: 'INVOICE',
        client: 'cabinet',
        project: 'cabinet-maintenance',
        date: w(-5, 1),
        label: 'Maintenance et hébergement',
        lines: [
          { item: 'Maintenance mensuelle', quantity: 1 },
          { item: 'Hébergement', quantity: 1 },
        ],
        payments: [{ on: w(-4, 1), share: 1 }],
        recurringFrom: w(-1, 1),
      },
      { key: 'i-extra', type: 'INVOICE', client: 'cabinet', project: 'cabinet-maintenance', date: on(-20), label: 'Interventions hors forfait', billsTime: true },
      // Les Ateliers du Rhône: the quote presented, waiting; an option drafted.
      {
        key: 'q-rhone',
        type: 'QUOTE',
        client: 'rhone',
        project: 'rhone-intranet',
        date: w(-2, 3),
        label: 'Intranet RH',
        depositAmount: 2000,
        lines: [
          { item: 'Journée de conseil', quantity: 2 },
          { item: 'Journée de développement', quantity: 18 },
          { item: 'Formation', quantity: 1 },
        ],
      },
      {
        key: 'q-rhone-option',
        type: 'QUOTE',
        client: 'rhone',
        project: 'rhone-intranet',
        date: on(-1),
        label: 'Intranet RH : option application mobile',
        lines: [
          { item: 'Maquettes', quantity: 1 },
          { item: 'Journée de développement', quantity: 10 },
        ],
        draft: true,
      },
      // Julie Fontaine: a first quote refused, a simpler one sent.
      {
        key: 'q-julie',
        type: 'QUOTE',
        client: 'julie',
        project: 'julie-portfolio',
        date: w(-12, 2),
        label: 'Portfolio en ligne',
        lines: [
          { item: 'Maquettes', quantity: 1 },
          { item: 'Journée de développement', quantity: 5 },
        ],
        refused: true,
      },
      {
        key: 'q-julie-simple',
        type: 'QUOTE',
        client: 'julie',
        project: 'julie-portfolio',
        date: w(-1, 3),
        label: 'Portfolio : formule simple',
        dueDate: addDays(w(-1, 3), 30),
        lines: [
          { item: 'Journée de développement', quantity: 3 },
          { item: 'Hébergement', quantity: 12 },
        ],
      },
      // Librairie: delivered and paid; a quote for an online shop left to expire, the shop closing.
      {
        key: 'q-librairie-shop',
        type: 'QUOTE',
        client: 'librairie',
        project: 'librairie-site',
        date: w(-20, 2),
        label: 'Boutique en ligne de la librairie',
        dueDate: w(-15, 2),
        lines: [
          { item: 'Maquettes', quantity: 1 },
          { item: 'Journée de développement', quantity: 8 },
        ],
      },
      {
        key: 'i-librairie',
        type: 'INVOICE',
        client: 'librairie',
        project: 'librairie-site',
        date: w(-25, 2),
        label: 'Site vitrine de la librairie',
        discountPercent: 5,
        lines: [
          { item: 'Maquettes', quantity: 1 },
          { item: 'Journée de développement', quantity: 4 },
        ],
        payments: [{ on: w(-23, 4), share: 1 }],
      },
    ],
    imported: [
      { key: 'fa-118', type: 'INVOICE', number: `FA-${yearOfDay(on(-300))}-118`, date: on(-300), dueDate: on(-270), client: 'cabinet', label: 'Site du cabinet : première version', net: 1500, vat: 300, settled: true },
      { key: 'fa-131', type: 'INVOICE', number: `FA-${yearOfDay(on(-195))}-131`, date: on(-195), dueDate: on(-165), client: 'cabinet', label: 'Hébergement et maintenance (année passée)', net: 600, vat: 120, settled: false, paidOn: on(-170) },
      { key: 'fa-07', type: 'INVOICE', number: `${yearOfDay(on(-240))}-07`, date: on(-240), clientName: 'Association Les Amis du Vélo', label: 'Affiche de la fête du vélo', net: 350, vat: 0, settled: true },
    ],
    entries: [
      // Every month: the office, the software, the bank, the salaries; every three months, the social charges.
      { account: 'bank', status: 'FORECAST', date: on(-175), label: 'Loyer du bureau', amount: -750, category: 'Loyer', method: 'Prélèvement', counterparty: 'Agence immobilière du Centre', monthly: 1 },
      { account: 'bank', status: 'FORECAST', date: on(-170), label: 'Abonnements logiciels', amount: -89, category: 'Logiciels', method: 'Carte', monthly: 1 },
      { account: 'bank', status: 'FORECAST', date: on(-178), label: 'Frais bancaires', amount: -18, category: 'Frais bancaires', method: 'Prélèvement', counterparty: 'Banque Populaire', monthly: 1 },
      { account: 'bank', status: 'FORECAST', date: on(-173), label: 'Salaires', amount: -5600, category: 'Salaires', method: 'Virement', monthly: 1 },
      { account: 'bank', status: 'FORECAST', date: on(-173), label: 'Rémunération de la gérante', amount: -2400, category: 'Salaires', method: 'Virement', monthly: 1 },
      { account: 'bank', status: 'FORECAST', date: on(-165), label: 'URSSAF', amount: -1450, category: 'Charges sociales', method: 'Prélèvement', counterparty: 'URSSAF', monthly: 3 },
      // Once.
      { account: 'bank', status: 'ACTUAL', date: w(-25, 4), label: 'Train Lyon – Grenoble pour l’audit', amount: -38.4, category: 'Déplacements', method: 'Carte', counterparty: 'SNCF' },
      { account: 'bank', status: 'ACTUAL', date: w(-15, 2), label: 'Écran 27 pouces pour Hugo', amount: -420, category: 'Matériel', method: 'Carte', counterparty: 'Boulanger' },
      { account: 'bank', status: 'ACTUAL', date: w(-2, 2), label: 'Déjeuner avec les Ateliers du Rhône', amount: -64, category: 'Repas', method: 'Carte', client: 'rhone', project: 'rhone-intranet' },
      { account: 'bank', status: 'ACTUAL', date: on(-10), label: 'Billets de train pour le salon', amount: -258, category: 'Déplacements', method: 'Carte', counterparty: 'SNCF', lines: [{ value: 100, percent: true, context: 'fair' }] },
      // Business cards with a QR code printed for the bakery, paid by the agency then refunded by it: linked.
      { key: 'qr-cards', account: 'bank', status: 'ACTUAL', date: w(-3, 2), label: 'Cartes QR du Fournil (avancées)', amount: -86.2, category: 'Divers (sortie)', method: 'Carte', project: 'fournil' },
      { account: 'bank', status: 'ACTUAL', date: w(-2, 3), label: 'Remboursement des cartes QR', amount: 86.2, category: 'Remboursements de frais', method: 'Virement', client: 'fournil', project: 'fournil', linkedTo: 'qr-cards' },
      // The team's spending: shared between members, in a context, a loan to a relation and its repayment.
      {
        account: 'bank',
        status: 'ACTUAL',
        date: seminar.from,
        label: 'Dîner du séminaire',
        amount: -186,
        category: 'Repas',
        method: 'Carte',
        // One share each, the manager's included.
        lines: [...['camille', 'hugo', 'ines'].map((member) => ({ value: -46.5, member, context: 'seminar' })), { value: -46.5, context: 'seminar' }],
      },
      { key: 'keyboard', account: 'bank', status: 'ACTUAL', date: on(-21), label: 'Clavier et souris pour Inès', amount: -139, category: 'Matériel', method: 'Carte', lines: [{ value: -139, member: 'ines', documents: ['keyboard-invoice'] }] },
      { account: 'bank', status: 'ACTUAL', date: on(-12), label: 'Courses pour la cuisine du bureau', amount: -64.3, category: 'Divers (sortie)', method: 'Carte', lines: [
          { label: 'Café', value: -20, member: 'camille' },
          { label: 'Le reste', value: -44.3 },
        ],
      },
      { account: 'bank', status: 'ACTUAL', date: on(-60), label: 'Prêt d’un vidéoprojecteur à Julien', amount: -300, category: 'Divers (sortie)', method: 'Virement', lines: [{ value: -300, relation: 'julien', loan: true }] },
      { account: 'bank', status: 'ACTUAL', date: on(-30), label: 'Julien rembourse la moitié du prêt', amount: 150, category: 'Divers (entrée)', method: 'Virement', lines: [{ value: 150, relation: 'julien', loan: true }] },
      { account: 'bank', status: 'ACTUAL', date: on(-45), label: 'Timbres avancés par le cabinet comptable', amount: -24, category: 'Divers (sortie)', method: 'Carte', lines: [{ value: -24, relation: 'comptable' }] },
      {
        account: 'bank',
        status: 'FORECAST',
        date: fair.from,
        label: 'Hôtel du salon',
        amount: -360,
        category: 'Déplacements',
        method: 'Carte',
        lines: [
          { label: 'Chambre d’Inès', value: 50, percent: true, member: 'ines', context: 'fair' },
          { label: 'Ma chambre', value: 50, percent: true, context: 'fair' },
        ],
      },
      {
        account: 'bank',
        status: 'FORECAST',
        date: addDays(fair.from, 1),
        label: 'Repas du salon',
        amount: -160,
        category: 'Repas',
        method: 'Carte',
        lines: [
          { value: -80, member: 'ines', context: 'fair' },
          { value: -80, context: 'fair' },
        ],
      },
      // Coming.
      { account: 'bank', status: 'FORECAST', date: vatDay, label: 'TVA trimestrielle', amount: -1850, category: 'TVA', method: 'Prélèvement', counterparty: 'DGFiP' },
      { account: 'bank', status: 'FORECAST', date: on(40), label: 'Ordinateur portable pour Inès', amount: -1450, category: 'Matériel', method: 'Carte', counterparty: 'Boulanger' },
      { account: 'bank', status: 'FORECAST', date: on(60), label: 'Aide à l’embauche d’une alternante', amount: 3000, category: 'Subventions', method: 'Virement', counterparty: 'Agence de services et de paiement' },
    ],
  };
  scenario.times = proTimes(today, scenario.tasks);
  return scenario;
}

/**
 * Time spent in the agency, project by project, on the days before today: each entry on a task open that day.
 * @param {string} today Today, YYYY-MM-DD.
 * @param {readonly DemoTask[]} tasks Tasks of the story.
 * @returns {DemoTime[]} Time entries.
 */
function proTimes(today: string, tasks: readonly DemoTask[]): DemoTime[] {
  const on = relativeDay(today);
  const w = weekDay(today);
  const { seminar } = proPeriods(today);
  const away = daysFrom(seminar.from, seminar.to);
  const byKey = new Map(tasks.map((task) => [task.key, task]));
  /**
   * Whether a task is worked on a day: begun (its start, if any) and not closed before.
   * @param {string} key Task.
   * @param {string} day Day.
   * @returns {boolean} Open that day.
   */
  const open = (key: string, day: string): boolean => {
    const task = byKey.get(key);
    return Boolean(task) && (!task!.start || task!.start <= day) && (!task!.closedOn || day <= task!.closedOn);
  };
  const context = { today, away, open };
  const flexible: DemoTime[] = [
    // Le Fournil: mock-ups, then the development in sprints.
    ...workTimes(
      { project: 'fournil-design', from: w(-10, 1), to: w(-6, 5), tasks: ['f-kickoff', 'f-home-mockups', 'f-order-mockups', 'f-mobile-mockups', 'f-brand'], descriptions: ['Maquettes', 'Atelier avec le client', 'Corrections après retours'], every: 1, shift: 0, afternoon: false },
      context,
    ),
    ...workTimes({ project: 'fournil-dev', from: w(-4, 1), to: w(-3, 5), tasks: ['f-setup', 'f-catalog', 'f-home'], descriptions: ['Développement', 'Intégration', 'Revue de code'], every: 1, shift: 0, afternoon: true }, context),
    ...workTimes(
      { project: 'fournil-dev', from: w(-2, 1), to: w(-1, 5), tasks: ['f-cart', 'f-payment', 'f-product-pages', 'f-price-bug'], descriptions: ['Développement', 'Corrections après recette', 'Tests sur mobile'], every: 1, shift: 0, afternoon: true },
      context,
    ),
    ...workTimes({ project: 'fournil-dev', from: w(0, 1), to: w(1, 5), tasks: ['f-pickup', 'f-payment', 'f-banner'], descriptions: ['Développement', 'Revue de code'], every: 1, shift: 0, afternoon: true }, context),
    ...workTimes({ project: 'fournil-launch', from: w(0, 1), to: w(1, 5), tasks: ['f-product-sheets'], descriptions: ['Rédaction des descriptions des produits'], every: 2, shift: 0, afternoon: false }, context),
    // Cabinet dentaire: the audit, the site, then the maintenance (a little every week).
    ...workTimes({ project: 'cabinet-audit', from: w(-25, 1), to: w(-24, 5), tasks: ['a-measure', 'a-report'], descriptions: ['Mesures et analyse', 'Rédaction du rapport'], every: 1, shift: 0, afternoon: false }, context),
    ...workTimes(
      { project: 'cabinet-site', from: w(-22, 1), to: w(-6, 4), tasks: ['c-mockups', 'c-pages', 'c-booking', 'c-launch'], descriptions: ['Maquettes', 'Intégration', 'Prise de rendez-vous en ligne', 'Mise en ligne'], every: 3, shift: 1, afternoon: false },
      context,
    ),
    ...workTimes({ project: 'cabinet-maintenance', from: w(-5, 1), to: on(-1), tasks: ['m-updates', 'm-backup'], descriptions: ['Mises à jour et vérifications', 'Support par téléphone'], every: 5, shift: 2, afternoon: true }, context),
    // Librairie: its site, before the shop closed.
    ...workTimes({ project: 'librairie-site', from: w(-32, 1), to: w(-26, 4), tasks: ['l-mockups', 'l-site'], descriptions: ['Maquettes', 'Intégration et mise en ligne'], every: 2, shift: 0, afternoon: true }, context),
    // The agency: its own site until it was paused, its management every Friday morning.
    ...workTimes({ project: 'atelier-site', from: w(-12, 1), to: w(-8, 5), tasks: ['s-references'], descriptions: ['Page « Références »'], every: 4, shift: 1, afternoon: true }, context),
    // A code review shared between two tasks.
    { project: 'fournil-dev', tasks: ['f-payment', 'f-product-pages'], day: w(-1, 3), at: MORNING[0], minutes: 60, description: 'Revue de code croisée' },
    ...daysFrom(w(-12, 5), on(-1))
      .filter((day) => weekdayOfDate(day) === 5 && !away.includes(day))
      .map((day) => ({ project: 'atelier-admin', tasks: [], day, at: MORNING[0], minutes: 60, description: 'Comptabilité et administratif' })),
  ];
  const workdays = daysFrom(w(-4, 1), on(-1)).filter((day) => weekdayOfDate(day) <= 5 && !away.includes(day));
  return [
    // The stand-ups of the Fournil, timed from their occurrences (three out of four), 09:00–09:15.
    ...workdays
      .filter((_day, index) => index % 4 !== 3)
      .map((day) => ({ project: 'fournil', tasks: [], day, at: '09:00', minutes: 15, description: 'Stand-up', event: { key: 'stand-up', occurrence: day } })),
    // The mail picked up the last five working days, 09:16–09:26 (its moment 09:00–09:30).
    ...workdays.slice(-5).map((day) => ({ routine: 'mail', tasks: [], day, at: '09:16', minutes: 10, description: 'Courrier' })),
    // The rest from 09:30 in the morning and from 14:00 in the afternoon, one after the other.
    ...packed(flexible),
  ];
}

/**
 * Times of a day placed one after the other in their half-day (from 09:30 until 12:30, from 14:00 until 18:00), never
 * over each other: one that no longer fits is shortened (30 minutes at least) or left out.
 * @param {readonly DemoTime[]} times Times, each in its half-day by its start.
 * @returns {DemoTime[]} Times placed.
 */
function packed(times: readonly DemoTime[]): DemoTime[] {
  const cursors = new Map<string, number>();
  return times.flatMap((time) => {
    const [from, to] = time.at < AFTERNOON[0] ? ['09:30', MORNING[1]] : AFTERNOON;
    const key = `${time.day} ${from}`;
    const start = cursors.get(key) ?? timeToMinutes(from);
    const minutes = Math.min(time.minutes, timeToMinutes(to) - start);
    if (minutes < 30) return [];
    cursors.set(key, start + minutes);
    return [{ ...time, at: minutesToTime(start), minutes }];
  });
}
