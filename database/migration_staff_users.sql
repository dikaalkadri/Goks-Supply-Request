-- ============================================================
-- MIGRATION: akun staff (admin warehouse & SPV)
-- Run once in Supabase SQL Editor. Safe to re-run.
--
-- Semua orang login di satu halaman. Role menentukan tujuan:
--   crew (outlet_users)   -> tampilan crew
--   warehouse             -> panel admin (login: username + PIN)
--   spv                   -> dashboard SPV (KPI, digabung nanti)
--
-- Akun pertama `warehouse` dibuat dengan PIN admin lama (settings.admin_pin_hash),
-- jadi PIN yang sekarang tetap bisa dipakai.
-- ============================================================

CREATE TABLE IF NOT EXISTS staff_users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username         TEXT NOT NULL,
  name             TEXT NOT NULL,
  role             TEXT NOT NULL CHECK (role IN ('warehouse','spv')),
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

DROP TRIGGER IF EXISTS trg_staff_users_updated_at ON staff_users;
CREATE TRIGGER trg_staff_users_updated_at
  BEFORE UPDATE ON staff_users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Hanya server (service role) yang mengakses.
ALTER TABLE staff_users ENABLE ROW LEVEL SECURITY;

-- Akun warehouse awal dengan PIN admin lama
INSERT INTO staff_users (username, name, role, pin_hash)
SELECT 'warehouse', 'Warehouse', 'warehouse', s.value
FROM settings s
WHERE s.key = 'admin_pin_hash'
  AND NOT EXISTS (SELECT 1 FROM staff_users WHERE role = 'warehouse');
