import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff, dbError, readListParams, listReceivings, exportRows, canEdit } from '@/lib/receiving/server';

// GET: all transactions. Filters: date_from, date_to, pic_id, item (name),
// search (code/PIC/note), status, page, limit. ?export=1 -> rows for Excel.
export async function GET(req: NextRequest) {
  const auth = await requireStaff(['warehouse']);
  if ('response' in auth) return auth.response;

  const sp = new URL(req.url).searchParams;
  const params = readListParams(sp);
  const supabase = await createAdminClient();

  if (sp.get('export') === '1') {
    const { rows, error } = await exportRows(supabase, params);
    if (error) return dbError(error, 'Gagal menyiapkan ekspor.');
    return NextResponse.json({ data: rows });
  }

  const { data, total, error } = await listReceivings(supabase, params);
  if (error) return dbError(error, 'Gagal memuat riwayat penerimaan.');
  return NextResponse.json({
    data: data.map((r) => ({ ...r, can_edit: canEdit(auth.session, r) })),
    total,
    page: params.page,
    limit: params.limit,
  });
}
