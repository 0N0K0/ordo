import { beforeEach, describe, expect, it } from 'vitest';
import type { Request, Response } from 'express';
import { defaultChartConfig, EMPTY_MAIL_SEARCH } from '@ordo/shared';
import { createAccount } from '../src/services/treasury/treasury';
import { createCategory } from '../src/services/categories/categories';
import { createEntry, EMPTY_ENTRY, parisAt } from '../prisma/fixtures/factories';
import { schema } from '../src/graphql/schema';
import type { Context } from '../src/graphql/context';
import { runInWorkspace, type WorkspaceScope } from '../src/workspace-context';
import { execute, parse } from '../test/schema-graphql';
import { freezeAt, freshWorkspace } from './database';

// A mutation that creates an item gives it back as saved, with the fields the request asks for, never its id alone
// (`docs/business-rules/cross-cutting/errors.md`, `reloaded`).

/** An item given back by a mutation: its id and the fields asked for. */
type Item = { id: string } & Record<string, unknown>;

let workspace: WorkspaceScope;

/** A signed-in request of the workspace (the session is only checked to be there). */
const context = { req: {} as Request, res: {} as Response, session: {} as Context['session'], enteredWorkspace: null } satisfies Context;

/**
 * Runs a GraphQL request in the workspace of the test, refused on any error.
 * @param {string} source Request.
 * @param {Record<string, unknown>} [variables] Its variables. Optional.
 * @returns {Promise<Record<string, Item>>} Its data: each mutation's item.
 */
async function request(source: string, variables: Record<string, unknown> = {}): Promise<Record<string, Item>> {
  const result = await runInWorkspace(workspace, async () => execute({ schema, document: parse(source), variableValues: variables, contextValue: context }));
  expect(result.errors).toBeUndefined();
  return result.data as Record<string, Item>;
}

beforeEach(async () => {
  freezeAt(parisAt('2026-11-02', 9));
  workspace = await freshWorkspace();
});

describe('mutations de création', () => {
  it('give the item created as saved: an account, a dashboard and its charts (copied, moved), a search folder', async () => {
    const { createTreasuryAccount: account } = await request(
      'mutation ($input: TreasuryAccountInput!) { createTreasuryAccount(input: $input) { id label openingBalance } }',
      { input: { label: 'Banque', openingBalance: 12.5, openingDate: '2026-01-01' } },
    );
    expect(account).toMatchObject({ label: 'Banque', openingBalance: 12.5 });

    const { createDashboard: dashboard } = await request('mutation { createDashboard(label: "Suivi", section: GENERAL) { id label section } }');
    expect(dashboard).toMatchObject({ label: 'Suivi', section: 'GENERAL' });
    const { createDashboardChart: chart } = await request(
      'mutation ($dashboardId: ID!, $input: DashboardChartInput!) { createDashboardChart(dashboardId: $dashboardId, input: $input) { id dashboardId label } }',
      { dashboardId: dashboard.id, input: { label: 'Tâches', config: defaultChartConfig('tasks'), wide: false } },
    );
    expect(chart).toMatchObject({ dashboardId: dashboard.id, label: 'Tâches' });
    const { duplicateDashboardChart: copy } = await request('mutation ($id: ID!) { duplicateDashboardChart(id: $id) { id dashboardId label } }', { id: chart.id });
    expect(copy).toMatchObject({ dashboardId: dashboard.id, label: 'Tâches' });
    expect(copy.id).not.toBe(chart.id);
    const { createDashboard: other } = await request('mutation { createDashboard(label: "Autre", section: GENERAL) { id } }');
    const { transferDashboardChart: target } = await request('mutation ($id: ID!, $dashboardId: ID) { transferDashboardChart(id: $id, dashboardId: $dashboardId) { id label charts { id } } }', {
      id: copy.id,
      dashboardId: other.id,
    });
    expect(target).toEqual({ id: other.id, label: 'Autre', charts: [{ id: copy.id }] });

    const { createMailSearch: search } = await request('mutation ($input: MailSearchInput!) { createMailSearch(input: $input) { id label } }', {
      input: { ...EMPTY_MAIL_SEARCH, label: 'Chantier' },
    });
    expect(search).toMatchObject({ label: 'Chantier' });
  });

  it('give the item each one is about, not another: a member turned into a relation and back (the same contributor), a forecast realized into an entry (that entry), a context, a budget', async () => {
    const { addTreasuryMember: paul } = await request('mutation { addTreasuryMember(name: "Paul") { id name } }');
    const { turnTreasuryMemberIntoRelation: relation } = await request('mutation ($id: ID!) { turnTreasuryMemberIntoRelation(contributorId: $id) { id name contributorId } }', { id: paul.id });
    expect(relation).toMatchObject({ name: 'Paul', contributorId: paul.id });
    const { turnTreasuryRelationIntoMember: member } = await request('mutation ($id: ID!) { turnTreasuryRelationIntoMember(id: $id) { id name } }', { id: relation.id });
    expect(member).toEqual({ id: paul.id, name: 'Paul' });

    const { card, forecast, categoryId } = await runInWorkspace(workspace, async () => {
      const accountId = (await createAccount({ label: 'Compte courant', openingBalance: 0, openingDate: '2026-10-01' })).id;
      const entry = { ...EMPTY_ENTRY, accountId, categoryIds: [], methodId: null };
      return {
        card: await createEntry({ ...entry, status: 'ACTUAL', date: '2026-11-30', label: 'Prélèvement carte', amount: -1000 }),
        forecast: await createEntry({ ...entry, status: 'FORECAST', date: '2026-11-05', label: 'Loyer', amount: -800 }),
        categoryId: (await createCategory({ label: 'Loyer', parentId: null, forTreasury: true })).id,
      };
    });
    const { realizeTreasuryForecast: into } = await request(
      'mutation ($id: ID!, $intoEntryId: ID) { realizeTreasuryForecast(id: $id, occurrence: "2026-11-05", date: "2026-11-05", amount: -800, intoEntryId: $intoEntryId) { id status label } }',
      { id: forecast.id, intoEntryId: card.id },
    );
    expect(into).toEqual({ id: card.id, status: 'ACTUAL', label: 'Prélèvement carte' });

    const { saveTreasuryContext: context } = await request('mutation { saveTreasuryContext(input: { label: "Vacances", color: "#fab005" }) { id label color } }');
    expect(context).toMatchObject({ label: 'Vacances', color: '#fab005' });
    const { createTreasuryBudget: budget } = await request('mutation ($input: TreasuryBudgetInput!) { createTreasuryBudget(input: $input) { id month amount contextId } }', {
      input: { month: '2026-11', categoryIds: [categoryId], amount: -300, contextId: context.id },
    });
    expect(budget).toMatchObject({ month: '2026-11', amount: -300, contextId: context.id });
  });
});
