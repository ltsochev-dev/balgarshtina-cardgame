import { hashPassword } from '../../admin/password';
import type { Database } from '../client';
import { adminUsers } from '../schema';

export interface AdminCredentials {
  email: string;
  password: string;
}

export type AdminSeedResult = { status: 'created'; email: string } | { status: 'exists' };

/**
 * Creates the first admin user, but only while there are none: once someone can log in,
 * further admins are added in the admin itself. `credentials` is only called when one is needed,
 * so a rerun never asks for a password.
 */
export async function seedAdmin(
  db: Pick<Database, 'select' | 'insert'>,
  credentials: () => Promise<AdminCredentials>,
): Promise<AdminSeedResult> {
  const [existing] = await db.select({ id: adminUsers.id }).from(adminUsers).limit(1);
  if (existing) return { status: 'exists' };

  const { password, ...entered } = await credentials();
  const email = entered.email.trim().toLowerCase();
  await db.insert(adminUsers).values({ email, passwordHash: await hashPassword(password) });
  return { status: 'created', email };
}
