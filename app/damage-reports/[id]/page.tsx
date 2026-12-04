'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, PackageX, RefreshCw } from 'lucide-react';
import OutletShell from '@/components/damage/OutletShell';
import { DamageStatusBadge, DamagePhotoGallery, DamageTimeline } from '@/components/damage/DamageUI';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { formatDateTime } from '@/lib/utils/format';
import type { DamageReport } from '@/types';

export default function DamageReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <OutletShell showMenu={false}>{() => <Detail id={id} />}</OutletShell>;
}

function Detail({ id }: { id: string }) {
  const [report, setReport] = useState<DamageReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/damage-reports/${id}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Laporan tidak ditemukan.');
      setReport(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Refresh when the app comes back to the foreground (e.g. after tapping a push)
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  return (
    <div className="max-w-3xl mx-auto">
      <Link href="/damage-reports" className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-primary-700 mb-4">
        <ArrowLeft className="h-4 w-4" /> Riwayat Laporan
      </Link>

      {loading && !report ? (
        <LoadingState text="Memuat laporan..." />
      ) : error || !report ? (
        <EmptyState icon={<PackageX className="h-12 w-12" />} title={error || 'Laporan tidak ditemukan.'} />
      ) : (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-gray-400">Nomor Laporan</p>
                <h1 className="text-xl font-bold text-primary-700">{report.report_code}</h1>
                <p className="text-xs text-gray-500 mt-0.5">{formatDateTime(report.created_at)} · {report.outlet?.name}</p>
              </div>
              <div className="flex items-center gap-1">
                <DamageStatusBadge status={report.status} />
                <button type="button" onClick={load} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400" aria-label="Muat ulang">
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {report.admin_note && (
              <div className="mt-4 rounded-xl bg-primary-50 border border-primary-100 px-3 py-2.5">
                <p className="text-xs font-semibold text-primary-800">Catatan tindak lanjut terakhir</p>
                <p className="text-sm text-primary-900 mt-0.5 whitespace-pre-line break-words">{report.admin_note}</p>
              </div>
            )}

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div className="col-span-2 sm:col-span-1">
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
              <div className="col-span-2">
                <dt className="text-xs text-gray-400">Keterangan / Kronologi</dt>
                <dd className="text-gray-800 whitespace-pre-line break-words">{report.description}</dd>
              </div>
            </dl>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
            <h2 className="text-sm font-bold text-gray-900 mb-3">Foto Bukti</h2>
            <DamagePhotoGallery photos={report.damage_report_photos ?? []} />
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
            <h2 className="text-sm font-bold text-gray-900 mb-4">Riwayat Tindak Lanjut</h2>
            <DamageTimeline logs={report.damage_report_logs ?? []} />
          </div>

          <Link href="/damage-reports/new" className="block">
            <Button variant="secondary" fullWidth><PackageX className="h-4 w-4" />Buat Laporan Baru</Button>
          </Link>
        </div>
      )}
    </div>
  );
}
