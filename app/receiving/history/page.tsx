'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, X, PackageOpen, PackagePlus } from 'lucide-react';
import PicShell from '@/components/receiving/PicShell';
import ReceivingList from '@/components/receiving/ReceivingList';
import DateRangePicker from '@/components/ui/DateRangePicker';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import type { Receiving } from '@/types';

const LIMIT = 20;

export default function PicHistoryPage() {
  return <PicShell>{() => <History />}</PicShell>;
}

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function History() {
  const [rows, setRows] = useState<Receiving[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [item, setItem] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const qSearch = useDebounced(search);
  const qItem = useDebounced(item);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (qSearch) params.set('search', qSearch);
      if (qItem) params.set('item', qItem);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      const res = await fetch(`/api/receiving?${params}`, { cache: 'no-store' });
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
  }, [page, qSearch, qItem, dateFrom, dateTo]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.ceil(total / LIMIT);
  const hasFilters = Boolean(search || item || dateFrom || dateTo);

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Barang Masuk</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} transaksi yang Anda catat</p>
        </div>
        <Link href="/receiving/new"><Button className="w-full sm:w-auto"><PackagePlus className="h-4 w-4" />Input Barang Masuk</Button></Link>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div className="col-span-2 sm:col-span-1 flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
          <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
          <input
            type="text"
            placeholder="Cari kode / catatan"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400"
          />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian"><X className="h-4 w-4 text-gray-400" /></button>}
        </div>
        {/* Phone: after the date, whose calendar only fits on screen from the left */}
        <div className="order-last sm:order-none flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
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
        {hasFilters && (
          <button
            type="button"
            onClick={() => { setSearch(''); setItem(''); setDateFrom(''); setDateTo(''); setPage(1); }}
            className="order-last col-span-2 sm:col-span-3 justify-self-start text-sm text-red-600 hover:underline"
          >
            Reset filter
          </button>
        )}
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <EmptyState icon={<PackageOpen className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<PackageOpen className="h-12 w-12" />} title={hasFilters ? 'Tidak ada transaksi yang cocok.' : 'Belum ada barang masuk.'} />
      ) : (
        <>
          <ReceivingList rows={rows} hrefBase="/receiving" />
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 mt-4">
              <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>← Sebelumnya</Button>
              <span className="text-sm text-gray-500">Hal {page} / {pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Selanjutnya →</Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
