-- « ID d'import » of a task: the ID of its row in the last table of tasks imported into its project, written by the
-- import only. Unique in the project; a task of no project has none; cleared when the task changes project (a move, a
-- transfer, a conversion, its project deleted), whatever writes the change.
ALTER TABLE "Task" ADD COLUMN "importRef" TEXT;
ALTER TABLE "Task" ADD CONSTRAINT "Task_importRef_project_check" CHECK ("importRef" IS NULL OR "projectId" IS NOT NULL);
CREATE UNIQUE INDEX "Task_projectId_importRef_key" ON "Task"("projectId", "importRef");

CREATE OR REPLACE FUNCTION task_import_ref_cleared() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."projectId" IS DISTINCT FROM OLD."projectId" THEN
    NEW."importRef" := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER task_import_ref_cleared BEFORE UPDATE OF "projectId" ON "Task" FOR EACH ROW EXECUTE PROCEDURE task_import_ref_cleared();
