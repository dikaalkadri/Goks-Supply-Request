import { NextResponse } from 'next/server';
import type { StaffSession } from '@/lib/auth/admin-session';
import { startOfDayWIB, endOfDayWIB, dateWIB } from '@/lib/utils/date-range';
import {
  UUID_RE, dbError, fail, isMissingTable, parseReceivedAt, validateLines, writeAudit, type ListParams, type Supabase,
} from '@/lib/receiving/server';
import type { ReceivingOut, ReceivingOutKind, ReceivingSnapshot, ReceivingStockItem } from '@/types';

// Barang keluar & barang reject kantor. Rejected goods stay in the office: they
// move from good stock to reject stock and can leave from there (reject_out).
// Stock check + write run in DB functions (migration_receiving_out.sql), so
// neither stock can go below 0.

const OUT_SELECT = '*, receiving_out_lines(id, item_id, item_code, item_name, unit, qty)';

function outError(error: { code?: string; message?: string }, fallback: string) {
  if (isMissingTable(error)) return fail('Fitur barang keluar & reject belum diaktifkan (jalankan migration_receiving_out.sql).', 503);
  // P0001 = RAISE EXCEPTION in the DB function, already worded for the user
  if (error.code === 'P0001' && error.message) return fail(error.message, 409);
  return dbError(error, fallback);
}

/** Own transaction entered today (WIB), not void: the same rule as receipts. */
const canVoid = (session: StaffSession, o: Pick<ReceivingOut, 'status' | 'pic_id' | 'created_at'>) =>
  o.status === 'active' && o.pic_id === session.id && dateWIB(o.created_at) === dateWIB();

/** Items available in good or reject stock, for the form's dropdown. */
export async function listStockItems(supabase: Supabase, source: 'good' | 'reject') {
  const column = source === 'reject' ? 'reject_stock' : 'stock';
  const { data, error } = await supabase.rpc('receiving_stock_balance').gt(column, 0).order('name');
  if (error) return outError(error, 'Gagal memuat sisa stok.');
  const items: ReceivingStockItem[] = ((data ?? []) as (ReceivingStockItem & { reject_stock: number })[])
    .map(({ id, code, name, category, unit, ...i }) => ({ id, code, name, category, unit, stock: Number(i[column]) }));
  return NextResponse.json({ data: items }, { headers: { 'Cache-Control': 'no-store' } });
}

/** The PIC's own transactions, newest first: goods that left, or goods that became reject. */
export async function listOuts(supabase: Supabase, session: StaffSession, p: ListParams, view: 'out' | 'reject') {
  let query = supabase
    .from('receiving_outs')
    .select(p.item ? `${OUT_SELECT}, match:receiving_out_lines!inner(id)` : OUT_SELECT, { count: 'exact' })
    .eq('pic_id', session.id)
    .in('kind', view === 'reject' ? ['reject'] : ['out', 'reject_out']);
  if (p.item) query = query.ilike('match.item_name', `%${p.item}%`);
  const fromTs = startOfDayWIB(p.dateFrom);
  const toTs = endOfDayWIB(p.dateTo);
  if (fromTs) query = query.gte('out_at', fromTs);
  if (toTs) query = query.lte('out_at', toTs);
  if (p.search) query = query.or(`out_code.ilike.%${p.search}%,destination.ilike.%${p.search}%,reject_reason.ilike.%${p.search}%,note.ilike.%${p.search}%`);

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
  const isReject = kind === 'reject';
  const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 150) : '');
  const destination = isReject ? null : text(body.destination);
  const rejectReason = isReject ? text(body.reject_reason) : null;
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';
  if (destination === '') return fail('Tujuan / penerima barang wajib diisi.');
  if (rejectReason === '') return fail('Alasan reject wajib diisi.');

  const outAt = parseReceivedAt(body.out_date, body.out_time, isReject ? 'barang reject' : 'barang keluar');
  if ('error' in outAt) return fail(outAt.error);

  // Deactivated items may still leave while there is stock, so all ids are kept
  const ids = Array.isArray(body.lines) ? body.lines.map((l) => String(l?.item_id ?? '')) : [];
  const checked = await validateLines(supabase, body.lines, new Set(ids));
  if ('error' in checked) return fail(checked.error);

  const { data, error } = await supabase.rpc('create_receiving_out', {
    p_kind: kind,
    p_pic_id: session.id,
    p_pic_name: session.name,
    p_destination: destination,
    p_reject_reason: rejectReason,
    p_note: note || null,
    p_out_at: outAt.value,
    p_lines: checked.lines.map(({ item_id, qty }) => ({ item_id, qty })),
  });
  if (error) return outError(error, 'Gagal menyimpan transaksi.');

  const created = data as { id: string; out_code: string; out_at: string };
  await writeAudit(supabase, session, {
    entity: 'out', entity_id: created.id, entity_label: created.out_code, action: 'created',
    after: { kind, out_at: created.out_at, destination, reject_reason: rejectReason, note: note || null, lines: checked.lines.map(({ item_id: _i, ...l }) => l) },
  });
  return NextResponse.json({ data: { id: created.id, out_code: created.out_code } }, { status: 201 });
}

/** Cancel a transaction; its quantities return to the stock they came from. */
export async function voidOut(supabase: Supabase, session: StaffSession, id: string, body: Record<string, unknown>) {
  if (!UUID_RE.test(id)) return fail('Transaksi tidak ditemukan.', 404);
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
  if (reason.length < 3) return fail('Alasan wajib diisi (minimal 3 karakter).');

  const { data, error } = await supabase.from('receiving_outs').select(OUT_SELECT).eq('id', id).maybeSingle();
  if (error) return outError(error, 'Gagal memuat transaksi.');
  const current = data as unknown as ReceivingOut | null;
  if (!current || current.pic_id !== session.id) return fail('Transaksi tidak ditemukan.', 404);
  if (current.status === 'void') return fail('Transaksi sudah dibatalkan.', 409);
  if (!canVoid(session, current)) return fail('Pembatalan hanya bisa dilakukan di hari yang sama.', 403);

  const { error: e } = await supabase.rpc('void_receiving_out', { p_id: id, p_reason: reason });
  if (e) return outError(e, 'Gagal membatalkan transaksi.');

  const before: ReceivingSnapshot & { kind: ReceivingOutKind } = {
    kind: current.kind,
    note: current.note,
    lines: (current.receiving_out_lines ?? []).map((l) => ({ item_code: l.item_code, item_name: l.item_name, unit: l.unit, qty: Number(l.qty) })),
  };
  await writeAudit(supabase, session, { entity: 'out', entity_id: id, entity_label: current.out_code, action: 'voided', reason, before });
  return NextResponse.json({ data: { id } });
}
