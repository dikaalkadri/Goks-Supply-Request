import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff, dbError, fail, readPack, writeAudit, UUID_RE } from '@/lib/receiving/server';

type Params = { params: Promise<{ id: string }> };
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

// PATCH: { name?, category?, unit?, pack_unit?, pack_size?, is_active? }. Past transactions keep the
// name/unit they were saved with (snapshot), so edits never rewrite history.
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;
  if (!UUID_RE.test(id)) return fail('Barang tidak ditemukan.', 404);

  const supabase = await createAdminClient();
  const { data: current, error: getErr } = await supabase.from('receiving_items').select('*').eq('id', id).maybeSingle();
  if (getErr) return dbError(getErr, 'Gagal memuat barang.');
  if (!current) return fail('Barang tidak ditemukan.', 404);

  const body = await req.json().catch(() => ({}));
  const update: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = clean(body.name, 150);
    if (!name) return fail('Nama barang wajib diisi.');
    if (name !== current.name) update.name = name;
  }
  if (body.category !== undefined) {
    const category = clean(body.category, 60) || null;
    if (category !== current.category) update.category = category;
  }
  if (body.unit !== undefined) {
    const unit = clean(body.unit, 30).toLowerCase();
    if (!unit) return fail('Satuan wajib diisi.');
    if (unit !== current.unit) update.unit = unit;
  }
  if (body.unit !== undefined || body.pack_unit !== undefined || body.pack_size !== undefined) {
    const now = { pack_unit: current.pack_unit ?? null, pack_size: current.pack_size == null ? null : Number(current.pack_size) };
    const checked = readPack(
      { pack_unit: body.pack_unit === undefined ? now.pack_unit : body.pack_unit, pack_size: body.pack_size === undefined ? now.pack_size : body.pack_size },
      String(update.unit ?? current.unit)
    );
    if ('error' in checked) return fail(checked.error);
    if (checked.pack.pack_unit !== now.pack_unit) update.pack_unit = checked.pack.pack_unit;
    if (checked.pack.pack_size !== now.pack_size) update.pack_size = checked.pack.pack_size;
  }
  if (body.is_active !== undefined && Boolean(body.is_active) !== current.is_active) update.is_active = Boolean(body.is_active);
  if (Object.keys(update).length === 0) return fail('Tidak ada perubahan.');

  const { data, error } = await supabase.from('receiving_items').update(update).eq('id', id).select('*').single();
  if (error) {
    if (error.code === '23505') return fail('Nama barang sudah ada di master.', 409);
    return dbError(error, 'Gagal memperbarui barang.');
  }

  const onlyStatus = Object.keys(update).length === 1 && 'is_active' in update;
  const before = Object.fromEntries(Object.keys(update).map((k) => [k, current[k] ?? null]));
  await writeAudit(supabase, auth.session, {
    entity: 'item', entity_id: id, entity_label: `${data.code} ${data.name}`,
    action: onlyStatus ? (update.is_active ? 'activated' : 'deactivated') : 'updated',
    before, after: update,
  });
  return NextResponse.json({ data });
}

// DELETE: only for items never used in a transaction; otherwise deactivate
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;
  if (!UUID_RE.test(id)) return fail('Barang tidak ditemukan.', 404);

  const supabase = await createAdminClient();
  const { data: current } = await supabase.from('receiving_items').select('*').eq('id', id).maybeSingle();
  if (!current) return fail('Barang tidak ditemukan.', 404);

  const { count } = await supabase.from('receiving_lines').select('id', { count: 'exact', head: true }).eq('item_id', id);
  if ((count ?? 0) > 0) {
    return fail(`Barang sudah tercatat di ${count} penerimaan dan tidak bisa dihapus. Nonaktifkan saja agar tidak muncul di dropdown.`, 409);
  }

  const { error } = await supabase.from('receiving_items').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') return fail('Barang sudah dipakai di transaksi. Nonaktifkan saja.', 409);
    return dbError(error, 'Gagal menghapus barang.');
  }
  await writeAudit(supabase, auth.session, {
    entity: 'item', entity_id: id, entity_label: `${current.code} ${current.name}`, action: 'deleted',
    before: { name: current.name, category: current.category, unit: current.unit },
  });
  return NextResponse.json({ success: true });
}
