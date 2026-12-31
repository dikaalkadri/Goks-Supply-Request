'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ScrollText, FilePlus2, History, Ban, Pencil, Power, Trash2 } from 'lucide-react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage from '@/components/admin/AdminPage';
import AdminReceivingTabs from '@/components/receiving/AdminReceivingTabs';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';
import { AUDIT_ACTION_LABEL, ROLE_SHORT_LABEL, formatQty, packText } from '@/lib/receiving/shared';
import type { ReceivingAuditLog, ReceivingSnapshot } from '@/types';

const LIMIT = 30;
type Entity = '' | 'receiving' | 'item';

const ICONS: Record<string, typeof FilePlus2> = {
  created: FilePlus2, corrected: History, voided: Ban, updated: Pencil, activated: Power, deactivated: Power, deleted: Trash2,
};
const OUT_LABEL: Record<string, string> = { out: 'Barang keluar', reject: 'Barang reject', reject_out: 'Reject keluar' };
const outLabel = (log: ReceivingAuditLog) => OUT_LABEL[((log.after ?? log.before) as { kind?: string } | null)?.kind ?? 'out'];
const FIELD_LABEL: Record<string, string> = { code: 'Kode', name: 'Nama', category: 'Kategori', unit: 'Satuan', pack_unit: 'Satuan besar', pack_size: 'Isi satuan besar', is_active: 'Status', unit_accurate: 'Satuan di Accurate (belum dipakai)' };

const fieldValue = (k: string, v: unknown) =>
  k === 'is_active' ? (v ? 'Aktif' : 'Nonaktif') : v === null || v === undefined || v === '' ? '-' : String(v);

const snapText = (s: ReceivingSnapshot) => s.lines.map((l) => `${l.item_name} ${formatQty(l.qty)} ${l.unit}${packText(l.qty, l) && ` (${packText(l.qty, l)})`}`).join(', ');

function Detail({ log }: { log: ReceivingAuditLog }) {
  if (log.entity === 'item' && log.action === 'updated' && log.before && log.after) {
    const before = log.before as Record<string, unknown>;
    const after = log.after as Record<string, unknown>;
    return (
      <ul className="mt-1 text-xs text-gray-600 space-y-0.5">
        {Object.keys(after).map((k) => (
          <li key={k}>
            {FIELD_LABEL[k] ?? k}: <span className="line-through text-gray-400">{fieldValue(k, before[k])}</span> → <b>{fieldValue(k, after[k])}</b>
          </li>
        ))}
      </ul>
    );
  }
  if (log.entity === 'out') {
    // Outgoing goods have no admin detail page, so list the items here
    type OutSnapshot = ReceivingSnapshot & { destination?: string; reject_reason?: string };
    const line = (s: OutSnapshot) => <>{snapText(s)}{s.destination && <> → <b>{s.destination}</b></>}{s.reject_reason && <> · {s.reject_reason}</>}</>;
    if (log.action === 'corrected' && log.before && log.after) {
      return (
        <div className="mt-1 text-xs text-gray-600 space-y-0.5">
          <p><span className="text-gray-400">Sebelum:</span> {line(log.before as OutSnapshot)}</p>
          <p><span className="text-gray-400">Sesudah:</span> {line(log.after as OutSnapshot)}</p>
        </div>
      );
    }
    const snap = (log.after ?? log.before) as OutSnapshot | null;
    return snap && <p className="mt-1 text-xs text-gray-600">{line(snap)}</p>;
  }
  if (log.entity === 'receiving' && log.action === 'corrected' && log.before && log.after) {
    return (
      <div className="mt-1 text-xs text-gray-600 space-y-0.5">
        <p><span className="text-gray-400">Sebelum:</span> {snapText(log.before as ReceivingSnapshot)}</p>
        <p><span className="text-gray-400">Sesudah:</span> {snapText(log.after as ReceivingSnapshot)}</p>
      </div>
    );
  }
  return null;
}

export default function ReceivingActivityPage() {
  const [logs, setLogs] = useState<ReceivingAuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState<Entity>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const p = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (entity) p.set('entity', entity);
      const res = await fetch(`/api/admin/receiving/audit?${p}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat log aktivitas.');
      setLogs(json.data ?? []);
      setTotal(json.total ?? 0);
    } catch (e) {
      setLogs([]);
      setError(e instanceof Error ? e.message : 'Gagal memuat log aktivitas.');
    } finally {
      setLoading(false);
    }
  }, [page, entity]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.ceil(total / LIMIT);

  return (
    <AdminLayout>
      <AdminPage title="Penerimaan Barang Kantor" subtitle="Semua perubahan tercatat: siapa, kapan, dan alasannya.">
        <AdminReceivingTabs />

        <div className="flex gap-1 bg-gray-100 rounded-xl p-1 w-fit mb-4">
          {([['', 'Semua'], ['receiving', 'Transaksi'], ['item', 'Master Barang']] as [Entity, string][]).map(([k, label]) => (
            <button
              key={k || 'all'}
              type="button"
              onClick={() => { setEntity(k); setPage(1); }}
              className={cn('px-3 py-1.5 rounded-lg text-sm font-medium', entity === k ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-500 hover:text-gray-700')}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <EmptyState icon={<ScrollText className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
        ) : logs.length === 0 ? (
          <EmptyState icon={<ScrollText className="h-12 w-12" />} title="Belum ada aktivitas." />
        ) : (
          <>
            <ul className="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-50">
              {logs.map((log) => {
                const Icon = ICONS[log.action] ?? History;
                const label = log.entity === 'receiving' && log.action !== 'deleted'
                  ? <Link href={`/admin/receiving/${log.entity_id}`} className="font-semibold text-primary-700 hover:underline">{log.entity_label}</Link>
                  : <span className="font-semibold text-gray-900">{log.entity_label}</span>;
                return (
                  <li key={log.id} className="flex gap-3 px-4 py-3">
                    <span className={cn(
                      'mt-0.5 w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0',
                      log.action === 'voided' || log.action === 'deleted' ? 'bg-red-50 text-red-600' : 'bg-primary-50 text-primary-600'
                    )}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-gray-800">
                        <span className="text-gray-500">{log.entity === 'item' ? 'Barang' : log.entity === 'out' ? outLabel(log) : 'Transaksi'}</span> {label}{' '}
                        <span className="font-medium">{(AUDIT_ACTION_LABEL[log.action] ?? log.action).toLowerCase()}</span> oleh {log.actor_name}{' '}
                        <span className="text-gray-400">({ROLE_SHORT_LABEL[log.actor_role] ?? log.actor_role})</span>
                      </p>
                      <p className="text-xs text-gray-400">{formatDateTime(log.created_at)}</p>
                      {log.reason && <p className="mt-1 text-xs text-gray-700 bg-gray-50 rounded-lg px-2.5 py-1.5 w-fit max-w-full">Alasan: {log.reason}</p>}
                      <Detail log={log} />
                    </div>
                  </li>
                );
              })}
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
      </AdminPage>
    </AdminLayout>
  );
}
