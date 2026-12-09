import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff, fail } from '@/lib/receiving/server';
import { RECEIVING_PHOTO_BUCKET, RECEIVING_PHOTO_PREFIX } from '@/lib/receiving/shared';

// POST: signed upload URL for one optional photo. Uploaded before the
// transaction is saved; POST /api/receiving accepts only paths in the PIC's folder.
export async function POST() {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;

  const path = `${RECEIVING_PHOTO_PREFIX}/${auth.session.id}/${crypto.randomUUID()}.webp`;
  const supabase = await createAdminClient();
  const { data, error } = await supabase.storage.from(RECEIVING_PHOTO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error('Receiving photo signed URL error:', error);
    return fail('Gagal membuat upload URL.', 500);
  }
  return NextResponse.json({ signedUrl: data.signedUrl, path: data.path });
}
