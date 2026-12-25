"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  Check,
  Copy,
  ExternalLink,
  GitCompareArrows,
  Lock,
  Mail,
  Plus,
  Printer,
  Send,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn, formatDateTimePL, toDateInputValue } from "@/lib/utils";
import type {
  EventMenu,
  ExtraCharge,
  LeadDetailDTO,
  UserDTO,
  WorkspaceConfigDTO,
  ZoneDTO,
} from "@/lib/types";

interface LeadDetailViewProps {
  initialLead: LeadDetailDTO;
  config: WorkspaceConfigDTO;
  users: Pick<UserDTO, "id" | "name" | "colorHex" | "roleLabel">[];
  zones: ZoneDTO[];
  gmailConnected: boolean;
  emailSendingAllowed: boolean;
}

type MainTab = "overview" | "menu";

const STATUS_OPTIONS: Array<{ key: LeadDetailDTO["status"]; label: string }> = [
  { key: "NEW", label: "Nowe" },
  { key: "CONSULTATION", label: "Konsultacje" },
  { key: "OFFER_SENT", label: "Oferta wysłana" },
  { key: "CONFIRMED", label: "Potwierdzone" },
  { key: "LOST", label: "Utracone" },
  { key: "ARCHIVED", label: "Zarchiwizowane" },
];

const DEPOSIT_OPTIONS: Array<{ key: LeadDetailDTO["depositStatus"]; label: string }> = [
  { key: "NOT_REQUIRED", label: "Nie wymagany" },
  { key: "PENDING", label: "Oczekuje na wpłatę" },
  { key: "REPORTED_BY_CLIENT", label: "Zgłoszony przez klienta" },
  { key: "VERIFIED", label: "Potwierdzony (zaksięgowany)" },
];

const EMPTY_MENU: EventMenu = {
  sections: [],
  dietaryBreakdown: [],
  beveragesAndAlcoholNotes: "",
  roomSetupNotes: "",
  missingOrDiscrepancies: [],
};

export function LeadDetailView({
  initialLead,
  config,
  users,
  zones,
  gmailConnected,
  emailSendingAllowed,
}: LeadDetailViewProps) {
  const router = useRouter();
  const [lead, setLead] = React.useState<LeadDetailDTO>(initialLead);
  const [tab, setTab] = React.useState<MainTab>("overview");
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Event params state
  const [status, setStatus] = React.useState<LeadDetailDTO["status"]>(lead.status);
  const [ownerId, setOwnerId] = React.useState(lead.ownerId);
  const [ballInCourtUserId, setBallInCourtUserId] = React.useState(
    lead.ballInCourtUserId || ""
  );
  const [eventDate, setEventDate] = React.useState(toDateInputValue(lead.eventDate));
  const [eventTimeSlot, setEventTimeSlot] = React.useState(lead.eventTimeSlot || "");
  const [durationLabel, setDurationLabel] = React.useState(lead.durationLabel || "");
  const [guestCount, setGuestCount] = React.useState(
    lead.guestCount != null ? String(lead.guestCount) : ""
  );
  const [zoneId, setZoneId] = React.useState(lead.zoneId || "");
  const [isExclusiveBuyout, setIsExclusiveBuyout] = React.useState(lead.isExclusiveBuyout);
  const [manualExclusiveOverride, setManualExclusiveOverride] = React.useState(false);
  const [eventType, setEventType] = React.useState(lead.eventType || "");
  const [dietaryNotes, setDietaryNotes] = React.useState(lead.dietaryNotes || "");
  const [offerTemplateSlug, setOfferTemplateSlug] = React.useState(
    lead.offerTemplateSlug || ""
  );
  const [agreedPrice, setAgreedPrice] = React.useState(
    lead.agreedPricePerPerson != null ? String(lead.agreedPricePerPerson) : ""
  );
  const [extraCharges, setExtraCharges] = React.useState<ExtraCharge[]>(
    lead.extraChargesJson || []
  );

  // Deposit state
  const [depositStatus, setDepositStatus] = React.useState<LeadDetailDTO["depositStatus"]>(
    lead.depositStatus
  );
  const [depositAmount, setDepositAmount] = React.useState(
    lead.depositAmount != null ? String(lead.depositAmount) : ""
  );
  const [depositDueDate, setDepositDueDate] = React.useState(
    toDateInputValue(lead.depositDueDate)
  );
  const [depositProofNote, setDepositProofNote] = React.useState(
    lead.depositProofNote || ""
  );

  // Internal note
  const [noteInput, setNoteInput] = React.useState("");

  // Client reply
  const [replyText, setReplyText] = React.useState(lead.aiDraftReply || "");
  const [markOfferSent, setMarkOfferSent] = React.useState(false);
  const [copiedDraft, setCopiedDraft] = React.useState(false);

  // Menu editor
  const [menu, setMenu] = React.useState<EventMenu>(lead.eventMenuJson || EMPTY_MENU);
  const [clientMenuLinkMode, setClientMenuLinkMode] = React.useState<
    "FORM" | "READ_ONLY_CONFIRM"
  >(lead.clientMenuLinkMode);
  const [copiedLink, setCopiedLink] = React.useState(false);

  function syncFromServer(updated: LeadDetailDTO) {
    setLead(updated);
    setStatus(updated.status);
    setOwnerId(updated.ownerId);
    setBallInCourtUserId(updated.ballInCourtUserId || "");
    setEventDate(toDateInputValue(updated.eventDate));
    setEventTimeSlot(updated.eventTimeSlot || "");
    setDurationLabel(updated.durationLabel || "");
    setGuestCount(updated.guestCount != null ? String(updated.guestCount) : "");
    setZoneId(updated.zoneId || "");
    setIsExclusiveBuyout(updated.isExclusiveBuyout);
    setManualExclusiveOverride(false);
    setEventType(updated.eventType || "");
    setDietaryNotes(updated.dietaryNotes || "");
    setOfferTemplateSlug(updated.offerTemplateSlug || "");
    setAgreedPrice(
      updated.agreedPricePerPerson != null ? String(updated.agreedPricePerPerson) : ""
    );
    setExtraCharges(updated.extraChargesJson || []);
    setDepositStatus(updated.depositStatus);
    setDepositAmount(updated.depositAmount != null ? String(updated.depositAmount) : "");
    setDepositDueDate(toDateInputValue(updated.depositDueDate));
    setDepositProofNote(updated.depositProofNote || "");
    setMenu(updated.eventMenuJson || EMPTY_MENU);
    setClientMenuLinkMode(updated.clientMenuLinkMode);
    if (updated.aiDraftReply != null) {
      setReplyText(updated.aiDraftReply);
    }
  }

  async function patchLead(payload: Record<string, unknown>, okMessage?: string) {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd zapisu leada");
      syncFromServer(data);
      if (okMessage) setFeedback({ type: "ok", text: okMessage });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  function recalcExclusivePreview(nextZoneId: string, nextGuestStr: string) {
    setManualExclusiveOverride(false);
    const z = zones.find((item) => item.id === nextZoneId);
    const g = Number(nextGuestStr);
    if (z && z.exclusiveBuyoutThreshold != null && Number.isFinite(g) && g > 0) {
      setIsExclusiveBuyout(g >= z.exclusiveBuyoutThreshold);
    } else {
      setIsExclusiveBuyout(false);
    }
  }

  async function handleSaveInternalParams(e: React.FormEvent) {
    e.preventDefault();
    await patchLead(
      {
        status,
        ownerId,
        ballInCourtUserId: ballInCourtUserId || null,
        eventDate: eventDate ? new Date(`${eventDate}T12:00:00`).toISOString() : null,
        eventTimeSlot: eventTimeSlot || null,
        durationLabel: durationLabel || null,
        guestCount: guestCount ? Number(guestCount) : null,
        zoneId: zoneId || null,
        isExclusiveBuyout,
        manualExclusiveOverride,
        eventType: eventType || null,
        dietaryNotes: dietaryNotes || null,
        offerTemplateSlug: offerTemplateSlug || null,
        agreedPricePerPerson: agreedPrice ? Number(agreedPrice) : null,
        extraChargesJson: extraCharges,
      },
      "Zapisano parametry i przeliczono kalkulator."
    );
  }

  async function handleSaveDeposit() {
    await patchLead(
      {
        depositStatus,
        depositAmount: depositAmount ? Number(depositAmount) : null,
        depositDueDate: depositDueDate
          ? new Date(`${depositDueDate}T12:00:00`).toISOString()
          : null,
        depositProofNote: depositProofNote || null,
      },
      "Zapisano dane zadatku."
    );
  }

  async function handleRecalculate(regenerateDraft: boolean) {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/recalculate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateDraft }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd przeliczenia");
      syncFromServer(data);
      setFeedback({
        type: "ok",
        text: regenerateDraft
          ? "Przeliczono kalkulator i wygenerowano nowy szkic AI."
          : "Przeliczono kalkulator opłacalności.",
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddNote() {
    if (!noteInput.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: noteInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd zapisu notatki");
      setLead((prev) => ({
        ...prev,
        internalNotes: [data, ...prev.internalNotes],
      }));
      setNoteInput("");
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Błąd notatki.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSendReply() {
    if (!replyText.trim()) return;
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bodyText: replyText.trim(), markOfferSent }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd wysyłki maila");
      setLead((prev) => ({
        ...prev,
        messages: [...prev.messages, data.message],
        ...(markOfferSent ? { status: "OFFER_SENT" } : {}),
      }));
      if (markOfferSent) setStatus("OFFER_SENT");
      setFeedback({ type: "ok", text: "Wiadomość została wysłana z Gmaila." });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd wysyłki.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleMenuAction(action: "PARSE_AI" | "APPROVE_DIFF" | "REJECT_DIFF") {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/leads/${lead.id}/menu`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd operacji na menu");
      syncFromServer(data);
      setFeedback({
        type: "ok",
        text:
          action === "APPROVE_DIFF"
            ? "Zatwierdzono zmiany w menu."
            : action === "REJECT_DIFF"
              ? "Odrzucono proponowane zmiany menu."
              : "Przeanalizowano menu z wątku.",
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  function copyClientMenuUrl() {
    const url = `${window.location.origin}/wybor-menu/${lead.clientMenuToken}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  const econ = lead.economicsJson;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/leads"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Powrót do Lejka
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {lead.clientName}
            </h1>
            {lead.isExclusiveBuyout && <Badge variant="danger">IMPREZA ZAMKNIĘTA</Badge>}
            {lead.pendingMenuDiffJson && (
              <Badge variant="warning" className="gap-1">
                <GitCompareArrows className="h-3 w-3" />
                Diff menu czeka
              </Badge>
            )}
          </div>
          <p className="text-sm text-slate-500">
            {lead.subject}
            {lead.clientEmail ? ` · ${lead.clientEmail}` : ""}
            {lead.clientPhone ? ` · ${lead.clientPhone}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/leads/${lead.id}/print-beo`}
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Kwit BEO (A4)
          </Link>
          <Link
            href={`/leads/${lead.id}/print-guest-menu`}
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Menu na stół (A4)
          </Link>
        </div>
      </div>

      {feedback && (
        <div
          className={cn(
            "rounded-lg border p-3 text-xs font-medium",
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          )}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={cn(
            "rounded-lg px-4 py-2 text-sm font-medium",
            tab === "overview"
              ? "bg-[var(--accent-brand)] text-white"
              : "border border-slate-200 bg-white text-slate-700"
          )}
        >
          Strefa Wewnętrzna &amp; Klienta
        </button>
        <button
          type="button"
          onClick={() => setTab("menu")}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium",
            tab === "menu"
              ? "bg-[var(--accent-brand)] text-white"
              : "border border-slate-200 bg-white text-slate-700"
          )}
        >
          <UtensilsCrossed className="h-4 w-4" />
          Menu i Realizacja
          {lead.pendingMenuDiffJson && (
            <span className="h-2 w-2 rounded-full bg-amber-400" />
          )}
        </button>
      </div>

      {tab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* LEFT: INTERNAL ZONE */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
              <Lock className="h-3.5 w-3.5" />
              STREFA WEWNĘTRZNA — widoczna wyłącznie dla zespołu (nigdy nie wysyłana do
              klienta)
            </div>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Parametry wydarzenia i własność</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveInternalParams} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Status
                      </label>
                      <Select
                        value={status}
                        onChange={(e) =>
                          setStatus(e.target.value as LeadDetailDTO["status"])
                        }
                      >
                        {STATUS_OPTIONS.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Opiekun
                      </label>
                      <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Przekaż piłkę (konsultacja wewnętrzna)
                    </label>
                    <Select
                      value={ballInCourtUserId}
                      onChange={(e) => setBallInCourtUserId(e.target.value)}
                    >
                      <option value="">Brak</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.roleLabel})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Data
                      </label>
                      <Input
                        type="date"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Godziny
                      </label>
                      <Input
                        placeholder="np. 18:00"
                        value={eventTimeSlot}
                        onChange={(e) => setEventTimeSlot(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Osób
                      </label>
                      <Input
                        type="number"
                        min={1}
                        value={guestCount}
                        onChange={(e) => {
                          setGuestCount(e.target.value);
                          recalcExclusivePreview(zoneId, e.target.value);
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Strefa
                      </label>
                      <Select
                        value={zoneId}
                        onChange={(e) => {
                          setZoneId(e.target.value);
                          recalcExclusivePreview(e.target.value, guestCount);
                        }}
                      >
                        <option value="">Nie wybrano</option>
                        {zones.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.name} (max {z.maxCapacity}
                            {z.isActive ? "" : ", wył."})
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Pakiet ofertowy
                      </label>
                      <Select
                        value={offerTemplateSlug}
                        onChange={(e) => setOfferTemplateSlug(e.target.value)}
                      >
                        <option value="">Brak</option>
                        {config.cachedCatalogJson.packages.map((p) => (
                          <option key={p.slug} value={p.slug}>
                            {p.name} ({p.pricePerPerson} {config.currency})
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Czas trwania / typ
                      </label>
                      <Input
                        placeholder="np. 4h / urodziny"
                        value={durationLabel}
                        onChange={(e) => setDurationLabel(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Ustalona cena / os. ({config.currency})
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        value={agreedPrice}
                        onChange={(e) => setAgreedPrice(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Diety / alergeny (podsumowanie)
                    </label>
                    <Textarea
                      rows={2}
                      value={dietaryNotes}
                      onChange={(e) => setDietaryNotes(e.target.value)}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="space-y-0.5">
                      <span className="block text-xs font-medium text-slate-700">
                        Impreza zamknięta (wyłączność strefy)
                      </span>
                      {(() => {
                        const selectedZone = zones.find((z) => z.id === zoneId);
                        if (selectedZone?.exclusiveBuyoutThreshold != null) {
                          return (
                            <span className="block text-[11px] text-slate-500">
                              Auto od {selectedZone.exclusiveBuyoutThreshold} os.
                              {manualExclusiveOverride ? " (zmieniono ręcznie)" : ""}
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </div>
                    <Switch
                      checked={isExclusiveBuyout}
                      onCheckedChange={(checked) => {
                        setManualExclusiveOverride(true);
                        setIsExclusiveBuyout(checked);
                      }}
                      label="Impreza zamknięta"
                    />
                  </div>

                  <Button type="submit" size="sm" disabled={busy}>
                    Zapisz i przelicz kalkulator
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Deterministic Calculator */}
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Calculator className="h-4 w-4 text-slate-600" />
                    Kalkulator opłacalności (TypeScript)
                  </CardTitle>
                  <CardDescription>
                    Deterministyczne wyliczenia z <code>WorkspaceConfig</code> i{" "}
                    <code>Zone</code> (poza LLM).
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleRecalculate(false)}
                >
                  Przelicz
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {!econ ? (
                  <p className="text-slate-500">Kliknij „Przelicz”, aby obliczyć opłacalność.</p>
                ) : (
                  <>
                    {(econ.sameZoneCollision || econ.concurrentEventWarning || econ.capacityExceeded) && (
                      <div className="space-y-1.5">
                        {econ.sameZoneCollision && (
                          <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>
                              <strong>Kolizja w tej samej strefie:</strong>{" "}
                              {econ.conflictingLeads.map((c) => c.clientName).join(", ")}
                            </span>
                          </div>
                        )}
                        {econ.concurrentEventWarning && (
                          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>
                              Równoległe wydarzenie w innej strefie (nie blokuje terminu).
                              Łącznie gości: <strong>{econ.totalConcurrentGuests}</strong>.
                            </span>
                          </div>
                        )}
                        {econ.capacityExceeded && (
                          <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800">
                            Przekroczona maksymalna pojemność strefy ({econ.zoneMaxCapacity} os.).
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center">
                      <div>
                        <p className="text-[10px] text-slate-500">Prime-time</p>
                        <p className="font-semibold">{econ.isPrimeTime ? "TAK" : "NIE"}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Koszt walk-in</p>
                        <p className="font-semibold">
                          {econ.walkInOpportunityCost} {econ.currency}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Food cost / VAT</p>
                        <p className="font-semibold">
                          {econ.foodCostPercent}% / {econ.vatRate}%
                        </p>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                      {econ.packages.map((pkg) => (
                        <div
                          key={pkg.slug}
                          className="flex flex-wrap items-center justify-between gap-2 p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {pkg.name} ({pkg.pricePerPerson} {econ.currency}/os.)
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Brutto: {pkg.grossRevenue} · Zysk po FC:{" "}
                              {pkg.estimatedGrossProfit} · Po walk-in:{" "}
                              {pkg.netProfitAfterOpportunityCost} {econ.currency} · Zadatek:{" "}
                              {pkg.recommendedDeposit}
                            </p>
                          </div>
                          <Badge
                            variant={
                              pkg.verdict === "PROFITABLE"
                                ? "success"
                                : pkg.verdict === "MARGINAL"
                                  ? "warning"
                                  : "danger"
                            }
                          >
                            {pkg.verdict}
                          </Badge>
                        </div>
                      ))}
                    </div>

                    {econ.notes.length > 0 && (
                      <ul className="list-disc space-y-1 pl-4 text-[11px] text-slate-500">
                        {econ.notes.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            {/* 4-state Deposit & Extra Charges */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Zadatek (4-stanowy obieg) i dopłaty</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Status zadatku
                    </label>
                    <Select
                      value={depositStatus}
                      onChange={(e) =>
                        setDepositStatus(e.target.value as LeadDetailDTO["depositStatus"])
                      }
                    >
                      {DEPOSIT_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Kwota ({config.currency})
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      value={depositAmount}
                      onChange={(e) => setDepositAmount(e.target.value)}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Termin zadatku
                    </label>
                    <Input
                      type="date"
                      value={depositDueDate}
                      onChange={(e) => setDepositDueDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Notatka / potwierdzenie
                    </label>
                    <Input
                      value={depositProofNote}
                      onChange={(e) => setDepositProofNote(e.target.value)}
                    />
                  </div>
                </div>
                {lead.depositVerifiedByName && lead.depositVerifiedAt && (
                  <p className="text-xs text-emerald-700">
                    Potwierdził(a): {lead.depositVerifiedByName} ·{" "}
                    {formatDateTimePL(lead.depositVerifiedAt)}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={handleSaveDeposit} disabled={busy}>
                    Zapisz zadatek
                  </Button>
                  {(() => {
                    const matched =
                      econ?.packages.find((p) => p.slug === offerTemplateSlug) ||
                      econ?.packages[0];
                    if (!matched) return null;
                    return (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setDepositAmount(String(matched.recommendedDeposit))}
                      >
                        Użyj sugerowanego ({matched.recommendedDeposit} {config.currency})
                      </Button>
                    );
                  })()}
                  {depositStatus === "REPORTED_BY_CLIENT" && (
                    <Button
                      size="sm"
                      variant="success"
                      disabled={busy}
                      onClick={() =>
                        patchLead(
                          { depositStatus: "VERIFIED" },
                          "Zadatek został potwierdzony."
                        )
                      }
                    >
                      <Check className="h-3.5 w-3.5" />
                      Potwierdź wpłatę ✓
                    </Button>
                  )}
                </div>

                {/* Extra charges */}
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-slate-700">
                      Dodatkowe opłaty (do rozliczenia BEO)
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setExtraCharges((prev) => [...prev, { label: "", amount: 0 }])
                      }
                    >
                      <Plus className="h-3 w-3" />
                      Dodaj
                    </Button>
                  </div>
                  {extraCharges.map((ec, i) => (
                    <div key={i} className="flex gap-2">
                      <Input
                        placeholder="Opis np. Tort / Korkowe"
                        value={ec.label}
                        onChange={(e) =>
                          setExtraCharges((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, label: e.target.value } : x
                            )
                          )
                        }
                      />
                      <Input
                        type="number"
                        step="0.01"
                        className="w-28"
                        value={ec.amount}
                        onChange={(e) =>
                          setExtraCharges((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, amount: Number(e.target.value) } : x
                            )
                          )
                        }
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-red-600"
                        onClick={() =>
                          setExtraCharges((prev) => prev.filter((_, idx) => idx !== i))
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Internal Notes */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Lock className="h-4 w-4 text-amber-600" />
                  Notatki wewnętrzne (InternalNote)
                </CardTitle>
                <CardDescription>
                  Nigdy nie trafiają do odpowiedzi mailowej ani na wydruk dla gości.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <Input
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Dodaj wewnętrzną notatkę..."
                  />
                  <Button variant="outline" onClick={handleAddNote} disabled={busy}>
                    Dodaj
                  </Button>
                </div>
                <div className="space-y-2">
                  {lead.internalNotes.length === 0 ? (
                    <p className="text-xs text-slate-400">Brak notatek wewnętrznych.</p>
                  ) : (
                    lead.internalNotes.map((note) => (
                      <div
                        key={note.id}
                        className="rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 text-xs"
                      >
                        <div className="mb-1 flex justify-between text-slate-500">
                          <span className="font-semibold text-slate-800">
                            {note.author.name}
                          </span>
                          <span>{formatDateTimePL(note.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-slate-800">{note.content}</p>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* RIGHT: CLIENT ZONE */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900">
              <Mail className="h-3.5 w-3.5" />
              STREFA KLIENTA — korespondencja i szkic odpowiedzi (bez notatek wewnętrznych)
            </div>

            {lead.aiSummary && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Sparkles className="h-4 w-4 text-slate-600" />
                    Podsumowanie AI
                    {lead.aiConfidence != null && (
                      <Badge variant="default">
                        Pewność: {Math.round(lead.aiConfidence * 100)}%
                      </Badge>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-slate-700">{lead.aiSummary}</p>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Wątek korespondencji</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {lead.messages.length === 0 ? (
                  <p className="text-xs text-slate-500">Brak wiadomości w wątku.</p>
                ) : (
                  lead.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={cn(
                        "rounded-lg border p-3 text-xs",
                        msg.direction === "INBOUND"
                          ? "border-slate-200 bg-slate-50"
                          : "border-blue-200 bg-blue-50/50"
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-slate-500">
                        <span className="font-semibold text-slate-800">
                          {msg.direction === "INBOUND" ? "Klient" : "Wysłano"}: {msg.sender}
                        </span>
                        <span>{formatDateTimePL(msg.sentAt)}</span>
                      </div>
                      <p className="whitespace-pre-wrap text-slate-800">{msg.bodyText}</p>
                      {msg.hasAttachments && (
                        <Badge variant="default" className="mt-2">
                          Załącznik
                        </Badge>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-sm">Szkic odpowiedzi AI &amp; wysyłka</CardTitle>
                  <CardDescription>
                    Model szkiców: <code>{config.aiModelDraft}</code>
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleRecalculate(true)}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Wygeneruj szkic AI
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {!emailSendingAllowed && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <Badge variant="warning">Tryb tylko do odczytu</Badge>
                    <span>
                      Wysyłanie z aplikacji zablokowane — skopiuj szkic i wyślij odpowiedź
                      bezpośrednio w Gmailu.
                    </span>
                  </div>
                )}
                <Textarea
                  rows={8}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Wpisz odpowiedź lub wygeneruj szkic AI..."
                />
                {emailSendingAllowed && (
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={markOfferSent}
                      onChange={(e) => setMarkOfferSent(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                    Oznacz leada jako „Oferta wysłana” po wysłaniu
                  </label>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={emailSendingAllowed ? "outline" : "default"}
                      disabled={!replyText.trim()}
                      onClick={() => {
                        navigator.clipboard.writeText(replyText).catch(() => {});
                        setCopiedDraft(true);
                        setTimeout(() => setCopiedDraft(false), 2000);
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedDraft ? "Skopiowano!" : "Kopiuj szkic"}
                    </Button>
                    {lead.gmailThreadId && (
                      <a
                        href={`https://mail.google.com/mail/u/0/#all/${lead.gmailThreadId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Otwórz w Gmailu
                      </a>
                    )}
                  </div>
                  {emailSendingAllowed && (
                    <Button
                      size="sm"
                      disabled={busy || !gmailConnected || !lead.clientEmail || !replyText.trim()}
                      onClick={handleSendReply}
                    >
                      <Send className="h-3.5 w-3.5" />
                      Wyślij z Gmaila
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: MENU & REALIZATION */}
      {tab === "menu" && (
        <div className="space-y-4">
          {lead.pendingMenuDiffJson && (
            <Card className="border-amber-300 bg-amber-50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm text-amber-900">
                  <GitCompareArrows className="h-4 w-4" />
                  Wykryto zmiany w menu — wymagają ręcznego zatwierdzenia
                </CardTitle>
                <CardDescription className="text-amber-800">
                  Źródło: {lead.pendingMenuDiffJson.sourceLabel} ·{" "}
                  {formatDateTimePL(lead.pendingMenuDiffJson.detectedAt)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-amber-900">{lead.pendingMenuDiffJson.summary}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="success"
                    disabled={busy}
                    onClick={() => handleMenuAction("APPROVE_DIFF")}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Zatwierdź diff
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => handleMenuAction("REJECT_DIFF")}
                  >
                    Odrzuć zmiany
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Client link panel */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Link dla klienta (/wybor-menu/[token])</CardTitle>
              <CardDescription>
                Udostępnij klientowi bezpieczny widok bez cen wewnętrznych i notatek zespołu.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3">
              <Select
                className="w-56"
                value={clientMenuLinkMode}
                onChange={(e) => {
                  const mode = e.target.value as "FORM" | "READ_ONLY_CONFIRM";
                  setClientMenuLinkMode(mode);
                  patchLead({ clientMenuLinkMode: mode }, "Zmieniono tryb linku klienta.");
                }}
              >
                <option value="FORM">Tryb: Formularz wyboru</option>
                <option value="READ_ONLY_CONFIRM">Tryb: Tylko potwierdzenie</option>
              </Select>
              <Button size="sm" variant="outline" onClick={copyClientMenuUrl}>
                <Copy className="h-3.5 w-3.5" />
                {copiedLink ? "Skopiowano!" : "Kopiuj link"}
              </Button>
              <Link
                href={`/wybor-menu/${lead.clientMenuToken}`}
                target="_blank"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Podgląd
              </Link>
              {lead.clientMenuSubmittedAt && (
                <Badge variant="success">
                  Przesłano: {formatDateTimePL(lead.clientMenuSubmittedAt)}
                </Badge>
              )}
            </CardContent>
          </Card>

          {/* Hybrid Menu Editor */}
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="text-sm">Edytor Menu i Realizacji</CardTitle>
                <CardDescription>
                  Sekcje, sposób serwowania, pozycje customowe (akceptacja kuchni) i diety.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleMenuAction("PARSE_AI")}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Parsuj z wątku (AI)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setMenu((prev) => ({
                      ...prev,
                      sections: [
                        ...prev.sections,
                        {
                          title: "Nowa sekcja",
                          servingStyle: "Patery na stół",
                          plannedServeTime: "",
                          items: [],
                        },
                      ],
                    }))
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Dodaj sekcję
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    patchLead({ eventMenuJson: menu }, "Zapisano menu imprezy.")
                  }
                >
                  Zapisz menu
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {menu.sections.map((section, sIdx) => (
                <div
                  key={sIdx}
                  className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
                >
                  <div className="grid gap-2 sm:grid-cols-4">
                    <Input
                      placeholder="Nazwa sekcji"
                      value={section.title}
                      onChange={(e) =>
                        setMenu((prev) => ({
                          ...prev,
                          sections: prev.sections.map((s, i) =>
                            i === sIdx ? { ...s, title: e.target.value } : s
                          ),
                        }))
                      }
                    />
                    <Input
                      placeholder="Sposób serwowania"
                      value={section.servingStyle}
                      onChange={(e) =>
                        setMenu((prev) => ({
                          ...prev,
                          sections: prev.sections.map((s, i) =>
                            i === sIdx ? { ...s, servingStyle: e.target.value } : s
                          ),
                        }))
                      }
                    />
                    <Input
                      placeholder="Godzina podania"
                      value={section.plannedServeTime}
                      onChange={(e) =>
                        setMenu((prev) => ({
                          ...prev,
                          sections: prev.sections.map((s, i) =>
                            i === sIdx ? { ...s, plannedServeTime: e.target.value } : s
                          ),
                        }))
                      }
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setMenu((prev) => ({
                            ...prev,
                            sections: prev.sections.map((s, i) =>
                              i === sIdx
                                ? {
                                    ...s,
                                    items: [
                                      ...s.items,
                                      {
                                        name: "",
                                        quantityNote: "",
                                        isCustom: false,
                                        requiresKitchenApproval: false,
                                        kitchenNote: "",
                                      },
                                    ],
                                  }
                                : s
                            ),
                          }))
                        }
                      >
                        + Danie
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-red-600"
                        onClick={() =>
                          setMenu((prev) => ({
                            ...prev,
                            sections: prev.sections.filter((_, i) => i !== sIdx),
                          }))
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {section.items.map((item, iIdx) => (
                      <div
                        key={iIdx}
                        className="grid gap-2 rounded-md border border-slate-200 bg-white p-2 sm:grid-cols-12 sm:items-center"
                      >
                        <Input
                          className="sm:col-span-4"
                          placeholder="Nazwa dania"
                          value={item.name}
                          onChange={(e) =>
                            setMenu((prev) => ({
                              ...prev,
                              sections: prev.sections.map((s, i) =>
                                i === sIdx
                                  ? {
                                      ...s,
                                      items: s.items.map((it, j) =>
                                        j === iIdx ? { ...it, name: e.target.value } : it
                                      ),
                                    }
                                  : s
                              ),
                            }))
                          }
                        />
                        <Input
                          className="sm:col-span-3"
                          placeholder="Uwagi ilościowe / notatka kuchni"
                          value={item.kitchenNote || item.quantityNote}
                          onChange={(e) =>
                            setMenu((prev) => ({
                              ...prev,
                              sections: prev.sections.map((s, i) =>
                                i === sIdx
                                  ? {
                                      ...s,
                                      items: s.items.map((it, j) =>
                                        j === iIdx
                                          ? { ...it, kitchenNote: e.target.value }
                                          : it
                                      ),
                                    }
                                  : s
                              ),
                            }))
                          }
                        />
                        <label className="flex items-center gap-1.5 text-[11px] sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={Boolean(item.isCustom)}
                            onChange={() =>
                              setMenu((prev) => ({
                                ...prev,
                                sections: prev.sections.map((s, i) =>
                                  i === sIdx
                                    ? {
                                        ...s,
                                        items: s.items.map((it, j) =>
                                          j === iIdx
                                            ? {
                                                ...it,
                                                isCustom: !it.isCustom,
                                                requiresKitchenApproval: !it.isCustom,
                                              }
                                            : it
                                        ),
                                      }
                                    : s
                                ),
                              }))
                            }
                          />
                          Custom
                        </label>
                        <label className="flex items-center gap-1.5 text-[11px] sm:col-span-2">
                          <input
                            type="checkbox"
                            checked={Boolean(item.requiresKitchenApproval)}
                            onChange={() =>
                              setMenu((prev) => ({
                                ...prev,
                                sections: prev.sections.map((s, i) =>
                                  i === sIdx
                                    ? {
                                        ...s,
                                        items: s.items.map((it, j) =>
                                          j === iIdx
                                            ? {
                                                ...it,
                                                requiresKitchenApproval:
                                                  !it.requiresKitchenApproval,
                                              }
                                            : it
                                        ),
                                      }
                                    : s
                                ),
                              }))
                            }
                          />
                          Akceptacja kuchni
                        </label>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-red-600 sm:col-span-1"
                          onClick={() =>
                            setMenu((prev) => ({
                              ...prev,
                              sections: prev.sections.map((s, i) =>
                                i === sIdx
                                  ? { ...s, items: s.items.filter((_, j) => j !== iIdx) }
                                  : s
                              ),
                            }))
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {/* Dietary breakdown */}
              <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700">
                    Rozbicie diet / alergenów (ramka na Kwit BEO)
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setMenu((prev) => ({
                        ...prev,
                        dietaryBreakdown: [
                          ...prev.dietaryBreakdown,
                          { label: "", count: 1, notes: "" },
                        ],
                      }))
                    }
                  >
                    + Dieta
                  </Button>
                </div>
                {menu.dietaryBreakdown.map((dItem, dIdx) => (
                  <div key={dIdx} className="flex gap-2">
                    <Input
                      placeholder="np. Bezglutenowa / Wegetariańska"
                      value={dItem.label}
                      onChange={(e) =>
                        setMenu((prev) => ({
                          ...prev,
                          dietaryBreakdown: prev.dietaryBreakdown.map((x, i) =>
                            i === dIdx ? { ...x, label: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      type="number"
                      min={0}
                      className="w-20"
                      value={dItem.count}
                      onChange={(e) =>
                        setMenu((prev) => ({
                          ...prev,
                          dietaryBreakdown: prev.dietaryBreakdown.map((x, i) =>
                            i === dIdx ? { ...x, count: Number(e.target.value) } : x
                          ),
                        }))
                      }
                    />
                    <Input
                      placeholder="Uwagi"
                      value={dItem.notes}
                      onChange={(e) =>
                        setMenu((prev) => ({
                          ...prev,
                          dietaryBreakdown: prev.dietaryBreakdown.map((x, i) =>
                            i === dIdx ? { ...x, notes: e.target.value } : x
                          ),
                        }))
                      }
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-red-600"
                      onClick={() =>
                        setMenu((prev) => ({
                          ...prev,
                          dietaryBreakdown: prev.dietaryBreakdown.filter(
                            (_, i) => i !== dIdx
                          ),
                        }))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Napoje i alkohol
                  </label>
                  <Textarea
                    rows={3}
                    value={menu.beveragesAndAlcoholNotes}
                    onChange={(e) =>
                      setMenu((prev) => ({
                        ...prev,
                        beveragesAndAlcoholNotes: e.target.value,
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Ustawienie sali / uwagi logistyczne
                  </label>
                  <Textarea
                    rows={3}
                    value={menu.roomSetupNotes}
                    onChange={(e) =>
                      setMenu((prev) => ({ ...prev, roomSetupNotes: e.target.value }))
                    }
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
