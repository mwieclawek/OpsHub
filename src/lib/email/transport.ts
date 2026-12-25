// ============================================================
// Email Transport Abstraction (White-Label / Provider-Agnostic)
// Phase 2 implements GmailApiProvider backed by WorkspaceIntegration.
// Future providers (e.g. ImapSmtpProvider) implement this same contract.
// ============================================================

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
