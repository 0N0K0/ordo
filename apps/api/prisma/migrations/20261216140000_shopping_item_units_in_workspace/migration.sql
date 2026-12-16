-- A shopping item's unit is a unit of the item's workspace. Items whose unit belongs to another workspace take the
-- unit of the same name in their own workspace (same label, case ignored; a kept unit before an archived one), so
-- that the foreign keys that hold the workspace can be added next. An item whose workspace has no unit of that name
-- is left as it is: the next migration then fails and names it.
BEGIN;

UPDATE "ShoppingItem" AS i
SET "unitId" = (
  SELECT o.id FROM "ShoppingUnit" AS o
  WHERE o."workspaceId" = i."workspaceId" AND lower(o.label) = lower(u.label)
  ORDER BY o."archivedAt" IS NOT NULL, o.position, o.id
  LIMIT 1
)
FROM "ShoppingUnit" AS u
WHERE u.id = i."unitId"
  AND u."workspaceId" <> i."workspaceId"
  AND EXISTS (
    SELECT 1 FROM "ShoppingUnit" AS o
    WHERE o."workspaceId" = i."workspaceId" AND lower(o.label) = lower(u.label)
  );

COMMIT;
