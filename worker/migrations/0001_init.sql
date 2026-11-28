-- Esquema inicial (data-model.md §1). Tiempos en ms epoch UTC; dinero en unidades mínimas.

CREATE TABLE products (
  id                TEXT PRIMARY KEY,
  site_id           TEXT NOT NULL CHECK (site_id IN ('MLM')),
  kind              TEXT NOT NULL CHECK (kind IN ('catalog', 'item', 'user_product')),
  ml_id             TEXT NOT NULL CHECK (ml_id GLOB 'ML[A-Z][0-9]*' OR ml_id GLOB 'ML[A-Z]U[0-9]*'),
  linked_item_id    TEXT,
  linked_catalog_id TEXT,
  canonical_title   TEXT,
  known_seller_id   TEXT,
  created_at        INTEGER NOT NULL
);

CREATE TABLE variants (
  id                            TEXT PRIMARY KEY,
  product_id                    TEXT NOT NULL REFERENCES products (id),
  variant_key                   TEXT NOT NULL,
  attributes_json               TEXT,
  last_corroborated_price_minor INTEGER,
  last_corroborated_at          INTEGER,
  dirty_since                   INTEGER,
  version                       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX variants_dirty ON variants (dirty_since) WHERE dirty_since IS NOT NULL;

CREATE TABLE installations (
  id               TEXT PRIMARY KEY,
  created_at       INTEGER NOT NULL,
  active_days      INTEGER NOT NULL DEFAULT 0,
  matches          INTEGER NOT NULL DEFAULT 0,
  discrepancies    INTEGER NOT NULL DEFAULT 0,
  trust_score      INTEGER NOT NULL DEFAULT 0,
  eligible         INTEGER NOT NULL DEFAULT 0 CHECK (eligible IN (0, 1)),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'excluded')),
  excluded_at      INTEGER,
  excluded_reason  TEXT,
  trust_updated_at INTEGER NOT NULL
);

CREATE TABLE observations (
  id                        TEXT PRIMARY KEY,
  variant_id                TEXT NOT NULL REFERENCES variants (id),
  installation_id           TEXT REFERENCES installations (id),
  net_group                 TEXT,
  observed_at               INTEGER NOT NULL,
  client_observed_at        INTEGER NOT NULL,
  price_minor               INTEGER NOT NULL CHECK (price_minor > 0),
  currency                  TEXT NOT NULL,
  title                     TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  seller_id                 TEXT,
  advertised_previous_minor INTEGER CHECK (advertised_previous_minor IS NULL OR advertised_previous_minor > price_minor),
  discount_label            TEXT,
  availability              TEXT NOT NULL CHECK (availability IN ('in_stock', 'unknown')),
  parser_version            TEXT NOT NULL,
  extension_version         TEXT NOT NULL,
  status                    TEXT NOT NULL DEFAULT 'unconfirmed'
                              CHECK (status IN ('unconfirmed', 'corroborated', 'verified', 'discarded')),
  status_reason             TEXT CHECK (status_reason IS NULL OR status_reason IN
                              ('context_mismatch', 'verification_contradicted', 'installation_excluded')),
  independent_count         INTEGER NOT NULL DEFAULT 0,
  evaluated_at              INTEGER
);
CREATE INDEX observations_variant_time ON observations (variant_id, observed_at);
CREATE INDEX observations_installation_time ON observations (installation_id, observed_at);
CREATE INDEX observations_net_group_time ON observations (net_group, observed_at);
CREATE INDEX observations_time ON observations (observed_at);

CREATE TABLE verifications (
  id          TEXT PRIMARY KEY,
  variant_id  TEXT NOT NULL REFERENCES variants (id),
  price_minor INTEGER NOT NULL CHECK (price_minor > 0),
  currency    TEXT NOT NULL,
  checked_at  INTEGER NOT NULL,
  result      TEXT NOT NULL CHECK (result IN ('confirmed', 'contradicted')),
  method      TEXT NOT NULL CHECK (method IN ('manual', 'api')),
  note        TEXT
);
CREATE INDEX verifications_variant_time ON verifications (variant_id, checked_at);

CREATE TABLE price_points (
  variant_id                TEXT NOT NULL REFERENCES variants (id),
  day                       TEXT NOT NULL,
  price_minor               INTEGER NOT NULL CHECK (price_minor > 0),
  currency                  TEXT NOT NULL,
  support                   TEXT NOT NULL CHECK (support IN ('unconfirmed', 'corroborated', 'verified')),
  independent_installations INTEGER NOT NULL,
  first_seen_at             INTEGER NOT NULL,
  last_seen_at              INTEGER NOT NULL,
  PRIMARY KEY (variant_id, day, price_minor, currency, support)
);

-- Efímeras (≤ 48 h, R12): con la sal destruida el hash de la IP es irreversible.
CREATE TABLE net_salts (
  day        TEXT PRIMARY KEY,
  salt       BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE net_groups (
  net_hash   TEXT PRIMARY KEY,
  day        TEXT NOT NULL,
  net_group  TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX net_groups_created ON net_groups (created_at);

CREATE TABLE extraction_failures (
  day               TEXT NOT NULL,
  site_id           TEXT NOT NULL,
  page_kind         TEXT NOT NULL,
  reason            TEXT NOT NULL,
  parser_version    TEXT NOT NULL,
  extension_version TEXT NOT NULL,
  count             INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, site_id, page_kind, reason, parser_version, extension_version)
);
