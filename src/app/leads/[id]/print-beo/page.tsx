import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth-helpers";
import { getWorkspaceConfig } from "@/lib/workspace";
import { getLeadDetailDTO } from "@/lib/leads";
import { calculateSettlement } from "@/lib/economics/calculator";
import { formatDatePL } from "@/lib/utils";
import { PrintButton } from "@/components/print/PrintButton";

export const dynamic = "force-dynamic";

export default async function PrintBeoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAuth();
  const { id } = await params;

  const [config, lead] = await Promise.all([
    getWorkspaceConfig(),
    getLeadDetailDTO(id),
  ]);

  if (!lead) {
    notFound();
  }

  const settlement = calculateSettlement(
    lead.guestCount,
    lead.agreedPricePerPerson,
    lead.extraChargesJson,
    lead.depositAmount,
    lead.depositStatus
  );

  const menu = lead.eventMenuJson;

  return (
    <main className="min-h-screen bg-white p-6 text-black print:p-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between border-b border-slate-200 pb-3">
        <Link href={`/leads/${lead.id}`} className="text-sm text-slate-600 hover:underline">
          ← Wróć do leada
        </Link>
        <PrintButton label="Drukuj Kwit BEO (A4)" />
      </div>

      <article className="mx-auto max-w-[210mm] space-y-4 font-sans text-[12px] leading-snug">
        {/* Exclusive Buyout Banner */}
        {lead.isExclusiveBuyout && (
          <div className="border-4 border-black bg-black py-2 text-center text-2xl font-black uppercase tracking-widest text-white">
            IMPREZA ZAMKNIĘTA
          </div>
        )}

        {/* Header */}
        <header className="flex items-start justify-between border-b-2 border-black pb-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider">
              {config.venueName} — Kwit Imprezy (BEO)
            </p>
            <h1 className="mt-1 text-2xl font-black">{lead.clientName}</h1>
            <p className="text-xs">{lead.subject}</p>
          </div>
          <div className="text-right text-xs">
            <p>
              <strong>Data:</strong> {lead.eventDate ? formatDatePL(lead.eventDate) : "—"}
            </p>
            <p>
              <strong>Godzina / czas:</strong> {lead.eventTimeSlot || "—"}{" "}
              {lead.durationLabel ? `(${lead.durationLabel})` : ""}
            </p>
            <p>
              <strong>Strefa:</strong> {lead.zoneName || "—"}
            </p>
            <p>
              <strong>Liczba gości:</strong> {lead.guestCount ?? "—"} os.
            </p>
          </div>
        </header>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <p>
            <strong>Kontakt:</strong> {lead.clientPhone || "—"} / {lead.clientEmail || "—"}
          </p>
          <p className="text-right">
            <strong>Opiekun:</strong> {lead.ownerName}
          </p>
        </div>

        {/* Bold DIETY / ALERGENY box */}
        <section className="border-4 border-black p-3">
          <h2 className="mb-1 text-sm font-black uppercase tracking-wide">
            DIETY / ALERGENY
          </h2>
          {lead.dietaryNotes && <p className="mb-1 font-semibold">{lead.dietaryNotes}</p>}
          {menu && menu.dietaryBreakdown.length > 0 ? (
            <ul className="list-disc pl-5">
              {menu.dietaryBreakdown.map((d, i) => (
                <li key={i}>
                  <strong>
                    {d.label} × {d.count}
                  </strong>
                  {d.notes ? ` — ${d.notes}` : ""}
                </li>
              ))}
            </ul>
          ) : (
            !lead.dietaryNotes && <p>Brak zgłoszonych diet specjalnych / alergenów.</p>
          )}
        </section>

        {/* Menu table with serving style */}
        <section>
          <h2 className="mb-2 text-sm font-black uppercase tracking-wide">
            Menu i kolejność serwowania
          </h2>
          {menu && menu.sections.length > 0 ? (
            <table className="w-full border-collapse border border-black text-left text-[11px]">
              <thead>
                <tr className="bg-black text-white">
                  <th className="border border-black px-2 py-1.5 w-1/4">Sekcja</th>
                  <th className="border border-black px-2 py-1.5 w-1/4">
                    SPOSÓB SERWOWANIA
                  </th>
                  <th className="border border-black px-2 py-1.5">Pozycje / uwagi kuchni</th>
                </tr>
              </thead>
              <tbody>
                {menu.sections.map((section, idx) => (
                  <tr key={idx} className="align-top">
                    <td className="border border-black px-2 py-1.5 font-bold">
                      {section.title}
                      {section.plannedServeTime && (
                        <div className="font-normal">Godz.: {section.plannedServeTime}</div>
                      )}
                    </td>
                    <td className="border border-black px-2 py-1.5 font-semibold uppercase">
                      {section.servingStyle || "—"}
                    </td>
                    <td className="border border-black px-2 py-1.5">
                      <ul className="space-y-0.5">
                        {section.items.map((item, i) => (
                          <li key={i}>
                            • <strong>{item.name}</strong>
                            {item.isCustom ? " [CUSTOM]" : ""}
                            {item.requiresKitchenApproval ? " [DO AKCEPTACJI]" : ""}
                            {item.kitchenNote || item.quantityNote
                              ? ` — ${item.kitchenNote || item.quantityNote}`
                              : ""}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="border border-black p-2">Brak uzupełnionego menu.</p>
          )}
        </section>

        {/* Beverages & Setup */}
        <div className="grid grid-cols-2 gap-3">
          <div className="border border-black p-2">
            <h3 className="font-bold uppercase">Napoje / Alkohol</h3>
            <p className="mt-1 whitespace-pre-wrap">
              {menu?.beveragesAndAlcoholNotes || "—"}
            </p>
          </div>
          <div className="border border-black p-2">
            <h3 className="font-bold uppercase">Ustawienie sali</h3>
            <p className="mt-1 whitespace-pre-wrap">{menu?.roomSetupNotes || "—"}</p>
          </div>
        </div>

        {/* Settlement Footer: Suma - Zadatek = Do dopłaty */}
        <footer className="border-t-2 border-black pt-3">
          <h2 className="mb-2 text-sm font-black uppercase">Rozliczenie</h2>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="space-y-0.5">
              <p>
                Pakiet: {lead.guestCount ?? 0} os. × {lead.agreedPricePerPerson ?? 0}{" "}
                {config.currency} = <strong>{settlement.baseTotal.toFixed(2)} {config.currency}</strong>
              </p>
              {lead.extraChargesJson.map((ec, i) => (
                <p key={i}>
                  + {ec.label}: {Number(ec.amount).toFixed(2)} {config.currency}
                </p>
              ))}
              <p>
                Status zadatku: <strong>{lead.depositStatus}</strong>
              </p>
            </div>
            <div className="border-2 border-black p-2 text-right">
              <p>
                Suma: <strong>{settlement.grandTotal.toFixed(2)} {config.currency}</strong>
              </p>
              <p>
                Zadatek (potwierdzony):{" "}
                <strong>-{settlement.depositPaid.toFixed(2)} {config.currency}</strong>
              </p>
              <p className="mt-1 border-t border-black pt-1 text-base font-black">
                Do dopłaty: {settlement.balanceDue.toFixed(2)} {config.currency}
              </p>
            </div>
          </div>
        </footer>
      </article>
    </main>
  );
}
