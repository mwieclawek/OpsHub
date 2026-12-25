import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getWorkspaceConfig } from "@/lib/workspace";
import { parseEventMenu } from "@/lib/leads";
import { formatDatePL } from "@/lib/utils";
import { PrintButton } from "@/components/print/PrintButton";

export const dynamic = "force-dynamic";

// ============================================================
// Guest Menu Card (A4 print)
// SECURITY: STRICTLY excludes prices, settlement, kitchen notes, and InternalNote!
// ============================================================

export default async function PrintGuestMenuPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAuth();
  const { id } = await params;

  const [config, lead] = await Promise.all([
    getWorkspaceConfig(),
    prisma.lead.findUnique({
      where: { id },
      select: {
        id: true,
        clientName: true,
        eventType: true,
        eventDate: true,
        eventMenuJson: true,
      },
    }),
  ]);

  if (!lead) {
    notFound();
  }

  const menu = parseEventMenu(lead.eventMenuJson);

  return (
    <main className="min-h-screen bg-white p-8 text-slate-900 print:p-0">
      <div className="no-print mx-auto mb-6 flex max-w-[180mm] items-center justify-between border-b border-slate-200 pb-3">
        <Link href={`/leads/${lead.id}`} className="text-sm text-slate-600 hover:underline">
          ← Wróć do leada
        </Link>
        <PrintButton label="Drukuj Kartę Menu (A4)" />
      </div>

      <article className="mx-auto max-w-[180mm] space-y-8 border border-slate-200 px-10 py-14 text-center print:border-0 print:py-10">
        <header className="space-y-2 border-b border-slate-300 pb-6">
          {config.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={config.logoUrl}
              alt={config.venueName}
              className="mx-auto mb-3 h-16 w-16 object-contain"
            />
          )}
          <h1 className="font-serif text-3xl font-semibold tracking-wide text-slate-900">
            {config.venueName}
          </h1>
          <p className="text-xs uppercase tracking-[0.25em] text-slate-500">
            {lead.eventType || "Menu okolicznościowe"}
          </p>
          {lead.eventDate && (
            <p className="text-sm text-slate-600">{formatDatePL(lead.eventDate)}</p>
          )}
        </header>

        <div className="space-y-7">
          {menu && menu.sections.length > 0 ? (
            menu.sections.map((section, idx) => (
              <section key={idx} className="space-y-2">
                <h2 className="font-serif text-lg font-semibold uppercase tracking-widest text-slate-800">
                  {section.title}
                </h2>
                <div className="mx-auto h-px w-12 bg-slate-300" />
                <ul className="space-y-1.5 pt-1 text-base text-slate-700">
                  {section.items.map((item, i) => (
                    <li key={i}>{item.name}</li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p className="text-sm italic text-slate-400">Menu jest w przygotowaniu.</p>
          )}
        </div>

        {menu?.beveragesAndAlcoholNotes && (
          <footer className="border-t border-slate-300 pt-5 text-sm text-slate-600">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
              Napoje
            </h3>
            <p className="whitespace-pre-wrap">{menu.beveragesAndAlcoholNotes}</p>
          </footer>
        )}
      </article>
    </main>
  );
}
