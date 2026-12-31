-- ============================================================
-- MIGRASI: samakan Master Barang Kantor dengan data produk Accurate
-- Sumber: "IMPOR 1 - Produk_2", hanya Jenis Barang INV (135 barang).
-- Bundling (GRP) tidak dimasukkan.
-- Jalankan sekali di Supabase SQL Editor (setelah migration_receiving_out.sql).
-- Dijalankan lagi tidak mengubah apa pun.
--
--   * Barang yang sama diperbarui di tempat: kode, nama, kategori.
--     Riwayat transaksi dan stoknya tetap menempel.
--   * Barang yang belum ada ditambahkan. "Non Aktif = YA" masuk sebagai nonaktif.
--   * Barang lama yang tidak ada di Accurate dinonaktifkan, tidak dihapus.
--   * Satuan pcs, atau botol bila di Accurate memang botol. gr/ml/pack/roll di
--     Accurate menjadi pcs dulu; konversi per barang menyusul. Pilihan dus tetap
--     ada. Barang bersatuan lain yang sudah punya transaksi aktif atau isi per dus
--     tidak diganti di sini, dan muncul di hasil akhir.
-- Lanjutkan dengan migration_receiving_units.sql.
-- Semua perubahan tercatat di Log Aktivitas.
-- ============================================================
DO $$
DECLARE
  v          RECORD;
  v_old      receiving_items%ROWTYPE;
  v_new      receiving_items%ROWTYPE;
  v_keep     BOOLEAN;
  v_seen     UUID[] := '{}';
  c_reason   CONSTANT TEXT := 'Samakan dengan Accurate';
BEGIN
  IF EXISTS (SELECT 1 FROM receiving_audit_logs WHERE entity = 'item' AND reason = c_reason) THEN
    RAISE NOTICE 'Sudah pernah dijalankan, tidak ada yang diubah.';
    RETURN;
  END IF;

  FOR v IN SELECT * FROM (VALUES
    -- kode, nama, kategori, satuan, aktif, nama lama di aplikasi (bila berbeda)
    ('B-SMX-001', 'Soft Mix Vanilla', 'Bahan Baku', 'pcs', true, 'Softmix Vanilla'),
    ('B-SMX-002', 'Soft Mix Chocolate', 'Bahan Baku', 'pcs', true, 'Softmix Chocolate'),
    ('B-SMX-003', 'Soft Mix Green Tea', 'Bahan Baku', 'pcs', true, 'Softmix Green Tea'),
    ('B-SMX-004', 'Soft Mix Strawberry', 'Bahan Baku', 'pcs', true, 'Softmix Strawberry'),
    ('B-SMX-005', 'Soft Mix Mocca', 'Bahan Baku', 'pcs', true, 'Softmix Mocca'),
    ('B-SMX-006', 'Cone', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-001', 'Royal Chocolate Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-002', 'Green Tea Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-003', 'Taro Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-004', 'Vanilla Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-005', 'Red Velvet Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-006', 'Milo Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-007', 'Es Permen Karet Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-008', 'Lemon Tea Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-009', 'Lychee Tea Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-010', 'Lychee Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-011', 'Mango Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-012', 'NDC Creamer', 'Bahan Baku', 'pcs', true, 'NDC Creamer Powder'),
    ('B-PWD-013', 'Matcha Yukata', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-014', 'Bubble Gum Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PWD-015', 'Ovaltine Powder', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-001', 'UHT', 'Bahan Baku', 'pcs', true, 'Susu UHT'),
    ('B-CAI-002', 'Susu Kental Manis', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-003', 'Fructose Syrup', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-004', 'Gula Aren Cair', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-005', 'Gula Aren Bubuk', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-006', 'Gula Pasir', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-007', 'Air Mineral', 'Bahan Baku', 'pcs', true, 'Air Mineral SMS'),
    ('B-CAI-008', 'Ice Cube', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-009', 'Yakult', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-010', 'Diamond Jeruk', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CAI-011', 'Gold Label', 'Bahan Baku', 'pcs', true, NULL),
    ('B-TKP-001', 'Tea Kayu Aro', 'Bahan Baku', 'pcs', true, 'Teh Bubuk Kayu Aro'),
    ('B-TKP-002', 'Chatramue Tea', 'Bahan Baku', 'pcs', true, 'Teh Bubuk Chatramue'),
    ('B-TKP-003', 'Teh Bendera', 'Bahan Baku', 'pcs', true, NULL),
    ('B-TKP-004', 'Teh Poci Jasmine', 'Bahan Baku', 'pcs', true, 'Teh Poci Melati'),
    ('B-TKP-005', 'Teh Poci Vanilla', 'Bahan Baku', 'pcs', true, NULL),
    ('B-TKP-006', 'Kopi Robusta', 'Bahan Baku', 'pcs', true, 'Kopi Robusta Kerinci'),
    ('B-TKP-007', 'Signature Blend Ranah', 'Bahan Baku', 'pcs', true, NULL),
    ('B-SYR-001', 'Hazelnut Syrup', 'Bahan Baku', 'pcs', true, NULL),
    ('B-SYR-002', 'Salted Caramel Syrup', 'Bahan Baku', 'pcs', true, NULL),
    ('B-SYR-003', 'Syrup Butterscotch', 'Bahan Baku', 'pcs', true, NULL),
    ('B-SYR-004', 'Sauce Caramel Morin', 'Bahan Baku', 'pcs', true, NULL),
    ('B-SYR-005', 'Chocolate Topping (Bahan Baku)', 'Bahan Baku', 'pcs', true, 'Chocolate Topping'),
    ('B-JAM-001', 'Strawberry Jam (Bahan Baku)', 'Bahan Baku', 'pcs', true, 'Strawberry Jam'),
    ('B-JAM-002', 'Mango Jam (Bahan Baku)', 'Bahan Baku', 'pcs', true, 'Manggo Jam'),
    ('B-JAM-003', 'Kiwi Jam', 'Bahan Baku', 'pcs', true, NULL),
    ('B-JAM-004', 'Lychee Jam', 'Bahan Baku', 'pcs', true, NULL),
    ('B-JAM-005', 'Nutella', 'Bahan Baku', 'pcs', true, NULL),
    ('B-JAM-006', 'Elmer Pistachio', 'Bahan Baku', 'pcs', true, 'Elmer Pistachio Glaze'),
    ('B-JAM-007', 'Elmer Cheese Glaze', 'Bahan Baku', 'pcs', true, 'Elmer Chesee Glaze'),
    ('B-JAM-008', 'Elmer Taro Glaze', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CRB-001', 'Oreo Crumbs (Bahan Baku)', 'Bahan Baku', 'pcs', true, 'Oreo Crumbs'),
    ('B-CRB-002', 'Lotus Crumbs', 'Bahan Baku', 'pcs', true, 'Lotus Crumb'),
    ('B-CRB-003', 'Red Velvet Crumbs', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CRB-004', 'Kit Kat Crumbs', 'Bahan Baku', 'pcs', true, 'Kitkat'),
    ('B-CRB-005', 'Choco Chips', 'Bahan Baku', 'pcs', true, 'Choco Chip'),
    ('B-CRB-006', 'Meises Rainbow', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CRB-007', 'Meises Red', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CRB-008', 'ChaCha Rainbow', 'Bahan Baku', 'pcs', true, 'Chaca Rainbow'),
    ('B-CRB-009', 'Frooty Loops', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CRB-010', 'Kacang Morin', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CRB-011', 'Kunafa', 'Bahan Baku', 'pcs', true, NULL),
    ('B-CRB-012', 'Tapioca Pearl', 'Bahan Baku', 'pcs', true, NULL),
    ('B-LNY-001', 'Donut', 'Bahan Baku', 'pcs', true, 'Donut Gula'),
    ('B-PUD-001', 'Powder Silky Pudding Vanilla', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PUD-002', 'Powder Silky Pudding Chocolate', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PUD-003', 'Powder Silky Pudding Taro', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PUD-004', 'Powder Silky Pudding Green Tea', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PUD-005', 'Powder Silky Pudding Strawberry', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PUD-006', 'Powder Silky Pudding Mango', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PUD-007', 'Powder Silky Pudding Bubble Gum', 'Bahan Baku', 'pcs', true, NULL),
    ('B-PUD-008', 'Air Mineral Silky Pudding', 'Bahan Baku', 'pcs', true, NULL),
    ('S-BNG-001', 'Biang Tea Kayu Aro', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-BNG-002', 'Biang Thai Tea', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-BNG-003', 'Biang Es Teh Goks!', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-BNG-004', 'Biang Jasmine Tea', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-BNG-005', 'Biang Vanilla Tea', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-OLH-001', 'Coldbrew', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-OLH-002', 'Espresso', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-OLH-003', 'Creamer Cair', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-OLH-004', 'Whipped Cream', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-OLH-005', 'Boba', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-OLH-006', 'Topping Cheese', 'Bahan Setengah Jadi', 'pcs', true, NULL),
    ('S-PUD-001', 'Biang Silky Pudding Vanilla', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-002', 'Biang Silky Pudding Chocolate', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-003', 'Biang Silky Pudding Taro', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-004', 'Biang Silky Pudding Green Tea', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-005', 'Biang Silky Pudding Strawberry', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-006', 'Biang Silky Pudding Mango', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-007', 'Biang Silky Pudding Bubble Gum', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-008', 'Biang Silky Pudding Cookies & Cream', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-009', 'Biang Silky Pudding Brown Sugar', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-010', 'Biang Silky Pudding Vanilla 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-011', 'Biang Silky Pudding Chocolate 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-012', 'Biang Silky Pudding Taro 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-013', 'Biang Silky Pudding Green Tea 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-014', 'Biang Silky Pudding Strawberry 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-015', 'Biang Silky Pudding Mango 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-016', 'Biang Silky Pudding Bubble Gum 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-017', 'Biang Silky Pudding Cookies & Cream 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('S-PUD-018', 'Biang Silky Pudding Brown Sugar 2', 'Bahan Setengah Jadi', 'pcs', false, NULL),
    ('K-CUP-001', 'Cup 4 OZ', 'Kemasan', 'pcs', true, NULL),
    ('K-CUP-002', 'Paper Cup 8 OZ', 'Kemasan', 'pcs', true, NULL),
    ('K-CUP-003', 'Cup 12 OZ', 'Kemasan', 'pcs', true, NULL),
    ('K-CUP-004', 'Cup 12 OZ Ranah', 'Kemasan', 'pcs', true, NULL),
    ('K-CUP-005', 'Cup 14 OZ', 'Kemasan', 'pcs', true, 'Small Cup - 14 Oz'),
    ('K-CUP-006', 'Cup 22 OZ', 'Kemasan', 'pcs', true, 'Large Cup - 22 Oz'),
    ('K-CUP-007', 'Cup Silky Pudding 8 OZ', 'Kemasan', 'pcs', true, NULL),
    ('K-CUP-008', 'Tutup Cup Ranah', 'Kemasan', 'pcs', true, NULL),
    ('K-CUP-009', 'Seal Cup', 'Kemasan', 'pcs', true, 'Cup Sealer'),
    ('K-CUP-010', 'Botol Ranah 1L', 'Kemasan', 'botol', true, NULL),
    ('K-ALT-001', 'Sedotan Kecil', 'Kemasan', 'pcs', true, NULL),
    ('K-ALT-002', 'Sedotan Boba', 'Kemasan', 'pcs', true, 'Sedotan Besar'),
    ('K-ALT-003', 'Sendok Ice Cream', 'Kemasan', 'pcs', true, NULL),
    ('K-ALT-004', 'Sendok Silky Pudding', 'Kemasan', 'pcs', true, NULL),
    ('K-ALT-005', 'Pisau Gonuts', 'Kemasan', 'pcs', true, 'Pisau Donut'),
    ('K-ALT-006', 'Garpu Gonuts', 'Kemasan', 'pcs', true, 'Garpu Donut'),
    ('K-ALT-007', 'Tray Donut', 'Kemasan', 'pcs', true, 'Paper Tray'),
    ('K-PLS-001', 'Plastik Cup 1 Panjang', 'Kemasan', 'pcs', true, 'Plastik Cup 1 Panjang (1 pack = 10)'),
    ('K-PLS-002', 'Plastik Cup 2 Panjang', 'Kemasan', 'pcs', true, 'Plastik Cup 2 Panjang (1 pack = 10)'),
    ('K-PLS-003', 'Plastik Cup 2 Takeaway', 'Kemasan', 'pcs', true, 'Plastik Cup 2 takeaway (1 pack = 5)'),
    ('K-PLS-004', 'Plastik Cup 4 Takeaway', 'Kemasan', 'pcs', true, 'Plastik Cup 4 takeaway (1 pack = 5)'),
    ('K-PLS-005', 'Paper Bag Silky Pudding', 'Kemasan', 'pcs', true, 'Paper Bag'),
    ('O-BRS-001', 'Cairan Pembersih Kaca 4L', 'Operasional', 'botol', true, 'Cairan Pembersih Kaca (4000)'),
    ('O-BRS-002', 'Cairan Pembersih Lantai 4L', 'Operasional', 'botol', true, 'Cairan Pembersih Lantai (4000)'),
    ('O-BRS-003', 'Cairan Cuci Piring 600ml', 'Operasional', 'botol', true, 'Ultra Pencuci Piring (1)'),
    ('O-BRS-004', 'Sabun Pencuci Tangan', 'Operasional', 'botol', true, NULL),
    ('O-BRS-005', 'Detergen', 'Operasional', 'pcs', true, 'detergen (1)'),
    ('O-BRS-006', 'Tissue Jolly', 'Operasional', 'pcs', true, 'Tissue Jolly (10)'),
    ('O-BRS-007', 'Hand Gloves', 'Operasional', 'pcs', true, 'Hand Gloves (100)'),
    ('O-BRS-008', 'Plastik Sampah Biru', 'Operasional', 'pcs', true, 'Plastik Sampah Biru (32)'),
    ('O-BRS-009', 'Hit/Baygon', 'Operasional', 'botol', true, 'hit/baygon (1)'),
    ('O-UMM-001', 'Kertas Thermal', 'Operasional', 'pcs', true, 'Kertas Thermal (10)'),
    ('O-UMM-002', 'Baterai AAA', 'Operasional', 'pcs', true, 'Batrai Kecil AAA (2)')
  ) AS x(code, name, category, unit, is_active, old_name)
  LOOP
    SELECT * INTO v_old FROM receiving_items i
    WHERE NOT (i.id = ANY (v_seen))
      AND (i.code = v.code OR lower(i.name) = lower(v.name) OR lower(i.name) = lower(v.old_name))
    ORDER BY (i.code = v.code) DESC, (lower(i.name) = lower(v.name)) DESC
    LIMIT 1;

    IF NOT FOUND THEN
      INSERT INTO receiving_items (code, name, category, unit, is_active)
      VALUES (v.code, v.name, v.category, v.unit, v.is_active)
      RETURNING * INTO v_new;

      INSERT INTO receiving_audit_logs (entity, entity_id, entity_label, action, actor_name, actor_role, reason, after)
      VALUES ('item', v_new.id, v_new.code || ' ' || v_new.name, 'created', 'Sistem', 'warehouse', c_reason,
              jsonb_build_object('name', v.name, 'category', v.category, 'unit', v.unit, 'is_active', v.is_active));
    ELSE
      v_keep := v_old.unit <> v.unit AND (
        v_old.pack_size IS NOT NULL
        OR EXISTS (SELECT 1 FROM receiving_lines l JOIN receivings r ON r.id = l.receiving_id
                   WHERE l.item_id = v_old.id AND r.status = 'active')
        OR EXISTS (SELECT 1 FROM receiving_out_lines l JOIN receiving_outs t ON t.id = l.out_id
                   WHERE l.item_id = v_old.id AND t.status = 'active'));

      UPDATE receiving_items
      SET code = v.code, name = v.name, category = v.category, is_active = v.is_active,
          unit = CASE WHEN v_keep THEN unit ELSE v.unit END
      WHERE id = v_old.id
      RETURNING * INTO v_new;

      INSERT INTO receiving_audit_logs (entity, entity_id, entity_label, action, actor_name, actor_role, reason, before, after)
      VALUES ('item', v_new.id, v_new.code || ' ' || v_new.name, 'updated', 'Sistem', 'warehouse', c_reason,
              (SELECT jsonb_object_agg(o.key, o.value) FROM jsonb_each(to_jsonb(v_old)) o
               WHERE o.key IN ('code','name','category','unit','is_active') AND o.value IS DISTINCT FROM to_jsonb(v_new) -> o.key),
              (SELECT jsonb_object_agg(n.key, n.value) FROM jsonb_each(to_jsonb(v_new)) n
               WHERE n.key IN ('code','name','category','unit','is_active') AND n.value IS DISTINCT FROM to_jsonb(v_old) -> n.key));
    END IF;
    v_seen := v_seen || v_new.id;
  END LOOP;

  FOR v_old IN SELECT * FROM receiving_items i WHERE i.is_active AND NOT (i.id = ANY (v_seen))
  LOOP
    UPDATE receiving_items SET is_active = false WHERE id = v_old.id;
    INSERT INTO receiving_audit_logs (entity, entity_id, entity_label, action, actor_name, actor_role, reason, before, after)
    VALUES ('item', v_old.id, v_old.code || ' ' || v_old.name, 'deactivated', 'Sistem', 'warehouse', c_reason,
            '{"is_active": true}', '{"is_active": false}');
  END LOOP;
END;
$$;

-- Hasil: ringkasan, lalu barang yang perlu dilihat
WITH g AS (
  SELECT a.action, b.*
  FROM receiving_audit_logs a JOIN receiving_stock_balance() b ON b.id = a.entity_id
  WHERE a.entity = 'item' AND a.reason = 'Samakan dengan Accurate'
)
SELECT keterangan, kode, nama, satuan, stok_bagus, stok_reject FROM (
  SELECT 1 AS urut, 'Barang dari Accurate: ' || count(*) FILTER (WHERE action <> 'deactivated')
         || ' (' || count(*) FILTER (WHERE action = 'updated') || ' diperbarui, '
         || count(*) FILTER (WHERE action = 'created') || ' baru)' AS keterangan,
         NULL AS kode, NULL AS nama, NULL AS satuan, NULL::numeric AS stok_bagus, NULL::numeric AS stok_reject
  FROM g
  UNION ALL
  SELECT 2, 'Satuan belum pcs/botol/dus', code, name, unit, stock, reject_stock
  FROM g WHERE action <> 'deactivated' AND unit NOT IN ('pcs', 'botol', 'dus')
  UNION ALL
  SELECT 3, 'Tidak ada di Accurate, dinonaktifkan', code, name, unit, stock, reject_stock
  FROM g WHERE action = 'deactivated' AND NOT is_active
) h ORDER BY urut, nama;
