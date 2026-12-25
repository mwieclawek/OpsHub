import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth-helpers";
import { isPushConfigured, sendPushToUser } from "@/lib/push";
import { getWorkspaceConfig } from "@/lib/workspace";

export async function POST() {
  const authResult = await requireApiAuth();
  if (authResult.error) return authResult.error;

  if (!isPushConfigured()) {
    return NextResponse.json(
      { error: "Brak skonfigurowanych kluczy VAPID w zmiennych środowiskowych." },
      { status: 400 }
    );
  }

  const config = await getWorkspaceConfig();
  const result = await sendPushToUser(authResult.user.id, {
    title: config.venueName,
    body: "Testowe powiadomienie Web Push działa poprawnie!",
    url: "/",
    tag: "ops-hub-test",
  });

  return NextResponse.json(result);
}
