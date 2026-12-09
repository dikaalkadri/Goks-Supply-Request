'use client';

import { useEffect, useState } from 'react';
import { BarChart3, LogOut } from 'lucide-react';
import Button from '@/components/ui/Button';

/**
 * SPV home. Placeholder until the SPV KPI dashboard (developed separately) is
 * merged in: replace this page, or redirect from here to it. Access is limited
 * to role "spv" by proxy.ts.
 */
export default function SpvHomePage() {
  const [name, setName] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d.staff?.must_change_pin) window.location.replace('/change-pin');
        else setName(d.staff?.name ?? '');
      })
      .catch(() => {});
  }, []);

  const logout = async () => {
    setLoggingOut(true);
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/';
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-gray-100 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary-600 rounded-lg overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Logo" className="w-full h-full object-cover" />
            </div>
            <span className="font-bold text-gray-900 text-sm">Dashboard SPV</span>
          </div>
          <Button variant="ghost" size="sm" onClick={logout} loading={loggingOut}>
            {!loggingOut && <LogOut className="h-4 w-4" />} Keluar
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-gray-100 shadow-sm p-8 text-center">
          <div className="w-16 h-16 rounded-2xl bg-primary-50 flex items-center justify-center mx-auto mb-4">
            <BarChart3 className="h-8 w-8 text-primary-600" />
          </div>
          <h1 className="text-xl font-bold text-gray-900">{name ? `Halo, ${name}` : 'Halo, SPV'}</h1>
          <p className="text-sm text-gray-500 mt-2">
            Dashboard KPI SPV sedang disiapkan dan akan segera tersedia di halaman ini.
          </p>
        </div>
      </main>
    </div>
  );
}
