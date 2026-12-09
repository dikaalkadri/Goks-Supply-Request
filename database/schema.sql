-- ============================================================
-- SCHEMA: Sistem Permintaan & Pembelian Barang
-- ============================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- TABLE: outlets
-- ============================================================
CREATE TABLE IF NOT EXISTS outlets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  sort_order  INTEGER,  -- urutan tampil (diatur admin), NULL = di akhir
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: outlet_users (akun login outlet, role "user")
-- Admin login tetap memakai PIN di tabel settings.
-- ============================================================
CREATE TABLE IF NOT EXISTS outlet_users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id        UUID NOT NULL UNIQUE REFERENCES outlets(id) ON DELETE CASCADE,
  username         TEXT NOT NULL,
  password_hash    TEXT NOT NULL,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  session_version  INTEGER NOT NULL DEFAULT 1,
  must_change_pin  BOOLEAN NOT NULL DEFAULT false, -- wajib ganti PIN saat login berikutnya
  failed_attempts  INTEGER NOT NULL DEFAULT 0,
  locked_until     TIMESTAMPTZ,
  last_login_at    TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_outlet_users_username ON outlet_users (lower(username));

-- ============================================================
-- TABLE: items (Master Barang)
-- ============================================================
CREATE TABLE IF NOT EXISTS items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  unit        TEXT NOT NULL,
  category    TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: requests
-- ============================================================
CREATE TABLE IF NOT EXISTS requests (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code    TEXT NOT NULL UNIQUE,
  outlet_id       UUID NOT NULL REFERENCES outlets(id),
  requester_name  TEXT NOT NULL,
  note            TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','processing','completed','rejected')),
  purchase_status TEXT NOT NULL DEFAULT 'not_purchased'
                  CHECK (purchase_status IN ('not_purchased','purchased')),
  edit_token      UUID NOT NULL DEFAULT gen_random_uuid(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: request_items
-- ============================================================
CREATE TABLE IF NOT EXISTS request_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id  UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  item_id     UUID REFERENCES items(id),
  item_name   TEXT NOT NULL,
  unit        TEXT NOT NULL,
  qty         NUMERIC(10,2) NOT NULL CHECK (qty > 0),
  is_manual   BOOLEAN NOT NULL DEFAULT false,
  photo_path  TEXT,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending','completed','rejected')),
  admin_note  TEXT,
  -- 'warehouse' = dikirim dari gudang, 'petty_cash' = dibeli outlet, NULL = belum ditentukan
  purchase_type VARCHAR(50) CHECK (purchase_type IN ('warehouse', 'petty_cash')),
  receipt_path  TEXT,          -- nota per barang
  delivered_at  TIMESTAMPTZ,   -- terisi saat nota pertama diunggah
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: request_logs (riwayat perubahan)
-- ============================================================
CREATE TABLE IF NOT EXISTS request_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id    UUID REFERENCES requests(id) ON DELETE SET NULL,
  request_code  TEXT NOT NULL,
  action        TEXT NOT NULL,
  actor         TEXT NOT NULL,
  detail        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: request_photos (foto kondisi barang)
-- ============================================================
CREATE TABLE IF NOT EXISTS request_photos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id    UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  storage_path  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: purchase_receipts (nota pembelian)
-- ============================================================
CREATE TABLE IF NOT EXISTS purchase_receipts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id    UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  storage_path  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- TABLE: push_subscriptions / push_follows (notifikasi PWA)
-- ============================================================
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint      TEXT NOT NULL UNIQUE,
  p256dh        TEXT NOT NULL,
  auth          TEXT NOT NULL,
  outlet_id     UUID REFERENCES outlets(id) ON DELETE SET NULL,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_sent_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_outlet ON push_subscriptions(outlet_id);

CREATE TABLE IF NOT EXISTS push_follows (
  subscription_id UUID NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
  request_id      UUID NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (subscription_id, request_id)
);
CREATE INDEX IF NOT EXISTS idx_push_follows_request ON push_follows(request_id);

-- ============================================================
-- TABLE: settings
-- ============================================================
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_requests_request_code   ON requests(request_code);
CREATE INDEX IF NOT EXISTS idx_requests_outlet_id      ON requests(outlet_id);
CREATE INDEX IF NOT EXISTS idx_requests_status         ON requests(status);
CREATE INDEX IF NOT EXISTS idx_requests_purchase_status ON requests(purchase_status);
CREATE INDEX IF NOT EXISTS idx_requests_created_at     ON requests(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_request_items_request   ON request_items(request_id);
CREATE INDEX IF NOT EXISTS idx_request_items_item      ON request_items(item_id);
CREATE INDEX IF NOT EXISTS idx_request_photos_request  ON request_photos(request_id);
CREATE INDEX IF NOT EXISTS idx_purchase_receipts_req   ON purchase_receipts(request_id);
CREATE INDEX IF NOT EXISTS idx_request_logs_request   ON request_logs(request_id, created_at DESC);

-- ============================================================
-- UPDATED_AT TRIGGER
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_requests_updated_at
  BEFORE UPDATE ON requests
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_items_updated_at
  BEFORE UPDATE ON items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_settings_updated_at
  BEFORE UPDATE ON settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_outlet_users_updated_at
  BEFORE UPDATE ON outlet_users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- LAPORAN KERUSAKAN BARANG (terpisah dari requests)
-- Foto bukti: bucket `request-condition-photos`, prefix `damage-reports/`
-- ============================================================
CREATE TABLE IF NOT EXISTS damage_reports (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code    TEXT NOT NULL UNIQUE,
  outlet_id      UUID NOT NULL REFERENCES outlets(id),
  reporter_name  TEXT NOT NULL,
  item_id        UUID REFERENCES items(id) ON DELETE SET NULL, -- unused
  item_name      TEXT NOT NULL,                                -- diketik crew
  unit           TEXT,                                         -- unused
  qty            NUMERIC(10,2) CHECK (qty > 0),                -- unused
  description    TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','processing','completed','rejected')),
  admin_note     TEXT,
  resolved_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS damage_report_photos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id     UUID NOT NULL REFERENCES damage_reports(id) ON DELETE CASCADE,
  storage_path  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS damage_report_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id    UUID NOT NULL REFERENCES damage_reports(id) ON DELETE CASCADE,
  action       TEXT NOT NULL CHECK (action IN ('created','status','note')),
  actor        TEXT NOT NULL CHECK (actor IN ('user','admin')),
  from_status  TEXT,
  to_status    TEXT,
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_damage_reports_outlet     ON damage_reports(outlet_id);
CREATE INDEX IF NOT EXISTS idx_damage_reports_status     ON damage_reports(status);
CREATE INDEX IF NOT EXISTS idx_damage_reports_created_at ON damage_reports(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_damage_report_photos_rep  ON damage_report_photos(report_id);
CREATE INDEX IF NOT EXISTS idx_damage_report_logs_rep    ON damage_report_logs(report_id, created_at);

CREATE TRIGGER trg_damage_reports_updated_at
  BEFORE UPDATE ON damage_reports
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- TABLE: staff_users (warehouse = admin, spv = dashboard SPV, pic = Penerimaan Barang Kantor)
-- Login di halaman utama dengan username + PIN. Akun crew ada di outlet_users.
-- Akun warehouse pertama & PIC 'bambang' dibuat oleh seed.sql / migration_receiving.sql.
-- ============================================================
CREATE TABLE IF NOT EXISTS staff_users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username         TEXT NOT NULL,
  name             TEXT NOT NULL,
  role             TEXT NOT NULL CONSTRAINT staff_users_role_check CHECK (role IN ('warehouse','spv','pic')),
  pin_hash         TEXT NOT NULL,
  is_active        BOOLEAN NOT NULL DEFAULT true,
  session_version  INTEGER NOT NULL DEFAULT 1,
  must_change_pin  BOOLEAN NOT NULL DEFAULT false, -- wajib ganti PIN saat login berikutnya
  failed_attempts  INTEGER NOT NULL DEFAULT 0,
  locked_until     TIMESTAMPTZ,
  last_login_at    TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_users_username ON staff_users (lower(username));

CREATE TRIGGER trg_staff_users_updated_at
  BEFORE UPDATE ON staff_users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================================
-- PENERIMAAN BARANG KANTOR (sama dengan migration_receiving.sql)
-- ============================================================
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
