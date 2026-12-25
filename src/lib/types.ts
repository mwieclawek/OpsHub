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
  depositMode: z.enum(["PERCENT", "FIXED_AMOUNT"]).default("PERCENT"),
  depositPercent: z.coerce.number().min(0).max(100).default(30),
  depositFixedAmount: z.coerce.number().min(0).default(500),
  holdExpiryHours: z.coerce.number().int().min(1).max(720).default(48),
});

export type ProfitabilityRules = z.infer<typeof profitabilityRulesSchema>;

export const catalogPackageSectionSchema = z.object({
  title: z.string().min(1),
  servingStyle: z.string().optional().default(""),
  pickMin: z.coerce.number().int().min(0).nullable().optional(),
  pickMax: z.coerce.number().int().min(0).nullable().optional(),
  perPersonNote: z.string().nullable().optional(),
  items: z.array(z.string()).default([]),
});

export type CatalogPackageSection = z.infer<typeof catalogPackageSectionSchema>;

export const catalogPackageSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  pricePerPerson: z.coerce.number().min(0),
  currency: z.string().default("PLN"),
  description: z.string().optional().default(""),
  sections: z.array(catalogPackageSectionSchema).default([]),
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
  emailSendingEnabled: boolean;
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
  hasPendingMenuDiff?: boolean;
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

export interface CronRunLogDTO {
  id: string;
  jobName: string;
  status: string;
  summary: string | null;
  durationMs: number;
  startedAt: string;
  finishedAt: string;
}

// ============================================================
// Phase 2: Hybrid Menu, Diff, Extra Charges, Economics & Lead DTOs
// ============================================================

export const eventMenuItemSchema = z.object({
  name: z.string().min(1),
  quantityNote: z.string().optional().default(""),
  isCustom: z.boolean().optional().default(false),
  requiresKitchenApproval: z.boolean().optional().default(false),
  kitchenNote: z.string().optional().default(""),
});

export type EventMenuItem = z.infer<typeof eventMenuItemSchema>;

export const eventMenuSectionSchema = z.object({
  title: z.string().min(1),
  servingStyle: z.string().optional().default(""),
  plannedServeTime: z.string().optional().default(""),
  items: z.array(eventMenuItemSchema).default([]),
});

export type EventMenuSection = z.infer<typeof eventMenuSectionSchema>;

export const dietaryBreakdownItemSchema = z.object({
  label: z.string().min(1),
  count: z.coerce.number().int().min(0).default(1),
  notes: z.string().optional().default(""),
});

export type DietaryBreakdownItem = z.infer<typeof dietaryBreakdownItemSchema>;

export const eventMenuSchema = z.object({
  sections: z.array(eventMenuSectionSchema).default([]),
  dietaryBreakdown: z.array(dietaryBreakdownItemSchema).default([]),
  beveragesAndAlcoholNotes: z.string().optional().default(""),
  roomSetupNotes: z.string().optional().default(""),
  missingOrDiscrepancies: z.array(z.string()).default([]),
});

export type EventMenu = z.infer<typeof eventMenuSchema>;

export const pendingMenuDiffSchema = z.object({
  detectedAt: z.string(),
  sourceLabel: z.string(),
  summary: z.string(),
  proposedMenu: eventMenuSchema,
});

export type PendingMenuDiff = z.infer<typeof pendingMenuDiffSchema>;

export const extraChargeSchema = z.object({
  label: z.string().min(1),
  amount: z.coerce.number(),
});

export type ExtraCharge = z.infer<typeof extraChargeSchema>;

export interface PackageEconomicsItem {
  slug: string;
  name: string;
  pricePerPerson: number;
  grossRevenue: number;
  netRevenue: number;
  estimatedFoodCost: number;
  estimatedGrossProfit: number;
  netProfitAfterOpportunityCost: number;
  recommendedDeposit: number;
  verdict: "PROFITABLE" | "MARGINAL" | "RISK";
}

export interface LeadCollisionRef {
  id: string;
  clientName: string;
  zoneId: string | null;
  zoneName: string | null;
  guestCount: number | null;
  status: string;
  isExclusiveBuyout: boolean;
}

export interface LeadEconomicsResult {
  calculatedAt: string;
  currency: string;
  guestCount: number;
  zoneId: string | null;
  zoneName: string | null;
  zoneMaxCapacity: number | null;
  capacityExceeded: boolean;
  vatRate: number;
  foodCostPercent: number;
  depositMode: "PERCENT" | "FIXED_AMOUNT";
  depositPercent: number;
  depositFixedAmount: number;
  isExclusiveBuyout: boolean;
  isPrimeTime: boolean;
  rawWalkInOpportunityCost: number;
  walkInOpportunityCost: number;
  otherActiveZonesCount: number;
  sameZoneCollision: boolean;
  conflictingLeads: LeadCollisionRef[];
  concurrentEventWarning: boolean;
  concurrentLeads: LeadCollisionRef[];
  totalConcurrentGuests: number;
  packages: PackageEconomicsItem[];
  notes: string[];
}

export interface LeadMessageDTO {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  sender: string;
  bodyText: string;
  hasAttachments: boolean;
  sentAt: string;
  externalId: string | null;
}

export interface LeadDetailDTO extends LeadSummaryDTO {
  ballInCourtUserId: string | null;
  ballInCourtUserName: string | null;
  gmailThreadId: string | null;
  gmailLastMessageId: string | null;
  eventTimeSlot: string | null;
  durationLabel: string | null;
  eventType: string | null;
  dietaryNotes: string | null;
  aiSummary: string | null;
  aiConfidence: number | null;
  aiDraftReply: string | null;
  economicsJson: LeadEconomicsResult | null;
  offerTemplateSlug: string | null;
  clientMenuToken: string;
  clientMenuLinkMode: "FORM" | "READ_ONLY_CONFIRM";
  clientMenuSubmittedAt: string | null;
  eventMenuJson: EventMenu | null;
  pendingMenuDiffJson: PendingMenuDiff | null;
  depositAmount: number | null;
  depositDueDate: string | null;
  depositReportedAt: string | null;
  depositProofNote: string | null;
  depositVerifiedAt: string | null;
  depositVerifiedByName: string | null;
  agreedPricePerPerson: number | null;
  extraChargesJson: ExtraCharge[];
  offerSentAt: string | null;
  nextFollowUpAt: string | null;
  messages: LeadMessageDTO[];
  internalNotes: InternalNoteDTO[];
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
  depositMode: "PERCENT",
  depositPercent: 30,
  depositFixedAmount: 500,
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
  emailSendingEnabled: false,
  sharedGoogleCalendarId: null,
  zombieThresholdDays: 10,
  followUpSilenceHours: 72,
  qrReportSecretSlug: "report",
  lastGmailSyncAt: null,
  lastRadarCronAt: null,
};
