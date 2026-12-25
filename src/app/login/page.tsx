import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { auth, isGoogleIdentityAuthConfigured, signIn } from "@/lib/auth";
import { getWorkspaceConfig } from "@/lib/workspace";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  if (session?.user?.id) {
    redirect("/");
  }

  const config = await getWorkspaceConfig();
  const params = await searchParams;
  const error = params.error;
  const showGoogleButton = isGoogleIdentityAuthConfigured();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-6 p-6">
          <div className="flex flex-col items-center space-y-3 text-center">
            {config.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={config.logoUrl}
                alt={config.venueName}
                className="h-14 w-14 rounded-xl object-contain"
              />
            ) : (
              <div
                className="flex h-14 w-14 items-center justify-center rounded-xl text-xl font-bold text-white"
                style={{ backgroundColor: config.accentColorHex || "#0f172a" }}
              >
                {config.venueName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold text-slate-900">{config.venueName}</h1>
              <p className="mt-1 text-xs text-slate-500">
                Panel operacyjny i lekki CRM zespołu
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {error === "CredentialsSignin"
                ? "Nieprawidłowy e-mail lub hasło."
                : error === "AccessDenied"
                  ? "Brak dostępu. Twój adres e-mail nie znajduje się na liście aktywnego zespołu."
                  : "Nie udało się zalogować. Sprawdź dane logowania i spróbuj ponownie."}
            </div>
          )}

          <form
            className="space-y-3"
            action={async (formData: FormData) => {
              "use server";
              const email = String(formData.get("email") || "");
              const password = String(formData.get("password") || "");
              try {
                await signIn("credentials", {
                  email,
                  password,
                  redirectTo: "/",
                });
              } catch (err) {
                if (err instanceof AuthError) {
                  redirect("/login?error=CredentialsSignin");
                }
                throw err;
              }
            }}
          >
            <div>
              <label
                htmlFor="login-email"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                E-mail
              </label>
              <Input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="np. user@example.com"
              />
            </div>
            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Hasło
              </label>
              <Input
                id="login-password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••••"
              />
            </div>
            <Button type="submit" className="w-full" size="lg">
              Zaloguj
            </Button>
          </form>

          {showGoogleButton && (
            <>
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase tracking-wide text-slate-400">
                  <span className="bg-white px-2">lub Google</span>
                </div>
              </div>

              <form
                action={async () => {
                  "use server";
                  await signIn("google", { redirectTo: "/" });
                }}
              >
                <Button type="submit" variant="outline" className="w-full" size="lg">
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  Zaloguj przez Google
                </Button>
              </form>
            </>
          )}

          <p className="text-center text-[11px] leading-relaxed text-slate-400">
            Dostęp wyłącznie na zaproszenie (invite-only) dla aktywnych członków zespołu.
            Skrzynka e-mail i kalendarz lokalu są podłączane osobno przez administratora w
            Ustawieniach.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
