import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { getOutletSession } from '@/lib/auth/outlet-session';
import { UUID_RE, isMissingTable, MIGRATION_HINT, getDamageReport } from '@/lib/damage-reports/server';

// GET: one report of the logged-in outlet, with photos and follow-up history
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getOutletSession();
  if (!session) return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 });

  const supabase = await createAdminClient();
  const { data, error } = await getDamageReport(supabase, id);
  if (error) {
    if (isMissingTable(error)) return NextResponse.json({ error: MIGRATION_HINT }, { status: 503 });
    return NextResponse.json({ error: 'Gagal memuat laporan.' }, { status: 500 });
  }
  if (!data || data.outlet_id !== session.outlet_id) {
    return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 });
  }
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } });
}
