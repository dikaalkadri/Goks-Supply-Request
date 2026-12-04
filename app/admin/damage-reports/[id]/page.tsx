'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, PackageX, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage from '@/components/admin/AdminPage';
import { DamageStatusBadge, DamagePhotoGallery, DamageTimeline } from '@/components/damage/DamageUI';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';
import { DAMAGE_STATUSES, DAMAGE_STATUS_LABEL } from '@/lib/damage-reports/shared';
import type { DamageReport, DamageReportStatus } from '@/types';

export default function AdminDamageReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [report, setReport] = useState<DamageReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<DamageReportStatus>('pending');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/damage-reports/${id}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Laporan tidak ditemukan.');
      setReport(json.data);
      setStatus(json.data.status);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const statusChanged = report !== null && status !== report.status;
  const canSave = statusChanged || note.trim().length > 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report || !canSave) return;
    if (status === 'rejected' && statusChanged && !note.trim()) {
      toast.error('Isi alasan penolakan pada catatan.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/damage-reports/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(statusChanged ? { status } : {}), note: note.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan.');
      setReport(json.data);
      setStatus(json.data.status);
      setNote('');
      toast.success('Tindak lanjut tersimpan. Outlet diberi notifikasi.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout>
      <AdminPage
        breadcrumb={
          <Link href="/admin/damage-reports" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-primary-700">
            <ArrowLeft className="h-4 w-4" /> Laporan Kerusakan
          </Link>
        }
        title={report?.report_code ?? 'Detail Laporan'}
        subtitle={report ? `${report.outlet?.name ?? '-'} · ${formatDateTime(report.created_at)}` : undefined}
        actions={report && <DamageStatusBadge status={report.status} className="text-sm" />}
      >
        {loading && !report ? (
          <LoadingState />
        ) : error || !report ? (
          <EmptyState icon={<PackageX className="h-12 w-12" />} title={error || 'Laporan tidak ditemukan.'} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <div className="lg:col-span-2 space-y-4">
              <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
                <h2 className="text-sm font-bold text-gray-900 mb-3">Detail Kerusakan</h2>
                <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 text-sm">
                  <div className="col-span-2">
                    <dt className="text-xs text-gray-400">Barang</dt>
                    <dd className="font-semibold text-gray-900">{report.item_name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-400">Jumlah Rusak</dt>
                    <dd className="font-semibold text-gray-900">{Number(report.qty)} {report.unit}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-400">Pelapor</dt>
                    <dd className="text-gray-900">{report.reporter_name}</dd>
                  </div>
                  <div className="col-span-2 sm:col-span-4">
                    <dt className="text-xs text-gray-400">Keterangan / Kronologi</dt>
                    <dd className="text-gray-800 whitespace-pre-line break-words">{report.description}</dd>
                  </div>
                  {report.resolved_at && (
                    <div className="col-span-2">
                      <dt className="text-xs text-gray-400">Diselesaikan</dt>
                      <dd className="text-gray-900">{formatDateTime(report.resolved_at)}</dd>
                    </div>
                  )}
                </dl>
              </section>

              <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
                <h2 className="text-sm font-bold text-gray-900 mb-3">Foto Bukti</h2>
                <DamagePhotoGallery photos={report.damage_report_photos ?? []} />
              </section>

              <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
                <h2 className="text-sm font-bold text-gray-900 mb-4">Riwayat Tindak Lanjut</h2>
                <DamageTimeline logs={report.damage_report_logs ?? []} />
              </section>
            </div>

            <form onSubmit={handleSave} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 space-y-4 lg:sticky lg:top-6">
              <h2 className="text-sm font-bold text-gray-900">Tindak Lanjut</h2>

              <div>
                <p className="text-xs font-semibold text-gray-600 mb-2">Status Laporan</p>
                <div className="grid grid-cols-2 gap-2">
                  {DAMAGE_STATUSES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatus(s)}
                      className={cn(
                        'px-2.5 py-2 rounded-xl border text-xs font-semibold text-left transition-colors',
                        status === s ? 'border-primary-500 bg-primary-50 text-primary-800 ring-1 ring-primary-300' : 'border-gray-200 text-gray-600 hover:border-primary-200'
                      )}
                    >
                      {DAMAGE_STATUS_LABEL[s]}
                      {report.status === s && <span className="block text-[10px] font-normal text-gray-400">saat ini</span>}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="note" className="text-xs font-semibold text-gray-600 mb-1.5 block">
                  Catatan Tindak Lanjut{status === 'rejected' && statusChanged && <span className="text-red-500 ml-1">* alasan penolakan</span>}
                </label>
                <textarea
                  id="note"
                  rows={4}
                  maxLength={2000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Barang pengganti dikirim bersama pengiriman gudang besok."
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-y"
                />
                <p className="text-[11px] text-gray-400 mt-1">Catatan dan perubahan status dikirim sebagai notifikasi ke outlet.</p>
              </div>

              <Button type="submit" fullWidth loading={saving} disabled={!canSave}>
                {!saving && <Save className="h-4 w-4" />}
                Simpan Tindak Lanjut
              </Button>
            </form>
          </div>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
