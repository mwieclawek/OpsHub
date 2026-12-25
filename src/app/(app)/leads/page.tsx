import { Sparkles } from "lucide-react";
import { requireAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDatePL } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STATUS_COLUMNS = [
  { key: "NEW", label: "Nowe" },
  { key: "CONSULTATION", label: "Konsultacje" },
  { key: "OFFER_SENT", label: "Oferta wysłana" },
  { key: "CONFIRMED", label: "Potwierdzone" },
] as const;

export default async function LeadsPage() {
  await requireAuth();

  const leads = await prisma.lead.findMany({
    where: { status: { notIn: ["ARCHIVED"] } },
    include: {
      owner: { select: { name: true, colorHex: true } },
      zone: { select: { name: true } },
    },
    orderBy: { lastActivityAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Lejek (CRM)</h1>
          <p className="text-sm text-slate-500">
            Zapytania na imprezy okolicznościowe, grupy i wydarzenia B2B.
          </p>
        </div>
        <Badge variant="info" className="gap-1.5 py-1">
          <Sparkles className="h-3.5 w-3.5" />
          AI, Gmail Sync, Kalkulator i BEO — Faza 2
        </Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {STATUS_COLUMNS.map((col) => {
          const items = leads.filter((l) => l.status === col.key);
          return (
            <Card key={col.key} className="bg-slate-100/60">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-600">
                  <span>{col.label}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-slate-700">
                    {items.length}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {items.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">Brak leadów</p>
                ) : (
                  items.map((lead) => (
                    <div
                      key={lead.id}
                      className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {lead.clientName}
                        </p>
                        {lead.isExclusiveBuyout && (
                          <Badge variant="danger">Wyłączność</Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-600">{lead.subject}</p>
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                        {lead.eventDate && <span>{formatDatePL(lead.eventDate)}</span>}
                        {lead.guestCount && <span>· {lead.guestCount} os.</span>}
                        {lead.zone && <span>· {lead.zone.name}</span>}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Dodawanie leadów w Fazie 1</CardTitle>
          <CardDescription>
            Aby ręcznie dodać nowego leada, użyj centralnego przycisku{" "}
            <strong>+</strong> (lub „Szybkie dodawanie” na komputerze). Pełny widok szczegółów
            ze Strefą Wewnętrzną, Strefą Klienta, deterministycznym kalkulatorem opłacalności,
            integracją Gmail/Gemini oraz drukowanym Kwitem BEO zostanie wdrożony w Fazie 2.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
