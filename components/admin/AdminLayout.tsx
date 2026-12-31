'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard, FileText, Package, Building2, Settings, LogOut, Menu, X, ShoppingCart, Users,
  ClipboardList, PackageX, UserCog, PackageCheck, ChevronDown, Store, Gauge, History, Boxes, ScrollText,
  BarChart3, PackageMinus, Warehouse, type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import AdminNotificationBell from '@/components/admin/AdminNotificationBell';

interface NavLink { href: string; label: string; icon: LucideIcon; soon?: boolean }
interface NavGroup { key: string; label: string; hint: string; icon: LucideIcon; items: NavLink[] }

const TOP: NavLink = { href: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard };

/** Menus grouped by who they serve: crew/outlet, PIC penerimaan, SPV, system. */
const GROUPS: NavGroup[] = [
  {
    key: 'crew',
    label: 'Crew & Outlet',
    hint: 'Permintaan barang dari outlet',
    icon: Store,
    items: [
      { href: '/admin/requests', label: 'Permintaan', icon: FileText },
      { href: '/admin/damage-reports', label: 'Laporan Kerusakan', icon: PackageX },
      { href: '/admin/purchase-history', label: 'Riwayat Pembelian', icon: ClipboardList },
      { href: '/admin/items', label: 'Master Barang', icon: Package },
      { href: '/admin/outlets', label: 'Outlet', icon: Building2 },
      { href: '/admin/users', label: 'Akun Outlet', icon: Users },
    ],
  },
  {
    key: 'pic',
    label: 'PIC Penerimaan',
    hint: 'Barang masuk, keluar, dan reject di kantor',
    icon: PackageCheck,
    items: [
      { href: '/admin/receiving', label: 'Overview', icon: Gauge },
      { href: '/admin/receiving/history', label: 'Riwayat Penerimaan', icon: History },
      { href: '/admin/receiving/out', label: 'Barang Keluar', icon: PackageMinus },
      { href: '/admin/receiving/reject', label: 'Barang Reject', icon: PackageX },
      { href: '/admin/receiving/stock', label: 'Stok Barang', icon: Warehouse },
      { href: '/admin/receiving/items', label: 'Master Barang Kantor', icon: Boxes },
      { href: '/admin/receiving/activity', label: 'Log Aktivitas', icon: ScrollText },
    ],
  },
  {
    key: 'spv',
    label: 'SPV',
    hint: 'Dashboard KPI supervisor',
    icon: BarChart3,
    items: [{ href: '#spv-kpi', label: 'Dashboard KPI', icon: Gauge, soon: true }],
  },
  {
    key: 'system',
    label: 'Sistem',
    hint: 'Akun & pengaturan',
    icon: Settings,
    items: [
      { href: '/admin/staff', label: 'Akun Staff', icon: UserCog },
      { href: '/admin/settings', label: 'Pengaturan', icon: Settings },
    ],
  },
];

const ALL_LINKS = [TOP, ...GROUPS.flatMap((g) => g.items)].filter((l) => !l.soon);

/** The menu entry for a path: the longest matching href (a transaction detail counts as Riwayat). */
function activeHref(pathname: string): string | null {
  const match = ALL_LINKS
    .filter((l) => pathname === l.href || pathname.startsWith(`${l.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
  if (match === '/admin/receiving' && pathname !== match) return '/admin/receiving/history';
  return match;
}

const STORAGE_KEY = 'admin-nav-collapsed';

function NavTree({ pathname, onNavigate, dark = true }: { pathname: string; onNavigate?: () => void; dark?: boolean }) {
  const active = activeHref(pathname);
  const [collapsed, setCollapsed] = useState<string[]>([]);

  useEffect(() => {
    try { setCollapsed(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')); } catch { /* ignore */ }
  }, []);

  const toggle = (key: string) => setCollapsed((c) => {
    const next = c.includes(key) ? c.filter((k) => k !== key) : [...c, key];
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  const linkCls = (on: boolean) => cn(
    'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all',
    on ? 'bg-primary-600 text-white' : dark ? 'text-gray-400 hover:text-white hover:bg-white/10' : 'text-gray-300 hover:text-white hover:bg-white/10'
  );

  return (
    <div className="space-y-1">
      <Link href={TOP.href} onClick={onNavigate} className={linkCls(active === TOP.href)}>
        <TOP.icon className="h-4 w-4 flex-shrink-0" />
        {TOP.label}
      </Link>

      {GROUPS.map((g) => {
        const hasActive = g.items.some((i) => i.href === active);
        // The group holding the current page always stays open
        const open = hasActive || !collapsed.includes(g.key);
        return (
          <div key={g.key} className="pt-2">
            <button
              type="button"
              onClick={() => toggle(g.key)}
              aria-expanded={open}
              title={g.hint}
              className="w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-[11px] font-semibold uppercase tracking-wider text-gray-500 hover:text-gray-300"
            >
              <g.icon className={cn('h-3.5 w-3.5 flex-shrink-0', hasActive && 'text-primary-400')} />
              <span className="flex-1 text-left">{g.label}</span>
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', !open && '-rotate-90')} />
            </button>
            {open && (
              <div className="mt-0.5 ml-3 pl-2 border-l border-white/10 space-y-0.5">
                {g.items.map((i) => i.soon ? (
                  <span key={i.href} className="flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium text-gray-600 cursor-default" title="Sedang dikembangkan">
                    <i.icon className="h-4 w-4 flex-shrink-0" />
                    <span className="flex-1">{i.label}</span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/5 text-gray-500">Segera</span>
                  </span>
                ) : (
                  <Link
                    key={i.href}
                    href={i.href}
                    onClick={onNavigate}
                    aria-current={active === i.href ? 'page' : undefined}
                    className={linkCls(active === i.href)}
                  >
                    <i.icon className="h-4 w-4 flex-shrink-0" />
                    {i.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface AdminLayoutProps {
  children: React.ReactNode;
}

export default function AdminLayout({ children }: AdminLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [me, setMe] = useState<{ name: string; username: string } | null>(null);

  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        // An account still on its initial PIN must change it first
        if (d.staff?.must_change_pin) window.location.replace('/change-pin');
        else setMe(d.staff ?? null);
      })
      .catch(() => {});
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex flex-col w-60 bg-slate-900 text-white fixed h-full">
        <div className="p-5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Logo" className="w-full h-full object-cover" />
            </div>
            <div>
              <p className="font-bold text-sm leading-tight">Goks! Supply Request</p>
              <p className="text-xs text-gray-400 truncate">{me ? `${me.name} · Warehouse` : 'Admin Panel'}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto" aria-label="Menu admin">
          <NavTree pathname={pathname} />
        </nav>

        <div className="p-3 border-t border-white/10 space-y-0.5">
          <AdminNotificationBell variant="sidebar" />
          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-gray-400 hover:text-white hover:bg-red-600/20 w-full transition-all"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
          <Link
            href="/"
            target="_blank"
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-gray-500 hover:text-gray-300 w-full transition-all"
          >
            <ShoppingCart className="h-4 w-4" />
            Lihat Halaman Publik
          </Link>
        </div>
      </aside>

      {/* Mobile Header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-30 bg-slate-900 text-white">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-primary-600 rounded-lg flex items-center justify-center overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Logo" className="w-full h-full object-cover" />
            </div>
            <span className="font-bold text-sm">Admin Panel</span>
          </div>
          <div className="flex items-center gap-1">
            <AdminNotificationBell variant="icon" />
            <button onClick={() => setMobileOpen(!mobileOpen)} className="p-1.5 hover:bg-white/10 rounded-lg" aria-label="Menu">
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-white/10 p-3 max-h-[calc(100vh-56px)] overflow-y-auto">
            <NavTree pathname={pathname} onNavigate={() => setMobileOpen(false)} dark={false} />
            <button
              onClick={handleLogout}
              className="mt-3 flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-400 hover:bg-red-600/20 w-full transition-all"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      <main className="flex-1 min-w-0 lg:ml-60 pt-14 lg:pt-0 min-h-screen">
        {children}
      </main>
    </div>
  );
}
