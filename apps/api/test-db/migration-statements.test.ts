import { describe, expect, it } from 'vitest';
import { statementsOf } from './migration-run';

// The statements of a migration that adds a value to an enum, run one by one (`migrationsRun` of
// `test-db/migration-run.ts`): split on the semicolons outside comments, quoted texts and names, and dollar-quoted bodies.

describe('commandes d’une migration', () => {
  it('splits on the semicolons outside comments, quotes and dollar-quoted bodies, without the transaction', () => {
    const sql = `-- A comment; not a statement.
BEGIN;
ALTER TYPE "Kind" ADD VALUE 'a;b'; -- after; a comment
COMMENT ON TABLE "Item" IS 'it''s; quoted';
/* block; comment */
CREATE FUNCTION f() RETURNS trigger AS $body$ BEGIN RETURN NEW; END; $body$ LANGUAGE plpgsql;
DO $$ BEGIN PERFORM 1; END $$;
ALTER TABLE "Odd;Name" ADD COLUMN "x" TEXT;
COMMIT;
`;
    expect(statementsOf(sql)).toEqual([
      `ALTER TYPE "Kind" ADD VALUE 'a;b'`,
      `COMMENT ON TABLE "Item" IS 'it''s; quoted'`,
      'CREATE FUNCTION f() RETURNS trigger AS $body$ BEGIN RETURN NEW; END; $body$ LANGUAGE plpgsql',
      'DO $$ BEGIN PERFORM 1; END $$',
      'ALTER TABLE "Odd;Name" ADD COLUMN "x" TEXT',
    ]);
  });
});
