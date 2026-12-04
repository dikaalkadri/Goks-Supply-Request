import { NextRequest, NextResponse, after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { notifyOutlet } from '@/lib/push/server';
import { UUID_RE, isMissingTable, MIGRATION_HINT, getDamageReport } from '@/lib/damage-reports/server';
import { DAMAGE_CLOSED_STATUSES, DAMAGE_STATUS_LABEL, isDamageStatus } from '@/lib/damage-reports/shared';
import type { DamageReportStatus } from '@/types';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 });

  const supabase = await createAdminClient();
  const { data, error } = await getDamageReport(supabase, id);
  if (error) {
    if (isMissingTable(error)) return NextResponse.json({ error: MIGRATION_HINT }, { status: 503 });
    return NextResponse.json({ error: 'Gagal memuat laporan.' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 });
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } });
}

// PATCH: { status?, note? } — change the status and/or add a follow-up note.
// Every change is logged and pushed to the outlet's devices.
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 2000) : '';
  if (body.status !== undefined && !isDamageStatus(body.status)) {
    return NextResponse.json({ error: 'Status tidak valid.' }, { status: 400 });
  }

  const supabase = await createAdminClient();
  const { data: report, error: fetchError } = await supabase
    .from('damage_reports')
    .select('id, report_code, outlet_id, status, item_name')
    .eq('id', id)
    .maybeSingle();
  if (fetchError) {
    if (isMissingTable(fetchError)) return NextResponse.json({ error: MIGRATION_HINT }, { status: 503 });
    return NextResponse.json({ error: 'Gagal memuat laporan.' }, { status: 500 });
  }
  if (!report) return NextResponse.json({ error: 'Laporan tidak ditemukan.' }, { status: 404 });

  const newStatus: DamageReportStatus | null =
    isDamageStatus(body.status) && body.status !== report.status ? body.status : null;
  if (!newStatus && !note) {
    return NextResponse.json({ error: 'Ubah status atau isi catatan tindak lanjut.' }, { status: 400 });
  }
  if (newStatus === 'rejected' && !note) {
    return NextResponse.json({ error: 'Alasan penolakan wajib diisi pada catatan.' }, { status: 400 });
  }

  const update: Record<string, unknown> = {};
  if (newStatus) {
    update.status = newStatus;
    update.resolved_at = DAMAGE_CLOSED_STATUSES.includes(newStatus) ? new Date().toISOString() : null;
  }
  if (note) update.admin_note = note;

  const { error: updateError } = await supabase.from('damage_reports').update(update).eq('id', id);
  if (updateError) {
    console.error('Update damage report error:', updateError);
    return NextResponse.json({ error: 'Gagal memperbarui laporan.' }, { status: 500 });
  }

  await supabase.from('damage_report_logs').insert({
    report_id: id,
    action: newStatus ? 'status' : 'note',
    actor: 'admin',
    from_status: newStatus ? report.status : null,
    to_status: newStatus,
    note: note || null,
  });

  const title = newStatus
    ? `${report.report_code}: ${DAMAGE_STATUS_LABEL[newStatus]}`
    : `${report.report_code}: catatan tindak lanjut`;
  const bodyText = note
    ? `${report.item_name} — ${note}`
    : `Status laporan kerusakan ${report.item_name} diperbarui.`;
  after(() =>
    notifyOutlet(report.outlet_id, {
      title,
      body: bodyText.length > 180 ? `${bodyText.slice(0, 177)}...` : bodyText,
      url: `/damage-reports/${id}`,
      tag: `damage-${id}`,
    })
  );

  const { data } = await getDamageReport(supabase, id);
  return NextResponse.json({ data });
}
