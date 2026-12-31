import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/receiving/server';
import { listStockItems } from '@/lib/receiving/out';

// GET: items with remaining stock, for the Barang Keluar / Reject forms. ?source=good|reject
export async function GET(req: NextRequest) {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;
  return listStockItems(await createAdminClient(), new URL(req.url).searchParams.get('source') === 'reject' ? 'reject' : 'good');
}
