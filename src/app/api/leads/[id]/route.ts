import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";
import { syncLeadToGoogleCalendar } from "@/lib/calendar/googleCalendar";
import { checkIsExclusiveBuyout } from "@/lib/economics/calculator";
import { getLeadDetailDTO, recalculateLeadEconomicsFromDb } from "@/lib/leads";
import { eventMenuSchema, extraChargeSchema } from "@/lib/types";

const updateLeadSchema = z.object({
  status: z
    .enum(["NEW", "CONSULTATION", "OFFER_SENT", "CONFIRMED", "LOST", "ARCHIVED"])
    .optional(),
  ownerId: z.string().min(1).optional(),
  ballInCourtUserId: z.string().nullable().optional(),
  clientName: z.string().min(1).optional(),
  clientEmail: z.string().email().nullable().optional().or(z.literal("")),
  clientPhone: z.string().nullable().optional(),
  subject: z.string().min(1).optional(),
  eventDate: z.string().nullable().optional(),
  eventTimeSlot: z.string().nullable().optional(),
  durationLabel: z.string().nullable().optional(),
  guestCount: z.coerce.number().int().min(1).max(2000).nullable().optional(),
  eventType: z.string().nullable().optional(),
  dietaryNotes: z.string().nullable().optional(),
  zoneId: z.string().nullable().optional(),
  isExclusiveBuyout: z.boolean().optional(),
  manualExclusiveOverride: z.boolean().optional(),
  offerTemplateSlug: z.string().nullable().optional(),
  clientMenuLinkMode: z.enum(["FORM", "READ_ONLY_CONFIRM"]).optional(),
  eventMenuJson: eventMenuSchema.nullable().optional(),
  aiDraftReply: z.string().nullable().optional(),
  depositStatus: z
    .enum(["NOT_REQUIRED", "PENDING", "REPORTED_BY_CLIENT", "VERIFIED"])
    .optional(),
  depositAmount: z.coerce.number().min(0).nullable().optional(),
  depositDueDate: z.string().nullable().optional(),
  depositProofNote: z.string().nullable().optional(),
  agreedPricePerPerson: z.coerce.number().min(0).nullable().optional(),
  extraChargesJson: z.array(extraChargeSchema).optional(),
  nextFollowUpAt: z.string().nullable().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  const dto = await getLeadDetailDTO(id);
  if (!dto) {
    return NextResponse.json({ error: "Nie znaleziono leada" }, { status: 404 });
  }
  return NextResponse.json(dto);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const existing = await prisma.lead.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Nie znaleziono leada" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = updateLeadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane leada" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const data: Prisma.LeadUpdateInput = {
      lastActivityAt: new Date(),
    };

    if (d.status !== undefined) {
      data.status = d.status;
      if (d.status === "OFFER_SENT" && !existing.offerSentAt) {
        data.offerSentAt = new Date();
      }
    }
    if (d.ownerId !== undefined) data.owner = { connect: { id: d.ownerId } };
    if (d.ballInCourtUserId !== undefined) {
      data.ballInCourtUser = d.ballInCourtUserId
        ? { connect: { id: d.ballInCourtUserId } }
        : { disconnect: true };
    }
    if (d.clientName !== undefined) data.clientName = d.clientName.trim();
    if (d.clientEmail !== undefined) {
      data.clientEmail = d.clientEmail ? d.clientEmail.trim().toLowerCase() : null;
    }
    if (d.clientPhone !== undefined) data.clientPhone = d.clientPhone?.trim() || null;
    if (d.subject !== undefined) data.subject = d.subject.trim();
    if (d.eventDate !== undefined) {
      data.eventDate = d.eventDate ? new Date(d.eventDate) : null;
    }
    if (d.eventTimeSlot !== undefined) data.eventTimeSlot = d.eventTimeSlot?.trim() || null;
    if (d.durationLabel !== undefined) data.durationLabel = d.durationLabel?.trim() || null;
    if (d.guestCount !== undefined) data.guestCount = d.guestCount;
    if (d.eventType !== undefined) data.eventType = d.eventType?.trim() || null;
    if (d.dietaryNotes !== undefined) data.dietaryNotes = d.dietaryNotes?.trim() || null;
    if (d.zoneId !== undefined) {
      data.zone = d.zoneId ? { connect: { id: d.zoneId } } : { disconnect: true };
    }
    if (d.offerTemplateSlug !== undefined) {
      data.offerTemplateSlug = d.offerTemplateSlug || null;
    }
    if (d.clientMenuLinkMode !== undefined) {
      data.clientMenuLinkMode = d.clientMenuLinkMode;
    }
    if (d.eventMenuJson !== undefined) {
      data.eventMenuJson =
        d.eventMenuJson === null
          ? Prisma.DbNull
          : (d.eventMenuJson as unknown as Prisma.InputJsonValue);
    }
    if (d.aiDraftReply !== undefined) data.aiDraftReply = d.aiDraftReply;
    if (d.depositAmount !== undefined) data.depositAmount = d.depositAmount;
    if (d.depositDueDate !== undefined) {
      data.depositDueDate = d.depositDueDate ? new Date(d.depositDueDate) : null;
    }
    if (d.depositProofNote !== undefined) {
      data.depositProofNote = d.depositProofNote?.trim() || null;
    }
    if (d.agreedPricePerPerson !== undefined) {
      data.agreedPricePerPerson = d.agreedPricePerPerson;
    }
    if (d.extraChargesJson !== undefined) {
      data.extraChargesJson = d.extraChargesJson as unknown as Prisma.InputJsonValue;
    }
    if (d.nextFollowUpAt !== undefined) {
      data.nextFollowUpAt = d.nextFollowUpAt ? new Date(d.nextFollowUpAt) : null;
    }

    if (d.depositStatus !== undefined) {
      data.depositStatus = d.depositStatus;
      if (d.depositStatus === "REPORTED_BY_CLIENT" && !existing.depositReportedAt) {
        data.depositReportedAt = new Date();
      } else if (d.depositStatus === "VERIFIED") {
        data.depositVerifiedAt = new Date();
        data.depositVerifiedBy = { connect: { id: authResult.user.id } };
      } else if (d.depositStatus === "PENDING" || d.depositStatus === "NOT_REQUIRED") {
        data.depositVerifiedAt = null;
        data.depositVerifiedBy = { disconnect: true };
      }
    }

    // Auto-calculate isExclusiveBuyout from Zone.exclusiveBuyoutThreshold whenever
    // zone or guestCount changes (unless user explicitly passed manualExclusiveOverride: true).
    const nextZoneId = d.zoneId !== undefined ? d.zoneId : existing.zoneId;
    const nextGuestCount = d.guestCount !== undefined ? d.guestCount : existing.guestCount;
    let nextExclusive = existing.isExclusiveBuyout;

    if (d.manualExclusiveOverride && d.isExclusiveBuyout !== undefined) {
      nextExclusive = d.isExclusiveBuyout;
    } else if (d.zoneId !== undefined || d.guestCount !== undefined) {
      if (nextZoneId) {
        const zone = await prisma.zone.findUnique({
          where: { id: nextZoneId },
          select: { exclusiveBuyoutThreshold: true },
        });
        nextExclusive = checkIsExclusiveBuyout(zone, nextGuestCount);
      } else {
        nextExclusive = false;
      }
    } else if (d.isExclusiveBuyout !== undefined) {
      nextExclusive = d.isExclusiveBuyout;
    }
    data.isExclusiveBuyout = nextExclusive;

    const updated = await prisma.lead.update({
      where: { id },
      data,
      include: { zone: { select: { name: true } } },
    });

    // Recalculate deterministic economics whenever relevant parameters changed
    if (
      d.zoneId !== undefined ||
      d.guestCount !== undefined ||
      d.eventDate !== undefined ||
      d.eventTimeSlot !== undefined ||
      d.agreedPricePerPerson !== undefined ||
      d.isExclusiveBuyout !== undefined
    ) {
      await recalculateLeadEconomicsFromDb(updated.id);
    }

    // Auto-task rule per SPEC.md §5.3:
    // When CONFIRMED + isExclusiveBuyout -> create task to block online reservations + door sign
    if (updated.status === "CONFIRMED" && updated.isExclusiveBuyout) {
      const existingTask = await prisma.task.findFirst({
        where: {
          relatedLeadId: updated.id,
          title: { contains: "Zablokować rezerwacje online" },
        },
        select: { id: true },
      });

      if (!existingTask) {
        const zoneLabel = updated.zone?.name ? ` (${updated.zone.name})` : "";
        await prisma.task.create({
          data: {
            title: `Zablokować rezerwacje online + kartka na drzwi — ${updated.clientName}${zoneLabel}`,
            description:
              "Impreza potwierdzona z flagą wyłączności. Zablokuj dostępność rezerwacji online na ten termin oraz przygotuj informację na drzwi.",
            status: "TODO",
            priority: "URGENT",
            category: "Operacje",
            ownerId: updated.ownerId,
            dueDate: updated.eventDate || new Date(),
            relatedLeadId: updated.id,
            lastActivityAt: new Date(),
          },
        });
      }
    }

    const dto = await getLeadDetailDTO(updated.id);

    // Non-blocking 1-way Google Calendar sync on relevant changes
    if (
      d.status !== undefined ||
      d.eventDate !== undefined ||
      d.eventTimeSlot !== undefined ||
      d.zoneId !== undefined ||
      d.guestCount !== undefined ||
      d.isExclusiveBuyout !== undefined
    ) {
      syncLeadToGoogleCalendar(updated.id).catch(() => {});
    }

    return NextResponse.json(dto);
  } catch (err) {
    console.error("Update lead error:", err);
    return NextResponse.json({ error: "Błąd aktualizacji leada" }, { status: 500 });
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
    await prisma.lead.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Nie znaleziono leada" }, { status: 404 });
  }
}
