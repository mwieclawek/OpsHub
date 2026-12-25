import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";
import { syncTaskToGoogleCalendar } from "@/lib/calendar/googleCalendar";
import { taskChecklistItemSchema } from "@/lib/types";

const createTaskSchema = z.object({
  title: z.string().min(1, "Tytuł zadania jest wymagany"),
  description: z.string().nullable().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "WAITING", "DONE", "ARCHIVED"]).optional(),
  waitingOn: z.string().nullable().optional(),
  priority: z.enum(["URGENT", "NORMAL", "LOW"]).optional(),
  category: z.string().min(1).optional(),
  ownerId: z.string().min(1).optional(),
  dueDate: z.string().datetime().nullable().optional(),
  isRecurring: z.boolean().optional(),
  recurrenceRule: z.string().nullable().optional(),
  processInstanceId: z.string().nullable().optional(),
  relatedLeadId: z.string().nullable().optional(),
  checklistJson: z.array(taskChecklistItemSchema).optional(),
});

export async function GET(req: Request) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const ownerId = searchParams.get("ownerId");
  const category = searchParams.get("category");
  const processInstanceId = searchParams.get("processInstanceId");

  const where: Record<string, unknown> = {};
  if (status && ["TODO", "IN_PROGRESS", "WAITING", "DONE", "ARCHIVED"].includes(status)) {
    where.status = status;
  } else {
    where.status = { not: "ARCHIVED" };
  }
  if (ownerId) where.ownerId = ownerId;
  if (category) where.category = category;
  if (processInstanceId) where.processInstanceId = processInstanceId;

  const tasks = await prisma.task.findMany({
    where,
    include: {
      owner: { select: { id: true, name: true, colorHex: true, roleLabel: true } },
      processInstance: { select: { id: true, name: true } },
      internalNotes: {
        orderBy: { createdAt: "desc" },
        include: { author: { select: { id: true, name: true, colorHex: true } } },
      },
    },
    orderBy: [{ priority: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json(
    tasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      waitingOn: t.waitingOn,
      priority: t.priority,
      category: t.category,
      ownerId: t.ownerId,
      owner: t.owner,
      dueDate: t.dueDate?.toISOString() ?? null,
      lastActivityAt: t.lastActivityAt.toISOString(),
      isRecurring: t.isRecurring,
      recurrenceRule: t.recurrenceRule,
      processInstanceId: t.processInstanceId,
      processInstanceName: t.processInstance?.name ?? null,
      relatedLeadId: t.relatedLeadId,
      checklistJson: Array.isArray(t.checklistJson) ? t.checklistJson : [],
      photoUrl: t.photoUrl,
      internalNotes: t.internalNotes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        author: n.author,
      })),
    }))
  );
}

export async function POST(req: Request) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = createTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane zadania" },
        { status: 400 }
      );
    }

    const created = await prisma.task.create({
      data: {
        title: parsed.data.title.trim(),
        description: parsed.data.description?.trim() || null,
        status: parsed.data.status || "TODO",
        waitingOn: parsed.data.waitingOn?.trim() || null,
        priority: parsed.data.priority || "NORMAL",
        category: parsed.data.category || "Operacje",
        ownerId: parsed.data.ownerId || authResult.user.id,
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
        isRecurring: parsed.data.isRecurring ?? false,
        recurrenceRule: parsed.data.recurrenceRule || null,
        processInstanceId: parsed.data.processInstanceId || null,
        relatedLeadId: parsed.data.relatedLeadId || null,
        checklistJson: parsed.data.checklistJson ?? [],
        lastActivityAt: new Date(),
      },
      include: {
        owner: { select: { id: true, name: true, colorHex: true, roleLabel: true } },
        processInstance: { select: { id: true, name: true } },
      },
    });

    if (created.dueDate) {
      syncTaskToGoogleCalendar(created.id).catch(() => {});
    }

    return NextResponse.json(
      {
        id: created.id,
        title: created.title,
        description: created.description,
        status: created.status,
        waitingOn: created.waitingOn,
        priority: created.priority,
        category: created.category,
        ownerId: created.ownerId,
        owner: created.owner,
        dueDate: created.dueDate?.toISOString() ?? null,
        lastActivityAt: created.lastActivityAt.toISOString(),
        isRecurring: created.isRecurring,
        recurrenceRule: created.recurrenceRule,
        processInstanceId: created.processInstanceId,
        processInstanceName: created.processInstance?.name ?? null,
        relatedLeadId: created.relatedLeadId,
        checklistJson: Array.isArray(created.checklistJson) ? created.checklistJson : [],
        photoUrl: created.photoUrl,
        internalNotes: [],
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create task error:", err);
    return NextResponse.json({ error: "Błąd tworzenia zadania" }, { status: 500 });
  }
}
