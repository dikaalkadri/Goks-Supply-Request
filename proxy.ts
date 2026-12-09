import { NextRequest, NextResponse } from 'next/server';
import { getStaffTokenFromRequest, STAFF_HOME, type StaffRole } from '@/lib/auth/admin-session';

// Role gates (signature check only; pages/APIs re-check the DB where needed):
//   /admin, /admin/*, /api/admin/*          -> warehouse
//   /spv, /spv/*                            -> spv
//   /receiving, /receiving/*, /api/receiving/* -> pic (PIC Penerimaan)
// Logged-out visitors go to the single login page "/".
export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = await getStaffTokenFromRequest(req);
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);

  const apiRole: StaffRole | null = under('/api/admin') ? 'warehouse' : under('/api/receiving') ? 'pic' : null;
  if (apiRole && token?.role !== apiRole) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const pageRole: StaffRole | null = under('/admin') ? 'warehouse' : under('/spv') ? 'spv' : under('/receiving') ? 'pic' : null;
  if (pageRole && token?.role !== pageRole) {
    // Logged in with another role: send to that role's home, else to login
    return NextResponse.redirect(new URL(token ? STAFF_HOME[token.role] : '/', req.url));
  }

  // The old admin PIN page is now just an entry point to the dashboard
  if (pathname === '/admin') return NextResponse.redirect(new URL('/admin/dashboard', req.url));

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/admin', '/admin/:path+', '/api/admin/:path*',
    '/spv', '/spv/:path*',
    '/receiving', '/receiving/:path*', '/api/receiving/:path*',
  ],
};
