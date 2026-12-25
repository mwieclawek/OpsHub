import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin, requireApiAuth } from "@/lib/auth-helpers";
import { processStepSchema } from "@/lib/types";

const createTemplateSchema = z.object({
  name: z.string().min(1, "Nazwa szablonu jest wymagana"),
  description: z.string().nullable().optional(),
  defaultRecurrenceDays: z.coerce.number().int().min(1).max(3650).nullable().optional(),
  stepsJson: z.array(processStepSchema).default([]),
});

export async function GET() {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const templates = await prisma.processTemplate.findMany({
    include: { _count: { select: { instances: true } } },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(
    templates.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      defaultRecurrenceDays: t.defaultRecurrenceDays,
      stepsJson: Array.isArray(t.stepsJson) ? t.stepsJson : [],
      _count: t._count,
    }))
  );
}

export async function POST(req: Request) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = createTemplateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowy szablon" },
        { status: 400 }
      );
    }

    const created = await prisma.processTemplate.create({
      data: {
        name: parsed.data.name.trim(),
        description: parsed.data.description?.trim() || null,
        defaultRecurrenceDays: parsed.data.defaultRecurrenceDays ?? null,
        stepsJson: parsed.data.stepsJson,
      },
      include: { _count: { select: { instances: true } } },
    });

    return NextResponse.json(
      {
        id: created.id,
        name: created.name,
        description: created.description,
        defaultRecurrenceDays: created.defaultRecurrenceDays,
        stepsJson: Array.isArray(created.stepsJson) ? created.stepsJson : [],
        _count: created._count,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create process template error:", err);
    return NextResponse.json(
      { error: "Błąd tworzenia szablonu (sprawdź czy nazwa jest unikalna)" },
      { status: 500 }
    );
  }
}
