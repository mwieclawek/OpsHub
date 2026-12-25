import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordCronRun } from "@/lib/cron-log";
import { verifyCronOrAdmin } from "@/lib/webhook-auth";
import { getWorkspaceConfig } from "@/lib/workspace";
import { sendPushToUser } from "@/lib/push";

function computeNextRecurrenceDate(base: Date, rule: string | null): Date {
  const next = new Date(base);
  const normalized = (rule || "WEEKLY").trim().toUpperCase();

  if (normalized === "DAILY") {
    next.setDate(next.getDate() + 1);
  } else if (normalized === "MONTHLY") {
    next.setMonth(next.getMonth() + 1);
  } else if (normalized.startsWith("EVERY_N_DAYS:")) {
    const n = Number(normalized.split(":")[1]);
    next.setDate(next.getDate() + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 7));
  } else {
    // Default WEEKLY
    next.setDate(next.getDate() + 7);
  }
  return next;
}

async function runDailyRadar(req: Request) {
  const auth = await verifyCronOrAdmin(req);
  if (auth.error) return auth.error;

  const config = await getWorkspaceConfig();
  const now = new Date();

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const zombieCutoff = new Date(
    now.getTime() - config.zombieThresholdDays * 24 * 60 * 60 * 1000
  );
  const silenceCutoff = new Date(
    now.getTime() - config.followUpSilenceHours * 60 * 60 * 1000
  );

  // 1. Renew completed recurring tasks
  const recurringDone = await prisma.task.findMany({
    where: {
      isRecurring: true,
      status: "DONE",
      recurrenceRule: { not: null },
    },
  });

  let renewedRecurringTasks = 0;
  for (const task of recurringDone) {
    const nextDue = computeNextRecurrenceDate(task.dueDate || now, task.recurrenceRule);
    await prisma.$transaction([
      prisma.task.update({
        where: { id: task.id },
        data: { status: "ARCHIVED", lastActivityAt: now },
      }),
      prisma.task.create({
        data: {
          title: task.title,
          description: task.description,
          status: "TODO",
          priority: task.priority,
          category: task.category,
          ownerId: task.ownerId,
          dueDate: nextDue,
          isRecurring: true,
          recurrenceRule: task.recurrenceRule,
          checklistJson: task.checklistJson ?? [],
          lastActivityAt: now,
        },
      }),
    ]);
    renewedRecurringTasks += 1;
  }

  // 2. Gather actionable alerts per active user
  const [activeUsers, dueTasks, zombieTasks, silentOffers, overdueDeposits] =
    await Promise.all([
      prisma.user.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
      }),
      prisma.task.findMany({
        where: {
          status: { in: ["TODO", "IN_PROGRESS", "WAITING"] },
          dueDate: { lte: endOfToday },
        },
        select: { ownerId: true },
      }),
      prisma.task.findMany({
        where: {
          status: { in: ["TODO", "IN_PROGRESS", "WAITING"] },
          lastActivityAt: { lte: zombieCutoff },
        },
        select: { ownerId: true },
      }),
      prisma.lead.findMany({
        where: {
          status: "OFFER_SENT",
          lastActivityAt: { lte: silenceCutoff },
        },
        select: { ownerId: true },
      }),
      prisma.lead.findMany({
        where: {
          depositStatus: "PENDING",
          depositDueDate: { lt: startOfToday },
        },
        select: { ownerId: true },
      }),
    ]);

  let notificationsSent = 0;
  for (const user of activeUsers) {
    const dueCount = dueTasks.filter((t) => t.ownerId === user.id).length;
    const zombieCount = zombieTasks.filter((t) => t.ownerId === user.id).length;
    const silentCount = silentOffers.filter((l) => l.ownerId === user.id).length;
    const depCount = overdueDeposits.filter((l) => l.ownerId === user.id).length;

    const parts: string[] = [];
    if (dueCount > 0) parts.push(`zadania dziś/zaległe: ${dueCount}`);
    if (zombieCount > 0) parts.push(`zombie: ${zombieCount}`);
    if (silentCount > 0) parts.push(`ciche oferty: ${silentCount}`);
    if (depCount > 0) parts.push(`przeterminowane zadatki: ${depCount}`);

    if (parts.length > 0) {
      const res = await sendPushToUser(user.id, {
        title: `${config.venueName} — Poranny Radar`,
        body: parts.join(" · "),
        url: "/",
        tag: `daily-radar-${now.toISOString().slice(0, 10)}`,
      });
      notificationsSent += res.sent;
    }
  }

  await prisma.workspaceConfig.update({
    where: { id: "default" },
    data: { lastRadarCronAt: now },
  });

  await recordCronRun({
    jobName: "daily-radar",
    status: "OK",
    summary: `Push: ${notificationsSent}, odnowione cykliczne: ${renewedRecurringTasks}, zombie: ${zombieTasks.length}, ciche oferty: ${silentOffers.length}`,
    detailsJson: {
      renewedRecurringTasks,
      dueTasksCount: dueTasks.length,
      zombieTasksCount: zombieTasks.length,
      silentOffersCount: silentOffers.length,
      overdueDepositsCount: overdueDeposits.length,
      notificationsSent,
    },
    startedAt: now,
  });

  return NextResponse.json({
    ok: true,
    ranAt: now.toISOString(),
    renewedRecurringTasks,
    dueTasksCount: dueTasks.length,
    zombieTasksCount: zombieTasks.length,
    silentOffersCount: silentOffers.length,
    overdueDepositsCount: overdueDeposits.length,
    notificationsSent,
  });
}

export async function GET(req: Request) {
  return runDailyRadar(req);
}

export async function POST(req: Request) {
  return runDailyRadar(req);
}
