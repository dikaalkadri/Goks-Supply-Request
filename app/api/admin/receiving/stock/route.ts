import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/receiving/server';
import { listBalances } from '@/lib/receiving/out';

// GET: in, out, reject and good stock of every master item
export async function GET() {
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;
  return listBalances(await createAdminClient());
}
