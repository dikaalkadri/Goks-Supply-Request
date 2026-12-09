'use client';

import { useEffect, useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';

/**
 * Required after the first login (initial PIN) or after an admin reset the
 * PIN. Any staff role (warehouse, spv, pic) can also use it voluntarily.
 */
export default function ChangePinPage() {
  const [me, setMe] = useState<{ name: string; must_change_pin: boolean; home: string } | null>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (!d.staff) window.location.replace('/');
        else setMe(d.staff);
      })
      .catch(() => window.location.replace('/'));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{4,12}$/.test(newPin)) return setError('PIN baru harus 4–12 digit angka.');
    if (newPin !== confirmPin) return setError('Konfirmasi PIN tidak cocok.');
    setSaving(true);
    try {
      const res = await fetch('/api/auth/change-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_pin: currentPin, new_pin: newPin }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengganti PIN.');
      window.location.href = json.home ?? me?.home ?? '/';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti PIN.');
      setSaving(false);
    }
  };

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/';
  };

  if (!me) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="w-16 h-16 bg-primary-100 rounded-2xl flex items-center justify-center mx-auto mb-3 border border-primary-200/60">
            <KeyRound className="h-8 w-8 text-primary-700" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Ganti PIN</h1>
          <p className="text-sm text-gray-500 mt-1">
            {me.must_change_pin
              ? `Halo ${me.name}, demi keamanan ganti PIN awal Anda sebelum melanjutkan.`
              : `Halo ${me.name}, ganti PIN akun Anda.`}
          </p>
        </div>

        <form onSubmit={submit} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <Input label="PIN Saat Ini" type="password" inputMode="numeric" autoComplete="current-password" value={currentPin} onChange={(e) => setCurrentPin(e.target.value)} required />
          <Input label="PIN Baru" type="password" inputMode="numeric" autoComplete="new-password" value={newPin} onChange={(e) => setNewPin(e.target.value)} placeholder="4–12 digit angka" required />
          <Input label="Konfirmasi PIN Baru" type="password" inputMode="numeric" autoComplete="new-password" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value)} required />
          {error && <p className="text-sm text-red-600 font-medium">{error}</p>}
          <Button type="submit" fullWidth size="lg" loading={saving}>Simpan PIN Baru</Button>
          {me.must_change_pin ? (
            <button type="button" onClick={logout} className="w-full flex items-center justify-center gap-1.5 text-sm text-gray-500 hover:text-gray-700">
              <LogOut className="h-4 w-4" /> Keluar
            </button>
          ) : (
            <button type="button" onClick={() => { window.location.href = me.home; }} className="w-full text-sm text-gray-500 hover:text-gray-700">
              Batal
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
