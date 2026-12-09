-- ============================================================
-- MIGRATION: Penerimaan Barang Kantor (PIC Penerimaan + Warehouse)
-- Run once in Supabase SQL Editor. Safe to re-run.
--
-- Berdiri sendiri: juga membuat tabel akun staff (staff_users) bila belum
-- ada, jadi tidak perlu menjalankan migration_staff_users.sql terpisah.
--
-- Role akun staff:
--   warehouse -> panel admin          spv -> dashboard SPV
--   pic       -> Penerimaan Barang Kantor (/receiving)
-- Semua login di halaman utama dengan username + PIN.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Akun staff (sama dengan migration_staff_users.sql) + role 'pic'
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS staff_users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username         TEXT NOT NULL,
  name             TEXT NOT NULL,
  role             TEXT NOT NULL,
  pin_hash         TEXT NOT NULL,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  session_version  INTEGER NOT NULL DEFAULT 1,
  failed_attempts  INTEGER NOT NULL DEFAULT 0,
  locked_until     TIMESTAMPTZ,
  last_login_at    TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_users_username ON staff_users (lower(username));

ALTER TABLE staff_users DROP CONSTRAINT IF EXISTS staff_users_role_check;
ALTER TABLE staff_users ADD CONSTRAINT staff_users_role_check CHECK (role IN ('warehouse','spv','pic'));

-- Wajib ganti PIN saat login berikutnya (akun baru / PIN di-reset admin)
ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS must_change_pin BOOLEAN NOT NULL DEFAULT false;

DROP TRIGGER IF EXISTS trg_staff_users_updated_at ON staff_users;
CREATE TRIGGER trg_staff_users_updated_at
  BEFORE UPDATE ON staff_users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE staff_users ENABLE ROW LEVEL SECURITY;

-- Akun warehouse awal: PIN admin lama (settings.admin_pin_hash),
-- atau PIN 123456 bila PIN lama tidak ditemukan
INSERT INTO staff_users (username, name, role, pin_hash)
SELECT 'warehouse', 'Warehouse', 'warehouse',
       COALESCE(
         (SELECT value FROM settings WHERE key = 'admin_pin_hash'),
         '$2b$12$3P/kYEtJnzLSKd2WaOza5ehZJ8zX1ZDJueM8XWjOK1zKXk1x4BDkK'
       )
WHERE NOT EXISTS (SELECT 1 FROM staff_users WHERE role = 'warehouse');

-- Akun PIC awal: bambang / PIN 12345678 (wajib diganti saat login pertama)
INSERT INTO staff_users (username, name, role, pin_hash, must_change_pin)
SELECT 'bambang', 'Bambang', 'pic',
       '$2b$12$IgEweGB5iS5GRdO5dtxXzOupsR1vPx3rqGZuJYKaQEr2VZYI.cyBq', true
WHERE NOT EXISTS (SELECT 1 FROM staff_users WHERE lower(username) = 'bambang');

-- ------------------------------------------------------------
-- 2. Master Barang Kantor (terpisah dari master barang permintaan crew)
-- ------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS receiving_item_code_seq;

CREATE TABLE IF NOT EXISTS receiving_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE
              DEFAULT ('BRG-' || lpad(nextval('receiving_item_code_seq')::text, 4, '0')),
  name        TEXT NOT NULL,
  category    TEXT,
  unit        TEXT NOT NULL,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_receiving_items_name ON receiving_items (lower(name));

DROP TRIGGER IF EXISTS trg_receiving_items_updated_at ON receiving_items;
CREATE TRIGGER trg_receiving_items_updated_at
  BEFORE UPDATE ON receiving_items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ------------------------------------------------------------
-- 3. Transaksi penerimaan (TRM-YYMMDD-XXX), baris barang, foto
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS receivings (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_code  TEXT NOT NULL UNIQUE,
  pic_id        UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  pic_name      TEXT NOT NULL,                  -- snapshot nama PIC
  note          TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','void')),
  revision      INTEGER NOT NULL DEFAULT 1,     -- naik setiap koreksi
  void_reason   TEXT,
  voided_at     TIMESTAMPTZ,
  received_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),  -- tanggal & jam otomatis
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receiving_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receiving_id  UUID NOT NULL REFERENCES receivings(id) ON DELETE CASCADE,
  item_id       UUID NOT NULL REFERENCES receiving_items(id) ON DELETE RESTRICT,
  item_code     TEXT NOT NULL,                  -- snapshot dari master
  item_name     TEXT NOT NULL,
  unit          TEXT NOT NULL,
  qty           NUMERIC(12,2) NOT NULL CHECK (qty > 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receiving_photos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receiving_id  UUID NOT NULL REFERENCES receivings(id) ON DELETE CASCADE,
  line_id       UUID REFERENCES receiving_lines(id) ON DELETE SET NULL,  -- foto milik barang ini
  storage_path  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 4. Audit log: setiap transaksi & perubahan master barang.
--    Koreksi menyimpan data SEBELUM dan SESUDAH, jadi histori awal tidak hilang.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS receiving_audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity       TEXT NOT NULL CHECK (entity IN ('receiving','item')),
  entity_id    UUID NOT NULL,
  entity_label TEXT NOT NULL,                  -- mis. TRM-261209-001 / BRG-0001 Kertas A4
  action       TEXT NOT NULL,                  -- created, corrected, voided, updated, activated, deactivated, deleted
  actor_id     UUID,
  actor_name   TEXT NOT NULL,
  actor_role   TEXT NOT NULL,
  reason       TEXT,
  before       JSONB,
  after        JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_receivings_updated_at ON receivings;
CREATE TRIGGER trg_receivings_updated_at
  BEFORE UPDATE ON receivings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX IF NOT EXISTS idx_receivings_received_at ON receivings(received_at DESC);
CREATE INDEX IF NOT EXISTS idx_receivings_pic         ON receivings(pic_id);
CREATE INDEX IF NOT EXISTS idx_receivings_status      ON receivings(status);
CREATE INDEX IF NOT EXISTS idx_receiving_lines_rcv    ON receiving_lines(receiving_id);
CREATE INDEX IF NOT EXISTS idx_receiving_lines_item   ON receiving_lines(item_id);
CREATE INDEX IF NOT EXISTS idx_receiving_photos_rcv   ON receiving_photos(receiving_id);
CREATE INDEX IF NOT EXISTS idx_receiving_photos_line  ON receiving_photos(line_id);
CREATE INDEX IF NOT EXISTS idx_receiving_audit_entity ON receiving_audit_logs(entity, entity_id, created_at);
CREATE INDEX IF NOT EXISTS idx_receiving_audit_time   ON receiving_audit_logs(created_at DESC);

-- Hanya server (service role) yang mengakses.
ALTER TABLE receiving_items      ENABLE ROW LEVEL SECURITY;
ALTER TABLE receivings           ENABLE ROW LEVEL SECURITY;
ALTER TABLE receiving_lines      ENABLE ROW LEVEL SECURITY;
ALTER TABLE receiving_photos     ENABLE ROW LEVEL SECURITY;
ALTER TABLE receiving_audit_logs ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 5. Statistik dashboard (dihitung di database, tidak terpotong limit API)
--    Hari mengikuti WIB. Transaksi dibatalkan (void) tidak dihitung.
--    p_pic NULL = semua PIC.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION receiving_overview(p_from DATE, p_to DATE, p_pic UUID DEFAULT NULL)
RETURNS JSON
LANGUAGE sql STABLE
AS $$
  WITH r AS (
    SELECT id, (received_at AT TIME ZONE 'Asia/Jakarta')::date AS day
    FROM receivings
    WHERE status = 'active' AND (p_pic IS NULL OR pic_id = p_pic)
  ),
  l AS (
    SELECT r.day, rl.qty
    FROM receiving_lines rl JOIN r ON r.id = rl.receiving_id
  ),
  today AS (SELECT (NOW() AT TIME ZONE 'Asia/Jakarta')::date AS d)
  SELECT json_build_object(
    'total_transactions', (SELECT COUNT(*) FROM r WHERE r.day BETWEEN p_from AND p_to),
    'total_lines',        (SELECT COUNT(*) FROM l WHERE l.day BETWEEN p_from AND p_to),
    'total_qty',          (SELECT COALESCE(SUM(qty), 0) FROM l WHERE l.day BETWEEN p_from AND p_to),
    'today_transactions', (SELECT COUNT(*) FROM r, today WHERE r.day = today.d),
    'today_lines',        (SELECT COUNT(*) FROM l, today WHERE l.day = today.d),
    'today_qty',          (SELECT COALESCE(SUM(qty), 0) FROM l, today WHERE l.day = today.d),
    'daily', (
      SELECT COALESCE(json_agg(json_build_object(
               'day', g.day,
               'transactions', (SELECT COUNT(*) FROM r WHERE r.day = g.day),
               'qty', (SELECT COALESCE(SUM(qty), 0) FROM l WHERE l.day = g.day)
             ) ORDER BY g.day), '[]'::json)
      FROM (SELECT generate_series(p_from, p_to, interval '1 day')::date AS day) g
    )
  );
$$;

REVOKE ALL ON FUNCTION receiving_overview(DATE, DATE, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION receiving_overview(DATE, DATE, UUID) TO service_role;

-- Muat ulang cache API Supabase supaya tabel baru langsung terbaca
NOTIFY pgrst, 'reload schema';

-- Cek: harus ada akun warehouse dan bambang
SELECT username, role, is_active, must_change_pin FROM staff_users ORDER BY role, username;
