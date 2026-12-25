import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const MAX_RETAINED_LOGS = 100;

export interface RecordCronRunInput {
  jobName: "sync-gmail" | "daily-radar" | "calendar-sync";
  status: "OK" | "PARTIAL_RATE_LIMIT" | "ERROR";
  summary: string;
  detailsJson?: Record<string, unknown>;
  startedAt: Date;
}

export async function recordCronRun(input: RecordCronRunInput): Promise<void> {
  try {
    const finishedAt = new Date();
    const durationMs = Math.max(0, finishedAt.getTime() - input.startedAt.getTime());

    await prisma.cronRunLog.create({
      data: {
        jobName: input.jobName,
        status: input.status,
        summary: input.summary.slice(0, 500),
        detailsJson: input.detailsJson
          ? (input.detailsJson as Prisma.InputJsonValue)
          : undefined,
        durationMs,
        startedAt: input.startedAt,
        finishedAt,
      },
    });

    // Keep table bounded to the newest MAX_RETAINED_LOGS entries
    const overflow = await prisma.cronRunLog.findMany({
      orderBy: { startedAt: "desc" },
      skip: MAX_RETAINED_LOGS,
      select: { id: true },
      take: 50,
    });

    if (overflow.length > 0) {
      await prisma.cronRunLog.deleteMany({
        where: { id: { in: overflow.map((row) => row.id) } },
      });
    }
  } catch (err) {
    console.warn("Failed to record CronRunLog:", err);
  }
}
