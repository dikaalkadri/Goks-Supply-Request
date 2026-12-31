import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff, readListParams } from '@/lib/receiving/server';
import { listOuts } from '@/lib/receiving/out';

// GET: outgoing / rejected goods of all PICs. ?view=out|reject, search, item, date_from, date_to, page, limit
export async function GET(req: NextRequest) {
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;
  const sp = new URL(req.url).searchParams;
  return listOuts(await createAdminClient(), auth.session, readListParams(sp), sp.get('view') === 'reject' ? 'reject' : 'out');
}
