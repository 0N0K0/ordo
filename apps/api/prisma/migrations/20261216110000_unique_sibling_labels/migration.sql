-- A label is unique among its siblings: a project among the projects of its parent (a root project among the root
-- projects of its client, or among those without client), a list among the lists of its workspace (archived ones
-- included). Labels already taken twice are made unique first, nothing lost: the first one (by position, then date of
-- creation) keeps its label, the next ones get the first free « (2) », « (3) »… (the label cut to stay within 250
-- characters).
BEGIN;

-- First free label « label (n) » among the rows of `taken`, n from 2, the label cut so that it stays within 250 characters.
CREATE FUNCTION pg_temp.free_label(label text, taken text[]) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  n integer := 2;
  candidate text;
BEGIN
  LOOP
    candidate := rtrim(left(label, 250 - length(' (' || n || ')'))) || ' (' || n || ')';
    IF NOT candidate = ANY(taken) THEN
      RETURN candidate;
    END IF;
    n := n + 1;
  END LOOP;
END
$$;

-- Projects: the second and next of each label among siblings renamed, one by one (a new label is seen by the next ones).
CREATE FUNCTION pg_temp.unique_project_labels() RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  twin record;
BEGIN
  FOR twin IN
    SELECT "id", "workspaceId", "parentId", "clientId", "label"
    FROM (
      SELECT "id", "workspaceId", "parentId", "clientId", "label",
             row_number() OVER (PARTITION BY "workspaceId", "parentId", CASE WHEN "parentId" IS NULL THEN "clientId" END, "label" ORDER BY "position", "createdAt", "id") AS rank
      FROM "Project"
    ) AS ranked
    WHERE rank > 1
    ORDER BY "workspaceId", "label", rank
  LOOP
    UPDATE "Project" SET "label" = pg_temp.free_label(twin."label", ARRAY(
      SELECT sibling."label" FROM "Project" AS sibling
      WHERE sibling."workspaceId" = twin."workspaceId"
        AND sibling."parentId" IS NOT DISTINCT FROM twin."parentId"
        AND (twin."parentId" IS NOT NULL OR sibling."clientId" IS NOT DISTINCT FROM twin."clientId")
    ))
    WHERE "id" = twin."id";
  END LOOP;
END
$$;

-- Lists: the same among the lists of a workspace.
CREATE FUNCTION pg_temp.unique_list_labels() RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  twin record;
BEGIN
  FOR twin IN
    SELECT "id", "workspaceId", "label"
    FROM (
      SELECT "id", "workspaceId", "label", row_number() OVER (PARTITION BY "workspaceId", "label" ORDER BY "position", "createdAt", "id") AS rank
      FROM "List"
    ) AS ranked
    WHERE rank > 1
    ORDER BY "workspaceId", "label", rank
  LOOP
    UPDATE "List" SET "label" = pg_temp.free_label(twin."label", ARRAY(SELECT other."label" FROM "List" AS other WHERE other."workspaceId" = twin."workspaceId"))
    WHERE "id" = twin."id";
  END LOOP;
END
$$;

SELECT pg_temp.unique_project_labels();
SELECT pg_temp.unique_list_labels();

-- A sub-project among the sub-projects of its parent.
CREATE UNIQUE INDEX "Project_workspaceId_parentId_label_key" ON "Project"("workspaceId", "parentId", "label");
-- A root project among the root projects of its client (a null parent is never equal in the index above).
CREATE UNIQUE INDEX "Project_client_top_label_key" ON "Project"("workspaceId", "clientId", "label") WHERE "parentId" IS NULL;
-- A root project without client among the root projects without client.
CREATE UNIQUE INDEX "Project_top_label_key" ON "Project"("workspaceId", "label") WHERE "parentId" IS NULL AND "clientId" IS NULL;

CREATE UNIQUE INDEX "List_workspaceId_label_key" ON "List"("workspaceId", "label");

COMMIT;
