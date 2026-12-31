import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { getStaffSession, LEGACY_ADMIN_ID, type StaffRole, type StaffSession } from '@/lib/auth/admin-session';
import { startOfDayWIB, endOfDayWIB, dateWIB } from '@/lib/utils/date-range';
import { sanitizeSearch } from '@/lib/utils/request-query';
import { generateReceivingCode } from '@/lib/utils/request-code';
import { RECEIVING_MAX_BACKDATE_DAYS, RECEIVING_MAX_LINES, RECEIVING_MAX_PHOTOS, RECEIVING_PHOTO_PREFIX, packText, receivingPhotoUrl } from '@/lib/receiving/shared';
import type { Receiving, ReceivingPack, ReceivingSnapshot, ReceivingOverview, ReceivingStockRow, ReceivingStockSummary } from '@/types';

export type Supabase = Awaited<ReturnType<typeof createAdminClient>>;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MIGRATION_HINT = 'Fitur penerimaan barang belum diaktifkan (jalankan migration_receiving.sql).';

export function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205' || error?.code === 'PGRST202';
}

/** receiving_photos.line_id not there yet (migration_receiving_line_photos.sql not run). */
function isMissingColumn(error: { code?: string } | null): boolean {
  return error?.code === '42703' || error?.code === 'PGRST204';
}

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Failed query → JSON error (migration hint when the tables are missing). */
export function dbError(error: { code?: string; message?: string }, fallback: string) {
  if (isMissingTable(error)) return fail(MIGRATION_HINT, 503);
  if (isMissingColumn(error) && error.message?.includes('pack_')) return fail('Satuan besar (dus) belum diaktifkan (jalankan migration_receiving_out.sql).', 503);
  if (isMissingColumn(error)) return fail('Foto per barang belum diaktifkan (jalankan migration_receiving_line_photos.sql).', 503);
  console.error(fallback, error);
  return fail(fallback, 500);
}

/**
 * The logged-in staff account when its role is allowed, else a 401/403
 * response. An account that still has to replace its initial PIN is refused.
 */
export async function requireStaff(roles: StaffRole[]): Promise<{ session: StaffSession } | { response: NextResponse }> {
  const session = await getStaffSession();
  if (!session) return { response: fail('Sesi berakhir. Silakan masuk lagi.', 401) };
  if (!roles.includes(session.role)) return { response: fail('Akses ditolak.', 403) };
  if (session.mustChangePin) return { response: fail('Ganti PIN awal Anda terlebih dahulu.', 403) };
  return { session };
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

export async function writeAudit(
  supabase: Supabase,
  session: StaffSession,
  entry: {
    entity: 'receiving' | 'item' | 'out';
    entity_id: string;
    entity_label: string;
    action: string;
    reason?: string | null;
    before?: unknown;
    after?: unknown;
  }
) {
  const { error } = await supabase.from('receiving_audit_logs').insert({
    ...entry,
    reason: entry.reason ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    actor_id: session.id === LEGACY_ADMIN_ID ? null : session.id,
    actor_name: session.name,
    actor_role: session.role,
  });
  if (error) console.error('Audit log error:', error);
}

// ---------------------------------------------------------------------------
// Lines
// ---------------------------------------------------------------------------

type LineInput = { item_id?: unknown; qty?: unknown };
export type CleanLine = { item_id: string; item_code: string; item_name: string; unit: string; qty: number } & ReceivingPack;

/** Larger unit as stored on a line; nothing at all when the item has none. */
const packOf = (i: ReceivingPack): ReceivingPack => (i.pack_unit && i.pack_size ? { pack_unit: i.pack_unit, pack_size: Number(i.pack_size) } : {});

/** Line content kept in the audit log. */
export const lineSnapshot = (l: Omit<CleanLine, 'item_id'>) => ({
  item_code: l.item_code, item_name: l.item_name, unit: l.unit, qty: Number(l.qty), ...packOf(l),
});

/** Larger unit from the master form: { pack_unit, pack_size }, both empty = none. */
export function readPack(body: { pack_unit?: unknown; pack_size?: unknown }, unit: string): { pack: { pack_unit: string | null; pack_size: number | null } } | { error: string } {
  const pack_unit = typeof body.pack_unit === 'string' ? body.pack_unit.trim().replace(/\s+/g, ' ').slice(0, 30).toLowerCase() : '';
  const empty = body.pack_size == null || body.pack_size === '';
  if (!pack_unit && empty) return { pack: { pack_unit: null, pack_size: null } };
  const pack_size = Math.round(Number(body.pack_size) * 100) / 100;
  if (!pack_unit || empty) return { error: 'Isi satuan besar dan jumlah isinya, atau kosongkan keduanya.' };
  if (!(pack_size > 1) || pack_size > 1_000_000) return { error: 'Isi satuan besar harus lebih dari 1.' };
  if (pack_unit === unit) return { error: 'Satuan besar harus berbeda dari satuan utama.' };
  return { pack: { pack_unit, pack_size } };
}

/**
 * Validate submitted lines against the master. Items must be active, except
 * ones already on the transaction being corrected (`keepIds`). The same item
 * entered twice is merged into one line.
 */
export async function validateLines(
  supabase: Supabase,
  raw: unknown,
  keepIds: Set<string> = new Set()
): Promise<{ lines: CleanLine[] } | { error: string }> {
  if (!Array.isArray(raw) || raw.length === 0) return { error: 'Tambahkan minimal satu barang.' };
  if (raw.length > RECEIVING_MAX_LINES) return { error: `Maksimal ${RECEIVING_MAX_LINES} barang per transaksi.` };

  const merged = new Map<string, number>();
  for (const l of raw as LineInput[]) {
    const id = typeof l?.item_id === 'string' ? l.item_id : '';
    const qty = Number(l?.qty);
    if (!UUID_RE.test(id)) return { error: 'Pilih barang dari daftar master barang.' };
    if (!Number.isFinite(qty) || qty <= 0) return { error: 'Jumlah setiap barang harus lebih dari 0.' };
    if (qty > 1_000_000) return { error: 'Jumlah barang terlalu besar.' };
    merged.set(id, Math.round(((merged.get(id) ?? 0) + qty) * 100) / 100);
  }

  const { data: items, error } = await supabase
    .from('receiving_items')
    .select('*')
    .in('id', [...merged.keys()]);
  if (error) return { error: 'Gagal memeriksa master barang.' };

  const byId = new Map((items ?? []).map((i) => [i.id, i]));
  const lines: CleanLine[] = [];
  for (const [id, qty] of merged) {
    const item = byId.get(id);
    if (!item || (!item.is_active && !keepIds.has(id))) {
      return { error: `Barang ${item?.name ?? ''} tidak ada / sudah dinonaktifkan di master barang.`.replace('  ', ' ') };
    }
    lines.push({ item_id: id, item_code: item.code, item_name: item.name, unit: item.unit, qty, ...packOf(item) });
  }
  return { lines };
}

export function snapshotOf(r: { note: string | null; receiving_lines?: Omit<CleanLine, 'item_id'>[] }): ReceivingSnapshot {
  return {
    note: r.note,
    lines: (r.receiving_lines ?? []).map(lineSnapshot),
  };
}

// ---------------------------------------------------------------------------
// Read
// ---------------------------------------------------------------------------

/**
 * PIC: own transaction entered today (WIB, by input time so backdated entries
 * stay correctable on the day they were typed), not void. Warehouse: any active one.
 */
export function canEdit(session: StaffSession, r: Pick<Receiving, 'status' | 'pic_id' | 'created_at'>): boolean {
  if (r.status !== 'active') return false;
  if (session.role === 'warehouse') return true;
  return session.role === 'pic' && r.pic_id === session.id && dateWIB(r.created_at) === dateWIB();
}

export interface ListParams {
  picId?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  item?: string;
  itemId?: string;
  status?: string;
  page: number;
  limit: number;
}

export function readListParams(sp: URLSearchParams, maxLimit = 100): ListParams {
  return {
    picId: sp.get('pic_id') ?? '',
    dateFrom: sp.get('date_from') ?? '',
    dateTo: sp.get('date_to') ?? '',
    search: sanitizeSearch(sp.get('search') ?? ''),
    item: sanitizeSearch(sp.get('item') ?? ''),
    itemId: sp.get('item_id') ?? '',
    status: sp.get('status') ?? '',
    page: Math.max(1, parseInt(sp.get('page') ?? '1') || 1),
    limit: Math.min(Math.max(1, parseInt(sp.get('limit') ?? '20') || 20), maxLimit),
  };
}

const LIST_SELECT = '*, receiving_lines(*), receiving_photos(id, line_id, storage_path)';

export async function listReceivings(supabase: Supabase, p: ListParams) {
  // Item filter: inner-join an alias, so the real lines list stays complete
  const validItemId = Boolean(p.itemId && UUID_RE.test(p.itemId));
  const hasLineMatch = Boolean(p.item || validItemId);
  let query = supabase
    .from('receivings')
    .select(hasLineMatch ? `${LIST_SELECT}, match:receiving_lines!inner(id)` : LIST_SELECT, { count: 'exact' });

  if (validItemId) query = query.eq('match.item_id', p.itemId!);
  if (p.item) query = query.ilike('match.item_name', `%${p.item}%`);
  if (p.picId && UUID_RE.test(p.picId)) query = query.eq('pic_id', p.picId);
  if (p.status === 'active' || p.status === 'void') query = query.eq('status', p.status);
  const fromTs = startOfDayWIB(p.dateFrom);
  const toTs = endOfDayWIB(p.dateTo);
  if (fromTs) query = query.gte('received_at', fromTs);
  if (toTs) query = query.lte('received_at', toTs);
  if (p.search) query = query.or(`receipt_code.ilike.%${p.search}%,pic_name.ilike.%${p.search}%,note.ilike.%${p.search}%`);

  const offset = (p.page - 1) * p.limit;
  const { data, error, count } = await query
    .order('received_at', { ascending: false })
    .order('created_at', { referencedTable: 'receiving_lines', ascending: true })
    .range(offset, offset + p.limit - 1);

  const rows = ((data ?? []) as unknown as Record<string, unknown>[]).map(({ match: _m, ...rest }) => rest) as unknown as Receiving[];
  return { data: rows, total: count ?? 0, error };
}

/** One transaction with lines, photos and its audit history (oldest first). */
export async function getReceiving(supabase: Supabase, id: string) {
  const { data, error } = await supabase
    .from('receivings')
    .select('*, receiving_lines(*), receiving_photos(*)')
    .eq('id', id)
    .order('created_at', { referencedTable: 'receiving_lines', ascending: true })
    .order('created_at', { referencedTable: 'receiving_photos', ascending: true })
    .maybeSingle();
  if (error || !data) return { data: null as Receiving | null, error };

  const { data: logs } = await supabase
    .from('receiving_audit_logs')
    .select('*')
    .eq('entity', 'receiving')
    .eq('entity_id', id)
    .order('created_at', { ascending: true });
  return { data: { ...(data as Receiving), audit_logs: logs ?? [] }, error: null };
}

/** Dashboard numbers + daily series between from and to (WIB dates). */
export async function getOverview(supabase: Supabase, from: string, to: string, picId?: string) {
  const { data, error } = await supabase.rpc('receiving_overview', { p_from: from, p_to: to, p_pic: picId ?? null });
  return { data: data as ReceivingOverview | null, error };
}

/** YYYY-MM-DD (WIB) `days` days ago, counting today as day 1. */
export function daysAgoWIB(days: number): string {
  return dateWIB(new Date(Date.now() - (days - 1) * 86_400_000));
}

// ---------------------------------------------------------------------------
// Incoming stock recap (aggregated from active receiving_lines)
// ---------------------------------------------------------------------------

const STOCK_PAGE_SIZE = 1000;
const STOCK_MAX_LINES = 20_000;

type JoinedReceivingRef = {
  id: string;
  receipt_code: string;
  received_at: string;
  status: string;
  pic_id: string | null;
};

type StockLineRaw = {
  receiving_id: string;
  item_id: string;
  item_code: string;
  item_name: string;
  unit: string;
  qty: number | string;
  receiving: JoinedReceivingRef | JoinedReceivingRef[] | null;
};

/**
 * Aggregate incoming stock per (item_id, unit) across active transactions.
 * Voided transactions are excluded.
 */
export async function getReceivingStock(
  supabase: Supabase,
  p: { picId?: string; dateFrom?: string; dateTo?: string }
): Promise<{
  data: ReceivingStockRow[];
  categories: string[];
  summary: ReceivingStockSummary;
  error: { code?: string; message?: string } | null;
}> {
  const emptySummary: ReceivingStockSummary = { item_count: 0, tx_count: 0, line_count: 0, truncated: false };
  const fromTs = startOfDayWIB(p.dateFrom);
  const toTs = endOfDayWIB(p.dateTo);

  const allLines: StockLineRaw[] = [];
  let truncated = false;

  for (let offset = 0; offset < STOCK_MAX_LINES; offset += STOCK_PAGE_SIZE) {
    let query = supabase
      .from('receiving_lines')
      .select('receiving_id, item_id, item_code, item_name, unit, qty, receiving:receivings!inner(id, receipt_code, received_at, status, pic_id)')
      .eq('receiving.status', 'active')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + STOCK_PAGE_SIZE - 1);

    if (p.picId && UUID_RE.test(p.picId)) query = query.eq('receiving.pic_id', p.picId);
    if (fromTs) query = query.gte('receiving.received_at', fromTs);
    if (toTs) query = query.lte('receiving.received_at', toTs);

    const { data, error } = await query;
    if (error) return { data: [], categories: [], summary: emptySummary, error };

    const chunk = (data ?? []) as unknown as StockLineRaw[];
    allLines.push(...chunk);
    if (chunk.length < STOCK_PAGE_SIZE) break;
    if (offset + STOCK_PAGE_SIZE >= STOCK_MAX_LINES) truncated = true;
  }

  // Enrich with category & active status from master items
  const itemIds = [...new Set(allLines.map((l) => l.item_id))];
  const masterById = new Map<string, { code: string; name: string; category: string | null; is_active: boolean; unit: string } & ReceivingPack>();
  for (let i = 0; i < itemIds.length; i += 500) {
    const { data: items, error: itemsErr } = await supabase
      .from('receiving_items')
      .select('*')
      .in('id', itemIds.slice(i, i + 500));
    if (itemsErr) return { data: [], categories: [], summary: emptySummary, error: itemsErr };
    for (const item of items ?? []) {
      masterById.set(item.id, { code: item.code, name: item.name, category: item.category ?? null, is_active: item.is_active !== false, unit: item.unit, ...packOf(item) });
    }
  }

  // Aggregate by item_id + unit so mixed units are never added together
  const buckets = new Map<string, { row: ReceivingStockRow; txIds: Set<string> }>();
  const allTxIds = new Set<string>();

  for (const line of allLines) {
    const recv = Array.isArray(line.receiving) ? line.receiving[0] : line.receiving;
    if (!recv || recv.status !== 'active') continue;
    allTxIds.add(recv.id);

    const key = `${line.item_id}::${line.unit}`;
    const qty = Number(line.qty);
    const safeQty = Number.isFinite(qty) ? qty : 0;
    const master = masterById.get(line.item_id);
    const existing = buckets.get(key);

    if (!existing) {
      buckets.set(key, {
        txIds: new Set([recv.id]),
        row: {
          item_id: line.item_id,
          // Current master name, so a renamed item is not listed under its old one
          item_code: master?.code ?? line.item_code,
          item_name: master?.name ?? line.item_name,
          category: master?.category ?? null,
          unit: line.unit,
          is_active: master?.is_active ?? true,
          ...(master?.unit === line.unit ? packOf(master) : {}),
          total_qty: Math.round(safeQty * 100) / 100,
          tx_count: 1,
          line_count: 1,
          first_received_at: recv.received_at,
          last_received_at: recv.received_at,
          last_receipt_code: recv.receipt_code,
          last_receiving_id: recv.id,
          stock: null,
          reject_stock: null,
          qty_out: null,
        },
      });
    } else {
      existing.txIds.add(recv.id);
      existing.row.total_qty = Math.round((existing.row.total_qty + safeQty) * 100) / 100;
      existing.row.tx_count = existing.txIds.size;
      existing.row.line_count += 1;
      if (Date.parse(recv.received_at) < Date.parse(existing.row.first_received_at)) {
        existing.row.first_received_at = recv.received_at;
      }
      if (Date.parse(recv.received_at) > Date.parse(existing.row.last_received_at)) {
        existing.row.last_received_at = recv.received_at;
        existing.row.last_receipt_code = recv.receipt_code;
        existing.row.last_receiving_id = recv.id;
      }
    }
  }

  const rows = [...buckets.values()]
    .map((b) => b.row)
    .sort((a, b) => b.total_qty - a.total_qty || a.item_name.localeCompare(b.item_name, 'id'));

  const categories = [...new Set(rows.map((r) => r.category).filter((c): c is string => Boolean(c)))].sort((a, b) =>
    a.localeCompare(b, 'id')
  );

  return {
    data: rows,
    categories,
    summary: {
      item_count: rows.length,
      tx_count: allTxIds.size,
      line_count: allLines.length,
      truncated,
    },
    error: null,
  };
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

const MAX_CODE_ATTEMPTS = 5;

/**
 * Optional backdate: WIB date (YYYY-MM-DD) + time (HH:MM). Empty -> now
 * (database default). Must not be in the future nor older than the limit.
 */
export function parseReceivedAt(date: unknown, time: unknown, what = 'penerimaan'): { value: string | null } | { error: string } {
  if (date == null || date === '') return { value: null };
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: `Tanggal ${what} tidak valid.` };
  const t = typeof time === 'string' && time !== '' ? time : '00:00';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return { error: `Jam ${what} tidak valid.` };

  const at = new Date(`${date}T${t}:00+07:00`);
  if (Number.isNaN(at.getTime()) || dateWIB(at) !== date) return { error: `Tanggal ${what} tidak valid.` };
  if (at.getTime() > Date.now() + 60_000) return { error: `Tanggal/jam ${what} tidak boleh di masa depan.` };
  if (date < daysAgoWIB(RECEIVING_MAX_BACKDATE_DAYS + 1)) {
    return { error: `Tanggal ${what} maksimal ${RECEIVING_MAX_BACKDATE_DAYS} hari ke belakang.` };
  }
  return { value: at.toISOString() };
}

/**
 * Photos sent per line: lines[i].photo_paths. Grouped by item, since lines of
 * the same item are merged into one. Max RECEIVING_MAX_PHOTOS per item.
 */
function readLinePhotos(raw: unknown, prefix: string): { byItem: Map<string, string[]> } | { error: string } {
  const byItem = new Map<string, string[]>();
  if (!Array.isArray(raw)) return { byItem };
  for (const l of raw as { item_id?: unknown; photo_paths?: unknown }[]) {
    if (typeof l?.item_id !== 'string' || !Array.isArray(l.photo_paths)) continue;
    const paths = (l.photo_paths as unknown[]).filter((p): p is string => typeof p === 'string');
    if (paths.some((p) => !p.startsWith(prefix) || !/^[\w/-]+\.webp$/.test(p))) {
      return { error: 'Foto tidak valid. Silakan unggah ulang.' };
    }
    const merged = [...new Set([...(byItem.get(l.item_id) ?? []), ...paths])];
    if (merged.length > RECEIVING_MAX_PHOTOS) return { error: `Maksimal ${RECEIVING_MAX_PHOTOS} foto per barang.` };
    byItem.set(l.item_id, merged);
  }
  return { byItem };
}

export async function createReceiving(supabase: Supabase, session: StaffSession, body: Record<string, unknown>) {
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';
  const photos = readLinePhotos(body.lines, `${RECEIVING_PHOTO_PREFIX}/${session.id}/`);
  if ('error' in photos) return fail(photos.error);
  const photoCount = [...photos.byItem.values()].reduce((n, p) => n + p.length, 0);

  const receivedAt = parseReceivedAt(body.received_date, body.received_time);
  if ('error' in receivedAt) return fail(receivedAt.error);

  const checked = await validateLines(supabase, body.lines);
  if ('error' in checked) return fail(checked.error);

  let created: { id: string; receipt_code: string; received_at: string } | null = null;
  let insertError: { code?: string; message?: string } | null = null;
  for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt++) {
    const res = await supabase
      .from('receivings')
      .insert({
        receipt_code: await generateReceivingCode(),
        pic_id: session.id,
        pic_name: session.name,
        note: note || null,
        ...(receivedAt.value ? { received_at: receivedAt.value } : {}),
      })
      .select('id, receipt_code, received_at')
      .single();
    created = res.data;
    insertError = res.error;
    if (!insertError || insertError.code !== '23505') break;
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 150));
  }
  if (insertError || !created) return dbError(insertError ?? {}, 'Gagal menyimpan penerimaan.');

  const rollback = () => supabase.from('receivings').delete().eq('id', created!.id);
  const { data: savedLines, error: linesError } = await supabase
    .from('receiving_lines')
    .insert(checked.lines.map((l) => ({ ...l, receiving_id: created!.id })))
    .select('id, item_id');
  if (linesError || !savedLines) {
    await rollback();
    return dbError(linesError ?? {}, 'Gagal menyimpan daftar barang.');
  }
  // Each photo goes with the line of the item it was attached to
  const photoRows = savedLines.flatMap((l) =>
    (photos.byItem.get(l.item_id) ?? []).map((storage_path) => ({ receiving_id: created!.id, line_id: l.id, storage_path }))
  );
  if (photoRows.length > 0) {
    const { error: photoError } = await supabase.from('receiving_photos').insert(photoRows);
    if (photoError) {
      await rollback();
      return dbError(photoError, 'Gagal menyimpan foto.');
    }
  }

  await writeAudit(supabase, session, {
    entity: 'receiving',
    entity_id: created.id,
    entity_label: created.receipt_code,
    action: 'created',
    after: { received_at: created.received_at, note: note || null, lines: checked.lines.map(lineSnapshot), photos: photoCount },
  });

  return NextResponse.json({ data: { id: created.id, receipt_code: created.receipt_code } }, { status: 201 });
}

/**
 * PATCH body:
 *   { action: 'correct', lines, note, reason }  -> replace lines/note (revision + 1)
 *   { action: 'void', reason }                  -> cancel the transaction
 * The previous content is kept in the audit log (before/after).
 */
export async function updateReceiving(supabase: Supabase, session: StaffSession, id: string, body: Record<string, unknown>) {
  if (!UUID_RE.test(id)) return fail('Transaksi tidak ditemukan.', 404);
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
  if (reason.length < 3) return fail('Alasan wajib diisi (minimal 3 karakter).');

  const { data: current, error } = await getReceiving(supabase, id);
  if (error) return dbError(error, 'Gagal memuat transaksi.');
  if (!current || (session.role === 'pic' && current.pic_id !== session.id)) return fail('Transaksi tidak ditemukan.', 404);
  if (!canEdit(session, current)) {
    return fail(
      current.status === 'void'
        ? 'Transaksi sudah dibatalkan.'
        : 'Koreksi hanya bisa dilakukan di hari yang sama. Hubungi Warehouse untuk koreksi.',
      403
    );
  }
  const before = snapshotOf(current);

  if (body.action === 'void') {
    const { error: e } = await supabase
      .from('receivings')
      .update({ status: 'void', void_reason: reason, voided_at: new Date().toISOString() })
      .eq('id', id);
    if (e) return dbError(e, 'Gagal membatalkan transaksi.');
    await writeAudit(supabase, session, { entity: 'receiving', entity_id: id, entity_label: current.receipt_code, action: 'voided', reason, before });
  } else if (body.action === 'correct') {
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';
    const keep = new Set((current.receiving_lines ?? []).map((l) => l.item_id));
    const checked = await validateLines(supabase, body.lines, keep);
    if ('error' in checked) return fail(checked.error);

    const after: ReceivingSnapshot = { note: note || null, lines: checked.lines.map(lineSnapshot) };
    if (JSON.stringify(after) === JSON.stringify(before)) return fail('Tidak ada perubahan untuk disimpan.');

    // Insert the new lines first, then drop the old ones: a failure never
    // leaves the transaction empty. The old content lives on in the audit log.
    const oldIds = (current.receiving_lines ?? []).map((l) => l.id);
    const { data: newLines, error: insErr } = await supabase
      .from('receiving_lines')
      .insert(checked.lines.map((l) => ({ ...l, receiving_id: id })))
      .select('id, item_id');
    if (insErr) return dbError(insErr, 'Gagal menyimpan koreksi.');
    // Photos follow their item to the new line; photos of a removed item stay
    // on the transaction (line_id becomes NULL) as "Foto lainnya".
    const newLineByItem = new Map((newLines ?? []).map((l) => [l.item_id, l.id]));
    for (const old of current.receiving_lines ?? []) {
      const target = newLineByItem.get(old.item_id);
      if (target) await supabase.from('receiving_photos').update({ line_id: target }).eq('line_id', old.id);
    }
    if (oldIds.length > 0) await supabase.from('receiving_lines').delete().in('id', oldIds);
    await supabase.from('receivings').update({ note: note || null, revision: current.revision + 1 }).eq('id', id);

    await writeAudit(supabase, session, { entity: 'receiving', entity_id: id, entity_label: current.receipt_code, action: 'corrected', reason, before, after });
  } else {
    return fail('Aksi tidak dikenal.');
  }

  const { data } = await getReceiving(supabase, id);
  return NextResponse.json({ data: data && { ...data, can_edit: canEdit(session, data) } });
}

// ---------------------------------------------------------------------------
// Excel export (one row per item line)
// ---------------------------------------------------------------------------

const EXPORT_MAX = 5000;

export async function exportRows(supabase: Supabase, p: ListParams) {
  const rows: Record<string, string | number>[] = [];
  const pageSize = 500;
  for (let page = 1; rows.length < EXPORT_MAX; page++) {
    const { data, error } = await listReceivings(supabase, { ...p, page, limit: pageSize });
    if (error) return { rows, error };
    for (const r of data) {
      const time = new Date(r.received_at);
      const date = time.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: '2-digit', year: 'numeric' });
      const clock = time.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
      const allPhotos = r.receiving_photos ?? [];
      const loose = allPhotos.filter((ph) => !ph.line_id);
      for (const l of r.receiving_lines ?? []) {
        const photos = [...allPhotos.filter((ph) => ph.line_id === l.id), ...loose].map((ph) => receivingPhotoUrl(ph.storage_path)).join(' ');
        rows.push({
          'Kode Transaksi': r.receipt_code,
          Tanggal: date,
          Jam: clock,
          PIC: r.pic_name,
          'Kode Barang': l.item_code,
          'Nama Barang': l.item_name,
          Jumlah: Number(l.qty),
          Satuan: l.unit,
          'Setara Kemasan': packText(l.qty, l),
          Catatan: r.note ?? '',
          Status: r.status === 'void' ? `Dibatalkan: ${r.void_reason ?? ''}` : r.revision > 1 ? `Dikoreksi (${r.revision - 1}x)` : 'Aktif',
          'Bukti Foto': photos,
        });
      }
    }
    if (data.length < pageSize) break;
  }
  return { rows: rows.slice(0, EXPORT_MAX), error: null };
}
