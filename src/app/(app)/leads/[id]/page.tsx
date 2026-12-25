import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { getAllZonesDTO, getLeadDetailDTO } from "@/lib/leads";
import { hasGmailSendScope, isEmailSendingAllowed } from "@/lib/email/transport";
import { LeadDetailView } from "@/components/leads/LeadDetailView";

export const dynamic = "force-dynamic";

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAuth();
  const { id } = await params;

  const [lead, config, users, zones, gmailIntegration] = await Promise.all([
    getLeadDetailDTO(id),
    getWorkspaceConfig(),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, colorHex: true, roleLabel: true },
    }),
    getAllZonesDTO(),
    prisma.workspaceIntegration.findFirst({
      where: {
        provider: "GMAIL_OAUTH",
        OR: [
          { status: "CONNECTED" },
          { status: "ERROR", encryptedRefreshToken: { not: null } },
        ],
      },
      select: { id: true, scopes: true },
    }),
  ]);

  if (!lead) {
    notFound();
  }

  const emailSendingAllowed =
    isEmailSendingAllowed(config) && hasGmailSendScope(gmailIntegration?.scopes);

  return (
    <LeadDetailView
      initialLead={lead}
      config={config}
      users={users}
      zones={zones}
      gmailConnected={Boolean(gmailIntegration)}
      emailSendingAllowed={emailSendingAllowed}
    />
  );
}
