-- A contributor that is not a member of the team or household (neither `teamMember` nor « Moi », `userId`) and is
-- linked to a relation or a contact has no details of its own: its details are those of what it is linked to, and its
-- row was a stale copy (it would come back as its own details if it left the link). Those copies are emptied; a
-- contributor linked to nothing keeps its own (a former member). The database then holds the part it can for a contact
-- (a relation linked to a contributor is on another table: emptied by the API). PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (the rows emptied: their names and what they hold):
--   SELECT c."id", c."name", c."birthDate", c."birthdayReminders", c."emails", c."phones"
--   FROM "Contributor" c
--   WHERE NOT c."teamMember" AND c."userId" IS NULL
--     AND (c."contactId" IS NOT NULL OR EXISTS (SELECT 1 FROM "TreasuryRelation" r WHERE r."contributorId" = c."id"))
--     AND (c."birthDate" IS NOT NULL OR c."birthdayReminders" <> '[]'::jsonb OR c."emails" <> '[]'::jsonb OR c."phones" <> '[]'::jsonb);

UPDATE "Contributor" c
SET "birthDate" = NULL, "birthdayReminders" = '[]'::jsonb, "emails" = '[]'::jsonb, "phones" = '[]'::jsonb
WHERE NOT c."teamMember" AND c."userId" IS NULL
  AND (c."contactId" IS NOT NULL OR EXISTS (SELECT 1 FROM "TreasuryRelation" r WHERE r."contributorId" = c."id"))
  AND (c."birthDate" IS NOT NULL OR c."birthdayReminders" <> '[]'::jsonb OR c."emails" <> '[]'::jsonb OR c."phones" <> '[]'::jsonb);

ALTER TABLE "Contributor" ADD CONSTRAINT "Contributor_contact_no_details_check" CHECK (
  "contactId" IS NULL
  OR ("birthDate" IS NULL AND "birthdayReminders" = '[]'::jsonb AND "emails" = '[]'::jsonb AND "phones" = '[]'::jsonb)
);
