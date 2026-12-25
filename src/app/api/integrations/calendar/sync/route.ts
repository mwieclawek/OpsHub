import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { recordCronRun } from "@/lib/cron-log";
import { prisma } from "@/lib/prisma";
import {
  syncLeadToGoogleCalendar,
  syncTaskToGoogleCalendar,
} from "@/lib/calendar/googleCalendar";

export async function POST() {
  const startedAt = new Date();
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  try {
    const [leads, tasks] = await Promise.all([
      prisma.lead.findMany({
        where: { status: "CONFIRMED", eventDate: { not: null } },
        select: { id: true },
        take: 100,
      }),
      prisma.task.findMany({
        where: {
          status: { in: ["TODO", "IN_PROGRESS", "WAITING"] },
          dueDate: { not: null },
        },
        select: { id: true },
        take: 100,
      }),
    ]);

    let leadsSynced = 0;
    let tasksSynced = 0;
    let skippedReason: string | null = null;

    for (const lead of leads) {
      const res = await syncLeadToGoogleCalendar(lead.id);
      if (res.synced) leadsSynced += 1;
      else if (res.skipped && res.reason && !skippedReason) skippedReason = res.reason;
    }

    for (const task of tasks) {
      const res = await syncTaskToGoogleCalendar(task.id);
      if (res.synced) tasksSynced += 1;
      else if (res.skipped && res.reason && !skippedReason) skippedReason = res.reason;
    }

    await recordCronRun({
      jobName: "calendar-sync",
      status: skippedReason && leadsSynced === 0 && tasksSynced === 0 ? "ERROR" : "OK",
      summary: skippedReason
        ? skippedReason
        : `Imprezy: ${leadsSynced}/${leads.length}, zadania: ${tasksSynced}/${tasks.length}`,
      detailsJson: {
        leadsSynced,
        tasksSynced,
        totalLeads: leads.length,
        totalTasks: tasks.length,
      },
      startedAt,
    });

    return NextResponse.json({
      ok: true,
      leadsSynced,
      tasksSynced,
      totalLeads: leads.length,
      totalTasks: tasks.length,
      skippedReason,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Błąd synchronizacji kalendarza";
    await recordCronRun({
      jobName: "calendar-sync",
      status: "ERROR",
      summary: message,
      startedAt,
    });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
