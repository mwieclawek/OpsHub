import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { isEncryptionConfigured, signOAuthState } from "@/lib/crypto";

const GOOGLE_OAUTH_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/calendar.events",
  "email",
].join(" ");

function getBaseUrl(req: Request): string {
  const configured = process.env.AUTH_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const url = new URL(req.url);
  return `${url.protocol}//${url.host}`;
}

export async function GET(req: Request) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  const baseUrl = getBaseUrl(req);
  const clientId = process.env.GOOGLE_WORKSPACE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_WORKSPACE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret || !isEncryptionConfigured()) {
    return NextResponse.redirect(
      `${baseUrl}/settings?tab=integrations&integrationError=missing_env`
    );
  }

  const reqUrl = new URL(req.url);
  const label = reqUrl.searchParams.get("label")?.trim() || "";

  const state = signOAuthState({
    userId: authResult.user.id,
    label,
  });

  const redirectUri = `${baseUrl}/api/integrations/google/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: WORKSPACE_SCOPES,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });

  return NextResponse.redirect(`${GOOGLE_OAUTH_AUTH_URL}?${params.toString()}`);
}
