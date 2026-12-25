"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-md">
        <CardContent className="space-y-4 p-6 text-center">
          <h1 className="text-xl font-bold text-slate-900">Wystąpił nieoczekiwany błąd</h1>
          <p className="text-sm text-slate-600">
            {error.message || "Nie udało się załadować strony. Spróbuj ponownie."}
          </p>
          {error.digest && (
            <p className="font-mono text-[11px] text-slate-400">Kod: {error.digest}</p>
          )}
          <div className="flex justify-center gap-2 pt-2">
            <Button onClick={reset}>Spróbuj ponownie</Button>
            <Link
              href="/"
              className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50"
            >
              Strona główna
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
