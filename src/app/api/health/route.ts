import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, db: "up", timestamp });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        db: "down",
        timestamp,
        error: err instanceof Error ? err.message : "Database unreachable",
      },
      { status: 503 }
    );
  }
}
