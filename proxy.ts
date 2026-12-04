import { NextRequest, NextResponse } from 'next/server';
import { getStaffTokenFromRequest, STAFF_HOME } from '@/lib/auth/admin-session';

// Role gates (signature check only; pages/APIs re-check the DB where needed):
//   /admin, /admin/*, /api/admin/*  -> warehouse
//   /spv, /spv/*                    -> spv
// Logged-out visitors go to the single login page "/".
export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = await getStaffTokenFromRequest(req);

  const isAdminApi = pathname.startsWith('/api/admin/');
  const isAdminPage = pathname === '/admin' || pathname.startsWith('/admin/');
  const isSpvPage = pathname === '/spv' || pathname.startsWith('/spv/');

  if (isAdminApi && token?.role !== 'warehouse') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const required = isAdminPage ? 'warehouse' : isSpvPage ? 'spv' : null;
  if (required && token?.role !== required) {
    // Logged in with another role: send to that role's home, else to login
    return NextResponse.redirect(new URL(token ? STAFF_HOME[token.role] : '/', req.url));
  }

  // The old admin PIN page is now just an entry point to the dashboard
  if (pathname === '/admin') return NextResponse.redirect(new URL('/admin/dashboard', req.url));

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin', '/admin/:path+', '/api/admin/:path*', '/spv', '/spv/:path*'],
};
