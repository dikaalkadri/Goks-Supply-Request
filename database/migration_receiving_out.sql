-- ============================================================
-- MIGRASI: Barang Keluar, Barang Reject & Satuan Besar (dus) Kantor
-- Jalankan sekali di Supabase SQL Editor (setelah migration_receiving.sql).
-- Aman dijalankan ulang. Data penerimaan yang sudah ada tidak diubah.
--
-- Barang reject tetap di kantor: pindah dari stok bagus ke stok reject.
--   Stok bagus  = masuk (penerimaan aktif) - keluar - reject
--   Stok reject = reject - reject yang dikeluarkan
-- Dihitung per barang dalam satuan master saat ini, gabungan semua PIC.
--
-- Satuan besar: mis. 1 dus = 600 pcs. Jumlah selalu disimpan dalam satuan
-- master (pcs); dus hanya pilihan saat input dan tampilan.
-- ============================================================

-- ------------------------------------------------------------
-- 0. Satuan besar per barang: 1 pack_unit = pack_size unit.
--    Isi awal di bawah hanya dipasang sekali, saat kolomnya baru dibuat.
--    Setelah itu diatur di Admin > Master Barang Kantor.
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'receiving_items' AND column_name = 'pack_size'
  ) THEN
    ALTER TABLE receiving_items
      ADD COLUMN pack_unit TEXT,
      ADD COLUMN pack_size NUMERIC(12,2),
      ADD CONSTRAINT receiving_items_pack_check CHECK (
        (pack_unit IS NULL AND pack_size IS NULL)
        OR (pack_unit IS NOT NULL AND pack_size IS NOT NULL AND pack_size > 1 AND pack_unit <> unit)
      );

    UPDATE receiving_items SET pack_unit = 'dus', pack_size = 600
    WHERE unit = 'pcs' AND lower(name) = 'cone';

    UPDATE receiving_items SET pack_unit = 'dus', pack_size = 1000
    WHERE unit = 'pcs' AND lower(name) IN
      ('small cup - 14 oz', 'large cup - 22 oz', 'cup 12 oz', 'cup 4 oz', 'cup twist');
  END IF;
END;
$$;

-- Isi per dus saat transaksi dicatat (snapshot, seperti nama dan satuan)
ALTER TABLE receiving_lines ADD COLUMN IF NOT EXISTS pack_unit TEXT;
ALTER TABLE receiving_lines ADD COLUMN IF NOT EXISTS pack_size NUMERIC(12,2);

-- ------------------------------------------------------------
-- 1. Transaksi dan baris barang. Jenis (kind):
--    out        = keluar dari stok bagus      (KLR-YYMMDD-XXX)
--    reject     = jadi reject, tetap di kantor (RJT-YYMMDD-XXX)
--    reject_out = keluar dari stok reject     (KLR-YYMMDD-XXX)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS receiving_outs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  out_code      TEXT NOT NULL UNIQUE,
  pic_id        UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  pic_name      TEXT NOT NULL,                  -- snapshot nama PIC
  kind          TEXT NOT NULL DEFAULT 'out',
  destination   TEXT,                           -- tujuan / penerima (barang keluar)
  reject_reason TEXT,                           -- alasan reject (barang reject)
  note          TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','void')),
  revision      INTEGER NOT NULL DEFAULT 1,     -- naik setiap koreksi admin
  void_reason   TEXT,
  voided_at     TIMESTAMPTZ,
  out_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS receiving_out_lines (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  out_id        UUID NOT NULL REFERENCES receiving_outs(id) ON DELETE CASCADE,
  item_id       UUID NOT NULL REFERENCES receiving_items(id) ON DELETE RESTRICT,
  item_code     TEXT NOT NULL,                  -- snapshot dari master
  item_name     TEXT NOT NULL,
  unit          TEXT NOT NULL,
  qty           NUMERIC(12,2) NOT NULL CHECK (qty > 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bila versi sebelumnya dari file ini sudah pernah dijalankan
ALTER TABLE receiving_outs ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'out';
ALTER TABLE receiving_outs ADD COLUMN IF NOT EXISTS reject_reason TEXT;
ALTER TABLE receiving_outs ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1;
ALTER TABLE receiving_outs ALTER COLUMN destination DROP NOT NULL;
ALTER TABLE receiving_out_lines ADD COLUMN IF NOT EXISTS pack_unit TEXT;
ALTER TABLE receiving_out_lines ADD COLUMN IF NOT EXISTS pack_size NUMERIC(12,2);
DROP FUNCTION IF EXISTS create_receiving_out(UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, JSONB);
DROP FUNCTION IF EXISTS receiving_stock_balance();

ALTER TABLE receiving_outs DROP CONSTRAINT IF EXISTS receiving_outs_kind_check;
ALTER TABLE receiving_outs ADD CONSTRAINT receiving_outs_kind_check CHECK (
  (kind IN ('out','reject_out') AND destination IS NOT NULL) OR (kind = 'reject' AND reject_reason IS NOT NULL)
);

DROP TRIGGER IF EXISTS trg_receiving_outs_updated_at ON receiving_outs;
CREATE TRIGGER trg_receiving_outs_updated_at
  BEFORE UPDATE ON receiving_outs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE INDEX IF NOT EXISTS idx_receiving_outs_out_at     ON receiving_outs(out_at DESC);
CREATE INDEX IF NOT EXISTS idx_receiving_outs_pic        ON receiving_outs(pic_id);
CREATE INDEX IF NOT EXISTS idx_receiving_out_lines_out   ON receiving_out_lines(out_id);
CREATE INDEX IF NOT EXISTS idx_receiving_out_lines_item  ON receiving_out_lines(item_id);

-- Hanya server (service role) yang mengakses.
ALTER TABLE receiving_outs      ENABLE ROW LEVEL SECURITY;
ALTER TABLE receiving_out_lines ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 2. Audit log juga mencatat barang keluar & reject (entity = 'out')
-- ------------------------------------------------------------
ALTER TABLE receiving_audit_logs DROP CONSTRAINT IF EXISTS receiving_audit_logs_entity_check;
ALTER TABLE receiving_audit_logs ADD CONSTRAINT receiving_audit_logs_entity_check
  CHECK (entity IN ('receiving','item','out'));

-- ------------------------------------------------------------
-- 3. Stok per barang (satuan master saat ini):
--    stock = qty_in - qty_out - reject_stock
--    qty_out mencakup barang keluar dari stok bagus maupun stok reject.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION receiving_stock_balance()
RETURNS TABLE (
  id UUID, code TEXT, name TEXT, category TEXT, unit TEXT, is_active BOOLEAN,
  qty_in NUMERIC, qty_out NUMERIC, reject_stock NUMERIC, stock NUMERIC,
  pack_unit TEXT, pack_size NUMERIC
)
LANGUAGE sql STABLE
AS $$
  SELECT i.id, i.code, i.name, i.category, i.unit, i.is_active,
         COALESCE(m.qty_in, 0) AS qty_in,
         COALESCE(o.qty_out, 0) + COALESCE(o.qty_reject_out, 0) AS qty_out,
         COALESCE(o.qty_reject, 0) - COALESCE(o.qty_reject_out, 0) AS reject_stock,
         COALESCE(m.qty_in, 0) - COALESCE(o.qty_out, 0) - COALESCE(o.qty_reject, 0) AS stock,
         i.pack_unit, i.pack_size
  FROM receiving_items i
  LEFT JOIN (
    SELECT l.item_id, l.unit, SUM(l.qty) AS qty_in
    FROM receiving_lines l JOIN receivings r ON r.id = l.receiving_id
    WHERE r.status = 'active' GROUP BY 1, 2
  ) m ON m.item_id = i.id AND m.unit = i.unit
  LEFT JOIN (
    SELECT l.item_id, l.unit,
           SUM(l.qty) FILTER (WHERE t.kind = 'out')        AS qty_out,
           SUM(l.qty) FILTER (WHERE t.kind = 'reject')     AS qty_reject,
           SUM(l.qty) FILTER (WHERE t.kind = 'reject_out') AS qty_reject_out
    FROM receiving_out_lines l JOIN receiving_outs t ON t.id = l.out_id
    WHERE t.status = 'active' GROUP BY 1, 2
  ) o ON o.item_id = i.id AND o.unit = i.unit;
$$;

-- ------------------------------------------------------------
-- 4. Simpan transaksi: cek stok asal + simpan dalam satu langkah.
--    Dikunci bergantian supaya dua input bersamaan tidak membuat stok minus.
--    p_lines: [{ "item_id": "...", "qty": 2 }], barang yang sama digabung.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_receiving_out(
  p_kind TEXT, p_pic_id UUID, p_pic_name TEXT, p_destination TEXT, p_reject_reason TEXT, p_note TEXT,
  p_out_at TIMESTAMPTZ, p_lines JSONB
)
RETURNS JSON
LANGUAGE plpgsql
AS $$
DECLARE
  v_id     UUID;
  v_code   TEXT;
  v_prefix TEXT := CASE WHEN p_kind = 'reject' THEN 'RJT-' ELSE 'KLR-' END
                   || to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || '-';
  v_seq    INTEGER;
  v_out_at TIMESTAMPTZ := COALESCE(p_out_at, NOW());
  v_short  RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('receiving_out'));

  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Tambahkan minimal satu barang.';
  END IF;

  SELECT COALESCE(b.name, 'Barang') AS name, COALESCE(b.unit, '') AS unit, COALESCE(b.available, 0) AS available
    INTO v_short
  FROM (
    SELECT (e->>'item_id')::uuid AS item_id, SUM((e->>'qty')::numeric) AS qty
    FROM jsonb_array_elements(p_lines) e GROUP BY 1
  ) x
  LEFT JOIN (
    SELECT s.id, s.name, s.unit, CASE WHEN p_kind = 'reject_out' THEN s.reject_stock ELSE s.stock END AS available
    FROM receiving_stock_balance() s
  ) b ON b.id = x.item_id
  WHERE b.id IS NULL OR x.qty > b.available
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Stok % % tidak cukup. Sisa: % %.',
      CASE WHEN p_kind = 'reject_out' THEN 'reject' ELSE 'bagus' END,
      v_short.name, replace(trim_scale(v_short.available)::text, '.', ','), v_short.unit;
  END IF;

  SELECT COALESCE(MAX(substr(out_code, length(v_prefix) + 1)::integer), 0) + 1 INTO v_seq
  FROM receiving_outs WHERE out_code LIKE v_prefix || '%';
  v_code := v_prefix || lpad(v_seq::text, GREATEST(3, length(v_seq::text)), '0');

  INSERT INTO receiving_outs (out_code, kind, pic_id, pic_name, destination, reject_reason, note, out_at)
  VALUES (v_code, p_kind, p_pic_id, p_pic_name, p_destination, p_reject_reason, p_note, v_out_at)
  RETURNING id INTO v_id;

  INSERT INTO receiving_out_lines (out_id, item_id, item_code, item_name, unit, qty, pack_unit, pack_size)
  SELECT v_id, i.id, i.code, i.name, i.unit, x.qty, i.pack_unit, i.pack_size
  FROM (
    SELECT (e->>'item_id')::uuid AS item_id, SUM((e->>'qty')::numeric) AS qty
    FROM jsonb_array_elements(p_lines) e GROUP BY 1
  ) x
  JOIN receiving_items i ON i.id = x.item_id;

  RETURN json_build_object('id', v_id, 'out_code', v_code, 'out_at', v_out_at);
END;
$$;

-- ------------------------------------------------------------
-- 5. Batalkan transaksi: jumlahnya kembali ke stok asal. Reject yang barangnya
--    sudah dikeluarkan tidak bisa dibatalkan (stok reject akan minus).
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION void_receiving_out(p_id UUID, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_kind TEXT;
  v_name TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('receiving_out'));

  UPDATE receiving_outs SET status = 'void', void_reason = p_reason, voided_at = NOW()
  WHERE id = p_id AND status = 'active' RETURNING kind INTO v_kind;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi sudah dibatalkan.';
  END IF;

  IF v_kind = 'reject' THEN
    SELECT v.item_name INTO v_name
    FROM receiving_out_lines v
    WHERE v.out_id = p_id AND (
      SELECT COALESCE(SUM(CASE t.kind WHEN 'reject' THEN l.qty WHEN 'reject_out' THEN -l.qty ELSE 0 END), 0)
      FROM receiving_out_lines l JOIN receiving_outs t ON t.id = l.out_id
      WHERE t.status = 'active' AND l.item_id = v.item_id AND l.unit = v.unit
    ) < 0
    LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'Tidak bisa dibatalkan: % dari stok reject sudah dikeluarkan. Batalkan dulu barang keluarnya.', v_name;
    END IF;
  END IF;
END;
$$;

-- ------------------------------------------------------------
-- 6. Koreksi transaksi (admin): ganti barang/jumlah/keterangan dalam satu
--    langkah. Ditolak bila membuat stok bagus atau stok reject minus.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION revise_receiving_out(
  p_id UUID, p_destination TEXT, p_reject_reason TEXT, p_note TEXT, p_lines JSONB
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_before JSONB;
  v_short  RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('receiving_out'));

  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Tambahkan minimal satu barang.';
  END IF;

  SELECT jsonb_object_agg(b.id, jsonb_build_array(b.stock, b.reject_stock)) INTO v_before
  FROM receiving_stock_balance() b;

  UPDATE receiving_outs
  SET destination = p_destination, reject_reason = p_reject_reason, note = p_note, revision = revision + 1
  WHERE id = p_id AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaksi sudah dibatalkan.';
  END IF;

  DELETE FROM receiving_out_lines WHERE out_id = p_id;
  INSERT INTO receiving_out_lines (out_id, item_id, item_code, item_name, unit, qty, pack_unit, pack_size)
  SELECT p_id, i.id, i.code, i.name, i.unit, x.qty, i.pack_unit, i.pack_size
  FROM (
    SELECT (e->>'item_id')::uuid AS item_id, SUM((e->>'qty')::numeric) AS qty
    FROM jsonb_array_elements(p_lines) e GROUP BY 1
  ) x
  JOIN receiving_items i ON i.id = x.item_id;

  -- Hanya stok yang menjadi lebih minus karena koreksi ini yang ditolak
  SELECT c.label, c.name, c.unit, -c.after AS lacking INTO v_short
  FROM (
    SELECT 'bagus' AS label, b.name, b.unit, b.stock AS after, (v_before->b.id::text->>0)::numeric AS before
    FROM receiving_stock_balance() b
    UNION ALL
    SELECT 'reject', b.name, b.unit, b.reject_stock, (v_before->b.id::text->>1)::numeric
    FROM receiving_stock_balance() b
  ) c
  WHERE c.after < 0 AND c.after < c.before
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Stok % % tidak cukup untuk koreksi ini (kurang % %).',
      v_short.label, v_short.name, replace(trim_scale(v_short.lacking)::text, '.', ','), v_short.unit;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION receiving_stock_balance() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION create_receiving_out(TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION void_receiving_out(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION revise_receiving_out(UUID, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION receiving_stock_balance() TO service_role;
GRANT EXECUTE ON FUNCTION create_receiving_out(TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION void_receiving_out(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION revise_receiving_out(UUID, TEXT, TEXT, TEXT, JSONB) TO service_role;

-- Muat ulang cache API Supabase supaya tabel baru langsung terbaca
NOTIFY pgrst, 'reload schema';

-- Cek: barang yang punya satuan besar (harus muncul Cone 600 dan cup 1000)
SELECT code, name, '1 ' || pack_unit || ' = ' || trim_scale(pack_size) || ' ' || unit AS isi, qty_in, qty_out, reject_stock, stock
FROM receiving_stock_balance() WHERE pack_unit IS NOT NULL ORDER BY name;
