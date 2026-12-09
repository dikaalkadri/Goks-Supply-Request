import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { dateWIB } from '@/lib/utils/date-range';
import {
  requireStaff, dbError, readListParams, listReceivings, createReceiving, canEdit, getOverview,
} from '@/lib/receiving/server';

// GET: the PIC's own transactions (riwayat). ?summary=1 adds today's numbers.
export async function GET(req: NextRequest) {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;
  const { session } = auth;

  const sp = new URL(req.url).searchParams;
  const params = { ...readListParams(sp), picId: session.id };
  const supabase = await createAdminClient();

  const [list, overview] = await Promise.all([
    listReceivings(supabase, params),
    sp.get('summary') === '1' ? getOverview(supabase, dateWIB(), dateWIB(), session.id) : Promise.resolve(null),
  ]);
  if (list.error) return dbError(list.error, 'Gagal memuat riwayat penerimaan.');
  if (overview?.error) return dbError(overview.error, 'Gagal memuat ringkasan.');

  return NextResponse.json({
    data: list.data.map((r) => ({ ...r, can_edit: canEdit(session, r) })),
    total: list.total,
    page: params.page,
    limit: params.limit,
    summary: overview?.data ?? null,
  });
}

// POST: save a new transaction { lines: [{ item_id, qty }], note?, photo_paths? }
export async function POST(req: NextRequest) {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;
  const body = await req.json().catch(() => ({}));
  const supabase = await createAdminClient();
  return createReceiving(supabase, auth.session, body);
}
