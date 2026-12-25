import { requireAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { CalendarView, type CalendarEventItem } from "@/components/calendar/CalendarView";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const currentUser = await requireAuth();
  const [config, leads, tasks] = await Promise.all([
    getWorkspaceConfig(),
    prisma.lead.findMany({
      where: {
        eventDate: { not: null },
        status: { in: ["NEW", "CONSULTATION", "OFFER_SENT", "CONFIRMED"] },
      },
      include: {
        zone: { select: { name: true } },
      },
      orderBy: { eventDate: "asc" },
    }),
    prisma.task.findMany({
      where: {
        dueDate: { not: null },
        status: { in: ["TODO", "IN_PROGRESS", "WAITING"] },
      },
      include: {
        owner: { select: { name: true, colorHex: true } },
      },
      orderBy: { dueDate: "asc" },
    }),
  ]);

  const events: CalendarEventItem[] = [
    ...leads.map((l) => ({
      id: l.id,
      kind: "LEAD" as const,
      title: l.clientName,
      date: l.eventDate!.toISOString().slice(0, 10),
      subtitle: [
        l.status,
        l.guestCount ? `${l.guestCount} os.` : "",
        l.zone?.name || "",
        l.eventTimeSlot || "",
      ]
        .filter(Boolean)
        .join(" · "),
      status: l.status,
      isExclusiveBuyout: l.isExclusiveBuyout,
      href: `/leads/${l.id}`,
      colorHex: l.isExclusiveBuyout ? "#b91c1c" : l.status === "CONFIRMED" ? "#0f766e" : "#2563eb",
    })),
    ...tasks.map((t) => ({
      id: t.id,
      kind: "TASK" as const,
      title: t.title,
      date: t.dueDate!.toISOString().slice(0, 10),
      subtitle: `${t.category} · ${t.owner.name}`,
      status: t.status,
      href: "/board",
      colorHex: t.owner.colorHex || "#475569",
    })),
  ];

  return (
    <CalendarView
      events={events}
      isAdmin={currentUser.isAdmin}
      googleCalendarConfigured={Boolean(config.sharedGoogleCalendarId?.trim())}
    />
  );
}
