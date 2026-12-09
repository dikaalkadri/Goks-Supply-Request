import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { dateWIB } from '@/lib/utils/date-range';
import { requireStaff, dbError, getOverview, listReceivings, daysAgoWIB } from '@/lib/receiving/server';

// GET: totals, today, daily series (?days=7..90, default 30) and latest activity
export async function GET(req: NextRequest) {
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;

  const days = Math.min(Math.max(parseInt(new URL(req.url).searchParams.get('days') ?? '30') || 30, 7), 90);
  const supabase = await createAdminClient();
  const [overview, recent] = await Promise.all([
    getOverview(supabase, daysAgoWIB(days), dateWIB()),
    listReceivings(supabase, { page: 1, limit: 8 }),
  ]);
  if (overview.error) return dbError(overview.error, 'Gagal memuat ringkasan.');
  if (recent.error) return dbError(recent.error, 'Gagal memuat aktivitas terbaru.');
  return NextResponse.json({ data: overview.data, recent: recent.data, days });
}
