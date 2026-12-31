-- ============================================================
-- MIGRASI: satuan barang kantor hanya pcs, botol, atau dus
-- Jalankan di Supabase SQL Editor SETELAH migration_receiving_items_accurate.sql.
-- Aman dijalankan ulang.
--
--   * Satuan gr, ml, pack, roll, dll. diganti menjadi pcs. Botol dan dus tetap.
--     Konversi per barang (mis. 1 pcs = 1000 gr) menyusul.
--   * Isi per dus yang sudah ada dipertahankan (Cone 600, cup 1000).
--   * Cup yang belum punya isi per dus dipasang 1 dus = 1000 pcs.
--   * TIDAK diganti, dan muncul di hasil akhir untuk dicek:
--       - barang yang sudah punya transaksi aktif dalam satuan lama itu,
--         karena stok dihitung per satuan (10 gr bukan 10 pcs);
--       - barang gr/ml yang sudah diberi isi per dus/pack, karena isinya
--         masih dalam gr/ml.
-- Semua perubahan tercatat di Log Aktivitas.
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM receiving_items WHERE code = 'K-CUP-001') THEN
    RAISE EXCEPTION 'Jalankan migration_receiving_items_accurate.sql dulu.';
  END IF;

  WITH t AS (
    SELECT i.id, i.unit AS old_unit FROM receiving_items i
    WHERE i.unit NOT IN ('pcs', 'botol', 'dus') AND i.pack_unit IS DISTINCT FROM 'pcs'
      AND NOT (i.pack_size IS NOT NULL AND i.unit IN ('gr', 'gram', 'kg', 'ml', 'liter'))
      AND NOT EXISTS (SELECT 1 FROM receiving_lines l JOIN receivings r ON r.id = l.receiving_id
                      WHERE l.item_id = i.id AND l.unit = i.unit AND r.status = 'active')
      AND NOT EXISTS (SELECT 1 FROM receiving_out_lines l JOIN receiving_outs o ON o.id = l.out_id
                      WHERE l.item_id = i.id AND l.unit = i.unit AND o.status = 'active')
  ), u AS (
    UPDATE receiving_items i SET unit = 'pcs' FROM t WHERE i.id = t.id
    RETURNING i.id, i.code, i.name, t.old_unit
  )
  INSERT INTO receiving_audit_logs (entity, entity_id, entity_label, action, actor_name, actor_role, reason, before, after)
  SELECT 'item', id, code || ' ' || name, 'updated', 'Sistem', 'warehouse', 'Satuan pcs, botol, atau dus',
         jsonb_build_object('unit', old_unit), '{"unit": "pcs"}'
  FROM u;

  WITH u AS (
    UPDATE receiving_items SET pack_unit = 'dus', pack_size = 1000
    WHERE code IN ('K-CUP-001', 'K-CUP-002', 'K-CUP-003', 'K-CUP-004', 'K-CUP-005', 'K-CUP-006', 'K-CUP-007')
      AND unit = 'pcs' AND pack_size IS NULL
    RETURNING id, code, name
  )
  INSERT INTO receiving_audit_logs (entity, entity_id, entity_label, action, actor_name, actor_role, reason, before, after)
  SELECT 'item', id, code || ' ' || name, 'updated', 'Sistem', 'warehouse', 'Satuan dus untuk semua cup',
         '{"pack_unit": null, "pack_size": null}', '{"pack_unit": "dus", "pack_size": 1000}'
  FROM u;
END;
$$;

-- Hasil: ringkasan, barang yang satuannya belum sesuai (kalau ada), lalu barang yang punya dus
SELECT keterangan, kode, nama, satuan, isi, stok_bagus FROM (
  SELECT 1 AS urut, 'Barang aktif: ' || count(*) || ' (' || count(*) FILTER (WHERE unit = 'pcs') || ' pcs, '
         || count(*) FILTER (WHERE unit = 'botol') || ' botol, ' || count(*) FILTER (WHERE unit NOT IN ('pcs', 'botol')) || ' lainnya)' AS keterangan,
         NULL AS kode, NULL AS nama, NULL AS satuan, NULL AS isi, NULL::numeric AS stok_bagus
  FROM receiving_items WHERE is_active
  UNION ALL
  SELECT CASE WHEN unit NOT IN ('pcs', 'botol', 'dus') THEN 2 ELSE 3 END,
         CASE WHEN unit NOT IN ('pcs', 'botol', 'dus') THEN 'BELUM pcs/botol/dus, perlu dicek' ELSE 'Bisa ' || unit || ' atau ' || pack_unit END,
         code, name, unit, '1 ' || pack_unit || ' = ' || trim_scale(pack_size) || ' ' || unit, stock
  FROM receiving_stock_balance()
  WHERE unit NOT IN ('pcs', 'botol', 'dus') OR (pack_size IS NOT NULL AND is_active)
) h ORDER BY urut, kode;
