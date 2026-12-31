'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils/cn';

const TABS = [
  { href: '/admin/receiving', label: 'Overview' },
  { href: '/admin/receiving/history', label: 'Riwayat Penerimaan' },
  { href: '/admin/receiving/out', label: 'Barang Keluar' },
  { href: '/admin/receiving/reject', label: 'Barang Reject' },
  { href: '/admin/receiving/stock', label: 'Stok Barang' },
  { href: '/admin/receiving/items', label: 'Master Barang Kantor' },
  { href: '/admin/receiving/activity', label: 'Log Aktivitas' },
];

/** Sub-navigation for the Penerimaan Kantor module in the admin panel. */
export default function AdminReceivingTabs() {
  const pathname = usePathname();
  const active = TABS.filter((t) => pathname === t.href || pathname.startsWith(`${t.href}/`)).pop()?.href;
  // A transaction detail (/admin/receiving/<id>) belongs to Riwayat
  const current = active === '/admin/receiving' && pathname !== '/admin/receiving' ? '/admin/receiving/history' : active;

  // Phones: the tabs scroll sideways, so bring the current one into view
  const activeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => { activeRef.current?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [current]);

  return (
    <nav aria-label="Menu penerimaan kantor" className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-5 overflow-x-auto">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          ref={current === t.href ? activeRef : undefined}
          aria-current={current === t.href ? 'page' : undefined}
          className={cn(
            'px-3 sm:px-4 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors',
            current === t.href ? 'bg-white text-primary-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
