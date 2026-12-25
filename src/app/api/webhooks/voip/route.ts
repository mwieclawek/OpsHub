import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { getAllZonesDTO, getSameDayLeads, parseEventMenu } from "@/lib/leads";
import { processInboundLead } from "@/lib/ai/leadProcessor";
import { detectDepositInMessage } from "@/lib/ai/depositDetector";
import { buildPendingMenuDiff, parseMenuFromText } from "@/lib/ai/menuParser";
import { sendPushToAll, sendPushToUser } from "@/lib/push";

// Zadarma webhook verification (GET ?zd_echo=...)
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const echo = searchParams.get("zd_echo");
  if (echo) {
    return new NextResponse(echo, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }
  return NextResponse.json({ ok: true });
}

function normalizePhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "").slice(-9);
}

function verifyZadarmaSignature(
  signatureHeader: string | null,
  rawSignatureString: string
): boolean {
  const secret = process.env.ZADARMA_API_SECRET?.trim();
  if (!secret) return true; // Optional verification when secret is unset
  if (!signatureHeader) return false;
  const expected = createHmac("sha1", secret)
    .update(rawSignatureString)
    .digest("base64");
  const a = Buffer.from(signatureHeader);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function parseRequestPayload(req: Request): Promise<Record<string, string>> {
  const contentType = req.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const json = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(json)) {
      out[k] = v == null ? "" : String(v);
    }
    return out;
  }
  const text = await req.text();
  const params = new URLSearchParams(text);
  const out: Record<string, string> = {};
  params.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

const MISSED_DISPOSITIONS = new Set([
  "no answer",
  "busy",
  "cancel",
  "failed",
  "missed",
]);

export async function POST(req: Request) {
  try {
    const data = await parseRequestPayload(req);
    const event = (data.event || "").toUpperCase();

    // Optional Zadarma HMAC signature verification
    if (process.env.ZADARMA_API_SECRET?.trim() && req.headers.get("signature")) {
      const signBase =
        event === "NOTIFY_END"
          ? `${data.caller_id || ""}${data.called_did || ""}${data.call_start || ""}`
          : `${data.caller_id || ""}${data.called_did || ""}`;
      if (!verifyZadarmaSignature(req.headers.get("signature"), signBase)) {
        return NextResponse.json({ error: "Invalid VoIP signature" }, { status: 401 });
      }
    }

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
      return NextResponse.json({ ok: false, error: "Brak aktywnych użytkowników" }, { status: 400 });
    }

    const callerRaw = (data.caller_id || data.from || data.phone || "").trim();
    const phoneTail = normalizePhone(callerRaw);

    // 1. Missed call (NOTIFY_END)
    if (event === "NOTIFY_END") {
      const disposition = (data.disposition || "").trim().toLowerCase();
      if (!MISSED_DISPOSITIONS.has(disposition)) {
        return NextResponse.json({ ok: true, ignored: true, reason: "answered_call" });
      }

      const existingLead = phoneTail
        ? await prisma.lead.findFirst({
            where: {
              clientPhone: { contains: phoneTail },
              status: { in: ["NEW", "CONSULTATION", "OFFER_SENT", "CONFIRMED"] },
            },
            orderBy: { lastActivityAt: "desc" },
          })
        : null;

      const noteBody = `Nieodebrane połączenie od ${callerRaw || "nieznany numer"} (status: ${disposition}).`;

      if (existingLead) {
        await prisma.$transaction([
          prisma.leadMessage.create({
            data: {
              leadId: existingLead.id,
              direction: "INBOUND",
              sender: callerRaw || "VoIP",
              bodyText: noteBody,
              hasAttachments: false,
              sentAt: new Date(),
            },
          }),
          prisma.lead.update({
            where: { id: existingLead.id },
            data: { lastActivityAt: new Date() },
          }),
        ]);

        await sendPushToUser(existingLead.ownerId, {
          title: `${config.venueName} — Nieodebrane połączenie`,
          body: `${existingLead.clientName} (${callerRaw})`,
          url: `/leads/${existingLead.id}`,
          tag: `voip-${existingLead.id}`,
        }).catch(() => {});

        return NextResponse.json({ ok: true, action: "appended_missed_call", leadId: existingLead.id });
      }

      const defaultOwner = users[0];
      const lead = await prisma.lead.create({
        data: {
          source: "VOIP_MISSED_CALL",
          status: "NEW",
          ownerId: defaultOwner.id,
          clientName: callerRaw || "Nieodebrane połączenie",
          clientPhone: callerRaw || null,
          subject: `Nieodebrane połączenie: ${callerRaw || "nieznany numer"}`,
          aiSummary: noteBody,
          lastActivityAt: new Date(),
          messages: {
            create: {
              direction: "INBOUND",
              sender: callerRaw || "VoIP",
              bodyText: noteBody,
              hasAttachments: false,
              sentAt: new Date(),
            },
          },
        },
      });

      await sendPushToAll({
        title: `${config.venueName} — Nieodebrane połączenie`,
        body: `Oddzwoń: ${callerRaw || "nieznany numer"}`,
        url: `/leads/${lead.id}`,
        tag: `voip-${lead.id}`,
      }).catch(() => {});

      return NextResponse.json({ ok: true, action: "created_missed_call", leadId: lead.id }, { status: 201 });
    }

    // 2. Incoming SMS
    const smsText = (data.text || data.message || "").trim();
    if (event === "SMS" || smsText) {
      const existingLead = phoneTail
        ? await prisma.lead.findFirst({
            where: {
              clientPhone: { contains: phoneTail },
              status: { in: ["NEW", "CONSULTATION", "OFFER_SENT", "CONFIRMED"] },
            },
            orderBy: { lastActivityAt: "desc" },
          })
        : null;

      if (existingLead) {
        await prisma.leadMessage.create({
          data: {
            leadId: existingLead.id,
            direction: "INBOUND",
            sender: callerRaw || "SMS",
            bodyText: smsText,
            hasAttachments: false,
            sentAt: new Date(),
          },
        });

        const leadUpdate: Prisma.LeadUpdateInput = { lastActivityAt: new Date() };

        const depositRes = await detectDepositInMessage({
          config,
          messageText: smsText,
        }).catch(() => ({ detected: false, amount: null, note: "", confidence: 0 }));

        if (depositRes.detected && existingLead.depositStatus !== "VERIFIED") {
          leadUpdate.depositStatus = "REPORTED_BY_CLIENT";
          leadUpdate.depositReportedAt = new Date();
          leadUpdate.depositProofNote = depositRes.note || "Wykryto z SMS-a";
          if (depositRes.amount != null && !existingLead.depositAmount) {
            leadUpdate.depositAmount = depositRes.amount;
          }
        }

        // CRITICAL: Never overwrite existing eventMenuJson directly — always stage in pendingMenuDiffJson
        const existingMenu = parseEventMenu(existingLead.eventMenuJson);
        if (existingMenu && smsText.length > 10) {
          try {
            const parsedMenu = await parseMenuFromText({
              config,
              messageText: smsText,
              existingMenu,
              offerTemplateSlug: existingLead.offerTemplateSlug,
            });
            const diff = buildPendingMenuDiff(
              parsedMenu.menu,
              `SMS od ${callerRaw}`,
              parsedMenu.changeSummary
            );
            leadUpdate.pendingMenuDiffJson = diff as unknown as Prisma.InputJsonValue;
          } catch {
            // Non-blocking on rate limit / non-menu SMS
          }
        }

        await prisma.lead.update({
          where: { id: existingLead.id },
          data: leadUpdate,
        });

        await sendPushToUser(existingLead.ownerId, {
          title: `${config.venueName} — Nowy SMS`,
          body: `${existingLead.clientName}: ${smsText.slice(0, 80)}`,
          url: `/leads/${existingLead.id}`,
          tag: `sms-${existingLead.id}`,
        }).catch(() => {});

        return NextResponse.json({ ok: true, action: "appended_sms", leadId: existingLead.id });
      }

      // New SMS thread
      const processed = await processInboundLead({
        config,
        users,
        zones,
        subject: `SMS od ${callerRaw}`,
        sender: callerRaw || "SMS",
        bodyText: smsText,
        loadSameDayLeads: getSameDayLeads,
      }).catch(() => null);

      const ownerId = processed?.extraction?.recommendedOwnerId || users[0].id;
      const lead = await prisma.lead.create({
        data: {
          source: "VOIP_SMS",
          status: "NEW",
          ownerId,
          clientName: processed?.extraction?.clientName || callerRaw || "SMS",
          clientPhone: callerRaw || null,
          subject: `SMS od ${callerRaw || "nieznany numer"}`,
          aiSummary: processed?.extraction?.aiSummary || smsText.slice(0, 240),
          aiConfidence: processed?.extraction?.aiConfidence ?? null,
          aiDraftReply: processed?.draftReply || null,
          economicsJson: processed?.economics
            ? (processed.economics as unknown as Prisma.InputJsonValue)
            : undefined,
          lastActivityAt: new Date(),
          messages: {
            create: {
              direction: "INBOUND",
              sender: callerRaw || "SMS",
              bodyText: smsText,
              hasAttachments: false,
              sentAt: new Date(),
            },
          },
        },
      });

      await sendPushToUser(ownerId, {
        title: `${config.venueName} — Nowy SMS`,
        body: `${callerRaw}: ${smsText.slice(0, 80)}`,
        url: `/leads/${lead.id}`,
        tag: `sms-${lead.id}`,
      }).catch(() => {});

      return NextResponse.json({ ok: true, action: "created_sms", leadId: lead.id }, { status: 201 });
    }

    return NextResponse.json({ ok: true, ignored: true, event });
  } catch (err) {
    console.error("VoIP webhook error:", err);
    return NextResponse.json({ error: "Błąd webhooka VoIP" }, { status: 500 });
  }
}
