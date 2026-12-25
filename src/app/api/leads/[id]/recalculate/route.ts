import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";
import { getWorkspaceConfig } from "@/lib/workspace";
import { getLeadDetailDTO, recalculateLeadEconomicsFromDb } from "@/lib/leads";
import { generateClientDraftReply } from "@/lib/ai/leadProcessor";

// SECURITY: Never reads or passes InternalNote to AI copywriter!

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const body = await req.json().catch(() => ({}));
    const regenerateDraft = Boolean(body?.regenerateDraft);

    const economics = await recalculateLeadEconomicsFromDb(id);
    if (!economics) {
      return NextResponse.json({ error: "Nie znaleziono leada" }, { status: 404 });
    }

    if (regenerateDraft) {
      const config = await getWorkspaceConfig();
      const lead = await prisma.lead.findUnique({
        where: { id },
        select: {
          id: true,
          clientName: true,
          subject: true,
          eventDate: true,
          guestCount: true,
          dietaryNotes: true,
          messages: {
            orderBy: { sentAt: "asc" },
            select: { direction: true, sender: true, bodyText: true },
          },
        },
      });

      if (lead) {
        const conversationText =
          lead.messages
            .map(
              (m) =>
                `[${m.direction === "INBOUND" ? "KLIENT" : "LOKAL"} — ${m.sender}]:\n${m.bodyText}`
            )
            .join("\n\n") || `Zapytanie od ${lead.clientName}: ${lead.subject}`;

        const draftReply = await generateClientDraftReply({
          config,
          clientName: lead.clientName,
          subject: lead.subject,
          conversationText,
          economics,
          dietaryNotes: lead.dietaryNotes,
          eventDate: lead.eventDate,
          guestCount: lead.guestCount,
        });

        await prisma.lead.update({
          where: { id: lead.id },
          data: { aiDraftReply: draftReply },
        });
      }
    }

    const dto = await getLeadDetailDTO(id);
    return NextResponse.json(dto);
  } catch (err) {
    console.error("Recalculate lead error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Błąd przeliczenia leada" },
      { status: 500 }
    );
  }
}
