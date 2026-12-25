"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GitCompareArrows, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { cn, formatDatePL } from "@/lib/utils";
import type { LeadSummaryDTO, UserDTO } from "@/lib/types";

interface LeadsBoardViewProps {
  leads: LeadSummaryDTO[];
  users: Pick<UserDTO, "id" | "name" | "colorHex">[];
  isAdmin: boolean;
  gmailConnected: boolean;
}

const COLUMNS: Array<{
  key: LeadSummaryDTO["status"];
  label: string;
}> = [
  { key: "NEW", label: "Nowe" },
  { key: "CONSULTATION", label: "Konsultacje" },
  { key: "OFFER_SENT", label: "Oferta wysłana" },
  { key: "CONFIRMED", label: "Potwierdzone" },
  { key: "LOST", label: "Utracone" },
];

const DEPOSIT_META: Record<
  LeadSummaryDTO["depositStatus"],
  { label: string; variant: "default" | "warning" | "success" | "info" }
> = {
  NOT_REQUIRED: { label: "Bez zadatku", variant: "default" },
  PENDING: { label: "Oczekuje na zadatek", variant: "info" },
  REPORTED_BY_CLIENT: { label: "Zadatek zgłoszony!", variant: "warning" },
  VERIFIED: { label: "Zadatek potwierdzony", variant: "success" },
};

export function LeadsBoardView({
  leads,
  users,
  isAdmin,
  gmailConnected,
}: LeadsBoardViewProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [filterOwner, setFilterOwner] = React.useState("");
  const [mobileCol, setMobileCol] = React.useState<LeadSummaryDTO["status"]>("NEW");
  const [syncing, setSyncing] = React.useState(false);
  const [syncMsg, setSyncMsg] = React.useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (filterOwner && l.ownerId !== filterOwner) return false;
      if (
        q &&
        !l.clientName.toLowerCase().includes(q) &&
        !l.subject.toLowerCase().includes(q) &&
        !(l.clientEmail || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [leads, search, filterOwner]);

  async function handleSyncGmail() {
    setSyncMsg(null);
    setSyncing(true);
    try {
      const res = await fetch("/api/cron/sync-gmail", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd synchronizacji Gmail");
      if (data.rateLimited) {
        setSyncMsg({
          type: "err",
          text: `${data.message || "Osiągnięto limit zapytań Gemini API (429)."} Nowe leady: ${data.createdLeads ?? 0}, dopięte: ${data.appendedMessages ?? 0}, spam: ${data.skippedSpam ?? 0}.`,
        });
      } else {
        setSyncMsg({
          type: "ok",
          text: `Pobrano: ${data.fetched ?? 0}, nowe leady: ${data.createdLeads ?? 0}, dopięte odpowiedzi: ${data.appendedMessages ?? 0}, pominięty spam: ${data.skippedSpam ?? 0}, zadatki: ${data.depositsDetected ?? 0}, diff menu: ${data.menuDiffsCreated ?? 0}.`,
        });
      }
      router.refresh();
    } catch (err) {
      setSyncMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Lejek (CRM)</h1>
          <p className="text-sm text-slate-500">
            Imprezy okolicznościowe, grupy i wydarzenia B2B.
          </p>
        </div>
        {isAdmin &&
          (gmailConnected ? (
            <Button
              size="sm"
              variant="outline"
              disabled={syncing}
              onClick={handleSyncGmail}
              title="Pobierz nowe maile ze skrzynki lokalu"
            >
              <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
              {syncing ? "Synchronizacja..." : "Synchronizuj Gmail"}
            </Button>
          ) : (
            <Link
              href="/settings?tab=integrations"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Podłącz Gmail (Ustawienia)
            </Link>
          ))}
      </div>

      {syncMsg && (
        <div
          className={cn(
            "rounded-lg border p-3 text-xs font-medium",
            syncMsg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          )}
        >
          {syncMsg.text}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:max-w-xl">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <Input
            className="pl-9"
            placeholder="Szukaj klienta, tematu, maila..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={filterOwner} onChange={(e) => setFilterOwner(e.target.value)}>
          <option value="">Wszyscy opiekunowie</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Select>
      </div>

      {/* Mobile column tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
        {COLUMNS.map((col) => {
          const count = filtered.filter((l) => l.status === col.key).length;
          return (
            <button
              key={col.key}
              type="button"
              onClick={() => setMobileCol(col.key)}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium",
                mobileCol === col.key
                  ? "bg-[var(--accent-brand)] text-white"
                  : "border border-slate-200 bg-white text-slate-600"
              )}
            >
              {col.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Columns */}
      <div className="grid gap-4 lg:grid-cols-5">
        {COLUMNS.map((col) => {
          const items = filtered.filter((l) => l.status === col.key);
          return (
            <div
              key={col.key}
              className={cn(
                "flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-100/70 p-2.5",
                mobileCol !== col.key && "hidden lg:flex"
              )}
            >
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  {col.label}
                </h2>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 shadow-sm">
                  {items.length}
                </span>
              </div>

              <div className="space-y-2">
                {items.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">Brak</p>
                ) : (
                  items.map((lead) => {
                    const depMeta = DEPOSIT_META[lead.depositStatus];
                    return (
                      <Link
                        key={lead.id}
                        href={`/leads/${lead.id}`}
                        className="block space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition-shadow hover:border-slate-300 hover:shadow"
                      >
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold leading-snug text-slate-900">
                            {lead.clientName}
                          </p>
                          <p className="line-clamp-2 text-xs text-slate-600">
                            {lead.subject}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {lead.isExclusiveBuyout && (
                            <Badge variant="danger">Wyłączność</Badge>
                          )}
                          {lead.depositStatus !== "NOT_REQUIRED" && (
                            <Badge variant={depMeta.variant}>{depMeta.label}</Badge>
                          )}
                          {lead.hasPendingMenuDiff && (
                            <Badge variant="warning" className="gap-1">
                              <GitCompareArrows className="h-3 w-3" />
                              Diff menu
                            </Badge>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                          <span className="truncate">
                            {lead.eventDate ? formatDatePL(lead.eventDate) : "Brak daty"}
                            {lead.guestCount ? ` · ${lead.guestCount} os.` : ""}
                            {lead.zoneName ? ` · ${lead.zoneName}` : ""}
                          </span>
                          <span
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
                            style={{ backgroundColor: lead.ownerColorHex }}
                            title={lead.ownerName}
                          >
                            {lead.ownerName.slice(0, 2).toUpperCase()}
                          </span>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
