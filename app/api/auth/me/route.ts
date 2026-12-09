import { NextResponse } from 'next/server';
import { getOutletSession } from '@/lib/auth/outlet-session';
import { getStaffSession, STAFF_HOME } from '@/lib/auth/admin-session';

// GET: who is logged in.
//   data  = the crew/outlet session (or null) — kept for existing callers
//   staff = the warehouse/spv session (or null), with its home page
export async function GET() {
  const [session, staff] = await Promise.all([getOutletSession(), getStaffSession()]);
  return NextResponse.json(
    {
      data: session && { username: session.username, outlet_id: session.outlet_id, outlet_name: session.outlet_name },
      staff: staff && { ...staff, must_change_pin: staff.mustChangePin, home: STAFF_HOME[staff.role] },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
