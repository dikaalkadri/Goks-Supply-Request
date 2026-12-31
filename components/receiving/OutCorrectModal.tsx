'use client';

import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { LineEditor, linesPayload, validateEditLines, withoutLineErrors, type EditLine } from '@/components/receiving/ReceivingUI';
import { stockErrors } from '@/components/receiving/OutForm';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/States';
import type { ReceivingBalance, ReceivingOut, ReceivingStockItem } from '@/types';

/** Warehouse correction of one outgoing / reject transaction. */
export default function OutCorrectModal({ tx, onClose, onSaved }: { tx: ReceivingOut; onClose: () => void; onSaved: () => void }) {
  const isReject = tx.kind === 'reject';
  const [balances, setBalances] = useState<ReceivingBalance[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [lines, setLines] = useState<EditLine[]>(() =>
    (tx.receiving_out_lines ?? []).map((l) => ({ key: crypto.randomUUID(), item_id: l.item_id, qty: String(Number(l.qty)) }))
  );
  const [target, setTarget] = useState(tx.reject_reason ?? tx.destination ?? '');
  const [note, setNote] = useState(tx.note ?? '');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/admin/receiving/stock', { cache: 'no-store' })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Gagal memuat stok.');
        setBalances(json.data ?? []);
      })
      .catch((e) => setLoadError(e.message));
  }, []);

  // What this transaction already took is available to it again
  const items: ReceivingStockItem[] = useMemo(() => {
    const own = new Map((tx.receiving_out_lines ?? []).map((l) => [`${l.item_id}::${l.unit}`, Number(l.qty)]));
    const used = new Set((tx.receiving_out_lines ?? []).map((l) => l.item_id));
    return (balances ?? [])
      .map((b) => ({
        id: b.id, code: b.code, name: b.name, category: b.category, unit: b.unit, pack_unit: b.pack_unit, pack_size: b.pack_size,
        stock: Math.round(((tx.kind === 'reject_out' ? b.reject_stock : b.stock) + (own.get(`${b.id}::${b.unit}`) ?? 0)) * 100) / 100,
      }))
      .filter((i) => i.stock > 0 || used.has(i.id));
  }, [balances, tx]);

  const submit = async () => {
    const errs = { ...stockErrors(lines, items), ...validateEditLines(lines) };
    if (!target.trim()) errs.target = isReject ? 'Isi alasan reject.' : 'Isi tujuan atau penerima barang.';
    if (reason.trim().length < 3) errs.reason = 'Alasan wajib diisi (minimal 3 karakter).';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/receiving/out/${tx.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'correct',
          reason: reason.trim(),
          note: note.trim(),
          ...(isReject ? { reject_reason: target.trim() } : { destination: target.trim() }),
          lines: linesPayload(lines, items),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan koreksi.');
      toast.success('Koreksi tersimpan. Data awal tetap ada di Log Aktivitas.');
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal menyimpan koreksi.');
    } finally {
      setSaving(false);
    }
  };

  const field = (id: string, label: string, value: string, set: (v: string) => void, opts: { required?: boolean; placeholder?: string; max: number }) => (
    <div>
      <label htmlFor={`corr-${id}`} className="block text-sm font-semibold text-gray-700 mb-1.5">
        {label}{opts.required && <span className="text-red-500 ml-1">*</span>}
      </label>
      <input
        id={`corr-${id}`}
        value={value}
        maxLength={opts.max}
        disabled={saving}
        placeholder={opts.placeholder}
        onChange={(e) => { set(e.target.value); setErrors((x) => ({ ...x, [id]: '' })); }}
        className={`w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 ${errors[id] ? 'border-red-400 bg-red-50' : 'border-gray-200'}`}
      />
      {errors[id] && <p className="mt-1 text-xs text-red-600 font-medium">{errors[id]}</p>}
    </div>
  );

  return (
    <Modal open onClose={() => !saving && onClose()} title={`Koreksi ${tx.out_code}`} size="lg">
      <div className="space-y-4">
        {loadError ? (
          <p className="text-sm text-red-600">{loadError}</p>
        ) : !balances ? (
          <LoadingState />
        ) : (
          <LineEditor items={items} lines={lines} onChange={(l) => { setLines(l); setErrors(withoutLineErrors); }} errors={errors} disabled={saving} />
        )}
        {field('target', isReject ? 'Alasan reject' : 'Tujuan / Penerima', target, setTarget, { required: true, max: 150 })}
        {field('note', 'Catatan', note, setNote, { max: 1000 })}
        {field('reason', 'Alasan koreksi', reason, setReason, { required: true, max: 500, placeholder: 'Contoh: Jumlah seharusnya 10 rim' })}
        <div className="flex gap-2">
          <Button variant="secondary" fullWidth onClick={onClose} disabled={saving}>Kembali</Button>
          <Button fullWidth loading={saving} disabled={!balances} onClick={submit}>Simpan Koreksi</Button>
        </div>
      </div>
    </Modal>
  );
}
