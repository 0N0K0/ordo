-- A contributor linked to a client contact is not a member of the team or household (neither `teamMember` nor « Moi »,
-- `userId`): the part of « one link per contributor » that one row can hold (a relation linked to a member is on
-- another table: checked by the API). No data changes: a row breaking it makes this migration fail, to be fixed by
-- hand first (its link changed in the app). PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (must be 0):
--   SELECT count(*) FROM "Contributor" WHERE "contactId" IS NOT NULL AND ("teamMember" OR "userId" IS NOT NULL);

ALTER TABLE "Contributor" ADD CONSTRAINT "Contributor_contact_not_member_check" CHECK ("contactId" IS NULL OR (NOT "teamMember" AND "userId" IS NULL));
