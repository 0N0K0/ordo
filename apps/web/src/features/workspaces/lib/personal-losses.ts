import { capitalize } from '../../../lib/format';
import { countOf, countWith } from '../../../lib/text';
import type { PersonalSwitchLosses } from '../api';

/**
 * Risks of the confirmation of a workspace becoming personal: what its dashboards lose (no invoicing there), counted.
 * @param {string} label Label of the workspace.
 * @param {PersonalSwitchLosses} losses Numbers.
 * @returns {string} Risks.
 */
export function personalSwitchRisks(label: string, losses: PersonalSwitchLosses): string {
  const start = `L’espace « ${label} » devient personnel : il n’a plus de facturation.`;
  const { dashboards, charts, trimmedCharts } = losses;
  const deleted = [
    dashboards > 0 && `${countWith(dashboards, 'tableau de bord de la facturation', ['son', 'ses'], 'tableaux de bord de la facturation')} (avec ${dashboards > 1 ? 'leurs' : 'ses'} graphiques)`,
    charts > 0 && countWith(charts, 'graphique de facturation', ['son', 'ses'], 'graphiques de facturation'),
  ].filter((part): part is string => Boolean(part));
  const parts: string[] = [];
  if (deleted.length) parts.push(`${deleted.join(' et ')} ${dashboards + charts > 1 ? 'seront supprimés' : 'sera supprimé'}`);
  // « autre » only beside charts deleted.
  const word = charts > 0 ? ['autre graphique', 'autres graphiques'] : ['graphique', 'graphiques'];
  if (trimmedCharts > 0) parts.push(`${countOf(trimmedCharts, word[0], word[1])} ${trimmedCharts > 1 ? 'perdront leurs' : 'perdra ses'} jeux de données de facturation`);
  return `${start} ${capitalize(parts.join(' ; '))}.`;
}

/**
 * Whether a workspace becoming personal loses anything (its change is confirmed then).
 * @param {PersonalSwitchLosses} losses Numbers.
 * @returns {boolean} Something is lost.
 */
export const losesSomething = (losses: PersonalSwitchLosses): boolean => losses.dashboards + losses.charts + losses.trimmedCharts > 0;
