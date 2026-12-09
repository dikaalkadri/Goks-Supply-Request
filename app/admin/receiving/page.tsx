'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PackageOpen } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage from '@/components/admin/AdminPage';
import AdminReceivingTabs from '@/components/receiving/AdminReceivingTabs';
import ReceivingList from '@/components/receiving/ReceivingList';
import { StatTile, DailyChart } from '@/components/receiving/ReceivingUI';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { formatQty } from '@/lib/receiving/shared';
import type { Receiving, ReceivingOverview } from '@/types';

const RANGES = [7, 30, 90];

export default function AdminReceivingOverviewPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<ReceivingOverview | null>(null);
  const [recent, setRecent] = useState<Receiving[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/receiving/overview?days=${days}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat ringkasan.');
      setData(json.data);
      setRecent(json.recent ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat ringkasan.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);

  const rangePicker = (
    <div className="flex gap-1 bg-gray-100 rounded-xl p-1" role="group" aria-label="Rentang grafik">
      {RANGES.map((d) => (
        <button
          key={d}
          type="button"
          onClick={() => setDays(d)}
          aria-pressed={days === d}
          className={cn('px-3 py-1.5 rounded-lg text-sm font-medium', days === d ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-500 hover:text-gray-700')}
        >
          {d} hari
        </button>
      ))}
    </div>
  );

  return (
    <AdminLayout>
      <AdminPage title="Penerimaan Barang Kantor" subtitle="Pantau barang yang diterima PIC di kantor." actions={rangePicker}>
        <AdminReceivingTabs />
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <EmptyState icon={<PackageOpen className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
        ) : data ? (
          <div className={cn('space-y-6', loading && 'opacity-60 transition-opacity')}>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatTile label="Transaksi hari ini" value={data.today_transactions} />
              <StatTile label="Barang diterima hari ini" value={formatQty(data.today_qty)} sub={`${data.today_lines} baris barang`} />
              <StatTile label={`Transaksi ${days} hari`} value={data.total_transactions} />
              <StatTile label={`Barang diterima ${days} hari`} value={formatQty(data.total_qty)} sub={`${data.total_lines} baris barang`} />
            </div>

            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
              <h2 className="text-sm font-bold text-gray-900">Transaksi penerimaan per hari</h2>
              <p className="text-xs text-gray-400 mb-4">{days} hari terakhir · transaksi yang dibatalkan tidak dihitung</p>
              <DailyChart data={data.daily} />
            </section>

            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-gray-900">Aktivitas Terbaru</h2>
                <Link href="/admin/receiving/history" className="text-sm font-medium text-primary-700 hover:underline">Lihat semua</Link>
              </div>
              {recent.length === 0 ? (
                <EmptyState icon={<PackageOpen className="h-12 w-12" />} title="Belum ada penerimaan." />
              ) : (
                <ReceivingList rows={recent} hrefBase="/admin/receiving" showPic />
              )}
            </section>
          </div>
        ) : null}
      </AdminPage>
    </AdminLayout>
  );
}
