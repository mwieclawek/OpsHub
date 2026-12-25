import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyWebhookApiKey } from "@/lib/webhook-auth";

// ============================================================
// External Integration API (e.g. PlannerV2 / scheduling systems)
// GET /api/integrations/events?from=ISO&to=ISO
// SECURITY: Returns ONLY non-sensitive event scheduling fields.
// Strictly excludes InternalNote, economicsJson, clientEmail, clientPhone.
// ============================================================

export async function GET(req: Request) {
  const keyCheck = verifyWebhookApiKey(req);
  if (keyCheck.error) return keyCheck.error;

  const { searchParams } = new URL(req.url);
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");

  const where: Record<string, unknown> = {
    status: "CONFIRMED",
    eventDate: { not: null },
  };

  if (fromParam || toParam) {
    const range: Record<string, Date> = {};
    if (fromParam) {
      const from = new Date(fromParam);
      if (Number.isNaN(from.getTime())) {
        return NextResponse.json({ error: "Nieprawidłowy parametr from" }, { status: 400 });
      }
      range.gte = from;
    }
    if (toParam) {
      const to = new Date(toParam);
      if (Number.isNaN(to.getTime())) {
        return NextResponse.json({ error: "Nieprawidłowy parametr to" }, { status: 400 });
      }
      range.lte = to;
    }
    where.eventDate = range;
  }

  const events = await prisma.lead.findMany({
    where,
    orderBy: { eventDate: "asc" },
    select: {
      id: true,
      clientName: true,
      eventDate: true,
      eventTimeSlot: true,
      durationLabel: true,
      guestCount: true,
      eventType: true,
      isExclusiveBuyout: true,
      zone: {
        select: {
          id: true,
          name: true,
          maxCapacity: true,
        },
      },
    },
  });

  return NextResponse.json({
    events: events.map((e) => ({
      id: e.id,
      clientName: e.clientName,
      eventDate: e.eventDate?.toISOString() ?? null,
      eventTimeSlot: e.eventTimeSlot,
      durationLabel: e.durationLabel,
      guestCount: e.guestCount,
      eventType: e.eventType,
      isExclusiveBuyout: e.isExclusiveBuyout,
      zone: e.zone,
    })),
  });
}
