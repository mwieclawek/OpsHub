import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  calculateLeadEconomics,
  type SameDayLeadInput,
} from "@/lib/economics/calculator";
import { getWorkspaceConfig } from "@/lib/workspace";
import {
  eventMenuSchema,
  extraChargeSchema,
  pendingMenuDiffSchema,
  type EventMenu,
  type ExtraCharge,
  type LeadDetailDTO,
  type LeadEconomicsResult,
  type PendingMenuDiff,
  type ZoneDTO,
} from "@/lib/types";

export async function getAllZonesDTO(): Promise<ZoneDTO[]> {
  const rows = await prisma.zone.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return rows.map((z) => ({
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
  }));
}

export async function getSameDayLeads(eventDate: Date): Promise<SameDayLeadInput[]> {
  const start = new Date(eventDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(eventDate);
  end.setHours(23, 59, 59, 999);

  const leads = await prisma.lead.findMany({
    where: {
      eventDate: { gte: start, lte: end },
      status: { in: ["NEW", "CONSULTATION", "OFFER_SENT", "CONFIRMED"] },
    },
    include: { zone: { select: { name: true } } },
  });

  return leads.map((l) => ({
    id: l.id,
    clientName: l.clientName,
    zoneId: l.zoneId,
    zoneName: l.zone?.name ?? null,
    guestCount: l.guestCount,
    status: l.status,
    isExclusiveBuyout: l.isExclusiveBuyout,
  }));
}

export async function recalculateLeadEconomicsFromDb(leadId: string): Promise<LeadEconomicsResult | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
  });
  if (!lead) return null;

  const [config, zones, sameDayLeads] = await Promise.all([
    getWorkspaceConfig(),
    getAllZonesDTO(),
    lead.eventDate ? getSameDayLeads(lead.eventDate) : Promise.resolve([]),
  ]);

  const economics = calculateLeadEconomics({
    config,
    zones,
    zoneId: lead.zoneId,
    guestCount: lead.guestCount,
    eventDate: lead.eventDate,
    eventTimeSlot: lead.eventTimeSlot,
    agreedPricePerPerson: lead.agreedPricePerPerson
      ? lead.agreedPricePerPerson.toNumber()
      : null,
    sameDayLeads,
    excludeLeadId: lead.id,
  });

  await prisma.lead.update({
    where: { id: lead.id },
    data: {
      economicsJson: economics as unknown as Prisma.InputJsonValue,
    },
  });

  return economics;
}

export function parseEventMenu(raw: unknown): EventMenu | null {
  if (!raw) return null;
  const parsed = eventMenuSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parsePendingMenuDiff(raw: unknown): PendingMenuDiff | null {
  if (!raw) return null;
  const parsed = pendingMenuDiffSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseExtraCharges(raw: unknown): ExtraCharge[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => extraChargeSchema.safeParse(item))
    .filter((r) => r.success)
    .map((r) => r.data);
}

export async function getLeadDetailDTO(leadId: string): Promise<LeadDetailDTO | null> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    include: {
      owner: { select: { id: true, name: true, colorHex: true } },
      ballInCourtUser: { select: { id: true, name: true } },
      depositVerifiedBy: { select: { name: true } },
      zone: { select: { id: true, name: true } },
      messages: { orderBy: { sentAt: "asc" } },
      internalNotes: {
        orderBy: { createdAt: "desc" },
        include: { author: { select: { id: true, name: true, colorHex: true } } },
      },
    },
  });

  if (!lead) return null;

  return {
    id: lead.id,
    source: lead.source,
    status: lead.status,
    ownerId: lead.ownerId,
    ownerName: lead.owner.name,
    ownerColorHex: lead.owner.colorHex,
    ballInCourtUserId: lead.ballInCourtUserId,
    ballInCourtUserName: lead.ballInCourtUser?.name ?? null,
    clientName: lead.clientName,
    clientEmail: lead.clientEmail,
    clientPhone: lead.clientPhone,
    gmailThreadId: lead.gmailThreadId,
    gmailLastMessageId: lead.gmailLastMessageId,
    subject: lead.subject,
    eventDate: lead.eventDate?.toISOString() ?? null,
    eventTimeSlot: lead.eventTimeSlot,
    durationLabel: lead.durationLabel,
    guestCount: lead.guestCount,
    eventType: lead.eventType,
    dietaryNotes: lead.dietaryNotes,
    zoneId: lead.zoneId,
    zoneName: lead.zone?.name ?? null,
    isExclusiveBuyout: lead.isExclusiveBuyout,
    aiSummary: lead.aiSummary,
    aiConfidence: lead.aiConfidence,
    aiDraftReply: lead.aiDraftReply,
    economicsJson: (lead.economicsJson as unknown as LeadEconomicsResult) ?? null,
    offerTemplateSlug: lead.offerTemplateSlug,
    clientMenuToken: lead.clientMenuToken,
    clientMenuLinkMode: lead.clientMenuLinkMode,
    clientMenuSubmittedAt: lead.clientMenuSubmittedAt?.toISOString() ?? null,
    eventMenuJson: parseEventMenu(lead.eventMenuJson),
    pendingMenuDiffJson: parsePendingMenuDiff(lead.pendingMenuDiffJson),
    depositStatus: lead.depositStatus,
    depositAmount: lead.depositAmount ? lead.depositAmount.toNumber() : null,
    depositDueDate: lead.depositDueDate?.toISOString() ?? null,
    depositReportedAt: lead.depositReportedAt?.toISOString() ?? null,
    depositProofNote: lead.depositProofNote,
    depositVerifiedAt: lead.depositVerifiedAt?.toISOString() ?? null,
    depositVerifiedByName: lead.depositVerifiedBy?.name ?? null,
    agreedPricePerPerson: lead.agreedPricePerPerson
      ? lead.agreedPricePerPerson.toNumber()
      : null,
    extraChargesJson: parseExtraCharges(lead.extraChargesJson),
    offerSentAt: lead.offerSentAt?.toISOString() ?? null,
    lastActivityAt: lead.lastActivityAt.toISOString(),
    nextFollowUpAt: lead.nextFollowUpAt?.toISOString() ?? null,
    hasPendingMenuDiff: Boolean(lead.pendingMenuDiffJson),
    createdAt: lead.createdAt.toISOString(),
    messages: lead.messages.map((m) => ({
      id: m.id,
      direction: m.direction,
      sender: m.sender,
      bodyText: m.bodyText,
      hasAttachments: m.hasAttachments,
      sentAt: m.sentAt.toISOString(),
      externalId: m.externalId,
    })),
    internalNotes: lead.internalNotes.map((n) => ({
      id: n.id,
      content: n.content,
      createdAt: n.createdAt.toISOString(),
      author: n.author,
    })),
  };
}
