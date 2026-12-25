import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { processStepSchema } from "@/lib/types";

const updateTemplateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  defaultRecurrenceDays: z.coerce.number().int().min(1).max(3650).nullable().optional(),
  stepsJson: z.array(processStepSchema).optional(),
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
    const parsed = updateTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane szablonu" },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name.trim();
    if (parsed.data.description !== undefined) {
      data.description = parsed.data.description?.trim() || null;
    }
    if (parsed.data.defaultRecurrenceDays !== undefined) {
      data.defaultRecurrenceDays = parsed.data.defaultRecurrenceDays;
    }
    if (parsed.data.stepsJson !== undefined) {
      data.stepsJson = parsed.data.stepsJson;
    }

    const updated = await prisma.processTemplate.update({
      where: { id },
      data,
      include: { _count: { select: { instances: true } } },
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      description: updated.description,
      defaultRecurrenceDays: updated.defaultRecurrenceDays,
      stepsJson: Array.isArray(updated.stepsJson) ? updated.stepsJson : [],
      _count: updated._count,
    });
  } catch (err) {
    console.error("Update template error:", err);
    return NextResponse.json({ error: "Błąd aktualizacji szablonu" }, { status: 500 });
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
    const instancesCount = await prisma.processInstance.count({
      where: { templateId: id },
    });
    if (instancesCount > 0) {
      return NextResponse.json(
        {
          error:
            "Nie można usunąć szablonu, ponieważ istnieją powiązane uruchomione procesy.",
        },
        { status: 400 }
      );
    }

    await prisma.processTemplate.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Nie znaleziono szablonu" }, { status: 404 });
  }
}
