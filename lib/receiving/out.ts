import { NextResponse } from 'next/server';
import type { StaffSession } from '@/lib/auth/admin-session';
import { startOfDayWIB, endOfDayWIB, dateWIB } from '@/lib/utils/date-range';
import {
  UUID_RE, dbError, fail, isMissingTable, lineSnapshot, parseReceivedAt, validateLines, writeAudit, type ListParams, type Supabase,
} from '@/lib/receiving/server';
import type { ReceivingBalance, ReceivingOut, ReceivingOutKind, ReceivingSnapshot, ReceivingStockItem } from '@/types';

// Barang keluar & barang reject kantor. Rejected goods stay in the office: they
// move from good stock to reject stock and can leave from there (reject_out).
// Stock check + write run in DB functions (migration_receiving_out.sql), so
// neither stock can go below 0.

const OUT_SELECT = '*, receiving_out_lines(*)';

function outError(error: { code?: string; message?: string }, fallback: string) {
  if (isMissingTable(error)) return fail('Fitur barang keluar & reject belum diaktifkan (jalankan migration_receiving_out.sql).', 503);
  // P0001 = RAISE EXCEPTION in the DB function, already worded for the user
  if (error.code === 'P0001' && error.message) return fail(error.message, 409);
  return dbError(error, fallback);
}

/** Same rule as receipts. Warehouse: any active one. PIC: own, entered today (WIB). */
const canVoid = (session: StaffSession, o: Pick<ReceivingOut, 'status' | 'pic_id' | 'created_at'>) =>
  o.status === 'active' && (session.role === 'warehouse' || (o.pic_id === session.id && dateWIB(o.created_at) === dateWIB()));

const text = (v: unknown, max = 150) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Destination or reject reason (required, depending on the kind) and note. */
function readDetails(kind: ReceivingOutKind, body: Record<string, unknown>) {
  const destination = kind === 'reject' ? null : text(body.destination);
  const reject_reason = kind === 'reject' ? text(body.reject_reason) : null;
  if (destination === '') return { error: 'Tujuan / penerima barang wajib diisi.' };
  if (reject_reason === '') return { error: 'Alasan reject wajib diisi.' };
  return { details: { destination, reject_reason, note: text(body.note, 1000) || null } };
}

/** Valid lines. Deactivated items may still leave while there is stock, so all ids are kept. */
function readLines(supabase: Supabase, raw: unknown) {
  const ids = Array.isArray(raw) ? raw.map((l) => String(l?.item_id ?? '')) : [];
  return validateLines(supabase, raw, new Set(ids));
}

const snapshot = (o: ReceivingOut) => ({
  kind: o.kind,
  destination: o.destination,
  reject_reason: o.reject_reason,
  note: o.note,
  lines: (o.receiving_out_lines ?? []).map(lineSnapshot),
}) satisfies ReceivingSnapshot & Record<string, unknown>;

/** Every master item with its totals, for the Warehouse. */
export async function listBalances(supabase: Supabase) {
  const { data, error } = await supabase.rpc('receiving_stock_balance').order('name');
  if (error) return outError(error, 'Gagal memuat stok.');
  const rows = ((data ?? []) as ReceivingBalance[]).map((b) => ({
    ...b, qty_in: Number(b.qty_in), qty_out: Number(b.qty_out), reject_stock: Number(b.reject_stock), stock: Number(b.stock),
  }));
  return NextResponse.json({ data: rows }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Items available in good or reject stock, for the form's dropdown. */
export async function listStockItems(supabase: Supabase, source: 'good' | 'reject') {
  const column = source === 'reject' ? 'reject_stock' : 'stock';
  const { data, error } = await supabase.rpc('receiving_stock_balance').gt(column, 0).order('name');
  if (error) return outError(error, 'Gagal memuat sisa stok.');
  const items: ReceivingStockItem[] = ((data ?? []) as (ReceivingStockItem & { reject_stock: number })[])
    .map(({ id, code, name, category, unit, pack_unit, pack_size, ...i }) => ({ id, code, name, category, unit, pack_unit, pack_size, stock: Number(i[column]) }));
  return NextResponse.json({ data: items }, { headers: { 'Cache-Control': 'no-store' } });
}

/** Newest first: goods that left, or goods that became reject. A PIC only gets their own. */
export async function listOuts(supabase: Supabase, session: StaffSession, p: ListParams, view: 'out' | 'reject') {
  let query = supabase
    .from('receiving_outs')
    .select(p.item ? `${OUT_SELECT}, match:receiving_out_lines!inner(id)` : OUT_SELECT, { count: 'exact' })
    .in('kind', view === 'reject' ? ['reject'] : ['out', 'reject_out']);
  if (session.role !== 'warehouse') query = query.eq('pic_id', session.id);
  if (p.item) query = query.ilike('match.item_name', `%${p.item}%`);
  const fromTs = startOfDayWIB(p.dateFrom);
  const toTs = endOfDayWIB(p.dateTo);
  if (fromTs) query = query.gte('out_at', fromTs);
  if (toTs) query = query.lte('out_at', toTs);
  if (p.search) query = query.or(`out_code.ilike.%${p.search}%,pic_name.ilike.%${p.search}%,destination.ilike.%${p.search}%,reject_reason.ilike.%${p.search}%,note.ilike.%${p.search}%`);

  const offset = (p.page - 1) * p.limit;
  const { data, error, count } = await query.order('out_at', { ascending: false }).range(offset, offset + p.limit - 1);
  if (error) return outError(error, 'Gagal memuat transaksi.');

  const rows = ((data ?? []) as unknown as (ReceivingOut & { match?: unknown })[]).map(({ match: _m, ...o }) => ({
    ...o,
    can_void: canVoid(session, o),
  }));
  return NextResponse.json({ data: rows, total: count ?? 0, page: p.page, limit: p.limit }, { headers: { 'Cache-Control': 'no-store' } });
}

/**
 * POST body: { kind, lines: [{ item_id, qty }], destination | reject_reason, note?, out_date?, out_time? }
 * reject_reason for kind "reject", destination otherwise.
 */
export async function createOut(supabase: Supabase, session: StaffSession, body: Record<string, unknown>) {
  const kind = body.kind as ReceivingOutKind;
  if (!['out', 'reject', 'reject_out'].includes(kind)) return fail('Jenis transaksi tidak dikenal.');
  const { details, error: invalid } = readDetails(kind, body);
  if (!details) return fail(invalid);

  const outAt = parseReceivedAt(body.out_date, body.out_time, kind === 'reject' ? 'barang reject' : 'barang keluar');
  if ('error' in outAt) return fail(outAt.error);

  const checked = await readLines(supabase, body.lines);
  if ('error' in checked) return fail(checked.error);

  const { data, error } = await supabase.rpc('create_receiving_out', {
    p_kind: kind,
    p_pic_id: session.id,
    p_pic_name: session.name,
    p_destination: details.destination,
    p_reject_reason: details.reject_reason,
    p_note: details.note,
    p_out_at: outAt.value,
    p_lines: checked.lines.map(({ item_id, qty }) => ({ item_id, qty })),
  });
  if (error) return outError(error, 'Gagal menyimpan transaksi.');

  const created = data as { id: string; out_code: string; out_at: string };
  await writeAudit(supabase, session, {
    entity: 'out', entity_id: created.id, entity_label: created.out_code, action: 'created',
    after: { kind, out_at: created.out_at, ...details, lines: checked.lines.map(lineSnapshot) },
  });
  return NextResponse.json({ data: { id: created.id, out_code: created.out_code } }, { status: 201 });
}

/**
 * PATCH body:
 *   { action: 'void', reason }  -> cancel; quantities return to the stock they came from
 *   { action: 'correct', reason, lines, destination | reject_reason, note? }  -> Warehouse only
 */
export async function updateOut(supabase: Supabase, session: StaffSession, id: string, body: Record<string, unknown>) {
  if (!UUID_RE.test(id)) return fail('Transaksi tidak ditemukan.', 404);
  const reason = text(body.reason, 500);
  if (reason.length < 3) return fail('Alasan wajib diisi (minimal 3 karakter).');

  const { data, error } = await supabase.from('receiving_outs').select(OUT_SELECT).eq('id', id).maybeSingle();
  if (error) return outError(error, 'Gagal memuat transaksi.');
  const current = data as unknown as ReceivingOut | null;
  if (!current || (session.role !== 'warehouse' && current.pic_id !== session.id)) return fail('Transaksi tidak ditemukan.', 404);
  if (current.status === 'void') return fail('Transaksi sudah dibatalkan.', 409);
  if (!canVoid(session, current)) return fail('Pembatalan hanya bisa dilakukan di hari yang sama. Hubungi Warehouse.', 403);
  const before = snapshot(current);
  const audit = { entity: 'out' as const, entity_id: id, entity_label: current.out_code, reason, before };

  if (body.action === 'void') {
    const { error: e } = await supabase.rpc('void_receiving_out', { p_id: id, p_reason: reason });
    if (e) return outError(e, 'Gagal membatalkan transaksi.');
    await writeAudit(supabase, session, { ...audit, action: 'voided' });
  } else if (body.action === 'correct' && session.role === 'warehouse') {
    const { details, error: invalid } = readDetails(current.kind, body);
    if (!details) return fail(invalid);
    const checked = await readLines(supabase, body.lines);
    if ('error' in checked) return fail(checked.error);

    const after = { kind: current.kind, ...details, lines: checked.lines.map(lineSnapshot) };
    const sorted = (x: typeof after) => JSON.stringify({ ...x, lines: [...x.lines].sort((a, b) => a.item_code.localeCompare(b.item_code)) });
    if (sorted(after) === sorted(before)) return fail('Tidak ada perubahan untuk disimpan.');

    const { error: e } = await supabase.rpc('revise_receiving_out', {
      p_id: id,
      p_destination: details.destination,
      p_reject_reason: details.reject_reason,
      p_note: details.note,
      p_lines: checked.lines.map(({ item_id, qty }) => ({ item_id, qty })),
    });
    if (e) return outError(e, 'Gagal menyimpan koreksi.');
    await writeAudit(supabase, session, { ...audit, action: 'corrected', after });
  } else {
    return fail('Aksi tidak dikenal.');
  }
  return NextResponse.json({ data: { id } });
}
