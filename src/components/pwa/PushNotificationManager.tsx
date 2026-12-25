"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, CheckCircle2, Send, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer as ArrayBuffer;
}

interface PushNotificationManagerProps {
  vapidPublicKey: string;
  subscriptionCount: number;
}

export function PushNotificationManager({
  vapidPublicKey,
  subscriptionCount,
}: PushNotificationManagerProps) {
  const [supported, setSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isIosNonStandalone, setIsIosNonStandalone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [activeCount, setActiveCount] = useState(subscriptionCount);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = window.navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in window.navigator &&
        Boolean((window.navigator as { standalone?: boolean }).standalone));

    setIsIosNonStandalone(isIos && !isStandalone);

    const hasSupport =
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setSupported(hasSupport);

    if (hasSupport) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setIsSubscribed(Boolean(sub)))
        .catch(() => {});
    }
  }, []);

  async function handleSubscribe() {
    setMessage(null);
    if (!vapidPublicKey) {
      setMessage({
        type: "err",
        text: "Brak zmiennej NEXT_PUBLIC_VAPID_PUBLIC_KEY na serwerze.",
      });
      return;
    }

    setLoading(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage({ type: "err", text: "Nie udzielono zgody na powiadomienia." });
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Błąd zapisu subskrypcji.");
      }

      setIsSubscribed(true);
      setActiveCount((c) => c + 1);
      setMessage({ type: "ok", text: "Powiadomienia Web Push zostały aktywowane." });
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Nie udało się aktywować powiadomień.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleUnsubscribe() {
    setMessage(null);
    setLoading(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setIsSubscribed(false);
      setActiveCount((c) => Math.max(0, c - 1));
      setMessage({ type: "ok", text: "Subskrypcja na tym urządzeniu została wyłączona." });
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Błąd podczas wyłączania powiadomień.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleTestPush() {
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Błąd wysyłki testu.");
      }
      setMessage({
        type: "ok",
        text: `Wysłano: ${data.sent ?? 0}, błędów: ${data.failed ?? 0}, usunięto wygasłych: ${data.removed ?? 0}.`,
      });
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Nie udało się wysłać testu.",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
            {isSubscribed ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <Bell className="h-4 w-4 text-slate-500" />
            )}
            <span>
              Status na tym urządzeniu:{" "}
              {isSubscribed ? "Aktywne (Web Push)" : "Nieaktywne"}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Twoje aktywne urządzenia w bazie: {activeCount} · Klucze VAPID:{" "}
            {vapidPublicKey ? "Skonfigurowane" : "Brak w .env"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isSubscribed ? (
            <>
              <Button variant="outline" size="sm" onClick={handleTestPush} disabled={loading}>
                <Send className="h-4 w-4" />
                Wyślij test
              </Button>
              <Button variant="outline" size="sm" onClick={handleUnsubscribe} disabled={loading}>
                <BellOff className="h-4 w-4" />
                Wyłącz
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              onClick={handleSubscribe}
              disabled={loading || !supported || !vapidPublicKey}
            >
              <Bell className="h-4 w-4" />
              Włącz powiadomienia
            </Button>
          )}
        </div>
      </div>

      {isIosNonStandalone && (
        <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <p className="font-medium">Instalacja na iOS Safari</p>
            <p className="text-xs leading-relaxed text-amber-800">
              Aby otrzymywać powiadomienia Web Push na iPhone/iPad, dotknij ikony{" "}
              <strong>Udostępnij</strong> w Safari, wybierz{" "}
              <strong>„Dodaj do ekranu początkowego”</strong>, a następnie uruchom aplikację z
              ekranu głównego i włącz powiadomienia.
            </p>
          </div>
        </div>
      )}

      {!supported && !isIosNonStandalone && (
        <p className="text-xs text-slate-500">
          Ta przeglądarka nie obsługuje Service Worker / Push API.
        </p>
      )}

      {message && (
        <p
          className={`text-xs font-medium ${
            message.type === "ok" ? "text-emerald-700" : "text-red-600"
          }`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
