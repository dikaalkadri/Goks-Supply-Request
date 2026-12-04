import bcrypt from 'bcryptjs';

/** PIN for staff accounts (warehouse/spv): digits only. */
export const PIN_RE = /^\d{4,12}$/;
export const PIN_RULE = 'PIN harus 4–12 digit angka.';

export async function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, 12);
}
