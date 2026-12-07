-- An item added to a checklist is « consommable » unless said otherwise, as the item of a sheet: the default of the
-- database follows. The items already there keep their value.
ALTER TABLE "ChecklistItem" ALTER COLUMN "consumable" SET DEFAULT true;
