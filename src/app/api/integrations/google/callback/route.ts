import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { encryptSecret, isEncryptionConfigured, verifyOAuthState } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const GMAIL_PROFILE_URL = "https://gmail.googleapis.com/gmail/v1/users/me/profile";

function getBaseUrl(req: Request): string {
  const configured = process.env.AUTH_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const url = new URL(req.url);
  return `${url.protocol}//${url.host}`;
}

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

export async function GET(req: Request) {
  const authResult = await requireApiAdmin();
  const baseUrl = getBaseUrl(req);
  if (authResult.error) {
    return NextResponse.redirect(
      `${baseUrl}/settings?tab=integrations&integrationError=unauthorized`
    );
  }

  const reqUrl = new URL(req.url);
  const oauthError = reqUrl.searchParams.get("error");
  if (oauthError) {
    return NextResponse.redirect(
      `${baseUrl}/settings?tab=integrations&integrationError=${encodeURIComponent(oauthError)}`
    );
  }

  const code = reqUrl.searchParams.get("code");
  const stateParam = reqUrl.searchParams.get("state");
  if (!code || !stateParam) {
    return NextResponse.redirect(
      `${baseUrl}/settings?tab=integrations&integrationError=missing_code`
    );
  }

  const state = verifyOAuthState<{ userId: string; label?: string }>(stateParam);
  if (!state || state.userId !== authResult.user.id) {
    return NextResponse.redirect(
      `${baseUrl}/settings?tab=integrations&integrationError=invalid_state`
    );
  }

  const clientId = process.env.GOOGLE_WORKSPACE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_WORKSPACE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || !isEncryptionConfigured()) {
    return NextResponse.redirect(
      `${baseUrl}/settings?tab=integrations&integrationError=missing_env`
    );
  }

  const redirectUri = `${baseUrl}/api/integrations/google/callback`;

  try {
    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokens = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenRes.ok || !tokens.access_token) {
      console.error("Workspace OAuth token exchange failed:", tokens);
      return NextResponse.redirect(
        `${baseUrl}/settings?tab=integrations&integrationError=token_exchange_failed`
      );
    }

    // Fetch email address of the connected workspace account
    let accountEmail = "";
    const userinfoRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (userinfoRes.ok) {
      const info = (await userinfoRes.json()) as { email?: string };
      accountEmail = info.email?.trim().toLowerCase() || "";
    }

    if (!accountEmail) {
      const gmailRes = await fetch(GMAIL_PROFILE_URL, {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (gmailRes.ok) {
        const profile = (await gmailRes.json()) as { emailAddress?: string };
        accountEmail = profile.emailAddress?.trim().toLowerCase() || "";
      }
    }

    if (!accountEmail) {
      return NextResponse.redirect(
        `${baseUrl}/settings?tab=integrations&integrationError=email_lookup_failed`
      );
    }

    const encryptedAccessToken = encryptSecret(tokens.access_token);
    const encryptedRefreshToken = tokens.refresh_token
      ? encryptSecret(tokens.refresh_token)
      : undefined;
    const tokenExpiresAt = tokens.expires_in
      ? new Date(Date.now() + tokens.expires_in * 1000)
      : null;

    const existing = await prisma.workspaceIntegration.findUnique({
      where: {
        provider_accountEmail: {
          provider: "GMAIL_OAUTH",
          accountEmail,
        },
      },
    });

    await prisma.workspaceIntegration.upsert({
      where: {
        provider_accountEmail: {
          provider: "GMAIL_OAUTH",
          accountEmail,
        },
      },
      update: {
        label: state.label || existing?.label || null,
        encryptedAccessToken,
        ...(encryptedRefreshToken ? { encryptedRefreshToken } : {}),
        tokenExpiresAt,
        scopes: tokens.scope || existing?.scopes || null,
        status: "CONNECTED",
        lastError: null,
      },
      create: {
        provider: "GMAIL_OAUTH",
        accountEmail,
        label: state.label || null,
        encryptedAccessToken,
        encryptedRefreshToken: encryptedRefreshToken || null,
        tokenExpiresAt,
        scopes: tokens.scope || null,
        status: "CONNECTED",
        lastError: null,
      },
    });

    // Note: Intentionally does NOT modify the logged-in user's Auth.js session.
    return NextResponse.redirect(
      `${baseUrl}/settings?tab=integrations&integrationSuccess=connected`
    );
  } catch (err) {
    console.error("Workspace OAuth callback error:", err);
    return NextResponse.redirect(
      `${baseUrl}/settings?tab=integrations&integrationError=callback_failed`
    );
  }
}
