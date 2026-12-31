'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, PackagePlus, PackageMinus, Boxes, History, ChevronDown, KeyRound, LogOut, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

const tabs = [
  { href: '/receiving', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/receiving/new', label: 'Input Penerimaan', icon: PackagePlus },
  { href: '/receiving/out', label: 'Barang Keluar', icon: PackageMinus },
  { href: '/receiving/stock', label: 'Stok Masuk', icon: Boxes },
  { href: '/receiving/history', label: 'Riwayat', icon: History },
];

export interface PicMe {
  id: string;
  name: string;
  username: string;
}

/**
 * Frame for PIC Penerimaan pages. proxy.ts already limits /receiving to the
 * pic role; this also sends an account with an initial PIN to /change-pin.
 */
export default function PicShell({ children }: { children: (me: PicMe) => React.ReactNode }) {
  const pathname = usePathname();
  const [me, setMe] = useState<PicMe | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        const s = d.staff;
        if (!s || s.role !== 'pic') window.location.replace('/');
        else if (s.must_change_pin) window.location.replace('/change-pin');
        else setMe(s);
      })
      .catch(() => window.location.replace('/'));
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuOpen]);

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

  // Longest matching tab is active (so /receiving/123 highlights nothing wrongly)
  const active = tabs.filter((t) => pathname === t.href || (t.href !== '/receiving' && pathname.startsWith(`${t.href}/`))).pop()?.href
    ?? (pathname === '/receiving' ? '/receiving' : null);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-gray-100 shadow-sm sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <Link href="/receiving" className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 bg-primary-600 rounded-lg overflow-hidden flex-shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Logo" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-gray-900 text-sm leading-tight truncate">Penerimaan Barang Kantor</p>
              <p className="text-[11px] text-gray-400 leading-tight">Warehouse Goks!</p>
            </div>
          </Link>
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-sm font-medium text-primary-700 bg-primary-50 hover:bg-primary-100"
              aria-expanded={menuOpen}
            >
              <UserRound className="h-4 w-4" />
              <span className="max-w-[8rem] truncate">{me.name}</span>
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', menuOpen && 'rotate-180')} />
            </button>
            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden z-40">
                <div className="px-3 py-2.5 border-b border-gray-100">
                  <p className="text-xs text-gray-500">PIC Penerimaan</p>
                  <p className="text-sm font-semibold text-gray-900 truncate">{me.name} (@{me.username})</p>
                </div>
                <Link href="/change-pin" className="flex items-center gap-2.5 px-3 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
                  <KeyRound className="h-4 w-4" /> Ganti PIN
                </Link>
                <button type="button" onClick={logout} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-red-600 hover:bg-red-50 border-t border-gray-100">
                  <LogOut className="h-4 w-4" /> Keluar
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-5">
        <nav aria-label="Menu penerimaan" className="grid grid-cols-3 lg:grid-cols-5 gap-2 mb-5">
          {tabs.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active === href ? 'page' : undefined}
              className={cn(
                'flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 rounded-xl border px-2 py-2.5 text-xs sm:text-sm font-semibold transition-colors text-center',
                active === href ? 'bg-primary-600 border-primary-600 text-white shadow-md shadow-primary-200' : 'bg-white border-gray-100 text-gray-700 hover:border-primary-200'
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </nav>
        {children(me)}
      </main>
    </div>
  );
}
