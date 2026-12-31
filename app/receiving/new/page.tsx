'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Save, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import PicShell, { type PicMe } from '@/components/receiving/PicShell';
import { LineEditor, linesPayload, newLine, revokeLinePhotos, validateEditLines, withoutLineErrors, type EditLine, type PickedPhoto } from '@/components/receiving/ReceivingUI';
import WhenFields from '@/components/receiving/WhenFields';
import Button from '@/components/ui/Button';
import type { ReceivingItem } from '@/types';

export default function NewReceivingPage() {
  return <PicShell>{(me) => <ReceivingForm me={me} />}</PicShell>;
}

function ReceivingForm({ me }: { me: PicMe }) {
  const [items, setItems] = useState<ReceivingItem[]>([]);
  const [itemsError, setItemsError] = useState('');
  const [lines, setLines] = useState<EditLine[]>(() => [newLine()]);
  const [note, setNote] = useState('');
  // Empty = use the current time (automatic). Filled = backdate.
  const [recvDate, setRecvDate] = useState('');
  const [recvTime, setRecvTime] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [saved, setSaved] = useState<{ id: string; receipt_code: string } | null>(null);
  // Latest lines, to free photo previews when leaving the page
  const linesRef = useRef(lines);
  useEffect(() => { linesRef.current = lines; }, [lines]);

  useEffect(() => {
    fetch('/api/receiving/items', { cache: 'no-store' })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Gagal memuat master barang.');
        setItems(json.data ?? []);
      })
      .catch((e) => setItemsError(e.message));
    return () => revokeLinePhotos(linesRef.current);
  }, []);

  const resetForm = () => {
    revokeLinePhotos(lines);
    setLines([newLine()]);
    setNote('');
    setRecvDate('');
    setRecvTime('');
    setErrors({});
    setSaved(null);
  };

  const uploadPhoto = async (p: PickedPhoto) => {
    const res = await fetch('/api/receiving/upload-url', { method: 'POST' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Gagal mendapatkan akses upload.');
    const put = await fetch(json.signedUrl, { method: 'PUT', headers: { 'Content-Type': p.file.type || 'image/webp' }, body: p.file });
    if (!put.ok) throw new Error('Foto gagal diunggah. Periksa koneksi lalu coba lagi.');
    return json.path as string;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateEditLines(lines);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return toast.error('Lengkapi nama barang dan jumlahnya.');
    if (recvDate && new Date(`${recvDate}T${recvTime || '00:00'}:00+07:00`).getTime() > Date.now()) {
      return toast.error('Tanggal/jam penerimaan tidak boleh di masa depan.');
    }

    setSaving(true);
    try {
      // Upload each item's photos, keeping them with that item
      const total = lines.reduce((n, l) => n + (l.photos?.length ?? 0), 0);
      const pathsByLine = new Map<string, string[]>();
      let done = 0;
      for (const l of lines) {
        const paths: string[] = [];
        for (const p of l.photos ?? []) {
          setProgress(`Mengunggah foto ${++done}/${total}...`);
          paths.push(await uploadPhoto(p));
        }
        pathsByLine.set(l.key, paths);
      }
      setProgress('Menyimpan...');
      const res = await fetch('/api/receiving', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          received_date: recvDate || undefined,
          received_time: recvDate ? recvTime || '00:00' : undefined,
          note: note.trim(),
          lines: linesPayload(lines, items).map((p, i) => ({ ...p, photo_paths: pathsByLine.get(lines[i].key) ?? [] })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan penerimaan.');
      setSaved(json.data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan penerimaan.');
    } finally {
      setSaving(false);
      setProgress('');
    }
  };

  if (saved) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center">
        <div className="w-16 h-16 rounded-full bg-green-50 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="h-9 w-9 text-green-600" />
        </div>
        <h1 className="text-xl font-bold text-gray-900">Barang Masuk Tersimpan</h1>
        <p className="text-sm text-gray-500 mt-1">Data langsung masuk ke dashboard Warehouse.</p>
        <p className="mt-4 text-xs text-gray-400">Kode transaksi</p>
        <p className="text-2xl font-bold text-primary-700 tracking-wide">{saved.receipt_code}</p>
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Link href={`/receiving/${saved.id}`}><Button fullWidth variant="secondary">Lihat Detail</Button></Link>
          <Button fullWidth onClick={resetForm}>Input Lagi</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="max-w-3xl mx-auto space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-bold text-gray-900">Input Barang Masuk</h1>
        <p className="text-sm text-gray-500 mt-0.5">Catat barang yang tiba di kantor. Bisa beberapa barang dalam satu transaksi.</p>
      </div>

      <WhenFields date={recvDate} time={recvTime} onChange={(d, t) => { setRecvDate(d); setRecvTime(t); }} picName={me.name} disabled={saving} />

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
        <h2 className="text-sm font-bold text-gray-900 mb-3">Barang Masuk<span className="text-red-500 ml-1">*</span></h2>
        {itemsError ? (
          <p className="text-sm text-red-600">{itemsError}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-gray-500 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2.5">
            Master barang masih kosong. Minta Warehouse menambahkan barang terlebih dahulu.
          </p>
        ) : (
          <LineEditor items={items} lines={lines} onChange={(l) => { setLines(l); setErrors(withoutLineErrors); }} errors={errors} disabled={saving} withPhotos onBusyChange={setCompressing} />
        )}
        <p className="mt-3 text-xs text-gray-400">Barang tidak ada di daftar? Hubungi Warehouse untuk menambahkannya ke master barang.</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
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
            placeholder="Contoh: Dikirim oleh ekspedisi JNE, 1 dus penyok"
            className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 resize-y"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2">
        <Button type="button" variant="secondary" onClick={resetForm} disabled={saving}>
          <RotateCcw className="h-4 w-4" /> Reset Form
        </Button>
        <Button type="submit" size="lg" loading={saving} disabled={compressing || items.length === 0}>
          {!saving && <Save className="h-4 w-4" />}
          {saving ? progress || 'Menyimpan...' : 'Simpan Barang Masuk'}
        </Button>
      </div>
    </form>
  );
}
