import { requireAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { RadarView } from "@/components/radar/RadarView";

export const dynamic = "force-dynamic";

export default async function RadarPage() {
  const currentUser = await requireAuth();
  const config = await getWorkspaceConfig();

  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const zombieCutoff = new Date();
  zombieCutoff.setDate(zombieCutoff.getDate() - config.zombieThresholdDays);

  const [pendingReservations, attentionLeads, myDueTasks, zombieTasks] =
    await Promise.all([
      prisma.reservationQueue.findMany({
        where: { status: "PENDING_POS" },
        include: { enteredBy: { select: { name: true } } },
        orderBy: { reservationDate: "asc" },
        take: 30,
      }),
      prisma.lead.findMany({
        where: {
          OR: [
            { status: "NEW" },
            { depositStatus: "REPORTED_BY_CLIENT" },
          ],
        },
        include: {
          owner: { select: { name: true, colorHex: true } },
          zone: { select: { name: true } },
        },
        orderBy: { lastActivityAt: "desc" },
        take: 15,
      }),
      prisma.task.findMany({
        where: {
          ownerId: currentUser.id,
          status: { in: ["TODO", "IN_PROGRESS", "WAITING"] },
          dueDate: { lte: endOfToday },
        },
        include: {
          owner: { select: { id: true, name: true, colorHex: true, roleLabel: true } },
          processInstance: { select: { name: true } },
          internalNotes: {
            orderBy: { createdAt: "desc" },
            include: { author: { select: { id: true, name: true, colorHex: true } } },
          },
        },
        orderBy: [{ priority: "asc" }, { dueDate: "asc" }],
        take: 25,
      }),
      prisma.task.findMany({
        where: {
          status: { in: ["TODO", "IN_PROGRESS", "WAITING"] },
          lastActivityAt: { lte: zombieCutoff },
        },
        include: {
          owner: { select: { id: true, name: true, colorHex: true, roleLabel: true } },
          processInstance: { select: { name: true } },
          internalNotes: {
            orderBy: { createdAt: "desc" },
            include: { author: { select: { id: true, name: true, colorHex: true } } },
          },
        },
        orderBy: { lastActivityAt: "asc" },
        take: 25,
      }),
    ]);

  return (
    <RadarView
      config={config}
      currentUserName={currentUser.name}
      pendingReservations={pendingReservations.map((r) => ({
        id: r.id,
        guestName: r.guestName,
        guestPhone: r.guestPhone,
        guestEmail: r.guestEmail,
        reservationDate: r.reservationDate.toISOString(),
        guestCount: r.guestCount,
        notes: r.notes,
        status: r.status,
        enteredByUserId: r.enteredByUserId,
        enteredByName: r.enteredBy?.name ?? null,
        enteredAt: r.enteredAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      }))}
      attentionLeads={attentionLeads.map((l) => ({
        id: l.id,
        source: l.source,
        status: l.status,
        ownerId: l.ownerId,
        ownerName: l.owner.name,
        ownerColorHex: l.owner.colorHex,
        clientName: l.clientName,
        clientEmail: l.clientEmail,
        clientPhone: l.clientPhone,
        subject: l.subject,
        eventDate: l.eventDate?.toISOString() ?? null,
        guestCount: l.guestCount,
        zoneId: l.zoneId,
        zoneName: l.zone?.name ?? null,
        isExclusiveBuyout: l.isExclusiveBuyout,
        depositStatus: l.depositStatus,
        lastActivityAt: l.lastActivityAt.toISOString(),
        createdAt: l.createdAt.toISOString(),
      }))}
      myDueTasks={myDueTasks.map((t) => ({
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
        checklistJson: Array.isArray(t.checklistJson) ? (t.checklistJson as []) : [],
        photoUrl: t.photoUrl,
        internalNotes: t.internalNotes.map((n) => ({
          id: n.id,
          content: n.content,
          createdAt: n.createdAt.toISOString(),
          author: n.author,
        })),
      }))}
      zombieTasks={zombieTasks.map((t) => ({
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
        checklistJson: Array.isArray(t.checklistJson) ? (t.checklistJson as []) : [],
        photoUrl: t.photoUrl,
        internalNotes: t.internalNotes.map((n) => ({
          id: n.id,
          content: n.content,
          createdAt: n.createdAt.toISOString(),
          author: n.author,
        })),
      }))}
    />
  );
}
