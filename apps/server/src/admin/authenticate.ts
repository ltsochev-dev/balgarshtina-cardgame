import { eq } from 'drizzle-orm';
import type { Database } from '../db/client';
import { adminUsers } from '../db/schema';
import { hashPassword, verifyPassword } from './password';

export interface SignedInAdmin {
  id: number;
  email: string;
}

let unknownEmailHash: Promise<string> | undefined;

/** An unknown email still costs one argon2 verify, so the response time does not reveal which emails exist. */
export async function authenticateAdmin(
  db: Pick<Database, 'select'>,
  email: string,
  password: string,
): Promise<SignedInAdmin | null> {
  const [admin] = await db
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.email, email.trim().toLowerCase()));
  if (!admin) {
    unknownEmailHash ??= hashPassword('no admin has this password');
    await verifyPassword(await unknownEmailHash, password);
    return null;
  }
  if (!(await verifyPassword(admin.passwordHash, password))) return null;
  return { id: admin.id, email: admin.email };
}
