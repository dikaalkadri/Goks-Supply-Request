import { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/receiving/server';
import { updateOut } from '@/lib/receiving/out';

// PATCH: correct or void at any time (reason required, logged)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;
  const body = await req.json().catch(() => ({}));
  return updateOut(await createAdminClient(), auth.session, id, body);
}
