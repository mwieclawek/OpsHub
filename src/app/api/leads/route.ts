import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";
import { recalculateLeadEconomicsFromDb } from "@/lib/leads";

const createLeadSchema = z.object({
  clientName: z.string().min(1, "Nazwa klienta jest wymagana"),
  subject: z.string().min(1, "Temat zapytania jest wymagany"),
  clientEmail: z.string().email().nullable().optional().or(z.literal("")),
  clientPhone: z.string().nullable().optional(),
  eventDate: z.string().datetime().nullable().optional(),
  guestCount: z.coerce.number().int().min(1).max(1000).nullable().optional(),
  zoneId: z.string().nullable().optional(),
  ownerId: z.string().optional(),
  eventType: z.string().nullable().optional(),
  dietaryNotes: z.string().nullable().optional(),
});

export async function GET() {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const leads = await prisma.lead.findMany({
    include: {
      owner: { select: { name: true, colorHex: true } },
      zone: { select: { name: true } },
    },
    orderBy: [{ lastActivityAt: "desc" }],
  });

  return NextResponse.json(
    leads.map((l) => ({
      id: l.id,
      source: l.source,
      status: l.status,
      ownerId: l.ownerId,
      ownerName: l.owner.name,
      ownerColorHex: l.owner.colorHex,
      clientName: l.clientName,
      clientEmail: l.clientEmail,
      clientPhone: l.clientPhone,
      subject: l.subject,
      eventDate: l.eventDate?.toISOString() ?? null,
      guestCount: l.guestCount,
      zoneId: l.zoneId,
      zoneName: l.zone?.name ?? null,
      isExclusiveBuyout: l.isExclusiveBuyout,
      depositStatus: l.depositStatus,
      lastActivityAt: l.lastActivityAt.toISOString(),
      createdAt: l.createdAt.toISOString(),
    }))
  );
}

export async function POST(req: Request) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = createLeadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane leada" },
        { status: 400 }
      );
    }

    let isExclusiveBuyout = false;
    if (parsed.data.zoneId && parsed.data.guestCount) {
      const zone = await prisma.zone.findUnique({ where: { id: parsed.data.zoneId } });
      if (
        zone?.exclusiveBuyoutThreshold != null &&
        parsed.data.guestCount >= zone.exclusiveBuyoutThreshold
      ) {
        isExclusiveBuyout = true;
      }
    }

    const created = await prisma.lead.create({
      data: {
        source: "MANUAL",
        status: "NEW",
        ownerId: parsed.data.ownerId || authResult.user.id,
        clientName: parsed.data.clientName.trim(),
        subject: parsed.data.subject.trim(),
        clientEmail: parsed.data.clientEmail ? parsed.data.clientEmail.trim() : null,
        clientPhone: parsed.data.clientPhone?.trim() || null,
        eventDate: parsed.data.eventDate ? new Date(parsed.data.eventDate) : null,
        guestCount: parsed.data.guestCount ?? null,
        zoneId: parsed.data.zoneId || null,
        eventType: parsed.data.eventType?.trim() || null,
        dietaryNotes: parsed.data.dietaryNotes?.trim() || null,
        isExclusiveBuyout,
        lastActivityAt: new Date(),
      },
      include: {
        owner: { select: { name: true, colorHex: true } },
        zone: { select: { name: true } },
      },
    });

    await recalculateLeadEconomicsFromDb(created.id).catch(() => {});

    return NextResponse.json(
      {
        id: created.id,
        source: created.source,
        status: created.status,
        ownerId: created.ownerId,
        ownerName: created.owner.name,
        ownerColorHex: created.owner.colorHex,
        clientName: created.clientName,
        clientEmail: created.clientEmail,
        clientPhone: created.clientPhone,
        subject: created.subject,
        eventDate: created.eventDate?.toISOString() ?? null,
        guestCount: created.guestCount,
        zoneId: created.zoneId,
        zoneName: created.zone?.name ?? null,
        isExclusiveBuyout: created.isExclusiveBuyout,
        depositStatus: created.depositStatus,
        lastActivityAt: created.lastActivityAt.toISOString(),
        createdAt: created.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create lead error:", err);
    return NextResponse.json({ error: "Błąd tworzenia leada" }, { status: 500 });
  }
}
