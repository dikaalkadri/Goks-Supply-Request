-- ============================================================
-- SEED DATA
-- ============================================================

-- OUTLETS
INSERT INTO outlets (name, is_active) VALUES
  ('Pauh Kambar',  true),
  ('Balai Baru',   true),
  ('Manggung',     true),
  ('Lubuk Lintah', true),
  ('Siteba',       true)
ON CONFLICT DO NOTHING;

-- MASTER BARANG
INSERT INTO items (name, unit, category, is_active) VALUES
  ('Cup 22 oz', 'box',   'Packaging',  true),
  ('Cup 16 oz', 'box',   'Packaging',  true),
  ('Sendok',    'pack',  'Peralatan',  true),
  ('Sedotan',   'pack',  'Packaging',  true),
  ('Gula',      'kg',    'Bahan Baku', true),
  ('Susu',      'liter', 'Bahan Baku', true),
  ('Plastik',   'pack',  'Packaging',  true),
  ('Tisu',      'pack',  'Peralatan',  true)
ON CONFLICT DO NOTHING;

-- ADMIN PIN DEFAULT: 123456
-- Hash di-generate dengan bcrypt rounds=12
-- Untuk update PIN, gunakan halaman /admin/settings
INSERT INTO settings (key, value) VALUES
  ('admin_pin_hash', '$2b$12$3P/kYEtJnzLSKd2WaOza5ehZJ8zX1ZDJueM8XWjOK1zKXk1x4BDkK')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW();

-- Catatan: Hash di atas adalah bcrypt dari "123456"

-- AKUN ADMIN WAREHOUSE DEFAULT: username "warehouse", PIN 123456
-- Login di halaman utama (/). Segera ganti PIN via Admin > Pengaturan.
INSERT INTO staff_users (username, name, role, pin_hash)
SELECT 'warehouse', 'Warehouse', 'warehouse', '$2b$12$3P/kYEtJnzLSKd2WaOza5ehZJ8zX1ZDJueM8XWjOK1zKXk1x4BDkK'
WHERE NOT EXISTS (SELECT 1 FROM staff_users WHERE role = 'warehouse');

-- AKUN PIC PENERIMAAN DEFAULT: username "bambang", PIN 12345678 (wajib diganti saat login pertama)
INSERT INTO staff_users (username, name, role, pin_hash, must_change_pin)
SELECT 'bambang', 'Bambang', 'pic', '$2b$12$IgEweGB5iS5GRdO5dtxXzOupsR1vPx3rqGZuJYKaQEr2VZYI.cyBq', true
WHERE NOT EXISTS (SELECT 1 FROM staff_users WHERE lower(username) = 'bambang');
