import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff, dbError, fail, getReceiving, updateReceiving, canEdit, UUID_RE } from '@/lib/receiving/server';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;
  if (!UUID_RE.test(id)) return fail('Transaksi tidak ditemukan.', 404);

  const supabase = await createAdminClient();
  const { data, error } = await getReceiving(supabase, id);
  if (error) return dbError(error, 'Gagal memuat transaksi.');
  if (!data) return fail('Transaksi tidak ditemukan.', 404);
  return NextResponse.json({ data: { ...data, can_edit: canEdit(auth.session, data) } }, { headers: { 'Cache-Control': 'no-store' } });
}

// PATCH: correct or void at any time (reason required, logged)
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;
  const body = await req.json().catch(() => ({}));
  const supabase = await createAdminClient();
  return updateReceiving(supabase, auth.session, id, body);
}
