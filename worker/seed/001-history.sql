-- Semilla de historial para desarrollo local y e2e (quickstart §2 y §4.2–4.4).
-- Inserta directamente products, variants y price_points (sin pasar por la ingesta). Las fechas son
-- relativas al momento de cargar la semilla para que "últimos 30/90 días" tenga datos.
-- Los IDs MLM4…/MLM5… son los de los fixtures reales de extension/tests/fixtures/mercadolibre.

DELETE FROM price_points WHERE variant_id IN (
  'MLM:catalog:MLM000001:default',
  'MLM:catalog:MLM47104346:MLM51032045',
  'MLM:catalog:MLM47104346:MLM47112282'
);

INSERT OR IGNORE INTO products (id, site_id, kind, ml_id, created_at) VALUES
  ('MLM:catalog:MLM000001', 'MLM', 'catalog', 'MLM000001', 0),
  ('MLM:catalog:MLM47104346', 'MLM', 'catalog', 'MLM47104346', 0);

INSERT OR IGNORE INTO variants (id, product_id, variant_key, version) VALUES
  ('MLM:catalog:MLM000001:default', 'MLM:catalog:MLM000001', 'default', 1),
  ('MLM:catalog:MLM47104346:MLM51032045', 'MLM:catalog:MLM47104346', 'MLM51032045', 1),
  ('MLM:catalog:MLM47104346:MLM47112282', 'MLM:catalog:MLM47104346', 'MLM47112282', 1);

-- 60 días corroborados: 7,499 (días 60–31), 7,299 (30–11), 7,099 (10–1).
WITH RECURSIVE d(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM d WHERE n < 60)
INSERT INTO price_points (variant_id, day, price_minor, currency, support, independent_installations, first_seen_at, last_seen_at)
SELECT v.id,
       date('now', '-' || n || ' days'),
       CASE WHEN n > 30 THEN 749900 WHEN n > 10 THEN 729900 ELSE 709900 END,
       'MXN', 'corroborated', 3 + (n % 4),
       (CAST(strftime('%s', 'now') AS INTEGER) - n * 86400) * 1000,
       (CAST(strftime('%s', 'now') AS INTEGER) - n * 86400 + 3600) * 1000
FROM d, (SELECT 'MLM:catalog:MLM000001:default' AS id UNION ALL SELECT 'MLM:catalog:MLM47104346:MLM51032045') AS v;

-- Otra variante del mismo catálogo (Rosa) con precios distintos: 20 días a 8,749 (§4.4).
WITH RECURSIVE d(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM d WHERE n < 20)
INSERT INTO price_points (variant_id, day, price_minor, currency, support, independent_installations, first_seen_at, last_seen_at)
SELECT 'MLM:catalog:MLM47104346:MLM47112282',
       date('now', '-' || n || ' days'), 874900, 'MXN', 'corroborated', 3,
       (CAST(strftime('%s', 'now') AS INTEGER) - n * 86400) * 1000,
       (CAST(strftime('%s', 'now') AS INTEGER) - n * 86400 + 3600) * 1000
FROM d;

UPDATE variants SET last_corroborated_price_minor = 709900,
                    last_corroborated_at = (CAST(strftime('%s', 'now') AS INTEGER) - 86400 + 3600) * 1000
WHERE id IN ('MLM:catalog:MLM000001:default', 'MLM:catalog:MLM47104346:MLM51032045');
UPDATE variants SET last_corroborated_price_minor = 874900,
                    last_corroborated_at = (CAST(strftime('%s', 'now') AS INTEGER) - 86400 + 3600) * 1000
WHERE id = 'MLM:catalog:MLM47104346:MLM47112282';
-- El producto sin datos (§4.3) es la publicación MLM2110260097: no se siembra nada.
