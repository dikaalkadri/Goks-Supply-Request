import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { getStaffSession, STAFF_ROLES, type StaffRole } from '@/lib/auth/admin-session';
import { hashPin, PIN_RE, PIN_RULE } from '@/lib/auth/pin';
import { isUsernameTaken } from '@/lib/auth/username';
import { STAFF_COLUMNS, USERNAME_RE, USERNAME_RULE } from '@/lib/auth/staff';

type Params = { params: Promise<{ id: string }> };
type Supabase = Awaited<ReturnType<typeof createAdminClient>>;

/** Other active warehouse accounts besides `id` (there must always be one). */
async function otherActiveWarehouses(supabase: Supabase, id: string): Promise<number> {
  const { count } = await supabase
    .from('staff_users')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'warehouse')
    .eq('is_active', true)
    .neq('id', id);
  return count ?? 0;
}

// PATCH: { name?, username?, role?, is_active?, pin?, unlock?: true }
// A new PIN or deactivation logs the account out everywhere (session_version + 1).
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const supabase = await createAdminClient();
  const me = await getStaffSession();

  const { data: target } = await supabase
    .from('staff_users')
    .select('id, role, is_active, session_version')
    .eq('id', id)
    .maybeSingle();
  if (!target) return NextResponse.json({ error: 'Akun tidak ditemukan.' }, { status: 404 });

  const update: Record<string, unknown> = {};
  let bumpSession = false;

  if (body.name !== undefined) {
    const name = String(body.name).trim().slice(0, 100);
    if (!name) return NextResponse.json({ error: 'Nama wajib diisi.' }, { status: 400 });
    update.name = name;
  }
  if (body.username !== undefined) {
    const username = String(body.username).trim();
    if (!USERNAME_RE.test(username)) return NextResponse.json({ error: USERNAME_RULE }, { status: 400 });
    if (await isUsernameTaken(supabase, username, { table: 'staff_users', id })) {
      return NextResponse.json({ error: 'Username sudah dipakai akun lain (crew atau staff).' }, { status: 409 });
    }
    update.username = username;
  }
  if (body.role !== undefined && body.role !== target.role) {
    if (!STAFF_ROLES.includes(body.role as StaffRole)) return NextResponse.json({ error: 'Role tidak valid.' }, { status: 400 });
    if (me?.id === id) return NextResponse.json({ error: 'Tidak bisa mengubah role akun sendiri.' }, { status: 400 });
    if (target.role === 'warehouse' && (await otherActiveWarehouses(supabase, id)) === 0) {
      return NextResponse.json({ error: 'Harus ada minimal satu akun warehouse aktif.' }, { status: 400 });
    }
    update.role = body.role;
    bumpSession = true;
  }
  if (body.is_active !== undefined) {
    const active = Boolean(body.is_active);
    if (!active) {
      if (me?.id === id) return NextResponse.json({ error: 'Tidak bisa menonaktifkan akun sendiri.' }, { status: 400 });
      if (target.role === 'warehouse' && (await otherActiveWarehouses(supabase, id)) === 0) {
        return NextResponse.json({ error: 'Harus ada minimal satu akun warehouse aktif.' }, { status: 400 });
      }
      bumpSession = true;
    }
    update.is_active = active;
  }
  if (body.pin !== undefined) {
    const pin = String(body.pin);
    if (!PIN_RE.test(pin)) return NextResponse.json({ error: PIN_RULE }, { status: 400 });
    update.pin_hash = await hashPin(pin);
    update.failed_attempts = 0;
    update.locked_until = null;
    // Own PIN is changed in Pengaturan (keeps this device logged in). A PIN
    // set by the admin for someone else must be replaced at their next login.
    if (me?.id !== id) {
      bumpSession = true;
      update.must_change_pin = true;
    }
  }
  if (body.unlock) {
    update.failed_attempts = 0;
    update.locked_until = null;
  }
  if (bumpSession) update.session_version = target.session_version + 1;

  if (Object.keys(update).length === 0) return NextResponse.json({ error: 'Tidak ada perubahan.' }, { status: 400 });

  const { data, error } = await supabase.from('staff_users').update(update).eq('id', id).select(STAFF_COLUMNS).single();
  if (error) {
    if (error.code === '23505') return NextResponse.json({ error: 'Username sudah dipakai.' }, { status: 409 });
    return NextResponse.json({ error: 'Gagal memperbarui akun.' }, { status: 500 });
  }
  return NextResponse.json({ data });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const supabase = await createAdminClient();
  const me = await getStaffSession();
  if (me?.id === id) return NextResponse.json({ error: 'Tidak bisa menghapus akun sendiri.' }, { status: 400 });

  const { data: target } = await supabase.from('staff_users').select('id, role').eq('id', id).maybeSingle();
  if (!target) return NextResponse.json({ error: 'Akun tidak ditemukan.' }, { status: 404 });
  if (target.role === 'warehouse' && (await otherActiveWarehouses(supabase, id)) === 0) {
    return NextResponse.json({ error: 'Harus ada minimal satu akun warehouse aktif.' }, { status: 400 });
  }

  const { error } = await supabase.from('staff_users').delete().eq('id', id);
  if (error) return NextResponse.json({ error: 'Gagal menghapus akun.' }, { status: 500 });
  return NextResponse.json({ success: true });
}
