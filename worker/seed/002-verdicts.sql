-- Semilla para los escenarios de veredicto (quickstart 4.7–4.9), con los IDs de los fixtures reales.
-- 4.7 usa la variante Graphite de 001-history.sql: 60 días sin el precio de referencia (9,999).

DELETE FROM price_points WHERE variant_id IN (
  'MLM:catalog:MLM45748768:MLM45806032',
  'MLM:item:MLM1735939111:176248569117'
);

INSERT OR IGNORE INTO products (id, site_id, kind, ml_id, created_at) VALUES
  ('MLM:catalog:MLM45748768', 'MLM', 'catalog', 'MLM45748768', 0),
  ('MLM:item:MLM1735939111', 'MLM', 'item', 'MLM1735939111', 0);

INSERT OR IGNORE INTO variants (id, product_id, variant_key, version) VALUES
  ('MLM:catalog:MLM45748768:MLM45806032', 'MLM:catalog:MLM45748768', 'MLM45806032', 1),
  ('MLM:item:MLM1735939111:176248569117', 'MLM:item:MLM1735939111', '176248569117', 1);

-- 4.8: 30 días corroborados a 3,299; la página (fixture catalog-discount) muestra 2,759.72.
WITH RECURSIVE d(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM d WHERE n < 30)
INSERT INTO price_points (variant_id, day, price_minor, currency, support, independent_installations, first_seen_at, last_seen_at)
SELECT 'MLM:catalog:MLM45748768:MLM45806032', date('now', '-' || n || ' days'), 329900, 'MXN', 'corroborated', 4,
       (CAST(strftime('%s', 'now') AS INTEGER) - n * 86400) * 1000,
       (CAST(strftime('%s', 'now') AS INTEGER) - n * 86400 + 3600) * 1000
FROM d;

-- 4.9: solo 5 días de historial (FR-015 exige ≥ 7); la página anuncia 98.99 antes de 89.
WITH RECURSIVE d(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM d WHERE n < 5)
INSERT INTO price_points (variant_id, day, price_minor, currency, support, independent_installations, first_seen_at, last_seen_at)
SELECT 'MLM:item:MLM1735939111:176248569117', date('now', '-' || n || ' days'), 8900, 'MXN', 'corroborated', 3,
       (CAST(strftime('%s', 'now') AS INTEGER) - n * 86400) * 1000,
       (CAST(strftime('%s', 'now') AS INTEGER) - n * 86400 + 3600) * 1000
FROM d;
