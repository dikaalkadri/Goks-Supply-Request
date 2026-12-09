'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PackagePlus, PackageOpen } from 'lucide-react';
import PicShell from '@/components/receiving/PicShell';
import ReceivingList from '@/components/receiving/ReceivingList';
import { StatTile } from '@/components/receiving/ReceivingUI';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { formatDateLong } from '@/lib/utils/format';
import { formatQty } from '@/lib/receiving/shared';
import type { Receiving, ReceivingOverview } from '@/types';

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
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Halo, {name}</h1>
          <p className="text-sm text-gray-500 mt-0.5">Penerimaan hari ini · {formatDateLong(new Date().toISOString())}</p>
        </div>
        <Link href="/receiving/new"><Button><PackagePlus className="h-4 w-4" />Input Penerimaan</Button></Link>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <EmptyState icon={<PackageOpen className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
            <StatTile label="Transaksi hari ini" value={summary?.today_transactions ?? 0} />
            <StatTile label="Jenis barang diterima hari ini" value={summary?.today_lines ?? 0} sub="jumlah baris barang" />
            <StatTile label="Total barang diterima hari ini" value={formatQty(summary?.today_qty ?? 0)} sub="gabungan semua satuan" />
          </div>

          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-gray-900">Riwayat Terbaru</h2>
            <Link href="/receiving/history" className="text-sm font-medium text-primary-700 hover:underline">Lihat semua</Link>
          </div>
          {recent.length === 0 ? (
            <EmptyState
              icon={<PackageOpen className="h-12 w-12" />}
              title="Belum ada penerimaan."
              description="Catat barang yang datang di kantor lewat tombol Input Penerimaan."
            />
          ) : (
            <ReceivingList rows={recent} hrefBase="/receiving" />
          )}
        </>
      )}
    </>
  );
}
