import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth-helpers";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function verifyWebhookApiKey(
  req: Request
): { ok: true; error?: never } | { ok?: never; error: NextResponse } {
  const expected = process.env.WEBHOOK_API_KEY?.trim() || "";
  if (!expected) {
    return {
      error: NextResponse.json(
        { error: "WEBHOOK_API_KEY nie jest skonfigurowany w środowisku." },
        { status: 503 }
      ),
    };
  }

  const headerKey = req.headers.get("x-api-key")?.trim() || "";
  const authHeader = req.headers.get("authorization")?.trim() || "";
  const bearerKey = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const provided = headerKey || bearerKey;
  if (!provided || !safeCompare(provided, expected)) {
    return {
      error: NextResponse.json({ error: "Nieprawidłowy klucz API" }, { status: 401 }),
    };
  }

  return { ok: true };
}

export async function verifyCronOrAdmin(
  req: Request
): Promise<{ ok: true; error?: never } | { ok?: never; error: NextResponse }> {
  const expected = process.env.CRON_SECRET?.trim() || "";
  const authHeader = req.headers.get("authorization")?.trim() || "";
  const bearerKey = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (expected && bearerKey && safeCompare(bearerKey, expected)) {
    return { ok: true };
  }

  const adminCheck = await requireApiAdmin();
  if (adminCheck.error) return adminCheck;
  return { ok: true };
}
