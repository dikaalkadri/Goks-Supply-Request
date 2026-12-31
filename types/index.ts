// ============================================================
// DATABASE TYPES
// ============================================================

export type RequestStatus = 'pending' | 'processing' | 'completed' | 'rejected';
export type PurchaseStatus = 'not_purchased' | 'purchased';
export type ItemStatus = 'pending' | 'completed' | 'rejected';
export type PurchaseType = 'warehouse' | 'petty_cash';

export interface Outlet {
  id: string;
  name: string;
  is_active: boolean;
  sort_order?: number | null; // undefined until migration_outlet_sort_order.sql is applied
  created_at: string;
}

export interface Item {
  id: string;
  name: string;
  unit: string;
  category: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Request {
  id: string;
  request_code: string;
  outlet_id: string;
  requester_name: string;
  note: string | null;
  status: RequestStatus;
  purchase_status: PurchaseStatus;
  edit_token: string;
  created_at: string;
  updated_at: string;
  // Joined
  outlet?: Outlet;
  request_items?: RequestItem[];
  request_photos?: RequestPhoto[];
  purchase_receipts?: PurchaseReceipt[];
}

export interface RequestItem {
  id: string;
  request_id: string;
  item_id: string | null;
  item_name: string;
  unit: string;
  qty: number;
  is_manual: boolean;
  photo_path?: string | null;
  receipt_path?: string | null;
  status?: ItemStatus; // undefined until migration_request_item_status.sql is applied
  admin_note?: string | null; // undefined until migration_admin_notes_and_logs.sql is applied
  purchase_type?: PurchaseType | null; // undefined until migration_request_item_purchase_type.sql is applied
  delivered_at?: string | null;
  created_at: string;
}

export interface RequestPhoto {
  id: string;
  request_id: string;
  storage_path: string;
  created_at: string;
}

export interface PurchaseReceipt {
  id: string;
  request_id: string;
  storage_path: string;
  created_at: string;
}

export interface Setting {
  key: string;
  value: string;
  updated_at: string;
}

// ============================================================
// FORM TYPES
// ============================================================

export interface ManualItemFormData {
  item_name: string;
  qty: number;
  unit: string;
  is_manual: true;
  item_id: null;
}

export interface MasterItemFormData {
  item_id: string;
  item_name: string;
  unit: string;
  qty: number;
  is_manual: false;
}

export type ItemFormData = ManualItemFormData | MasterItemFormData;

export interface RequestFormData {
  outlet_id: string;
  requester_name: string;
  note: string;
  items: ItemFormData[];
  photos: File[];
}

// ============================================================
// API RESPONSE TYPES
// ============================================================

export interface ApiResponse<T = unknown> {
  data?: T;
  error?: string;
}

export interface CreateRequestResponse {
  request_code: string;
  request_id: string;
  edit_token: string;
  item_ids: string[];
}

// ============================================================
// DASHBOARD STATS
// ============================================================

export interface DashboardStats {
  total: number;
  today: number;
  pending: number;
  processing: number;
  completed: number;
  rejected: number;
  not_purchased: number;
  purchased: number;
  purchased_no_receipt: number;
  recap?: DashboardRecap;
}

export interface DashboardRecap {
  days: number;
  top_outlets: { outlet_id: string; name: string; requests: number; items: number }[];
  top_items: { name: string; unit: string; requests: number; qty: number; rejected: number }[];
}

// ============================================================
// REQUEST LOGS (riwayat perubahan)
// ============================================================

export interface RequestLog {
  id: string;
  request_id: string | null;
  request_code: string;
  action: 'created' | 'updated' | 'deleted';
  actor: 'user' | 'admin';
  detail: { changes?: { field: string; label: string; from: string | null; to: string | null }[] };
  created_at: string;
}

// ============================================================
// FILTER TYPES
// ============================================================

export interface RequestFilters {
  search?: string;
  outlet_id?: string;
  status?: RequestStatus | '';
  purchase_status?: PurchaseStatus | '';
  has_receipt?: 'yes' | 'no' | '';
  has_photo?: 'yes' | 'no' | '';
  date_from?: string;
  date_to?: string;
  page?: number;
  limit?: number;
}

// ============================================================
// EXPORT TYPES
// ============================================================

export interface ExportRow {
  'Kode Request': string;
  Tanggal: string;
  Outlet: string;
  Pengaju: string;
  Barang: string;
  Qty: number;
  Satuan: string;
  Tipe: string;
  'Status Request': string;
  'Status Pembelian': string;
  'Tipe Pembelian': string;
  'Ada Nota': string;
  'Nota Item': string;
  Catatan: string;
}

// ============================================================
// DAMAGE REPORTS (Laporan Kerusakan Barang) — terpisah dari requests
// ============================================================

export type DamageReportStatus = 'pending' | 'processing' | 'completed' | 'rejected';

export interface DamageReportPhoto {
  id: string;
  report_id: string;
  storage_path: string;
  created_at: string;
}

export interface DamageReportLog {
  id: string;
  report_id: string;
  action: 'created' | 'status' | 'note';
  actor: 'user' | 'admin';
  from_status: DamageReportStatus | null;
  to_status: DamageReportStatus | null;
  note: string | null;
  created_at: string;
}

export interface DamageReport {
  id: string;
  report_code: string;
  outlet_id: string;
  reporter_name: string;
  item_id: string | null;
  item_name: string;                 // typed by the crew
  unit: string | null;               // unused (legacy)
  qty: number | null;                // unused (legacy)
  description: string;
  status: DamageReportStatus;
  admin_note: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  outlet?: Pick<Outlet, 'id' | 'name'>;
  damage_report_photos?: DamageReportPhoto[];
  damage_report_logs?: DamageReportLog[];
}

// ============================================================
// PENERIMAAN BARANG KANTOR (receiving) — master barang terpisah
// ============================================================

/**
 * Larger unit of an item: 1 pack_unit = pack_size unit (1 dus = 600 pcs).
 * Quantities are always stored in `unit`. Missing until migration_receiving_out.sql is run.
 */
export interface ReceivingPack {
  pack_unit?: string | null;
  pack_size?: number | null;
}

export interface ReceivingItem extends ReceivingPack {
  id: string;
  code: string;          // kode Accurate (B-SMX-001) atau BRG-0001 (otomatis)
  name: string;
  category: string | null;
  unit: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  used_count?: number;   // admin list: lines that use this item
}

export interface ReceivingLine extends ReceivingPack {
  id: string;
  receiving_id: string;
  item_id: string;
  item_code: string;
  item_name: string;
  unit: string;
  qty: number;
}

export interface ReceivingPhoto {
  id: string;
  receiving_id: string;
  /** The item line this photo belongs to; null for older per-transaction photos */
  line_id: string | null;
  storage_path: string;
  created_at: string;
}

export interface ReceivingAuditLog {
  id: string;
  entity: 'receiving' | 'item' | 'out';
  entity_id: string;
  entity_label: string;
  action: 'created' | 'corrected' | 'voided' | 'updated' | 'activated' | 'deactivated' | 'deleted';
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  reason: string | null;
  before: ReceivingSnapshot | Record<string, unknown> | null;
  after: ReceivingSnapshot | Record<string, unknown> | null;
  created_at: string;
}

/** Transaction content stored in audit logs (before/after a correction). */
export interface ReceivingSnapshot {
  note: string | null;
  lines: ({ item_code: string; item_name: string; unit: string; qty: number } & ReceivingPack)[];
}

export interface Receiving {
  id: string;
  receipt_code: string;  // TRM-YYMMDD-XXX
  pic_id: string | null;
  pic_name: string;
  note: string | null;
  status: 'active' | 'void';
  revision: number;
  void_reason: string | null;
  voided_at: string | null;
  received_at: string;
  created_at: string;
  updated_at: string;
  receiving_lines?: ReceivingLine[];
  receiving_photos?: ReceivingPhoto[];
  audit_logs?: ReceivingAuditLog[];
  /** Set by the API: whether the current user may correct / void it */
  can_edit?: boolean;
}

export interface ReceivingOverview {
  total_transactions: number;
  total_lines: number;
  total_qty: number;
  today_transactions: number;
  today_lines: number;
  today_qty: number;
  daily: { day: string; transactions: number; qty: number }[];
}

export interface ReceivingStockRow extends ReceivingPack {
  item_id: string;
  item_code: string;
  item_name: string;
  category: string | null;
  unit: string;
  is_active: boolean;
  total_qty: number;
  tx_count: number;
  line_count: number;
  first_received_at: string;
  last_received_at: string;
  last_receipt_code: string;
  last_receiving_id: string;
  /** Current good / reject stock (all PICs, not limited to the period); null when unknown */
  stock: number | null;
  reject_stock: number | null;
  /** Total that has left the office (good + reject) */
  qty_out: number | null;
}

/** Stock of one master item, all PICs: stock = qty_in - qty_out - reject_stock. */
export interface ReceivingBalance extends ReceivingPack {
  id: string;
  code: string;
  name: string;
  category: string | null;
  unit: string;
  is_active: boolean;
  qty_in: number;
  qty_out: number;
  reject_stock: number;
  stock: number;
}

export interface ReceivingStockSummary {
  item_count: number;
  tx_count: number;
  line_count: number;
  truncated: boolean;
}

/** Item with the stock available for a transaction (good or reject, all PICs). */
export interface ReceivingStockItem extends ReceivingPack {
  id: string;
  code: string;
  name: string;
  category: string | null;
  unit: string;
  stock: number;
}

/** out = leaves good stock, reject = becomes reject but stays in the office, reject_out = leaves reject stock */
export type ReceivingOutKind = 'out' | 'reject' | 'reject_out';

/** Barang keluar / barang reject kantor. */
export interface ReceivingOut {
  id: string;
  out_code: string;  // KLR-YYMMDD-XXX, or RJT-YYMMDD-XXX for kind "reject"
  kind: ReceivingOutKind;
  pic_id: string | null;
  pic_name: string;
  revision: number;
  /** Set for goods that leave */
  destination: string | null;
  /** Set for kind "reject" */
  reject_reason: string | null;
  note: string | null;
  status: 'active' | 'void';
  void_reason: string | null;
  voided_at: string | null;
  out_at: string;
  created_at: string;
  receiving_out_lines?: ({ id: string; item_id: string; item_code: string; item_name: string; unit: string; qty: number } & ReceivingPack)[];
  /** Set by the API: whether the current user may cancel it (Warehouse: also correct it) */
  can_void?: boolean;
}
