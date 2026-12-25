import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import {
  EMAIL_SENDING_DISABLED_MESSAGE,
  hasGmailSendScope,
  isEmailSendingAllowed,
  type EmailSyncResult,
  type EmailTransportProvider,
  type IncomingEmailMessage,
  type OutgoingEmailReply,
} from "@/lib/email/transport";

const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB

export class GmailAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GmailAuthError";
  }
}

export class EmailSendingBlockedError extends Error {
  constructor(message = EMAIL_SENDING_DISABLED_MESSAGE) {
    super(message);
    this.name = "EmailSendingBlockedError";
  }
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailPayloadPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPayloadPart[];
}

interface GmailMessageResource {
  id: string;
  threadId: string;
  internalDate?: string;
  payload?: GmailPayloadPart;
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return "";
  const lower = name.toLowerCase();
  return headers.find((h) => h.name?.toLowerCase() === lower)?.value || "";
}

function decodeBase64Url(data: string): Buffer {
  const padded = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(padded, "base64");
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function encodeMimeWord(text: string): string {
  if (/^[\x20-\x7E]*$/.test(text)) return text;
  return `=?UTF-8?B?${Buffer.from(text, "utf8").toString("base64")}?=`;
}

function extractBodyText(part: GmailPayloadPart | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) {
    return decodeBase64Url(part.body.data).toString("utf8");
  }
  if (part.parts && part.parts.length > 0) {
    const plain = part.parts
      .map((p) => extractBodyText(p))
      .filter(Boolean)
      .join("\n");
    if (plain) return plain;
  }
  if (part.mimeType === "text/html" && part.body?.data) {
    const html = decodeBase64Url(part.body.data).toString("utf8");
    return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
  return "";
}

function collectAttachmentMeta(
  part: GmailPayloadPart | undefined,
  acc: Array<{ filename: string; mimeType: string; size: number; attachmentId: string }> = []
) {
  if (!part) return acc;
  if (part.filename && part.body?.attachmentId) {
    acc.push({
      filename: part.filename,
      mimeType: part.mimeType || "application/octet-stream",
      size: part.body.size || 0,
      attachmentId: part.body.attachmentId,
    });
  }
  for (const child of part.parts ?? []) {
    collectAttachmentMeta(child, acc);
  }
  return acc;
}

export class GmailApiProvider implements EmailTransportProvider {
  readonly provider = "GMAIL_OAUTH" as const;
  readonly accountEmail: string;
  readonly scopes: string | null;
  private readonly integrationId: string;
  private accessToken: string;
  private refreshToken: string | null;
  private tokenExpiresAt: Date | null;

  constructor(params: {
    integrationId: string;
    accountEmail: string;
    accessToken: string;
    refreshToken: string | null;
    tokenExpiresAt: Date | null;
    scopes: string | null;
  }) {
    this.integrationId = params.integrationId;
    this.accountEmail = params.accountEmail;
    this.accessToken = params.accessToken;
    this.refreshToken = params.refreshToken;
    this.tokenExpiresAt = params.tokenExpiresAt;
    this.scopes = params.scopes;
  }

  private async ensureValidAccessToken(): Promise<string> {
    const bufferMs = 60 * 1000;
    if (
      this.accessToken &&
      (!this.tokenExpiresAt || this.tokenExpiresAt.getTime() - bufferMs > Date.now())
    ) {
      return this.accessToken;
    }

    if (!this.refreshToken) {
      await prisma.workspaceIntegration.update({
        where: { id: this.integrationId },
        data: { status: "EXPIRED", lastError: "Brak refresh tokena — połącz konto ponownie." },
      });
      throw new GmailAuthError("Brak refresh tokena dla integracji Gmail.");
    }

    const clientId = process.env.GOOGLE_WORKSPACE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_WORKSPACE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new GmailAuthError("Brak GOOGLE_WORKSPACE_CLIENT_ID / SECRET w .env.");
    }

    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: this.refreshToken,
        grant_type: "refresh_token",
      }),
    });

    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!res.ok || !data.access_token) {
      const msg = data.error_description || data.error || "Token refresh failed";
      await prisma.workspaceIntegration.update({
        where: { id: this.integrationId },
        data: { status: "EXPIRED", lastError: msg },
      });
      throw new GmailAuthError(`Nie udało się odświeżyć tokena Gmail: ${msg}`);
    }

    this.accessToken = data.access_token;
    this.tokenExpiresAt = data.expires_in
      ? new Date(Date.now() + data.expires_in * 1000)
      : null;

    await prisma.workspaceIntegration.update({
      where: { id: this.integrationId },
      data: {
        encryptedAccessToken: encryptSecret(this.accessToken),
        tokenExpiresAt: this.tokenExpiresAt,
        status: "CONNECTED",
        lastError: null,
      },
    });

    return this.accessToken;
  }

  private async gmailFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const token = await this.ensureValidAccessToken();
    const res = await fetch(`${GMAIL_API_BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      if (res.status === 401 || res.status === 403) {
        throw new GmailAuthError(`Gmail API error ${res.status}: ${errText}`);
      }
      throw new Error(`Gmail API error ${res.status}: ${errText}`);
    }
    return (await res.json()) as T;
  }

  async fetchNewMessages(options?: {
    since?: Date;
    cursor?: string;
    maxResults?: number;
  }): Promise<EmailSyncResult> {
    const maxResults = options?.maxResults ?? 5;
    let query = `in:inbox -from:${this.accountEmail}`;
    if (options?.since) {
      const afterEpoch = Math.floor(options.since.getTime() / 1000) - 60;
      query += ` after:${Math.max(0, afterEpoch)}`;
    }

    const listRes = await this.gmailFetch<{
      messages?: Array<{ id: string; threadId: string }>;
    }>(`/messages?maxResults=${maxResults}&q=${encodeURIComponent(query)}`);

    // Successful Gmail call confirms OAuth health — clear any transient error status
    await prisma.workspaceIntegration
      .update({
        where: { id: this.integrationId },
        data: { status: "CONNECTED", lastError: null },
      })
      .catch(() => {});

    const msgRefs = listRes.messages ?? [];
    const messages: IncomingEmailMessage[] = [];

    for (const ref of msgRefs) {
      const full = await this.gmailFetch<GmailMessageResource>(
        `/messages/${encodeURIComponent(ref.id)}?format=full`
      );
      const headers = full.payload?.headers;
      const fromHeader = getHeader(headers, "From");
      const subject = getHeader(headers, "Subject") || "(Bez tematu)";
      const messageIdHeader = getHeader(headers, "Message-ID");
      const inReplyToHeader = getHeader(headers, "In-Reply-To");
      const referencesHeader = getHeader(headers, "References");
      const to = getHeader(headers, "To") || this.accountEmail;
      const sentAt = full.internalDate
        ? new Date(Number(full.internalDate))
        : new Date();
      const bodyText = extractBodyText(full.payload);
      const attMeta = collectAttachmentMeta(full.payload);

      const attachments: IncomingEmailMessage["attachments"] = [];
      for (const att of attMeta) {
        const isSupported =
          att.mimeType === "application/pdf" || att.mimeType.startsWith("image/");
        if (isSupported && att.size > 0 && att.size <= MAX_ATTACHMENT_BYTES) {
          try {
            const attRes = await this.gmailFetch<{ data?: string }>(
              `/messages/${encodeURIComponent(full.id)}/attachments/${encodeURIComponent(
                att.attachmentId
              )}`
            );
            attachments.push({
              filename: att.filename,
              mimeType: att.mimeType,
              size: att.size,
              dataBase64: attRes.data
                ? decodeBase64Url(attRes.data).toString("base64")
                : undefined,
            });
          } catch {
            attachments.push({
              filename: att.filename,
              mimeType: att.mimeType,
              size: att.size,
            });
          }
        } else {
          attachments.push({
            filename: att.filename,
            mimeType: att.mimeType,
            size: att.size,
          });
        }
      }

      messages.push({
        externalId: full.id,
        threadId: full.threadId,
        messageIdHeader: messageIdHeader || undefined,
        inReplyToHeader: inReplyToHeader || undefined,
        referencesHeader: referencesHeader || undefined,
        from: fromHeader,
        fromName: fromHeader.split("<")[0]?.replace(/"/g, "").trim() || undefined,
        to,
        subject,
        bodyText,
        sentAt,
        hasAttachments: attMeta.length > 0,
        attachments,
      });
    }

    // Sort oldest -> newest for deterministic thread processing
    messages.sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime());

    return { messages };
  }

  async sendReply(reply: OutgoingEmailReply): Promise<{
    externalId: string;
    threadId: string;
  }> {
    // Hard server-side read-only lock (layer 3)
    const config = await getWorkspaceConfig();
    if (!isEmailSendingAllowed(config) || !hasGmailSendScope(this.scopes)) {
      throw new EmailSendingBlockedError();
    }

    const subject = reply.subject.toLowerCase().startsWith("re:")
      ? reply.subject
      : `Re: ${reply.subject}`;

    const headers: string[] = [
      `From: ${this.accountEmail}`,
      `To: ${reply.to}`,
      `Subject: ${encodeMimeWord(subject)}`,
      "MIME-Version: 1.0",
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: 8bit",
    ];
    if (reply.inReplyTo) {
      headers.push(`In-Reply-To: ${reply.inReplyTo}`);
    }
    if (reply.references) {
      headers.push(`References: ${reply.references}`);
    } else if (reply.inReplyTo) {
      headers.push(`References: ${reply.inReplyTo}`);
    }

    const rawMime = `${headers.join("\r\n")}\r\n\r\n${reply.bodyText}`;
    const res = await this.gmailFetch<{ id: string; threadId: string }>("/messages/send", {
      method: "POST",
      body: JSON.stringify({
        raw: encodeBase64Url(rawMime),
        threadId: reply.threadId || undefined,
      }),
    });

    return {
      externalId: res.id,
      threadId: res.threadId,
    };
  }

  async verifyConnection(): Promise<{ ok: boolean; error?: string }> {
    try {
      await this.gmailFetch<{ emailAddress: string }>("/profile");
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Błąd połączenia z Gmail API",
      };
    }
  }
}

export async function getActiveGmailProvider(): Promise<{
  provider: GmailApiProvider;
  integrationId: string;
  scopes: string | null;
} | null> {
  // Allow recovering integrations marked ERROR if a refresh token is present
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

  if (!integration || !integration.encryptedAccessToken) return null;

  const provider = new GmailApiProvider({
    integrationId: integration.id,
    accountEmail: integration.accountEmail,
    accessToken: decryptSecret(integration.encryptedAccessToken),
    refreshToken: integration.encryptedRefreshToken
      ? decryptSecret(integration.encryptedRefreshToken)
      : null,
    tokenExpiresAt: integration.tokenExpiresAt,
    scopes: integration.scopes,
  });

  return { provider, integrationId: integration.id, scopes: integration.scopes };
}
