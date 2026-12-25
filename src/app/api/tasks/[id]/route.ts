import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";
import { syncTaskToGoogleCalendar } from "@/lib/calendar/googleCalendar";
import { taskChecklistItemSchema } from "@/lib/types";

const updateTaskSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "WAITING", "DONE", "ARCHIVED"]).optional(),
  waitingOn: z.string().nullable().optional(),
  priority: z.enum(["URGENT", "NORMAL", "LOW"]).optional(),
  category: z.string().min(1).optional(),
  ownerId: z.string().min(1).optional(),
  dueDate: z.string().datetime().nullable().optional(),
  checklistJson: z.array(taskChecklistItemSchema).optional(),
  zombieAction: z.enum(["TAKE_TODAY", "POSTPONE_7_DAYS", "ARCHIVE"]).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = updateTaskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane zadania" },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {
      lastActivityAt: new Date(),
    };

    if (parsed.data.title !== undefined) data.title = parsed.data.title.trim();
    if (parsed.data.description !== undefined) {
      data.description = parsed.data.description?.trim() || null;
    }
    if (parsed.data.status !== undefined) data.status = parsed.data.status;
    if (parsed.data.waitingOn !== undefined) {
      data.waitingOn = parsed.data.waitingOn?.trim() || null;
    }
    if (parsed.data.priority !== undefined) data.priority = parsed.data.priority;
    if (parsed.data.category !== undefined) data.category = parsed.data.category;
    if (parsed.data.ownerId !== undefined) data.ownerId = parsed.data.ownerId;
    if (parsed.data.dueDate !== undefined) {
      data.dueDate = parsed.data.dueDate ? new Date(parsed.data.dueDate) : null;
    }
    if (parsed.data.checklistJson !== undefined) {
      data.checklistJson = parsed.data.checklistJson;
    }

    if (parsed.data.zombieAction === "TAKE_TODAY") {
      data.ownerId = authResult.user.id;
      data.status = "IN_PROGRESS";
      data.dueDate = new Date();
    } else if (parsed.data.zombieAction === "POSTPONE_7_DAYS") {
      const nextWeek = new Date();
      nextWeek.setDate(nextWeek.getDate() + 7);
      data.dueDate = nextWeek;
    } else if (parsed.data.zombieAction === "ARCHIVE") {
      data.status = "ARCHIVED";
    }

    const updated = await prisma.task.update({
      where: { id },
      data,
      include: {
        owner: { select: { id: true, name: true, colorHex: true, roleLabel: true } },
        processInstance: { select: { id: true, name: true } },
        internalNotes: {
          orderBy: { createdAt: "desc" },
          include: { author: { select: { id: true, name: true, colorHex: true } } },
        },
      },
    });

    if (
      parsed.data.dueDate !== undefined ||
      parsed.data.status !== undefined ||
      parsed.data.zombieAction !== undefined ||
      parsed.data.title !== undefined
    ) {
      syncTaskToGoogleCalendar(updated.id).catch(() => {});
    }

    return NextResponse.json({
      id: updated.id,
      title: updated.title,
      description: updated.description,
      status: updated.status,
      waitingOn: updated.waitingOn,
      priority: updated.priority,
      category: updated.category,
      ownerId: updated.ownerId,
      owner: updated.owner,
      dueDate: updated.dueDate?.toISOString() ?? null,
      lastActivityAt: updated.lastActivityAt.toISOString(),
      isRecurring: updated.isRecurring,
      recurrenceRule: updated.recurrenceRule,
      processInstanceId: updated.processInstanceId,
      processInstanceName: updated.processInstance?.name ?? null,
      relatedLeadId: updated.relatedLeadId,
      checklistJson: Array.isArray(updated.checklistJson) ? updated.checklistJson : [],
      photoUrl: updated.photoUrl,
      internalNotes: updated.internalNotes.map((n) => ({
        id: n.id,
        content: n.content,
        createdAt: n.createdAt.toISOString(),
        author: n.author,
      })),
    });
  } catch (err) {
    console.error("Update task error:", err);
    return NextResponse.json({ error: "Błąd aktualizacji zadania" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    await prisma.task.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Nie znaleziono zadania" }, { status: 404 });
  }
}
