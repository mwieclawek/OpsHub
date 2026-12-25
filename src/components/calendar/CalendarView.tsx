"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn, formatDatePL } from "@/lib/utils";

export interface CalendarEventItem {
  id: string;
  kind: "LEAD" | "TASK";
  title: string;
  date: string; // YYYY-MM-DD
  subtitle: string;
  status: string;
  isExclusiveBuyout?: boolean;
  href: string;
  colorHex: string;
}

interface CalendarViewProps {
  events: CalendarEventItem[];
  isAdmin: boolean;
  googleCalendarConfigured: boolean;
}

const WEEKDAYS = ["Pon", "Wt", "Śr", "Czw", "Pt", "Sob", "Nd"];

function formatMonthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat("pl-PL", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month, 1));
}

function toIsoDate(year: number, month: number, day: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

export function CalendarView({
  events,
  isAdmin,
  googleCalendarConfigured,
}: CalendarViewProps) {
  const router = useRouter();
  const today = new Date();
  const [year, setYear] = React.useState(today.getFullYear());
  const [month, setMonth] = React.useState(today.getMonth());
  const [selectedDay, setSelectedDay] = React.useState(
    toIsoDate(today.getFullYear(), today.getMonth(), today.getDate())
  );
  const [showLeads, setShowLeads] = React.useState(true);
  const [showTasks, setShowTasks] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [msg, setMsg] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);

  const visibleEvents = React.useMemo(
    () =>
      events.filter((ev) => {
        if (ev.kind === "LEAD" && !showLeads) return false;
        if (ev.kind === "TASK" && !showTasks) return false;
        return true;
      }),
    [events, showLeads, showTasks]
  );

  const byDate = React.useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of visibleEvents) {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [visibleEvents]);

  const firstOfMonth = new Date(year, month, 1);
  // Convert JS Sun=0..Sat=6 to Mon=0..Sun=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: Array<{ day: number | null; iso: string | null }> = [];
  for (let i = 0; i < startOffset; i++) cells.push({ day: null, iso: null });
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, iso: toIsoDate(year, month, d) });
  }

  function prevMonth() {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else {
      setMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else {
      setMonth((m) => m + 1);
    }
  }

  async function handleCalendarSync() {
    setMsg(null);
    setSyncing(true);
    try {
      const res = await fetch("/api/integrations/calendar/sync", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd synchronizacji kalendarza");
      if (data.skippedReason) {
        setMsg({ type: "err", text: data.skippedReason });
      } else {
        setMsg({
          type: "ok",
          text: `Zsynchronizowano — imprezy: ${data.leadsSynced}/${data.totalLeads}, zadania: ${data.tasksSynced}/${data.totalTasks}.`,
        });
      }
      router.refresh();
    } catch (err) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setSyncing(false);
    }
  }

  const selectedItems = byDate.get(selectedDay) || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Kalendarz</h1>
          <p className="text-sm text-slate-500">
            Wspólny harmonogram imprez okolicznościowych i zadań operacyjnych.
          </p>
        </div>
        {isAdmin && (
          <Button
            size="sm"
            variant="outline"
            disabled={syncing || !googleCalendarConfigured}
            onClick={handleCalendarSync}
            title={
              googleCalendarConfigured
                ? "Eksportuj wydarzenia do Google Calendar"
                : "Ustaw sharedGoogleCalendarId w Ustawieniach"
            }
          >
            <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
            {syncing ? "Synchronizacja..." : "Synchronizuj Google Calendar"}
          </Button>
        )}
      </div>

      {msg && (
        <div
          className={cn(
            "rounded-lg border p-3 text-xs font-medium",
            msg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          )}
        >
          {msg.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button size="icon" variant="outline" onClick={prevMonth} aria-label="Poprzedni miesiąc">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[160px] text-center text-sm font-semibold capitalize text-slate-900">
            {formatMonthLabel(year, month)}
          </span>
          <Button size="icon" variant="outline" onClick={nextMonth} aria-label="Następny miesiąc">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowLeads((v) => !v)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs font-medium",
              showLeads
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600"
            )}
          >
            Imprezy
          </button>
          <button
            type="button"
            onClick={() => setShowTasks((v) => !v)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs font-medium",
              showTasks
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-white text-slate-600"
            )}
          >
            Zadania
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="p-3 sm:p-4">
            <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase text-slate-500">
              {WEEKDAYS.map((wd) => (
                <div key={wd}>{wd}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell, idx) => {
                if (!cell.day || !cell.iso) {
                  return <div key={idx} className="min-h-[64px] rounded-lg bg-slate-50/50" />;
                }
                const dayItems = byDate.get(cell.iso) || [];
                const isSelected = cell.iso === selectedDay;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => setSelectedDay(cell.iso!)}
                    className={cn(
                      "flex min-h-[64px] flex-col items-start rounded-lg border p-1.5 text-left transition-colors sm:min-h-[82px]",
                      isSelected
                        ? "border-slate-900 bg-slate-100"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    )}
                  >
                    <span className="text-xs font-semibold text-slate-700">{cell.day}</span>
                    <div className="mt-1 flex w-full flex-col gap-0.5">
                      {dayItems.slice(0, 2).map((item) => (
                        <span
                          key={`${item.kind}-${item.id}`}
                          className="truncate rounded px-1 py-0.5 text-[10px] font-medium text-white"
                          style={{ backgroundColor: item.colorHex }}
                        >
                          {item.title}
                        </span>
                      ))}
                      {dayItems.length > 2 && (
                        <span className="text-[10px] font-medium text-slate-500">
                          +{dayItems.length - 2} więcej
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <CalendarDays className="h-4 w-4 text-slate-600" />
              {formatDatePL(selectedDay)}
            </CardTitle>
            <CardDescription>Wydarzenia i zadania w wybranym dniu.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {selectedItems.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Brak zaplanowanych pozycji.
              </p>
            ) : (
              selectedItems.map((item) => (
                <Link
                  key={`${item.kind}-${item.id}`}
                  href={item.href}
                  className="block space-y-1 rounded-lg border border-slate-200 p-3 hover:bg-slate-50"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant={item.kind === "LEAD" ? "info" : "default"}>
                      {item.kind === "LEAD" ? "Impreza" : "Zadanie"}
                    </Badge>
                    {item.isExclusiveBuyout && (
                      <Badge variant="danger">Wyłączność</Badge>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                  <p className="text-xs text-slate-500">{item.subtitle}</p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
