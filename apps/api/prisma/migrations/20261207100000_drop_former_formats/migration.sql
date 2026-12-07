-- Former formats and unused columns, no longer read: the alarms keep their repetition in `recurrence` (none: once),
-- the créneaux and éphémérides in their cases and exceptions. Checked on the production database before: no alarm
-- without `recurrence`, no schedule without cases holding former slots or pauses; `Routine.estimate` and
-- `Workspace.taskColumns` were filled but never read.
--
-- Read-only check, to run first (each count must be 0):
--   SELECT count(*) FROM "Alarm" WHERE recurrence IS NULL AND frequency <> 'ONCE';
--   SELECT count(*) FROM "WorkSchedule" WHERE cases::text = '[]' AND (slots::text <> '[]' OR pauses::text <> '[]' OR "intervalWeeks" <> 1);
ALTER TABLE "Alarm" DROP COLUMN "frequency";
ALTER TABLE "Alarm" DROP COLUMN "interval";
ALTER TABLE "Alarm" DROP COLUMN "weekdays";
ALTER TABLE "Alarm" DROP COLUMN "endDate";
DROP TYPE "AlarmFrequency";
ALTER TABLE "WorkSchedule" DROP COLUMN "intervalWeeks";
ALTER TABLE "WorkSchedule" DROP COLUMN "slots";
ALTER TABLE "WorkSchedule" DROP COLUMN "pauses";
ALTER TABLE "Routine" DROP COLUMN "estimate";
ALTER TABLE "Workspace" DROP COLUMN "taskColumns";
