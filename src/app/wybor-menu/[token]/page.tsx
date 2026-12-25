import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { parseEventMenu } from "@/lib/leads";
import { PublicClientMenu } from "@/components/leads/PublicClientMenu";

export const dynamic = "force-dynamic";

// SECURITY: Strictly excludes InternalNote, economicsJson, prices, and kitchen notes.

export default async function PublicMenuPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const [config, lead] = await Promise.all([
    getWorkspaceConfig(),
    prisma.lead.findUnique({
      where: { clientMenuToken: token },
      select: {
        clientName: true,
        eventDate: true,
        eventTimeSlot: true,
        guestCount: true,
        offerTemplateSlug: true,
        clientMenuLinkMode: true,
        clientMenuSubmittedAt: true,
        eventMenuJson: true,
        zone: { select: { name: true } },
      },
    }),
  ]);

  if (!lead) {
    notFound();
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
            isCustom: false,
            requiresKitchenApproval: false,
            kitchenNote: "",
          })),
        })),
        dietaryBreakdown: rawMenu.dietaryBreakdown,
        beveragesAndAlcoholNotes: rawMenu.beveragesAndAlcoholNotes,
        roomSetupNotes: "",
        missingOrDiscrepancies: [],
      }
    : null;

  return (
    <PublicClientMenu
      token={token}
      venueName={config.venueName}
      logoUrl={config.logoUrl}
      accentColorHex={config.accentColorHex}
      clientName={lead.clientName}
      eventDate={lead.eventDate?.toISOString() ?? null}
      eventTimeSlot={lead.eventTimeSlot}
      guestCount={lead.guestCount}
      zoneName={lead.zone?.name ?? null}
      mode={lead.clientMenuLinkMode}
      submittedAt={lead.clientMenuSubmittedAt?.toISOString() ?? null}
      initialMenu={sanitizedMenu}
      catalogSections={catalogSections}
    />
  );
}
