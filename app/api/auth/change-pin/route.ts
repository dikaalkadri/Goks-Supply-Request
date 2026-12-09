import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { createAdminClient } from '@/lib/supabase/server';
import { getStaffSession, setStaffSession, LEGACY_ADMIN_ID, STAFF_HOME, type StaffRole } from '@/lib/auth/admin-session';
import { hashPin, PIN_RE, PIN_RULE } from '@/lib/auth/pin';

// POST: change the PIN of the logged-in staff account (any role)
// { current_pin, new_pin }. Also clears must_change_pin (initial / reset PIN).
export async function POST(req: NextRequest) {
  const session = await getStaffSession();
  if (!session) return NextResponse.json({ error: 'Sesi berakhir. Silakan masuk lagi.' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { current_pin, new_pin } = body as { current_pin?: string; new_pin?: string };
  if (!new_pin || !PIN_RE.test(new_pin)) return NextResponse.json({ error: PIN_RULE }, { status: 400 });
  if (new_pin === current_pin) return NextResponse.json({ error: 'PIN baru harus berbeda dari PIN lama.' }, { status: 400 });

  const supabase = await createAdminClient();

  // Built-in admin before migration_staff_users.sql: the PIN lives in settings
  if (session.id === LEGACY_ADMIN_ID) {
    const { data: setting } = await supabase.from('settings').select('value').eq('key', 'admin_pin_hash').maybeSingle();
    if (!setting || !current_pin || !(await bcrypt.compare(current_pin, setting.value))) {
      return NextResponse.json({ error: 'PIN saat ini tidak valid.' }, { status: 401 });
    }
    const { error } = await supabase
      .from('settings')
      .update({ value: await hashPin(new_pin) })
      .eq('key', 'admin_pin_hash');
    if (error) return NextResponse.json({ error: 'Gagal memperbarui PIN.' }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  const { data: user } = await supabase
    .from('staff_users')
    .select('id, role, pin_hash, session_version')
    .eq('id', session.id)
    .single();
  if (!user || !current_pin || !(await bcrypt.compare(current_pin, user.pin_hash))) {
    return NextResponse.json({ error: 'PIN saat ini tidak valid.' }, { status: 401 });
  }

  // New session version logs out other devices; this device gets a fresh cookie
  const session_version = user.session_version + 1;
  const update: Record<string, unknown> = { pin_hash: await hashPin(new_pin), session_version };
  if (session.mustChangePin) update.must_change_pin = false;
  const { error } = await supabase.from('staff_users').update(update).eq('id', user.id);
  if (error) return NextResponse.json({ error: 'Gagal memperbarui PIN.' }, { status: 500 });

  await setStaffSession({ id: user.id, role: user.role, session_version });
  return NextResponse.json({ success: true, home: STAFF_HOME[user.role as StaffRole] });
}
