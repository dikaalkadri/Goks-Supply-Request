import { createAdminClient } from '@/lib/supabase/server';

type Supabase = Awaited<ReturnType<typeof createAdminClient>>;

/** Case-insensitive exact match pattern for ilike (escapes % and _). */
export function exactUsernamePattern(username: string): string {
  return username.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Usernames must be unique across crew (outlet_users) and staff (staff_users),
 * because everyone logs in on the same page. `exclude` skips the account
 * being edited. Missing tables count as "not taken".
 */
export async function isUsernameTaken(
  supabase: Supabase,
  username: string,
  exclude?: { table: 'outlet_users' | 'staff_users'; id: string }
): Promise<boolean> {
  const pattern = exactUsernamePattern(username);
  const check = async (table: 'outlet_users' | 'staff_users') => {
    let q = supabase.from(table).select('id').ilike('username', pattern).limit(1);
    if (exclude?.table === table) q = q.neq('id', exclude.id);
    const { data } = await q;
    return (data?.length ?? 0) > 0;
  };
  const [outlet, staff] = await Promise.all([check('outlet_users'), check('staff_users')]);
  return outlet || staff;
}
