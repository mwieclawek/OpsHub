import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { getActiveGmailProvider } from "@/lib/email/gmailProvider";
import { getWorkspaceConfig } from "@/lib/workspace";
import { getAllZonesDTO, getSameDayLeads, parseEventMenu } from "@/lib/leads";
import { processInboundLead } from "@/lib/ai/leadProcessor";
import { detectDepositInMessage } from "@/lib/ai/depositDetector";
import { buildPendingMenuDiff, parseMenuFromText } from "@/lib/ai/menuParser";
import { sendPushToUser } from "@/lib/push";

function isAuthorizedByCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const authHeader = req.headers.get("authorization") || "";
  return authHeader === `Bearer ${secret}`;
}

function extractEmailAddress(fromHeader: string): string {
  const match = fromHeader.match(/<([^>]+)>/);
  return (match ? match[1] : fromHeader).trim().toLowerCase();
}

async function runSync(req: Request) {
  if (!isAuthorizedByCron(req)) {
    const authResult = await requireApiAdmin();
    if (authResult.error) return authResult.error;
  }

  const active = await getActiveGmailProvider();
  if (!active) {
    return NextResponse.json(
      {
        error:
          "Brak podłączonej skrzynki Google Workspace. Podłącz ją w Ustawienia → Integracje.",
      },
      { status: 400 }
    );
  }

  const { provider, integrationId } = active;
  const [config, users, zones] = await Promise.all([
    getWorkspaceConfig(),
    prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        roleLabel: true,
        competenciesPrompt: true,
        isActive: true,
      },
    }),
    getAllZonesDTO(),
  ]);

  if (users.length === 0) {
    return NextResponse.json({ error: "Brak aktywnych użytkowników w systemie." }, { status: 400 });
  }

  try {
    const since = config.lastGmailSyncAt ? new Date(config.lastGmailSyncAt) : undefined;
    const syncResult = await provider.fetchNewMessages({ since, maxResults: 20 });

    let createdLeads = 0;
    let appendedMessages = 0;
    let skippedExisting = 0;
    let skippedSpam = 0;
    let depositsDetected = 0;
    let menuDiffsCreated = 0;

    for (const msg of syncResult.messages) {
      // Deduplicate by external message ID
      const existingMsg = await prisma.leadMessage.findUnique({
        where: { externalId: msg.externalId },
        select: { id: true },
      });
      if (existingMsg) {
        skippedExisting += 1;
        continue;
      }

      const existingLead = await prisma.lead.findUnique({
        where: { gmailThreadId: msg.threadId },
      });

      if (existingLead) {
        await prisma.leadMessage.create({
          data: {
            leadId: existingLead.id,
            direction: "INBOUND",
            sender: msg.from,
            bodyText: msg.bodyText,
            hasAttachments: msg.hasAttachments,
            sentAt: msg.sentAt,
            externalId: msg.externalId,
          },
        });
        appendedMessages += 1;

        const leadUpdate: Prisma.LeadUpdateInput = {
          gmailLastMessageId: msg.messageIdHeader || msg.externalId,
          lastActivityAt: msg.sentAt,
        };

        // Deposit detection on reply/attachments
        const depositRes = await detectDepositInMessage({
          config,
          messageText: msg.bodyText,
          attachments: msg.attachments,
        }).catch(() => ({ detected: false, amount: null, note: "", confidence: 0 }));

        if (depositRes.detected && existingLead.depositStatus !== "VERIFIED") {
          leadUpdate.depositStatus = "REPORTED_BY_CLIENT";
          leadUpdate.depositReportedAt = new Date();
          if (depositRes.amount != null && !existingLead.depositAmount) {
            leadUpdate.depositAmount = depositRes.amount;
          }
          leadUpdate.depositProofNote = depositRes.note || "Wykryto z maila/załącznika";
          depositsDetected += 1;
          await sendPushToUser(existingLead.ownerId, {
            title: `${config.venueName} — Zgłoszono zadatek`,
            body: `${existingLead.clientName}: ${depositRes.note || "Nowe potwierdzenie w mailu"}`,
            url: `/leads/${existingLead.id}`,
            tag: `deposit-${existingLead.id}`,
          }).catch(() => {});
        }

        // CRITICAL SECURITY: Changes detected on existing eventMenuJson ALWAYS go to pendingMenuDiffJson
        const existingMenu = parseEventMenu(existingLead.eventMenuJson);
        if (existingMenu) {
          try {
            const parsed = await parseMenuFromText({
              config,
              messageText: msg.bodyText,
              existingMenu,
              offerTemplateSlug: existingLead.offerTemplateSlug,
            });
            const diff = buildPendingMenuDiff(
              parsed.menu,
              `E-mail od ${msg.fromName || msg.from}`,
              parsed.changeSummary
            );
            leadUpdate.pendingMenuDiffJson = diff as unknown as Prisma.InputJsonValue;
            menuDiffsCreated += 1;
          } catch {
            // Non-blocking if AI unavailable or message not menu-related
          }
        }

        await prisma.lead.update({
          where: { id: existingLead.id },
          data: leadUpdate,
        });
      } else {
        // New thread -> 3-step AI leadProcessor (Triage -> Deterministic Calculator -> Copywriter)
        const processed = await processInboundLead({
          config,
          users,
          zones,
          subject: msg.subject,
          sender: msg.from,
          bodyText: msg.bodyText,
          loadSameDayLeads: getSameDayLeads,
        });

        if (processed.extraction.isSpamOrNoise) {
          skippedSpam += 1;
          continue;
        }

        const ownerId = processed.extraction.recommendedOwnerId || users[0].id;
        const parsedDate = processed.extraction.eventDate
          ? new Date(`${processed.extraction.eventDate}T12:00:00`)
          : null;
        const validEventDate =
          parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;

        const createdLead = await prisma.lead.create({
          data: {
            source: "GMAIL",
            status: "NEW",
            ownerId,
            clientName:
              processed.extraction.clientName || msg.fromName || extractEmailAddress(msg.from),
            clientEmail: extractEmailAddress(msg.from),
            clientPhone: processed.extraction.clientPhone || null,
            gmailThreadId: msg.threadId,
            gmailLastMessageId: msg.messageIdHeader || msg.externalId,
            subject: msg.subject,
            eventDate: validEventDate,
            eventTimeSlot: processed.extraction.eventTimeSlot || null,
            durationLabel: processed.extraction.durationLabel || null,
            guestCount: processed.extraction.guestCount ?? null,
            eventType: processed.extraction.eventType || null,
            dietaryNotes: processed.extraction.dietaryNotes || null,
            zoneId: processed.extraction.preferredZoneId || null,
            isExclusiveBuyout: processed.economics?.isExclusiveBuyout ?? false,
            offerTemplateSlug: processed.extraction.offerTemplateSlug || null,
            aiSummary: processed.extraction.aiSummary,
            aiConfidence: processed.extraction.aiConfidence,
            aiDraftReply: processed.draftReply,
            economicsJson: processed.economics
              ? (processed.economics as unknown as Prisma.InputJsonValue)
              : undefined,
            lastActivityAt: msg.sentAt,
            messages: {
              create: {
                direction: "INBOUND",
                sender: msg.from,
                bodyText: msg.bodyText,
                hasAttachments: msg.hasAttachments,
                sentAt: msg.sentAt,
                externalId: msg.externalId,
              },
            },
          },
        });

        createdLeads += 1;

        await sendPushToUser(ownerId, {
          title: `${config.venueName} — Nowy lead`,
          body: `${createdLead.clientName}: ${createdLead.subject}`,
          url: `/leads/${createdLead.id}`,
          tag: `lead-${createdLead.id}`,
        }).catch(() => {});
      }
    }

    const now = new Date();
    await Promise.all([
      prisma.workspaceConfig.update({
        where: { id: "default" },
        data: { lastGmailSyncAt: now },
      }),
      prisma.workspaceIntegration.update({
        where: { id: integrationId },
        data: { lastSyncAt: now, lastError: null, status: "CONNECTED" },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      fetched: syncResult.messages.length,
      createdLeads,
      appendedMessages,
      skippedExisting,
      skippedSpam,
      depositsDetected,
      menuDiffsCreated,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Błąd synchronizacji Gmail";
    console.error("Gmail sync error:", err);
    await prisma.workspaceIntegration
      .update({
        where: { id: integrationId },
        data: { status: "ERROR", lastError: message },
      })
      .catch(() => {});
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return runSync(req);
}

export async function POST(req: Request) {
  return runSync(req);
}
