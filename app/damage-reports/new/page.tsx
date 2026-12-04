'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Camera, X, CheckCircle2, Send, Loader2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import OutletShell from '@/components/damage/OutletShell';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import SearchableSelect from '@/components/ui/SearchableSelect';
import { compressConditionPhoto, validateImageFile } from '@/lib/utils/image-compress';
import { DAMAGE_MAX_PHOTOS } from '@/lib/damage-reports/shared';
import NotifyPrompt from '@/components/pwa/NotifyPrompt';
import { syncPushSubscription } from '@/lib/push/client';
import type { Item } from '@/types';

const REPORTER_KEY = 'damage_reporter_name';

interface PickedPhoto {
  key: string;
  file: File;      // already compressed
  preview: string; // object URL
}

type Errors = Partial<Record<'reporter' | 'item' | 'qty' | 'description' | 'photos', string>>;

export default function NewDamageReportPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [reporter, setReporter] = useState('');
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [created, setCreated] = useState<{ id: string; report_code: string } | null>(null);
  const photosRef = useRef(photos);
  useEffect(() => { photosRef.current = photos; }, [photos]);

  useEffect(() => {
    fetch('/api/items').then((r) => r.json()).then((d) => setItems(d.data ?? [])).catch(() => setItems([]));
    try { setReporter(localStorage.getItem(REPORTER_KEY) ?? ''); } catch { /* ignore */ }
    // Free preview URLs on unmount
    return () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview));
  }, []);

  const selectedItem = items.find((i) => i.id === itemId);

  const addPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const room = DAMAGE_MAX_PHOTOS - photos.length;
    if (room <= 0) {
      toast.error(`Maksimal ${DAMAGE_MAX_PHOTOS} foto.`);
      return;
    }
    setCompressing(true);
    try {
      const added: PickedPhoto[] = [];
      for (const file of Array.from(files).slice(0, room)) {
        const err = validateImageFile(file);
        if (err) { toast.error(err); continue; }
        // Fall back to the original if WebP encoding fails on older devices
        const compressed = await compressConditionPhoto(file).catch(() => file);
        added.push({ key: crypto.randomUUID(), file: compressed, preview: URL.createObjectURL(compressed) });
      }
      if (added.length > 0) {
        setPhotos((p) => [...p, ...added]);
        setErrors((e) => ({ ...e, photos: undefined }));
      }
    } finally {
      setCompressing(false);
    }
  };

  const removePhoto = (key: string) => {
    setPhotos((list) => {
      const target = list.find((p) => p.key === key);
      if (target) URL.revokeObjectURL(target.preview);
      return list.filter((p) => p.key !== key);
    });
  };

  const validate = (): boolean => {
    const e: Errors = {};
    if (!reporter.trim()) e.reporter = 'Nama pelapor wajib diisi.';
    if (!itemId) e.item = 'Pilih barang dari master barang.';
    if (!qty || Number(qty) <= 0) e.qty = 'Jumlah harus lebih dari 0.';
    if (!description.trim()) e.description = 'Keterangan / kronologi wajib diisi.';
    if (photos.length === 0) e.photos = 'Lampirkan minimal satu foto bukti.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const uploadPhoto = async (photo: PickedPhoto): Promise<string> => {
    const res = await fetch('/api/damage-reports/upload-url', { method: 'POST' });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || 'Gagal mendapatkan akses upload.');
    const put = await fetch(json.signedUrl, {
      method: 'PUT',
      headers: { 'Content-Type': photo.file.type || 'image/webp' },
      body: photo.file,
    });
    if (!put.ok) throw new Error('Foto gagal diunggah. Periksa koneksi lalu coba lagi.');
    return json.path as string;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      toast.error('Lengkapi data laporan terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    try {
      const paths: string[] = [];
      for (let i = 0; i < photos.length; i++) {
        setProgress(`Mengunggah foto ${i + 1}/${photos.length}...`);
        paths.push(await uploadPhoto(photos[i]));
      }
      setProgress('Mengirim laporan...');
      const res = await fetch('/api/damage-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reporter_name: reporter.trim(),
          item_id: itemId,
          qty: Number(qty),
          description: description.trim(),
          photo_paths: paths,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal mengirim laporan.');

      try { localStorage.setItem(REPORTER_KEY, reporter.trim()); } catch { /* ignore */ }
      // Make sure this device's push subscription is linked to the outlet
      syncPushSubscription();
      setCreated(json.data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Terjadi kesalahan. Silakan coba lagi.');
    } finally {
      setSubmitting(false);
      setProgress('');
    }
  };

  const resetForm = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.preview));
    setPhotos([]);
    setItemId('');
    setQty('');
    setDescription('');
    setErrors({});
    setCreated(null);
  };

  return (
    <OutletShell onCurrentMenuClick={resetForm}>
      {(session) => created ? (
        <div className="max-w-lg mx-auto bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center">
          <div className="w-16 h-16 rounded-full bg-green-50 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="h-9 w-9 text-green-600" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">Laporan Terkirim</h1>
          <p className="text-sm text-gray-500 mt-1">Laporan kerusakan sudah diterima admin dan menunggu pemeriksaan.</p>
          <p className="mt-4 text-xs text-gray-400">Nomor laporan</p>
          <p className="text-2xl font-bold text-primary-700 tracking-wide mb-5">{created.report_code}</p>
          <NotifyPrompt noun="laporan" />
          <div className=" grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Link href={`/damage-reports/${created.id}`}><Button fullWidth>Lihat Detail</Button></Link>
            <Button variant="secondary" fullWidth onClick={resetForm}>Buat Laporan Lain</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="max-w-2xl mx-auto space-y-4" noValidate>
          <div>
            <h1 className="text-xl font-bold text-gray-900">Laporan Kerusakan Barang</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Laporkan barang rusak di <span className="font-medium text-primary-700">{session.outlet_name}</span> beserta foto bukti.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5 space-y-4">
            <Input
              label="Nama Pelapor"
              required
              placeholder="Nama crew yang melapor"
              value={reporter}
              maxLength={100}
              onChange={(e) => { setReporter(e.target.value); setErrors((x) => ({ ...x, reporter: undefined })); }}
              error={errors.reporter}
            />

            <SearchableSelect
              label="Nama Barang"
              required
              placeholder="Pilih barang dari master barang"
              options={items.map((i) => ({ value: i.id, label: i.name, sub: [i.unit, i.category].filter(Boolean).join(' · ') }))}
              value={itemId}
              onChange={(v) => { setItemId(v); setErrors((x) => ({ ...x, item: undefined })); }}
              error={errors.item}
            />

            <div>
              <label htmlFor="qty" className="block text-sm font-semibold text-gray-700 mb-1.5">
                Jumlah Rusak<span className="text-red-500 ml-1">*</span>
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  id="qty"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  placeholder="0"
                  value={qty}
                  onChange={(e) => { setQty(e.target.value); setErrors((x) => ({ ...x, qty: undefined })); }}
                  className={`flex-1 min-w-0 px-4 py-3 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent ${errors.qty ? 'border-red-400 bg-red-50' : 'border-gray-200'}`}
                />
                <span className="px-4 py-3 rounded-xl bg-gray-50 border border-gray-200 text-sm text-gray-600 min-w-[5rem] text-center">
                  {selectedItem?.unit ?? 'satuan'}
                </span>
              </div>
              {errors.qty && <p className="mt-1.5 text-xs text-red-600 font-medium">{errors.qty}</p>}
            </div>

            <div>
              <label htmlFor="description" className="block text-sm font-semibold text-gray-700 mb-1.5">
                Keterangan / Kronologi<span className="text-red-500 ml-1">*</span>
              </label>
              <textarea
                id="description"
                rows={4}
                maxLength={2000}
                placeholder="Contoh: Saat barang datang, 2 botol pecah di dalam kardus."
                value={description}
                onChange={(e) => { setDescription(e.target.value); setErrors((x) => ({ ...x, description: undefined })); }}
                className={`w-full px-4 py-3 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-y ${errors.description ? 'border-red-400 bg-red-50' : 'border-gray-200'}`}
              />
              {errors.description && <p className="mt-1.5 text-xs text-red-600 font-medium">{errors.description}</p>}
            </div>

            <div>
              <p className="block text-sm font-semibold text-gray-700 mb-1.5">
                Foto Bukti<span className="text-red-500 ml-1">*</span>
                <span className="font-normal text-gray-400 ml-1">({photos.length}/{DAMAGE_MAX_PHOTOS})</span>
              </p>
              <div className="flex gap-2 flex-wrap">
                {photos.map((p, i) => (
                  <div key={p.key} className="relative w-24 h-24 rounded-xl overflow-hidden border border-gray-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.preview} alt={`Foto ${i + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removePhoto(p.key)}
                      disabled={submitting}
                      className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white hover:bg-black/80"
                      aria-label={`Hapus foto ${i + 1}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {photos.length < DAMAGE_MAX_PHOTOS && (
                  <label
                    className={`w-24 h-24 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                      errors.photos ? 'border-red-300 bg-red-50' : 'border-gray-200 hover:border-primary-400 hover:bg-primary-50'
                    } ${compressing || submitting ? 'opacity-60 pointer-events-none' : ''}`}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }}
                    />
                    {compressing ? <Loader2 className="h-6 w-6 text-primary-500 animate-spin" /> : <Camera className="h-6 w-6 text-primary-600" />}
                    <span className="text-[11px] text-gray-500 font-medium">{compressing ? 'Memproses' : 'Tambah Foto'}</span>
                  </label>
                )}
              </div>
              {errors.photos
                ? <p className="mt-1.5 text-xs text-red-600 font-medium">{errors.photos}</p>
                : <p className="mt-1.5 text-xs text-gray-400">Ambil dari kamera atau galeri. JPG, PNG, WebP.</p>}
            </div>
          </div>

          <div className="flex items-start gap-2 text-xs text-gray-500 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
            Laporan kerusakan terpisah dari permintaan barang. Jika butuh barang pengganti, buat juga Permintaan Barang.
          </div>

          <Button type="submit" size="lg" fullWidth loading={submitting} disabled={compressing}>
            {!submitting && <Send className="h-4 w-4" />}
            {submitting ? progress || 'Mengirim...' : 'Kirim Laporan'}
          </Button>
        </form>
      )}
    </OutletShell>
  );
}
