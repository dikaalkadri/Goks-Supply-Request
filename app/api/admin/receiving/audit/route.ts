import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff, dbError } from '@/lib/receiving/server';

// GET: activity / audit log, newest first. ?entity=receiving|item, page, limit
export async function GET(req: NextRequest) {
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;

  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, parseInt(sp.get('page') ?? '1') || 1);
  const limit = Math.min(Math.max(1, parseInt(sp.get('limit') ?? '30') || 30), 100);
  const entity = sp.get('entity');

  const supabase = await createAdminClient();
  let query = supabase.from('receiving_audit_logs').select('*', { count: 'exact' });
  // "Transaksi" covers both incoming and outgoing goods
  if (entity === 'receiving') query = query.in('entity', ['receiving', 'out']);
  else if (entity === 'item') query = query.eq('entity', 'item');
  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range((page - 1) * limit, page * limit - 1);
  if (error) return dbError(error, 'Gagal memuat log aktivitas.');
  return NextResponse.json({ data, total: count ?? 0, page, limit });
}
