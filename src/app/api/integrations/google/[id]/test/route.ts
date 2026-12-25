import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { getValidWorkspaceGoogleToken } from "@/lib/integrations/googleToken";
import { hasGmailSendScope, isEmailSendingAllowed } from "@/lib/email/transport";
import { getWorkspaceConfig } from "@/lib/workspace";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  const { id } = await context.params;
  try {
    const [config, tokenData] = await Promise.all([
      getWorkspaceConfig(),
      getValidWorkspaceGoogleToken({ integrationId: id }),
    ]);

    const gmailRes = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/profile",
      {
        headers: { Authorization: `Bearer ${tokenData.accessToken}` },
        signal: AbortSignal.timeout(15_000),
      }
    );

    const gmailOk = gmailRes.ok;
    const gmailError = gmailOk
      ? null
      : `Gmail API HTTP ${gmailRes.status}`;

    let calendarOk: boolean | null = null;
    if (
      config.sharedGoogleCalendarId &&
      tokenData.scopes?.includes("https://www.googleapis.com/auth/calendar")
    ) {
      const calRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
          config.sharedGoogleCalendarId
        )}`,
        {
          headers: { Authorization: `Bearer ${tokenData.accessToken}` },
          signal: AbortSignal.timeout(15_000),
        }
      );
      calendarOk = calRes.ok;
    }

    const mode =
      isEmailSendingAllowed(config) && hasGmailSendScope(tokenData.scopes)
        ? "ODCZYT + WYSYŁKA"
        : "TYLKO ODCZYT";

    return NextResponse.json({
      ok: gmailOk,
      accountEmail: tokenData.accountEmail,
      gmailOk,
      calendarOk,
      mode,
      error: gmailError,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Test połączenia nie powiódł się.",
      },
      { status: 400 }
    );
  }
}
