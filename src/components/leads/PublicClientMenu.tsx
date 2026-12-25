"use client";

import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { formatDatePL, formatDateTimePL } from "@/lib/utils";
import type { EventMenu } from "@/lib/types";

interface PublicClientMenuProps {
  token: string;
  venueName: string;
  logoUrl: string | null;
  accentColorHex: string;
  clientName: string;
  eventDate: string | null;
  eventTimeSlot: string | null;
  guestCount: number | null;
  zoneName: string | null;
  mode: "FORM" | "READ_ONLY_CONFIRM";
  submittedAt: string | null;
  initialMenu: EventMenu | null;
  catalogSections: Array<{
    title: string;
    servingStyle: string;
    pickMin?: number | null;
    pickMax?: number | null;
    perPersonNote?: string | null;
    items: string[];
  }>;
}

export function PublicClientMenu({
  token,
  venueName,
  logoUrl,
  accentColorHex,
  clientName,
  eventDate,
  eventTimeSlot,
  guestCount,
  zoneName,
  mode,
  submittedAt: initialSubmittedAt,
  initialMenu,
  catalogSections,
}: PublicClientMenuProps) {
  const [selectedBySection, setSelectedBySection] = React.useState<
    Record<string, string[]>
  >(() => {
    const map: Record<string, string[]> = {};
    if (initialMenu) {
      for (const s of initialMenu.sections) {
        map[s.title] = s.items.map((i) => i.name);
      }
    }
    return map;
  });
  const [customNotes, setCustomNotes] = React.useState(
    initialMenu?.beveragesAndAlcoholNotes || ""
  );
  const [dietNotes, setDietNotes] = React.useState(
    initialMenu?.dietaryBreakdown.map((d) => `${d.label}: ${d.count}`).join(", ") || ""
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [submittedAt, setSubmittedAt] = React.useState<string | null>(initialSubmittedAt);
  const [error, setError] = React.useState<string | null>(null);

  function toggleDish(sectionTitle: string, dishName: string) {
    setSelectedBySection((prev) => {
      const current = prev[sectionTitle] || [];
      const exists = current.includes(dishName);
      return {
        ...prev,
        [sectionTitle]: exists
          ? current.filter((x) => x !== dishName)
          : [...current, dishName],
      };
    });
  }

  async function handleConfirm() {
    setError(null);
    setSubmitting(true);
    try {
      const body =
        mode === "READ_ONLY_CONFIRM"
          ? {}
          : {
              menu: {
                sections: catalogSections
                  .map((s) => ({
                    title: s.title,
                    servingStyle: s.servingStyle,
                    plannedServeTime: "",
                    items: (selectedBySection[s.title] || []).map((name) => ({
                      name,
                      quantityNote: "",
                      isCustom: false,
                      requiresKitchenApproval: false,
                      kitchenNote: "",
                    })),
                  }))
                  .filter((s) => s.items.length > 0),
                dietaryBreakdown: dietNotes
                  .split(",")
                  .map((part) => part.trim())
                  .filter(Boolean)
                  .map((part) => ({ label: part, count: 1, notes: "" })),
                beveragesAndAlcoholNotes: customNotes.trim(),
                roomSetupNotes: "",
                missingOrDiscrepancies: [],
              },
            };

      const res = await fetch(`/api/public/menu/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Nie udało się zapisać wyboru.");
      setSubmittedAt(data.submittedAt || new Date().toISOString());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wystąpił błąd.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={venueName} className="h-14 w-14 rounded-xl object-contain" />
          ) : (
            <div
              className="flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-white"
              style={{ backgroundColor: accentColorHex }}
            >
              {venueName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <h1 className="text-2xl font-bold text-slate-900">{venueName}</h1>
          <p className="text-sm text-slate-600">
            Menu wydarzenia — {clientName}
            {eventDate ? ` · ${formatDatePL(eventDate)}` : ""}
            {eventTimeSlot ? ` ${eventTimeSlot}` : ""}
            {guestCount ? ` · ${guestCount} os.` : ""}
            {zoneName ? ` · ${zoneName}` : ""}
          </p>
        </div>

        {submittedAt && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>
              Dziękujemy! Ostatnie przesłanie/potwierdzenie menu:{" "}
              <strong>{formatDateTimePL(submittedAt)}</strong>.
            </span>
          </div>
        )}

        {mode === "READ_ONLY_CONFIRM" ? (
          <Card>
            <CardHeader>
              <CardTitle>Podsumowanie menu</CardTitle>
              <CardDescription>
                Prosimy o sprawdzenie listy dań i potwierdzenie poniższym przyciskiem.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {initialMenu && initialMenu.sections.length > 0 ? (
                initialMenu.sections.map((section, idx) => (
                  <div key={idx} className="space-y-1 border-b border-slate-100 pb-3">
                    <h3 className="font-semibold text-slate-900">
                      {section.title}
                      {section.servingStyle ? (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          ({section.servingStyle})
                        </span>
                      ) : null}
                    </h3>
                    <ul className="list-disc pl-5 text-sm text-slate-700">
                      {section.items.map((item, i) => (
                        <li key={i}>{item.name}</li>
                      ))}
                    </ul>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">
                  Menu jest w trakcie przygotowania przez nasz zespół.
                </p>
              )}

              {error && <p className="text-xs text-red-600">{error}</p>}

              <Button
                className="w-full"
                size="lg"
                disabled={submitting}
                onClick={handleConfirm}
              >
                {submitting ? "Zapisywanie..." : "Potwierdzam menu"}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Wybierz pozycje menu</CardTitle>
              <CardDescription>
                Zaznacz preferowane dania i dopisz informacje o dietach/alergiach.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {catalogSections.map((section, idx) => (
                <div key={idx} className="space-y-2">
                  <div>
                    <h3 className="font-semibold text-slate-900">{section.title}</h3>
                    <p className="text-xs text-slate-500">
                      {[
                        section.servingStyle,
                        section.pickMin != null && section.pickMax != null
                          ? section.pickMin === section.pickMax
                            ? `Wybierz dokładnie: ${section.pickMax}`
                            : `Wybierz: ${section.pickMin}–${section.pickMax}`
                          : section.pickMax != null
                            ? `Wybierz maks.: ${section.pickMax}`
                            : null,
                        section.perPersonNote,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {section.items.map((dish) => {
                      const checked = (selectedBySection[section.title] || []).includes(
                        dish
                      );
                      return (
                        <label
                          key={dish}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDish(section.title, dish)}
                            className="h-4 w-4 rounded border-slate-300"
                          />
                          <span className="text-slate-800">{dish}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Diety specjalne i alergie (np. 2x wege, 1x bezglutenowa)
                </label>
                <Input
                  value={dietNotes}
                  onChange={(e) => setDietNotes(e.target.value)}
                  placeholder="Wpisz liczbę osób i rodzaj diety..."
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Napoje, tort lub dodatkowe uwagi
                </label>
                <Textarea
                  rows={3}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                />
              </div>

              {error && <p className="text-xs text-red-600">{error}</p>}

              <Button
                className="w-full"
                size="lg"
                disabled={submitting}
                onClick={handleConfirm}
              >
                {submitting ? "Wysyłanie..." : "Wyślij wybór menu"}
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
