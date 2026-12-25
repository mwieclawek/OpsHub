import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth-helpers";
import {
  EmailSendingBlockedError,
  getActiveGmailProvider,
} from "@/lib/email/gmailProvider";
import {
  EMAIL_SENDING_DISABLED_MESSAGE,
  hasGmailSendScope,
  isEmailSendingAllowed,
} from "@/lib/email/transport";
import { getWorkspaceConfig } from "@/lib/workspace";

// ============================================================
// Reply to client via Gmail thread.
// SECURITY:
// 1. Hard read-only lock when !isEmailSendingAllowed(config) or scope is readonly.
// 2. NEVER queries or includes InternalNote!
// ============================================================

const replySchema = z.object({
  bodyText: z.string().min(1, "Treść wiadomości nie może być pusta"),
  subject: z.string().optional(),
  markOfferSent: z.boolean().optional().default(false),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  const config = await getWorkspaceConfig();
  if (!isEmailSendingAllowed(config)) {
    return NextResponse.json(
      { error: EMAIL_SENDING_DISABLED_MESSAGE },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  try {
    const body = await req.json();
    const parsed = replySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowa treść wiadomości" },
        { status: 400 }
      );
    }

    // Explicitly select ONLY client-facing fields (never internalNotes)
    const lead = await prisma.lead.findUnique({
      where: { id },
      select: {
        id: true,
        clientEmail: true,
        subject: true,
        gmailThreadId: true,
        gmailLastMessageId: true,
      },
    });

    if (!lead) {
      return NextResponse.json({ error: "Nie znaleziono leada" }, { status: 404 });
    }
    if (!lead.clientEmail) {
      return NextResponse.json(
        { error: "Lead nie ma przypisanego adresu e-mail klienta." },
        { status: 400 }
      );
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

    if (!hasGmailSendScope(active.scopes)) {
      return NextResponse.json(
        { error: EMAIL_SENDING_DISABLED_MESSAGE },
        { status: 403 }
      );
    }

    const sent = await active.provider.sendReply({
      threadId: lead.gmailThreadId || "",
      to: lead.clientEmail,
      subject: parsed.data.subject || lead.subject,
      bodyText: parsed.data.bodyText.trim(),
      inReplyTo: lead.gmailLastMessageId || undefined,
      references: lead.gmailLastMessageId || undefined,
    });

    const now = new Date();
    const message = await prisma.leadMessage.create({
      data: {
        leadId: lead.id,
        direction: "OUTBOUND",
        sender: active.provider.accountEmail,
        bodyText: parsed.data.bodyText.trim(),
        hasAttachments: false,
        sentAt: now,
        externalId: sent.externalId,
      },
    });

    await prisma.lead.update({
      where: { id: lead.id },
      data: {
        gmailThreadId: lead.gmailThreadId || sent.threadId,
        gmailLastMessageId: sent.externalId,
        lastActivityAt: now,
        ...(parsed.data.markOfferSent
          ? { status: "OFFER_SENT", offerSentAt: now }
          : {}),
      },
    });

    return NextResponse.json({
      ok: true,
      message: {
        id: message.id,
        direction: message.direction,
        sender: message.sender,
        bodyText: message.bodyText,
        hasAttachments: message.hasAttachments,
        sentAt: message.sentAt.toISOString(),
        externalId: message.externalId,
      },
    });
  } catch (err) {
    if (err instanceof EmailSendingBlockedError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    console.error("Lead reply error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Błąd wysyłki wiadomości" },
      { status: 500 }
    );
  }
}
