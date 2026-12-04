import { NextRequest, NextResponse, after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { getOutletSession } from '@/lib/auth/outlet-session';
import { generateDamageReportCode } from '@/lib/utils/request-code';
import { notifyAdmins } from '@/lib/push/server';
import { DAMAGE_MAX_PHOTOS, DAMAGE_PHOTO_PREFIX } from '@/lib/damage-reports/shared';
import {
  isMissingTable, MIGRATION_HINT, readListParams, listDamageReports,
} from '@/lib/damage-reports/server';

const MAX_CODE_ATTEMPTS = 5;

// POST: create a damage report for the logged-in outlet.
// { reporter_name, item_name, description, photo_paths: string[] }
// Item name is typed by the crew (not from master barang); no quantity.
export async function POST(req: NextRequest) {
  const session = await getOutletSession();
  if (!session) return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const reporterName = typeof body.reporter_name === 'string' ? body.reporter_name.trim().slice(0, 100) : '';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '';
  const itemName = typeof body.item_name === 'string' ? body.item_name.trim().slice(0, 150) : '';
  const pathPrefix = `${DAMAGE_PHOTO_PREFIX}/${session.outlet_id}/`;
  const photoPaths: string[] = Array.isArray(body.photo_paths)
    ? [...new Set((body.photo_paths as unknown[]).filter((p): p is string => typeof p === 'string'))]
    : [];

  if (!reporterName) return NextResponse.json({ error: 'Nama pelapor wajib diisi.' }, { status: 400 });
  if (!itemName) return NextResponse.json({ error: 'Nama barang wajib diisi.' }, { status: 400 });
  if (!description) return NextResponse.json({ error: 'Keterangan / kronologi kerusakan wajib diisi.' }, { status: 400 });
  if (photoPaths.length === 0) return NextResponse.json({ error: 'Minimal satu foto bukti kerusakan wajib dilampirkan.' }, { status: 400 });
  if (photoPaths.length > DAMAGE_MAX_PHOTOS) {
    return NextResponse.json({ error: `Maksimal ${DAMAGE_MAX_PHOTOS} foto bukti.` }, { status: 400 });
  }
  if (photoPaths.some((p) => !p.startsWith(pathPrefix) || !/^[\w/-]+\.webp$/.test(p))) {
    return NextResponse.json({ error: 'Foto bukti tidak valid. Silakan unggah ulang.' }, { status: 400 });
  }

  const supabase = await createAdminClient();

  // Code is "last code today + 1": retry on a unique violation (concurrent submits)
  let report: { id: string; report_code: string } | null = null;
  let insertError: { code?: string; message?: string } | null = null;
  // qty/unit are no longer used. Until migration_damage_reports_no_qty.sql
  // makes them nullable, fall back to neutral placeholders (never displayed).
  let legacyColumns = false;
  for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt++) {
    const res = await supabase
      .from('damage_reports')
      .insert({
        report_code: await generateDamageReportCode(),
        outlet_id: session.outlet_id,
        reporter_name: reporterName,
        item_id: null,
        item_name: itemName,
        unit: legacyColumns ? '-' : null,
        qty: legacyColumns ? 1 : null,
        description,
        status: 'pending',
      })
      .select('id, report_code')
      .single();
    report = res.data;
    insertError = res.error;
    if (insertError?.code === '23502' && !legacyColumns) { // not-null violation
      legacyColumns = true;
      attempt--;
      continue;
    }
    if (!insertError || insertError.code !== '23505') break;
    await new Promise((r) => setTimeout(r, 50 + Math.random() * 150));
  }

  if (insertError || !report) {
    if (isMissingTable(insertError)) return NextResponse.json({ error: MIGRATION_HINT }, { status: 503 });
    console.error('Insert damage report error:', insertError);
    return NextResponse.json({ error: 'Gagal menyimpan laporan. Silakan coba lagi.' }, { status: 500 });
  }

  const { error: photoError } = await supabase
    .from('damage_report_photos')
    .insert(photoPaths.map((storage_path) => ({ report_id: report!.id, storage_path })));
  if (photoError) {
    console.error('Insert damage photos error:', photoError);
    await supabase.from('damage_reports').delete().eq('id', report.id);
    return NextResponse.json({ error: 'Gagal menyimpan foto bukti. Silakan coba lagi.' }, { status: 500 });
  }

  await supabase.from('damage_report_logs').insert({
    report_id: report.id,
    action: 'created',
    actor: 'user',
    to_status: 'pending',
    note: null,
  });

  const { id, report_code } = report;
  after(() =>
    notifyAdmins({
      title: `Laporan kerusakan baru: ${report_code}`,
      body: `${session.outlet_name}: ${itemName} rusak.`,
      url: `/admin/damage-reports/${id}`,
      tag: `damage-${id}`,
    })
  );

  return NextResponse.json({ data: { id, report_code } }, { status: 201 });
}

// GET: the logged-in outlet's own reports (riwayat laporan)
export async function GET(req: NextRequest) {
  const session = await getOutletSession();
  if (!session) return NextResponse.json({ error: 'Silakan masuk terlebih dahulu.' }, { status: 401 });

  const params = readListParams(new URL(req.url).searchParams);
  params.outletId = session.outlet_id; // never trust the client for scoping

  const supabase = await createAdminClient();
  const result = await listDamageReports(supabase, params);
  if (result.error) {
    if (isMissingTable(result.error)) return NextResponse.json({ error: MIGRATION_HINT }, { status: 503 });
    console.error('List damage reports error:', result.error);
    return NextResponse.json({ error: 'Gagal memuat laporan.' }, { status: 500 });
  }

  return NextResponse.json({
    data: result.data,
    total: result.total,
    counts: result.counts,
    page: params.page,
    limit: params.limit,
  });
}
