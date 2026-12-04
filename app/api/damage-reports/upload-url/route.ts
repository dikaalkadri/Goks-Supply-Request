import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { getOutletSession } from '@/lib/auth/outlet-session';
import { DAMAGE_PHOTO_BUCKET, DAMAGE_PHOTO_PREFIX } from '@/lib/damage-reports/shared';

// POST: signed upload URL for one damage-report evidence photo.
// Photos are uploaded BEFORE the report is created, so a report is never
// saved without its evidence. The path is chosen here (scoped to the outlet),
// and POST /api/damage-reports only accepts paths under that outlet's folder.
export async function POST() {
  const session = await getOutletSession();
  if (!session) return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });

  const path = `${DAMAGE_PHOTO_PREFIX}/${session.outlet_id}/${crypto.randomUUID()}.webp`;
  const supabase = await createAdminClient();
  const { data, error } = await supabase.storage.from(DAMAGE_PHOTO_BUCKET).createSignedUploadUrl(path);

  if (error || !data) {
    console.error('Damage photo signed URL error:', error);
    return NextResponse.json({ error: 'Gagal membuat upload URL.' }, { status: 500 });
  }
  return NextResponse.json({ signedUrl: data.signedUrl, path: data.path });
}
