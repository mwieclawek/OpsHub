import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin } from "@/lib/auth-helpers";

const updateZoneSchema = z.object({
  name: z.string().min(1).optional(),
  maxCapacity: z.coerce.number().int().min(1).max(2000).optional(),
  exclusiveBuyoutThreshold: z.coerce.number().int().min(1).max(2000).nullable().optional(),
  isSeasonal: z.boolean().optional(),
  isActive: z.boolean().optional(),
  walkInOpportunityCost: z.coerce.number().min(0).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = updateZoneSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane strefy" },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
    if (parsed.data.maxCapacity !== undefined) data.maxCapacity = parsed.data.maxCapacity;
    if (parsed.data.exclusiveBuyoutThreshold !== undefined) {
      data.exclusiveBuyoutThreshold = parsed.data.exclusiveBuyoutThreshold;
    }
    if (parsed.data.isSeasonal !== undefined) data.isSeasonal = parsed.data.isSeasonal;
    if (parsed.data.isActive !== undefined) data.isActive = parsed.data.isActive;
    if (parsed.data.walkInOpportunityCost !== undefined) {
      data.walkInOpportunityCost = parsed.data.walkInOpportunityCost;
    }
    if (parsed.data.sortOrder !== undefined) data.sortOrder = parsed.data.sortOrder;

    const updated = await prisma.zone.update({
      where: { id },
      data,
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      maxCapacity: updated.maxCapacity,
      exclusiveBuyoutThreshold: updated.exclusiveBuyoutThreshold,
      isSeasonal: updated.isSeasonal,
      isActive: updated.isActive,
      walkInOpportunityCost: updated.walkInOpportunityCost
        ? updated.walkInOpportunityCost.toNumber()
        : null,
      sortOrder: updated.sortOrder,
    });
  } catch (err) {
    console.error("Update zone error:", err);
    return NextResponse.json({ error: "Błąd aktualizacji strefy" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    await prisma.zone.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Nie można usunąć strefy (sprawdź czy nie jest używana w leadach)" },
      { status: 400 }
    );
  }
}
