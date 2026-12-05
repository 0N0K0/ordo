import { describe, expect, it } from 'vitest';
import { addDays, clientDetailsSchema, companyProfileSchema } from '@ordo/shared';
import { DEMO_COMPANY_PROFILE, legalIds } from '../prisma/fixtures/accounting';
import { demoScenario, scenarioIssues } from '../prisma/fixtures/coherence';
import { parisAt } from '../prisma/fixtures/scenario';

// The demo data (`npm run db:seed`) tell one story: checked on their data alone, whatever the day they are loaded
// (every weekday, the turn of a month and of a year), early in the morning and late at night.

/**
 * Days the demo may be loaded on: a whole week, the end of a month, the end of a year, a leap day, the two changes of
 * hour, and a day whose monthly movements start on a 31st (173 days before it).
 */
const DAYS = [...Array.from({ length: 7 }, (_, index) => addDays('2026-12-07', index)), '2027-01-31', '2026-12-31', '2028-02-29', '2027-06-30', '2027-03-28', '2027-10-31', addDays('2026-01-31', 173)];

describe('données de démo', () => {
  for (const today of DAYS) {
    for (const hour of [6, 23]) {
      it(`hold together when loaded on ${today} at ${hour}:00`, () => {
        const { pro, perso } = demoScenario(today);
        const now = parisAt(today, hour);
        expect(scenarioIssues(pro, today, now)).toEqual([]);
        expect(scenarioIssues(perso, today, now)).toEqual([]);
      });
    }
  }

  it('keep each workspace to its own people, projects and tasks', () => {
    const { pro, perso } = demoScenario('2026-12-07');
    // The other workspace's people and projects are unknown to a workspace: a reference to them is a problem.
    const crossed = { ...perso, tasks: [{ ...perso.tasks[0], assignees: [pro.people[0].key] }] };
    expect(scenarioIssues(crossed, '2026-12-07', parisAt('2026-12-07', 12))).not.toEqual([]);
  });

  it('give the agency and its clients legal identifiers the services accept', () => {
    expect(companyProfileSchema.partial().safeParse(DEMO_COMPANY_PROFILE).error?.issues ?? []).toEqual([]);
    for (const client of demoScenario('2026-12-07').pro.clients) {
      if (!client.sirenStem) continue;
      const { siren, siret } = legalIds(client.sirenStem);
      expect(clientDetailsSchema.shape.siren.safeParse(siren).success, client.key).toBe(true);
      expect(clientDetailsSchema.shape.siret.safeParse(siret).success, client.key).toBe(true);
    }
  });
});
