import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { getStaffSession, STAFF_ROLES, type StaffRole } from '@/lib/auth/admin-session';
import { hashPin, PIN_RE, PIN_RULE } from '@/lib/auth/pin';
import { isUsernameTaken } from '@/lib/auth/username';
import { isMissingTableError } from '@/lib/auth/outlet-session';
import { STAFF_COLUMNS, USERNAME_RE, USERNAME_RULE } from '@/lib/auth/staff';


// GET: all staff accounts (warehouse/spv) + the id of the logged-in one
export async function GET() {
  const supabase = await createAdminClient();
  const [{ data, error }, me] = await Promise.all([
    supabase.from('staff_users').select(STAFF_COLUMNS).order('role').order('username'),
    getStaffSession(),
  ]);
  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ error: 'Jalankan migration_receiving.sql terlebih dahulu.' }, { status: 503 });
    }
    return NextResponse.json({ error: 'Gagal memuat akun.' }, { status: 500 });
  }
  return NextResponse.json({ data, me: me?.id ?? null });
}

// POST: { username, name, role, pin }
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
  const role = body.role as StaffRole;
  const pin = typeof body.pin === 'string' ? body.pin : '';

  if (!USERNAME_RE.test(username)) return NextResponse.json({ error: USERNAME_RULE }, { status: 400 });
  if (!name) return NextResponse.json({ error: 'Nama wajib diisi.' }, { status: 400 });
  if (!STAFF_ROLES.includes(role)) return NextResponse.json({ error: 'Role tidak valid.' }, { status: 400 });
  if (!PIN_RE.test(pin)) return NextResponse.json({ error: PIN_RULE }, { status: 400 });

  const supabase = await createAdminClient();
  if (await isUsernameTaken(supabase, username)) {
    return NextResponse.json({ error: 'Username sudah dipakai akun lain (crew atau staff).' }, { status: 409 });
  }

  const { data, error } = await supabase
    .from('staff_users')
    // New accounts must replace the PIN given by the admin on first login
    .insert({ username, name, role, pin_hash: await hashPin(pin), must_change_pin: true })
    .select(STAFF_COLUMNS)
    .single();
  if (error) {
    if (error.code === '23505') return NextResponse.json({ error: 'Username sudah dipakai.' }, { status: 409 });
    return NextResponse.json({ error: 'Gagal membuat akun.' }, { status: 500 });
  }
  return NextResponse.json({ data }, { status: 201 });
}
