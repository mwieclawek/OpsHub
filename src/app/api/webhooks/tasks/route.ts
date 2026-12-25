import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyWebhookApiKey } from "@/lib/webhook-auth";
import { getWorkspaceConfig } from "@/lib/workspace";
import { taskChecklistItemSchema } from "@/lib/types";
import { sendPushToUser } from "@/lib/push";
import { syncTaskToGoogleCalendar } from "@/lib/calendar/googleCalendar";

// ============================================================
// External Tasks Webhook (e.g. HACCP / checklists / external apps)
// POST /api/webhooks/tasks (x-api-key)
// ============================================================

const createExternalTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  priority: z.enum(["URGENT", "NORMAL", "LOW"]).optional().default("NORMAL"),
  category: z.string().optional(),
  ownerId: z.string().optional(),
  ownerEmail: z.string().email().optional(),
  dueDate: z.string().datetime().optional().nullable(),
  isRecurring: z.boolean().optional().default(false),
  recurrenceRule: z.string().optional().nullable(),
  checklistJson: z.array(taskChecklistItemSchema).optional().default([]),
});

export async function POST(req: Request) {
  const keyCheck = verifyWebhookApiKey(req);
  if (keyCheck.error) return keyCheck.error;

  try {
    const body = await req.json();
    const parsed = createExternalTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane zadania" },
        { status: 400 }
      );
    }

    const config = await getWorkspaceConfig();
    let ownerId = parsed.data.ownerId || "";

    if (!ownerId && parsed.data.ownerEmail) {
      const byEmail = await prisma.user.findUnique({
        where: { email: parsed.data.ownerEmail.trim().toLowerCase() },
        select: { id: true, isActive: true },
      });
      if (byEmail?.isActive) ownerId = byEmail.id;
    }

    if (ownerId) {
      const exists = await prisma.user.findFirst({
        where: { id: ownerId, isActive: true },
        select: { id: true },
      });
      if (!exists) ownerId = "";
    }

    if (!ownerId) {
      const fallback =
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
      if (!fallback) {
        return NextResponse.json(
          { error: "Brak aktywnych użytkowników w systemie." },
          { status: 400 }
        );
      }
      ownerId = fallback.id;
    }

    const category =
      parsed.data.category && config.taskCategoriesJson.includes(parsed.data.category)
        ? parsed.data.category
        : config.taskCategoriesJson[0] || "Operacje";

    const created = await prisma.task.create({
      data: {
        title: parsed.data.title.trim(),
        description: parsed.data.description?.trim() || null,
        status: "TODO",
        priority: parsed.data.priority,
        category,
        ownerId,
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
        isRecurring: parsed.data.isRecurring,
        recurrenceRule: parsed.data.recurrenceRule || null,
        checklistJson: parsed.data.checklistJson,
        lastActivityAt: new Date(),
      },
      select: { id: true, title: true, dueDate: true },
    });

    if (created.dueDate) {
      syncTaskToGoogleCalendar(created.id).catch(() => {});
    }

    await sendPushToUser(ownerId, {
      title: `${config.venueName} — Nowe zadanie zewnętrzne`,
      body: created.title,
      url: "/board",
      tag: `ext-task-${created.id}`,
    }).catch(() => {});

    return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
  } catch (err) {
    console.error("External task webhook error:", err);
    return NextResponse.json({ error: "Błąd tworzenia zadania" }, { status: 500 });
  }
}
