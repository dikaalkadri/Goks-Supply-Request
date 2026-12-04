import { NextResponse } from 'next/server';
import { clearOutletSession } from '@/lib/auth/outlet-session';
import { clearAdminSession } from '@/lib/auth/admin-session';

// POST: log out of every role (crew, warehouse, spv)
export async function POST() {
  await clearOutletSession();
  await clearAdminSession();
  return NextResponse.json({ success: true });
}
