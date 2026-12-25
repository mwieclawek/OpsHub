import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { sendPushToAll } from "@/lib/push";

const MAX_PHOTO_DATA_URL_LENGTH = 2 * 1024 * 1024; // ~1.5 MB image binary

const reportSchema = z.object({
  title: z.string().min(2, "Krótki opis zgłoszenia jest wymagany").max(200),
  description: z.string().max(2000).optional(),
  reporterName: z.string().max(100).optional(),
  category: z.string().min(1).optional(),
  priority: z.enum(["URGENT", "NORMAL", "LOW"]).optional().default("URGENT"),
  photoDataUrl: z
    .string()
    .max(MAX_PHOTO_DATA_URL_LENGTH, "Zdjęcie jest za duże (max 1.5 MB)")
    .optional()
    .nullable(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ secretSlug: string }> }
) {
  const { secretSlug } = await context.params;
  const config = await getWorkspaceConfig();

  if (!secretSlug || secretSlug !== config.qrReportSecretSlug) {
    return NextResponse.json({ error: "Nieprawidłowy adres zgłoszenia." }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = reportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane zgłoszenia" },
        { status: 400 }
      );
    }

    const photoUrl =
      parsed.data.photoDataUrl && parsed.data.photoDataUrl.startsWith("data:image/")
        ? parsed.data.photoDataUrl
        : null;

    const owner =
      (await prisma.user.findFirst({
        where: { isActive: true, isAdmin: true },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      })) ??
      (await prisma.user.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      }));

    if (!owner) {
      return NextResponse.json(
        { error: "Brak aktywnego użytkownika do przypisania zgłoszenia." },
        { status: 400 }
      );
    }

    const category =
      parsed.data.category && config.taskCategoriesJson.includes(parsed.data.category)
        ? parsed.data.category
        : config.taskCategoriesJson[0] || "Operacje";

    const descParts = [
      parsed.data.description?.trim() || "",
      parsed.data.reporterName?.trim()
        ? `Zgłosił(a): ${parsed.data.reporterName.trim()}`
        : "",
      "Źródło: Formularz QR personelu",
    ].filter(Boolean);

    const task = await prisma.task.create({
      data: {
        title: parsed.data.title.trim(),
        description: descParts.join("\n"),
        status: "TODO",
        priority: parsed.data.priority,
        category,
        ownerId: owner.id,
        dueDate: new Date(),
        photoUrl,
        lastActivityAt: new Date(),
      },
      select: { id: true, title: true },
    });

    await sendPushToAll({
      title: `${config.venueName} — Nowe zgłoszenie QR`,
      body: parsed.data.reporterName
        ? `${parsed.data.reporterName}: ${task.title}`
        : task.title,
      url: "/board",
      tag: `qr-${task.id}`,
    }).catch(() => {});

    return NextResponse.json({ ok: true, id: task.id }, { status: 201 });
  } catch (err) {
    console.error("QR report submit error:", err);
    return NextResponse.json({ error: "Błąd zapisu zgłoszenia" }, { status: 500 });
  }
}
