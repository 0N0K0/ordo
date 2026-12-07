-- One label per treasury account in a workspace (archived ones included), as the other lists of the workspace: a
-- label another account has is refused (« Un compte porte déjà ce libellé. »).
--
-- Accounts that already share a label keep theirs for the first one (by position, then creation) and get a number
-- after it for the others (« Compte courant (2) »), the first one free; nothing else changes. Running this twice does
-- nothing more the second time (the index exists). PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first: the labels shared by several accounts of a workspace, and how many (none expected).
--
--   SELECT "workspaceId", label, count(*) AS accounts FROM "TreasuryAccount" GROUP BY "workspaceId", label HAVING count(*) > 1;

DO $$
DECLARE
  account RECORD;
  candidate TEXT;
  n INTEGER;
BEGIN
  FOR account IN
    SELECT id, "workspaceId", label FROM (
      SELECT id, "workspaceId", label, row_number() OVER (PARTITION BY "workspaceId", label ORDER BY position, "createdAt", id) AS rank
      FROM "TreasuryAccount"
    ) AS ranked
    WHERE rank > 1
    ORDER BY "workspaceId", label, rank
  LOOP
    n := 2;
    LOOP
      -- Cut to keep its 250 characters with its number.
      candidate := left(account.label, 250 - length(' (' || n || ')')) || ' (' || n || ')';
      EXIT WHEN NOT EXISTS (SELECT 1 FROM "TreasuryAccount" WHERE "workspaceId" = account."workspaceId" AND label = candidate);
      n := n + 1;
    END LOOP;
    UPDATE "TreasuryAccount" SET label = candidate WHERE id = account.id;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "TreasuryAccount_workspaceId_label_key" ON "TreasuryAccount"("workspaceId", "label");
