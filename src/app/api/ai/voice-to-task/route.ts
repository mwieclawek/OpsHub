import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { parseVoiceToTask } from "@/lib/ai/voiceToTask";

export async function POST(req: Request) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  try {
    let audioBase64 = "";
    let mimeType = "audio/webm";

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!file || !(file instanceof Blob)) {
        return NextResponse.json({ error: "Brak pliku audio" }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      audioBase64 = buffer.toString("base64");
      mimeType = file.type || "audio/webm";
    } else {
      const body = await req.json();
      audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64 : "";
      mimeType = typeof body.mimeType === "string" ? body.mimeType : "audio/webm";
    }

    if (!audioBase64) {
      return NextResponse.json({ error: "Puste nagranie audio" }, { status: 400 });
    }

    const [config, users] = await Promise.all([
      getWorkspaceConfig(),
      prisma.user.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          roleLabel: true,
          competenciesPrompt: true,
          isActive: true,
        },
      }),
    ]);

    const draft = await parseVoiceToTask({
      config,
      users,
      audioBase64,
      mimeType,
    });

    return NextResponse.json(draft);
  } catch (err) {
    console.error("Voice-to-Task error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Błąd przetwarzania nagrania" },
      { status: 500 }
    );
  }
}
