"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function AppSectionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg py-10">
      <Card>
        <CardContent className="space-y-4 p-6 text-center">
          <h2 className="text-lg font-bold text-slate-900">Błąd ładowania widoku</h2>
          <p className="text-sm text-slate-600">
            {error.message || "Coś poszło nie tak podczas ładowania danych."}
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <Button size="sm" onClick={reset}>
              Spróbuj ponownie
            </Button>
            <Link
              href="/"
              className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
            >
              Wróć do Radaru
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
