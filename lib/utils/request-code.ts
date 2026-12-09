import { createServerClient, createAdminClient } from '@/lib/supabase/server';
import { getTodayYYMMDD } from '@/lib/utils/format';

/**
 * Generate a unique request code in format REQ-YYMMDD-XXX
 * Sequential per day, atomic via DB query
 */
export async function generateRequestCode(): Promise<string> {
  const supabase = await createServerClient();
  return nextDailyCode(supabase, 'requests', 'request_code', 'REQ');
}

/** Damage report code LKB-YYMMDD-XXX (table is server-only, so service role). */
export async function generateDamageReportCode(): Promise<string> {
  const supabase = await createAdminClient();
  return nextDailyCode(supabase, 'damage_reports', 'report_code', 'LKB');
}

/** Penerimaan barang kantor code TRM-YYMMDD-XXX (server-only table). */
export async function generateReceivingCode(): Promise<string> {
  const supabase = await createAdminClient();
  return nextDailyCode(supabase, 'receivings', 'receipt_code', 'TRM');
}

/**
 * "<PREFIX>-YYMMDD-<seq>", where seq is the highest code today + 1. Two inserts
 * at the same moment can pick the same code: callers retry on 23505.
 */
async function nextDailyCode(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  table: string,
  column: string,
  codePrefix: string
): Promise<string> {
  const prefix = `${codePrefix}-${getTodayYYMMDD()}-`;

  const { data } = await supabase
    .from(table)
    .select(column)
    .like(column, `${prefix}%`)
    .order(column, { ascending: false })
    .limit(1);

  let nextSeq = 1;
  const lastCode = (data?.[0] as Record<string, string> | undefined)?.[column];
  if (lastCode) {
    const lastSeq = parseInt(lastCode.replace(prefix, ''), 10);
    if (!isNaN(lastSeq)) nextSeq = lastSeq + 1;
  }

  return `${prefix}${String(nextSeq).padStart(3, '0')}`;
}
