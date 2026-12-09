'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, X, Loader2, CheckCircle2, Save, RotateCcw, CalendarDays, Clock, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import PicShell, { type PicMe } from '@/components/receiving/PicShell';
import { LineEditor, newLine, validateEditLines, type EditLine } from '@/components/receiving/ReceivingUI';
import Button from '@/components/ui/Button';
import { compressReceipt, validateImageFile } from '@/lib/utils/image-compress';
import { RECEIVING_MAX_PHOTOS } from '@/lib/receiving/shared';
import type { ReceivingItem } from '@/types';

interface PickedPhoto { key: string; file: File; preview: string }

export default function NewReceivingPage() {
  return <PicShell>{(me) => <ReceivingForm me={me} />}</PicShell>;
}

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function ReceivingForm({ me }: { me: PicMe }) {
  const now = useClock();
  const [items, setItems] = useState<ReceivingItem[]>([]);
  const [itemsError, setItemsError] = useState('');
  const [lines, setLines] = useState<EditLine[]>(() => [newLine()]);
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState('');
  const [saved, setSaved] = useState<{ id: string; receipt_code: string } | null>(null);
  const photosRef = useRef(photos);
  useEffect(() => { photosRef.current = photos; }, [photos]);

  useEffect(() => {
    fetch('/api/receiving/items', { cache: 'no-store' })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Gagal memuat master barang.');
        setItems(json.data ?? []);
      })
      .catch((e) => setItemsError(e.message));
    return () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview));
  }, []);

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = RECEIVING_MAX_PHOTOS - photos.length;
    if (room <= 0) return toast.error(`Maksimal ${RECEIVING_MAX_PHOTOS} foto.`);
    setCompressing(true);
    try {
      const added: PickedPhoto[] = [];
      for (const file of Array.from(files).slice(0, room)) {
        const err = validateImageFile(file);
        if (err) { toast.error(err); continue; }
        const compressed = await compressReceipt(file).catch(() => file);
        added.push({ key: crypto.randomUUID(), file: compressed, preview: URL.createObjectURL(compressed) });
      }
      setPhotos((p) => [...p, ...added]);
    } finally {
      setCompressing(false);
    }
  };

  const removePhoto = (key: string) => setPhotos((list) => {
    const t = list.find((p) => p.key === key);
    if (t) URL.revokeObjectURL(t.preview);
    return list.filter((p) => p.key !== key);
  });

  const resetForm = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.preview));
    setPhotos([]);
    setLines([newLine()]);
    setNote('');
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

    setSaving(true);
    try {
      const paths: string[] = [];
      for (let i = 0; i < photos.length; i++) {
        setProgress(`Mengunggah foto ${i + 1}/${photos.length}...`);
        paths.push(await uploadPhoto(photos[i]));
      }
      setProgress('Menyimpan...');
      const res = await fetch('/api/receiving', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: note.trim(), photo_paths: paths, lines: lines.map((l) => ({ item_id: l.item_id, qty: Number(l.qty) })) }),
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
        <h1 className="text-xl font-bold text-gray-900">Penerimaan Tersimpan</h1>
        <p className="text-sm text-gray-500 mt-1">Data langsung masuk ke dashboard Warehouse.</p>
        <p className="mt-4 text-xs text-gray-400">Kode transaksi</p>
        <p className="text-2xl font-bold text-primary-700 tracking-wide">{saved.receipt_code}</p>
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Link href={`/receiving/${saved.id}`}><Button fullWidth variant="secondary">Lihat Detail</Button></Link>
          <Button fullWidth onClick={resetForm}>Input Penerimaan Lagi</Button>
        </div>
      </div>
    );
  }

  const dateStr = now?.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) ?? '…';
  const timeStr = now?.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }) ?? '…';

  return (
    <form onSubmit={submit} className="max-w-3xl mx-auto space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-bold text-gray-900">Input Penerimaan Barang</h1>
        <p className="text-sm text-gray-500 mt-0.5">Catat barang yang tiba di kantor. Bisa beberapa barang dalam satu transaksi.</p>
      </div>

      {/* Automatic fields */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {[
          { icon: CalendarDays, label: 'Tanggal', value: dateStr },
          { icon: Clock, label: 'Jam', value: `${timeStr} WIB` },
          { icon: UserRound, label: 'Nama PIC', value: me.name },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex items-center gap-2.5 bg-white rounded-xl border border-gray-100 px-3 py-2.5">
            <Icon className="h-4 w-4 text-primary-600 flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] text-gray-400">{label} <span className="text-gray-300">(otomatis)</span></p>
              <p className="text-sm font-semibold text-gray-900 truncate">{value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
        <h2 className="text-sm font-bold text-gray-900 mb-3">Barang Diterima<span className="text-red-500 ml-1">*</span></h2>
        {itemsError ? (
          <p className="text-sm text-red-600">{itemsError}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-gray-500 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2.5">
            Master barang masih kosong. Minta Warehouse menambahkan barang terlebih dahulu.
          </p>
        ) : (
          <LineEditor items={items} lines={lines} onChange={setLines} errors={errors} disabled={saving} />
        )}
        <p className="mt-3 text-xs text-gray-400">Barang tidak ada di daftar? Hubungi Warehouse untuk menambahkannya ke master barang.</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 space-y-4">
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
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-1.5">
            Foto Barang / Bukti <span className="font-normal text-gray-400">(opsional, {photos.length}/{RECEIVING_MAX_PHOTOS})</span>
          </p>
          <div className="flex gap-2 flex-wrap">
            {photos.map((p, i) => (
              <div key={p.key} className="relative w-24 h-24 rounded-xl overflow-hidden border border-gray-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.preview} alt={`Foto ${i + 1}`} className="w-full h-full object-cover" />
                <button type="button" disabled={saving} onClick={() => removePhoto(p.key)} className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white" aria-label={`Hapus foto ${i + 1}`}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {photos.length < RECEIVING_MAX_PHOTOS && (
              <label className={`w-24 h-24 rounded-xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-primary-400 hover:bg-primary-50 ${compressing || saving ? 'opacity-60 pointer-events-none' : ''}`}>
                <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
                {compressing ? <Loader2 className="h-6 w-6 text-primary-500 animate-spin" /> : <Camera className="h-6 w-6 text-primary-600" />}
                <span className="text-[11px] text-gray-500 font-medium">{compressing ? 'Memproses' : 'Tambah Foto'}</span>
              </label>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-2">
        <Button type="button" variant="secondary" onClick={resetForm} disabled={saving}>
          <RotateCcw className="h-4 w-4" /> Reset Form
        </Button>
        <Button type="submit" size="lg" loading={saving} disabled={compressing || items.length === 0}>
          {!saving && <Save className="h-4 w-4" />}
          {saving ? progress || 'Menyimpan...' : 'Simpan Penerimaan'}
        </Button>
      </div>
    </form>
  );
}
