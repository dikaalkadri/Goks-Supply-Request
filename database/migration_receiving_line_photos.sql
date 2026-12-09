-- ============================================================
-- MIGRASI: Foto penerimaan per barang (bukan per transaksi)
-- Jalankan sekali di Supabase SQL Editor (setelah migration_receiving.sql).
-- Aman dijalankan ulang.
--
-- Setiap foto menunjuk ke baris barang (receiving_lines). Foto lama yang
-- diunggah per transaksi tetap ada dengan line_id NULL dan ditampilkan
-- sebagai "Foto lainnya".
-- ============================================================

ALTER TABLE receiving_photos
  ADD COLUMN IF NOT EXISTS line_id UUID REFERENCES receiving_lines(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_receiving_photos_line ON receiving_photos(line_id);

-- Muat ulang cache API Supabase supaya kolom baru langsung terbaca
NOTIFY pgrst, 'reload schema';
