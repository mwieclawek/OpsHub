import { requireAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { BoardView } from "@/components/board/BoardView";
import type { ProcessStep, TaskChecklistItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function BoardPage() {
  const currentUser = await requireAuth();
  const [config, tasks, users, templates, instances] = await Promise.all([
    getWorkspaceConfig(),
    prisma.task.findMany({
      where: { status: { not: "ARCHIVED" } },
      include: {
        owner: { select: { id: true, name: true, colorHex: true, roleLabel: true } },
        processInstance: { select: { name: true } },
        internalNotes: {
          orderBy: { createdAt: "desc" },
          include: { author: { select: { id: true, name: true, colorHex: true } } },
        },
      },
      orderBy: [{ priority: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    }),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, colorHex: true, roleLabel: true },
    }),
    prisma.processTemplate.findMany({
      include: { _count: { select: { instances: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.processInstance.findMany({
      include: {
        template: { select: { name: true } },
        tasks: { select: { status: true } },
      },
      orderBy: [{ status: "asc" }, { targetDate: "asc" }],
    }),
  ]);

  return (
    <BoardView
      config={config}
      currentUserId={currentUser.id}
      users={users}
      tasks={tasks.map((t) => ({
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
        checklistJson: Array.isArray(t.checklistJson)
          ? (t.checklistJson as unknown as TaskChecklistItem[])
          : [],
        photoUrl: t.photoUrl,
        internalNotes: t.internalNotes.map((n) => ({
          id: n.id,
          content: n.content,
          createdAt: n.createdAt.toISOString(),
          author: n.author,
        })),
      }))}
      templates={templates.map((tpl) => ({
        id: tpl.id,
        name: tpl.name,
        description: tpl.description,
        defaultRecurrenceDays: tpl.defaultRecurrenceDays,
        stepsJson: Array.isArray(tpl.stepsJson)
          ? (tpl.stepsJson as unknown as ProcessStep[])
          : [],
        _count: tpl._count,
      }))}
      instances={instances.map((inst) => ({
        id: inst.id,
        templateId: inst.templateId,
        templateName: inst.template.name,
        name: inst.name,
        targetDate: inst.targetDate.toISOString(),
        status: inst.status,
        totalTasks: inst.tasks.length,
        completedTasks: inst.tasks.filter(
          (t) => t.status === "DONE" || t.status === "ARCHIVED"
        ).length,
      }))}
    />
  );
}
