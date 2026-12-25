import { GoogleGenAI, type ContentListUnion } from "@google/genai";

// ============================================================
// Gemini SDK Wrapper
// IMPORTANT: For gemini-3.5-flash-lite (and any flash-lite model),
// NEVER pass temperature, topP, topK, frequencyPenalty, or presencePenalty.
// ============================================================

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Brak klucza GEMINI_API_KEY w zmiennych środowiskowych.");
  }
  return new GoogleGenAI({ apiKey });
}

export async function generateGeminiJson<T>(options: {
  model: string;
  systemInstruction: string;
  contents: ContentListUnion;
  schema: Record<string, unknown>;
}): Promise<T> {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: options.model,
    contents: options.contents,
    config: {
      systemInstruction: options.systemInstruction,
      responseMimeType: "application/json",
      responseSchema: options.schema,
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Model AI zwrócił pustą odpowiedź JSON.");
  }
  return JSON.parse(text) as T;
}

export async function generateGeminiText(options: {
  model: string;
  systemInstruction: string;
  contents: ContentListUnion;
}): Promise<string> {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: options.model,
    contents: options.contents,
    config: {
      systemInstruction: options.systemInstruction,
    },
  });

  return (response.text || "").trim();
}
