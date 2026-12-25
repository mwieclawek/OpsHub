import { GoogleGenAI, type ContentListUnion } from "@google/genai";

// ============================================================
// Gemini SDK Wrapper with Pacing & 429 Retry/Backoff
// IMPORTANT: For gemini-3.5-flash-lite (and any flash-lite model),
// NEVER pass temperature, topP, topK, frequencyPenalty, or presencePenalty.
// ============================================================

export class GeminiRateLimitError extends Error {
  readonly retryAfterSeconds: number | null;
  constructor(message: string, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = "GeminiRateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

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

function getMinDelayMs(): number {
  const raw = Number(process.env.GEMINI_MIN_DELAY_MS);
  return Number.isFinite(raw) && raw >= 0 ? raw : 4500;
}

let lastCallAtMs = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function applyPacing(): Promise<void> {
  const minDelay = getMinDelayMs();
  if (minDelay <= 0) return;
  const elapsed = Date.now() - lastCallAtMs;
  if (lastCallAtMs > 0 && elapsed < minDelay) {
    await sleep(minDelay - elapsed);
  }
  lastCallAtMs = Date.now();
}

function parseRetryDelaySeconds(err: unknown): number | null {
  const text =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err ?? "");

  // Google error format often includes `"retryDelay":"12s"` or `retry in 12.3s`
  const m1 = text.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i);
  if (m1) return Math.ceil(Number(m1[1]));

  const m2 = text.match(/retry(?:\s+in)?\s+(\d+(?:\.\d+)?)\s*s/i);
  if (m2) return Math.ceil(Number(m2[1]));

  return null;
}

function isRateLimitError(err: unknown): boolean {
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: number }).status)
      : 0;
  if (status === 429) return true;

  const text =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err ?? "");
  return /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(text);
}

async function callWithRateLimitHandling<T>(fn: () => Promise<T>): Promise<T> {
  await applyPacing();
  try {
    return await fn();
  } catch (err) {
    if (!isRateLimitError(err)) throw err;

    const retrySec = parseRetryDelaySeconds(err);
    if (retrySec !== null && retrySec <= 35) {
      await sleep((retrySec + 1) * 1000);
      lastCallAtMs = Date.now();
      try {
        return await fn();
      } catch (retryErr) {
        if (isRateLimitError(retryErr)) {
          throw new GeminiRateLimitError(
            "Przekroczono limit zapytań Gemini API (429 / 15 RPM).",
            parseRetryDelaySeconds(retryErr) ?? retrySec
          );
        }
        throw retryErr;
      }
    }

    throw new GeminiRateLimitError(
      "Przekroczono limit zapytań Gemini API (429 / 15 RPM).",
      retrySec
    );
  }
}

export async function generateGeminiJson<T>(options: {
  model: string;
  systemInstruction: string;
  contents: ContentListUnion;
  schema: Record<string, unknown>;
}): Promise<T> {
  const ai = getClient();
  const response = await callWithRateLimitHandling(() =>
    ai.models.generateContent({
      model: options.model,
      contents: options.contents,
      config: {
        systemInstruction: options.systemInstruction,
        responseMimeType: "application/json",
        responseSchema: options.schema,
      },
    })
  );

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
  const response = await callWithRateLimitHandling(() =>
    ai.models.generateContent({
      model: options.model,
      contents: options.contents,
      config: {
        systemInstruction: options.systemInstruction,
      },
    })
  );

  return (response.text || "").trim();
}
