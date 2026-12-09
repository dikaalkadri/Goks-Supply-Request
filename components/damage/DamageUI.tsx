'use client';

import { useState } from 'react';
import { X, ChevronLeft, ChevronRight, FilePlus2, RefreshCw, MessageSquareText } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';
import { DAMAGE_STATUS_LABEL, damagePhotoUrl } from '@/lib/damage-reports/shared';
import type { DamageReportStatus, DamageReportLog, DamageReportPhoto } from '@/types';

const STATUS_STYLE: Record<DamageReportStatus, { classes: string; dot: string }> = {
  pending:    { classes: 'bg-yellow-50 text-yellow-700 border-yellow-200', dot: 'bg-yellow-500' },
  processing: { classes: 'bg-blue-50 text-blue-700 border-blue-200',       dot: 'bg-blue-500' },
  completed:  { classes: 'bg-green-50 text-green-700 border-green-200',    dot: 'bg-green-500' },
  rejected:   { classes: 'bg-red-50 text-red-700 border-red-200',          dot: 'bg-red-500' },
};

export function DamageStatusBadge({ status, className }: { status: DamageReportStatus; className?: string }) {
  const { classes, dot } = STATUS_STYLE[status] ?? STATUS_STYLE.pending;
  return (
    <span className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border whitespace-nowrap', classes, className)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', dot)} />
      {DAMAGE_STATUS_LABEL[status] ?? status}
    </span>
  );
}

/** Thumbnails; tap opens a full-screen viewer with prev/next. */
export function DamagePhotoGallery({ photos, size = 'md' }: { photos: Pick<DamageReportPhoto, 'id' | 'storage_path'>[]; size?: 'sm' | 'md' }) {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return <p className="text-sm text-gray-400">Tidak ada foto.</p>;

  const go = (delta: number) => setOpen((i) => (i === null ? i : (i + delta + photos.length) % photos.length));

  return (
    <>
      <div className="flex gap-2 flex-wrap">
        {photos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOpen(i)}
            className={`${size === 'sm' ? 'w-16 h-16' : 'w-24 h-24 sm:w-28 sm:h-28'} rounded-xl overflow-hidden border border-gray-200 hover:ring-2 hover:ring-primary-400 transition`}
            aria-label={`Lihat foto ${i + 1}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={damagePhotoUrl(p.storage_path)} alt={`Foto bukti ${i + 1}`} className="w-full h-full object-cover" loading="lazy" />
          </button>
        ))}
      </div>

      {open !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setOpen(null)}
          role="dialog"
          aria-modal="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={damagePhotoUrl(photos[open].storage_path)}
            alt={`Foto bukti ${open + 1}`}
            className="max-w-full max-h-[85vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
          <button type="button" onClick={() => setOpen(null)} className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Tutup">
            <X className="h-6 w-6" />
          </button>
          {photos.length > 1 && (
            <>
              <button type="button" onClick={(e) => { e.stopPropagation(); go(-1); }} className="absolute left-3 p-2 rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Sebelumnya">
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); go(1); }} className="absolute right-3 p-2 rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Berikutnya">
                <ChevronRight className="h-6 w-6" />
              </button>
              <p className="absolute bottom-4 text-white/80 text-sm">{open + 1} / {photos.length}</p>
            </>
          )}
        </div>
      )}
    </>
  );
}

/** Follow-up history: created, status changes and admin notes (oldest first). */
export function DamageTimeline({ logs }: { logs: DamageReportLog[] }) {
  if (logs.length === 0) return <p className="text-sm text-gray-400">Belum ada riwayat.</p>;

  return (
    <ol className="relative border-l-2 border-gray-100 ml-2 space-y-5">
      {logs.map((log) => {
        const Icon = log.action === 'created' ? FilePlus2 : log.action === 'status' ? RefreshCw : MessageSquareText;
        return (
          <li key={log.id} className="pl-5 relative">
            <span className="absolute -left-[11px] top-0.5 w-5 h-5 rounded-full bg-white border-2 border-primary-200 flex items-center justify-center">
              <Icon className="h-2.5 w-2.5 text-primary-600" />
            </span>
            <p className="text-sm font-semibold text-gray-900">
              {log.action === 'created' && 'Laporan dikirim outlet'}
              {log.action === 'status' && <>Status diubah admin → {log.to_status ? DAMAGE_STATUS_LABEL[log.to_status] : '-'}</>}
              {log.action === 'note' && 'Catatan tindak lanjut dari admin'}
            </p>
            <p className="text-xs text-gray-400 mt-0.5">{formatDateTime(log.created_at)}</p>
            {log.note && (
              <p className="mt-1.5 text-sm text-gray-700 bg-gray-50 rounded-lg px-3 py-2 whitespace-pre-line break-words">{log.note}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
