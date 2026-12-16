import { describe, expect, it } from 'vitest';
import { losesSomething, personalSwitchRisks } from '../src/features/workspaces/lib/personal-losses';

// The confirmation of a workspace becoming personal counts what its dashboards lose (`docs/features/cross-cutting/workspaces.md`).

const START = 'L’espace « Atelier » devient personnel : il n’a plus de facturation.';

describe('personalSwitchRisks', () => {
  it('counts the dashboards and charts deleted and the charts that lose data sets', () => {
    expect(personalSwitchRisks('Atelier', { dashboards: 2, charts: 1, trimmedCharts: 3 })).toBe(
      `${START} Ses 2 tableaux de bord de la facturation (avec leurs graphiques) et son graphique de facturation seront supprimés ; 3 autres graphiques perdront leurs jeux de données de facturation.`,
    );
  });

  it('agrees with one alone', () => {
    expect(personalSwitchRisks('Atelier', { dashboards: 1, charts: 0, trimmedCharts: 0 })).toBe(`${START} Son tableau de bord de la facturation (avec ses graphiques) sera supprimé.`);
    expect(personalSwitchRisks('Atelier', { dashboards: 0, charts: 0, trimmedCharts: 1 })).toBe(`${START} 1 graphique perdra ses jeux de données de facturation.`);
    expect(personalSwitchRisks('Atelier', { dashboards: 2, charts: 0, trimmedCharts: 3 })).toBe(
      `${START} Ses 2 tableaux de bord de la facturation (avec leurs graphiques) seront supprimés ; 3 graphiques perdront leurs jeux de données de facturation.`,
    );
  });
});

describe('losesSomething', () => {
  it('tells whether anything goes', () => {
    expect(losesSomething({ dashboards: 0, charts: 0, trimmedCharts: 0 })).toBe(false);
    expect(losesSomething({ dashboards: 0, charts: 0, trimmedCharts: 1 })).toBe(true);
  });
});
