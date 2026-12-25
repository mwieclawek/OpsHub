import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { parseEventMenu } from "@/lib/leads";
import { eventMenuSchema } from "@/lib/types";
import { buildPendingMenuDiff } from "@/lib/ai/menuParser";
import { sendPushToUser } from "@/lib/push";

// ============================================================
// Public client menu endpoint (/wybor-menu/[token]).
// SECURITY: STRICTLY excludes InternalNote, economicsJson, prices, and kitchen notes!
// ============================================================

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const [config, lead] = await Promise.all([
    getWorkspaceConfig(),
    prisma.lead.findUnique({
      where: { clientMenuToken: token },
      select: {
        clientName: true,
        eventDate: true,
        eventTimeSlot: true,
        guestCount: true,
        eventType: true,
        dietaryNotes: true,
        offerTemplateSlug: true,
        clientMenuLinkMode: true,
        clientMenuSubmittedAt: true,
        eventMenuJson: true,
        zone: { select: { name: true } },
      },
    }),
  ]);

  if (!lead) {
    return NextResponse.json({ error: "Link jest nieprawidłowy lub wygasł." }, { status: 404 });
  }

  const matchedPkg = lead.offerTemplateSlug
    ? config.cachedCatalogJson.packages.find((p) => p.slug === lead.offerTemplateSlug)
    : null;
  const catalogSections =
    matchedPkg && matchedPkg.sections.length > 0
      ? matchedPkg.sections
      : config.cachedCatalogJson.menuSections.map((s) => ({
          ...s,
          pickMin: null,
          pickMax: null,
          perPersonNote: null,
        }));

  const rawMenu = parseEventMenu(lead.eventMenuJson);
  const sanitizedMenu = rawMenu
    ? {
        sections: rawMenu.sections.map((s) => ({
          title: s.title,
          servingStyle: s.servingStyle,
          plannedServeTime: s.plannedServeTime,
          items: s.items.map((i) => ({
            name: i.name,
            quantityNote: i.quantityNote,
            isCustom: i.isCustom,
          })),
        })),
        dietaryBreakdown: rawMenu.dietaryBreakdown,
        beveragesAndAlcoholNotes: rawMenu.beveragesAndAlcoholNotes,
        roomSetupNotes: rawMenu.roomSetupNotes,
        missingOrDiscrepancies: [],
      }
    : null;

  return NextResponse.json({
    venueName: config.venueName,
    logoUrl: config.logoUrl,
    accentColorHex: config.accentColorHex,
    clientName: lead.clientName,
    eventDate: lead.eventDate?.toISOString() ?? null,
    eventTimeSlot: lead.eventTimeSlot,
    guestCount: lead.guestCount,
    eventType: lead.eventType,
    dietaryNotes: lead.dietaryNotes,
    zoneName: lead.zone?.name ?? null,
    mode: lead.clientMenuLinkMode,
    submittedAt: lead.clientMenuSubmittedAt?.toISOString() ?? null,
    menu: sanitizedMenu,
    catalogSections,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  try {
    const lead = await prisma.lead.findUnique({
      where: { clientMenuToken: token },
      select: {
        id: true,
        ownerId: true,
        clientName: true,
        clientMenuLinkMode: true,
        eventMenuJson: true,
      },
    });

    if (!lead) {
      return NextResponse.json({ error: "Link jest nieprawidłowy lub wygasł." }, { status: 404 });
    }

    const body = await req.json();
    const now = new Date();
    const config = await getWorkspaceConfig();

    if (lead.clientMenuLinkMode === "READ_ONLY_CONFIRM") {
      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          clientMenuSubmittedAt: now,
          lastActivityAt: now,
        },
      });
    } else {
      const parsed = eventMenuSchema.safeParse(body?.menu);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Nieprawidłowy format przesłanego menu." },
          { status: 400 }
        );
      }

      const existingMenu = parseEventMenu(lead.eventMenuJson);
      if (existingMenu) {
        const diff = buildPendingMenuDiff(
          parsed.data,
          `Formularz klienta (${lead.clientName})`,
          "Klient przesłał aktualizację wyboru menu."
        );
        await prisma.lead.update({
          where: { id: lead.id },
          data: {
            pendingMenuDiffJson: diff as unknown as Prisma.InputJsonValue,
            clientMenuSubmittedAt: now,
            lastActivityAt: now,
          },
        });
      } else {
        await prisma.lead.update({
          where: { id: lead.id },
          data: {
            eventMenuJson: parsed.data as unknown as Prisma.InputJsonValue,
            clientMenuSubmittedAt: now,
            lastActivityAt: now,
          },
        });
      }
    }

    await sendPushToUser(lead.ownerId, {
      title: `${config.venueName} — Menu klienta`,
      body:
        lead.clientMenuLinkMode === "READ_ONLY_CONFIRM"
          ? `${lead.clientName} potwierdził(a) menu.`
          : `${lead.clientName} przesłał(a) wybór menu (do zatwierdzenia).`,
      url: `/leads/${lead.id}`,
      tag: `menu-${lead.id}`,
    }).catch(() => {});

    return NextResponse.json({ ok: true, submittedAt: now.toISOString() });
  } catch (err) {
    console.error("Public menu submit error:", err);
    return NextResponse.json({ error: "Błąd zapisu menu" }, { status: 500 });
  }
}
