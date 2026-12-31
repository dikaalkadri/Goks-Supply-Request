'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Save, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import { type PicMe } from '@/components/receiving/PicShell';
import { LineEditor, lineQty, linesPayload, newLine, validateEditLines, withoutLineErrors, type EditLine } from '@/components/receiving/ReceivingUI';
import WhenFields from '@/components/receiving/WhenFields';
import Button from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/States';
import { cn } from '@/lib/utils/cn';
import { formatQty } from '@/lib/receiving/shared';
import type { ReceivingStockItem } from '@/types';

type Source = 'good' | 'reject';

const TEXT = {
  out: {
    title: 'Input Barang Keluar',
    intro: 'Catat barang yang diambil atau dikirim dari kantor.',
    lines: 'Barang Keluar',
    what: 'barang keluar',
    listHref: '/receiving/out',
    target: 'Tujuan / Penerima',
    targetPlaceholder: 'Contoh: Outlet Taplau, atau nama yang mengambil',
    targetError: 'Isi tujuan atau penerima barang.',
  },
  reject: {
    title: 'Input Barang Reject',
    intro: 'Catat barang rusak atau tidak layak. Barangnya tetap di kantor, hanya dipisahkan dari stok bagus.',
    lines: 'Barang Reject',
    what: 'barang reject',
    listHref: '/receiving/reject',
    target: 'Alasan Reject',
    targetPlaceholder: 'Contoh: Kemasan bocor, kedaluwarsa, salah kirim',
    targetError: 'Isi alasan reject.',
  },
};

/** Quantity errors for items asked for more than their stock (same item on several lines is added up). */
export function stockErrors(lines: EditLine[], items: ReceivingStockItem[]): Record<string, string> {
  const byId = new Map(items.map((i) => [i.id, i]));
  const total = new Map<string, number>();
  lines.forEach((l) => total.set(l.item_id, Math.round(((total.get(l.item_id) ?? 0) + lineQty(l, byId.get(l.item_id))) * 100) / 100));
  const e: Record<string, string> = {};
  for (const l of lines) {
    const item = byId.get(l.item_id);
    if (item && total.get(l.item_id)! > item.stock) e[`${l.key}.qty`] = `Melebihi sisa stok (${formatQty(item.stock)} ${item.unit}).`;
  }
  return e;
}

/** Form for goods that leave the office (good or reject stock) or become reject. */
export default function OutForm({ me, view, initialSource = 'good' }: { me: PicMe; view: 'out' | 'reject'; initialSource?: Source }) {
  const t = TEXT[view];
  const [source, setSource] = useState<Source>(initialSource);
  const [reload, setReload] = useState(0);
  const [items, setItems] = useState<ReceivingStockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [itemsError, setItemsError] = useState('');
  const [lines, setLines] = useState<EditLine[]>(() => [newLine()]);
  // Destination, or the reject reason
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  // Empty = use the current time (automatic). Filled = backdate.
  const [outDate, setOutDate] = useState('');
  const [outTime, setOutTime] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ id: string; out_code: string } | null>(null);

  useEffect(() => {
    let stale = false; // the source was switched before this response arrived
    fetch(`/api/receiving/out/items?source=${source}`, { cache: 'no-store' })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Gagal memuat sisa stok.');
        if (stale) return;
        setItems(json.data ?? []);
        setItemsError('');
      })
      .catch((e) => { if (!stale) setItemsError(e.message); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [source, reload]);

  const switchSource = (s: Source) => {
    if (s === source) return;
    setSource(s);
    setItems([]);
    setLines([newLine()]);
    setErrors({});
    setLoading(true);
  };

  const resetForm = () => {
    setLines([newLine()]);
    setTarget('');
    setNote('');
    setOutDate('');
    setOutTime('');
    setErrors({});
    setSaved(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = { ...stockErrors(lines, items), ...validateEditLines(lines) };
    if (!target.trim()) errs.target = t.targetError;
    setErrors(errs);
    if (Object.keys(errs).length > 0) return toast.error('Periksa lagi isian yang ditandai merah.');
    if (outDate && new Date(`${outDate}T${outTime || '00:00'}:00+07:00`).getTime() > Date.now()) {
      return toast.error(`Tanggal/jam ${t.what} tidak boleh di masa depan.`);
    }

    setSaving(true);
    try {
      const res = await fetch('/api/receiving/out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          out_date: outDate || undefined,
          out_time: outDate ? outTime || '00:00' : undefined,
          ...(view === 'reject'
            ? { kind: 'reject', reject_reason: target.trim() }
            : { kind: source === 'reject' ? 'reject_out' : 'out', destination: target.trim() }),
          note: note.trim(),
          lines: linesPayload(lines, items),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Gagal menyimpan ${t.what}.`);
      setSaved(json.data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Gagal menyimpan ${t.what}.`);
    } finally {
      // Stock changed (or was already different from what is on screen)
      setReload((n) => n + 1);
      setSaving(false);
    }
  };

  if (saved) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center">
        <div className="w-16 h-16 rounded-full bg-green-50 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="h-9 w-9 text-green-600" />
        </div>
        <h1 className="text-xl font-bold text-gray-900">{t.lines} Tersimpan</h1>
        <p className="text-sm text-gray-500 mt-1">
          {view === 'reject' ? 'Barang dipindahkan ke stok reject dan tetap di kantor.' : `Stok ${source === 'reject' ? 'reject' : 'bagus'} sudah dikurangi.`}
        </p>
        <p className="mt-4 text-xs text-gray-400">Kode transaksi</p>
        <p className="text-2xl font-bold text-primary-700 tracking-wide">{saved.out_code}</p>
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Link href={t.listHref}><Button fullWidth variant="secondary">Lihat Daftar</Button></Link>
          <Button fullWidth onClick={resetForm}>Input Lagi</Button>
        </div>
      </div>
    );
  }

  const inputCls = 'w-full px-4 py-3 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';

  return (
    <form onSubmit={submit} className="max-w-3xl mx-auto space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-bold text-gray-900">{t.title}</h1>
        <p className="text-sm text-gray-500 mt-0.5">{t.intro}</p>
      </div>

      <WhenFields date={outDate} time={outTime} onChange={(d, t) => { setOutDate(d); setOutTime(t); }} picName={me.name} disabled={saving} />

      {view === 'out' && (
        <div role="group" aria-label="Ambil dari stok" className="grid grid-cols-2 gap-1 bg-gray-100 rounded-xl p-1">
          {([['good', 'Stok Bagus'], ['reject', 'Stok Reject']] as [Source, string][]).map(([k, label]) => (
            <button
              key={k}
              type="button"
              disabled={saving}
              aria-pressed={source === k}
              onClick={() => switchSource(k)}
              className={cn(
                'py-2 rounded-lg text-sm font-semibold transition-colors',
                source === k ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
        <h2 className="text-sm font-bold text-gray-900 mb-3">{t.lines}<span className="text-red-500 ml-1">*</span></h2>
        {loading ? (
          <LoadingState />
        ) : itemsError ? (
          <p className="text-sm text-red-600">{itemsError}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-gray-500 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2.5">
            {source === 'reject'
              ? 'Tidak ada barang reject di kantor.'
              : 'Belum ada barang dengan sisa stok. Catat dulu barang yang datang lewat menu Masuk.'}
          </p>
        ) : (
          <LineEditor items={items} lines={lines} onChange={(l) => { setLines(l); setErrors(withoutLineErrors); }} errors={errors} disabled={saving} />
        )}
        <p className="mt-3 text-xs text-gray-400">Hanya barang yang masih ada di stok {source === 'reject' ? 'reject' : 'bagus'} yang muncul di daftar.</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 space-y-4">
        <div>
          <label htmlFor="target" className="block text-sm font-semibold text-gray-700 mb-1.5">
            {t.target}<span className="text-red-500 ml-1">*</span>
          </label>
          <input
            id="target"
            value={target}
            maxLength={150}
            disabled={saving}
            onChange={(e) => { setTarget(e.target.value); setErrors((x) => ({ ...x, target: '' })); }}
            placeholder={t.targetPlaceholder}
            className={`${inputCls} ${errors.target ? 'border-red-400 bg-red-50' : 'border-gray-200'}`}
          />
          {errors.target && <p className="mt-1 text-xs text-red-600 font-medium">{errors.target}</p>}
        </div>
        <div>
          <label htmlFor="note" className="block text-sm font-semibold text-gray-700 mb-1.5">
            Catatan <span className="font-normal text-gray-400">(opsional)</span>
          </label>
          <textarea
            id="note"
            rows={3}
            maxLength={1000}
            value={note}
            disabled={saving}
            onChange={(e) => setNote(e.target.value)}
            className={`${inputCls} border-gray-200 resize-y`}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2">
        <Button type="button" variant="secondary" onClick={resetForm} disabled={saving}>
          <RotateCcw className="h-4 w-4" /> Reset Form
        </Button>
        <Button type="submit" size="lg" loading={saving} disabled={items.length === 0}>
          {!saving && <Save className="h-4 w-4" />}
          {saving ? 'Menyimpan...' : `Simpan ${t.lines}`}
        </Button>
      </div>
    </form>
  );
}
