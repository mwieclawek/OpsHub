import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";
import { processStepSchema } from "@/lib/types";

const createInstanceSchema = z.object({
  templateId: z.string().min(1),
  name: z.string().min(1, "Nazwa uruchomionego procesu jest wymagana"),
  targetDate: z.string().datetime(),
});

export async function GET() {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const instances = await prisma.processInstance.findMany({
    include: {
      template: { select: { name: true } },
      tasks: { select: { status: true } },
    },
    orderBy: [{ status: "asc" }, { targetDate: "asc" }],
  });

  return NextResponse.json(
    instances.map((inst) => ({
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
    }))
  );
}

export async function POST(req: Request) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = createInstanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowe dane procesu" },
        { status: 400 }
      );
    }

    const template = await prisma.processTemplate.findUnique({
      where: { id: parsed.data.templateId },
    });

    if (!template) {
      return NextResponse.json({ error: "Szablon nie istnieje" }, { status: 404 });
    }

    const stepsRaw = Array.isArray(template.stepsJson) ? template.stepsJson : [];
    const steps = stepsRaw
      .map((s) => processStepSchema.safeParse(s))
      .filter((r) => r.success)
      .map((r) => r.data);

    const activeUsers = await prisma.user.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    const activeUserIds = new Set(activeUsers.map((u) => u.id));
    const targetDate = new Date(parsed.data.targetDate);

    const instance = await prisma.$transaction(async (tx) => {
      const created = await tx.processInstance.create({
        data: {
          templateId: template.id,
          name: parsed.data.name.trim(),
          targetDate,
          status: "ACTIVE",
        },
      });

      if (steps.length > 0) {
        await tx.task.createMany({
          data: steps.map((step) => {
            const due = new Date(targetDate);
            due.setDate(due.getDate() + step.offsetDays);
            const ownerId =
              step.defaultOwnerUserId && activeUserIds.has(step.defaultOwnerUserId)
                ? step.defaultOwnerUserId
                : authResult.user.id;

            return {
              title: step.title,
              description: step.description || null,
              status: "TODO",
              priority: step.priority,
              category: step.category,
              ownerId,
              dueDate: due,
              processInstanceId: created.id,
              lastActivityAt: new Date(),
            };
          }),
        });
      }

      return created;
    });

    return NextResponse.json(
      {
        id: instance.id,
        templateId: instance.templateId,
        templateName: template.name,
        name: instance.name,
        targetDate: instance.targetDate.toISOString(),
        status: instance.status,
        totalTasks: steps.length,
        completedTasks: 0,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Launch process instance error:", err);
    return NextResponse.json({ error: "Błąd uruchamiania procesu" }, { status: 500 });
  }
}
