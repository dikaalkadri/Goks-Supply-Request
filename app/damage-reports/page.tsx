'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, PackageX, Search, X, Camera } from 'lucide-react';
import OutletShell from '@/components/damage/OutletShell';
import { DamageStatusBadge } from '@/components/damage/DamageUI';
import DateRangePicker from '@/components/ui/DateRangePicker';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { formatDateShort, formatTime } from '@/lib/utils/format';
import { DAMAGE_STATUSES, DAMAGE_STATUS_LABEL } from '@/lib/damage-reports/shared';
import type { DamageReport, DamageReportStatus } from '@/types';

const LIMIT = 20;

export default function DamageReportHistoryPage() {
  return <OutletShell>{() => <HistoryList />}</OutletShell>;
}

function HistoryList() {
  const [reports, setReports] = useState<DamageReport[]>([]);
  const [counts, setCounts] = useState<Partial<Record<DamageReportStatus, number>>>({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<DamageReportStatus | ''>('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (status) params.set('status', status);
      if (search) params.set('search', search);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      const res = await fetch(`/api/damage-reports?${params}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat laporan.');
      setReports(json.data ?? []);
      setTotal(json.total ?? 0);
      setCounts(json.counts ?? {});
    } catch (e) {
      setReports([]);
      setTotal(0);
      setError(e instanceof Error ? e.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  }, [page, status, search, dateFrom, dateTo]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const allCount = DAMAGE_STATUSES.reduce((n, s) => n + (counts[s] ?? 0), 0);
  const pages = Math.ceil(total / LIMIT);

  return (
    <>
      <div className="flex items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Riwayat Laporan Kerusakan</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} laporan</p>
        </div>
        <Link href="/damage-reports/new"><Button size="sm"><PackageX className="h-4 w-4" />Lapor</Button></Link>
      </div>

      {/* Status chips */}
      <div className="flex gap-2 overflow-x-auto pb-1 mb-3 -mx-4 px-4 sm:mx-0 sm:px-0">
        {([['', 'Semua', allCount], ...DAMAGE_STATUSES.map((s) => [s, DAMAGE_STATUS_LABEL[s], counts[s] ?? 0])] as [DamageReportStatus | '', string, number][]).map(([key, label, n]) => (
          <button
            key={key || 'all'}
            type="button"
            onClick={() => { setStatus(key); setPage(1); }}
            className={cn(
              'flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
              status === key ? 'bg-primary-600 border-primary-600 text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-primary-300'
            )}
          >
            {label} <span className={status === key ? 'text-white/80' : 'text-gray-400'}>({n})</span>
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 flex gap-2 flex-wrap">
        <div className="flex-1 min-w-[150px] flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
          <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
          <input
            type="text"
            placeholder="Cari nomor laporan atau barang..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="flex-1 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400"
          />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian"><X className="h-4 w-4 text-gray-400" /></button>}
        </div>
        <div className="w-full sm:w-52">
          <DateRangePicker
            dateFrom={dateFrom}
            dateTo={dateTo}
            onChange={(f, t) => { setDateFrom(f); setDateTo(t); setPage(1); }}
            isDefault={!dateFrom && !dateTo}
            defaultLabel="Semua Tanggal"
          />
        </div>
      </div>

      {loading ? (
        <LoadingState text="Memuat laporan..." />
      ) : error ? (
        <EmptyState icon={<PackageX className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={fetchData}>Coba Lagi</Button>} />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={<PackageX className="h-12 w-12" />}
          title="Belum ada laporan kerusakan."
          description="Laporan yang Anda kirim akan muncul di sini beserta status tindak lanjutnya."
          action={<Link href="/damage-reports/new"><Button size="sm">Buat Laporan</Button></Link>}
        />
      ) : (
        <div className="space-y-3">
          {reports.map((r) => (
            <Link key={r.id} href={`/damage-reports/${r.id}`} className="block">
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:border-primary-200 hover:shadow-md transition-all group">
                <div className="flex items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-primary-700 text-sm">{r.report_code}</span>
                      <span className="text-gray-300">·</span>
                      <span className="text-xs text-gray-500">{formatDateShort(r.created_at)} {formatTime(r.created_at)}</span>
                    </div>
                    <p className="text-sm font-semibold text-gray-900 mt-1 truncate">
                      {r.item_name} <span className="font-normal text-gray-500">· {Number(r.qty)} {r.unit}</span>
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{r.description}</p>
                    <div className="flex items-center gap-2 mt-1.5 text-[11px] text-gray-400">
                      <span className="inline-flex items-center gap-1"><Camera className="h-3 w-3" />{r.damage_report_photos?.length ?? 0} foto</span>
                      <span>· oleh {r.reporter_name}</span>
                    </div>
                    {r.admin_note && (
                      <p className="mt-2 text-xs text-primary-800 bg-primary-50 rounded-lg px-2.5 py-1.5 line-clamp-2">
                        <span className="font-semibold">Catatan admin:</span> {r.admin_note}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <DamageStatusBadge status={r.status} />
                    <ChevronRight className="h-4 w-4 text-gray-300 group-hover:text-primary-500 transition-colors" />
                  </div>
                </div>
              </div>
            </Link>
          ))}

          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-3">
              <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>← Sebelumnya</Button>
              <span className="text-sm text-gray-500">Hal {page} / {pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Selanjutnya →</Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
