"use client";

import * as React from "react";
import { Camera, CheckCircle2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";

interface QrReportFormProps {
  secretSlug: string;
  venueName: string;
  logoUrl: string | null;
  accentColorHex: string;
  categories: string[];
}

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Nie udało się odczytać zdjęcia."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Nieprawidłowy plik obrazu."));
      img.onload = () => {
        const maxWidth = 1024;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function QrReportForm({
  secretSlug,
  venueName,
  logoUrl,
  accentColorHex,
  categories,
}: QrReportFormProps) {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [reporterName, setReporterName] = React.useState("");
  const [category, setCategory] = React.useState(categories[0] || "Operacje");
  const [priority, setPriority] = React.useState<"URGENT" | "NORMAL" | "LOW">("URGENT");
  const [photoDataUrl, setPhotoDataUrl] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Błąd przetwarzania zdjęcia.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/report/${secretSlug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description: description || undefined,
          reporterName: reporterName || undefined,
          category,
          priority,
          photoDataUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Nie udało się wysłać zgłoszenia.");
      setSubmitted(true);
      setTitle("");
      setDescription("");
      setPhotoDataUrl(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wystąpił błąd.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex flex-col items-center gap-2 text-center">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={venueName} className="h-12 w-12 rounded-xl object-contain" />
          ) : (
            <div
              className="flex h-12 w-12 items-center justify-center rounded-xl text-base font-bold text-white"
              style={{ backgroundColor: accentColorHex }}
            >
              {venueName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <h1 className="text-xl font-bold text-slate-900">{venueName}</h1>
          <p className="text-xs text-slate-500">Zgłoszenie usterki lub braku dla zespołu</p>
        </div>

        {submitted && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold">Zgłoszenie wysłane!</p>
              <p className="text-xs text-emerald-800">
                Trafiło od razu na Tablicę operacyjną oraz jako powiadomienie do zespołu.
              </p>
            </div>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Co się stało / czego brakuje?</CardTitle>
            <CardDescription>Bez logowania — możesz dołączyć zdjęcie z telefonu.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Krótki opis *
                </label>
                <Input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="np. Cieknie zmywarka / brak lodu"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Szczegóły
                </label>
                <Textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Gdzie dokładnie, od kiedy..."
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Dział / kategoria
                  </label>
                  <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Pilność
                  </label>
                  <Select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as "URGENT" | "NORMAL" | "LOW")
                    }
                  >
                    <option value="URGENT">Pilne</option>
                    <option value="NORMAL">Normalne</option>
                    <option value="LOW">Niskie</option>
                  </Select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Twoje imię (opcjonalnie)
                </label>
                <Input
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="np. Janek"
                />
              </div>

              <div className="space-y-2">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm font-medium text-slate-700 hover:bg-slate-100">
                  <Camera className="h-4 w-4" />
                  <span>{photoDataUrl ? "Zmień zdjęcie" : "Dodaj zdjęcie (opcjonalnie)"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    onChange={handleFileChange}
                  />
                </label>

                {photoDataUrl && (
                  <div className="relative overflow-hidden rounded-lg border border-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photoDataUrl}
                      alt="Podgląd zgłoszenia"
                      className="max-h-56 w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl(null)}
                      className="absolute right-2 top-2 rounded-full bg-white/90 p-1.5 text-red-600 shadow"
                      aria-label="Usuń zdjęcie"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {error && <p className="text-xs font-medium text-red-600">{error}</p>}

              <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                {submitting ? "Wysyłanie..." : "Wyślij zgłoszenie"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
