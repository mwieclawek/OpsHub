import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyWebhookApiKey } from "@/lib/webhook-auth";
import { getWorkspaceConfig } from "@/lib/workspace";
import { getAllZonesDTO, getSameDayLeads } from "@/lib/leads";
import { processInboundLead } from "@/lib/ai/leadProcessor";
import { sendPushToAll, sendPushToUser } from "@/lib/push";

const tableReservationSchema = z.object({
  type: z.literal("TABLE_RESERVATION"),
  guestName: z.string().min(1),
  guestPhone: z.string().min(3),
  guestEmail: z.string().email().nullable().optional().or(z.literal("")),
  reservationDate: z.string().datetime(),
  guestCount: z.coerce.number().int().min(1).max(500),
  notes: z.string().nullable().optional(),
});

const eventInquirySchema = z.object({
  type: z.literal("EVENT_INQUIRY"),
  clientName: z.string().min(1),
  clientEmail: z.string().email().nullable().optional().or(z.literal("")),
  clientPhone: z.string().nullable().optional(),
  subject: z.string().optional(),
  message: z.string().min(1),
  eventDate: z.string().nullable().optional(),
  eventTimeSlot: z.string().nullable().optional(),
  guestCount: z.coerce.number().int().min(1).max(2000).nullable().optional(),
  zoneId: z.string().nullable().optional(),
});

const payloadSchema = z.discriminatedUnion("type", [
  tableReservationSchema,
  eventInquirySchema,
]);

export async function POST(req: Request) {
  const keyCheck = verifyWebhookApiKey(req);
  if (keyCheck.error) return keyCheck.error;

  try {
    const body = await req.json();
    const parsed = payloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowy payload webhooka" },
        { status: 400 }
      );
    }

    const config = await getWorkspaceConfig();

    if (parsed.data.type === "TABLE_RESERVATION") {
      const r = await prisma.reservationQueue.create({
        data: {
          guestName: parsed.data.guestName.trim(),
          guestPhone: parsed.data.guestPhone.trim(),
          guestEmail: parsed.data.guestEmail ? parsed.data.guestEmail.trim() : null,
          reservationDate: new Date(parsed.data.reservationDate),
          guestCount: parsed.data.guestCount,
          notes: parsed.data.notes?.trim() || null,
          status: "PENDING_POS",
        },
      });

      await sendPushToAll({
        title: `${config.venueName} — Nowa rezerwacja (${config.posSystemName})`,
        body: `${r.guestName} · ${r.guestCount} os. — wpisz do ${config.posSystemName}`,
        url: "/",
        tag: `reservation-${r.id}`,
      }).catch(() => {});

      return NextResponse.json({ ok: true, type: "TABLE_RESERVATION", id: r.id }, { status: 201 });
    }

    // EVENT_INQUIRY -> AI LeadProcessor -> Lead + Web Push
    const [users, zones] = await Promise.all([
      prisma.user.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          roleLabel: true,
          competenciesPrompt: true,
          isActive: true,
        },
      }),
      getAllZonesDTO(),
    ]);

    if (users.length === 0) {
      return NextResponse.json({ error: "Brak aktywnych użytkowników w systemie." }, { status: 400 });
    }

    const subject =
      parsed.data.subject?.trim() || `Zapytanie ze strony — ${parsed.data.clientName}`;
    const enrichedBody = [
      parsed.data.message,
      parsed.data.eventDate ? `Preferowana data: ${parsed.data.eventDate}` : "",
      parsed.data.eventTimeSlot ? `Godzina: ${parsed.data.eventTimeSlot}` : "",
      parsed.data.guestCount ? `Liczba gości: ${parsed.data.guestCount}` : "",
      parsed.data.clientPhone ? `Telefon: ${parsed.data.clientPhone}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const processed = await processInboundLead({
      config,
      users,
      zones,
      subject,
      sender: parsed.data.clientEmail || parsed.data.clientName,
      bodyText: enrichedBody,
      loadSameDayLeads: getSameDayLeads,
    }).catch(() => null);

    const ownerId = processed?.extraction?.recommendedOwnerId || users[0].id;
    const rawDate = parsed.data.eventDate || processed?.extraction?.eventDate || null;
    const parsedDate = rawDate
      ? new Date(rawDate.length === 10 ? `${rawDate}T12:00:00` : rawDate)
      : null;
    const validEventDate =
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;

    const createdLead = await prisma.lead.create({
      data: {
        source: "WEBSITE_FORM",
        status: "NEW",
        ownerId,
        clientName: parsed.data.clientName.trim(),
        clientEmail: parsed.data.clientEmail
          ? parsed.data.clientEmail.trim().toLowerCase()
          : null,
        clientPhone:
          parsed.data.clientPhone?.trim() || processed?.extraction?.clientPhone || null,
        subject,
        eventDate: validEventDate,
        eventTimeSlot:
          parsed.data.eventTimeSlot || processed?.extraction?.eventTimeSlot || null,
        durationLabel: processed?.extraction?.durationLabel || null,
        guestCount: parsed.data.guestCount ?? processed?.extraction?.guestCount ?? null,
        eventType: processed?.extraction?.eventType || null,
        dietaryNotes: processed?.extraction?.dietaryNotes || null,
        zoneId: parsed.data.zoneId || processed?.extraction?.preferredZoneId || null,
        isExclusiveBuyout: processed?.economics?.isExclusiveBuyout ?? false,
        offerTemplateSlug: processed?.extraction?.offerTemplateSlug || null,
        aiSummary: processed?.extraction?.aiSummary || parsed.data.message.slice(0, 240),
        aiConfidence: processed?.extraction?.aiConfidence ?? null,
        aiDraftReply: processed?.draftReply || null,
        economicsJson: processed?.economics
          ? (processed.economics as unknown as Prisma.InputJsonValue)
          : undefined,
        lastActivityAt: new Date(),
        messages: {
          create: {
            direction: "INBOUND",
            sender: parsed.data.clientEmail || parsed.data.clientName,
            bodyText: enrichedBody,
            hasAttachments: false,
            sentAt: new Date(),
          },
        },
      },
    });

    await sendPushToUser(ownerId, {
      title: `${config.venueName} — Nowe zapytanie (WWW)`,
      body: `${createdLead.clientName}: ${createdLead.subject}`,
      url: `/leads/${createdLead.id}`,
      tag: `lead-${createdLead.id}`,
    }).catch(() => {});

    return NextResponse.json(
      { ok: true, type: "EVENT_INQUIRY", id: createdLead.id },
      { status: 201 }
    );
  } catch (err) {
    console.error("Website webhook error:", err);
    return NextResponse.json({ error: "Błąd przetwarzania webhooka" }, { status: 500 });
  }
}
