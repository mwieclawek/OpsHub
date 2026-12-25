"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  CalendarClock,
  CalendarPlus,
  Check,
  Clock,
  Skull,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import {
  daysSince,
  formatDatePL,
  formatDateTimePL,
  isOverdue,
} from "@/lib/utils";
import type {
  LeadSummaryDTO,
  ReservationDTO,
  TaskDTO,
  WorkspaceConfigDTO,
} from "@/lib/types";

interface RadarViewProps {
  config: WorkspaceConfigDTO;
  currentUserName: string;
  pendingReservations: ReservationDTO[];
  attentionLeads: LeadSummaryDTO[];
  myDueTasks: TaskDTO[];
  zombieTasks: TaskDTO[];
}

export function RadarView({
  config,
  currentUserName,
  pendingReservations,
  attentionLeads,
  myDueTasks,
  zombieTasks,
}: RadarViewProps) {
  const router = useRouter();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [addResOpen, setAddResOpen] = React.useState(false);
  const [guestName, setGuestName] = React.useState("");
  const [guestPhone, setGuestPhone] = React.useState("");
  const [resDate, setResDate] = React.useState("");
  const [resCount, setResCount] = React.useState("2");
  const [resNotes, setResNotes] = React.useState("");
  const [formErr, setFormErr] = React.useState<string | null>(null);

  async function updateReservation(id: string, status: "ENTERED_POS" | "CANCELLED") {
    setBusyId(id);
    try {
      await fetch(`/api/reservations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function completeTask(id: string) {
    setBusyId(id);
    try {
      await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "DONE" }),
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function verifyDeposit(leadId: string) {
    setBusyId(leadId);
    try {
      await fetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depositStatus: "VERIFIED" }),
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function runZombieAction(
    id: string,
    zombieAction: "TAKE_TODAY" | "POSTPONE_7_DAYS" | "ARCHIVE"
  ) {
    setBusyId(id);
    try {
      await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ zombieAction }),
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddReservation(e: React.FormEvent) {
    e.preventDefault();
    setFormErr(null);
    setBusyId("new-res");
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestName,
          guestPhone,
          reservationDate: new Date(resDate).toISOString(),
          guestCount: Number(resCount),
          notes: resNotes || null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Błąd zapisu rezerwacji");
      }
      setGuestName("");
      setGuestPhone("");
      setResDate("");
      setResCount("2");
      setResNotes("");
      setAddResOpen(false);
      router.refresh();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : "Wystąpił błąd");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Radar</h1>
          <p className="text-sm text-slate-500">
            Cześć, {currentUserName} — najważniejsze tematy operacyjne w {config.venueName}.
          </p>
        </div>
        <div className="flex gap-2 text-xs text-slate-500">
          <Badge variant={pendingReservations.length > 0 ? "warning" : "success"}>
            {config.posSystemName}: {pendingReservations.length}
          </Badge>
          <Badge variant={zombieTasks.length > 0 ? "danger" : "default"}>
            Zombie: {zombieTasks.length}
          </Badge>
        </div>
      </div>

      {/* 1. POS Reservation Queue */}
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarPlus className="h-4 w-4 text-slate-600" />
              Do wpisania w {config.posSystemName}
            </CardTitle>
            <CardDescription>
              Kolejka zwykłych rezerwacji stolików oczekujących na przepisanie do systemu POS.
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => setAddResOpen(true)}>
            + Dodaj
          </Button>
        </CardHeader>
        <CardContent>
          {pendingReservations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500">
              Brak rezerwacji do wpisania w {config.posSystemName}.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingReservations.map((res) => (
                <div
                  key={res.id}
                  className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{res.guestName}</span>
                      <Badge variant="info">
                        <Users className="mr-1 h-3 w-3" />
                        {res.guestCount} os.
                      </Badge>
                      <span className="text-xs font-medium text-slate-600">
                        {formatDateTimePL(res.reservationDate)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Tel: {res.guestPhone}
                      {res.notes ? ` · ${res.notes}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      size="sm"
                      variant="success"
                      disabled={busyId === res.id}
                      onClick={() => updateReservation(res.id, "ENTERED_POS")}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Wpisane ✓
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === res.id}
                      onClick={() => updateReservation(res.id, "CANCELLED")}
                      aria-label="Anuluj rezerwację"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 2. Attention required (Leads & deposits) */}
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-amber-600" />
                Wymaga uwagi
              </CardTitle>
              <CardDescription>
                Nowe leady imprezowe oraz zadatki zgłoszone przez klientów.
              </CardDescription>
            </div>
            <Link href="/leads" className="text-xs font-medium text-slate-700 hover:underline">
              Zobacz lejek →
            </Link>
          </CardHeader>
          <CardContent>
            {attentionLeads.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500">
                Brak pilnych zapytań ani zgłoszonych zadatków.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {attentionLeads.map((lead) => (
                  <div
                    key={lead.id}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <Link href={`/leads/${lead.id}`} className="min-w-0 hover:underline">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {lead.clientName} — {lead.subject}
                      </p>
                      <p className="text-xs text-slate-500">
                        {lead.eventDate ? formatDatePL(lead.eventDate) : "Brak daty"}
                        {lead.guestCount ? ` · ${lead.guestCount} os.` : ""}
                        {lead.zoneName ? ` · ${lead.zoneName}` : ""}
                      </p>
                    </Link>
                    <div className="flex shrink-0 items-center gap-2">
                      {lead.depositStatus === "REPORTED_BY_CLIENT" ? (
                        <Button
                          size="sm"
                          variant="success"
                          disabled={busyId === lead.id}
                          onClick={() => verifyDeposit(lead.id)}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Potwierdź wpłatę ✓
                        </Button>
                      ) : (
                        <Badge variant="info">Nowy lead</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* 3. My tasks due today / overdue */}
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-blue-600" />
                Moje na dziś / przeterminowane
              </CardTitle>
              <CardDescription>
                Twoje aktywne zadania z terminem do końca dzisiejszego dnia.
              </CardDescription>
            </div>
            <Link href="/board" className="text-xs font-medium text-slate-700 hover:underline">
              Tablica →
            </Link>
          </CardHeader>
          <CardContent>
            {myDueTasks.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500">
                Wszystko na dziś zrobione!
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {myDueTasks.map((task) => {
                  const overdue = isOverdue(task.dueDate);
                  return (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium text-slate-900">{task.title}</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={overdue ? "danger" : "default"}>
                            {overdue ? "Przeterminowane" : "Dziś"} ·{" "}
                            {formatDatePL(task.dueDate)}
                          </Badge>
                          <Badge variant="default">{task.category}</Badge>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === task.id}
                        onClick={() => completeTask(task.id)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Zrobione
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 4. Zombie Zone */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Skull className="h-4 w-4 text-rose-600" />
            Strefa Zombie (&ge; {config.zombieThresholdDays} dni bez aktywności)
          </CardTitle>
          <CardDescription>
            Zadania, które utknęły. Przejmij je na dziś, odłóż o 7 dni albo zarchiwizuj.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {zombieTasks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500">
              Brak zadań-zombie. Dobra robota!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {zombieTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex flex-col gap-3 py-3 md:flex-row md:items-center md:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">{task.title}</span>
                      <Badge variant="danger">
                        <Clock className="mr-1 h-3 w-3" />
                        {daysSince(task.lastActivityAt)} dni
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500">
                      Właściciel: {task.owner.name} · Kategoria: {task.category}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={busyId === task.id}
                      onClick={() => runZombieAction(task.id, "TAKE_TODAY")}
                    >
                      Biorę dziś
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === task.id}
                      onClick={() => runZombieAction(task.id, "POSTPONE_7_DAYS")}
                    >
                      +7 dni
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === task.id}
                      onClick={() => runZombieAction(task.id, "ARCHIVE")}
                    >
                      <Archive className="h-3.5 w-3.5" />
                      Archiwizuj
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add POS Reservation Dialog */}
      <Dialog
        open={addResOpen}
        onOpenChange={setAddResOpen}
        title={`Nowa rezerwacja (${config.posSystemName})`}
        description="Dodaj zwykłą rezerwację stolika do kolejki."
      >
        <form onSubmit={handleAddReservation} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Gość *</label>
              <Input
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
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
              <label className="mb-1 block text-xs font-medium text-slate-700">Osób *</label>
              <Input
                required
                type="number"
                min={1}
                value={resCount}
                onChange={(e) => setResCount(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Uwagi</label>
            <Textarea
              rows={2}
              value={resNotes}
              onChange={(e) => setResNotes(e.target.value)}
            />
          </div>
          {formErr && <p className="text-xs text-red-600">{formErr}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddResOpen(false)}>
              Anuluj
            </Button>
            <Button type="submit" disabled={busyId === "new-res"}>
              Dodaj do kolejki
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
