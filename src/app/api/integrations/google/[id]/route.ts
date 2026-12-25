import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    await prisma.workspaceIntegration.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Nie znaleziono integracji" }, { status: 404 });
  }
}
