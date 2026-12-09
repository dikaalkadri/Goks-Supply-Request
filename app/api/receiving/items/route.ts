import { createAdminClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { requireStaff, dbError } from '@/lib/receiving/server';

// GET: active master items for the PIC dropdown
export async function GET() {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;

  const supabase = await createAdminClient();
  const { data, error } = await supabase
    .from('receiving_items')
    .select('id, code, name, category, unit')
    .eq('is_active', true)
    .order('name');
  if (error) return dbError(error, 'Gagal memuat master barang.');
  return NextResponse.json({ data });
}
