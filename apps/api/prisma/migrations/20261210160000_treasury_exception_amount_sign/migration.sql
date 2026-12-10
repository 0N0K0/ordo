-- The other amount of an occurrence « modifiée » of a forecast has the sign of the forecast: an amount saved with the
-- other sign (typed without its sign: a forecast of money out modified to « 950 » kept +950) takes the sign of the
-- forecast's amount (−950). The other exceptions, and the other fields of an exception, stay as they are.
-- PostgreSQL 9.6 compatible.
--
-- Read-only check, to run first (the occurrences changed):
--   SELECT e.id, e.label, x->>'date' AS occurrence, x->>'to' AS until, (x->>'amount')::numeric AS stored_amount, e.amount AS entry_amount
--   FROM "TreasuryEntry" e, jsonb_array_elements(CASE WHEN jsonb_typeof(e.exceptions) = 'array' THEN e.exceptions ELSE '[]' END) x
--   WHERE e.status = 'FORECAST' AND x->>'kind' = 'MOVED' AND jsonb_typeof(x->'amount') = 'number'
--     AND (x->>'amount')::numeric <> 0 AND SIGN((x->>'amount')::numeric) <> SIGN(e.amount)
--   ORDER BY e.id, x->>'date';

BEGIN;

UPDATE "TreasuryEntry" e
SET "exceptions" = (
  SELECT jsonb_agg(
    CASE
      WHEN x->>'kind' = 'MOVED' AND jsonb_typeof(x->'amount') = 'number' AND (x->>'amount')::numeric <> 0 AND SIGN((x->>'amount')::numeric) <> SIGN(e.amount)
        THEN jsonb_set(x, '{amount}', to_jsonb(-((x->>'amount')::numeric)))
      ELSE x
    END
    ORDER BY t.n)
  FROM jsonb_array_elements(e.exceptions) WITH ORDINALITY AS t(x, n)
)
WHERE e.status = 'FORECAST'
  AND jsonb_typeof(e.exceptions) = 'array'
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(e.exceptions) x
    WHERE x->>'kind' = 'MOVED' AND jsonb_typeof(x->'amount') = 'number' AND (x->>'amount')::numeric <> 0 AND SIGN((x->>'amount')::numeric) <> SIGN(e.amount)
  );

COMMIT;
