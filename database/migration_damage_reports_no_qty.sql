-- ============================================================
-- MIGRATION: Laporan Kerusakan tanpa jumlah & tanpa master barang
-- Run once in Supabase SQL Editor (after migration_damage_reports.sql).
-- Safe to re-run.
--
-- Nama barang diketik manual oleh crew; jumlah rusak tidak dicatat lagi.
-- Sebelum migrasi ini dijalankan, aplikasi mengisi qty=1 / unit='-' sebagai
-- nilai pengganti (tidak ditampilkan).
-- ============================================================
ALTER TABLE damage_reports ALTER COLUMN qty  DROP NOT NULL;
ALTER TABLE damage_reports ALTER COLUMN unit DROP NOT NULL;
