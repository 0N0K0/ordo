-- Drops the columns nothing reads nor writes: the display of the birthdays of a workspace in a slot, a bar and the
-- month (birthdays are all-day events, with no display of their own), and the color of a unit of quantity (a unit
-- shows its image or its initials, no color). PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (what would be lost: the values other than the defaults):
--   SELECT COUNT(*) AS workspaces,
--     COUNT(*) FILTER (WHERE "birthdayDayDisplay" <> 'SLOT_BACKGROUND') AS other_day_display,
--     COUNT(*) FILTER (WHERE NOT "birthdayDayBar") AS without_day_bar,
--     COUNT(*) FILTER (WHERE "birthdayMonthDisplay" <> 'BACKGROUND') AS other_month_display
--   FROM "Workspace";
--   SELECT COUNT(*) AS units,
--     COUNT(*) FILTER (WHERE "color" NOT IN ('gray', '#868e96')) AS other_color
--   FROM "ShoppingUnit";
-- ('gray': the default of the column; '#868e96': the color the app gave every unit.)

BEGIN;

ALTER TABLE "Workspace"
DROP COLUMN "birthdayDayDisplay",
DROP COLUMN "birthdayDayBar",
DROP COLUMN "birthdayMonthDisplay";

ALTER TABLE "ShoppingUnit" DROP COLUMN "color";

COMMIT;
