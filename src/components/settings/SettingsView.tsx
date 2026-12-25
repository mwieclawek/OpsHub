"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  Building2,
  GitBranch,
  Link2,
  Mail,
  MapPin,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Unplug,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PushNotificationManager } from "@/components/pwa/PushNotificationManager";
import { cn, formatDateTimePL } from "@/lib/utils";
import type {
  CachedCatalog,
  CronRunLogDTO,
  ProcessStep,
  ProcessTemplateDTO,
  UserDTO,
  WorkspaceConfigDTO,
  WorkspaceIntegrationDTO,
  ZoneDTO,
} from "@/lib/types";

interface SettingsViewProps {
  config: WorkspaceConfigDTO;
  users: UserDTO[];
  zones: ZoneDTO[];
  templates: ProcessTemplateDTO[];
  integrations: WorkspaceIntegrationDTO[];
  cronLogs: CronRunLogDTO[];
  googleWorkspaceOAuthConfigured: boolean;
  encryptionConfigured: boolean;
  emailSendingLockedByEnv: boolean;
  isAdmin: boolean;
  vapidPublicKey: string;
  myPushCount: number;
  initialTab?: string;
  integrationSuccess?: string;
  integrationError?: string;
}

type TabKey =
  | "workspace"
  | "catalog"
  | "users"
  | "zones"
  | "templates"
  | "integrations"
  | "system";

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}> = [
  { key: "workspace", label: "Lokal & Konfiguracja", icon: Building2 },
  { key: "catalog", label: "Katalog & Oferty", icon: UtensilsCrossed },
  { key: "users", label: "Zespół", icon: Users },
  { key: "zones", label: "Strefy", icon: MapPin },
  { key: "templates", label: "Szablony procesów", icon: GitBranch },
  { key: "integrations", label: "Integracje", icon: Link2, adminOnly: true },
  { key: "system", label: "Powiadomienia & System", icon: Bell },
];

const INTEGRATION_ERRORS: Record<string, string> = {
  missing_env:
    "Brakuje wymaganych zmiennych środowiskowych: GOOGLE_WORKSPACE_CLIENT_ID, GOOGLE_WORKSPACE_CLIENT_SECRET lub INTEGRATION_ENCRYPTION_KEY (64 znaki hex).",
  unauthorized: "Brak uprawnień administratora do podłączenia skrzynki.",
  missing_code: "Nie otrzymano kodu autoryzacyjnego z Google.",
  invalid_state: "Nieprawidłowy lub wygasły podpis stanu OAuth (state). Spróbuj ponownie.",
  token_exchange_failed: "Nie udało się wymienić kodu OAuth na tokeny Google.",
  email_lookup_failed: "Nie udało się odczytać adresu e-mail podłączonego konta Google.",
  callback_failed: "Wystąpił błąd podczas zapisywania integracji w bazie.",
};

export function SettingsView({
  config,
  users,
  zones,
  templates,
  integrations,
  cronLogs,
  googleWorkspaceOAuthConfigured,
  encryptionConfigured,
  emailSendingLockedByEnv,
  isAdmin,
  vapidPublicKey,
  myPushCount,
  initialTab,
  integrationSuccess,
  integrationError,
}: SettingsViewProps) {
  const router = useRouter();
  const allowedInitialTab: TabKey =
    initialTab === "integrations" && isAdmin
      ? "integrations"
      : initialTab === "users" ||
          initialTab === "zones" ||
          initialTab === "templates" ||
          initialTab === "system"
        ? initialTab
        : "workspace";
  const [tab, setTab] = React.useState<TabKey>(allowedInitialTab);
  const [statusMsg, setStatusMsg] = React.useState<{ type: "ok" | "err"; text: string } | null>(
    () => {
      if (integrationSuccess === "connected") {
        return {
          type: "ok",
          text: "Konto Google Workspace zostało podłączone i zaszyfrowane w bazie.",
        };
      }
      if (integrationError) {
        return {
          type: "err",
          text:
            INTEGRATION_ERRORS[integrationError] ||
            `Błąd integracji Google Workspace: ${integrationError}`,
        };
      }
      return null;
    }
  );
  const [busy, setBusy] = React.useState(false);
  const [integrationLabel, setIntegrationLabel] = React.useState("");
  const [emailSendingEnabled, setEmailSendingEnabled] = React.useState(
    config.emailSendingEnabled
  );
  const [catalog, setCatalog] = React.useState<CachedCatalog>(config.cachedCatalogJson);

  // ---- WorkspaceConfig state ----
  const [venueName, setVenueName] = React.useState(config.venueName);
  const [logoUrl, setLogoUrl] = React.useState(config.logoUrl || "");
  const [accentColorHex, setAccentColorHex] = React.useState(config.accentColorHex);
  const [currency, setCurrency] = React.useState(config.currency);
  const [defaultVatRate, setDefaultVatRate] = React.useState(String(config.defaultVatRate));
  const [timezone, setTimezone] = React.useState(config.timezone);
  const [posSystemName, setPosSystemName] = React.useState(config.posSystemName);
  const [catalogMode, setCatalogMode] = React.useState<"EXTERNAL_URL" | "INTERNAL">(
    config.catalogMode
  );
  const [externalCatalogUrl, setExternalCatalogUrl] = React.useState(
    config.externalCatalogUrl || ""
  );
  const [sharedGoogleCalendarId, setSharedGoogleCalendarId] = React.useState(
    config.sharedGoogleCalendarId || ""
  );
  const [zombieThresholdDays, setZombieThresholdDays] = React.useState(
    String(config.zombieThresholdDays)
  );
  const [followUpSilenceHours, setFollowUpSilenceHours] = React.useState(
    String(config.followUpSilenceHours)
  );
  const [qrReportSecretSlug, setQrReportSecretSlug] = React.useState(
    config.qrReportSecretSlug
  );
  const [categoriesText, setCategoriesText] = React.useState(
    config.taskCategoriesJson.join(", ")
  );
  const [foodCostPct, setFoodCostPct] = React.useState(
    String(config.profitabilityRulesJson.defaultFoodCostPercent)
  );
  const [depositMode, setDepositMode] = React.useState<"PERCENT" | "FIXED_AMOUNT">(
    config.profitabilityRulesJson.depositMode ?? "PERCENT"
  );
  const [depositPct, setDepositPct] = React.useState(
    String(config.profitabilityRulesJson.depositPercent)
  );
  const [depositFixedAmount, setDepositFixedAmount] = React.useState(
    String(config.profitabilityRulesJson.depositFixedAmount ?? 500)
  );
  const [walkInDefault, setWalkInDefault] = React.useState(
    String(config.profitabilityRulesJson.defaultWalkInRevenuePerZone)
  );
  const [holdExpiryHours, setHoldExpiryHours] = React.useState(
    String(config.profitabilityRulesJson.holdExpiryHours)
  );
  const [aiModelFast, setAiModelFast] = React.useState(config.aiModelFast);
  const [aiModelDraft, setAiModelDraft] = React.useState(config.aiModelDraft);

  // ---- User dialog state ----
  const [userDialogOpen, setUserDialogOpen] = React.useState(false);
  const [editingUserId, setEditingUserId] = React.useState<string | null>(null);
  const [uName, setUName] = React.useState("");
  const [uEmail, setUEmail] = React.useState("");
  const [uPassword, setUPassword] = React.useState("");
  const [uRole, setURole] = React.useState("");
  const [uColor, setUColor] = React.useState("#3b82f6");
  const [uAdmin, setUAdmin] = React.useState(false);
  const [uActive, setUActive] = React.useState(true);
  const [uPrompt, setUPrompt] = React.useState("");

  // ---- Zone dialog state ----
  const [zoneDialogOpen, setZoneDialogOpen] = React.useState(false);
  const [editingZoneId, setEditingZoneId] = React.useState<string | null>(null);
  const [zName, setZName] = React.useState("");
  const [zMaxCap, setZMaxCap] = React.useState("20");
  const [zBuyout, setZBuyout] = React.useState("");
  const [zSeasonal, setZSeasonal] = React.useState(false);
  const [zActive, setZActive] = React.useState(true);
  const [zWalkIn, setZWalkIn] = React.useState("");
  const [zSort, setZSort] = React.useState("0");

  // ---- ProcessTemplate dialog state ----
  const [tplDialogOpen, setTplDialogOpen] = React.useState(false);
  const [editingTplId, setEditingTplId] = React.useState<string | null>(null);
  const [tName, setTName] = React.useState("");
  const [tDesc, setTDesc] = React.useState("");
  const [tRecurrence, setTRecurrence] = React.useState("");
  const [tSteps, setTSteps] = React.useState<ProcessStep[]>([]);

  async function saveWorkspace(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    try {
      const categories = categoriesText
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);

      const res = await fetch("/api/settings/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueName,
          logoUrl: logoUrl || null,
          accentColorHex,
          currency,
          defaultVatRate: Number(defaultVatRate),
          timezone,
          posSystemName,
          catalogMode,
          externalCatalogUrl: externalCatalogUrl || null,
          sharedGoogleCalendarId: sharedGoogleCalendarId || null,
          aiModelFast,
          aiModelDraft,
          zombieThresholdDays: Number(zombieThresholdDays),
          followUpSilenceHours: Number(followUpSilenceHours),
          qrReportSecretSlug,
          taskCategoriesJson: categories.length > 0 ? categories : config.taskCategoriesJson,
          profitabilityRulesJson: {
            ...config.profitabilityRulesJson,
            defaultFoodCostPercent: Number(foodCostPct),
            depositMode,
            depositPercent: Number(depositPct),
            depositFixedAmount: Number(depositFixedAmount),
            defaultWalkInRevenuePerZone: Number(walkInDefault),
            holdExpiryHours: Number(holdExpiryHours),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd zapisu ustawień");
      setStatusMsg({ type: "ok", text: "Konfiguracja lokalu została zapisana." });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  function openNewUser() {
    setEditingUserId(null);
    setUName("");
    setUEmail("");
    setUPassword("");
    setURole("Zespół");
    setUColor("#3b82f6");
    setUAdmin(false);
    setUActive(true);
    setUPrompt("");
    setUserDialogOpen(true);
  }

  function openEditUser(u: UserDTO) {
    setEditingUserId(u.id);
    setUName(u.name);
    setUEmail(u.email);
    setUPassword("");
    setURole(u.roleLabel);
    setUColor(u.colorHex);
    setUAdmin(u.isAdmin);
    setUActive(u.isActive);
    setUPrompt(u.competenciesPrompt);
    setUserDialogOpen(true);
  }

  async function saveUser(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    try {
      const url = editingUserId
        ? `/api/settings/users/${editingUserId}`
        : "/api/settings/users";
      const res = await fetch(url, {
        method: editingUserId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: uName,
          email: uEmail,
          password: uPassword || undefined,
          roleLabel: uRole,
          colorHex: uColor,
          isAdmin: uAdmin,
          isActive: uActive,
          competenciesPrompt: uPrompt,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd zapisu użytkownika");
      setUserDialogOpen(false);
      setStatusMsg({ type: "ok", text: "Zapisano dane członka zespołu." });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  function openNewZone() {
    setEditingZoneId(null);
    setZName("");
    setZMaxCap("20");
    setZBuyout("");
    setZSeasonal(false);
    setZActive(true);
    setZWalkIn("");
    setZSort(String(zones.length));
    setZoneDialogOpen(true);
  }

  function openEditZone(z: ZoneDTO) {
    setEditingZoneId(z.id);
    setZName(z.name);
    setZMaxCap(String(z.maxCapacity));
    setZBuyout(z.exclusiveBuyoutThreshold != null ? String(z.exclusiveBuyoutThreshold) : "");
    setZSeasonal(z.isSeasonal);
    setZActive(z.isActive);
    setZWalkIn(z.walkInOpportunityCost != null ? String(z.walkInOpportunityCost) : "");
    setZSort(String(z.sortOrder));
    setZoneDialogOpen(true);
  }

  async function saveZone(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    try {
      const url = editingZoneId
        ? `/api/settings/zones/${editingZoneId}`
        : "/api/settings/zones";
      const res = await fetch(url, {
        method: editingZoneId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: zName,
          maxCapacity: Number(zMaxCap),
          exclusiveBuyoutThreshold: zBuyout ? Number(zBuyout) : null,
          isSeasonal: zSeasonal,
          isActive: zActive,
          walkInOpportunityCost: zWalkIn ? Number(zWalkIn) : null,
          sortOrder: Number(zSort || 0),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd zapisu strefy");
      setZoneDialogOpen(false);
      setStatusMsg({ type: "ok", text: "Zapisano strefę lokalu." });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function toggleZoneActive(z: ZoneDTO) {
    setBusy(true);
    try {
      const res = await fetch(`/api/settings/zones/${z.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !z.isActive }),
      });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteZone(id: string) {
    if (!window.confirm("Usunąć tę strefę?")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/settings/zones/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Nie udało się usunąć strefy");
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Błąd usuwania strefy.",
      });
    } finally {
      setBusy(false);
    }
  }

  function openNewTemplate() {
    setEditingTplId(null);
    setTName("");
    setTDesc("");
    setTRecurrence("");
    setTSteps([
      {
        title: "",
        description: "",
        offsetDays: -7,
        defaultOwnerUserId: users[0]?.id || null,
        category: config.taskCategoriesJson[0] || "Operacje",
        priority: "NORMAL",
      },
    ]);
    setTplDialogOpen(true);
  }

  function openEditTemplate(tpl: ProcessTemplateDTO) {
    setEditingTplId(tpl.id);
    setTName(tpl.name);
    setTDesc(tpl.description || "");
    setTRecurrence(tpl.defaultRecurrenceDays != null ? String(tpl.defaultRecurrenceDays) : "");
    setTSteps(Array.isArray(tpl.stepsJson) ? tpl.stepsJson : []);
    setTplDialogOpen(true);
  }

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setBusy(true);
    try {
      const cleanSteps = tSteps.filter((s) => s.title.trim().length > 0);
      const url = editingTplId
        ? `/api/settings/process-templates/${editingTplId}`
        : "/api/settings/process-templates";
      const res = await fetch(url, {
        method: editingTplId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tName,
          description: tDesc || null,
          defaultRecurrenceDays: tRecurrence ? Number(tRecurrence) : null,
          stepsJson: cleanSteps,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd zapisu szablonu");
      setTplDialogOpen(false);
      setStatusMsg({ type: "ok", text: "Zapisano szablon procesu." });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function deleteTemplate(id: string) {
    if (!window.confirm("Usunąć ten szablon procesu?")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/settings/process-templates/${id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Nie udało się usunąć szablonu");
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Błąd usuwania szablonu.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function saveCatalog() {
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/settings/catalog", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(catalog),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd zapisu katalogu");
      setCatalog(data.cachedCatalogJson);
      setStatusMsg({ type: "ok", text: "Zapisano katalog pakietów i menu." });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function syncCatalogFromUrl() {
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/settings/catalog/sync", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd synchronizacji katalogu");
      setCatalog(data.cachedCatalogJson);
      const stats = data.syncedStats;
      setStatusMsg({
        type: "ok",
        text: stats
          ? `Zsynchronizowano katalog: ${stats.packages} pakietów, ${stats.menuSections} sekcji menu.`
          : "Zsynchronizowano katalog z zewnętrznego URL.",
      });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function toggleEmailSending(nextValue: boolean) {
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/settings/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailSendingEnabled: nextValue }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd zapisu ustawienia wysyłki");
      setEmailSendingEnabled(Boolean(data.emailSendingEnabled));
      setStatusMsg({
        type: "ok",
        text: "Zapisano ustawienie wysyłania maili. Pamiętaj o ponownym połączeniu konta Google, aby zaktualizować zakres uprawnień (scope).",
      });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Wystąpił błąd.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function triggerGmailSyncNow() {
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/cron/sync-gmail", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Błąd synchronizacji Gmail");
      if (data.rateLimited) {
        setStatusMsg({
          type: "err",
          text: `${data.message || "Osiągnięto limit zapytań Gemini API (429)."} Przetworzono — nowe leady: ${data.createdLeads ?? 0}, odpowiedzi: ${data.appendedMessages ?? 0}, spam: ${data.skippedSpam ?? 0}.`,
        });
      } else {
        setStatusMsg({
          type: "ok",
          text: `Sync Gmail OK — pobrano: ${data.fetched ?? 0}, nowe leady: ${data.createdLeads ?? 0}, odpowiedzi: ${data.appendedMessages ?? 0}, pominięty spam: ${data.skippedSpam ?? 0}.`,
        });
      }
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Błąd synchronizacji Gmail.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function testIntegrationConnection(id: string) {
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/integrations/google/${id}/test`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Test połączenia nie powiódł się.");
      }
      const calInfo =
        data.calendarOk === null
          ? "Kalendarz: nie skonfigurowano"
          : data.calendarOk
            ? "Kalendarz: OK"
            : "Kalendarz: błąd dostępu";
      setStatusMsg({
        type: "ok",
        text: `Połączenie OK (${data.accountEmail}) · Gmail: OK · ${calInfo} · Tryb: ${data.mode}.`,
      });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Błąd testu połączenia.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function disconnectIntegration(id: string) {
    if (!window.confirm("Czy na pewno odłączyć tę skrzynkę od lokalu?")) return;
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/integrations/google/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Nie udało się odłączyć integracji");
      setStatusMsg({ type: "ok", text: "Integracja została odłączona." });
      router.refresh();
    } catch (err) {
      setStatusMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Błąd odłączania integracji.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Ustawienia — „Mózg Lokalu”
        </h1>
        <p className="text-sm text-slate-500">
          Pełna konfiguracja white-label: lokal, zespół, strefy, procesy cykliczne i
          powiadomienia Web Push.
        </p>
      </div>

      {!isAdmin && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Masz uprawnienia tylko do odczytu w panelu administracyjnym. Zmiany mogą
          wprowadzać administratorzy.
        </div>
      )}

      {statusMsg && (
        <div
          className={cn(
            "rounded-lg border p-3 text-sm font-medium",
            statusMsg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          )}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.filter((t) => !t.adminOnly || isAdmin).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setStatusMsg(null);
              }}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                tab === t.key
                  ? "bg-[var(--accent-brand)] text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              )}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: WORKSPACE CONFIG */}
      {tab === "workspace" && (
        <form onSubmit={saveWorkspace} className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Branding i dane lokalu</CardTitle>
              <CardDescription>
                Wykorzystywane dynamicznie w nagłówku, manifest.json (PWA) oraz wydrukach.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nazwa lokalu
                </label>
                <Input
                  required
                  disabled={!isAdmin}
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nazwa systemu POS (np. w kolejce na Radarze)
                </label>
                <Input
                  required
                  disabled={!isAdmin}
                  value={posSystemName}
                  onChange={(e) => setPosSystemName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  URL logo (opcjonalnie)
                </label>
                <Input
                  disabled={!isAdmin}
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Kolor akcentu (HEX)
                </label>
                <div className="flex gap-2">
                  <input
                    type="color"
                    disabled={!isAdmin}
                    value={accentColorHex}
                    onChange={(e) => setAccentColorHex(e.target.value)}
                    className="h-10 w-14 cursor-pointer rounded-lg border border-slate-300"
                  />
                  <Input
                    disabled={!isAdmin}
                    value={accentColorHex}
                    onChange={(e) => setAccentColorHex(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Waluta
                  </label>
                  <Input
                    disabled={!isAdmin}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    VAT (%)
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    disabled={!isAdmin}
                    value={defaultVatRate}
                    onChange={(e) => setDefaultVatRate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Strefa czasowa
                  </label>
                  <Input
                    disabled={!isAdmin}
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Katalog ofert, operacje i ekonomia</CardTitle>
              <CardDescription>
                Parametry dla deterministycznego kalkulatora, tablicy i automatyzacji.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tryb katalogu ofert
                </label>
                <Select
                  disabled={!isAdmin}
                  value={catalogMode}
                  onChange={(e) =>
                    setCatalogMode(e.target.value as "EXTERNAL_URL" | "INTERNAL")
                  }
                >
                  <option value="EXTERNAL_URL">Zewnętrzny URL (sync JSON)</option>
                  <option value="INTERNAL">Zarządzanie wewnętrzne (CRUD)</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  URL zewnętrznego katalogu JSON
                </label>
                <Input
                  disabled={!isAdmin}
                  value={externalCatalogUrl}
                  onChange={(e) => setExternalCatalogUrl(e.target.value)}
                  placeholder="https://twojalokal.pl/api/public/catalog"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Kategorie zadań (oddzielone przecinkami)
                </label>
                <Input
                  disabled={!isAdmin}
                  value={categoriesText}
                  onChange={(e) => setCategoriesText(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Próg Zombie (dni bez aktywności)
                </label>
                <Input
                  type="number"
                  min={1}
                  disabled={!isAdmin}
                  value={zombieThresholdDays}
                  onChange={(e) => setZombieThresholdDays(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Cisza po ofercie — follow-up (godziny)
                </label>
                <Input
                  type="number"
                  min={1}
                  disabled={!isAdmin}
                  value={followUpSilenceHours}
                  onChange={(e) => setFollowUpSilenceHours(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Domyślny Food Cost (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!isAdmin}
                  value={foodCostPct}
                  onChange={(e) => setFoodCostPct(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tryb wyliczania zadatku
                </label>
                <Select
                  disabled={!isAdmin}
                  value={depositMode}
                  onChange={(e) =>
                    setDepositMode(e.target.value as "PERCENT" | "FIXED_AMOUNT")
                  }
                >
                  <option value="PERCENT">Procent od wartości (%)</option>
                  <option value="FIXED_AMOUNT">Stała kwota ({currency})</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Domyślny zadatek (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!isAdmin}
                  value={depositPct}
                  onChange={(e) => setDepositPct(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Domyślny zadatek — kwota ({currency})
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={!isAdmin}
                  value={depositFixedAmount}
                  onChange={(e) => setDepositFixedAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Domyślny utracony walk-in / strefa ({currency})
                </label>
                <Input
                  type="number"
                  min={0}
                  disabled={!isAdmin}
                  value={walkInDefault}
                  onChange={(e) => setWalkInDefault(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Wygasanie wstępnej blokady (godziny)
                </label>
                <Input
                  type="number"
                  min={1}
                  disabled={!isAdmin}
                  value={holdExpiryHours}
                  onChange={(e) => setHoldExpiryHours(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  ID współdzielonego kalendarza Google
                </label>
                <Input
                  disabled={!isAdmin}
                  value={sharedGoogleCalendarId}
                  onChange={(e) => setSharedGoogleCalendarId(e.target.value)}
                  placeholder="primary lub xyz@group.calendar.google.com"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Sekretny slug formularza QR (/report/[slug])
                </label>
                <Input
                  disabled={!isAdmin}
                  value={qrReportSecretSlug}
                  onChange={(e) => setQrReportSecretSlug(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Model AI — szybki (triage, JSON, PDF, audio)
                </label>
                <Input
                  disabled={!isAdmin}
                  value={aiModelFast}
                  onChange={(e) => setAiModelFast(e.target.value)}
                  placeholder="gemini-3.5-flash-lite"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Model AI — szkice odpowiedzi (copywriting)
                </label>
                <Input
                  disabled={!isAdmin}
                  value={aiModelDraft}
                  onChange={(e) => setAiModelDraft(e.target.value)}
                  placeholder="gemini-3.5-flash-lite"
                />
              </div>
              <p className="text-[11px] text-slate-500 sm:col-span-2">
                Wskazówka: dla modelu <code>gemini-3.5-flash-lite</code> SDK nie powinien
                wysyłać parametrów <code>temperature</code>, <code>topP</code>,{" "}
                <code>topK</code> ani penalties.
              </p>
            </CardContent>
          </Card>

          {isAdmin && (
            <div className="flex justify-end">
              <Button type="submit" disabled={busy}>
                <Save className="h-4 w-4" />
                {busy ? "Zapisywanie..." : "Zapisz konfigurację"}
              </Button>
            </div>
          )}
        </form>
      )}

      {/* TAB 2: CATALOG & OFFERS */}
      {tab === "catalog" && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
              <div>
                <CardTitle>Katalog ofert i menu ({config.catalogMode})</CardTitle>
                <CardDescription>
                  Tryb przełączasz w „Lokal &amp; Konfiguracja”. Ostatnia aktualizacja:{" "}
                  {config.cachedCatalogUpdatedAt
                    ? formatDateTimePL(config.cachedCatalogUpdatedAt)
                    : "brak"}
                </CardDescription>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap gap-2">
                  {config.catalogMode === "EXTERNAL_URL" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={syncCatalogFromUrl}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Synchronizuj z URL
                    </Button>
                  )}
                  <Button size="sm" disabled={busy} onClick={saveCatalog}>
                    <Save className="h-3.5 w-3.5" />
                    Zapisz katalog
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Packages */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Pakiety okolicznościowe ({catalog.packages.length})
                  </p>
                  {isAdmin && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setCatalog((prev) => ({
                          ...prev,
                          packages: [
                            ...prev.packages,
                            {
                              slug: `pakiet-${prev.packages.length + 1}`,
                              name: "Nowy pakiet",
                              pricePerPerson: 150,
                              currency: config.currency,
                              description: "",
                              sections: [],
                            },
                          ],
                        }))
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Dodaj pakiet
                    </Button>
                  )}
                </div>

                {catalog.packages.map((pkg, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="grid gap-2 sm:grid-cols-4">
                      <Input
                        disabled={!isAdmin}
                        placeholder="Slug"
                        value={pkg.slug}
                        onChange={(e) =>
                          setCatalog((prev) => ({
                            ...prev,
                            packages: prev.packages.map((p, i) =>
                              i === idx ? { ...p, slug: e.target.value } : p
                            ),
                          }))
                        }
                      />
                      <Input
                        disabled={!isAdmin}
                        placeholder="Nazwa pakietu"
                        value={pkg.name}
                        onChange={(e) =>
                          setCatalog((prev) => ({
                            ...prev,
                            packages: prev.packages.map((p, i) =>
                              i === idx ? { ...p, name: e.target.value } : p
                            ),
                          }))
                        }
                      />
                      <Input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        placeholder={`Cena (${config.currency})`}
                        value={pkg.pricePerPerson}
                        onChange={(e) =>
                          setCatalog((prev) => ({
                            ...prev,
                            packages: prev.packages.map((p, i) =>
                              i === idx
                                ? { ...p, pricePerPerson: Number(e.target.value) }
                                : p
                            ),
                          }))
                        }
                      />
                      {isAdmin && (
                        <div className="flex justify-end">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-red-600"
                            onClick={() =>
                              setCatalog((prev) => ({
                                ...prev,
                                packages: prev.packages.filter((_, i) => i !== idx),
                              }))
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                    <Textarea
                      disabled={!isAdmin}
                      rows={2}
                      placeholder="Opis pakietu..."
                      value={pkg.description}
                      onChange={(e) =>
                        setCatalog((prev) => ({
                          ...prev,
                          packages: prev.packages.map((p, i) =>
                            i === idx ? { ...p, description: e.target.value } : p
                          ),
                        }))
                      }
                    />

                    {/* Per-package event menu sections */}
                    <div className="space-y-2 border-t border-slate-200 pt-2">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Menu pakietu ({(pkg.sections ?? []).length} sekcji)
                        </p>
                        {isAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setCatalog((prev) => ({
                                ...prev,
                                packages: prev.packages.map((p, i) =>
                                  i === idx
                                    ? {
                                        ...p,
                                        sections: [
                                          ...(p.sections ?? []),
                                          {
                                            title: "Nowa sekcja",
                                            servingStyle: "",
                                            pickMin: null,
                                            pickMax: null,
                                            perPersonNote: null,
                                            items: [],
                                          },
                                        ],
                                      }
                                    : p
                                ),
                              }))
                            }
                          >
                            + Sekcja pakietu
                          </Button>
                        )}
                      </div>

                      {(pkg.sections ?? []).map((pSec, sIdx) => (
                        <div
                          key={sIdx}
                          className="space-y-1.5 rounded-md border border-slate-200 bg-white p-2.5"
                        >
                          <div className="grid gap-2 sm:grid-cols-12">
                            <Input
                              className="h-8 text-xs sm:col-span-3"
                              disabled={!isAdmin}
                              placeholder="Sekcja (np. Zupa)"
                              value={pSec.title}
                              onChange={(e) =>
                                setCatalog((prev) => ({
                                  ...prev,
                                  packages: prev.packages.map((p, i) =>
                                    i === idx
                                      ? {
                                          ...p,
                                          sections: (p.sections ?? []).map((ps, j) =>
                                            j === sIdx
                                              ? { ...ps, title: e.target.value }
                                              : ps
                                          ),
                                        }
                                      : p
                                  ),
                                }))
                              }
                            />
                            <Input
                              className="h-8 text-xs sm:col-span-3"
                              disabled={!isAdmin}
                              placeholder="Serwowanie"
                              value={pSec.servingStyle}
                              onChange={(e) =>
                                setCatalog((prev) => ({
                                  ...prev,
                                  packages: prev.packages.map((p, i) =>
                                    i === idx
                                      ? {
                                          ...p,
                                          sections: (p.sections ?? []).map((ps, j) =>
                                            j === sIdx
                                              ? { ...ps, servingStyle: e.target.value }
                                              : ps
                                          ),
                                        }
                                      : p
                                  ),
                                }))
                              }
                            />
                            <Input
                              className="h-8 text-xs sm:col-span-2"
                              type="number"
                              min={0}
                              disabled={!isAdmin}
                              placeholder="Min"
                              value={pSec.pickMin ?? ""}
                              onChange={(e) =>
                                setCatalog((prev) => ({
                                  ...prev,
                                  packages: prev.packages.map((p, i) =>
                                    i === idx
                                      ? {
                                          ...p,
                                          sections: (p.sections ?? []).map((ps, j) =>
                                            j === sIdx
                                              ? {
                                                  ...ps,
                                                  pickMin: e.target.value
                                                    ? Number(e.target.value)
                                                    : null,
                                                }
                                              : ps
                                          ),
                                        }
                                      : p
                                  ),
                                }))
                              }
                            />
                            <Input
                              className="h-8 text-xs sm:col-span-2"
                              type="number"
                              min={0}
                              disabled={!isAdmin}
                              placeholder="Max"
                              value={pSec.pickMax ?? ""}
                              onChange={(e) =>
                                setCatalog((prev) => ({
                                  ...prev,
                                  packages: prev.packages.map((p, i) =>
                                    i === idx
                                      ? {
                                          ...p,
                                          sections: (p.sections ?? []).map((ps, j) =>
                                            j === sIdx
                                              ? {
                                                  ...ps,
                                                  pickMax: e.target.value
                                                    ? Number(e.target.value)
                                                    : null,
                                                }
                                              : ps
                                          ),
                                        }
                                      : p
                                  ),
                                }))
                              }
                            />
                            {isAdmin && (
                              <div className="flex justify-end sm:col-span-2">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 text-red-600"
                                  onClick={() =>
                                    setCatalog((prev) => ({
                                      ...prev,
                                      packages: prev.packages.map((p, i) =>
                                        i === idx
                                          ? {
                                              ...p,
                                              sections: (p.sections ?? []).filter(
                                                (_, j) => j !== sIdx
                                              ),
                                            }
                                          : p
                                      ),
                                    }))
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            )}
                          </div>
                          <Textarea
                            className="min-h-[56px] text-xs"
                            disabled={!isAdmin}
                            rows={2}
                            placeholder="Pozycje (oddzielone przecinkami lub nowymi liniami)..."
                            value={pSec.items.join(", ")}
                            onChange={(e) =>
                              setCatalog((prev) => ({
                                ...prev,
                                packages: prev.packages.map((p, i) =>
                                  i === idx
                                    ? {
                                        ...p,
                                        sections: (p.sections ?? []).map((ps, j) =>
                                          j === sIdx
                                            ? {
                                                ...ps,
                                                items: e.target.value
                                                  .split(/[,\n]/)
                                                  .map((x) => x.trim())
                                                  .filter(Boolean),
                                              }
                                            : ps
                                        ),
                                      }
                                    : p
                                ),
                              }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Regular Menu Sections */}
              <div className="space-y-3 border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Karta główna / Menu regularne ({catalog.menuSections.length})
                  </p>
                  {isAdmin && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setCatalog((prev) => ({
                          ...prev,
                          menuSections: [
                            ...prev.menuSections,
                            { title: "Nowa sekcja", servingStyle: "", items: [] },
                          ],
                        }))
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Dodaj sekcję
                    </Button>
                  )}
                </div>

                {catalog.menuSections.map((sec, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
                  >
                    <div className="flex gap-2">
                      <Input
                        disabled={!isAdmin}
                        placeholder="Nazwa sekcji"
                        value={sec.title}
                        onChange={(e) =>
                          setCatalog((prev) => ({
                            ...prev,
                            menuSections: prev.menuSections.map((s, i) =>
                              i === idx ? { ...s, title: e.target.value } : s
                            ),
                          }))
                        }
                      />
                      <Input
                        disabled={!isAdmin}
                        placeholder="Sposób serwowania"
                        value={sec.servingStyle}
                        onChange={(e) =>
                          setCatalog((prev) => ({
                            ...prev,
                            menuSections: prev.menuSections.map((s, i) =>
                              i === idx ? { ...s, servingStyle: e.target.value } : s
                            ),
                          }))
                        }
                      />
                      {isAdmin && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="shrink-0 text-red-600"
                          onClick={() =>
                            setCatalog((prev) => ({
                              ...prev,
                              menuSections: prev.menuSections.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    <Textarea
                      disabled={!isAdmin}
                      rows={2}
                      placeholder="Pozycje oddzielone przecinkami lub nowymi liniami..."
                      value={sec.items.join(", ")}
                      onChange={(e) =>
                        setCatalog((prev) => ({
                          ...prev,
                          menuSections: prev.menuSections.map((s, i) =>
                            i === idx
                              ? {
                                  ...s,
                                  items: e.target.value
                                    .split(/[,\n]/)
                                    .map((x) => x.trim())
                                    .filter(Boolean),
                                }
                              : s
                          ),
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: USERS */}
      {tab === "users" && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Zespół i kompetencje AI</CardTitle>
              <CardDescription>
                Logowanie jest invite-only: dostęp mają wyłącznie aktywni użytkownicy z tej
                listy (e-mail + hasło lub opcjonalne Google OAuth openid/email/profile).
              </CardDescription>
            </div>
            {isAdmin && (
              <Button size="sm" onClick={openNewUser}>
                <Plus className="h-4 w-4" />
                Dodaj osobę
              </Button>
            )}
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {users.map((u) => (
              <div
                key={u.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: u.colorHex }}
                  >
                    {u.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{u.name}</span>
                      <Badge variant="default">{u.roleLabel}</Badge>
                      {u.isAdmin && <Badge variant="brand">Admin</Badge>}
                      {!u.isActive && <Badge variant="danger">Nieaktywny</Badge>}
                    </div>
                    <p className="text-xs text-slate-500">{u.email}</p>
                    {u.competenciesPrompt && (
                      <p className="max-w-xl text-xs text-slate-600">
                        {u.competenciesPrompt}
                      </p>
                    )}
                  </div>
                </div>
                {isAdmin && (
                  <Button size="sm" variant="outline" onClick={() => openEditUser(u)}>
                    Edytuj
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: ZONES */}
      {tab === "zones" && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Strefy lokalu</CardTitle>
              <CardDescription>
                Dynamiczne przestrzenie wykorzystywane w kalkulatorze, kolizjach i blokadach
                sezonowych.
              </CardDescription>
            </div>
            {isAdmin && (
              <Button size="sm" onClick={openNewZone}>
                <Plus className="h-4 w-4" />
                Dodaj strefę
              </Button>
            )}
          </CardHeader>
          <CardContent className="divide-y divide-slate-100">
            {zones.map((z) => (
              <div
                key={z.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{z.name}</span>
                    <Badge variant="info">Max {z.maxCapacity} os.</Badge>
                    {z.exclusiveBuyoutThreshold != null && (
                      <Badge variant="warning">
                        Wyłączność od {z.exclusiveBuyoutThreshold} os.
                      </Badge>
                    )}
                    {z.isSeasonal && <Badge variant="default">Sezonowa</Badge>}
                  </div>
                  <p className="text-xs text-slate-500">
                    Koszt alternatywny walk-in:{" "}
                    {z.walkInOpportunityCost != null
                      ? `${z.walkInOpportunityCost} ${config.currency}`
                      : "domyślny z ustawień"}{" "}
                    · Kolejność: {z.sortOrder}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span>{z.isActive ? "Aktywna" : "Wyłączona"}</span>
                    <Switch
                      checked={z.isActive}
                      disabled={!isAdmin || busy}
                      onCheckedChange={() => toggleZoneActive(z)}
                      label={`Aktywność strefy ${z.name}`}
                    />
                  </div>
                  {isAdmin && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => openEditZone(z)}>
                        Edytuj
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600"
                        onClick={() => deleteZone(z.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: PROCESS TEMPLATES */}
      {tab === "templates" && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Szablony procesów cyklicznych</CardTitle>
              <CardDescription>
                Zastępują sztywne checklisty. Uruchomienie procesu generuje zadania na Tablicy.
              </CardDescription>
            </div>
            {isAdmin && (
              <Button size="sm" onClick={openNewTemplate}>
                <Plus className="h-4 w-4" />
                Nowy szablon
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {templates.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                Brak zdefiniowanych szablonów procesów.
              </p>
            ) : (
              templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/50 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-900">{tpl.name}</h4>
                      {tpl.description && (
                        <p className="text-xs text-slate-500">{tpl.description}</p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Badge variant="default">{tpl.stepsJson.length} kroków</Badge>
                        {tpl.defaultRecurrenceDays && (
                          <Badge variant="info">
                            Cykl: {tpl.defaultRecurrenceDays} dni
                          </Badge>
                        )}
                      </div>
                    </div>
                    {isAdmin && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditTemplate(tpl)}
                        >
                          Edytuj kroki
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600"
                          onClick={() => deleteTemplate(tpl.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 5: INTEGRATIONS (ADMIN ONLY) */}
      {tab === "integrations" && isAdmin && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-slate-600" />
                Skrzynka i Kalendarz lokalu
              </CardTitle>
              <CardDescription>
                Osobne połączenie OAuth na poziomie lokalu (np. wspólna skrzynka rezerwacji).
                Tokeny są szyfrowane algorytmem AES-256-GCM w tabeli{" "}
                <code>WorkspaceIntegration</code> i nie wpływają na sesję logowania
                użytkowników.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 text-xs sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <span className="text-slate-600">
                    Klucze <code>GOOGLE_WORKSPACE_CLIENT_*</code>
                  </span>
                  <Badge
                    variant={googleWorkspaceOAuthConfigured ? "success" : "warning"}
                  >
                    {googleWorkspaceOAuthConfigured ? "Gotowe" : "Brak w .env"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <span className="text-slate-600">
                    Klucz <code>INTEGRATION_ENCRYPTION_KEY</code>
                  </span>
                  <Badge variant={encryptionConfigured ? "success" : "warning"}>
                    {encryptionConfigured ? "Gotowy (32B hex)" : "Brak / błędny"}
                  </Badge>
                </div>
              </div>

              {(!googleWorkspaceOAuthConfigured || !encryptionConfigured) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                  <strong>Jak aktywować podłączenie skrzynki Google Workspace:</strong>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                    <li>
                      W pliku <code>.env</code> uzupełnij{" "}
                      <code>GOOGLE_WORKSPACE_CLIENT_ID</code> oraz{" "}
                      <code>GOOGLE_WORKSPACE_CLIENT_SECRET</code> (to{" "}
                      <strong>osobne</strong> zmienne od <code>AUTH_GOOGLE_ID</code> /{" "}
                      <code>AUTH_GOOGLE_SECRET</code>, które służą wyłącznie do logowania
                      użytkowników).
                    </li>
                    <li>
                      W Google Cloud Console dodaj autoryzowany Redirect URI:{" "}
                      <code>
                        {typeof window !== "undefined"
                          ? `${window.location.origin}/api/integrations/google/callback`
                          : "/api/integrations/google/callback"}
                      </code>
                    </li>
                    <li>Zrestartuj serwer (<code>npm run dev</code>), aby wczytać nowe zmienne.</li>
                  </ol>
                </div>
              )}

              <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-800">
                    <span>Wysyłanie maili z aplikacji</span>
                    {emailSendingLockedByEnv ? (
                      <Badge variant="warning">Zablokowane w .env</Badge>
                    ) : emailSendingEnabled ? (
                      <Badge variant="info">ODCZYT + WYSYŁKA</Badge>
                    ) : (
                      <Badge variant="warning">TYLKO ODCZYT</Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {emailSendingLockedByEnv
                      ? "Zmienna DISABLE_EMAIL_SENDING=true wymusza tryb gmail.readonly niezależnie od ustawienia w bazie."
                      : "Zmiana trybu wymaga ponownego połączenia konta Google, aby zaktualizować scope OAuth (gmail.readonly vs gmail.modify)."}
                  </p>
                </div>
                <Switch
                  checked={!emailSendingLockedByEnv && emailSendingEnabled}
                  disabled={!isAdmin || busy || emailSendingLockedByEnv}
                  onCheckedChange={toggleEmailSending}
                  label="Wysyłanie maili z aplikacji"
                />
              </div>

              <div className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Etykieta skrzynki (opcjonalnie)
                  </label>
                  <Input
                    value={integrationLabel}
                    onChange={(e) => setIntegrationLabel(e.target.value)}
                    placeholder="np. Główna skrzynka rezerwacji"
                  />
                </div>
                <Button
                  type="button"
                  disabled={!googleWorkspaceOAuthConfigured || !encryptionConfigured}
                  onClick={() => {
                    const query = integrationLabel.trim()
                      ? `?label=${encodeURIComponent(integrationLabel.trim())}`
                      : "";
                    window.location.href = `/api/integrations/google/connect${query}`;
                  }}
                >
                  <Link2 className="h-4 w-4" />
                  Podłącz konto Google Workspace
                </Button>
              </div>

              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {integrations.length === 0 ? (
                  <p className="p-4 text-center text-sm text-slate-500">
                    Brak podłączonych skrzynek lokalu.
                  </p>
                ) : (
                  integrations.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {item.accountEmail}
                          </span>
                          <Badge variant="default">{item.provider}</Badge>
                          <Badge
                            variant={
                              item.status === "CONNECTED"
                                ? "success"
                                : item.status === "ERROR"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {item.status}
                          </Badge>
                          {item.provider === "GMAIL_OAUTH" && (() => {
                            const hasSend =
                              !emailSendingLockedByEnv &&
                              emailSendingEnabled &&
                              Boolean(
                                item.scopes?.includes("gmail.modify") ||
                                  item.scopes?.includes("gmail.send") ||
                                  item.scopes?.includes("https://mail.google.com/")
                              );
                            return (
                              <Badge variant={hasSend ? "info" : "warning"}>
                                {hasSend ? "ODCZYT + WYSYŁKA" : "TYLKO ODCZYT"}
                              </Badge>
                            );
                          })()}
                          {item.hasRefreshToken && (
                            <Badge variant="info">Refresh token zapisany</Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {item.label ? `${item.label} · ` : ""}
                          Ostatni sync:{" "}
                          {item.lastSyncAt ? formatDateTimePL(item.lastSyncAt) : "nigdy"}
                          {item.tokenExpiresAt
                            ? ` · Token do: ${formatDateTimePL(item.tokenExpiresAt)}`
                            : ""}
                        </p>
                        {item.lastError && (
                          <p className="text-xs text-red-600">{item.lastError}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {item.provider === "GMAIL_OAUTH" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => testIntegrationConnection(item.id)}
                            >
                              Testuj połączenie
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={triggerGmailSyncNow}
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Synchronizuj teraz
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          disabled={busy}
                          onClick={() => disconnectIntegration(item.id)}
                        >
                          <Unplug className="h-4 w-4" />
                          Odłącz
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">IMAP / SMTP (architektura gotowa)</CardTitle>
              <CardDescription>
                Interfejs <code>EmailTransportProvider</code> jest przygotowany pod przyszłe
                podłączenie dowolnego serwera pocztowego IMAP/SMTP obok Google Workspace.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      )}

      {/* TAB 6: SYSTEM & PUSH */}
      {tab === "system" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Powiadomienia Web Push (VAPID)</CardTitle>
              <CardDescription>
                Jedyny kanał push w systemie. Działa na Android Chrome, desktopie oraz iOS
                Safari (po dodaniu aplikacji jako PWA do ekranu głównego).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <PushNotificationManager
                vapidPublicKey={vapidPublicKey}
                subscriptionCount={myPushCount}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
              <CardTitle>Status synchronizacji i narzędzia</CardTitle>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/calendar"
                  className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
                >
                  Otwórz Kalendarz
                </a>
                {isAdmin && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={async () => {
                      setStatusMsg(null);
                      setBusy(true);
                      try {
                        const res = await fetch("/api/cron/daily-radar", {
                          method: "POST",
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) throw new Error(data.error || "Błąd Daily Radar");
                        setStatusMsg({
                          type: "ok",
                          text: `Daily Radar OK — odnowione cykliczne: ${data.renewedRecurringTasks ?? 0}, wysłane push: ${data.notificationsSent ?? 0}.`,
                        });
                        router.refresh();
                      } catch (err) {
                        setStatusMsg({
                          type: "err",
                          text: err instanceof Error ? err.message : "Wystąpił błąd.",
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Uruchom Daily Radar
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">Ostatni Gmail Sync</p>
                  <p className="font-medium text-slate-900">
                    {config.lastGmailSyncAt
                      ? formatDateTimePL(config.lastGmailSyncAt)
                      : "Jeszcze nie uruchomiono"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs text-slate-500">Ostatni Cron Radar</p>
                  <p className="font-medium text-slate-900">
                    {config.lastRadarCronAt
                      ? formatDateTimePL(config.lastRadarCronAt)
                      : "Jeszcze nie uruchomiono"}
                  </p>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="font-semibold text-slate-700">
                  Publiczny formularz zgłoszeń QR (dla personelu):
                </p>
                <a
                  href={`/report/${config.qrReportSecretSlug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-block font-mono text-blue-700 hover:underline"
                >
                  /report/{config.qrReportSecretSlug}
                </a>
              </div>
            </CardContent>
          </Card>

          {isAdmin && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">
                  Logi cronów i synchronizacji (ostatnie 20)
                </CardTitle>
                <CardDescription>
                  Historia uruchomień <code>sync-gmail</code>, <code>daily-radar</code> i{" "}
                  <code>calendar-sync</code>.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {cronLogs.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    Brak zarejestrowanych uruchomień.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 pr-3 font-medium">Zadanie</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 pr-3 font-medium">Data</th>
                          <th className="py-2 pr-3 font-medium">Czas</th>
                          <th className="py-2 font-medium">Podsumowanie</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {cronLogs.map((log) => (
                          <tr key={log.id} className="align-top">
                            <td className="whitespace-nowrap py-2 pr-3 font-mono font-medium text-slate-800">
                              {log.jobName}
                            </td>
                            <td className="whitespace-nowrap py-2 pr-3">
                              <Badge
                                variant={
                                  log.status === "OK"
                                    ? "success"
                                    : log.status === "PARTIAL_RATE_LIMIT"
                                      ? "warning"
                                      : "danger"
                                }
                              >
                                {log.status}
                              </Badge>
                            </td>
                            <td className="whitespace-nowrap py-2 pr-3 text-slate-500">
                              {formatDateTimePL(log.startedAt)}
                            </td>
                            <td className="whitespace-nowrap py-2 pr-3 text-slate-500">
                              {log.durationMs} ms
                            </td>
                            <td className="py-2 text-slate-700">{log.summary || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* USER DIALOG */}
      <Dialog
        open={userDialogOpen}
        onOpenChange={setUserDialogOpen}
        title={editingUserId ? "Edytuj członka zespołu" : "Nowy członek zespołu"}
      >
        <form onSubmit={saveUser} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Imię *</label>
              <Input required value={uName} onChange={(e) => setUName(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Rola (etykieta)
              </label>
              <Input required value={uRole} onChange={(e) => setURole(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">E-mail *</label>
            <Input
              required
              type="email"
              value={uEmail}
              onChange={(e) => setUEmail(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Hasło (logowanie e-mail)
            </label>
            <Input
              type="password"
              minLength={6}
              value={uPassword}
              onChange={(e) => setUPassword(e.target.value)}
              placeholder={
                editingUserId
                  ? "Zostaw puste, aby nie zmieniać"
                  : "Min. 6 znaków (opcjonalnie)"
              }
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Kompetencje dla AI (prompt routingu)
            </label>
            <Textarea
              rows={3}
              value={uPrompt}
              onChange={(e) => setUPrompt(e.target.value)}
              placeholder="Opisz, jakie tematy i maile AI powinno przypisywać do tej osoby..."
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={uColor}
                onChange={(e) => setUColor(e.target.value)}
                className="h-8 w-12 rounded border border-slate-300"
              />
              <span className="text-xs text-slate-600">{uColor}</span>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <Switch checked={uAdmin} onCheckedChange={setUAdmin} label="Admin" />
                Admin
              </label>
              <label className="flex items-center gap-2">
                <Switch checked={uActive} onCheckedChange={setUActive} label="Aktywny" />
                Aktywny
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setUserDialogOpen(false)}>
              Anuluj
            </Button>
            <Button type="submit" disabled={busy}>
              Zapisz
            </Button>
          </div>
        </form>
      </Dialog>

      {/* ZONE DIALOG */}
      <Dialog
        open={zoneDialogOpen}
        onOpenChange={setZoneDialogOpen}
        title={editingZoneId ? "Edytuj strefę" : "Nowa strefa lokalu"}
      >
        <form onSubmit={saveZone} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nazwa strefy *
            </label>
            <Input required value={zName} onChange={(e) => setZName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Maks. pojemność (os.) *
              </label>
              <Input
                required
                type="number"
                min={1}
                value={zMaxCap}
                onChange={(e) => setZMaxCap(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Próg wyłączności (os.)
              </label>
              <Input
                type="number"
                min={1}
                value={zBuyout}
                onChange={(e) => setZBuyout(e.target.value)}
                placeholder="Puste = brak"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Koszt walk-in ({config.currency})
              </label>
              <Input
                type="number"
                min={0}
                value={zWalkIn}
                onChange={(e) => setZWalkIn(e.target.value)}
                placeholder="Domyślny"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kolejność
              </label>
              <Input
                type="number"
                min={0}
                value={zSort}
                onChange={(e) => setZSort(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center gap-6 pt-1 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <Switch
                checked={zSeasonal}
                onCheckedChange={setZSeasonal}
                label="Strefa sezonowa"
              />
              Strefa sezonowa
            </label>
            <label className="flex items-center gap-2">
              <Switch checked={zActive} onCheckedChange={setZActive} label="Aktywna" />
              Aktywna
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setZoneDialogOpen(false)}>
              Anuluj
            </Button>
            <Button type="submit" disabled={busy}>
              Zapisz
            </Button>
          </div>
        </form>
      </Dialog>

      {/* PROCESS TEMPLATE DIALOG */}
      <Dialog
        open={tplDialogOpen}
        onOpenChange={setTplDialogOpen}
        title={editingTplId ? "Edytuj szablon procesu" : "Nowy szablon procesu"}
        className="sm:max-w-3xl"
      >
        <form onSubmit={saveTemplate} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Nazwa szablonu *
              </label>
              <Input required value={tName} onChange={(e) => setTName(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Domyślny cykl (dni)
              </label>
              <Input
                type="number"
                min={1}
                value={tRecurrence}
                onChange={(e) => setTRecurrence(e.target.value)}
                placeholder="np. 42"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Opis</label>
            <Textarea
              rows={2}
              value={tDesc}
              onChange={(e) => setTDesc(e.target.value)}
            />
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Kroki procesu (offset w dniach od daty finału)
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setTSteps((prev) => [
                    ...prev,
                    {
                      title: "",
                      description: "",
                      offsetDays: -7,
                      defaultOwnerUserId: users[0]?.id || null,
                      category: config.taskCategoriesJson[0] || "Operacje",
                      priority: "NORMAL",
                    },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Dodaj krok
              </Button>
            </div>

            {tSteps.map((step, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <div className="flex items-center gap-2">
                  <Input
                    required
                    placeholder="Tytuł zadania"
                    value={step.title}
                    onChange={(e) =>
                      setTSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, title: e.target.value } : s
                        )
                      )
                    }
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="shrink-0 text-red-600"
                    onClick={() => setTSteps((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Input
                    type="number"
                    placeholder="Offset dni"
                    title="Dni względem daty docelowej (np. -14)"
                    value={step.offsetDays}
                    onChange={(e) =>
                      setTSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, offsetDays: Number(e.target.value) } : s
                        )
                      )
                    }
                  />
                  <Select
                    value={step.defaultOwnerUserId || ""}
                    onChange={(e) =>
                      setTSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx
                            ? { ...s, defaultOwnerUserId: e.target.value || null }
                            : s
                        )
                      )
                    }
                  >
                    <option value="">Domyślny autor</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={step.category}
                    onChange={(e) =>
                      setTSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx ? { ...s, category: e.target.value } : s
                        )
                      )
                    }
                  >
                    {config.taskCategoriesJson.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                  <Select
                    value={step.priority}
                    onChange={(e) =>
                      setTSteps((prev) =>
                        prev.map((s, i) =>
                          i === idx
                            ? {
                                ...s,
                                priority: e.target.value as "URGENT" | "NORMAL" | "LOW",
                              }
                            : s
                        )
                      )
                    }
                  >
                    <option value="URGENT">Pilne</option>
                    <option value="NORMAL">Normalne</option>
                    <option value="LOW">Niskie</option>
                  </Select>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setTplDialogOpen(false)}>
              Anuluj
            </Button>
            <Button type="submit" disabled={busy}>
              Zapisz szablon
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
