import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";
import { getWorkspaceConfig } from "@/lib/workspace";
import {
  getLeadDetailDTO,
  parseEventMenu,
  parsePendingMenuDiff,
} from "@/lib/leads";
import { buildPendingMenuDiff, parseMenuFromText } from "@/lib/ai/menuParser";

const menuActionSchema = z.object({
  action: z.enum(["PARSE_AI", "APPROVE_DIFF", "REJECT_DIFF"]),
  customText: z.string().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = menuActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Nieprawidłowa akcja menu" }, { status: 400 });
    }

    const lead = await prisma.lead.findUnique({
      where: { id },
      include: {
        messages: {
          where: { direction: "INBOUND" },
          orderBy: { sentAt: "asc" },
          select: { sender: true, bodyText: true },
        },
      },
    });
    if (!lead) {
      return NextResponse.json({ error: "Nie znaleziono leada" }, { status: 404 });
    }

    if (parsed.data.action === "APPROVE_DIFF") {
      const pending = parsePendingMenuDiff(lead.pendingMenuDiffJson);
      if (!pending) {
        return NextResponse.json({ error: "Brak oczekującego diffu menu" }, { status: 400 });
      }
      await prisma.lead.update({
        where: { id },
        data: {
          eventMenuJson: pending.proposedMenu as unknown as Prisma.InputJsonValue,
          pendingMenuDiffJson: Prisma.DbNull,
          lastActivityAt: new Date(),
        },
      });
    } else if (parsed.data.action === "REJECT_DIFF") {
      await prisma.lead.update({
        where: { id },
        data: {
          pendingMenuDiffJson: Prisma.DbNull,
          lastActivityAt: new Date(),
        },
      });
    } else if (parsed.data.action === "PARSE_AI") {
      const sourceText =
        parsed.data.customText?.trim() ||
        lead.messages.map((m) => `[${m.sender}]:\n${m.bodyText}`).join("\n\n");

      if (!sourceText) {
        return NextResponse.json(
          { error: "Brak wiadomości od klienta do analizy menu." },
          { status: 400 }
        );
      }

      const config = await getWorkspaceConfig();
      const existingMenu = parseEventMenu(lead.eventMenuJson);
      const result = await parseMenuFromText({
        config,
        messageText: sourceText,
        existingMenu,
        offerTemplateSlug: lead.offerTemplateSlug,
      });

      // SECURITY: If eventMenuJson already exists, ALWAYS stage changes in pendingMenuDiffJson
      if (existingMenu) {
        const diff = buildPendingMenuDiff(
          result.menu,
          "Analiza wątku AI",
          result.changeSummary
        );
        await prisma.lead.update({
          where: { id },
          data: {
            pendingMenuDiffJson: diff as unknown as Prisma.InputJsonValue,
            lastActivityAt: new Date(),
          },
        });
      } else {
        await prisma.lead.update({
          where: { id },
          data: {
            eventMenuJson: result.menu as unknown as Prisma.InputJsonValue,
            lastActivityAt: new Date(),
          },
        });
      }
    }

    const dto = await getLeadDetailDTO(id);
    return NextResponse.json(dto);
  } catch (err) {
    console.error("Lead menu action error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Błąd przetwarzania menu" },
      { status: 500 }
    );
  }
}
