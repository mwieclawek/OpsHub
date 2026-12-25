import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  cachedCatalogSchema,
  DEFAULT_PROFITABILITY_RULES,
  DEFAULT_TASK_CATEGORIES,
  FALLBACK_WORKSPACE_CONFIG,
  profitabilityRulesSchema,
  type WorkspaceConfigDTO,
} from "@/lib/types";

export function serializeWorkspaceConfig(row: {
  id: string;
  venueName: string;
  logoUrl: string | null;
  accentColorHex: string;
  currency: string;
  defaultVatRate: { toNumber(): number } | number;
  timezone: string;
  posSystemName: string;
  catalogMode: "EXTERNAL_URL" | "INTERNAL";
  externalCatalogUrl: string | null;
  cachedCatalogJson: unknown;
  cachedCatalogUpdatedAt: Date | null;
  toneOfVoiceExamplesJson: unknown;
  aiModelFast: string;
  aiModelDraft: string;
  profitabilityRulesJson: unknown;
  taskCategoriesJson: unknown;
  emailSendingEnabled: boolean;
  sharedGoogleCalendarId: string | null;
  zombieThresholdDays: number;
  followUpSilenceHours: number;
  qrReportSecretSlug: string;
  lastGmailSyncAt: Date | null;
  lastRadarCronAt: Date | null;
}): WorkspaceConfigDTO {
  const parsedCatalog = cachedCatalogSchema.safeParse(row.cachedCatalogJson);
  const parsedRules = profitabilityRulesSchema.safeParse(row.profitabilityRulesJson);
  const tone = Array.isArray(row.toneOfVoiceExamplesJson)
    ? row.toneOfVoiceExamplesJson.filter((x): x is string => typeof x === "string")
    : [];
  const categories = Array.isArray(row.taskCategoriesJson)
    ? row.taskCategoriesJson.filter((x): x is string => typeof x === "string")
    : DEFAULT_TASK_CATEGORIES;

  return {
    id: row.id,
    venueName: row.venueName,
    logoUrl: row.logoUrl,
    accentColorHex: row.accentColorHex,
    currency: row.currency,
    defaultVatRate:
      typeof row.defaultVatRate === "number"
        ? row.defaultVatRate
        : row.defaultVatRate.toNumber(),
    timezone: row.timezone,
    posSystemName: row.posSystemName,
    catalogMode: row.catalogMode,
    externalCatalogUrl: row.externalCatalogUrl,
    cachedCatalogJson: parsedCatalog.success
      ? parsedCatalog.data
      : { packages: [], menuSections: [] },
    cachedCatalogUpdatedAt: row.cachedCatalogUpdatedAt?.toISOString() ?? null,
    toneOfVoiceExamplesJson: tone,
    aiModelFast: row.aiModelFast || process.env.GEMINI_MODEL_FAST || "gemini-3.5-flash-lite",
    aiModelDraft: row.aiModelDraft || process.env.GEMINI_MODEL_DRAFT || "gemini-3.5-flash-lite",
    profitabilityRulesJson: parsedRules.success
      ? parsedRules.data
      : DEFAULT_PROFITABILITY_RULES,
    taskCategoriesJson: categories.length > 0 ? categories : DEFAULT_TASK_CATEGORIES,
    emailSendingEnabled: Boolean(row.emailSendingEnabled),
    sharedGoogleCalendarId: row.sharedGoogleCalendarId,
    zombieThresholdDays: row.zombieThresholdDays,
    followUpSilenceHours: row.followUpSilenceHours,
    qrReportSecretSlug: row.qrReportSecretSlug,
    lastGmailSyncAt: row.lastGmailSyncAt?.toISOString() ?? null,
    lastRadarCronAt: row.lastRadarCronAt?.toISOString() ?? null,
  };
}

export async function getWorkspaceConfig(): Promise<WorkspaceConfigDTO> {
  try {
    let row = await prisma.workspaceConfig.findUnique({
      where: { id: "default" },
    });

    if (!row) {
      row = await prisma.workspaceConfig.upsert({
        where: { id: "default" },
        update: {},
        create: {
          id: "default",
          venueName: FALLBACK_WORKSPACE_CONFIG.venueName,
          accentColorHex: FALLBACK_WORKSPACE_CONFIG.accentColorHex,
          currency: FALLBACK_WORKSPACE_CONFIG.currency,
          defaultVatRate: FALLBACK_WORKSPACE_CONFIG.defaultVatRate,
          timezone: FALLBACK_WORKSPACE_CONFIG.timezone,
          posSystemName: FALLBACK_WORKSPACE_CONFIG.posSystemName,
          catalogMode: FALLBACK_WORKSPACE_CONFIG.catalogMode,
          cachedCatalogJson: FALLBACK_WORKSPACE_CONFIG.cachedCatalogJson as Prisma.InputJsonValue,
          toneOfVoiceExamplesJson: [],
          profitabilityRulesJson: DEFAULT_PROFITABILITY_RULES as Prisma.InputJsonValue,
          taskCategoriesJson: DEFAULT_TASK_CATEGORIES as Prisma.InputJsonValue,
        },
      });
    }

    return serializeWorkspaceConfig(row);
  } catch {
    return FALLBACK_WORKSPACE_CONFIG;
  }
}
