'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PackagePlus, PackageMinus, PackageX, PackageOpen } from 'lucide-react';
import PicShell from '@/components/receiving/PicShell';
import ReceivingList from '@/components/receiving/ReceivingList';
import { StatTile } from '@/components/receiving/ReceivingUI';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { formatDateLong } from '@/lib/utils/format';
import { formatQty } from '@/lib/receiving/shared';
import type { Receiving, ReceivingOverview } from '@/types';

const ACTIONS = [
  { href: '/receiving/new', label: 'Input Barang Masuk', icon: PackagePlus, tone: 'bg-green-50 text-green-700' },
  { href: '/receiving/out/new', label: 'Input Barang Keluar', icon: PackageMinus, tone: 'bg-primary-50 text-primary-700' },
  { href: '/receiving/reject/new', label: 'Input Barang Reject', icon: PackageX, tone: 'bg-red-50 text-red-600' },
];

export default function PicDashboardPage() {
  return <PicShell>{(me) => <Dashboard name={me.name} />}</PicShell>;
}

function Dashboard({ name }: { name: string }) {
  const [summary, setSummary] = useState<ReceivingOverview | null>(null);
  const [recent, setRecent] = useState<Receiving[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/receiving?summary=1&limit=8', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat data.');
      setSummary(json.summary);
      setRecent(json.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl font-bold text-gray-900">Halo, {name}</h1>
        <p className="text-sm text-gray-500 mt-0.5">{formatDateLong(new Date().toISOString())}</p>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-6">
        {ACTIONS.map(({ href, label, icon: Icon, tone }) => (
          <Link
            key={href}
            href={href}
            className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 bg-white rounded-2xl border border-gray-100 shadow-sm p-3 sm:p-4 text-center sm:text-left hover:border-primary-200 hover:shadow-md transition-all"
          >
            <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${tone}`}><Icon className="h-5 w-5" /></span>
            <span className="text-xs sm:text-sm font-semibold text-gray-900">{label}</span>
          </Link>
        ))}
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <EmptyState icon={<PackageOpen className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
      ) : (
        <>
          <h2 className="text-sm font-bold text-gray-900 mb-3">Barang Masuk Hari Ini</h2>
          <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-6">
            <StatTile label="Transaksi" value={summary?.today_transactions ?? 0} />
            <StatTile label="Baris barang" value={summary?.today_lines ?? 0} />
            <StatTile label="Total jumlah" value={formatQty(summary?.today_qty ?? 0)} />
          </div>

          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-gray-900">Barang Masuk Terbaru</h2>
            <Link href="/receiving/history" className="text-sm font-medium text-primary-700 hover:underline">Lihat semua</Link>
          </div>
          {recent.length === 0 ? (
            <EmptyState
              icon={<PackageOpen className="h-12 w-12" />}
              title="Belum ada barang masuk."
              description="Catat barang yang datang di kantor lewat tombol Input Barang Masuk."
            />
          ) : (
            <ReceivingList rows={recent} hrefBase="/receiving" />
          )}
        </>
      )}
    </>
  );
}
