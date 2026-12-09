'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, KeyRound, Trash2, Lock, Unlock, UserCog } from 'lucide-react';
import toast from 'react-hot-toast';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPage, { adminTh, adminTheadRow } from '@/components/admin/AdminPage';
import Modal from '@/components/ui/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { LoadingState, EmptyState } from '@/components/ui/States';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';

type Role = 'warehouse' | 'spv' | 'pic';
const ROLE_LABEL: Record<Role, string> = { warehouse: 'Warehouse (Admin)', spv: 'SPV', pic: 'PIC Penerimaan' };
const ROLE_STYLE: Record<Role, string> = {
  warehouse: 'bg-primary-50 text-primary-700 border-primary-200',
  spv: 'bg-sky-50 text-sky-700 border-sky-200',
  pic: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

interface StaffUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  is_active: boolean;
  must_change_pin?: boolean;
  locked_until: string | null;
  last_login_at: string | null;
}

type FormState = { mode: 'create' | 'edit'; id?: string; name: string; username: string; role: Role; pin: string };

export default function AdminStaffPage() {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [meId, setMeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [pinFor, setPinFor] = useState<StaffUser | null>(null);
  const [newPin, setNewPin] = useState('');
  const [deleteFor, setDeleteFor] = useState<StaffUser | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0); // 'now' for lock checks, taken when data loads

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/staff', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat akun.');
      setUsers(json.data ?? []);
      setMeId(json.me);
      setLoadedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat akun.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const call = async (url: string, method: string, body?: unknown, okMsg?: string) => {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan.');
      if (okMsg) toast.success(okMsg);
      await load();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Gagal menyimpan.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const ok = form.mode === 'create'
      ? await call('/api/admin/staff', 'POST', { name: form.name, username: form.username, role: form.role, pin: form.pin }, 'Akun dibuat.')
      : await call(`/api/admin/staff/${form.id}`, 'PATCH', { name: form.name, username: form.username, role: form.role }, 'Akun diperbarui.');
    if (ok) setForm(null);
  };

  const submitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinFor) return;
    if (await call(`/api/admin/staff/${pinFor.id}`, 'PATCH', { pin: newPin }, `PIN ${pinFor.username} diganti.`)) {
      setPinFor(null);
      setNewPin('');
    }
  };

  const isLocked = (u: StaffUser) => Boolean(u.locked_until && new Date(u.locked_until).getTime() > loadedAt);

  const actions = (u: StaffUser) => {
    const self = u.id === meId;
    return (
      <div className="flex items-center gap-1 justify-end">
        <button type="button" title="Ubah" onClick={() => setForm({ mode: 'edit', id: u.id, name: u.name, username: u.username, role: u.role, pin: '' })} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
          <Pencil className="h-4 w-4" />
        </button>
        {!self && (
          <button type="button" title="Ganti PIN" onClick={() => { setPinFor(u); setNewPin(''); }} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500">
            <KeyRound className="h-4 w-4" />
          </button>
        )}
        {isLocked(u) && (
          <button type="button" title="Buka kunci" onClick={() => call(`/api/admin/staff/${u.id}`, 'PATCH', { unlock: true }, 'Kunci dibuka.')} className="p-1.5 rounded-lg hover:bg-amber-50 text-amber-600">
            <Unlock className="h-4 w-4" />
          </button>
        )}
        {!self && (
          <button
            type="button"
            onClick={() => call(`/api/admin/staff/${u.id}`, 'PATCH', { is_active: !u.is_active }, u.is_active ? 'Akun dinonaktifkan.' : 'Akun diaktifkan.')}
            className={cn('px-2 py-1 rounded-lg text-xs font-medium', u.is_active ? 'text-gray-500 hover:bg-gray-100' : 'text-green-700 hover:bg-green-50')}
          >
            {u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
          </button>
        )}
        {!self && (
          <button type="button" title="Hapus" onClick={() => setDeleteFor(u)} className="p-1.5 rounded-lg hover:bg-red-50 text-red-500">
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  };

  const badges = (u: StaffUser) => (
    <div className="flex flex-wrap items-center gap-1">
      <span className={cn('px-2 py-0.5 rounded-full text-xs font-semibold border', ROLE_STYLE[u.role])}>{ROLE_LABEL[u.role]}</span>
      {!u.is_active && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-500">Nonaktif</span>}
      {isLocked(u) && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 inline-flex items-center gap-1"><Lock className="h-3 w-3" />Terkunci</span>}
      {u.must_change_pin && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-orange-50 text-orange-700">Belum ganti PIN</span>}
      {u.id === meId && <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-green-50 text-green-700">Anda</span>}
    </div>
  );

  return (
    <AdminLayout>
      <AdminPage
        title="Akun Staff"
        subtitle="Atur hak akses lewat role: Warehouse → panel admin, SPV → dashboard SPV, PIC Penerimaan → penerimaan barang kantor. Semua login dengan username + PIN; PIN awal wajib diganti saat login pertama."
        actions={
          <Button size="sm" onClick={() => setForm({ mode: 'create', name: '', username: '', role: 'warehouse', pin: '' })}>
            <Plus className="h-4 w-4" /> Tambah Akun
          </Button>
        }
      >
        {loading ? (
          <LoadingState />
        ) : error ? (
          <EmptyState icon={<UserCog className="h-12 w-12" />} title={error} action={<Button size="sm" variant="secondary" onClick={load}>Coba Lagi</Button>} />
        ) : users.length === 0 ? (
          <EmptyState icon={<UserCog className="h-12 w-12" />} title="Belum ada akun." />
        ) : (
          <>
            <div className="lg:hidden space-y-3">
              {users.map((u) => (
                <div key={u.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
                  <p className="font-semibold text-gray-900">{u.name}</p>
                  <p className="text-sm text-gray-500 mb-2">@{u.username}</p>
                  {badges(u)}
                  <p className="text-xs text-gray-400 mt-2">Login terakhir: {u.last_login_at ? formatDateTime(u.last_login_at) : '-'}</p>
                  <div className="mt-2 border-t border-gray-50 pt-2">{actions(u)}</div>
                </div>
              ))}
            </div>
            <div className="hidden lg:block bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className={adminTheadRow}>
                    <th className={cn(adminTh, 'text-left')}>Nama</th>
                    <th className={cn(adminTh, 'text-left')}>Username</th>
                    <th className={cn(adminTh, 'text-left')}>Role & Status</th>
                    <th className={cn(adminTh, 'text-left')}>Login Terakhir</th>
                    <th className={cn(adminTh, 'text-right')}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b border-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-900">{u.name}</td>
                      <td className="px-4 py-3 text-gray-600">{u.username}</td>
                      <td className="px-4 py-3">{badges(u)}</td>
                      <td className="px-4 py-3 text-gray-500 text-xs">{u.last_login_at ? formatDateTime(u.last_login_at) : '-'}</td>
                      <td className="px-4 py-3">{actions(u)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </AdminPage>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.mode === 'create' ? 'Tambah Akun' : 'Ubah Akun'}>
        {form && (
          <form onSubmit={submitForm} className="space-y-4">
            <Input label="Nama" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: Budi Warehouse" />
            <Input label="Username" required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="Contoh: warehouse2" hint="Dipakai untuk login. Tidak boleh sama dengan username outlet." />
            <div>
              <p className="block text-sm font-semibold text-gray-700 mb-1.5">Role<span className="text-red-500 ml-1">*</span></p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={form.mode === 'edit' && form.id === meId}
                    onClick={() => setForm({ ...form, role: r })}
                    className={cn(
                      'px-3 py-2.5 rounded-xl border text-sm font-semibold transition-colors disabled:opacity-50',
                      form.role === r ? 'border-primary-500 bg-primary-50 text-primary-800' : 'border-gray-200 text-gray-600 hover:border-primary-200'
                    )}
                  >
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
            {form.mode === 'create' && (
              <Input label="PIN" required type="password" inputMode="numeric" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} placeholder="4–12 digit angka" hint="PIN awal; pemilik akun wajib menggantinya saat login pertama." />
            )}
            <div className="flex gap-2 pt-2">
              <Button type="button" variant="secondary" fullWidth onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" fullWidth loading={busy}>Simpan</Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={pinFor !== null} onClose={() => setPinFor(null)} title={`Ganti PIN ${pinFor?.username ?? ''}`} size="sm">
        <form onSubmit={submitPin} className="space-y-4">
          <Input label="PIN Baru" required type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder="4–12 digit angka" hint="Akun ini otomatis keluar dari semua perangkat dan wajib mengganti PIN saat login berikutnya." />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" fullWidth onClick={() => setPinFor(null)}>Batal</Button>
            <Button type="submit" fullWidth loading={busy}>Simpan PIN</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={async () => { if (deleteFor && (await call(`/api/admin/staff/${deleteFor.id}`, 'DELETE', undefined, 'Akun dihapus.'))) setDeleteFor(null); }}
        loading={busy}
        title="Hapus Akun"
        message={`Akun ${deleteFor?.username ?? ''} akan dihapus permanen dan tidak bisa login lagi.`}
        confirmLabel="Ya, Hapus"
      />
    </AdminLayout>
  );
}
