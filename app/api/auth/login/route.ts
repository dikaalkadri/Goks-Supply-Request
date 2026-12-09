import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { createAdminClient } from '@/lib/supabase/server';
import {
  setOutletSession, clearOutletSession, isMissingTableError, MAX_FAILED_ATTEMPTS, LOCK_MINUTES,
} from '@/lib/auth/outlet-session';
import {
  setStaffSession, clearAdminSession, STAFF_HOME, CHANGE_PIN_PAGE, type StaffRole,
  isStaffTableMissing, LEGACY_ADMIN_ID, LEGACY_ADMIN_USERNAMES,
} from '@/lib/auth/admin-session';
import { exactUsernamePattern } from '@/lib/auth/username';

const INVALID = 'Username atau password/PIN salah.';

type Supabase = Awaited<ReturnType<typeof createAdminClient>>;
type Table = 'outlet_users' | 'staff_users';

function lockedResponse(lockedUntil: string | null) {
  if (!lockedUntil || new Date(lockedUntil).getTime() <= Date.now()) return null;
  const minutes = Math.ceil((new Date(lockedUntil).getTime() - Date.now()) / 60000);
  return NextResponse.json({ error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${minutes} menit.` }, { status: 429 });
}

async function recordFailure(supabase: Supabase, table: Table, id: string, failedAttempts: number | null) {
  const attempts = (failedAttempts ?? 0) + 1;
  const lock = attempts >= MAX_FAILED_ATTEMPTS;
  await supabase
    .from(table)
    .update({
      failed_attempts: lock ? 0 : attempts,
      locked_until: lock ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : null,
    })
    .eq('id', id);
}

async function recordSuccess(supabase: Supabase, table: Table, id: string) {
  await supabase
    .from(table)
    .update({ failed_attempts: 0, locked_until: null, last_login_at: new Date().toISOString() })
    .eq('id', id);
}

// POST: single login for everyone { username, password }.
// Staff (warehouse/spv, password = PIN) is checked first, then crew (outlet).
// Response: { data: { role, redirect, ... } }
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { username, password } = body as { username?: string; password?: string };

  if (!username?.trim() || !password || password.length > 100) {
    return NextResponse.json({ error: INVALID }, { status: 400 });
  }

  const supabase = await createAdminClient();
  const pattern = exactUsernamePattern(username);

  // ---- Staff: warehouse (admin) / spv --------------------------------------
  const { data: staff, error: staffError } = await supabase
    .from('staff_users')
    .select('*') // must_change_pin exists only after migration_receiving.sql
    .ilike('username', pattern)
    .maybeSingle();

  // Before migration_staff_users.sql: old admin PIN still works (see LEGACY_ADMIN_ID)
  if (isStaffTableMissing(staffError) && LEGACY_ADMIN_USERNAMES.includes(username.trim().toLowerCase())) {
    const { data: setting } = await supabase.from('settings').select('value').eq('key', 'admin_pin_hash').maybeSingle();
    if (!setting || !(await bcrypt.compare(password, setting.value))) {
      return NextResponse.json({ error: INVALID }, { status: 401 });
    }
    await clearOutletSession();
    await setStaffSession({ id: LEGACY_ADMIN_ID, role: 'warehouse', session_version: 1 });
    return NextResponse.json({ data: { role: 'warehouse', name: 'Admin', redirect: STAFF_HOME.warehouse } });
  }

  if (staff) {
    const locked = lockedResponse(staff.locked_until);
    if (locked) return locked;
    if (!(await bcrypt.compare(password, staff.pin_hash))) {
      await recordFailure(supabase, 'staff_users', staff.id, staff.failed_attempts);
      return NextResponse.json({ error: INVALID }, { status: 401 });
    }
    if (!staff.is_active) return NextResponse.json({ error: 'Akun dinonaktifkan.' }, { status: 403 });

    await recordSuccess(supabase, 'staff_users', staff.id);
    await clearOutletSession();
    const role = staff.role as StaffRole;
    await setStaffSession({ id: staff.id, role, session_version: staff.session_version });
    // Initial / reset PIN: change it first, then continue to the role's home
    const redirect = staff.must_change_pin ? CHANGE_PIN_PAGE : STAFF_HOME[role];
    return NextResponse.json({ data: { role, name: staff.name, redirect } });
  }

  // ---- Crew (outlet account) ------------------------------------------------
  const { data: user, error } = await supabase
    .from('outlet_users')
    .select('id, outlet_id, password_hash, is_active, session_version, failed_attempts, locked_until, outlet:outlets(name, is_active)')
    .ilike('username', pattern)
    .maybeSingle();

  if (isMissingTableError(error)) {
    return NextResponse.json({ error: 'Fitur login outlet belum diaktifkan.' }, { status: 503 });
  }
  if (error || !user) {
    return NextResponse.json({ error: INVALID }, { status: 401 });
  }

  const locked = lockedResponse(user.locked_until);
  if (locked) return locked;

  if (!(await bcrypt.compare(password, user.password_hash))) {
    await recordFailure(supabase, 'outlet_users', user.id, user.failed_attempts);
    return NextResponse.json({ error: INVALID }, { status: 401 });
  }

  const outlet = user.outlet as unknown as { name: string; is_active: boolean } | null;
  if (!user.is_active) {
    return NextResponse.json({ error: 'Akun dinonaktifkan. Hubungi admin.' }, { status: 403 });
  }
  if (!outlet?.is_active) {
    return NextResponse.json({ error: 'Outlet dinonaktifkan. Hubungi admin.' }, { status: 403 });
  }

  await recordSuccess(supabase, 'outlet_users', user.id);
  await clearAdminSession();
  await setOutletSession(user);
  return NextResponse.json({
    data: { role: 'crew', outlet_id: user.outlet_id, outlet_name: outlet.name, redirect: '/requests' },
  });
}
