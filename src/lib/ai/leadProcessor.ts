import { Type } from "@google/genai";
import { generateGeminiJson, generateGeminiText, isGeminiConfigured } from "@/lib/ai/client";
import { calculateLeadEconomics, type SameDayLeadInput } from "@/lib/economics/calculator";
import type {
  LeadEconomicsResult,
  UserDTO,
  WorkspaceConfigDTO,
  ZoneDTO,
} from "@/lib/types";

// ============================================================
// 3-Step Lead Processor
// Step 1: AI Triage & Extraction (aiModelFast)
// Step 2: Deterministic TypeScript Economics Calculator (NO LLM MATH)
// Step 3: AI Copywriter Draft (aiModelDraft) — NEVER receives InternalNote
// ============================================================

export interface LeadExtractionResult {
  isSpamOrNoise: boolean;
  recommendedOwnerId: string | null;
  clientName: string | null;
  clientPhone: string | null;
  eventDate: string | null;
  eventTimeSlot: string | null;
  durationLabel: string | null;
  guestCount: number | null;
  eventType: string | null;
  dietaryNotes: string | null;
  preferredZoneId: string | null;
  offerTemplateSlug: string | null;
  aiSummary: string;
  aiConfidence: number;
  missingDetails: string[];
}

const EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isSpamOrNoise: { type: Type.BOOLEAN },
    recommendedOwnerId: { type: Type.STRING, nullable: true },
    clientName: { type: Type.STRING, nullable: true },
    clientPhone: { type: Type.STRING, nullable: true },
    eventDate: {
      type: Type.STRING,
      nullable: true,
      description: "Data wydarzenia w formacie YYYY-MM-DD lub null",
    },
    eventTimeSlot: { type: Type.STRING, nullable: true },
    durationLabel: { type: Type.STRING, nullable: true },
    guestCount: { type: Type.INTEGER, nullable: true },
    eventType: { type: Type.STRING, nullable: true },
    dietaryNotes: { type: Type.STRING, nullable: true },
    preferredZoneId: { type: Type.STRING, nullable: true },
    offerTemplateSlug: { type: Type.STRING, nullable: true },
    aiSummary: { type: Type.STRING },
    aiConfidence: { type: Type.NUMBER },
    missingDetails: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["isSpamOrNoise", "aiSummary", "aiConfidence", "missingDetails"],
};

export async function extractLeadFromMessage(options: {
  config: WorkspaceConfigDTO;
  users: Pick<UserDTO, "id" | "name" | "roleLabel" | "competenciesPrompt" | "isActive">[];
  zones: ZoneDTO[];
  subject: string;
  sender: string;
  bodyText: string;
}): Promise<LeadExtractionResult> {
  const activeUsers = options.users.filter((u) => u.isActive);
  const activeZones = options.zones.filter((z) => z.isActive);

  if (!isGeminiConfigured()) {
    return {
      isSpamOrNoise: false,
      recommendedOwnerId: activeUsers[0]?.id ?? null,
      clientName: options.sender.split("<")[0]?.trim() || options.sender,
      clientPhone: null,
      eventDate: null,
      eventTimeSlot: null,
      durationLabel: null,
      guestCount: null,
      eventType: null,
      dietaryNotes: null,
      preferredZoneId: null,
      offerTemplateSlug: null,
      aiSummary: options.bodyText.slice(0, 240),
      aiConfidence: 0.2,
      missingDetails: ["Brak klucza GEMINI_API_KEY — pominięto analizę AI."],
    };
  }

  const usersContext = activeUsers.map((u) => ({
    id: u.id,
    name: u.name,
    role: u.roleLabel,
    competencies: u.competenciesPrompt,
  }));

  const zonesContext = activeZones.map((z) => ({
    id: z.id,
    name: z.name,
    maxCapacity: z.maxCapacity,
  }));

  const packagesContext = options.config.cachedCatalogJson.packages.map((p) => ({
    slug: p.slug,
    name: p.name,
  }));

  const systemInstruction = `Jesteś asystentem operacyjnym lokalu "${options.config.venueName}".
Analizujesz przychodzącą wiadomość i zwracasz wyłącznie ustrukturyzowany JSON.
Zasady:
- Oznacz isSpamOrNoise = true dla newsletterów, spamu, ofert reklamowych, powiadomień automatycznych.
- NIE obliczaj żadnych cen, marży, VAT ani zadatków.
- Dobierz recommendedOwnerId wyłącznie z listy aktywnych użytkowników na podstawie ich competencies.
- Dobierz preferredZoneId wyłącznie z listy aktywnych stref.
- Dobierz offerTemplateSlug wyłącznie z listy pakietów (jeśli klient wskazał pakiet).
- W missingDetails wypisz kluczowe braki potrzebne do wyceny (np. data, liczba gości, godzina, preferencje dietetyczne).`;

  const prompt = `Aktywni użytkownicy:
${JSON.stringify(usersContext, null, 2)}

Aktywne strefy:
${JSON.stringify(zonesContext, null, 2)}

Dostępne pakiety:
${JSON.stringify(packagesContext, null, 2)}

Wiadomość przychodząca:
Od: ${options.sender}
Temat: ${options.subject}
Treść:
${options.bodyText}`;

  const result = await generateGeminiJson<LeadExtractionResult>({
    model: options.config.aiModelFast,
    systemInstruction,
    contents: prompt,
    schema: EXTRACTION_SCHEMA,
  });

  // Validate IDs belong to active users/zones
  const validOwnerId = activeUsers.some((u) => u.id === result.recommendedOwnerId)
    ? result.recommendedOwnerId
    : activeUsers[0]?.id ?? null;
  const validZoneId = activeZones.some((z) => z.id === result.preferredZoneId)
    ? result.preferredZoneId
    : null;

  return {
    ...result,
    recommendedOwnerId: validOwnerId,
    preferredZoneId: validZoneId,
    aiConfidence: Math.max(0, Math.min(1, Number(result.aiConfidence) || 0)),
    missingDetails: Array.isArray(result.missingDetails) ? result.missingDetails : [],
  };
}

export async function generateClientDraftReply(options: {
  config: WorkspaceConfigDTO;
  clientName: string;
  subject: string;
  conversationText: string;
  economics: LeadEconomicsResult | null;
  missingDetails?: string[];
  dietaryNotes?: string | null;
  eventDate?: Date | null;
  guestCount?: number | null;
}): Promise<string> {
  if (!isGeminiConfigured()) {
    return `Dzień dobry ${options.clientName},\n\ndziękujemy za kontakt z ${options.config.venueName}. Chętnie przygotujemy dla Państwa propozycję — prosimy o potwierdzenie terminu, godziny oraz liczby gości.\n\nPozdrawiamy serdecznie,\nZespół ${options.config.venueName}`;
  }

  const toneExamples =
    options.config.toneOfVoiceExamplesJson.length > 0
      ? options.config.toneOfVoiceExamplesJson.map((ex, i) => `Przykład ${i + 1}: ${ex}`).join("\n")
      : "Ton ciepły, konkretny, profesjonalny i naturalny (bez korporacyjnego żargonu).";

  const packagesSummary = options.config.cachedCatalogJson.packages.map((p) => ({
    name: p.name,
    pricePerPerson: p.pricePerPerson,
    currency: options.config.currency,
    description: p.description,
  }));

  // IMPORTANT: Never pass InternalNote, food cost, profit margin, or opportunity cost to client drafts!
  const safeEconomicsContext = options.economics
    ? {
        guestCount: options.economics.guestCount,
        zoneName: options.economics.zoneName,
        isExclusiveBuyout: options.economics.isExclusiveBuyout,
        sameZoneCollision: options.economics.sameZoneCollision,
        capacityExceeded: options.economics.capacityExceeded,
        depositPercent: options.economics.depositPercent,
      }
    : null;

  const systemInstruction = `Jesteś copywriterem lokalu "${options.config.venueName}".
Napisz gotowy do wysłania szkic odpowiedzi mailowej do klienta w języku polskim.
BEZWZGLĘDNE ZASADY:
- Używaj wyłącznie podanych cen pakietów; NIE wymyślaj własnych rabatów ani kosztów.
- NIE wspominaj o food cost, marży, zyskach, koszcie alternatywnym walk-in ani wewnętrznych notatkach zespołu.
- Jeśli sameZoneCollision = true, grzecznie zaznacz, że w tym terminie strefa ma już inne zapytanie i zaproponuj rozmowę o alternatywnej dacie/strefie.
- Jeśli capacityExceeded = true, uprzejmie zwróć uwagę na pojemność strefy.
- Poproś o brakujące informacje (missingDetails).
- Zakończ naturalnym podpisem zespołu "${options.config.venueName}".
Zwróć wyłącznie samą treść maila (bez nagłówka "Temat:").`;

  const prompt = `Styl komunikacji lokalu (few-shot):
${toneExamples}

Dostępne pakiety (ceny brutto dla klienta):
${JSON.stringify(packagesSummary, null, 2)}

Bezpieczne parametry wydarzenia:
${JSON.stringify(
    {
      clientName: options.clientName,
      subject: options.subject,
      eventDate: options.eventDate?.toISOString().slice(0, 10) ?? null,
      guestCount: options.guestCount ?? null,
      dietaryNotes: options.dietaryNotes ?? null,
      missingDetails: options.missingDetails ?? [],
      availability: safeEconomicsContext,
    },
    null,
    2
  )}

Dotychczasowa korespondencja z klientem:
${options.conversationText}`;

  return generateGeminiText({
    model: options.config.aiModelDraft,
    systemInstruction,
    contents: prompt,
  });
}

export async function processInboundLead(options: {
  config: WorkspaceConfigDTO;
  users: Pick<UserDTO, "id" | "name" | "roleLabel" | "competenciesPrompt" | "isActive">[];
  zones: ZoneDTO[];
  subject: string;
  sender: string;
  bodyText: string;
  autoGenerateDraft?: boolean;
  loadSameDayLeads: (eventDate: Date) => Promise<SameDayLeadInput[]>;
}): Promise<{
  extraction: LeadExtractionResult;
  economics: LeadEconomicsResult | null;
  draftReply: string | null;
}> {
  // Step 1: Triage & extraction (AI)
  const extraction = await extractLeadFromMessage({
    config: options.config,
    users: options.users,
    zones: options.zones,
    subject: options.subject,
    sender: options.sender,
    bodyText: options.bodyText,
  });

  if (extraction.isSpamOrNoise) {
    return { extraction, economics: null, draftReply: null };
  }

  // Step 2: Deterministic TypeScript Calculator (NO LLM)
  const parsedDate = extraction.eventDate ? new Date(`${extraction.eventDate}T12:00:00`) : null;
  const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
  const sameDayLeads = validDate ? await options.loadSameDayLeads(validDate) : [];

  const economics = calculateLeadEconomics({
    config: options.config,
    zones: options.zones,
    zoneId: extraction.preferredZoneId,
    guestCount: extraction.guestCount,
    eventDate: validDate,
    eventTimeSlot: extraction.eventTimeSlot,
    sameDayLeads,
  });

  // Step 3: Copywriter draft (AI) — skipped during batch sync unless AI_AUTO_DRAFT_ON_SYNC=true
  const shouldDraft =
    options.autoGenerateDraft ?? process.env.AI_AUTO_DRAFT_ON_SYNC === "true";

  const draftReply = shouldDraft
    ? await generateClientDraftReply({
        config: options.config,
        clientName:
          extraction.clientName || options.sender.split("<")[0]?.trim() || "Państwo",
        subject: options.subject,
        conversationText: options.bodyText,
        economics,
        missingDetails: extraction.missingDetails,
        dietaryNotes: extraction.dietaryNotes,
        eventDate: validDate,
        guestCount: extraction.guestCount,
      })
    : null;

  return { extraction, economics, draftReply };
}
