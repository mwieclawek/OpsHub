import { requireAuth } from "@/lib/auth-helpers";
import { isEncryptionConfigured } from "@/lib/crypto";
import { isEmailSendingLockedByEnv } from "@/lib/email/transport";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { SettingsView } from "@/components/settings/SettingsView";
import type { CronRunLogDTO, ProcessStep, WorkspaceIntegrationDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    integrationSuccess?: string;
    integrationError?: string;
  }>;
}) {
  const currentUser = await requireAuth();
  const params = await searchParams;

  const [config, users, zones, templates, myPushCount, rawIntegrations, rawCronLogs] =
    await Promise.all([
      getWorkspaceConfig(),
      prisma.user.findMany({
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          email: true,
          roleLabel: true,
          isAdmin: true,
          competenciesPrompt: true,
          colorHex: true,
          avatarUrl: true,
          isActive: true,
        },
      }),
      prisma.zone.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      prisma.processTemplate.findMany({
        include: { _count: { select: { instances: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.pushSubscription.count({ where: { userId: currentUser.id } }),
      currentUser.isAdmin
        ? prisma.workspaceIntegration.findMany({
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      currentUser.isAdmin
        ? prisma.cronRunLog.findMany({
            orderBy: { startedAt: "desc" },
            take: 20,
          })
        : Promise.resolve([]),
    ]);

  const cronLogs: CronRunLogDTO[] = rawCronLogs.map((log) => ({
    id: log.id,
    jobName: log.jobName,
    status: log.status,
    summary: log.summary,
    durationMs: log.durationMs,
    startedAt: log.startedAt.toISOString(),
    finishedAt: log.finishedAt.toISOString(),
  }));

  const integrations: WorkspaceIntegrationDTO[] = rawIntegrations.map((item) => ({
    id: item.id,
    provider: item.provider,
    accountEmail: item.accountEmail,
    label: item.label,
    scopes: item.scopes,
    status: item.status,
    tokenExpiresAt: item.tokenExpiresAt?.toISOString() ?? null,
    lastSyncAt: item.lastSyncAt?.toISOString() ?? null,
    lastError: item.lastError,
    hasRefreshToken: Boolean(item.encryptedRefreshToken),
    createdAt: item.createdAt.toISOString(),
  }));

  const googleWorkspaceOAuthConfigured = Boolean(
    process.env.GOOGLE_WORKSPACE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_WORKSPACE_CLIENT_SECRET?.trim()
  );

  return (
    <SettingsView
      config={config}
      users={users}
      zones={zones.map((z) => ({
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
      }))}
      templates={templates.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        defaultRecurrenceDays: t.defaultRecurrenceDays,
        stepsJson: Array.isArray(t.stepsJson)
          ? (t.stepsJson as unknown as ProcessStep[])
          : [],
        _count: t._count,
      }))}
      integrations={integrations}
      cronLogs={cronLogs}
      googleWorkspaceOAuthConfigured={googleWorkspaceOAuthConfigured}
      encryptionConfigured={isEncryptionConfigured()}
      emailSendingLockedByEnv={isEmailSendingLockedByEnv()}
      isAdmin={currentUser.isAdmin}
      vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ""}
      myPushCount={myPushCount}
      initialTab={params.tab}
      integrationSuccess={params.integrationSuccess}
      integrationError={params.integrationError}
    />
  );
}
