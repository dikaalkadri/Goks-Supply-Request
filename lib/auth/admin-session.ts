import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';
import { sign, verifySignature } from '@/lib/auth/signing';
import { createAdminClient } from '@/lib/supabase/server';

// Staff login (warehouse = admin panel, spv = SPV dashboard). Crew/outlet
// sessions live in outlet-session.ts.

const STAFF_SESSION_COOKIE = 'admin_session';
const SESSION_MAX_AGE = 60 * 60 * 24; // 24 hours (seconds)

export type StaffRole = 'warehouse' | 'spv';
export const STAFF_ROLES: StaffRole[] = ['warehouse', 'spv'];
export const STAFF_ROLE_LABEL: Record<StaffRole, string> = { warehouse: 'Warehouse (Admin)', spv: 'SPV' };
/** Landing page per role after login. */
export const STAFF_HOME: Record<StaffRole, string> = { warehouse: '/admin/dashboard', spv: '/spv' };

/**
 * Fallback for databases where migration_staff_users.sql has not run yet:
 * username "warehouse"/"admin" + the old admin PIN (settings.admin_pin_hash)
 * logs in as this built-in warehouse account. It stops working as soon as the
 * staff_users table exists (the migration copies the same PIN into it).
 */
export const LEGACY_ADMIN_ID = 'legacy';
export const LEGACY_ADMIN_USERNAMES = ['warehouse', 'admin'];

/** True when the error means the staff_users table doesn't exist yet. */
export function isStaffTableMissing(error: { code?: string } | null): boolean {
  return error?.code === '42P01' || error?.code === 'PGRST205';
}

export interface StaffToken {
  userId: string;
  role: StaffRole;
  version: number;
}

export interface StaffSession {
  id: string;
  username: string;
  name: string;
  role: StaffRole;
}

// Cookie value: "<userId>.<role>.<sessionVersion>.<expiresAtMs>.<hmacHex>"
// (UUIDs contain no dots). Bumping session_version (reset PIN, deactivate)
// ends the session on the next DB-checked request.
async function verifyToken(value: string | undefined): Promise<StaffToken | null> {
  if (!value) return null;
  const parts = value.split('.');
  if (parts.length !== 5) return null;
  const [userId, role, version, expiresAt, sig] = parts;
  if (!(STAFF_ROLES as string[]).includes(role)) return null;
  if (!/^\d+$/.test(version) || !/^\d+$/.test(expiresAt) || Number(expiresAt) < Date.now()) return null;
  if (!(await verifySignature(`${userId}.${role}.${version}.${expiresAt}`, sig))) return null;
  return { userId, role: role as StaffRole, version: Number(version) };
}

export async function setStaffSession(user: { id: string; role: StaffRole; session_version: number }): Promise<void> {
  const expiresAt = String(Date.now() + SESSION_MAX_AGE * 1000);
  const payload = `${user.id}.${user.role}.${user.session_version}.${expiresAt}`;
  const value = `${payload}.${await sign(payload)}`;

  const cookieStore = await cookies();
  cookieStore.set(STAFF_SESSION_COOKIE, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });
}

export async function clearAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(STAFF_SESSION_COOKIE);
}

/** Signature-only check, cheap enough for the proxy on every request. */
export async function getStaffTokenFromRequest(req: NextRequest): Promise<StaffToken | null> {
  return verifyToken(req.cookies.get(STAFF_SESSION_COOKIE)?.value);
}

/**
 * The logged-in staff account, checked against the DB so a deactivated
 * account or reset PIN ends the session immediately. Null when logged out.
 */
export async function getStaffSession(): Promise<StaffSession | null> {
  try {
    const cookieStore = await cookies();
    const token = await verifyToken(cookieStore.get(STAFF_SESSION_COOKIE)?.value);
    if (!token) return null;

    const supabase = await createAdminClient();

    if (token.userId === LEGACY_ADMIN_ID) {
      const { error } = await supabase.from('staff_users').select('id').limit(1);
      return token.role === 'warehouse' && isStaffTableMissing(error)
        ? { id: LEGACY_ADMIN_ID, username: 'warehouse', name: 'Admin', role: 'warehouse' }
        : null;
    }

    const { data, error } = await supabase
      .from('staff_users')
      .select('id, username, name, role, is_active, session_version')
      .eq('id', token.userId)
      .maybeSingle();
    if (error || !data) return null;
    if (!data.is_active || data.session_version !== token.version || data.role !== token.role) return null;

    return { id: data.id, username: data.username, name: data.name, role: data.role as StaffRole };
  } catch {
    return null;
  }
}

/** True for a valid warehouse (admin) session. */
export async function isAdminAuthenticated(): Promise<boolean> {
  return (await getStaffSession())?.role === 'warehouse';
}
