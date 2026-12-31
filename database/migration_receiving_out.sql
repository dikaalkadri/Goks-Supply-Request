-- ============================================================
-- MIGRASI: Barang Keluar Kantor (menu PIC Penerimaan)
-- Jalankan sekali di Supabase SQL Editor (setelah migration_receiving.sql).
-- Aman dijalankan ulang. Data penerimaan yang sudah ada tidak diubah.
--
-- Sisa stok = total masuk (penerimaan aktif) - total keluar (barang keluar
-- aktif), dihitung per barang dalam satuan master saat ini, gabungan semua PIC.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Transaksi barang keluar (KLR-YYMMDD-XXX) dan baris barang
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS receiving_outs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  out_code      TEXT NOT NULL UNIQUE,
  pic_id        UUID REFERENCES staff_users(id) ON DELETE SET NULL,
  pic_name      TEXT NOT NULL,                  -- snapshot nama PIC
  destination   TEXT NOT NULL,                  -- tujuan / penerima barang
  note          TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','void')),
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
-- 2. Audit log juga mencatat barang keluar (entity = 'out')
-- ------------------------------------------------------------
ALTER TABLE receiving_audit_logs DROP CONSTRAINT IF EXISTS receiving_audit_logs_entity_check;
ALTER TABLE receiving_audit_logs ADD CONSTRAINT receiving_audit_logs_entity_check
  CHECK (entity IN ('receiving','item','out'));

-- ------------------------------------------------------------
-- 3. Sisa stok per barang (satuan master saat ini)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION receiving_stock_balance()
RETURNS TABLE (id UUID, code TEXT, name TEXT, category TEXT, unit TEXT, stock NUMERIC)
LANGUAGE sql STABLE
AS $$
  SELECT i.id, i.code, i.name, i.category, i.unit,
         COALESCE((SELECT SUM(l.qty) FROM receiving_lines l
                   JOIN receivings r ON r.id = l.receiving_id
                   WHERE l.item_id = i.id AND l.unit = i.unit AND r.status = 'active'), 0)
       - COALESCE((SELECT SUM(ol.qty) FROM receiving_out_lines ol
                   JOIN receiving_outs o ON o.id = ol.out_id
                   WHERE ol.item_id = i.id AND ol.unit = i.unit AND o.status = 'active'), 0) AS stock
  FROM receiving_items i;
$$;

-- ------------------------------------------------------------
-- 4. Simpan barang keluar: cek sisa stok + simpan dalam satu transaksi.
--    Dikunci bergantian supaya dua input bersamaan tidak membuat stok minus.
--    p_lines: [{ "item_id": "...", "qty": 2 }], barang yang sama digabung.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_receiving_out(
  p_pic_id UUID, p_pic_name TEXT, p_destination TEXT, p_note TEXT, p_out_at TIMESTAMPTZ, p_lines JSONB
)
RETURNS JSON
LANGUAGE plpgsql
AS $$
DECLARE
  v_id     UUID;
  v_code   TEXT;
  v_prefix TEXT := 'KLR-' || to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || '-';
  v_seq    INTEGER;
  v_out_at TIMESTAMPTZ := COALESCE(p_out_at, NOW());
  v_short  RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('receiving_out'));

  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Tambahkan minimal satu barang.';
  END IF;

  SELECT COALESCE(b.name, 'Barang') AS name, COALESCE(b.unit, '') AS unit, COALESCE(b.stock, 0) AS stock
    INTO v_short
  FROM (
    SELECT (e->>'item_id')::uuid AS item_id, SUM((e->>'qty')::numeric) AS qty
    FROM jsonb_array_elements(p_lines) e GROUP BY 1
  ) x
  LEFT JOIN receiving_stock_balance() b ON b.id = x.item_id
  WHERE b.id IS NULL OR x.qty > b.stock
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Stok % tidak cukup. Sisa stok: % %.',
      v_short.name, replace(trim_scale(v_short.stock)::text, '.', ','), v_short.unit;
  END IF;

  SELECT COALESCE(MAX(substr(out_code, length(v_prefix) + 1)::integer), 0) + 1 INTO v_seq
  FROM receiving_outs WHERE out_code LIKE v_prefix || '%';
  v_code := v_prefix || lpad(v_seq::text, GREATEST(3, length(v_seq::text)), '0');

  INSERT INTO receiving_outs (out_code, pic_id, pic_name, destination, note, out_at)
  VALUES (v_code, p_pic_id, p_pic_name, p_destination, p_note, v_out_at)
  RETURNING id INTO v_id;

  INSERT INTO receiving_out_lines (out_id, item_id, item_code, item_name, unit, qty)
  SELECT v_id, i.id, i.code, i.name, i.unit, x.qty
  FROM (
    SELECT (e->>'item_id')::uuid AS item_id, SUM((e->>'qty')::numeric) AS qty
    FROM jsonb_array_elements(p_lines) e GROUP BY 1
  ) x
  JOIN receiving_items i ON i.id = x.item_id;

  RETURN json_build_object('id', v_id, 'out_code', v_code, 'out_at', v_out_at);
END;
$$;

REVOKE ALL ON FUNCTION receiving_stock_balance() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION create_receiving_out(UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION receiving_stock_balance() TO service_role;
GRANT EXECUTE ON FUNCTION create_receiving_out(UUID, TEXT, TEXT, TEXT, TIMESTAMPTZ, JSONB) TO service_role;

-- Muat ulang cache API Supabase supaya tabel baru langsung terbaca
NOTIFY pgrst, 'reload schema';

-- Cek: sisa stok barang yang pernah masuk
SELECT code, name, stock, unit FROM receiving_stock_balance() WHERE stock <> 0 ORDER BY name;
