import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { unscopedPrisma } from '../src/db';
import { MIGRATION_TEST_TIMEOUT } from './migration-run';

// The migration that writes the task filters of the dashboard charts in the words of the task table: its own SQL
// functions (read from the migration file, never copied here) applied to known configurations, in one transaction
// rolled back (the functions live in the session; no row is read or written).

/** The migration, as the database runs it. */
const MIGRATION = readFileSync(fileURLToPath(new URL('../prisma/migrations/20261208160000_chart_task_filters_table_words/migration.sql', import.meta.url)), 'utf8');

/** Its `CREATE FUNCTION` statements, in their order (each ends at its closing `$$;`). */
const FUNCTIONS = MIGRATION.match(/CREATE FUNCTION[\s\S]*?\$\$;/g) ?? [];

/** Thrown to roll the transaction back once the configurations are read. */
class RolledBack extends Error {}

/**
 * Configurations once written by the migration's functions (its main filter, then each data set's).
 * @param {object[]} configs Stored configurations.
 * @returns {Promise<unknown[]>} Configurations as the migration leaves them.
 */
async function migrated(configs: object[]): Promise<unknown[]> {
  let result: unknown[] = [];
  await unscopedPrisma
    .$transaction(async (tx) => {
      for (const statement of FUNCTIONS) await tx.$executeRawUnsafe(statement);
      const rows = await tx.$queryRawUnsafe<{ config: unknown }[]>(
        `SELECT (CASE WHEN jsonb_typeof(c.config -> 'datasets') = 'array' THEN jsonb_set(pg_temp.with_table_words(c.config), '{datasets}', (
           SELECT COALESCE(jsonb_agg(pg_temp.with_table_words(t.dataset) ORDER BY t.position), '[]'::jsonb)
           FROM jsonb_array_elements(c.config -> 'datasets') WITH ORDINALITY AS t(dataset, position)))
         ELSE pg_temp.with_table_words(c.config) END) AS config
         FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS c(config, n) ORDER BY c.n`,
        JSON.stringify(configs),
      );
      result = rows.map((row) => row.config);
      throw new RolledBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RolledBack)) throw error;
    });
  return result;
}

/**
 * A condition of a filter.
 * @param {string} field Field.
 * @param {string} operator Operator.
 * @param {unknown} [value] Value. Optional.
 * @returns {object} Condition.
 */
const condition = (field: string, operator: string, value?: unknown) => ({ type: 'condition', id: `${field}-${operator}`, field, operator, ...(value === undefined ? {} : { value }) });

/**
 * A group of a filter.
 * @param {object[]} children Children.
 * @returns {object} Group.
 */
const group = (...children: object[]) => ({ type: 'group', id: 'g', combinator: 'and', children });

describe('migration des filtres de tâches des graphiques', { timeout: MIGRATION_TEST_TIMEOUT }, () => {
  it('finds its functions in the migration file', () => {
    expect(FUNCTIONS).toHaveLength(3);
  });

  it('renames the fields, translates the operators at any depth, in the data sets too, and keeps the rest', async () => {
    const before = {
      source: 'tasks',
      filter: group(condition('dependsOn', 'anyOf', ['t1']), group(condition('project', 'inTree', ['p1']), condition('sprint', 'current')), condition('title', 'contains', 'x')),
      datasets: [{ id: 'd1', filter: group(condition('parent', 'notIn', ['t2']), condition('trackedHours', 'gt', 2), condition('status', 'in', ['s1'])) }],
    };
    const [after] = await migrated([before]);
    expect(after).toEqual({
      source: 'tasks',
      filter: group(
        { ...condition('dependsOn', 'anyOf', ['t1']), field: 'blockedBy' },
        group({ ...condition('project', 'inTree', ['p1']), operator: 'anyOf' }, { ...condition('sprint', 'current'), operator: 'anyOf', value: ['current'] }),
        // A field the task table no longer has stays as it is.
        condition('title', 'contains', 'x'),
      ),
      datasets: [
        {
          id: 'd1',
          filter: group({ ...condition('parent', 'notIn', ['t2']), operator: 'noneOf' }, { ...condition('trackedHours', 'gt', 2), field: 'trackedTime' }, condition('status', 'in', ['s1'])),
        },
      ],
    });
  });

  it('leaves a filter already in the words of the task table as it is (replayed: no change)', async () => {
    const [once] = await migrated([{ filter: group(condition('blocks', 'anyOf', ['t1']), condition('sprint', 'previous')), datasets: [] }]);
    const [twice] = await migrated([once as object]);
    expect(twice).toEqual(once);
  });

  it('leaves a configuration without a filter group as it is', async () => {
    const configs = [{ source: 'treasury' }, { source: 'tasks', filter: null }];
    expect(await migrated(configs)).toEqual(configs);
  });
});
