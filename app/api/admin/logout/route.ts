import { NextResponse } from 'next/server';
import { clearAdminSession } from '@/lib/auth/admin-session';
import { clearOutletSession } from '@/lib/auth/outlet-session';

export async function POST() {
  await clearAdminSession();
  await clearOutletSession();
  return NextResponse.json({ success: true });
}
