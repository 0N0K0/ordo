-- A stock movement added by hand from an item of a shopping list (« Ajouter au stock ») is kept when the item is
-- unticked. The movements already there cannot be told apart: they stay taken back, as before.
ALTER TABLE "StockMovement" ADD COLUMN "manual" BOOLEAN NOT NULL DEFAULT false;
