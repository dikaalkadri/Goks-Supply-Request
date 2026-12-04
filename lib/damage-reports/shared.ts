// Shared (client + server) helpers for Laporan Kerusakan Barang.
import type { DamageReportStatus } from '@/types';

export const DAMAGE_STATUSES: DamageReportStatus[] = ['pending', 'processing', 'completed', 'rejected'];

export const DAMAGE_STATUS_LABEL: Record<DamageReportStatus, string> = {
  pending: 'Menunggu Pemeriksaan',
  processing: 'Sedang Diproses',
  completed: 'Selesai',
  rejected: 'Ditolak',
};

/** Statuses that close a report (shown under "Riwayat Selesai"). */
export const DAMAGE_CLOSED_STATUSES: DamageReportStatus[] = ['completed', 'rejected'];

export function isDamageStatus(v: unknown): v is DamageReportStatus {
  return typeof v === 'string' && (DAMAGE_STATUSES as string[]).includes(v);
}

export const DAMAGE_PHOTO_BUCKET = 'request-condition-photos';
export const DAMAGE_PHOTO_PREFIX = 'damage-reports';
export const DAMAGE_MAX_PHOTOS = 3;

export function damagePhotoUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  return `${base}/storage/v1/object/public/${DAMAGE_PHOTO_BUCKET}/${path}`;
}
