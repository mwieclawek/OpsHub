import { z } from "zod";

// ============================================================
// JSON Field Schemas & Types
// ============================================================

export const processStepSchema = z.object({
  title: z.string().min(1, "Tytuł kroku jest wymagany"),
  description: z.string().optional().default(""),
  offsetDays: z.coerce.number().int().min(-365).max(365),
  defaultOwnerUserId: z.string().optional().nullable(),
  category: z.string().min(1).default("Operacje"),
  priority: z.enum(["URGENT", "NORMAL", "LOW"]).default("NORMAL"),
});

export type ProcessStep = z.infer<typeof processStepSchema>;

export const profitabilityRulesSchema = z.object({
  defaultFoodCostPercent: z.coerce.number().min(0).max(100).default(30),
  primeTimeDays: z.array(z.coerce.number().int().min(0).max(6)).default([5, 6]),
  primeTimeStartHour: z.coerce.number().int().min(0).max(23).default(17),
  primeTimeEndHour: z.coerce.number().int().min(0).max(23).default(23),
  defaultWalkInRevenuePerZone: z.coerce.number().min(0).default(2500),
  depositPercent: z.coerce.number().min(0).max(100).default(30),
  holdExpiryHours: z.coerce.number().int().min(1).max(720).default(48),
});

export type ProfitabilityRules = z.infer<typeof profitabilityRulesSchema>;

export const catalogPackageSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  pricePerPerson: z.coerce.number().min(0),
  currency: z.string().default("PLN"),
  description: z.string().optional().default(""),
  rules: z.record(z.string(), z.unknown()).optional(),
});

export type CatalogPackage = z.infer<typeof catalogPackageSchema>;

export const cachedCatalogSchema = z.object({
  packages: z.array(catalogPackageSchema).default([]),
  menuSections: z
    .array(
      z.object({
        title: z.string(),
        servingStyle: z.string().optional().default(""),
        items: z.array(z.string()).default([]),
      })
    )
    .default([]),
});

export type CachedCatalog = z.infer<typeof cachedCatalogSchema>;

export const taskChecklistItemSchema = z.object({
  id: z.string(),
  text: z.string(),
  done: z.boolean(),
});

export type TaskChecklistItem = z.infer<typeof taskChecklistItemSchema>;

// ============================================================
// DTOs (Client-safe serialized models)
// ============================================================

export interface WorkspaceConfigDTO {
  id: string;
  venueName: string;
  logoUrl: string | null;
  accentColorHex: string;
  currency: string;
  defaultVatRate: number;
  timezone: string;
  posSystemName: string;
  catalogMode: "EXTERNAL_URL" | "INTERNAL";
  externalCatalogUrl: string | null;
  cachedCatalogJson: CachedCatalog;
  cachedCatalogUpdatedAt: string | null;
  toneOfVoiceExamplesJson: string[];
  aiModelFast: string;
  aiModelDraft: string;
  profitabilityRulesJson: ProfitabilityRules;
  taskCategoriesJson: string[];
  sharedGoogleCalendarId: string | null;
  zombieThresholdDays: number;
  followUpSilenceHours: number;
  qrReportSecretSlug: string;
  lastGmailSyncAt: string | null;
  lastRadarCronAt: string | null;
}

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  roleLabel: string;
  isAdmin: boolean;
  competenciesPrompt: string;
  colorHex: string;
  avatarUrl: string | null;
  isActive: boolean;
}

export interface ZoneDTO {
  id: string;
  name: string;
  maxCapacity: number;
  exclusiveBuyoutThreshold: number | null;
  isSeasonal: boolean;
  isActive: boolean;
  walkInOpportunityCost: number | null;
  sortOrder: number;
}

export interface ProcessTemplateDTO {
  id: string;
  name: string;
  description: string | null;
  defaultRecurrenceDays: number | null;
  stepsJson: ProcessStep[];
  _count?: { instances: number };
}

export interface ProcessInstanceDTO {
  id: string;
  templateId: string;
  templateName: string;
  name: string;
  targetDate: string;
  status: "ACTIVE" | "COMPLETED";
  totalTasks: number;
  completedTasks: number;
}

export interface InternalNoteDTO {
  id: string;
  content: string;
  createdAt: string;
  author: Pick<UserDTO, "id" | "name" | "colorHex">;
}

export interface TaskDTO {
  id: string;
  title: string;
  description: string | null;
  status: "TODO" | "IN_PROGRESS" | "WAITING" | "DONE" | "ARCHIVED";
  waitingOn: string | null;
  priority: "URGENT" | "NORMAL" | "LOW";
  category: string;
  ownerId: string;
  owner: Pick<UserDTO, "id" | "name" | "colorHex" | "roleLabel">;
  dueDate: string | null;
  lastActivityAt: string;
  isRecurring: boolean;
  recurrenceRule: string | null;
  processInstanceId: string | null;
  processInstanceName: string | null;
  relatedLeadId: string | null;
  checklistJson: TaskChecklistItem[];
  photoUrl: string | null;
  internalNotes: InternalNoteDTO[];
}

export interface ReservationDTO {
  id: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  reservationDate: string;
  guestCount: number;
  notes: string | null;
  status: "PENDING_POS" | "ENTERED_POS" | "CANCELLED";
  enteredByUserId: string | null;
  enteredByName: string | null;
  enteredAt: string | null;
  createdAt: string;
}

export interface LeadSummaryDTO {
  id: string;
  source: "GMAIL" | "WEBSITE_FORM" | "VOIP_MISSED_CALL" | "VOIP_SMS" | "MANUAL";
  status: "NEW" | "CONSULTATION" | "OFFER_SENT" | "CONFIRMED" | "LOST" | "ARCHIVED";
  ownerId: string;
  ownerName: string;
  ownerColorHex: string;
  clientName: string;
  clientEmail: string | null;
  clientPhone: string | null;
  subject: string;
  eventDate: string | null;
  guestCount: number | null;
  zoneId: string | null;
  zoneName: string | null;
  isExclusiveBuyout: boolean;
  depositStatus: "NOT_REQUIRED" | "PENDING" | "REPORTED_BY_CLIENT" | "VERIFIED";
  lastActivityAt: string;
  createdAt: string;
}

export interface WorkspaceIntegrationDTO {
  id: string;
  provider: string;
  accountEmail: string;
  label: string | null;
  scopes: string | null;
  status: string;
  tokenExpiresAt: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
  hasRefreshToken: boolean;
  createdAt: string;
}

// ============================================================
// Defaults
// ============================================================

export const DEFAULT_PROFITABILITY_RULES: ProfitabilityRules = {
  defaultFoodCostPercent: 30,
  primeTimeDays: [5, 6],
  primeTimeStartHour: 17,
  primeTimeEndHour: 23,
  defaultWalkInRevenuePerZone: 2500,
  depositPercent: 30,
  holdExpiryHours: 48,
};

export const DEFAULT_TASK_CATEGORIES = [
  "Operacje",
  "Kuchnia",
  "Sala",
  "Marketing",
  "Administracja",
];

export const FALLBACK_WORKSPACE_CONFIG: WorkspaceConfigDTO = {
  id: "default",
  venueName: "Gastro Ops Hub",
  logoUrl: null,
  accentColorHex: "#0f172a",
  currency: "PLN",
  defaultVatRate: 8,
  timezone: "Europe/Warsaw",
  posSystemName: "System POS",
  catalogMode: "INTERNAL",
  externalCatalogUrl: null,
  cachedCatalogJson: { packages: [], menuSections: [] },
  cachedCatalogUpdatedAt: null,
  toneOfVoiceExamplesJson: [],
  aiModelFast: process.env.GEMINI_MODEL_FAST || "gemini-3.5-flash-lite",
  aiModelDraft: process.env.GEMINI_MODEL_DRAFT || "gemini-3.5-flash-lite",
  profitabilityRulesJson: DEFAULT_PROFITABILITY_RULES,
  taskCategoriesJson: DEFAULT_TASK_CATEGORIES,
  sharedGoogleCalendarId: null,
  zombieThresholdDays: 10,
  followUpSilenceHours: 72,
  qrReportSecretSlug: "report",
  lastGmailSyncAt: null,
  lastRadarCronAt: null,
};
