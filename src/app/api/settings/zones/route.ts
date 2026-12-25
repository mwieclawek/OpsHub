import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin, requireApiAuth } from "@/lib/auth-helpers";

const createZoneSchema = z.object({
  name: z.string().min(1, "Nazwa strefy jest wymagana"),
  maxCapacity: z.coerce.number().int().min(1).max(2000),
  exclusiveBuyoutThreshold: z.coerce.number().int().min(1).max(2000).nullable().optional(),
  isSeasonal: z.boolean().default(false),
  isActive: z.boolean().default(true),
  walkInOpportunityCost: z.coerce.number().min(0).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export async function GET() {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const zones = await prisma.zone.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return NextResponse.json(
    zones.map((z) => ({
      id: z.id,
      name: z.name,
      maxCapacity: z.maxCapacity,
      exclusiveBuyoutThreshold: z.exclusiveBuyoutThreshold,
      isSeasonal: z.isSeasonal,
      isActive: z.isActive,
      walkInOpportunityCost: z.walkInOpportunityCost
        ? z.walkInOpportunityCost.toNumber()
        : null,
      sortOrder: z.sortOrder,
    }))
  );
}

export async function POST(req: Request) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = createZoneSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane strefy" },
        { status: 400 }
      );
    }

    const created = await prisma.zone.create({
      data: {
        name: parsed.data.name.trim(),
        maxCapacity: parsed.data.maxCapacity,
        exclusiveBuyoutThreshold: parsed.data.exclusiveBuyoutThreshold ?? null,
        isSeasonal: parsed.data.isSeasonal,
        isActive: parsed.data.isActive,
        walkInOpportunityCost: parsed.data.walkInOpportunityCost ?? null,
        sortOrder: parsed.data.sortOrder,
      },
    });

    return NextResponse.json(
      {
        id: created.id,
        name: created.name,
        maxCapacity: created.maxCapacity,
        exclusiveBuyoutThreshold: created.exclusiveBuyoutThreshold,
        isSeasonal: created.isSeasonal,
        isActive: created.isActive,
        walkInOpportunityCost: created.walkInOpportunityCost
          ? created.walkInOpportunityCost.toNumber()
          : null,
        sortOrder: created.sortOrder,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create zone error:", err);
    return NextResponse.json(
      { error: "Nie udało się utworzyć strefy (możliwy duplikat nazwy)" },
      { status: 500 }
    );
  }
}
