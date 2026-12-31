import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/receiving/server';
import { listStockItems } from '@/lib/receiving/out';

// GET: items with remaining stock, for the Barang Keluar form
export async function GET() {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;
  return listStockItems(await createAdminClient());
}
