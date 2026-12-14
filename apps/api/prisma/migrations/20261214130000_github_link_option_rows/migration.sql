-- The options of a GitHub board paired with the Ordo statuses, priorities and types of a link are rows with foreign
-- keys, no longer JSON maps keyed by Ordo id (`GithubProjectLink.statusOptions`, `priorityOptions`, `typeOptions`,
-- `{ [ordoId]: optionId }`): `GithubStatusOption`, `GithubPriorityOption`, `GithubTypeOption`, one row per Ordo value
-- paired (several values may share one option), deleted with their link or with their Ordo value. Every entry of the
-- maps becomes a row; an entry whose Ordo value no longer exists in the workspace of the link (deleted since), or whose
-- option is not a text, is dropped: it paired nothing. The JSON columns are then dropped.
-- PostgreSQL 9.6 compatible.

BEGIN;

CREATE TABLE "GithubStatusOption" (
    "linkId" TEXT NOT NULL,
    "statusId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "GithubStatusOption_pkey" PRIMARY KEY ("linkId","statusId")
);

CREATE TABLE "GithubPriorityOption" (
    "linkId" TEXT NOT NULL,
    "priorityId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "GithubPriorityOption_pkey" PRIMARY KEY ("linkId","priorityId")
);

CREATE TABLE "GithubTypeOption" (
    "linkId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL DEFAULT current_setting('ordo.workspace'::text),

    CONSTRAINT "GithubTypeOption_pkey" PRIMARY KEY ("linkId","typeId")
);

CREATE INDEX "GithubStatusOption_statusId_idx" ON "GithubStatusOption"("statusId");
CREATE INDEX "GithubStatusOption_workspaceId_idx" ON "GithubStatusOption"("workspaceId");
CREATE INDEX "GithubPriorityOption_priorityId_idx" ON "GithubPriorityOption"("priorityId");
CREATE INDEX "GithubPriorityOption_workspaceId_idx" ON "GithubPriorityOption"("workspaceId");
CREATE INDEX "GithubTypeOption_typeId_idx" ON "GithubTypeOption"("typeId");
CREATE INDEX "GithubTypeOption_workspaceId_idx" ON "GithubTypeOption"("workspaceId");

ALTER TABLE "GithubStatusOption" ADD CONSTRAINT "GithubStatusOption_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "GithubProjectLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GithubStatusOption" ADD CONSTRAINT "GithubStatusOption_statusId_fkey" FOREIGN KEY ("statusId") REFERENCES "TaskStatus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GithubStatusOption" ADD CONSTRAINT "GithubStatusOption_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GithubPriorityOption" ADD CONSTRAINT "GithubPriorityOption_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "GithubProjectLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GithubPriorityOption" ADD CONSTRAINT "GithubPriorityOption_priorityId_fkey" FOREIGN KEY ("priorityId") REFERENCES "TaskPriority"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GithubPriorityOption" ADD CONSTRAINT "GithubPriorityOption_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GithubTypeOption" ADD CONSTRAINT "GithubTypeOption_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "GithubProjectLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GithubTypeOption" ADD CONSTRAINT "GithubTypeOption_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "TaskType"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GithubTypeOption" ADD CONSTRAINT "GithubTypeOption_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every entry of the maps whose Ordo value is in the workspace of the link and whose option is a text: a row, in the
-- workspace of its link.
INSERT INTO "GithubStatusOption" ("linkId", "statusId", "optionId", "workspaceId")
SELECT l."id", e.key, e.value #>> '{}', l."workspaceId"
FROM "GithubProjectLink" l, jsonb_each(CASE WHEN jsonb_typeof(l."statusOptions") = 'object' THEN l."statusOptions" ELSE '{}' END) e
WHERE jsonb_typeof(e.value) = 'string' AND EXISTS (SELECT 1 FROM "TaskStatus" s WHERE s."id" = e.key AND s."workspaceId" = l."workspaceId");

INSERT INTO "GithubPriorityOption" ("linkId", "priorityId", "optionId", "workspaceId")
SELECT l."id", e.key, e.value #>> '{}', l."workspaceId"
FROM "GithubProjectLink" l, jsonb_each(CASE WHEN jsonb_typeof(l."priorityOptions") = 'object' THEN l."priorityOptions" ELSE '{}' END) e
WHERE jsonb_typeof(e.value) = 'string' AND EXISTS (SELECT 1 FROM "TaskPriority" p WHERE p."id" = e.key AND p."workspaceId" = l."workspaceId");

INSERT INTO "GithubTypeOption" ("linkId", "typeId", "optionId", "workspaceId")
SELECT l."id", e.key, e.value #>> '{}', l."workspaceId"
FROM "GithubProjectLink" l, jsonb_each(CASE WHEN jsonb_typeof(l."typeOptions") = 'object' THEN l."typeOptions" ELSE '{}' END) e
WHERE jsonb_typeof(e.value) = 'string' AND EXISTS (SELECT 1 FROM "TaskType" t WHERE t."id" = e.key AND t."workspaceId" = l."workspaceId");

ALTER TABLE "GithubProjectLink" DROP COLUMN "statusOptions",
DROP COLUMN "priorityOptions",
DROP COLUMN "typeOptions";

COMMIT;
