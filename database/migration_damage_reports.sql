-- ============================================================
-- MIGRATION: Laporan Kerusakan Barang
-- Run once in Supabase SQL Editor. Safe to re-run.
--
-- Data laporan kerusakan disimpan TERPISAH dari permintaan barang
-- (requests / request_items). Foto bukti disimpan di bucket
-- `request-condition-photos` dengan prefix `damage-reports/`.
-- ============================================================

CREATE TABLE IF NOT EXISTS damage_reports (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code    TEXT NOT NULL UNIQUE,          -- LKB-YYMMDD-XXX
  outlet_id      UUID NOT NULL REFERENCES outlets(id),
  reporter_name  TEXT NOT NULL,
  item_id        UUID REFERENCES items(id) ON DELETE SET NULL,
  item_name      TEXT NOT NULL,                 -- snapshot dari master barang
  unit           TEXT NOT NULL,
  qty            NUMERIC(10,2) NOT NULL CHECK (qty > 0),
  description    TEXT NOT NULL,                 -- keterangan / kronologi
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','processing','completed','rejected')),
  admin_note     TEXT,                          -- catatan tindak lanjut terakhir
  resolved_at    TIMESTAMPTZ,                   -- terisi saat Selesai / Ditolak
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS damage_report_photos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id     UUID NOT NULL REFERENCES damage_reports(id) ON DELETE CASCADE,
  storage_path  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Riwayat tindak lanjut: dibuat, perubahan status, catatan admin.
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

DROP TRIGGER IF EXISTS trg_damage_reports_updated_at ON damage_reports;
CREATE TRIGGER trg_damage_reports_updated_at
  BEFORE UPDATE ON damage_reports
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Hanya server (service role) yang mengakses. Tanpa policy = anon diblokir.
ALTER TABLE damage_reports       ENABLE ROW LEVEL SECURITY;
ALTER TABLE damage_report_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE damage_report_logs   ENABLE ROW LEVEL SECURITY;
