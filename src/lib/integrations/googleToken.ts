import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const TOKEN_REFRESH_BUFFER_MS = 2 * 60 * 1000; // 2 minutes
const TOKEN_REFRESH_TIMEOUT_MS = 15_000;

export type WorkspaceGoogleTokenErrorKind =
  | "AUTH_EXPIRED"
  | "TRANSIENT"
  | "MISSING_CONFIG";

export class WorkspaceGoogleTokenError extends Error {
  readonly kind: WorkspaceGoogleTokenErrorKind;
  readonly integrationId?: string;

  constructor(
    kind: WorkspaceGoogleTokenErrorKind,
    message: string,
    integrationId?: string
  ) {
    super(message);
    this.name = "WorkspaceGoogleTokenError";
    this.kind = kind;
    this.integrationId = integrationId;
  }
}

export interface ValidWorkspaceGoogleToken {
  integrationId: string;
  accountEmail: string;
  accessToken: string;
  scopes: string | null;
}

export async function getValidWorkspaceGoogleToken(options?: {
  integrationId?: string;
  requireCalendarScope?: boolean;
  forceRefresh?: boolean;
}): Promise<ValidWorkspaceGoogleToken> {
  const integration = options?.integrationId
    ? await prisma.workspaceIntegration.findUnique({
        where: { id: options.integrationId },
      })
    : await prisma.workspaceIntegration.findFirst({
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
    throw new WorkspaceGoogleTokenError(
      "MISSING_CONFIG",
      "Brak podłączonego konta Google Workspace. Podłącz je w Ustawienia → Integracje."
    );
  }

  if (
    options?.requireCalendarScope &&
    integration.scopes &&
    !integration.scopes.includes("https://www.googleapis.com/auth/calendar")
  ) {
    throw new WorkspaceGoogleTokenError(
      "MISSING_CONFIG",
      "Podłączone konto nie ma uprawnień Google Calendar (calendar.events).",
      integration.id
    );
  }

  const isExpiring =
    options?.forceRefresh ||
    (integration.tokenExpiresAt &&
      integration.tokenExpiresAt.getTime() - TOKEN_REFRESH_BUFFER_MS <= Date.now());

  if (!isExpiring) {
    return {
      integrationId: integration.id,
      accountEmail: integration.accountEmail,
      accessToken: decryptSecret(integration.encryptedAccessToken),
      scopes: integration.scopes,
    };
  }

  if (!integration.encryptedRefreshToken) {
    await prisma.workspaceIntegration
      .update({
        where: { id: integration.id },
        data: {
          status: "EXPIRED",
          lastError: "Brak refresh tokena — połącz konto ponownie.",
        },
      })
      .catch(() => {});
    throw new WorkspaceGoogleTokenError(
      "AUTH_EXPIRED",
      "Brak refresh tokena — połącz konto ponownie.",
      integration.id
    );
  }

  const clientId = process.env.GOOGLE_WORKSPACE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_WORKSPACE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new WorkspaceGoogleTokenError(
      "MISSING_CONFIG",
      "Brak GOOGLE_WORKSPACE_CLIENT_ID / SECRET w .env.",
      integration.id
    );
  }

  const refreshToken = decryptSecret(integration.encryptedRefreshToken);

  let res: Response;
  try {
    res = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(TOKEN_REFRESH_TIMEOUT_MS),
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Błąd sieci podczas odświeżania tokena Google.";
    await prisma.workspaceIntegration
      .update({
        where: { id: integration.id },
        data: { status: "ERROR", lastError: msg },
      })
      .catch(() => {});
    throw new WorkspaceGoogleTokenError("TRANSIENT", msg, integration.id);
  }

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    const errorCode = data.error || "";
    const msg = data.error_description || errorCode || `HTTP ${res.status}`;
    const isRevoked =
      errorCode === "invalid_grant" || res.status === 400 || res.status === 401;

    await prisma.workspaceIntegration
      .update({
        where: { id: integration.id },
        data: {
          status: isRevoked ? "EXPIRED" : "ERROR",
          lastError: `Odświeżanie tokena nie powiodło się: ${msg}`,
        },
      })
      .catch(() => {});

    throw new WorkspaceGoogleTokenError(
      isRevoked ? "AUTH_EXPIRED" : "TRANSIENT",
      `Nie udało się odświeżyć tokena Google: ${msg}`,
      integration.id
    );
  }

  const tokenExpiresAt = data.expires_in
    ? new Date(Date.now() + data.expires_in * 1000)
    : null;

  await prisma.workspaceIntegration.update({
    where: { id: integration.id },
    data: {
      encryptedAccessToken: encryptSecret(data.access_token),
      ...(data.refresh_token
        ? { encryptedRefreshToken: encryptSecret(data.refresh_token) }
        : {}),
      tokenExpiresAt,
      status: "CONNECTED",
      lastError: null,
    },
  });

  return {
    integrationId: integration.id,
    accountEmail: integration.accountEmail,
    accessToken: data.access_token,
    scopes: integration.scopes,
  };
}
