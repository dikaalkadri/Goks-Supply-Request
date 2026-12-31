'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, PackageOpen, Download, Camera } from 'lucide-react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage, { adminTh, adminTheadRow } from '@/components/admin/AdminPage';
import AdminReceivingTabs from '@/components/receiving/AdminReceivingTabs';
import ReceivingList from '@/components/receiving/ReceivingList';
import { PackNote, StatusPill } from '@/components/receiving/ReceivingUI';
import DateRangePicker from '@/components/ui/DateRangePicker';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { formatDateShort, formatTime } from '@/lib/utils/format';
import { formatQty } from '@/lib/receiving/shared';
import type { Receiving } from '@/types';

const LIMIT = 20;

interface PicOption { id: string; name: string; username: string; role: string }

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function AdminReceivingHistoryPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Receiving[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [pics, setPics] = useState<PicOption[]>([]);

  const [search, setSearch] = useState('');
  const [item, setItem] = useState('');
  const [picId, setPicId] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const qSearch = useDebounced(search);
  const qItem = useDebounced(item);

  useEffect(() => {
    fetch('/api/admin/staff', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => setPics(((d.data ?? []) as PicOption[]).filter((s) => s.role === 'pic')))
      .catch(() => {});
  }, []);

  const filterParams = useCallback(() => {
    const p = new URLSearchParams();
    if (qSearch) p.set('search', qSearch);
    if (qItem) p.set('item', qItem);
    if (picId) p.set('pic_id', picId);
    if (status) p.set('status', status);
    if (dateFrom) p.set('date_from', dateFrom);
    if (dateTo) p.set('date_to', dateTo);
    return p;
  }, [qSearch, qItem, picId, status, dateFrom, dateTo]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = filterParams();
      p.set('page', String(page));
      p.set('limit', String(LIMIT));
      const res = await fetch(`/api/admin/receiving?${p}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat riwayat.');
      setRows(json.data ?? []);
      setTotal(json.total ?? 0);
    } catch (e) {
      setRows([]);
      setTotal(0);
      setError(e instanceof Error ? e.message : 'Gagal memuat riwayat.');
    } finally {
      setLoading(false);
    }
  }, [filterParams, page]);

  useEffect(() => { load(); }, [load]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const p = filterParams();
      p.set('export', '1');
      const res = await fetch(`/api/admin/receiving?${p}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal export data.');
      const data: Record<string, unknown>[] = json.data ?? [];
      if (data.length === 0) {
        toast.error('Tidak ada data untuk di-export.');
        return;
      }
      const ws = XLSX.utils.json_to_sheet(data);
      ws['!cols'] = Object.keys(data[0]).map((key) => ({
        wch: Math.min(60, Math.max(key.length, ...data.map((r) => String(r[key] ?? '').length))),
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Penerimaan Barang');
      XLSX.writeFile(wb, `penerimaan-barang-kantor-${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success('Export berhasil!');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal export data.');
    } finally {
      setExporting(false);
    }
  };

  const openDetail = (id: string, e?: React.MouseEvent | React.KeyboardEvent) => {
    const url = `/admin/receiving/${id}`;
    if (e && (e.ctrlKey || e.metaKey)) window.open(url, '_blank');
    else router.push(url);
  };

  const pages = Math.ceil(total / LIMIT);
  const hasFilters = Boolean(search || item || picId || status || dateFrom || dateTo);
  const resetFilters = () => {
    setSearch(''); setItem(''); setPicId(''); setStatus(''); setDateFrom(''); setDateTo(''); setPage(1);
  };
  const selectCls = 'px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 bg-white';

  return (
    <AdminLayout>
      <AdminPage
        title="Penerimaan Barang Kantor"
        subtitle={`${total} transaksi`}
        actions={
          <Button variant="secondary" size="sm" onClick={handleExport} loading={exporting}>
            {!exporting && <Download className="h-4 w-4" />} Export Excel
          </Button>
        }
      >
        <AdminReceivingTabs />

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
            <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
            <input
              type="text"
              placeholder="Cari kode, PIC, catatan"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400"
            />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian"><X className="h-4 w-4 text-gray-400" /></button>}
          </div>
          <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
            <PackageOpen className="h-4 w-4 text-gray-400 flex-shrink-0" />
            <input
              type="text"
              placeholder="Nama barang"
              value={item}
              onChange={(e) => { setItem(e.target.value); setPage(1); }}
              className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400"
            />
            {item && <button type="button" onClick={() => setItem('')} aria-label="Hapus filter barang"><X className="h-4 w-4 text-gray-400" /></button>}
          </div>
          <DateRangePicker
            dateFrom={dateFrom}
            dateTo={dateTo}
            onChange={(f, t) => { setDateFrom(f); setDateTo(t); setPage(1); }}
            isDefault={!dateFrom && !dateTo}
            defaultLabel="Semua Tanggal"
          />
          <select aria-label="Filter PIC" value={picId} onChange={(e) => { setPicId(e.target.value); setPage(1); }} className={selectCls}>
            <option value="">Semua PIC</option>
            {pics.map((p) => <option key={p.id} value={p.id}>{p.name} (@{p.username})</option>)}
          </select>
          <select aria-label="Filter status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={selectCls}>
            <option value="">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="void">Dibatalkan</option>
          </select>
          {hasFilters && (
            <button type="button" onClick={resetFilters} className="px-3 py-2.5 rounded-xl border border-red-200 text-sm text-red-600 bg-red-50 hover:bg-red-100">
              Reset Filter
            </button>
          )}
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <EmptyState icon={<PackageOpen className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
        ) : rows.length === 0 ? (
          <EmptyState icon={<PackageOpen className="h-12 w-12" />} title={hasFilters ? 'Tidak ada transaksi yang cocok.' : 'Belum ada penerimaan.'} />
        ) : (
          <>
            <div className="lg:hidden">
              <ReceivingList rows={rows} hrefBase="/admin/receiving" showPic />
            </div>

            <div className="hidden lg:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={adminTheadRow}>
                      <th className={cn(adminTh, 'text-left')}>Kode</th>
                      <th className={cn(adminTh, 'text-left')}>Tanggal</th>
                      <th className={cn(adminTh, 'text-left')}>PIC</th>
                      <th className={cn(adminTh, 'text-left')}>Barang</th>
                      <th className={cn(adminTh, 'text-left')}>Catatan</th>
                      <th className={cn(adminTh, 'text-center')}>Foto</th>
                      <th className={cn(adminTh, 'text-center')}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const lines = r.receiving_lines ?? [];
                      return (
                        <tr
                          key={r.id}
                          role="link"
                          tabIndex={0}
                          onClick={(e) => openDetail(r.id, e)}
                          onKeyDown={(e) => { if (e.key === 'Enter') openDetail(r.id, e); }}
                          className={cn('border-b border-gray-50 cursor-pointer hover:bg-primary-50/40 transition-colors focus:outline-none focus-visible:bg-primary-50/60 align-top', r.status === 'void' && 'opacity-70')}
                        >
                          <td className="px-4 py-3 font-bold text-primary-700 whitespace-nowrap">{r.receipt_code}</td>
                          <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{formatDateShort(r.received_at)}<br />{formatTime(r.received_at)}</td>
                          <td className="px-4 py-3 font-medium text-gray-900">{r.pic_name}</td>
                          <td className="px-4 py-3 text-gray-800">
                            <ul className={cn('space-y-0.5', r.status === 'void' && 'line-through')}>
                              {lines.slice(0, 3).map((l) => (
                                <li key={l.id}>{l.item_name} — <span className="font-semibold tabular-nums">{formatQty(l.qty)}</span> {l.unit}<PackNote qty={l.qty} item={l} /></li>
                              ))}
                              {lines.length > 3 && <li className="text-xs text-gray-400">+{lines.length - 3} barang lain</li>}
                            </ul>
                          </td>
                          <td className="px-4 py-3 text-gray-500 max-w-xs"><span className="line-clamp-2">{r.note || '-'}</span></td>
                          <td className="px-4 py-3 text-center text-gray-500">
                            <span className="inline-flex items-center gap-1 text-xs"><Camera className="h-3.5 w-3.5" />{r.receiving_photos?.length ?? 0}</span>
                          </td>
                          <td className="px-4 py-3 text-center"><StatusPill r={r} /></td>
                        </tr>
                      );
                    })}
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
