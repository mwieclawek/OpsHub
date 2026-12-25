import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin, requireApiAuth } from "@/lib/auth-helpers";
import { getWorkspaceConfig, serializeWorkspaceConfig } from "@/lib/workspace";
import { cachedCatalogSchema, profitabilityRulesSchema } from "@/lib/types";

const updateWorkspaceSchema = z.object({
  venueName: z.string().min(1).optional(),
  logoUrl: z.string().url().nullable().optional().or(z.literal("")),
  accentColorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Kolor musi być w formacie HEX (#RRGGBB)")
    .optional(),
  currency: z.string().min(1).max(10).optional(),
  defaultVatRate: z.coerce.number().min(0).max(100).optional(),
  timezone: z.string().min(1).optional(),
  posSystemName: z.string().min(1).optional(),
  catalogMode: z.enum(["EXTERNAL_URL", "INTERNAL"]).optional(),
  externalCatalogUrl: z.string().url().nullable().optional().or(z.literal("")),
  cachedCatalogJson: cachedCatalogSchema.optional(),
  toneOfVoiceExamplesJson: z.array(z.string()).optional(),
  aiModelFast: z.string().min(1).optional(),
  aiModelDraft: z.string().min(1).optional(),
  profitabilityRulesJson: profitabilityRulesSchema.optional(),
  taskCategoriesJson: z.array(z.string().min(1)).optional(),
  emailSendingEnabled: z.boolean().optional(),
  sharedGoogleCalendarId: z.string().nullable().optional().or(z.literal("")),
  zombieThresholdDays: z.coerce.number().int().min(1).max(365).optional(),
  followUpSilenceHours: z.coerce.number().int().min(1).max(720).optional(),
  qrReportSecretSlug: z
    .string()
    .min(3)
    .regex(/^[a-zA-Z0-9_-]+$/, "Slug może zawierać tylko litery, cyfry, - i _")
    .optional(),
});

export async function GET() {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const config = await getWorkspaceConfig();
  return NextResponse.json(config);
}

export async function PATCH(req: Request) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = updateWorkspaceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane konfiguracji" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const data: Record<string, unknown> = {};

    if (d.venueName !== undefined) data.venueName = d.venueName.trim();
    if (d.logoUrl !== undefined) data.logoUrl = d.logoUrl ? d.logoUrl.trim() : null;
    if (d.accentColorHex !== undefined) data.accentColorHex = d.accentColorHex;
    if (d.currency !== undefined) data.currency = d.currency.trim().toUpperCase();
    if (d.defaultVatRate !== undefined) data.defaultVatRate = d.defaultVatRate;
    if (d.timezone !== undefined) data.timezone = d.timezone.trim();
    if (d.posSystemName !== undefined) data.posSystemName = d.posSystemName.trim();
    if (d.catalogMode !== undefined) data.catalogMode = d.catalogMode;
    if (d.externalCatalogUrl !== undefined) {
      data.externalCatalogUrl = d.externalCatalogUrl ? d.externalCatalogUrl.trim() : null;
    }
    if (d.cachedCatalogJson !== undefined) {
      data.cachedCatalogJson = d.cachedCatalogJson;
      data.cachedCatalogUpdatedAt = new Date();
    }
    if (d.toneOfVoiceExamplesJson !== undefined) {
      data.toneOfVoiceExamplesJson = d.toneOfVoiceExamplesJson;
    }
    if (d.aiModelFast !== undefined) {
      data.aiModelFast = d.aiModelFast.trim();
    }
    if (d.aiModelDraft !== undefined) {
      data.aiModelDraft = d.aiModelDraft.trim();
    }
    if (d.profitabilityRulesJson !== undefined) {
      data.profitabilityRulesJson = d.profitabilityRulesJson;
    }
    if (d.taskCategoriesJson !== undefined) {
      data.taskCategoriesJson = d.taskCategoriesJson;
    }
    if (d.emailSendingEnabled !== undefined) {
      data.emailSendingEnabled = d.emailSendingEnabled;
    }
    if (d.sharedGoogleCalendarId !== undefined) {
      data.sharedGoogleCalendarId = d.sharedGoogleCalendarId
        ? d.sharedGoogleCalendarId.trim()
        : null;
    }
    if (d.zombieThresholdDays !== undefined) {
      data.zombieThresholdDays = d.zombieThresholdDays;
    }
    if (d.followUpSilenceHours !== undefined) {
      data.followUpSilenceHours = d.followUpSilenceHours;
    }
    if (d.qrReportSecretSlug !== undefined) {
      data.qrReportSecretSlug = d.qrReportSecretSlug.trim();
    }

    const updated = await prisma.workspaceConfig.upsert({
      where: { id: "default" },
      update: data,
      create: {
        id: "default",
        ...data,
      },
    });

    return NextResponse.json(serializeWorkspaceConfig(updated));
  } catch (err) {
    console.error("Update workspace config error:", err);
    return NextResponse.json(
      { error: "Błąd zapisu konfiguracji lokalu" },
      { status: 500 }
    );
  }
}
