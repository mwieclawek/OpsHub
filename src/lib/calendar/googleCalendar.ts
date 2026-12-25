import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";

const GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export interface CalendarSyncOutcome {
  synced: boolean;
  skipped?: boolean;
  deleted?: boolean;
  eventId?: string | null;
  reason?: string;
}

async function getCalendarAuth(): Promise<{
  integrationId: string;
  accessToken: string;
  calendarId: string;
  timezone: string;
} | { skipped: true; reason: string }> {
  const config = await getWorkspaceConfig();
  const calendarId = config.sharedGoogleCalendarId?.trim();
  if (!calendarId) {
    return { skipped: true, reason: "Brak skonfigurowanego sharedGoogleCalendarId." };
  }

  const integration = await prisma.workspaceIntegration.findFirst({
    where: {
      provider: "GMAIL_OAUTH",
      OR: [
        { status: "CONNECTED" },
        { status: "ERROR", encryptedRefreshToken: { not: null } },
      ],
    },
    orderBy: { updatedAt: "desc" },
  });

  if (!integration || !integration.encryptedAccessToken) {
    return { skipped: true, reason: "Brak podłączonego konta Google Workspace." };
  }

  if (
    integration.scopes &&
    !integration.scopes.includes("https://www.googleapis.com/auth/calendar")
  ) {
    return {
      skipped: true,
      reason: "Podłączone konto nie ma uprawnień Google Calendar (calendar.events).",
    };
  }

  let accessToken = decryptSecret(integration.encryptedAccessToken);
  const bufferMs = 60 * 1000;

  if (
    integration.tokenExpiresAt &&
    integration.tokenExpiresAt.getTime() - bufferMs <= Date.now()
  ) {
    if (!integration.encryptedRefreshToken) {
      return { skipped: true, reason: "Token wygasł i brak refresh tokena." };
    }
    const clientId = process.env.GOOGLE_WORKSPACE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_WORKSPACE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return { skipped: true, reason: "Brak GOOGLE_WORKSPACE_CLIENT_ID / SECRET." };
    }

    const refreshToken = decryptSecret(integration.encryptedRefreshToken);
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });

    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!res.ok || !data.access_token) {
      return { skipped: true, reason: data.error || "Nie udało się odświeżyć tokena." };
    }

    accessToken = data.access_token;
    await prisma.workspaceIntegration.update({
      where: { id: integration.id },
      data: {
        encryptedAccessToken: encryptSecret(accessToken),
        tokenExpiresAt: data.expires_in
          ? new Date(Date.now() + data.expires_in * 1000)
          : null,
        status: "CONNECTED",
        lastError: null,
      },
    });
  }

  return {
    integrationId: integration.id,
    accessToken,
    calendarId,
    timezone: config.timezone || "Europe/Warsaw",
  };
}

function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addOneDayDateOnly(d: Date): string {
  const next = new Date(d);
  next.setDate(next.getDate() + 1);
  return toDateOnly(next);
}

async function calendarRequest<T>(
  accessToken: string,
  path: string,
  init?: RequestInit
): Promise<{ ok: true; data: T } | { ok: false; status: number; text: string }> {
  const res = await fetch(`${GOOGLE_CALENDAR_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, status: res.status, text };
  }
  if (res.status === 204) {
    return { ok: true, data: {} as T };
  }
  return { ok: true, data: (await res.json()) as T };
}

export async function syncLeadToGoogleCalendar(
  leadId: string
): Promise<CalendarSyncOutcome> {
  const auth = await getCalendarAuth();
  if ("skipped" in auth) {
    return { synced: false, skipped: true, reason: auth.reason };
  }

  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      status: true,
      clientName: true,
      subject: true,
      eventDate: true,
      eventTimeSlot: true,
      durationLabel: true,
      guestCount: true,
      eventType: true,
      isExclusiveBuyout: true,
      googleCalendarEventId: true,
      zone: { select: { name: true } },
    },
  });

  if (!lead) return { synced: false, skipped: true, reason: "Lead nie istnieje." };

  const encodedCal = encodeURIComponent(auth.calendarId);

  // Remove from calendar if cancelled/archived
  if (
    (lead.status === "LOST" || lead.status === "ARCHIVED" || !lead.eventDate) &&
    lead.googleCalendarEventId
  ) {
    await calendarRequest(
      auth.accessToken,
      `/calendars/${encodedCal}/events/${encodeURIComponent(lead.googleCalendarEventId)}`,
      { method: "DELETE" }
    );
    await prisma.lead.update({
      where: { id: lead.id },
      data: { googleCalendarEventId: null },
    });
    return { synced: true, deleted: true, eventId: null };
  }

  // Only CONFIRMED events with an eventDate are exported
  if (lead.status !== "CONFIRMED" || !lead.eventDate) {
    return { synced: false, skipped: true, reason: "Lead nie jest potwierdzony." };
  }

  const zoneText = lead.zone?.name ? ` [${lead.zone.name}]` : "";
  const buyoutPrefix = lead.isExclusiveBuyout ? "WYŁĄCZNOŚĆ: " : "";
  const summary = `${buyoutPrefix}${lead.clientName} (${lead.guestCount ?? "?"} os.)${zoneText}`;
  const description = [
    `Temat: ${lead.subject}`,
    lead.eventType ? `Typ: ${lead.eventType}` : "",
    lead.eventTimeSlot ? `Godziny: ${lead.eventTimeSlot}` : "",
    lead.durationLabel ? `Czas: ${lead.durationLabel}` : "",
    lead.zone?.name ? `Strefa: ${lead.zone.name}` : "",
    `Wyłączność: ${lead.isExclusiveBuyout ? "TAK" : "NIE"}`,
  ]
    .filter(Boolean)
    .join("\n");

  const payload = {
    summary,
    description,
    start: { date: toDateOnly(lead.eventDate) },
    end: { date: addOneDayDateOnly(lead.eventDate) },
  };

  if (lead.googleCalendarEventId) {
    const patchRes = await calendarRequest<{ id: string }>(
      auth.accessToken,
      `/calendars/${encodedCal}/events/${encodeURIComponent(lead.googleCalendarEventId)}`,
      { method: "PATCH", body: JSON.stringify(payload) }
    );
    if (patchRes.ok) {
      return { synced: true, eventId: patchRes.data.id || lead.googleCalendarEventId };
    }
    if (patchRes.status !== 404 && patchRes.status !== 410) {
      return { synced: false, reason: `Calendar PATCH ${patchRes.status}: ${patchRes.text}` };
    }
  }

  const createRes = await calendarRequest<{ id: string }>(
    auth.accessToken,
    `/calendars/${encodedCal}/events`,
    { method: "POST", body: JSON.stringify(payload) }
  );

  if (!createRes.ok) {
    return { synced: false, reason: `Calendar POST ${createRes.status}: ${createRes.text}` };
  }

  await prisma.lead.update({
    where: { id: lead.id },
    data: { googleCalendarEventId: createRes.data.id },
  });

  return { synced: true, eventId: createRes.data.id };
}

export async function syncTaskToGoogleCalendar(
  taskId: string
): Promise<CalendarSyncOutcome> {
  const auth = await getCalendarAuth();
  if ("skipped" in auth) {
    return { synced: false, skipped: true, reason: auth.reason };
  }

  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      priority: true,
      category: true,
      dueDate: true,
      googleCalendarEventId: true,
      owner: { select: { name: true } },
    },
  });

  if (!task) return { synced: false, skipped: true, reason: "Zadanie nie istnieje." };

  const encodedCal = encodeURIComponent(auth.calendarId);

  if ((task.status === "ARCHIVED" || !task.dueDate) && task.googleCalendarEventId) {
    await calendarRequest(
      auth.accessToken,
      `/calendars/${encodedCal}/events/${encodeURIComponent(task.googleCalendarEventId)}`,
      { method: "DELETE" }
    );
    await prisma.task.update({
      where: { id: task.id },
      data: { googleCalendarEventId: null },
    });
    return { synced: true, deleted: true, eventId: null };
  }

  if (!task.dueDate || task.status === "ARCHIVED") {
    return { synced: false, skipped: true, reason: "Zadanie bez daty lub zarchiwizowane." };
  }

  const donePrefix = task.status === "DONE" ? "✓ " : "";
  const summary = `${donePrefix}[${task.category}] ${task.title}`;
  const description = [
    task.description || "",
    `Właściciel: ${task.owner.name}`,
    `Priorytet: ${task.priority}`,
    `Status: ${task.status}`,
  ]
    .filter(Boolean)
    .join("\n");

  const payload = {
    summary,
    description,
    start: { date: toDateOnly(task.dueDate) },
    end: { date: addOneDayDateOnly(task.dueDate) },
  };

  if (task.googleCalendarEventId) {
    const patchRes = await calendarRequest<{ id: string }>(
      auth.accessToken,
      `/calendars/${encodedCal}/events/${encodeURIComponent(task.googleCalendarEventId)}`,
      { method: "PATCH", body: JSON.stringify(payload) }
    );
    if (patchRes.ok) {
      return { synced: true, eventId: patchRes.data.id || task.googleCalendarEventId };
    }
    if (patchRes.status !== 404 && patchRes.status !== 410) {
      return { synced: false, reason: `Calendar PATCH ${patchRes.status}: ${patchRes.text}` };
    }
  }

  const createRes = await calendarRequest<{ id: string }>(
    auth.accessToken,
    `/calendars/${encodedCal}/events`,
    { method: "POST", body: JSON.stringify(payload) }
  );

  if (!createRes.ok) {
    return { synced: false, reason: `Calendar POST ${createRes.status}: ${createRes.text}` };
  }

  await prisma.task.update({
    where: { id: task.id },
    data: { googleCalendarEventId: createRes.data.id },
  });

  return { synced: true, eventId: createRes.data.id };
}
