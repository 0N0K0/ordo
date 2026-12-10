-- Dashboards get their section: general (page « Tableaux de bord » and the projects), the tab « Tableau de bord » of
-- the treasury page, or that of the accounting documents page. Every existing dashboard stays general (the default).
-- A treasury or accounting dashboard has no project (a database check). No data changes. PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (dashboards, of a project; the column does not exist yet):
--   SELECT (SELECT count(*) FROM "Dashboard") AS dashboards,
--          (SELECT count(*) FROM "Dashboard" WHERE "projectId" IS NOT NULL) AS project_dashboards,
--          (SELECT count(*) FROM information_schema.columns
--            WHERE table_name = 'Dashboard' AND column_name = 'section') AS existing_columns;

BEGIN;

-- CreateEnum
CREATE TYPE "DashboardSection" AS ENUM ('GENERAL', 'TREASURY', 'ACCOUNTING');

-- AlterTable
ALTER TABLE "Dashboard" ADD COLUMN "section" "DashboardSection" NOT NULL DEFAULT 'GENERAL';

-- A dashboard of the treasury or of the accounting has no project.
ALTER TABLE "Dashboard" ADD CONSTRAINT "Dashboard_section_project_check" CHECK ("section" = 'GENERAL' OR "projectId" IS NULL);

COMMIT;
