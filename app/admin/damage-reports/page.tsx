'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, SlidersHorizontal, PackageX, Camera } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage, { adminTh, adminTheadRow } from '@/components/admin/AdminPage';
import { DamageStatusBadge } from '@/components/damage/DamageUI';
import DateRangePicker from '@/components/ui/DateRangePicker';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { formatDateShort, formatTime } from '@/lib/utils/format';
import { DAMAGE_STATUSES, DAMAGE_STATUS_LABEL } from '@/lib/damage-reports/shared';
import type { DamageReport, DamageReportStatus, Outlet } from '@/types';

const LIMIT = 20;
type Group = 'open' | 'closed' | '';

const GROUPS: { key: Group; label: string }[] = [
  { key: 'open', label: 'Perlu Tindak Lanjut' },
  { key: 'closed', label: 'Riwayat Selesai' },
  { key: '', label: 'Semua' },
];

export default function AdminDamageReportsPage() {
  const router = useRouter();
  const [reports, setReports] = useState<DamageReport[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [counts, setCounts] = useState<Partial<Record<DamageReportStatus, number>>>({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);

  const [group, setGroup] = useState<Group>('open');
  const [status, setStatus] = useState<DamageReportStatus | ''>('');
  const [outletId, setOutletId] = useState('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    fetch('/api/admin/outlets').then((r) => r.json()).then((d) => setOutlets(d.data ?? [])).catch(() => {});
    // Filters from the URL, e.g. ?status=pending or ?group=closed
    const q = new URLSearchParams(window.location.search);
    const g = q.get('group');
    if (g === 'open' || g === 'closed' || g === 'all') setGroup(g === 'all' ? '' : g);
    const s = q.get('status');
    if (s && (DAMAGE_STATUSES as string[]).includes(s)) { setStatus(s as DamageReportStatus); setGroup(''); setShowFilters(true); }
    if (q.get('outlet_id')) { setOutletId(q.get('outlet_id')!); setShowFilters(true); }
    setReady(true);
  }, []);

  const fetchData = useCallback(async () => {
    if (!ready) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (status) params.set('status', status);
      else if (group) params.set('group', group);
      if (outletId) params.set('outlet_id', outletId);
      if (search) params.set('search', search);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      const res = await fetch(`/api/admin/damage-reports?${params}`, { cache: 'no-store' });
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
  }, [ready, page, status, group, outletId, search, dateFrom, dateTo]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openDetail = (id: string, e?: React.MouseEvent | React.KeyboardEvent) => {
    const url = `/admin/damage-reports/${id}`;
    if (e && (e.ctrlKey || e.metaKey)) window.open(url, '_blank');
    else router.push(url);
  };

  const hasFilters = Boolean(status || outletId || dateFrom || dateTo);
  const resetFilters = () => {
    setStatus(''); setOutletId(''); setDateFrom(''); setDateTo(''); setPage(1);
  };
  const pages = Math.ceil(total / LIMIT);
  const openCount = (counts.pending ?? 0) + (counts.processing ?? 0);

  return (
    <AdminLayout>
      <AdminPage
        title="Laporan Kerusakan Barang"
        subtitle={`${total} laporan · ${openCount} perlu tindak lanjut`}
      >
        {/* Status summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          {DAMAGE_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { setStatus(status === s ? '' : s); setPage(1); }}
              className={cn(
                'text-left bg-white rounded-2xl border p-3 shadow-sm transition-all',
                status === s ? 'border-primary-400 ring-2 ring-primary-100' : 'border-gray-100 hover:border-primary-200'
              )}
            >
              <p className="text-xs text-gray-500">{DAMAGE_STATUS_LABEL[s]}</p>
              <p className="text-2xl font-bold text-gray-900">{counts[s] ?? 0}</p>
            </button>
          ))}
        </div>

        {/* Group tabs (hidden while a single status is chosen) */}
        {!status && (
          <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit mb-3">
            {GROUPS.map(({ key, label }) => (
              <button
                key={key || 'all'}
                type="button"
                onClick={() => { setGroup(key); setPage(1); }}
                className={cn(
                  'px-3 sm:px-4 py-1.5 rounded-lg text-sm font-medium transition-colors',
                  group === key ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Search & filters */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 space-y-3">
          <div className="flex gap-2 flex-wrap">
            <div className="flex-1 min-w-[160px] flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
              <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
              <input
                type="text"
                placeholder="Cari nomor, barang, pelapor..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                className="flex-1 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400"
              />
              {search && <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian"><X className="h-4 w-4 text-gray-400" /></button>}
            </div>
            <div className="w-56 shrink-0">
              <DateRangePicker
                dateFrom={dateFrom}
                dateTo={dateTo}
                onChange={(f, t) => { setDateFrom(f); setDateTo(t); setPage(1); }}
                isDefault={!dateFrom && !dateTo}
                defaultLabel="Semua Tanggal"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors',
                status || outletId ? 'bg-primary-100 text-primary-700' : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
              )}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filter {(status || outletId) && '●'}
            </button>
          </div>
          {showFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-gray-100">
              <select value={outletId} onChange={(e) => { setOutletId(e.target.value); setPage(1); }} className="px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none bg-white">
                <option value="">Semua Outlet</option>
                {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
              <select value={status} onChange={(e) => { setStatus(e.target.value as DamageReportStatus | ''); setPage(1); }} className="px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none bg-white">
                <option value="">Semua Status</option>
                {DAMAGE_STATUSES.map((s) => <option key={s} value={s}>{DAMAGE_STATUS_LABEL[s]}</option>)}
              </select>
              {hasFilters && (
                <button type="button" onClick={resetFilters} className="px-3 py-2 rounded-xl border border-red-200 text-sm text-red-600 bg-red-50 hover:bg-red-100 transition-colors">
                  Reset Filter
                </button>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <EmptyState icon={<PackageX className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={fetchData}>Coba Lagi</Button>} />
        ) : reports.length === 0 ? (
          <EmptyState icon={<PackageX className="h-12 w-12" />} title="Tidak ada laporan kerusakan." />
        ) : (
          <>
            {/* Mobile cards */}
            <div className="lg:hidden space-y-3">
              {reports.map((r) => (
                <div
                  key={r.id}
                  role="link"
                  tabIndex={0}
                  onClick={(e) => openDetail(r.id, e)}
                  onKeyDown={(e) => { if (e.key === 'Enter') openDetail(r.id, e); }}
                  className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 cursor-pointer hover:border-primary-200 hover:shadow-md transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div>
                      <p className="font-bold text-primary-700 text-sm">{r.report_code}</p>
                      <p className="text-xs text-gray-500">{formatDateShort(r.created_at)} {formatTime(r.created_at)}</p>
                    </div>
                    <DamageStatusBadge status={r.status} />
                  </div>
                  <p className="text-sm font-medium text-gray-900">{r.outlet?.name}</p>
                  <p className="text-sm text-gray-700">{r.item_name} · <span className="font-semibold">{Number(r.qty)} {r.unit}</span></p>
                  <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">{r.description}</p>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden lg:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={adminTheadRow}>
                      <th className={cn(adminTh, 'text-left')}>No. Laporan</th>
                      <th className={cn(adminTh, 'text-left')}>Tanggal</th>
                      <th className={cn(adminTh, 'text-left')}>Outlet</th>
                      <th className={cn(adminTh, 'text-left')}>Barang</th>
                      <th className={cn(adminTh, 'text-right')}>Jumlah</th>
                      <th className={cn(adminTh, 'text-left')}>Keterangan</th>
                      <th className={cn(adminTh, 'text-center')}>Foto</th>
                      <th className={cn(adminTh, 'text-center')}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((r) => (
                      <tr
                        key={r.id}
                        role="link"
                        tabIndex={0}
                        onClick={(e) => openDetail(r.id, e)}
                        onKeyDown={(e) => { if (e.key === 'Enter') openDetail(r.id, e); }}
                        className="border-b border-gray-50 cursor-pointer hover:bg-primary-50/40 transition-colors focus:outline-none focus-visible:bg-primary-50/60"
                      >
                        <td className="px-4 py-3 font-bold text-primary-700 whitespace-nowrap">{r.report_code}</td>
                        <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{formatDateShort(r.created_at)}<br />{formatTime(r.created_at)}</td>
                        <td className="px-4 py-3 font-medium text-gray-900">{r.outlet?.name ?? '-'}</td>
                        <td className="px-4 py-3 text-gray-800">{r.item_name}</td>
                        <td className="px-4 py-3 text-right font-semibold text-gray-800 whitespace-nowrap">{Number(r.qty)} {r.unit}</td>
                        <td className="px-4 py-3 text-gray-500 max-w-xs"><span className="line-clamp-2">{r.description}</span></td>
                        <td className="px-4 py-3 text-center text-gray-500">
                          <span className="inline-flex items-center gap-1 text-xs"><Camera className="h-3.5 w-3.5" />{r.damage_report_photos?.length ?? 0}</span>
                        </td>
                        <td className="px-4 py-3 text-center"><DamageStatusBadge status={r.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {pages > 1 && (
              <div className="flex items-center justify-center gap-3 mt-4">
                <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>← Sebelumnya</Button>
                <span className="text-sm text-gray-500">Hal {page} / {pages}</span>
                <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Selanjutnya →</Button>
              </div>
            )}
          </>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
