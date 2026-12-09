'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, PackageOpen } from 'lucide-react';
import { ReceivingDetailView } from '@/components/receiving/ReceivingUI';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import type { Receiving } from '@/types';

/** Fetches one transaction from `apiUrl` and shows it with correction/void. */
export default function ReceivingDetailLoader({
  apiUrl,
  itemsUrl,
  backHref,
  backLabel,
  editHint,
}: {
  apiUrl: string;
  itemsUrl: string;
  backHref: string;
  backLabel: string;
  editHint?: string;
}) {
  const [data, setData] = useState<Receiving | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(apiUrl, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Transaksi tidak ditemukan.');
      setData(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat transaksi.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-3xl">
      <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-primary-700 mb-3">
        <ArrowLeft className="h-4 w-4" /> {backLabel}
      </Link>
      {loading ? (
        <LoadingState />
      ) : error || !data ? (
        <EmptyState icon={<PackageOpen className="h-12 w-12" />} title={error || 'Transaksi tidak ditemukan.'} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
      ) : (
        <ReceivingDetailView receiving={data} apiUrl={apiUrl} itemsUrl={itemsUrl} onUpdated={setData} editHint={editHint} />
      )}
    </div>
  );
}
