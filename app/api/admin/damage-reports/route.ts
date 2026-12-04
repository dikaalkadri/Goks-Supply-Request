import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { isMissingTable, MIGRATION_HINT, readListParams, listDamageReports } from '@/lib/damage-reports/server';

// GET: every outlet's damage reports. Filters: outlet_id, status, group
// (open|closed), date_from, date_to, search, page, limit. Admin-only (proxy.ts).
export async function GET(req: NextRequest) {
  const params = readListParams(new URL(req.url).searchParams);
  const supabase = await createAdminClient();
  const result = await listDamageReports(supabase, params);

  if (result.error) {
    if (isMissingTable(result.error)) return NextResponse.json({ error: MIGRATION_HINT }, { status: 503 });
    console.error('Admin list damage reports error:', result.error);
    return NextResponse.json({ error: 'Gagal memuat laporan.' }, { status: 500 });
  }

  return NextResponse.json({
    data: result.data,
    total: result.total,
    counts: result.counts,
    page: params.page,
    limit: params.limit,
  });
}
