import { Type } from "@google/genai";
import { generateGeminiJson, isGeminiConfigured } from "@/lib/ai/client";
import type { WorkspaceConfigDTO } from "@/lib/types";

export interface DepositDetectionResult {
  detected: boolean;
  amount: number | null;
  note: string;
  confidence: number;
}

const DEPOSIT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    detected: { type: Type.BOOLEAN },
    amount: { type: Type.NUMBER, nullable: true },
    note: { type: Type.STRING },
    confidence: { type: Type.NUMBER },
  },
  required: ["detected", "note", "confidence"],
};

export async function detectDepositInMessage(options: {
  config: WorkspaceConfigDTO;
  messageText: string;
  attachments?: Array<{
    filename: string;
    mimeType: string;
    dataBase64?: string;
  }>;
}): Promise<DepositDetectionResult> {
  if (!isGeminiConfigured()) {
    const lower = options.messageText.toLowerCase();
    const keywordHit =
      lower.includes("przelew") ||
      lower.includes("zadatek") ||
      lower.includes("potwierdzenie") ||
      lower.includes("wpłacił") ||
      lower.includes("wplacil");
    return {
      detected: keywordHit,
      amount: null,
      note: keywordHit
        ? "Wykryto słowo kluczowe dot. zadatku (bez klucza GEMINI_API_KEY)."
        : "",
      confidence: keywordHit ? 0.5 : 0,
    };
  }

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [
    {
      text: `Przeanalizuj wiadomość i załączniki pod kątem potwierdzenia przelewu / deklaracji wpłaty zadatku.\n\nTreść wiadomości:\n${options.messageText}`,
    },
  ];

  for (const att of options.attachments ?? []) {
    if (
      att.dataBase64 &&
      (att.mimeType === "application/pdf" || att.mimeType.startsWith("image/"))
    ) {
      parts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.dataBase64,
        },
      });
    }
  }

  const result = await generateGeminiJson<DepositDetectionResult>({
    model: options.config.aiModelFast,
    systemInstruction: `Jesteś detektorem zadatków dla lokalu "${options.config.venueName}".
Wykryj, czy wiadomość lub załączony plik (PDF/obraz potwierdzenia przelewu) potwierdza wykonanie przelewu albo deklaruje jego wysłanie.
Jeśli znajdziesz kwotę przelewu, wpisz ją jako liczbę w amount.`,
    contents: [{ role: "user", parts }],
    schema: DEPOSIT_SCHEMA,
  });

  return {
    detected: Boolean(result.detected),
    amount: typeof result.amount === "number" ? result.amount : null,
    note: result.note || "",
    confidence: Math.max(0, Math.min(1, Number(result.confidence) || 0)),
  };
}
