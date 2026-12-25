import bcrypt from "bcryptjs";
import { scryptSync, timingSafeEqual } from "crypto";

const BCRYPT_ROUNDS = 12;
const LEGACY_SCRYPT_KEY_LENGTH = 64;

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash) return false;

  // Standard bcrypt hashes ($2a$, $2b$, $2y$)
  if (storedHash.startsWith("$2")) {
    return bcrypt.compareSync(password, storedHash);
  }

  // Legacy fallback for previously seeded scrypt hashes (salt:hex)
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    if (keyBuf.length !== LEGACY_SCRYPT_KEY_LENGTH) return false;
    const derivedBuf = scryptSync(password, salt, LEGACY_SCRYPT_KEY_LENGTH);
    return timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}
