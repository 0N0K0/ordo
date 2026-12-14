-- When the categories of a task last changed without a write of the task itself (a category of it merged into another,
-- deleted or renamed): the GitHub sync takes its labels as changed in Ordo since then, its other fields keeping the
-- date of the last change of the task. Empty for every task: nothing of the kind is known before.
BEGIN;

ALTER TABLE "Task" ADD COLUMN "categoriesChangedAt" TIMESTAMP(3);

COMMIT;
