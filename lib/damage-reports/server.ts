import { createAdminClient } from '@/lib/supabase/server';
import { startOfDayWIB, endOfDayWIB } from '@/lib/utils/date-range';
import { sanitizeSearch } from '@/lib/utils/request-query';
import { isDamageStatus, DAMAGE_CLOSED_STATUSES, DAMAGE_STATUSES } from '@/lib/damage-reports/shared';
import type { DamageReportStatus } from '@/types';

type Supabase = Awaited<ReturnType<typeof createAdminClient>>;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when the error means the damage report tables don't exist yet. */
export function isMissingTable(error: { code?: string } | null): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205';
}

export const MIGRATION_HINT = 'Fitur laporan kerusakan belum diaktifkan (jalankan migration_damage_reports.sql).';

interface ListParams {
  outletId?: string;
  status?: string;       // one status
  group?: string;        // 'open' | 'closed'
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  page: number;
  limit: number;
}

export function readListParams(searchParams: URLSearchParams): ListParams {
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1') || 1);
  const limit = Math.min(Math.max(1, parseInt(searchParams.get('limit') ?? '20') || 20), 100);
  return {
    outletId: searchParams.get('outlet_id') ?? '',
    status: searchParams.get('status') ?? '',
    group: searchParams.get('group') ?? '',
    dateFrom: searchParams.get('date_from') ?? '',
    dateTo: searchParams.get('date_to') ?? '',
    search: sanitizeSearch(searchParams.get('search') ?? ''),
    page,
    limit,
  };
}

/**
 * Paged list plus per-status counts (counts ignore the status/group filter, so
 * tabs and chips can show them).
 */
export async function listDamageReports(supabase: Supabase, p: ListParams) {
  // Filters shared by the list and the counts. Typed loosely: Supabase's
  // builder generics are too deep for a generic helper.
  interface Filterable {
    eq(column: string, value: string): this;
    gte(column: string, value: string): this;
    lte(column: string, value: string): this;
    or(filter: string): this;
  }
  const base = <Q,>(query: Q): Q => {
    let q = query as unknown as Filterable;
    if (p.outletId && UUID_RE.test(p.outletId)) q = q.eq('outlet_id', p.outletId);
    const fromTs = startOfDayWIB(p.dateFrom);
    const toTs = endOfDayWIB(p.dateTo);
    if (fromTs) q = q.gte('created_at', fromTs);
    if (toTs) q = q.lte('created_at', toTs);
    if (p.search) q = q.or(`report_code.ilike.%${p.search}%,item_name.ilike.%${p.search}%,reporter_name.ilike.%${p.search}%`);
    return q as unknown as Q;
  };

  let query = base(
    supabase
      .from('damage_reports')
      .select('*, outlet:outlets(id, name), damage_report_photos(id, storage_path)', { count: 'exact' })
  );
  if (isDamageStatus(p.status)) query = query.eq('status', p.status);
  else if (p.group === 'closed') query = query.in('status', DAMAGE_CLOSED_STATUSES);
  else if (p.group === 'open') query = query.not('status', 'in', `(${DAMAGE_CLOSED_STATUSES.join(',')})`);

  const offset = (p.page - 1) * p.limit;
  query = query.order('created_at', { ascending: false }).range(offset, offset + p.limit - 1);

  const countFor = (status: DamageReportStatus) =>
    base(supabase.from('damage_reports').select('id', { count: 'exact', head: true })).eq('status', status);

  const [list, ...counts] = await Promise.all([query, ...DAMAGE_STATUSES.map(countFor)]);

  return {
    error: list.error,
    data: list.data ?? [],
    total: list.count ?? 0,
    counts: Object.fromEntries(DAMAGE_STATUSES.map((s, i) => [s, counts[i].count ?? 0])) as Record<DamageReportStatus, number>,
  };
}

/** One report with outlet, photos and follow-up history (oldest first). */
export async function getDamageReport(supabase: Supabase, id: string) {
  return supabase
    .from('damage_reports')
    .select('*, outlet:outlets(id, name), damage_report_photos(id, storage_path, created_at), damage_report_logs(*)')
    .eq('id', id)
    .order('created_at', { referencedTable: 'damage_report_photos', ascending: true })
    .order('created_at', { referencedTable: 'damage_report_logs', ascending: true })
    .maybeSingle();
}
