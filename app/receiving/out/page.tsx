'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, X, PackageOpen, PackageMinus, Ban, MapPin } from 'lucide-react';
import toast from 'react-hot-toast';
import PicShell from '@/components/receiving/PicShell';
import { StatusPill } from '@/components/receiving/ReceivingUI';
import DateRangePicker from '@/components/ui/DateRangePicker';
import Modal from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { formatDateShort, formatTime } from '@/lib/utils/format';
import { formatQty } from '@/lib/receiving/shared';
import type { ReceivingOut } from '@/types';

const LIMIT = 20;

export default function PicOutPage() {
  return <PicShell>{() => <OutList />}</PicShell>;
}

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function OutList() {
  const [rows, setRows] = useState<ReceivingOut[]>([]);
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

  const [voiding, setVoiding] = useState<ReceivingOut | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (qSearch) params.set('search', qSearch);
      if (qItem) params.set('item', qItem);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      const res = await fetch(`/api/receiving/out?${params}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat barang keluar.');
      setRows(json.data ?? []);
      setTotal(json.total ?? 0);
    } catch (e) {
      setRows([]);
      setTotal(0);
      setError(e instanceof Error ? e.message : 'Gagal memuat barang keluar.');
    } finally {
      setLoading(false);
    }
  }, [page, qSearch, qItem, dateFrom, dateTo]);

  useEffect(() => { load(); }, [load]);

  const submitVoid = async () => {
    if (!voiding) return;
    if (reason.trim().length < 3) return void toast.error('Alasan wajib diisi (minimal 3 karakter).');
    setSaving(true);
    try {
      const res = await fetch(`/api/receiving/out/${voiding.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal membatalkan transaksi.');
      toast.success('Transaksi dibatalkan. Stok dikembalikan.');
      setVoiding(null);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal membatalkan transaksi.');
    } finally {
      setSaving(false);
    }
  };

  const pages = Math.ceil(total / LIMIT);
  const hasFilters = Boolean(search || item || dateFrom || dateTo);
  const inputCls = 'flex-1 min-w-0 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400';

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Barang Keluar</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} transaksi yang Anda catat</p>
        </div>
        <Link href="/receiving/out/new"><Button><PackageMinus className="h-4 w-4" />Input Barang Keluar</Button></Link>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
          <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
          <input type="text" placeholder="Cari kode / tujuan / catatan" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className={inputCls} />
          {search && <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Hapus pencarian"><X className="h-4 w-4 text-gray-400" /></button>}
        </div>
        <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
          <PackageOpen className="h-4 w-4 text-gray-400 flex-shrink-0" />
          <input type="text" placeholder="Nama barang" value={item} onChange={(e) => { setItem(e.target.value); setPage(1); }} className={inputCls} />
          {item && <button type="button" onClick={() => { setItem(''); setPage(1); }} aria-label="Hapus filter barang"><X className="h-4 w-4 text-gray-400" /></button>}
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
            className="sm:col-span-3 justify-self-start text-sm text-red-600 hover:underline"
          >
            Reset filter
          </button>
        )}
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <EmptyState icon={<PackageMinus className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<PackageMinus className="h-12 w-12" />}
          title={hasFilters ? 'Tidak ada transaksi yang cocok.' : 'Belum ada barang keluar.'}
          description={hasFilters ? undefined : 'Catat barang yang diambil atau dikirim lewat tombol Input Barang Keluar.'}
        />
      ) : (
        <>
          <ul className="space-y-3">
            {rows.map((o) => (
              <li key={o.id} className={`bg-white rounded-2xl border border-gray-100 shadow-sm p-4 ${o.status === 'void' ? 'opacity-70' : ''}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-primary-700 text-sm">{o.out_code}</span>
                  <span className="text-gray-300">·</span>
                  <span className="text-xs text-gray-500">{formatDateShort(o.out_at)} {formatTime(o.out_at)}</span>
                  <StatusPill r={{ status: o.status, revision: 1 }} />
                </div>
                <p className="mt-1.5 text-sm text-gray-600 flex items-start gap-1.5">
                  <MapPin className="h-4 w-4 text-gray-400 flex-shrink-0 mt-0.5" /><span className="min-w-0 break-words">{o.destination}</span>
                </p>
                <ul className={`mt-1.5 text-sm text-gray-800 space-y-0.5 ${o.status === 'void' ? 'line-through' : ''}`}>
                  {(o.receiving_out_lines ?? []).map((l) => (
                    <li key={l.id}>{l.item_name} — <span className="font-semibold tabular-nums">{formatQty(l.qty)}</span> {l.unit}</li>
                  ))}
                </ul>
                {o.note && <p className="mt-1.5 text-xs text-gray-500 whitespace-pre-line break-words">Catatan: {o.note}</p>}
                {o.status === 'void' && <p className="mt-1.5 text-xs text-red-700">Alasan batal: {o.void_reason}</p>}
                {o.can_void && (
                  <Button size="sm" variant="ghost" className="mt-2 -ml-2 text-red-600 hover:bg-red-50" onClick={() => { setReason(''); setVoiding(o); }}>
                    <Ban className="h-4 w-4" />Batalkan
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3 mt-4">
              <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>← Sebelumnya</Button>
              <span className="text-sm text-gray-500">Hal {page} / {pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Selanjutnya →</Button>
            </div>
          )}
        </>
      )}

      <Modal open={voiding !== null} onClose={() => !saving && setVoiding(null)} title={`Batalkan ${voiding?.out_code ?? ''}`}>
        <div className="space-y-4">
          <p className="text-sm text-gray-600">Jumlah barang kembali ke stok. Transaksi tetap tersimpan dengan status <b>Dibatalkan</b>.</p>
          <div>
            <label htmlFor="void-reason" className="block text-sm font-semibold text-gray-700 mb-1.5">Alasan pembatalan<span className="text-red-500 ml-1">*</span></label>
            <input
              id="void-reason"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Salah input jumlah"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" fullWidth onClick={() => setVoiding(null)} disabled={saving}>Kembali</Button>
            <Button variant="danger" fullWidth loading={saving} onClick={submitVoid}>Ya, Batalkan</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
