'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Boxes, Search, X } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage, { adminTh, adminTheadRow } from '@/components/admin/AdminPage';
import AdminReceivingTabs from '@/components/receiving/AdminReceivingTabs';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { formatQty, packText } from '@/lib/receiving/shared';
import type { ReceivingBalance } from '@/types';

type Show = 'moved' | 'reject' | 'empty' | 'all';
const SHOW: Record<Show, { label: string; match: (b: ReceivingBalance) => boolean }> = {
  moved: { label: 'Pernah masuk', match: (b) => b.qty_in !== 0 || b.qty_out !== 0 || b.reject_stock !== 0 },
  reject: { label: 'Ada reject', match: (b) => b.reject_stock !== 0 },
  empty: { label: 'Stok bagus habis', match: (b) => b.qty_in > 0 && b.stock <= 0 },
  all: { label: 'Semua barang', match: () => true },
};

export default function AdminStockPage() {
  const [rows, setRows] = useState<ReceivingBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<Show>('moved');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/receiving/stock', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat stok.');
      setRows(json.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat stok.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((b) => SHOW[show].match(b) && `${b.code} ${b.name} ${b.category ?? ''}`.toLowerCase().includes(q));
  }, [rows, search, show]);

  const good = (b: ReceivingBalance) => <span className={cn('font-bold tabular-nums', b.stock < 0 ? 'text-red-600' : 'text-primary-700')}>{formatQty(b.stock)}</span>;

  return (
    <AdminLayout>
      <AdminPage title="Stok Barang Kantor" subtitle="Stok bagus = masuk − keluar − reject. Untuk mengubah angka, koreksi transaksinya di Riwayat Penerimaan, Barang Keluar, atau Barang Reject.">
        <AdminReceivingTabs />

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 grid grid-cols-1 sm:grid-cols-[1fr_14rem] gap-2">
          <div className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
            <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
            <input
              type="text"
              placeholder="Cari nama / kode / kategori"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400"
            />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian"><X className="h-4 w-4 text-gray-400" /></button>}
          </div>
          <select aria-label="Tampilkan" value={show} onChange={(e) => setShow(e.target.value as Show)} className="px-3 py-2.5 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500">
            {(Object.keys(SHOW) as Show[]).map((k) => <option key={k} value={k}>{SHOW[k].label}</option>)}
          </select>
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <EmptyState icon={<Boxes className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
        ) : visible.length === 0 ? (
          <EmptyState icon={<Boxes className="h-12 w-12" />} title="Tidak ada barang yang cocok." />
        ) : (
          <>
            <ul className="lg:hidden space-y-2.5">
              {visible.map((b) => (
                <li key={b.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-gray-400">{b.code}</p>
                    <p className="font-semibold text-gray-900 truncate">{b.name}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      Masuk {formatQty(b.qty_in)} · Keluar {formatQty(b.qty_out)} · <span className={cn(b.reject_stock !== 0 && 'font-medium text-red-600')}>Reject {formatQty(b.reject_stock)}</span>
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-[11px] text-gray-400">Stok bagus</p>
                    <p className="text-lg leading-tight">{good(b)} <span className="text-xs text-gray-500">{b.unit}</span></p>
                    {packText(b.stock, b) && <p className="text-xs text-gray-500">{packText(b.stock, b)}</p>}
                  </div>
                </li>
              ))}
            </ul>

            <div className="hidden lg:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className={adminTheadRow}>
                    <th className={cn(adminTh, 'text-left')}>Kode</th>
                    <th className={cn(adminTh, 'text-left')}>Nama Barang</th>
                    <th className={cn(adminTh, 'text-left')}>Satuan</th>
                    <th className={cn(adminTh, 'text-right')}>Masuk</th>
                    <th className={cn(adminTh, 'text-right')}>Keluar</th>
                    <th className={cn(adminTh, 'text-right')}>Reject</th>
                    <th className={cn(adminTh, 'text-right')}>Stok Bagus</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((b) => (
                    <tr key={b.id} className="border-b border-gray-50 last:border-0">
                      <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{b.code}</td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-gray-900">{b.name}</span>
                        {b.category && <span className="ml-2 text-xs text-gray-400">{b.category}</span>}
                        {!b.is_active && <span className="ml-2 text-xs text-amber-700">Nonaktif</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        {b.unit}
                        {b.pack_unit && b.pack_size && <span className="block text-xs text-gray-400 whitespace-nowrap">1 {b.pack_unit} = {formatQty(b.pack_size)}</span>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-800">{formatQty(b.qty_in)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-800">{formatQty(b.qty_out)}</td>
                      <td className={cn('px-4 py-3 text-right tabular-nums', b.reject_stock !== 0 ? 'font-semibold text-red-600' : 'text-gray-400')}>{formatQty(b.reject_stock)}</td>
                      <td className="px-4 py-3 text-right text-base whitespace-nowrap">
                        {good(b)}
                        {packText(b.stock, b) && <span className="block text-xs text-gray-500">{packText(b.stock, b)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </AdminPage>
    </AdminLayout>
  );
}
