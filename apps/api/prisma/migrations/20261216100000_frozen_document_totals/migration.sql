-- The totals of a final document are frozen at validation: the amounts of each of its lines (quantity × unit price, its
-- discount, after it), and of the document beside its totals already kept (items after their own discounts, overall
-- discount, deductions, disbursements, VAT per rate). Every final document gets them, computed from its lines as the app
-- computes them (`computeTotals`: the same roundings, the overall discount spread over the rates in proportion of their
-- bases, the lowest rate taking the rest); drafts and models of recurring invoices get none (computed when read). The
-- totals excluding VAT, of VAT and including VAT already stored are kept as they are (the amount due, its balance): a
-- document last saved before the lines were rounded once multiplied may have them a cent away from its frozen lines.
BEGIN;

ALTER TABLE "AccountingDocument"
  ADD COLUMN "itemsNet" DECIMAL(14,2),
  ADD COLUMN "globalDiscount" DECIMAL(14,2),
  ADD COLUMN "deductions" DECIMAL(14,2),
  ADD COLUMN "disbursements" DECIMAL(14,2),
  ADD COLUMN "vatTotals" JSONB;

ALTER TABLE "AccountingLine"
  ADD COLUMN "gross" DECIMAL(14,2),
  ADD COLUMN "discount" DECIMAL(14,2),
  ADD COLUMN "net" DECIMAL(14,2);

-- Closest integer, a half up (JavaScript's Math.round), on a floating number as the app computes it.
CREATE FUNCTION pg_temp.js_round(x double precision) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
  SELECT (CASE WHEN x - floor(x) >= 0.5 THEN ceil(x) ELSE floor(x) END)::bigint
$$;

-- Percentage of an amount in cents, rounded to the cent (`percentOf`).
CREATE FUNCTION pg_temp.percent_of(cents bigint, percent numeric) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
  SELECT pg_temp.js_round((cents::double precision * percent::double precision) / 100)
$$;

-- Discount on an amount in cents (`discountOn`): none without a type, a value or a positive amount; never more than it.
CREATE FUNCTION pg_temp.discount_on(base bigint, kind text, value numeric) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN kind IS NULL OR value IS NULL OR value = 0 OR base <= 0 THEN 0
    ELSE least(CASE WHEN kind = 'PERCENT' THEN pg_temp.percent_of(base, value) ELSE pg_temp.js_round(value::double precision * 100) END, base)
  END
$$;

-- Amounts of the lines of the final documents, in cents first: quantity × unit price exactly, a half away from zero.
UPDATE "AccountingLine" AS line
SET "gross" = amounts.gross / 100.0,
    "discount" = amounts.discount / 100.0,
    "net" = (CASE amounts.kind WHEN 'TEXT' THEN 0 WHEN 'DEDUCTION' THEN -amounts.gross ELSE amounts.gross - amounts.discount END) / 100.0
FROM (
  SELECT counted.id, counted.kind, counted.gross,
         CASE WHEN counted.kind = 'ITEM' THEN pg_temp.discount_on(counted.gross, counted."discountType", counted."discountValue") ELSE 0 END AS discount
  FROM (
    SELECT item."id", item."kind"::text AS kind, item."discountType"::text AS "discountType", item."discountValue",
           CASE WHEN item."kind" = 'TEXT' THEN 0 ELSE round(item."quantity" * item."unitPrice" * 100)::bigint END AS gross
    FROM "AccountingLine" AS item
    JOIN "AccountingDocument" AS document ON document."id" = item."documentId"
    WHERE document."status" = 'FINAL'
  ) AS counted
) AS amounts
WHERE line."id" = amounts.id;

-- Totals of a final document from the amounts of its lines.
CREATE FUNCTION pg_temp.freeze_totals(document_id text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  document record;
  per_rate record;
  items_net bigint;
  global_discount bigint;
  rate_count integer;
  rate_index integer := 0;
  spread bigint := 0;
  share bigint;
  base bigint;
  vat bigint;
  vat_totals jsonb := '[]'::jsonb;
BEGIN
  SELECT "vatApplicable", "globalDiscountType"::text AS "globalDiscountType", "globalDiscountValue" INTO document
  FROM "AccountingDocument" WHERE "id" = document_id;
  SELECT coalesce(sum(("net" * 100)::bigint), 0) INTO items_net FROM "AccountingLine" WHERE "documentId" = document_id AND "kind" = 'ITEM';
  global_discount := pg_temp.discount_on(items_net, document."globalDiscountType", document."globalDiscountValue");
  SELECT count(DISTINCT CASE WHEN document."vatApplicable" THEN "vatRate" ELSE 0 END) INTO rate_count
  FROM "AccountingLine" WHERE "documentId" = document_id AND "kind" IN ('ITEM', 'DEDUCTION');
  FOR per_rate IN
    SELECT rate, sum(item) AS item_base, sum(deduction) AS deduction
    FROM (
      SELECT CASE WHEN document."vatApplicable" THEN "vatRate" ELSE 0 END AS rate,
             CASE WHEN "kind" = 'ITEM' THEN ("net" * 100)::bigint ELSE 0 END AS item,
             CASE WHEN "kind" = 'DEDUCTION' THEN ("gross" * 100)::bigint ELSE 0 END AS deduction
      FROM "AccountingLine" WHERE "documentId" = document_id AND "kind" IN ('ITEM', 'DEDUCTION')
    ) AS amounts
    GROUP BY rate
    ORDER BY rate DESC
  LOOP
    rate_index := rate_index + 1;
    share := CASE
      WHEN rate_index = rate_count THEN global_discount - spread
      WHEN items_net <> 0 THEN pg_temp.js_round((global_discount::double precision * per_rate.item_base::double precision) / items_net)
      ELSE 0
    END;
    spread := spread + share;
    base := per_rate.item_base - share - per_rate.deduction;
    vat := pg_temp.percent_of(base, per_rate.rate);
    IF base <> 0 OR vat <> 0 THEN
      vat_totals := vat_totals || jsonb_build_array(jsonb_build_object('rate', per_rate.rate::double precision, 'base', base, 'vat', vat));
    END IF;
  END LOOP;
  UPDATE "AccountingDocument"
  SET "itemsNet" = items_net / 100.0,
      "globalDiscount" = global_discount / 100.0,
      "deductions" = (SELECT coalesce(sum("gross"), 0) FROM "AccountingLine" WHERE "documentId" = document_id AND "kind" = 'DEDUCTION'),
      "disbursements" = (SELECT coalesce(sum("gross"), 0) FROM "AccountingLine" WHERE "documentId" = document_id AND "kind" = 'DISBURSEMENT'),
      "vatTotals" = vat_totals
  WHERE "id" = document_id;
END
$$;

SELECT pg_temp.freeze_totals("id") FROM "AccountingDocument" WHERE "status" = 'FINAL';

ALTER TABLE "AccountingDocument" ADD CONSTRAINT "AccountingDocument_frozen_totals_check" CHECK (
  ("status" = 'FINAL') = ("itemsNet" IS NOT NULL AND "globalDiscount" IS NOT NULL AND "deductions" IS NOT NULL AND "disbursements" IS NOT NULL AND "vatTotals" IS NOT NULL)
);

ALTER TABLE "AccountingLine" ADD CONSTRAINT "AccountingLine_frozen_amounts_check" CHECK (
  ("gross" IS NULL) = ("discount" IS NULL) AND ("gross" IS NULL) = ("net" IS NULL)
);

COMMIT;
