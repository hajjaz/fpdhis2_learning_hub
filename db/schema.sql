-- ═══════════════════════════════════════════════════════
--  FPDHIS2 Learning Hub – PostgreSQL Schema
--  Run this once to initialise the database
--  psql -U postgres -d fpdhis2_learning -f db/schema.sql
-- ═══════════════════════════════════════════════════════

-- Sessions table (for express-session)
CREATE TABLE IF NOT EXISTS "session" (
  "sid"    VARCHAR NOT NULL COLLATE "default",
  "sess"   JSON    NOT NULL,
  "expire" TIMESTAMP(6) NOT NULL,
  CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);
CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");

-- Admin users (multiple accounts supported)
CREATE TABLE IF NOT EXISTS admins (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(80) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name     VARCHAR(120),
  email         VARCHAR(180),
  role          VARCHAR(20) DEFAULT 'editor' CHECK (role IN ('superadmin','editor')),
  is_active     BOOLEAN DEFAULT TRUE,
  last_login    TIMESTAMPTZ,
  created_by    INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Content categories / modules
CREATE TABLE IF NOT EXISTS categories (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(120) NOT NULL,
  slug       VARCHAR(120) UNIQUE NOT NULL,
  icon       VARCHAR(10) DEFAULT '📁',
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Learning resources
CREATE TABLE IF NOT EXISTS resources (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title         VARCHAR(255) NOT NULL,
  description   TEXT,
  category_id   INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  type          VARCHAR(20) NOT NULL CHECK (type IN ('video','audio','pdf','ppt','text')),
  original_name VARCHAR(255) NOT NULL,
  stored_name   VARCHAR(255) NOT NULL,
  mime_type     VARCHAR(120),
  file_size     BIGINT,
  duration_sec  INTEGER,
  is_published  BOOLEAN DEFAULT TRUE,
  view_count    INTEGER DEFAULT 0,
  uploaded_by   INTEGER REFERENCES admins(id),
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_resources_type        ON resources(type);
CREATE INDEX IF NOT EXISTS idx_resources_category    ON resources(category_id);
CREATE INDEX IF NOT EXISTS idx_resources_published   ON resources(is_published);
CREATE INDEX IF NOT EXISTS idx_resources_created     ON resources(created_at DESC);

-- Default categories for Bangladesh FP programme
INSERT INTO categories (name, slug, icon, sort_order) VALUES
  ('Getting Started',           'getting-started',    '🚀', 1),
  ('Organisation Units',        'org-units',          '🏛️', 2),
  ('Data Elements & Datasets',  'data-elements',      '📊', 3),
  ('Data Entry',                'data-entry',         '✏️', 4),
  ('Reports & Analytics',       'reports',            '📈', 5),
  ('Dashboards',                'dashboards',         '🖥️', 6),
  ('User Management',           'user-management',    '👤', 7),
  ('Family Planning Modules',   'fp-modules',         '🌿', 8)
ON CONFLICT (slug) DO NOTHING;

-- View count update function + trigger
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_resources_updated ON resources;
CREATE TRIGGER trg_resources_updated
  BEFORE UPDATE ON resources
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
