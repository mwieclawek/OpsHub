import { Type } from "@google/genai";
import { generateGeminiJson, isGeminiConfigured } from "@/lib/ai/client";
import {
  eventMenuSchema,
  type EventMenu,
  type PendingMenuDiff,
  type WorkspaceConfigDTO,
} from "@/lib/types";

const MENU_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          servingStyle: { type: Type.STRING },
          plannedServeTime: { type: Type.STRING },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                quantityNote: { type: Type.STRING },
                isCustom: { type: Type.BOOLEAN },
                requiresKitchenApproval: { type: Type.BOOLEAN },
                kitchenNote: { type: Type.STRING },
              },
              required: ["name"],
            },
          },
        },
        required: ["title", "items"],
      },
    },
    dietaryBreakdown: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          count: { type: Type.INTEGER },
          notes: { type: Type.STRING },
        },
        required: ["label", "count"],
      },
    },
    beveragesAndAlcoholNotes: { type: Type.STRING },
    roomSetupNotes: { type: Type.STRING },
    missingOrDiscrepancies: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["sections", "dietaryBreakdown", "missingOrDiscrepancies"],
};

export async function parseMenuFromText(options: {
  config: WorkspaceConfigDTO;
  messageText: string;
  existingMenu?: EventMenu | null;
  offerTemplateSlug?: string | null;
}): Promise<{ menu: EventMenu; changeSummary: string }> {
  if (!isGeminiConfigured()) {
    throw new Error("Brak klucza GEMINI_API_KEY — nie można sparsować menu przez AI.");
  }

  const catalog = options.config.cachedCatalogJson;
  const selectedPackage = options.offerTemplateSlug
    ? catalog.packages.find((p) => p.slug === options.offerTemplateSlug) ?? null
    : null;
  const referenceSections =
    selectedPackage && selectedPackage.sections.length > 0
      ? selectedPackage.sections
      : catalog.menuSections;

  const systemInstruction = `Jesteś asystentem szefa kuchni i managera lokalu "${options.config.venueName}".
Mapujesz wiadomości klienta na ustrukturyzowane menu imprezy (JSON).
Zasady:
- Jeśli pozycja pasuje do sekcji wybranego pakietu (lub katalogu menu), oznacz isCustom=false, requiresKitchenApproval=false.
- Jeśli pozycja wykracza poza katalog (prośba indywidualna, tort, danie specjalne), oznacz isCustom=true oraz requiresKitchenApproval=true.
- Jeśli przekazano istniejące menu (existingMenu), połącz je z wykrytymi zmianami z wiadomości klienta (zachowaj niezmienione sekcje i zaktualizuj zmienione).
- W missingOrDiscrepancies wypisz braki względem limitów pickMin/pickMax wybranego pakietu lub niejasności (np. brak podanego sposobu serwowania, nieokreślona liczba diet).`;

  const prompt = `Wybrany pakiet:
${JSON.stringify(selectedPackage, null, 2)}

Sekcje referencyjne dla tego pakietu (z limitami pickMin/pickMax):
${JSON.stringify(referenceSections, null, 2)}

Istniejące menu (jeśli jest):
${JSON.stringify(options.existingMenu ?? null, null, 2)}

Treść wiadomości do analizy:
${options.messageText}`;

  const raw = await generateGeminiJson<EventMenu>({
    model: options.config.aiModelFast,
    systemInstruction,
    contents: prompt,
    schema: MENU_SCHEMA,
  });

  const parsed = eventMenuSchema.parse(raw);
  const itemCount = parsed.sections.reduce((sum, s) => sum + s.items.length, 0);
  const customCount = parsed.sections.reduce(
    (sum, s) => sum + s.items.filter((i) => i.isCustom).length,
    0
  );

  const changeSummary = `Wykryto ${parsed.sections.length} sekcji, ${itemCount} pozycji (w tym ${customCount} customowych), ${parsed.dietaryBreakdown.length} pozycji dietetycznych.`;

  return { menu: parsed, changeSummary };
}

export function buildPendingMenuDiff(
  proposedMenu: EventMenu,
  sourceLabel: string,
  summary: string
): PendingMenuDiff {
  return {
    detectedAt: new Date().toISOString(),
    sourceLabel,
    summary,
    proposedMenu,
  };
}
