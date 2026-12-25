import { requireAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { LeadsBoardView } from "@/components/leads/LeadsBoardView";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  const currentUser = await requireAuth();

  const [leads, users, gmailIntegration] = await Promise.all([
    prisma.lead.findMany({
      where: { status: { not: "ARCHIVED" } },
      include: {
        owner: { select: { name: true, colorHex: true } },
        zone: { select: { name: true } },
      },
      orderBy: { lastActivityAt: "desc" },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, colorHex: true },
    }),
    prisma.workspaceIntegration.findFirst({
      where: { provider: "GMAIL_OAUTH", status: "CONNECTED" },
      select: { id: true },
    }),
  ]);

  return (
    <LeadsBoardView
      leads={leads.map((l) => ({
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
        hasPendingMenuDiff: Boolean(l.pendingMenuDiffJson),
        lastActivityAt: l.lastActivityAt.toISOString(),
        createdAt: l.createdAt.toISOString(),
      }))}
      users={users}
      isAdmin={currentUser.isAdmin}
      gmailConnected={Boolean(gmailIntegration)}
    />
  );
}
