'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, X, PackageOpen, PackageMinus, PackageX, Ban, MapPin, CircleAlert, Pencil } from 'lucide-react';
import toast from 'react-hot-toast';
import { PackNote, StatusPill } from '@/components/receiving/ReceivingUI';
import OutCorrectModal from '@/components/receiving/OutCorrectModal';
import DateRangePicker from '@/components/ui/DateRangePicker';
import Modal from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { formatDateShort, formatTime } from '@/lib/utils/format';
import { formatQty } from '@/lib/receiving/shared';
import type { ReceivingBalance, ReceivingOut, ReceivingStockItem } from '@/types';

const LIMIT = 20;

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Goods that left (`out`) or became reject (`reject`). A PIC sees their own and
 * records new ones; `admin` (Warehouse) sees all PICs and can correct them.
 */
export default function OutList({ view, admin = false }: { view: 'out' | 'reject'; admin?: boolean }) {
  const apiUrl = admin ? '/api/admin/receiving/out' : '/api/receiving/out';
  const isReject = view === 'reject';
  const [rejectStock, setRejectStock] = useState<ReceivingStockItem[]>([]);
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

  const [correcting, setCorrecting] = useState<ReceivingOut | null>(null);
  const [voiding, setVoiding] = useState<ReceivingOut | null>(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ view, page: String(page), limit: String(LIMIT) });
      if (qSearch) params.set('search', qSearch);
      if (qItem) params.set('item', qItem);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      const res = await fetch(`${apiUrl}?${params}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat transaksi.');
      setRows(json.data ?? []);
      setTotal(json.total ?? 0);
      if (view === 'reject') {
        const stock = await fetch(admin ? '/api/admin/receiving/stock' : '/api/receiving/out/items?source=reject', { cache: 'no-store' }).then((r) => r.json());
        setRejectStock(
          admin ? ((stock.data ?? []) as ReceivingBalance[]).filter((b) => b.reject_stock !== 0).map((b) => ({ ...b, stock: b.reject_stock })) : stock.data ?? []
        );
      }
    } catch (e) {
      setRows([]);
      setTotal(0);
      setError(e instanceof Error ? e.message : 'Gagal memuat transaksi.');
    } finally {
      setLoading(false);
    }
  }, [view, admin, apiUrl, page, qSearch, qItem, dateFrom, dateTo]);

  useEffect(() => { load(); }, [load]);

  const submitVoid = async () => {
    if (!voiding) return;
    if (reason.trim().length < 3) return void toast.error('Alasan wajib diisi (minimal 3 karakter).');
    setSaving(true);
    try {
      const res = await fetch(`${apiUrl}/${voiding.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'void', reason: reason.trim() }),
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
      {!admin && <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">{isReject ? 'Barang Reject' : 'Barang Keluar'}</h1>
          <p className="text-sm text-gray-500 mt-0.5">{total} transaksi yang Anda catat</p>
        </div>
        {isReject ? (
          <Link href="/receiving/reject/new"><Button className="w-full sm:w-auto"><PackageX className="h-4 w-4" />Input Barang Reject</Button></Link>
        ) : (
          <Link href="/receiving/out/new"><Button className="w-full sm:w-auto"><PackageMinus className="h-4 w-4" />Input Barang Keluar</Button></Link>
        )}
      </div>}

      {isReject && !loading && !error && (
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 mb-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-gray-900">Reject di kantor saat ini</h2>
            {!admin && rejectStock.length > 0 && (
              <Link href="/receiving/out/new?from=reject" className="text-sm font-semibold text-primary-700 hover:underline whitespace-nowrap">Keluarkan reject</Link>
            )}
          </div>
          {rejectStock.length === 0 ? (
            <p className="mt-1 text-sm text-gray-500">Tidak ada barang reject.</p>
          ) : (
            <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6">
              {rejectStock.map((i) => (
                <li key={i.id} className="flex items-baseline justify-between gap-3 border-b border-gray-50 py-1.5 text-sm">
                  <span className="min-w-0 truncate text-gray-800">{i.name}</span>
                  <span className="whitespace-nowrap text-gray-500"><b className="text-gray-900 tabular-nums">{formatQty(i.stock)}</b> {i.unit}<PackNote qty={i.stock} item={i} /></span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div className="col-span-2 sm:col-span-1 flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
          <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
          <input type="text" placeholder={`Cari kode / ${isReject ? 'alasan' : 'tujuan'} / ${admin ? 'PIC' : 'catatan'}`} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className={inputCls} />
          {search && <button type="button" onClick={() => { setSearch(''); setPage(1); }} aria-label="Hapus pencarian"><X className="h-4 w-4 text-gray-400" /></button>}
        </div>
        {/* Phone: after the date, whose calendar only fits on screen from the left */}
        <div className="order-last sm:order-none flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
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
            className="order-last col-span-2 sm:col-span-3 justify-self-start text-sm text-red-600 hover:underline"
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
          title={hasFilters ? 'Tidak ada transaksi yang cocok.' : isReject ? 'Belum ada barang reject.' : 'Belum ada barang keluar.'}
          description={hasFilters || admin ? undefined : isReject ? 'Barang rusak yang dicatat akan muncul di sini.' : 'Catat barang yang diambil atau dikirim lewat tombol Input Barang Keluar.'}
        />
      ) : (
        <>
          {admin && <p className="mb-2 text-sm text-gray-500">{total} transaksi</p>}
          <ul className="space-y-3">
            {rows.map((o) => (
              <li key={o.id} className={`bg-white rounded-2xl border border-gray-100 shadow-sm p-4 ${o.status === 'void' ? 'opacity-70' : ''}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-primary-700 text-sm">{o.out_code}</span>
                  <span className="text-gray-300">·</span>
                  <span className="text-xs text-gray-500">{formatDateShort(o.out_at)} {formatTime(o.out_at)}</span>
                  <StatusPill r={{ status: o.status, revision: o.revision ?? 1 }} />
                  {o.kind === 'reject_out' && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">Dari stok reject</span>}
                </div>
                {admin && <p className="text-xs text-gray-500 mt-0.5">PIC {o.pic_name}</p>}
                <p className="mt-1.5 text-sm text-gray-600 flex items-start gap-1.5">
                  {isReject ? <CircleAlert className="h-4 w-4 text-gray-400 flex-shrink-0 mt-0.5" /> : <MapPin className="h-4 w-4 text-gray-400 flex-shrink-0 mt-0.5" />}
                  <span className="min-w-0 break-words">{o.reject_reason ?? o.destination}</span>
                </p>
                <ul className={`mt-1.5 text-sm text-gray-800 space-y-0.5 ${o.status === 'void' ? 'line-through' : ''}`}>
                  {(o.receiving_out_lines ?? []).map((l) => (
                    <li key={l.id}>{l.item_name} — <span className="font-semibold tabular-nums">{formatQty(l.qty)}</span> {l.unit}<PackNote qty={l.qty} item={l} /></li>
                  ))}
                </ul>
                {o.note && <p className="mt-1.5 text-xs text-gray-500 whitespace-pre-line break-words">Catatan: {o.note}</p>}
                {o.status === 'void' && <p className="mt-1.5 text-xs text-red-700">Alasan batal: {o.void_reason}</p>}
                {o.can_void && (
                  <div className={`mt-2 flex gap-2 ${admin ? '' : '-ml-2'}`}>
                    {admin && <Button size="sm" variant="secondary" onClick={() => setCorrecting(o)}><Pencil className="h-4 w-4" />Koreksi</Button>}
                    <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => { setReason(''); setVoiding(o); }}>
                      <Ban className="h-4 w-4" />Batalkan
                    </Button>
                  </div>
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

      {correcting && <OutCorrectModal tx={correcting} onClose={() => setCorrecting(null)} onSaved={() => { setCorrecting(null); load(); }} />}

      <Modal open={voiding !== null} onClose={() => !saving && setVoiding(null)} title={`Batalkan ${voiding?.out_code ?? ''}`}>
        <div className="space-y-4">
          <p className="text-sm text-gray-600">Jumlah barang kembali ke stok {voiding?.kind === 'reject_out' ? 'reject' : 'bagus'}. Transaksi tetap tersimpan dengan status <b>Dibatalkan</b>.</p>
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
