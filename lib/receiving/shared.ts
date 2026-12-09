// Shared (client + server) helpers for Penerimaan Barang Kantor.

/** Units offered in the master item form (any other value can be typed). */
export const UNIT_PRESETS = ['pcs', 'dus', 'unit', 'kg', 'liter', 'pack', 'box', 'rim', 'roll', 'set', 'lusin', 'botol', 'karung', 'meter'];

export const RECEIVING_PHOTO_BUCKET = 'request-condition-photos';
export const RECEIVING_PHOTO_PREFIX = 'receivings';
/** Photos per item line. */
export const RECEIVING_MAX_PHOTOS = 3;
/** How far back a PIC may backdate a receipt (days). */
export const RECEIVING_MAX_BACKDATE_DAYS = 90;
export const RECEIVING_MAX_LINES = 50;

export function receivingPhotoUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  return `${base}/storage/v1/object/public/${RECEIVING_PHOTO_BUCKET}/${path}`;
}

/** "1.5" / "12" — quantities without trailing zeros, Indonesian decimal comma. */
export function formatQty(qty: number | string): string {
  const n = Number(qty);
  return Number.isFinite(n) ? n.toLocaleString('id-ID', { maximumFractionDigits: 2 }) : String(qty);
}

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  created: 'Dibuat',
  corrected: 'Dikoreksi',
  voided: 'Dibatalkan',
  updated: 'Diubah',
  activated: 'Diaktifkan',
  deactivated: 'Dinonaktifkan',
  deleted: 'Dihapus',
};

export const ROLE_SHORT_LABEL: Record<string, string> = {
  warehouse: 'Warehouse',
  pic: 'PIC',
  spv: 'SPV',
};
