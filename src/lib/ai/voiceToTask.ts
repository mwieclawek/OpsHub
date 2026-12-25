import { Type } from "@google/genai";
import { generateGeminiJson, isGeminiConfigured } from "@/lib/ai/client";
import type { UserDTO, WorkspaceConfigDTO } from "@/lib/types";

export interface VoiceTaskDraft {
  title: string;
  description: string;
  ownerId: string | null;
  category: string;
  priority: "URGENT" | "NORMAL" | "LOW";
  dueDate: string | null;
}

const VOICE_TASK_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    description: { type: Type.STRING },
    ownerId: { type: Type.STRING, nullable: true },
    category: { type: Type.STRING },
    priority: { type: Type.STRING, enum: ["URGENT", "NORMAL", "LOW"] },
    dueDate: {
      type: Type.STRING,
      nullable: true,
      description: "YYYY-MM-DD lub null",
    },
  },
  required: ["title", "description", "category", "priority"],
};

export async function parseVoiceToTask(options: {
  config: WorkspaceConfigDTO;
  users: Pick<UserDTO, "id" | "name" | "roleLabel" | "competenciesPrompt" | "isActive">[];
  audioBase64: string;
  mimeType: string;
}): Promise<VoiceTaskDraft> {
  if (!isGeminiConfigured()) {
    throw new Error("Brak klucza GEMINI_API_KEY — funkcja Voice-to-Task jest wyłączona.");
  }

  const activeUsers = options.users.filter((u) => u.isActive);
  const categories = options.config.taskCategoriesJson;
  const todayIso = new Date().toISOString().slice(0, 10);

  const systemInstruction = `Jesteś asystentem operacyjnym lokalu "${options.config.venueName}".
Odsłuchaj notatkę głosową i przekształć ją w ustrukturyzowane zadanie (JSON).
Dzisiejsza data: ${todayIso}.
Dostępne kategorie: ${JSON.stringify(categories)}.
Aktywni użytkownicy: ${JSON.stringify(
    activeUsers.map((u) => ({
      id: u.id,
      name: u.name,
      role: u.roleLabel,
      competencies: u.competenciesPrompt,
    }))
  )}.
Wybierz ownerId wyłącznie z powyższej listy użytkowników (na podstawie wspomnianego imienia lub kompetencji).
Wybierz category wyłącznie z listy dostępnych kategorii.`;

  const result = await generateGeminiJson<VoiceTaskDraft>({
    model: options.config.aiModelFast,
    systemInstruction,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: options.mimeType,
              data: options.audioBase64,
            },
          },
          {
            text: "Przekształć to nagranie głosowe na zadanie operacyjne.",
          },
        ],
      },
    ],
    schema: VOICE_TASK_SCHEMA,
  });

  const validOwnerId = activeUsers.some((u) => u.id === result.ownerId)
    ? result.ownerId
    : activeUsers[0]?.id ?? null;
  const validCategory = categories.includes(result.category)
    ? result.category
    : categories[0] || "Operacje";

  return {
    title: result.title?.trim() || "Nowe zadanie głosowe",
    description: result.description?.trim() || "",
    ownerId: validOwnerId,
    category: validCategory,
    priority:
      result.priority === "URGENT" || result.priority === "LOW"
        ? result.priority
        : "NORMAL",
    dueDate: result.dueDate || null,
  };
}
