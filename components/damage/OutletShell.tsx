'use client';

import PublicNav from '@/components/layout/PublicNav';
import PublicMenuCards from '@/components/layout/PublicMenuCards';
import { useRequireOutlet, type ClientOutletSession } from '@/lib/auth/use-outlet-session';

/**
 * Page frame for outlet-only pages: nav + menu cards, and a spinner until the
 * login session is known (logged-out visitors are sent to the login page).
 */
export default function OutletShell({
  children,
  showMenu = true,
  onCurrentMenuClick,
}: {
  children: (session: ClientOutletSession) => React.ReactNode;
  showMenu?: boolean;
  onCurrentMenuClick?: () => void;
}) {
  const { loading, session } = useRequireOutlet();

  if (loading || !session) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-primary-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Memeriksa sesi...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PublicNav />
      <main className="max-w-5xl mx-auto px-4 py-6">
        {showMenu && <PublicMenuCards className="mb-6" onCurrentClick={onCurrentMenuClick} />}
        {children(session)}
      </main>
    </div>
  );
}
