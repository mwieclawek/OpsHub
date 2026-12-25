import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";

const updateInstanceSchema = z.object({
  status: z.enum(["ACTIVE", "COMPLETED"]).optional(),
  name: z.string().min(1).optional(),
  targetDate: z.string().datetime().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = updateInstanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Nieprawidłowe dane" }, { status: 400 });
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.status !== undefined) data.status = parsed.data.status;
    if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
    if (parsed.data.targetDate !== undefined) {
      data.targetDate = new Date(parsed.data.targetDate);
    }

    const updated = await prisma.processInstance.update({
      where: { id },
      data,
    });

    return NextResponse.json({
      ...updated,
      targetDate: updated.targetDate.toISOString(),
    });
  } catch {
    return NextResponse.json({ error: "Nie znaleziono instancji procesu" }, { status: 404 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    await prisma.processInstance.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Nie znaleziono instancji procesu" }, { status: 404 });
  }
}
