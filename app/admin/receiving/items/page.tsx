'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, X, Pencil, Trash2, Power, Package } from 'lucide-react';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage, { adminTh, adminTheadRow } from '@/components/admin/AdminPage';
import AdminReceivingTabs from '@/components/receiving/AdminReceivingTabs';
import Modal from '@/components/ui/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { LoadingState, EmptyState } from '@/components/ui/States';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/utils/cn';
import { UNIT_PRESETS, formatQty } from '@/lib/receiving/shared';
import type { ReceivingItem } from '@/types';

type Form = { name: string; category: string; unit: string; pack_unit: string; pack_size: string };
const EMPTY: Form = { name: '', category: '', unit: '', pack_unit: '', pack_size: '' };
const packLabel = (i: ReceivingItem) => (i.pack_unit && i.pack_size ? `1 ${i.pack_unit} = ${formatQty(i.pack_size)} ${i.unit}` : '');
type StatusFilter = 'active' | 'inactive' | '';

export default function ReceivingItemsPage() {
  const [items, setItems] = useState<ReceivingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');

  const [editing, setEditing] = useState<ReceivingItem | 'new' | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<ReceivingItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/receiving/items', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat master barang.');
      setItems(json.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat master barang.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const categories = useMemo(
    () => [...new Set(items.map((i) => i.category).filter((c): c is string => Boolean(c)))].sort(),
    [items]
  );
  const units = useMemo(() => [...new Set([...UNIT_PRESETS, ...items.map((i) => i.unit)])].sort(), [items]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) =>
      (statusFilter === '' || (statusFilter === 'active') === i.is_active) &&
      (!q || i.name.toLowerCase().includes(q) || i.code.toLowerCase().includes(q) || (i.category ?? '').toLowerCase().includes(q))
    );
  }, [items, search, statusFilter]);

  const activeCount = items.filter((i) => i.is_active).length;

  const openForm = (target: ReceivingItem | 'new') => {
    setEditing(target);
    setFormError('');
    setForm(target === 'new' ? EMPTY : { name: target.name, category: target.category ?? '', unit: target.unit, pack_unit: target.pack_unit ?? '', pack_size: target.pack_size ? String(Number(target.pack_size)) : '' });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return setFormError('Nama barang wajib diisi.');
    if (!form.unit.trim()) return setFormError('Satuan wajib diisi.');
    if (Boolean(form.pack_unit.trim()) !== Boolean(form.pack_size)) return setFormError('Isi satuan besar dan jumlah isinya, atau kosongkan keduanya.');
    setSaving(true);
    setFormError('');
    try {
      const isNew = editing === 'new';
      const res = await fetch(isNew ? '/api/admin/receiving/items' : `/api/admin/receiving/items/${(editing as ReceivingItem).id}`, {
        method: isNew ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan.');
      toast.success(isNew ? `Barang ${json.data.code} ditambahkan.` : 'Barang diperbarui.');
      setEditing(null);
      load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item: ReceivingItem) => {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/receiving/items/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !item.is_active }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengubah status.');
      setItems((list) => list.map((i) => (i.id === item.id ? { ...i, ...json.data } : i)));
      toast.success(item.is_active ? 'Barang dinonaktifkan.' : 'Barang diaktifkan.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengubah status.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusyId(deleting.id);
    try {
      const res = await fetch(`/api/admin/receiving/items/${deleting.id}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menghapus.');
      setItems((list) => list.filter((i) => i.id !== deleting.id));
      toast.success('Barang dihapus.');
      setDeleting(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus.');
    } finally {
      setBusyId(null);
    }
  };

  const actions = (item: ReceivingItem) => (
    <div className="flex items-center justify-end gap-1">
      <button type="button" onClick={() => openForm(item)} className="p-2 rounded-lg text-gray-500 hover:bg-gray-100" aria-label={`Ubah ${item.name}`} title="Ubah">
        <Pencil className="h-4 w-4" />
      </button>
      <button
        type="button"
        disabled={busyId === item.id}
        onClick={() => toggleActive(item)}
        className={cn('p-2 rounded-lg disabled:opacity-50', item.is_active ? 'text-amber-600 hover:bg-amber-50' : 'text-green-600 hover:bg-green-50')}
        aria-label={item.is_active ? `Nonaktifkan ${item.name}` : `Aktifkan ${item.name}`}
        title={item.is_active ? 'Nonaktifkan' : 'Aktifkan'}
      >
        <Power className="h-4 w-4" />
      </button>
      {(item.used_count ?? 0) === 0 && (
        <button type="button" onClick={() => setDeleting(item)} className="p-2 rounded-lg text-red-500 hover:bg-red-50" aria-label={`Hapus ${item.name}`} title="Hapus">
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  const activePill = (item: ReceivingItem) => (
    <span className={cn('inline-flex px-2 py-0.5 rounded-full text-xs font-semibold border', item.is_active ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-100 text-gray-500 border-gray-200')}>
      {item.is_active ? 'Aktif' : 'Nonaktif'}
    </span>
  );

  const inputCls = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500';

  return (
    <AdminLayout>
      <AdminPage
        title="Penerimaan Barang Kantor"
        subtitle={`${items.length} barang di master · ${activeCount} aktif`}
        actions={<Button size="sm" onClick={() => openForm('new')}><Plus className="h-4 w-4" />Tambah Barang</Button>}
      >
        <AdminReceivingTabs />

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3 mb-4 flex flex-wrap gap-2">
          <div className="flex-1 min-w-[180px] flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2.5">
            <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
            <input
              type="text"
              placeholder="Cari kode, nama, kategori"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none text-gray-700 placeholder:text-gray-400"
            />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Hapus pencarian"><X className="h-4 w-4 text-gray-400" /></button>}
          </div>
          <div className="flex gap-1 bg-gray-100 rounded-xl p-1">
            {([['active', 'Aktif'], ['inactive', 'Nonaktif'], ['', 'Semua']] as [StatusFilter, string][]).map(([k, label]) => (
              <button
                key={k || 'all'}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={cn('px-3 py-1.5 rounded-lg text-sm font-medium', statusFilter === k ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-500 hover:text-gray-700')}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <EmptyState icon={<Package className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={<Package className="h-12 w-12" />}
            title={items.length === 0 ? 'Master barang masih kosong.' : 'Tidak ada barang yang cocok.'}
            description={items.length === 0 ? 'Tambahkan barang agar PIC bisa memilihnya saat input penerimaan.' : undefined}
            action={items.length === 0 ? <Button size="sm" onClick={() => openForm('new')}><Plus className="h-4 w-4" />Tambah Barang</Button> : undefined}
          />
        ) : (
          <>
            <div className="md:hidden space-y-2">
              {shown.map((i) => (
                <div key={i.id} className={cn('bg-white rounded-2xl border border-gray-100 shadow-sm p-3 flex items-center gap-3', !i.is_active && 'opacity-70')}>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-gray-400">{i.code}{i.category ? ` · ${i.category}` : ''}</p>
                    <p className="text-sm font-semibold text-gray-900 truncate">{i.name}</p>
                    <div className="flex items-center gap-2 mt-1">
                      {activePill(i)}
                      <span className="text-xs text-gray-500">Satuan: {i.unit}{packLabel(i) && ` · ${packLabel(i)}`}</span>
                    </div>
                  </div>
                  {actions(i)}
                </div>
              ))}
            </div>

            <div className="hidden md:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className={adminTheadRow}>
                      <th className={cn(adminTh, 'text-left')}>Kode</th>
                      <th className={cn(adminTh, 'text-left')}>Nama Barang</th>
                      <th className={cn(adminTh, 'text-left')}>Kategori</th>
                      <th className={cn(adminTh, 'text-left')}>Satuan</th>
                      <th className={cn(adminTh, 'text-right')}>Dipakai</th>
                      <th className={cn(adminTh, 'text-center')}>Status</th>
                      <th className={cn(adminTh, 'text-right')}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((i) => (
                      <tr key={i.id} className={cn('border-b border-gray-50 last:border-0', !i.is_active && 'text-gray-400')}>
                        <td className="px-4 py-2.5 font-mono text-xs text-gray-500 whitespace-nowrap">{i.code}</td>
                        <td className="px-4 py-2.5 font-medium text-gray-900">{i.name}</td>
                        <td className="px-4 py-2.5 text-gray-600">{i.category ?? '-'}</td>
                        <td className="px-4 py-2.5 text-gray-600">{i.unit}{packLabel(i) && <span className="block text-xs text-gray-400 whitespace-nowrap">{packLabel(i)}</span>}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">{i.used_count ?? 0}×</td>
                        <td className="px-4 py-2.5 text-center">{activePill(i)}</td>
                        <td className="px-4 py-1.5">{actions(i)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="mt-3 text-xs text-gray-400">
              Barang yang sudah dipakai di transaksi tidak bisa dihapus, hanya dinonaktifkan. Barang nonaktif tidak muncul di form PIC; riwayat lama tetap utuh.
            </p>
          </>
        )}

        <Modal open={editing !== null} onClose={() => !saving && setEditing(null)} title={editing === 'new' ? 'Tambah Barang' : 'Ubah Barang'}>
          <form onSubmit={save} className="space-y-4" noValidate>
            {editing && editing !== 'new' && (
              <p className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
                Kode <b>{editing.code}</b>. Perubahan nama/satuan tidak mengubah transaksi yang sudah tercatat.
              </p>
            )}
            <div>
              <label htmlFor="ri-name" className="block text-sm font-semibold text-gray-700 mb-1.5">Nama Barang<span className="text-red-500 ml-1">*</span></label>
              <input id="ri-name" autoFocus maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="Contoh: Kertas HVS A4 70gr" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ri-cat" className="block text-sm font-semibold text-gray-700 mb-1.5">Kategori <span className="font-normal text-gray-400">(opsional)</span></label>
                <input id="ri-cat" list="ri-cat-list" maxLength={60} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls} placeholder="Contoh: ATK" />
                <datalist id="ri-cat-list">{categories.map((c) => <option key={c} value={c} />)}</datalist>
              </div>
              <div>
                <label htmlFor="ri-unit" className="block text-sm font-semibold text-gray-700 mb-1.5">Satuan<span className="text-red-500 ml-1">*</span></label>
                <input id="ri-unit" list="ri-unit-list" maxLength={30} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputCls} placeholder="pcs, dus, rim..." />
                <datalist id="ri-unit-list">{units.map((u) => <option key={u} value={u} />)}</datalist>
              </div>
            </div>
            <div>
              <label htmlFor="ri-pack" className="block text-sm font-semibold text-gray-700 mb-1.5">Satuan besar <span className="font-normal text-gray-400">(opsional)</span></label>
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <span>1</span>
                <input id="ri-pack" list="ri-unit-list" maxLength={30} value={form.pack_unit} onChange={(e) => setForm({ ...form, pack_unit: e.target.value })} className={cn(inputCls, 'min-w-0')} placeholder="dus" />
                <span>=</span>
                <input id="ri-pack-size" aria-label="Isi satuan besar" type="number" inputMode="decimal" min={0} step="any" value={form.pack_size} onChange={(e) => setForm({ ...form, pack_size: e.target.value })} className={cn(inputCls, 'min-w-0')} placeholder="600" />
                <span className="whitespace-nowrap">{form.unit.trim() || 'satuan'}</span>
              </div>
              <p className="mt-1 text-xs text-gray-400">Jika diisi, PIC bisa memilih input dalam satuan ini. Stok tetap dihitung dalam {form.unit.trim() || 'satuan utama'}.</p>
            </div>
            {formError && <p className="text-sm text-red-600 font-medium">{formError}</p>}
            <div className="flex gap-2">
              <Button type="button" variant="secondary" fullWidth onClick={() => setEditing(null)} disabled={saving}>Batal</Button>
              <Button type="submit" fullWidth loading={saving}>Simpan</Button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          open={deleting !== null}
          onClose={() => setDeleting(null)}
          onConfirm={confirmDelete}
          title="Hapus Barang"
          message={`Hapus "${deleting?.name}" dari master? Barang ini belum pernah dipakai di transaksi.`}
          confirmLabel="Ya, Hapus"
          loading={busyId === deleting?.id}
        />
      </AdminPage>
    </AdminLayout>
  );
}
