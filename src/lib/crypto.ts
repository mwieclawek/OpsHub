import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "crypto";

const AES_ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const VERSION_PREFIX = "v1";

function getEncryptionKey(): Buffer {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY?.trim() || "";
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(
      "INTEGRATION_ENCRYPTION_KEY musi być 64-znakowym kluczem hex (32 bajty)."
    );
  }
  return Buffer.from(raw, "hex");
}

export function isEncryptionConfigured(): boolean {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY?.trim() || "";
  return /^[0-9a-fA-F]{64}$/.test(raw);
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(AES_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${VERSION_PREFIX}:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION_PREFIX) {
    throw new Error("Nieprawidłowy format zaszyfrowanego sekretu.");
  }
  const [, ivHex, tagHex, cipherHex] = parts;
  const key = getEncryptionKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(tagHex, "hex");
  const ciphertext = Buffer.from(cipherHex, "hex");

  const decipher = createDecipheriv(AES_ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

function getStateSigningSecret(): string {
  return process.env.AUTH_SECRET?.trim() || process.env.INTEGRATION_ENCRYPTION_KEY?.trim() || "";
}

export function signOAuthState(payload: Record<string, unknown>): string {
  const secret = getStateSigningSecret();
  if (!secret) {
    throw new Error("Brak AUTH_SECRET lub INTEGRATION_ENCRYPTION_KEY do podpisania state OAuth.");
  }
  const body = Buffer.from(
    JSON.stringify({ ...payload, ts: Date.now() }),
    "utf8"
  ).toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyOAuthState<T extends Record<string, unknown>>(
  state: string,
  maxAgeMs = 10 * 60 * 1000
): T | null {
  const secret = getStateSigningSecret();
  if (!secret) return null;

  const parts = state.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = createHmac("sha256", secret).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & {
      ts?: number;
    };
    if (typeof parsed.ts !== "number" || Date.now() - parsed.ts > maxAgeMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
