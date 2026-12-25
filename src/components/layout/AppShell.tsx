"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Briefcase,
  CalendarDays,
  CalendarPlus,
  CheckSquare,
  KanbanSquare,
  LogOut,
  Mic,
  Plus,
  Radar,
  Settings,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { UserDTO, WorkspaceConfigDTO, ZoneDTO } from "@/lib/types";

interface AppShellProps {
  config: WorkspaceConfigDTO;
  currentUser: Pick<UserDTO, "id" | "name" | "email" | "roleLabel" | "colorHex" | "isAdmin">;
  users: Pick<UserDTO, "id" | "name" | "colorHex" | "roleLabel">[];
  zones: Pick<ZoneDTO, "id" | "name" | "isActive">[];
  signOutAction: () => Promise<void>;
  children: React.ReactNode;
}

type QuickMode = "task" | "reservation" | "lead";

const NAV_ITEMS = [
  { href: "/", label: "Radar", icon: Radar },
  { href: "/leads", label: "Lejek", icon: Briefcase },
  { href: "/board", label: "Tablica", icon: KanbanSquare },
  { href: "/settings", label: "Ustawienia", icon: Settings },
];

export function AppShell({
  config,
  currentUser,
  users,
  zones,
  signOutAction,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [quickOpen, setQuickOpen] = React.useState(false);
  const [quickMode, setQuickMode] = React.useState<QuickMode>("task");
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  // Task form state
  const [taskTitle, setTaskTitle] = React.useState("");
  const [taskDesc, setTaskDesc] = React.useState("");
  const [taskOwnerId, setTaskOwnerId] = React.useState(currentUser.id);
  const [taskCategory, setTaskCategory] = React.useState(
    config.taskCategoriesJson[0] || "Operacje"
  );
  const [taskPriority, setTaskPriority] = React.useState<"URGENT" | "NORMAL" | "LOW">("NORMAL");
  const [taskDueDate, setTaskDueDate] = React.useState("");

  // Voice-to-Task recorder state
  const [recording, setRecording] = React.useState(false);
  const [voiceProcessing, setVoiceProcessing] = React.useState(false);
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const audioChunksRef = React.useRef<Blob[]>([]);

  async function toggleVoiceRecording() {
    setFormError(null);
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setFormError("Twoja przeglądarka nie obsługuje nagrywania audio.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size === 0) return;

        setVoiceProcessing(true);
        try {
          const fd = new FormData();
          fd.append("file", blob, "voice-task.webm");
          const res = await fetch("/api/ai/voice-to-task", {
            method: "POST",
            body: fd,
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || "Błąd rozpoznawania nagrania");

          setQuickMode("task");
          if (data.title) setTaskTitle(data.title);
          if (data.description) setTaskDesc(data.description);
          if (data.ownerId) setTaskOwnerId(data.ownerId);
          if (data.category) setTaskCategory(data.category);
          if (data.priority) setTaskPriority(data.priority);
          if (data.dueDate) setTaskDueDate(data.dueDate);
        } catch (err) {
          setFormError(
            err instanceof Error ? err.message : "Nie udało się przetworzyć nagrania."
          );
        } finally {
          setVoiceProcessing(false);
        }
      };

      recorder.start();
      setRecording(true);
    } catch {
      setFormError("Brak dostępu do mikrofonu.");
    }
  }

  // Reservation form state
  const [guestName, setGuestName] = React.useState("");
  const [guestPhone, setGuestPhone] = React.useState("");
  const [guestEmail, setGuestEmail] = React.useState("");
  const [resDate, setResDate] = React.useState("");
  const [resCount, setResCount] = React.useState("2");
  const [resNotes, setResNotes] = React.useState("");

  // Lead form state
  const [leadClient, setLeadClient] = React.useState("");
  const [leadSubject, setLeadSubject] = React.useState("");
  const [leadEmail, setLeadEmail] = React.useState("");
  const [leadPhone, setLeadPhone] = React.useState("");
  const [leadDate, setLeadDate] = React.useState("");
  const [leadGuests, setLeadGuests] = React.useState("");
  const [leadZoneId, setLeadZoneId] = React.useState("");

  function resetForms() {
    setFormError(null);
    setTaskTitle("");
    setTaskDesc("");
    setTaskOwnerId(currentUser.id);
    setTaskPriority("NORMAL");
    setTaskDueDate("");
    setGuestName("");
    setGuestPhone("");
    setGuestEmail("");
    setResDate("");
    setResCount("2");
    setResNotes("");
    setLeadClient("");
    setLeadSubject("");
    setLeadEmail("");
    setLeadPhone("");
    setLeadDate("");
    setLeadGuests("");
    setLeadZoneId("");
  }

  async function handleQuickSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      let res: Response;
      if (quickMode === "task") {
        res = await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: taskTitle,
            description: taskDesc || undefined,
            ownerId: taskOwnerId,
            category: taskCategory,
            priority: taskPriority,
            dueDate: taskDueDate ? new Date(taskDueDate).toISOString() : null,
          }),
        });
      } else if (quickMode === "reservation") {
        res = await fetch("/api/reservations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            guestName,
            guestPhone,
            guestEmail: guestEmail || null,
            reservationDate: new Date(resDate).toISOString(),
            guestCount: Number(resCount),
            notes: resNotes || null,
          }),
        });
      } else {
        res = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientName: leadClient,
            subject: leadSubject,
            clientEmail: leadEmail || null,
            clientPhone: leadPhone || null,
            eventDate: leadDate ? new Date(leadDate).toISOString() : null,
            guestCount: leadGuests ? Number(leadGuests) : null,
            zoneId: leadZoneId || null,
            ownerId: currentUser.id,
          }),
        });
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Nie udało się zapisać elementu.");
      }

      resetForms();
      setQuickOpen(false);
      router.refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Wystąpił błąd.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
          {config.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={config.logoUrl}
              alt={config.venueName}
              className="h-9 w-9 rounded-lg object-contain"
            />
          ) : (
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
              style={{ backgroundColor: config.accentColorHex }}
            >
              {config.venueName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">
              {config.venueName}
            </p>
            <p className="truncate text-xs text-slate-500">Ops Hub &amp; CRM</p>
          </div>
        </div>

        <div className="p-3">
          <Button
            className="w-full justify-center"
            onClick={() => {
              resetForms();
              setQuickOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Szybkie dodawanie
          </Button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                )}
                style={active ? { backgroundColor: config.accentColorHex } : undefined}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <Link
            href="/calendar"
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              pathname.startsWith("/calendar")
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            )}
            style={
              pathname.startsWith("/calendar")
                ? { backgroundColor: config.accentColorHex }
                : undefined
            }
          >
            <CalendarDays className="h-4 w-4" />
            <span>Kalendarz</span>
          </Link>
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
              style={{ backgroundColor: currentUser.colorHex }}
            >
              {currentUser.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">
                {currentUser.name}
              </p>
              <p className="truncate text-xs text-slate-500">{currentUser.roleLabel}</p>
            </div>
          </div>
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm" className="w-full">
              <LogOut className="h-3.5 w-3.5" />
              Wyloguj
            </Button>
          </form>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
            style={{ backgroundColor: config.accentColorHex }}
          >
            {config.venueName.slice(0, 2).toUpperCase()}
          </div>
          <span className="truncate text-sm font-semibold text-slate-900">
            {config.venueName}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold text-white"
            style={{ backgroundColor: currentUser.colorHex }}
            title={`${currentUser.name} (${currentUser.roleLabel})`}
          >
            {currentUser.name.slice(0, 2).toUpperCase()}
          </span>
          <form action={signOutAction}>
            <button
              type="submit"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Wyloguj"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </header>

      {/* Main Content */}
      <main className="pb-24 lg:ml-64 lg:pb-8">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8">{children}</div>
      </main>

      {/* Mobile Bottom Navigation: 4 Tabs + Central '+' */}
      <nav className="no-print safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-center px-2 pt-1.5">
          {[NAV_ITEMS[0], NAV_ITEMS[1]].map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-medium",
                  active ? "text-slate-900" : "text-slate-400"
                )}
                style={active ? { color: config.accentColorHex } : undefined}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                resetForms();
                setQuickOpen(true);
              }}
              aria-label="Szybkie dodawanie"
              className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg ring-4 ring-white transition-transform active:scale-95"
              style={{ backgroundColor: config.accentColorHex }}
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          {[NAV_ITEMS[2], NAV_ITEMS[3]].map((item) => {
            const Icon = item.icon;
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center gap-0.5 rounded-lg py-1 text-[11px] font-medium",
                  active ? "text-slate-900" : "text-slate-400"
                )}
                style={active ? { color: config.accentColorHex } : undefined}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Quick Create Dialog */}
      <Dialog
        open={quickOpen}
        onOpenChange={setQuickOpen}
        title="Szybkie dodawanie"
        description="Dodaj zadanie, zwykłą rezerwację do POS lub nowy lead imprezowy."
      >
        <div className="mb-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setQuickMode("task")}
            className={cn(
              "flex flex-col items-center gap-1 rounded-lg border p-2.5 text-xs font-medium transition-colors",
              quickMode === "task"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            )}
          >
            <CheckSquare className="h-4 w-4" />
            <span>Zadanie</span>
          </button>
          <button
            type="button"
            onClick={() => setQuickMode("reservation")}
            className={cn(
              "flex flex-col items-center gap-1 rounded-lg border p-2.5 text-xs font-medium transition-colors",
              quickMode === "reservation"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            )}
          >
            <CalendarPlus className="h-4 w-4" />
            <span className="truncate">{config.posSystemName}</span>
          </button>
          <button
            type="button"
            onClick={() => setQuickMode("lead")}
            className={cn(
              "flex flex-col items-center gap-1 rounded-lg border p-2.5 text-xs font-medium transition-colors",
              quickMode === "lead"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
            )}
          >
            <Sparkles className="h-4 w-4" />
            <span>Lead</span>
          </button>
        </div>

        <div className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <Mic className={cn("h-4 w-4", recording ? "animate-pulse text-red-600" : "text-slate-500")} />
            <span>
              {recording
                ? "Nagrywanie... dotknij, aby zatrzymać"
                : voiceProcessing
                  ? "Analiza nagrania przez AI..."
                  : "Podyktuj zadanie głosem (AI)"}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant={recording ? "destructive" : "outline"}
            disabled={voiceProcessing}
            onClick={toggleVoiceRecording}
          >
            {recording ? "Stop" : "Nagraj"}
          </Button>
        </div>

        <form onSubmit={handleQuickSubmit} className="space-y-3">
          {quickMode === "task" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tytuł zadania *
                </label>
                <Input
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="np. Zamówić opakowania na wynos"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Opis
                </label>
                <Textarea
                  rows={2}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Opcjonalne szczegóły..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Właściciel
                  </label>
                  <Select value={taskOwnerId} onChange={(e) => setTaskOwnerId(e.target.value)}>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Kategoria
                  </label>
                  <Select value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)}>
                    {config.taskCategoriesJson.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Priorytet
                  </label>
                  <Select
                    value={taskPriority}
                    onChange={(e) =>
                      setTaskPriority(e.target.value as "URGENT" | "NORMAL" | "LOW")
                    }
                  >
                    <option value="URGENT">Pilne</option>
                    <option value="NORMAL">Normalne</option>
                    <option value="LOW">Niskie</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Termin
                  </label>
                  <Input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          {quickMode === "reservation" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Imię i nazwisko *
                  </label>
                  <Input
                    required
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Jan Kowalski"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Telefon *
                  </label>
                  <Input
                    required
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="+48 500 000 000"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Data i godzina *
                  </label>
                  <Input
                    required
                    type="datetime-local"
                    value={resDate}
                    onChange={(e) => setResDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Liczba gości *
                  </label>
                  <Input
                    required
                    type="number"
                    min={1}
                    max={200}
                    value={resCount}
                    onChange={(e) => setResCount(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  E-mail (opcjonalnie)
                </label>
                <Input
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Uwagi
                </label>
                <Textarea
                  rows={2}
                  value={resNotes}
                  onChange={(e) => setResNotes(e.target.value)}
                  placeholder="Preferencje stolika, alergie..."
                />
              </div>
            </>
          )}

          {quickMode === "lead" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Klient / Firma *
                </label>
                <Input
                  required
                  value={leadClient}
                  onChange={(e) => setLeadClient(e.target.value)}
                  placeholder="np. Maria Zielińska"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Temat / Okazja *
                </label>
                <Input
                  required
                  value={leadSubject}
                  onChange={(e) => setLeadSubject(e.target.value)}
                  placeholder="np. Kolacja firmowa 18 osób"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    E-mail
                  </label>
                  <Input
                    type="email"
                    value={leadEmail}
                    onChange={(e) => setLeadEmail(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Telefon
                  </label>
                  <Input value={leadPhone} onChange={(e) => setLeadPhone(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Data
                  </label>
                  <Input
                    type="date"
                    value={leadDate}
                    onChange={(e) => setLeadDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Gości
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={leadGuests}
                    onChange={(e) => setLeadGuests(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Strefa
                  </label>
                  <Select value={leadZoneId} onChange={(e) => setLeadZoneId(e.target.value)}>
                    <option value="">Brak</option>
                    {zones
                      .filter((z) => z.isActive)
                      .map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                  </Select>
                </div>
              </div>
            </>
          )}

          {formError && <p className="text-xs font-medium text-red-600">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setQuickOpen(false)}>
              Anuluj
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Zapisywanie..." : "Zapisz"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
