import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { requireStaff, dbError, getReceivingStock } from '@/lib/receiving/server';

// GET: incoming stock recap per item for the logged-in PIC (active transactions only).
// Optional query params: date_from, date_to (YYYY-MM-DD, WIB), search, category, sort.
export async function GET(req: NextRequest) {
  const auth = await requireStaff(['pic']);
  if ('response' in auth) return auth.response;

  const sp = new URL(req.url).searchParams;
  const dateFrom = sp.get('date_from') ?? '';
  const dateTo = sp.get('date_to') ?? '';
  const search = (sp.get('search') ?? '').trim().toLowerCase();
  const category = (sp.get('category') ?? '').trim();
  const sort = sp.get('sort') ?? 'qty_desc';

  const supabase = await createAdminClient();
  const { data: allRows, categories, summary, error } = await getReceivingStock(supabase, {
    picId: auth.session.id,
    dateFrom,
    dateTo,
  });
  if (error) return dbError(error, 'Gagal memuat stok barang masuk.');

  let rows = allRows;
  if (category) {
    rows = rows.filter((r) => (r.category ?? '') === category);
  }
  if (search) {
    rows = rows.filter(
      (r) =>
        r.item_name.toLowerCase().includes(search) ||
        r.item_code.toLowerCase().includes(search) ||
        (r.category ?? '').toLowerCase().includes(search)
    );
  }

  rows = [...rows].sort((a, b) => {
    switch (sort) {
      case 'name_asc':
        return a.item_name.localeCompare(b.item_name, 'id') || a.unit.localeCompare(b.unit, 'id');
      case 'latest_desc':
        return Date.parse(b.last_received_at) - Date.parse(a.last_received_at) || a.item_name.localeCompare(b.item_name, 'id');
      case 'tx_desc':
        return b.tx_count - a.tx_count || b.total_qty - a.total_qty || a.item_name.localeCompare(b.item_name, 'id');
      case 'qty_desc':
      default:
        return b.total_qty - a.total_qty || a.item_name.localeCompare(b.item_name, 'id');
    }
  });

  return NextResponse.json(
    {
      data: rows,
      categories,
      summary,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
