import { countWith, elides } from '../../../lib/text';
import type { ProjectLosses } from '../api';

/** Gender of the word of a kind: its determiner for one (« son jalon », « sa vue »). */
type Gender = 'm' | 'f';

/** One kind counted: its word for one, its plural when not with an « s », its gender. */
interface LossWord {
  kind: keyof ProjectLosses;
  word: string;
  many?: string;
  gender: Gender;
}

/** What is deleted with the projects, in the order of the confirmation. */
const DELETED: LossWord[] = [
  { kind: 'milestones', word: 'jalon', gender: 'm' },
  { kind: 'sprints', word: 'sprint', gender: 'm' },
  { kind: 'githubLinks', word: 'lien GitHub', many: 'liens GitHub', gender: 'm' },
  { kind: 'views', word: 'vue', gender: 'f' },
  { kind: 'dashboards', word: 'tableau de bord', many: 'tableaux de bord', gender: 'm' },
  { kind: 'resources', word: 'ressource', gender: 'f' },
  { kind: 'mails', word: 'mail lié', many: 'mails liés', gender: 'm' },
  { kind: 'mailSearches', word: 'dossier de recherche de mails', many: 'dossiers de recherche de mails', gender: 'm' },
  { kind: 'times', word: 'temps passé rattaché à rien d’autre (non facturé)', many: 'temps passés rattachés à rien d’autre (non facturés)', gender: 'm' },
];

/** What leaves the projects and stays without project, in the order of the confirmation (tasks first, apart). */
const KEPT: LossWord[] = [
  { kind: 'routines', word: 'routine', gender: 'f' },
  { kind: 'events', word: 'évènement', gender: 'm' },
  { kind: 'alarms', word: 'alarme', gender: 'f' },
  { kind: 'lists', word: 'liste', gender: 'f' },
  { kind: 'shoppingLists', word: 'liste d’achats', many: 'listes d’achats', gender: 'f' },
  { kind: 'shoppingOrders', word: 'commande', gender: 'f' },
  { kind: 'documents', word: 'document de facturation', many: 'documents de facturation', gender: 'm' },
  { kind: 'treasuryEntries', word: 'mouvement de trésorerie', many: 'mouvements de trésorerie', gender: 'm' },
  { kind: 'scheduledMails', word: 'envoi programmé', many: 'envois programmés', gender: 'm' },
];

/**
 * Determiners of a count of the projects deleted: « son » / « sa » / « ses » for one project (« son » before a
 * feminine word that elides: « son alarme »), « leur » / « leurs » for several.
 * @param {string} word Word, in the singular.
 * @param {Gender} gender Gender of the word.
 * @param {boolean} many Several projects.
 * @returns {[string, string]} Determiner of one and of several.
 */
const determiners = (word: string, gender: Gender, many: boolean): [string, string] => (many ? ['leur', 'leurs'] : [gender === 'f' && !elides(word) ? 'sa' : 'son', 'ses']);

/**
 * A count and its word, after the determiner of the projects (« ses 3 jalons », « leur lien GitHub »).
 * @param {number} count Count.
 * @param {LossWord} loss Word of the kind.
 * @param {boolean} many Several projects.
 * @returns {string} Text.
 */
const counted = (count: number, { word, many: plural, gender }: LossWord, many: boolean): string => countWith(count, word, determiners(word, gender, many), plural);

/**
 * What the deletion of projects takes with them and what leaves them, counted, as the two lists of its confirmation;
 * a kind without any is left out.
 * @param {ProjectLosses} losses Numbers.
 * @param {boolean} many Several projects deleted (a project with its sub-projects, the projects of a client).
 * @returns {{ deleted: string[], kept: string[] }} Items deleted with them (« ses 3 jalons »…), items left without project (« ses 12 tâches (…) »…).
 */
export function projectLossItems(losses: ProjectLosses, many: boolean): { deleted: string[]; kept: string[] } {
  const deleted = DELETED.filter(({ kind }) => losses[kind] > 0).map((loss) => counted(losses[loss.kind], loss, many));
  const { comments, times, tasks, keptTimes } = losses;
  if (comments > 0) deleted.push(`${countWith(comments, 'commentaire', ['le', 'les'])} de ${times > 1 ? 'ces temps' : 'ce temps'}`);
  const kept: string[] = [];
  if (tasks > 0) {
    const task = counted(tasks, { kind: 'tasks', word: 'tâche', gender: 'f' }, many);
    kept.push(
      tasks > 1
        ? `${task} (elles perdent leur numéro, leur jalon, leurs sprints, leur lien GitHub et leurs liens avec les tâches restées dans un projet)`
        : `${task} (elle perd son numéro, son jalon, ses sprints, son lien GitHub et ses liens avec les tâches restées dans un projet)`,
    );
  }
  kept.push(...KEPT.filter(({ kind }) => losses[kind] > 0).map((loss) => counted(losses[loss.kind], loss, many)));
  // « autres » only beside the times deleted.
  if (keptTimes > 0) kept.push(counted(keptTimes, times > 0 ? { kind: 'keptTimes', word: 'autre temps passé', many: 'autres temps passés', gender: 'm' } : { kind: 'keptTimes', word: 'temps passé', many: 'temps passés', gender: 'm' }, many));
  return { deleted, kept };
}
