import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff, readListParams } from '@/lib/receiving/server';
import { createOut, listOuts } from '@/lib/receiving/out';

// GET: the PIC's own outgoing goods. ?search, item, date_from, date_to, page, limit
export async function GET(req: NextRequest) {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;
  return listOuts(await createAdminClient(), auth.session, readListParams(new URL(req.url).searchParams));
}

// POST: record outgoing goods (refused when stock is not enough)
export async function POST(req: NextRequest) {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;
  const body = await req.json().catch(() => ({}));
  return createOut(await createAdminClient(), auth.session, body);
}
