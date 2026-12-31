'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Pencil, Ban, FilePlus2, History, XCircle, Camera, Images, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import SearchableSelect from '@/components/ui/SearchableSelect';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { DamagePhotoGallery } from '@/components/damage/DamageUI';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';
import { formatQty, packText, AUDIT_ACTION_LABEL, ROLE_SHORT_LABEL, RECEIVING_MAX_PHOTOS } from '@/lib/receiving/shared';
import { compressConditionPhoto, validateImageFile } from '@/lib/utils/image-compress';
import type { Receiving, ReceivingAuditLog, ReceivingItem, ReceivingPack, ReceivingPhoto, ReceivingSnapshot } from '@/types';

// ---------------------------------------------------------------------------
// Line editor (new transaction + correction)
// ---------------------------------------------------------------------------

export interface PickedPhoto { key: string; file: File; preview: string }

export interface EditLine {
  key: string;
  item_id: string;
  qty: string;
  /** qty was typed in the item's larger unit (dus) */
  pack?: boolean;
  /** Photos picked for this item (new transaction only) */
  photos?: PickedPhoto[];
}

export const newLine = (): EditLine => ({ key: crypto.randomUUID(), item_id: '', qty: '', photos: [] });

/** Typed quantity in the item's own unit: 2 dus -> 1200 pcs. */
export const lineQty = (l: EditLine, item?: ReceivingPack): number =>
  l.pack && item?.pack_size ? Math.round(Number(l.qty) * Number(item.pack_size) * 100) / 100 : Number(l.qty);

/** Lines as the APIs expect them, quantities in the item's own unit. */
export function linesPayload(lines: EditLine[], items: ({ id: string } & ReceivingPack)[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  return lines.map((l) => ({ item_id: l.item_id, qty: lineQty(l, byId.get(l.item_id)) }));
}

/** " (2 dus + 50 pcs)" after a quantity, when the item has a larger unit. */
export function PackNote({ qty, item }: { qty: number | string; item: ReceivingPack & { unit: string } }) {
  const t = packText(qty, item);
  return t ? <span className="font-normal text-gray-500"> ({t})</span> : null;
}

/** Free the preview URLs of the given lines' photos. */
export function revokeLinePhotos(lines: EditLine[]) {
  lines.forEach((l) => l.photos?.forEach((p) => URL.revokeObjectURL(p.preview)));
}

/** Rows of "item (searchable dropdown) + qty + unit from master"; pcs or dus when the item has a larger unit. */
export function LineEditor({
  items,
  lines,
  onChange,
  errors = {},
  disabled,
  withPhotos = false,
  onBusyChange,
}: {
  /** `stock` (remaining quantity) is shown when present, for outgoing goods */
  items: (Pick<ReceivingItem, 'id' | 'code' | 'name' | 'category' | 'unit' | 'pack_unit' | 'pack_size'> & { stock?: number })[];
  lines: EditLine[];
  onChange: (lines: EditLine[]) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
  /** Show a photo picker on every item card */
  withPhotos?: boolean;
  /** Called while photos are being compressed */
  onBusyChange?: (busy: boolean) => void;
}) {
  const [compressingKey, setCompressingKey] = useState<string | null>(null);
  // Latest lines, so an async photo add does not overwrite edits made meanwhile
  const linesRef = useRef(lines);
  useEffect(() => { linesRef.current = lines; }, [lines]);
  const options = useMemo(
    () => items.map((i) => ({ value: i.id, label: i.name, sub: [i.code, i.category, i.stock === undefined ? i.unit : `Sisa ${formatQty(i.stock)} ${i.unit}`].filter(Boolean).join(' · ') })),
    [items]
  );
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const set = (key: string, patch: Partial<EditLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const addPhotos = async (key: string, files: FileList | null) => {
    if (!files?.length) return;
    const current = linesRef.current.find((l) => l.key === key)?.photos ?? [];
    const room = RECEIVING_MAX_PHOTOS - current.length;
    if (room <= 0) return void toast.error(`Maksimal ${RECEIVING_MAX_PHOTOS} foto per barang.`);
    setCompressingKey(key);
    onBusyChange?.(true);
    try {
      const added: PickedPhoto[] = [];
      for (const file of Array.from(files).slice(0, room)) {
        const err = validateImageFile(file);
        if (err) { toast.error(err); continue; }
        // Never keeps the raw camera file: skip the photo if it cannot be made small
        let compressed: File;
        try { compressed = await compressConditionPhoto(file); } catch (e) { toast.error(e instanceof Error ? e.message : 'Foto gagal diproses.'); continue; }
        added.push({ key: crypto.randomUUID(), file: compressed, preview: URL.createObjectURL(compressed) });
      }
      const latest = linesRef.current;
      if (!latest.some((l) => l.key === key)) { added.forEach((p) => URL.revokeObjectURL(p.preview)); return; }
      onChange(latest.map((l) => (l.key === key ? { ...l, photos: [...(l.photos ?? []), ...added] } : l)));
    } finally {
      setCompressingKey(null);
      onBusyChange?.(false);
    }
  };

  const removePhoto = (key: string, photoKey: string) => {
    onChange(lines.map((l) => {
      if (l.key !== key) return l;
      l.photos?.filter((p) => p.key === photoKey).forEach((p) => URL.revokeObjectURL(p.preview));
      return { ...l, photos: (l.photos ?? []).filter((p) => p.key !== photoKey) };
    }));
  };

  const removeLine = (l: EditLine) => {
    revokeLinePhotos([l]);
    onChange(lines.filter((x) => x.key !== l.key));
  };

  return (
    <div className="space-y-3">
      {lines.map((l, idx) => {
        const item = byId.get(l.item_id);
        const unit = item?.unit;
        const hasPack = Boolean(item?.pack_unit && item.pack_size);
        const qtyErr = errors[`${l.key}.qty`];
        const base = lineQty(l, item);
        // The other way to say the typed quantity, so a wrong unit is noticed
        const same = !hasPack || !(base > 0) ? '' : l.pack ? `${formatQty(base)} ${unit}` : packText(base, item!);
        return (
          <div key={l.key} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-gray-500">Barang {idx + 1}</span>
              {lines.length > 1 && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => removeLine(l)}
                  className="p-1 rounded-lg text-red-500 hover:bg-red-50"
                  aria-label={`Hapus barang ${idx + 1}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_14rem] gap-2">
              <SearchableSelect
                placeholder="Cari & pilih nama barang"
                options={options}
                value={l.item_id}
                disabled={disabled}
                onChange={(v) => set(l.key, { item_id: v, pack: false })}
                error={errors[`${l.key}.item`]}
              />
              <div>
                <div className="flex items-stretch">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    placeholder="Jumlah"
                    value={l.qty}
                    disabled={disabled}
                    onChange={(e) => set(l.key, { qty: e.target.value })}
                    aria-label={`Jumlah barang ${idx + 1}`}
                    className={cn(
                      'w-full min-w-0 px-3 py-3 rounded-l-xl border text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500',
                      qtyErr ? 'border-red-400 bg-red-50' : 'border-gray-200'
                    )}
                  />
                  {hasPack ? (
                    <div role="group" aria-label={`Satuan barang ${idx + 1}`} className="flex flex-shrink-0 rounded-r-xl border border-l-0 border-gray-200 overflow-hidden">
                      {[false, true].map((pack) => (
                        <button
                          key={String(pack)}
                          type="button"
                          disabled={disabled}
                          aria-pressed={Boolean(l.pack) === pack}
                          onClick={() => set(l.key, { pack })}
                          className={cn('px-3 min-w-[3rem] text-sm', Boolean(l.pack) === pack ? 'bg-primary-600 font-semibold text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200')}
                        >
                          {pack ? item!.pack_unit : unit}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="px-3 py-3 rounded-r-xl border border-l-0 border-gray-200 bg-gray-100 text-sm text-gray-600 min-w-[4rem] text-center">
                      {unit ?? 'satuan'}
                    </span>
                  )}
                </div>
                {qtyErr && <p className="mt-1 text-xs text-red-600 font-medium">{qtyErr}</p>}
                {hasPack && (
                  <p className="mt-1 text-xs text-gray-500">
                    {same ? <>= <b className="text-gray-700 tabular-nums">{same}</b></> : `1 ${item!.pack_unit} = ${formatQty(item!.pack_size!)} ${unit}`}
                  </p>
                )}
                {item?.stock !== undefined && !qtyErr && (
                  <p className="mt-1 text-xs text-gray-500">Sisa stok: <b className="tabular-nums">{formatQty(item.stock)}</b> {unit}<PackNote qty={item.stock} item={item} /></p>
                )}
              </div>
            </div>
            {withPhotos && (
              <div className="mt-3">
                <p className="text-xs font-semibold text-gray-600 mb-1.5">
                  Foto barang / bukti <span className="font-normal text-gray-400">(opsional, {l.photos?.length ?? 0}/{RECEIVING_MAX_PHOTOS})</span>
                </p>
                <div className="flex gap-2 flex-wrap">
                  {(l.photos ?? []).map((p, i) => (
                    <div key={p.key} className="relative w-20 h-20 rounded-xl overflow-hidden border border-gray-200 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.preview} alt={`Foto barang ${idx + 1} ke-${i + 1}`} className="w-full h-full object-cover" />
                      <button type="button" disabled={disabled} onClick={() => removePhoto(l.key, p.key)} className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white" aria-label={`Hapus foto ${i + 1} barang ${idx + 1}`}>
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  {(l.photos?.length ?? 0) < RECEIVING_MAX_PHOTOS && ([['Kamera', Camera], ['Galeri', Images]] as const).map(([label, Icon]) => {
                    const camera = label === 'Kamera';
                    const busy = camera && compressingKey === l.key;
                    return (
                      <label key={label} className={cn(
                        'w-20 h-20 rounded-xl border-2 border-dashed border-gray-200 bg-white flex flex-col items-center justify-center gap-1 cursor-pointer hover:border-primary-400 hover:bg-primary-50',
                        (compressingKey !== null || disabled) && 'opacity-60 pointer-events-none'
                      )}>
                        {/* capture opens the phone's camera directly; `multiple` opens the gallery */}
                        <input
                          type="file"
                          accept="image/*"
                          {...(camera ? { capture: 'environment' as const } : { multiple: true })}
                          className="hidden"
                          onChange={(e) => { addPhotos(l.key, e.target.files); e.target.value = ''; }}
                        />
                        {busy ? <Loader2 className="h-5 w-5 text-primary-500 animate-spin" /> : <Icon className="h-5 w-5 text-primary-600" />}
                        <span className="text-[10px] text-gray-500 font-medium">{busy ? 'Memproses' : label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange([...lines, newLine()])}>
        <Plus className="h-4 w-4" /> Tambah Barang
      </Button>
    </div>
  );
}

/** Line errors are cleared on every edit (one quantity can fix several lines) and checked again on save. */
export const withoutLineErrors = (e: Record<string, string>) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.includes('.')));

/** Client-side check; returns error map keyed by `<lineKey>.item|qty`. */
export function validateEditLines(lines: EditLine[]): Record<string, string> {
  const e: Record<string, string> = {};
  for (const l of lines) {
    if (!l.item_id) e[`${l.key}.item`] = 'Pilih barang.';
    if (!l.qty || Number(l.qty) <= 0) e[`${l.key}.qty`] = 'Isi jumlah > 0.';
  }
  return e;
}

// ---------------------------------------------------------------------------
// Read-only pieces
// ---------------------------------------------------------------------------

export function LinesTable({
  lines,
}: {
  lines: ({ id?: string; item_code: string; item_name: string; unit: string; qty: number; photos?: Pick<ReceivingPhoto, 'id' | 'storage_path'>[] } & ReceivingPack)[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-gray-500 border-b border-gray-100">
            <th className="text-left py-2 pr-3 font-semibold">Barang</th>
            <th className="text-right py-2 pl-3 font-semibold">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={`${l.item_code}-${i}`} className="border-b border-gray-50 last:border-0">
              <td className="py-2 pr-3">
                <p className="font-medium text-gray-900">{l.item_name}</p>
                <p className="text-xs text-gray-400">{l.item_code}</p>
                {l.photos && l.photos.length > 0 && (
                  <div className="mt-2"><DamagePhotoGallery photos={l.photos} size="sm" /></div>
                )}
              </td>
              <td className="py-2 pl-3 text-right whitespace-nowrap align-top">
                <span className="font-semibold text-gray-900 tabular-nums">{formatQty(l.qty)}</span>{' '}
                <span className="text-gray-500">{l.unit}</span>
                {packText(l.qty, l) && <p className="text-xs text-gray-400">{packText(l.qty, l)}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatusPill({ r }: { r: Pick<Receiving, 'status' | 'revision'> }) {
  if (r.status === 'void') {
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-200"><XCircle className="h-3 w-3" />Dibatalkan</span>;
  }
  if (r.revision > 1) {
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200"><Pencil className="h-3 w-3" />Dikoreksi</span>;
  }
  return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-green-50 text-green-700 border border-green-200">Tercatat</span>;
}

function SnapshotBox({ title, snap, tone }: { title: string; snap: ReceivingSnapshot; tone: 'old' | 'new' }) {
  return (
    <div className={cn('rounded-lg border px-3 py-2', tone === 'old' ? 'bg-gray-50 border-gray-200' : 'bg-primary-50/50 border-primary-100')}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">{title}</p>
      <ul className="text-sm space-y-0.5">
        {snap.lines.map((l, i) => (
          <li key={i} className={cn(tone === 'old' && 'text-gray-500')}>
            {l.item_name} — <span className="font-semibold tabular-nums">{formatQty(l.qty)}</span> {l.unit}<PackNote qty={l.qty} item={l} />
          </li>
        ))}
      </ul>
      {snap.note && <p className="text-xs text-gray-500 mt-1">Catatan: {snap.note}</p>}
    </div>
  );
}

/** Audit history of one transaction; corrections show before → after. */
export function AuditTimeline({ logs }: { logs: ReceivingAuditLog[] }) {
  if (logs.length === 0) return <p className="text-sm text-gray-400">Belum ada riwayat.</p>;
  return (
    <ol className="relative border-l-2 border-gray-100 ml-2 space-y-5">
      {logs.map((log) => {
        const Icon = log.action === 'created' ? FilePlus2 : log.action === 'voided' ? Ban : History;
        return (
          <li key={log.id} className="pl-5 relative">
            <span className="absolute -left-[11px] top-0.5 w-5 h-5 rounded-full bg-white border-2 border-primary-200 flex items-center justify-center">
              <Icon className="h-2.5 w-2.5 text-primary-600" />
            </span>
            <p className="text-sm font-semibold text-gray-900">
              {AUDIT_ACTION_LABEL[log.action] ?? log.action} oleh {log.actor_name}{' '}
              <span className="font-normal text-gray-400">({ROLE_SHORT_LABEL[log.actor_role] ?? log.actor_role})</span>
            </p>
            <p className="text-xs text-gray-400 mt-0.5">{formatDateTime(log.created_at)}</p>
            {log.reason && <p className="mt-1.5 text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-1.5">Alasan: {log.reason}</p>}
            {log.action === 'corrected' && log.before && log.after && (
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <SnapshotBox title="Sebelum" snap={log.before as ReceivingSnapshot} tone="old" />
                <SnapshotBox title="Sesudah" snap={log.after as ReceivingSnapshot} tone="new" />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Full detail view with correction / void (PIC and Warehouse)
// ---------------------------------------------------------------------------

export function ReceivingDetailView({
  receiving,
  apiUrl,
  itemsUrl,
  onUpdated,
  editHint,
}: {
  receiving: Receiving;
  /** PATCH endpoint for this transaction */
  apiUrl: string;
  /** Item list endpoint (active items) for the correction form */
  itemsUrl: string;
  onUpdated: (r: Receiving) => void;
  /** Shown when editing is not allowed (e.g. day passed) */
  editHint?: string;
}) {
  const [mode, setMode] = useState<'correct' | 'void' | null>(null);
  const [items, setItems] = useState<ReceivingItem[]>([]);
  const [lines, setLines] = useState<EditLine[]>([]);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const r = receiving;
  const lineIds = new Set((r.receiving_lines ?? []).map((l) => l.id));
  const looseFotos = (r.receiving_photos ?? []).filter((p) => !p.line_id || !lineIds.has(p.line_id));

  const openCorrect = async () => {
    setReason('');
    setErrors({});
    setNote(r.note ?? '');
    setLines((r.receiving_lines ?? []).map((l) => ({ key: crypto.randomUUID(), item_id: l.item_id, qty: String(Number(l.qty)) })));
    setMode('correct');
    try {
      const res = await fetch(itemsUrl, { cache: 'no-store' });
      const json = await res.json();
      const list: ReceivingItem[] = json.data ?? [];
      // Items already on the transaction stay selectable even if deactivated since
      const onTx = new Set((r.receiving_lines ?? []).map((l) => l.item_id));
      const known = new Set(list.map((i) => i.id));
      const extra = (r.receiving_lines ?? [])
        .filter((l) => !known.has(l.item_id))
        .map((l) => ({ id: l.item_id, code: l.item_code, name: `${l.item_name} (nonaktif)`, category: null, unit: l.unit, pack_unit: l.pack_unit, pack_size: l.pack_size } as ReceivingItem));
      setItems([...list.filter((i) => i.is_active !== false || onTx.has(i.id)), ...extra]);
    } catch {
      toast.error('Gagal memuat master barang.');
    }
  };

  const submit = async () => {
    if (reason.trim().length < 3) {
      setErrors({ reason: 'Alasan wajib diisi (minimal 3 karakter).' });
      return;
    }
    let body: Record<string, unknown> = { action: 'void', reason: reason.trim() };
    if (mode === 'correct') {
      const e = validateEditLines(lines);
      setErrors(e);
      if (Object.keys(e).length > 0) return;
      body = { action: 'correct', reason: reason.trim(), note, lines: linesPayload(lines, items) };
    }
    setSaving(true);
    try {
      const res = await fetch(apiUrl, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan.');
      onUpdated(json.data);
      setMode(null);
      toast.success(mode === 'void' ? 'Transaksi dibatalkan.' : 'Koreksi tersimpan. Data awal tetap ada di riwayat.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-gray-400">Kode Transaksi</p>
            <h1 className="text-xl font-bold text-primary-700">{r.receipt_code}</h1>
            <p className="text-xs text-gray-500 mt-0.5">{formatDateTime(r.received_at)} · PIC {r.pic_name}</p>
          </div>
          <StatusPill r={r} />
        </div>

        {r.status === 'void' && (
          <p className="mt-3 text-sm text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2">
            Dibatalkan{r.voided_at ? ` ${formatDateTime(r.voided_at)}` : ''}: {r.void_reason}
          </p>
        )}

        <div className="mt-4">
          <LinesTable
            lines={(r.receiving_lines ?? []).map((l) => ({
              ...l,
              qty: Number(l.qty),
              photos: (r.receiving_photos ?? []).filter((p) => p.line_id === l.id),
            }))}
          />
        </div>
        {r.note && (
          <div className="mt-3">
            <p className="text-xs text-gray-400">Catatan</p>
            <p className="text-sm text-gray-800 whitespace-pre-line break-words">{r.note}</p>
          </div>
        )}

        {r.can_edit ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-50 pt-4">
            <Button size="sm" variant="secondary" onClick={openCorrect}><Pencil className="h-4 w-4" />Koreksi</Button>
            <Button size="sm" variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => { setReason(''); setErrors({}); setMode('void'); }}>
              <Ban className="h-4 w-4" />Batalkan Transaksi
            </Button>
          </div>
        ) : r.status === 'active' && editHint ? (
          <p className="mt-4 text-xs text-gray-400 border-t border-gray-50 pt-3">{editHint}</p>
        ) : null}
      </section>

      {/* Older per-transaction photos, or photos of an item removed by a correction */}
      {looseFotos.length > 0 && (
        <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
          <h2 className="text-sm font-bold text-gray-900 mb-3">Foto Lainnya</h2>
          <DamagePhotoGallery photos={looseFotos} />
        </section>
      )}

      <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 sm:p-5">
        <h2 className="text-sm font-bold text-gray-900 mb-4">Riwayat & Audit Log</h2>
        <AuditTimeline logs={r.audit_logs ?? []} />
      </section>

      <Modal open={mode !== null} onClose={() => !saving && setMode(null)} title={mode === 'void' ? 'Batalkan Transaksi' : 'Koreksi Penerimaan'} size={mode === 'correct' ? 'lg' : 'md'}>
        <div className="space-y-4">
          {mode === 'correct' ? (
            <>
              <LineEditor items={items} lines={lines} onChange={(l) => { setLines(l); setErrors(withoutLineErrors); }} errors={errors} disabled={saving} />
              <div>
                <label htmlFor="corr-note" className="block text-sm font-semibold text-gray-700 mb-1.5">Catatan</label>
                <textarea id="corr-note" rows={2} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500" />
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-600">Transaksi tidak dihapus: statusnya menjadi <b>Dibatalkan</b>, tidak dihitung di laporan, dan tetap tersimpan di riwayat.</p>
          )}
          <div>
            <label htmlFor="corr-reason" className="block text-sm font-semibold text-gray-700 mb-1.5">
              Alasan {mode === 'void' ? 'pembatalan' : 'koreksi'}<span className="text-red-500 ml-1">*</span>
            </label>
            <input
              id="corr-reason"
              value={reason}
              maxLength={500}
              onChange={(e) => { setReason(e.target.value); setErrors((x) => ({ ...x, reason: '' })); }}
              placeholder={mode === 'void' ? 'Contoh: Salah input, barang belum datang' : 'Contoh: Jumlah seharusnya 10 dus'}
              className={cn('w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary-500', errors.reason ? 'border-red-400 bg-red-50' : 'border-gray-200')}
            />
            {errors.reason && <p className="mt-1 text-xs text-red-600 font-medium">{errors.reason}</p>}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" fullWidth onClick={() => setMode(null)} disabled={saving}>Kembali</Button>
            <Button variant={mode === 'void' ? 'danger' : 'primary'} fullWidth loading={saving} onClick={submit}>
              {mode === 'void' ? 'Ya, Batalkan' : 'Simpan Koreksi'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dashboard pieces
// ---------------------------------------------------------------------------

export function StatTile({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
    </div>
  );
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const dayLabel = (ymd: string) => {
  const [, m, d] = ymd.split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]}`;
};

/**
 * Daily transactions as a single-series bar chart: one brand hue, thin bars
 * with rounded tops on the baseline, 2px gaps, recessive grid, per-bar hover
 * tooltip (hit target = full column), and a screen-reader table.
 */
export function DailyChart({ data }: { data: { day: string; transactions: number; qty: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.transactions));
  const step = max <= 4 ? 1 : Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const labelEvery = Math.ceil(data.length / 8);

  return (
    <div>
      <div className="relative h-56 pl-8">
        {/* gridlines + y labels */}
        {ticks.map((t) => (
          <div key={t} className="absolute left-8 right-0 border-t border-gray-100" style={{ bottom: `${(t / top) * 100}%` }}>
            <span className="absolute -left-8 -translate-y-1/2 w-6 text-right text-[10px] text-gray-400 tabular-nums">{t}</span>
          </div>
        ))}
        <div className="absolute left-8 right-0 top-0 bottom-0 flex items-end">
          {data.map((d, i) => (
            <div
              key={d.day}
              className="relative flex-1 h-full flex items-end justify-center px-px cursor-default"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onTouchStart={() => setHover(i)}
            >
              <div
                className={cn('w-full max-w-[28px] rounded-t transition-opacity', hover !== null && hover !== i ? 'opacity-40' : 'opacity-100')}
                style={{ height: `${(d.transactions / top) * 100}%`, minHeight: d.transactions > 0 ? 2 : 0, backgroundColor: '#8d14ff' }}
              />
              {hover === i && (
                <div className={cn(
                  'absolute bottom-full mb-1 z-10 whitespace-nowrap rounded-lg bg-slate-900 text-white text-xs px-2.5 py-1.5 shadow-lg pointer-events-none',
                  i < data.length / 2 ? 'left-0' : 'right-0'
                )}>
                  <p className="font-semibold">{dayLabel(d.day)}</p>
                  <p>{d.transactions} transaksi · {formatQty(d.qty)} jumlah barang</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="flex pl-8 mt-1">
        {data.map((d, i) => (
          <span key={d.day} className="flex-1 text-center text-[10px] text-gray-400 tabular-nums">
            {i % labelEvery === 0 ? dayLabel(d.day) : ''}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Transaksi penerimaan per hari</caption>
        <thead><tr><th>Tanggal</th><th>Transaksi</th><th>Jumlah barang</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.day}><td>{d.day}</td><td>{d.transactions}</td><td>{d.qty}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
