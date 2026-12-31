'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, X, Boxes, PackageOpen, ChevronRight, ArrowUpDown, CalendarDays, ReceiptText } from 'lucide-react';
import PicShell from '@/components/receiving/PicShell';
import { PackNote, StatTile } from '@/components/receiving/ReceivingUI';
import DateRangePicker, { formatDateRange } from '@/components/ui/DateRangePicker';
import Modal from '@/components/ui/Modal';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { dateWIB } from '@/lib/utils/date-range';
import { formatDateShort, formatDateTime, formatTime } from '@/lib/utils/format';
import { formatQty, packText } from '@/lib/receiving/shared';
import type { Receiving, ReceivingStockRow, ReceivingStockSummary } from '@/types';

type SortKey = 'qty_desc' | 'latest_desc' | 'name_asc' | 'tx_desc';
type PresetKey = 'all' | 'today' | '7d' | '30d' | 'month';

const PRESETS: { key: PresetKey; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'today', label: 'Hari Ini' },
  { key: '7d', label: '7 Hari' },
  { key: '30d', label: '30 Hari' },
  { key: 'month', label: 'Bulan Ini' },
];

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'qty_desc', label: 'Terbanyak' },
  { value: 'latest_desc', label: 'Terbaru' },
  { value: 'name_asc', label: 'Nama A–Z' },
  { value: 'tx_desc', label: 'Tersering' },
];

function presetRange(key: PresetKey): [string, string] {
  if (key === 'all') return ['', ''];
  const today = dateWIB();
  if (key === 'today') return [today, today];
  if (key === '7d') return [dateWIB(new Date(Date.now() - 6 * 86_400_000)), today];
  if (key === '30d') return [dateWIB(new Date(Date.now() - 29 * 86_400_000)), today];
  return [`${today.slice(0, 7)}-01`, today];
}

function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function PicStockPage() {
  return <PicShell>{() => <StockView />}</PicShell>;
}

function StockView() {
  const [rows, setRows] = useState<ReceivingStockRow[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [summary, setSummary] = useState<ReceivingStockSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [preset, setPreset] = useState<PresetKey | ''>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState<SortKey>('qty_desc');
  const qSearch = useDebounced(search);

  // Drill-down modal state
  const [selected, setSelected] = useState<ReceivingStockRow | null>(null);
  const [txRows, setTxRows] = useState<Receiving[]>([]);
  const [txTotal, setTxTotal] = useState(0);
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams();
      if (dateFrom) p.set('date_from', dateFrom);
      if (dateTo) p.set('date_to', dateTo);
      if (qSearch) p.set('search', qSearch);
      if (category) p.set('category', category);
      if (sort) p.set('sort', sort);
      const res = await fetch(`/api/receiving/stock?${p}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat stok barang masuk.');
      setRows(json.data ?? []);
      setCategories(json.categories ?? []);
      setSummary(json.summary ?? null);
    } catch (e) {
      setRows([]);
      setSummary(null);
      setError(e instanceof Error ? e.message : 'Gagal memuat stok barang masuk.');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, qSearch, category, sort]);

  useEffect(() => { load(); }, [load]);

  const applyPreset = (key: PresetKey) => {
    const [f, t] = presetRange(key);
    setPreset(key);
    setDateFrom(f);
    setDateTo(t);
  };

  const openDetail = useCallback(async (row: ReceivingStockRow) => {
    setSelected(row);
    setTxRows([]);
    setTxTotal(0);
    setTxError('');
    setTxLoading(true);
    try {
      const p = new URLSearchParams({
        item_id: row.item_id,
        status: 'active',
        limit: '50',
      });
      if (dateFrom) p.set('date_from', dateFrom);
      if (dateTo) p.set('date_to', dateTo);
      const res = await fetch(`/api/receiving?${p}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat rincian transaksi.');
      // Keep only transactions that contain this exact item + unit
      const list = ((json.data ?? []) as Receiving[]).filter((tx) =>
        (tx.receiving_lines ?? []).some((l) => l.item_id === row.item_id && l.unit === row.unit)
      );
      setTxRows(list);
      setTxTotal(json.total ?? list.length);
    } catch (e) {
      setTxError(e instanceof Error ? e.message : 'Gagal memuat rincian transaksi.');
    } finally {
      setTxLoading(false);
    }
  }, [dateFrom, dateTo]);

  // If the currently displayed rows all share one unit, show the exact total qty
  const singleUnitSummary = useMemo(() => {
    if (rows.length === 0) return null;
    const units = new Set(rows.map((r) => r.unit));
    if (units.size !== 1) return null;
    const unit = rows[0].unit;
    const total = Math.round(rows.reduce((sum, r) => sum + Number(r.total_qty), 0) * 100) / 100;
    return { total, unit };
  }, [rows]);

  const hasFilters = Boolean(search || category || dateFrom || dateTo || sort !== 'qty_desc');
  const resetFilters = () => {
    setSearch('');
    setCategory('');
    setSort('qty_desc');
    setPreset('all');
    setDateFrom('');
    setDateTo('');
  };

  const periodLabel = dateFrom || dateTo ? formatDateRange(dateFrom, dateTo) : 'Semua waktu';
  const selectCls = 'w-full min-w-0 px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-primary-500';

  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl font-bold text-gray-900">Stok Barang</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          Sisa di kantor saat ini. Angka masuk: {periodLabel === 'Semua waktu' ? 'semua waktu' : periodLabel}.
        </p>
      </div>

      {/* Summary tiles */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-4">
        <StatTile
          label="Jenis barang"
          value={rows.length}
          sub={summary && rows.length !== summary.item_count ? `dari ${summary.item_count} jenis` : undefined}
        />
        <StatTile
          label="Transaksi"
          value={summary?.tx_count ?? 0}
        />
        {singleUnitSummary ? (
          <StatTile
            label={`Total masuk (${singleUnitSummary.unit})`}
            value={formatQty(singleUnitSummary.total)}
          />
        ) : (
          <StatTile
            label="Baris barang"
            value={summary?.line_count ?? 0}
          />
        )}
      </div>

      {/* Quick period presets */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 mb-3" role="group" aria-label="Preset periode">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => applyPreset(p.key)}
            aria-pressed={preset === p.key}
            className={cn(
              'px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors',
              preset === p.key
                ? 'bg-primary-600 border-primary-600 text-white'
                : 'bg-white border-gray-200 text-gray-600 hover:border-primary-300 hover:text-primary-700'
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="col-span-2 sm:col-span-1 flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
          <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
          <input
            type="text"
            placeholder="Cari nama / kode / kategori"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian">
              <X className="h-4 w-4 text-gray-400" />
            </button>
          )}
        </div>

        <div className="col-span-2 sm:col-span-1">
          <DateRangePicker
            dateFrom={dateFrom}
            dateTo={dateTo}
            onChange={(f, t) => {
              setPreset(!f && !t ? 'all' : '');
              setDateFrom(f);
              setDateTo(t);
            }}
            isDefault={!dateFrom && !dateTo}
            defaultLabel="Semua Tanggal"
          />
        </div>

        <select
          aria-label="Filter kategori"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className={selectCls}
        >
          <option value="">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <div className="relative">
          <ArrowUpDown className="h-4 w-4 text-gray-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <select
            aria-label="Urutkan stok"
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className={cn(selectCls, 'w-full pl-9')}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="col-span-2 lg:col-span-4 justify-self-start text-sm text-red-600 hover:underline"
          >
            Reset filter
          </button>
        )}
      </div>

      {summary?.truncated && (
        <p className="mb-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          Data sangat besar sehingga dibatasi 20.000 baris terbaru. Gunakan filter tanggal untuk hasil yang lebih spesifik.
        </p>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <EmptyState
          icon={<PackageOpen className="h-12 w-12" />}
          title={error}
          action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Boxes className="h-12 w-12" />}
          title={hasFilters ? 'Tidak ada barang yang cocok.' : 'Belum ada stok barang.'}
          description={hasFilters ? 'Coba ubah kata kunci, kategori, atau rentang tanggal.' : 'Catat penerimaan barang lewat menu Masuk agar stoknya muncul di sini.'}
          action={!hasFilters ? <Link href="/receiving/new"><Button size="sm">Input Barang Masuk</Button></Link> : undefined}
        />
      ) : (
        <>
          {/* Mobile card list */}
          <div className="lg:hidden space-y-2.5">
            {rows.map((r) => (
              <button
                key={`${r.item_id}::${r.unit}`}
                type="button"
                onClick={() => openDetail(r)}
                className="w-full text-left bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:border-primary-200 hover:shadow-md transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-semibold text-gray-400">{r.item_code}</span>
                      {r.category && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                          {r.category}
                        </span>
                      )}
                      {!r.is_active && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Nonaktif
                        </span>
                      )}
                    </div>
                    <p className="font-semibold text-gray-900 mt-1 truncate">{r.item_name}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      Masuk {formatQty(r.total_qty)}{r.qty_out ? ` · Keluar ${formatQty(r.qty_out)}` : ''}{r.reject_stock ? <> · <span className="font-medium text-red-600">Reject {formatQty(r.reject_stock)}</span></> : null}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className="text-right">
                      <p className="text-[11px] text-gray-400">Stok bagus</p>
                      <p className="text-lg font-bold text-primary-700 tabular-nums leading-tight">
                        {r.stock === null ? '–' : formatQty(r.stock)} <span className="text-xs font-normal text-gray-500">{r.unit}</span>
                      </p>
                      {packText(r.stock ?? 0, r) && <p className="text-xs text-gray-500">{packText(r.stock ?? 0, r)}</p>}
                    </div>
                    <ChevronRight className="h-4 w-4 text-gray-300" />
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden lg:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    <th className="px-4 py-3 text-left w-12">No</th>
                    <th className="px-4 py-3 text-left">Kode</th>
                    <th className="px-4 py-3 text-left">Nama Barang</th>
                    <th className="px-4 py-3 text-right">Masuk</th>
                    <th className="px-4 py-3 text-right">Keluar</th>
                    <th className="px-4 py-3 text-right">Reject</th>
                    <th className="px-4 py-3 text-right">Stok Bagus</th>
                    <th className="px-4 py-3 text-left">Terakhir Masuk</th>
                    <th className="px-4 py-3 w-10" aria-label="Aksi" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, idx) => (
                    <tr
                      key={`${r.item_id}::${r.unit}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => openDetail(r)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r); } }}
                      className="border-b border-gray-50 last:border-0 cursor-pointer hover:bg-primary-50/40 transition-colors focus:outline-none focus-visible:bg-primary-50/60"
                    >
                      <td className="px-4 py-3 text-gray-400 tabular-nums">{idx + 1}</td>
                      <td className="px-4 py-3 text-gray-500 font-medium whitespace-nowrap">{r.item_code}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-gray-900">{r.item_name}</span>
                          {r.category && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                              {r.category}
                            </span>
                          )}
                          {!r.is_active && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                              Nonaktif
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <span className="text-gray-800 tabular-nums">{formatQty(r.total_qty)}</span>{' '}
                        <span className="text-gray-500">{r.unit}</span>
                        <p className="text-[11px] text-gray-400">{r.tx_count}x transaksi</p>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap text-gray-800 tabular-nums">
                        {r.qty_out === null ? '–' : formatQty(r.qty_out)}
                      </td>
                      <td className={cn('px-4 py-3 text-right whitespace-nowrap tabular-nums', r.reject_stock ? 'font-semibold text-red-600' : 'text-gray-400')}>
                        {r.reject_stock === null ? '–' : formatQty(r.reject_stock)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap text-base font-bold text-primary-700 tabular-nums">
                        {r.stock === null ? '–' : formatQty(r.stock)}
                        {packText(r.stock ?? 0, r) && <span className="block text-xs font-normal text-gray-500">{packText(r.stock ?? 0, r)}</span>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-gray-800 text-xs font-medium">{formatDateShort(r.last_received_at)} {formatTime(r.last_received_at)}</p>
                        <p className="text-[11px] text-primary-600">{r.last_receipt_code}</p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ChevronRight className="h-4 w-4 text-gray-300 inline" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p className="mt-3 text-xs text-gray-400">
            Klik salah satu barang untuk melihat transaksi masuknya.
          </p>
        </>
      )}

      {/* Breakdown modal */}
      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected ? selected.item_name : ''}
        size="lg"
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-primary-50/60 border border-primary-100 p-3.5">
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-gray-500">
                  {selected.item_code}
                  {selected.category ? ` · ${selected.category}` : ''}
                </p>
                <p className="text-xs text-gray-600 flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5 text-primary-600" />
                  Periode: {periodLabel}
                </p>
                <p className="text-xs text-gray-500">
                  Pertama masuk: {formatDateTime(selected.first_received_at)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-primary-700 tabular-nums leading-tight">
                  {formatQty(selected.total_qty)} <span className="text-sm font-semibold">{selected.unit}</span>
                </p>
                <p className="text-xs text-gray-500">masuk dari {selected.tx_count} transaksi</p>
              </div>
            </div>

            {txLoading ? (
              <LoadingState text="Memuat riwayat barang..." />
            ) : txError ? (
              <EmptyState
                icon={<ReceiptText className="h-10 w-10" />}
                title={txError}
                action={<Button size="sm" variant="secondary" onClick={() => openDetail(selected)}>Coba Lagi</Button>}
              />
            ) : txRows.length === 0 ? (
              <EmptyState icon={<ReceiptText className="h-10 w-10" />} title="Tidak ada transaksi aktif untuk barang ini." />
            ) : (
              <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
                {txRows.map((tx) => {
                  const qty = (tx.receiving_lines ?? [])
                    .filter((l) => l.item_id === selected.item_id && l.unit === selected.unit)
                    .reduce((sum, l) => sum + Number(l.qty), 0);
                  return (
                    <Link
                      key={tx.id}
                      href={`/receiving/${tx.id}`}
                      onClick={() => setSelected(null)}
                      className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-white px-3.5 py-3 hover:border-primary-200 hover:bg-primary-50/30 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-primary-700">{tx.receipt_code}</span>
                          <span className="text-xs text-gray-500">
                            {formatDateShort(tx.received_at)} {formatTime(tx.received_at)}
                          </span>
                        </div>
                        {tx.note && <p className="text-xs text-gray-500 truncate mt-0.5">{tx.note}</p>}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-sm font-bold text-gray-900 tabular-nums whitespace-nowrap">
                          +{formatQty(qty)} {selected.unit}<PackNote qty={qty} item={selected} />
                        </span>
                        <ChevronRight className="h-4 w-4 text-gray-300" />
                      </div>
                    </Link>
                  );
                })}
                {txTotal > 50 && (
                  <p className="text-xs text-gray-500 text-center pt-2">
                    Menampilkan 50 transaksi terbaru dari {txTotal} transaksi.{' '}
                    <Link href="/receiving/history" onClick={() => setSelected(null)} className="text-primary-700 font-semibold hover:underline">
                      Lihat di Barang Masuk
                    </Link>
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
