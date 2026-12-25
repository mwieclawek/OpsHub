// ============================================================
// Email Transport Abstraction (White-Label / Provider-Agnostic)
// Phase 2 implements GmailApiProvider backed by WorkspaceIntegration.
// Future providers (e.g. ImapSmtpProvider) implement this same contract.
// ============================================================

export const EMAIL_SENDING_DISABLED_MESSAGE =
  "Wysyłanie maili z aplikacji jest zablokowane (tryb tylko do odczytu). Skopiuj szkic i wyślij odpowiedź bezpośrednio w Gmailu.";

export function isEmailSendingLockedByEnv(): boolean {
  return process.env.DISABLE_EMAIL_SENDING === "true";
}

export function isEmailSendingAllowed(config: { emailSendingEnabled?: boolean }): boolean {
  if (isEmailSendingLockedByEnv()) return false;
  return Boolean(config.emailSendingEnabled);
}

export function hasGmailSendScope(scopes: string | null | undefined): boolean {
  if (!scopes) return false;
  const list = scopes.split(/\s+/).filter(Boolean);
  return (
    list.includes("https://www.googleapis.com/auth/gmail.modify") ||
    list.includes("https://www.googleapis.com/auth/gmail.send") ||
    list.includes("https://mail.google.com/")
  );
}

export interface IncomingEmailMessage {
  externalId: string;
  threadId: string;
  messageIdHeader?: string;
  inReplyToHeader?: string;
  referencesHeader?: string;
  from: string;
  fromName?: string;
  to: string;
  subject: string;
  bodyText: string;
  sentAt: Date;
  hasAttachments: boolean;
  attachments?: Array<{
    filename: string;
    mimeType: string;
    size: number;
    dataBase64?: string;
  }>;
}

export interface OutgoingEmailReply {
  threadId: string;
  to: string;
  subject: string;
  bodyText: string;
  inReplyTo?: string;
  references?: string;
}

export interface EmailSyncResult {
  messages: IncomingEmailMessage[];
  newCursor?: string;
}

export interface EmailTransportProvider {
  readonly provider: "GMAIL_OAUTH" | "IMAP_SMTP";
  readonly accountEmail: string;

  fetchNewMessages(options?: {
    since?: Date;
    cursor?: string;
    maxResults?: number;
  }): Promise<EmailSyncResult>;

  sendReply(reply: OutgoingEmailReply): Promise<{
    externalId: string;
    threadId: string;
  }>;

  verifyConnection(): Promise<{
    ok: boolean;
    error?: string;
  }>;
}
