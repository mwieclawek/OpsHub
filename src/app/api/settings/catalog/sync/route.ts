import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { normalizeExternalCatalog } from "@/lib/catalog/normalize";
import { getWorkspaceConfig, serializeWorkspaceConfig } from "@/lib/workspace";

export async function POST() {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  try {
    const config = await getWorkspaceConfig();
    if (!config.externalCatalogUrl) {
      return NextResponse.json(
        { error: "Najpierw ustaw URL zewnętrznego katalogu JSON." },
        { status: 400 }
      );
    }

    const res = await fetch(config.externalCatalogUrl, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Zewnętrzny katalog zwrócił status HTTP ${res.status}.` },
        { status: 502 }
      );
    }

    const raw = await res.json();
    const normalized = normalizeExternalCatalog(raw, config.currency);
    if (!normalized) {
      return NextResponse.json(
        {
          error:
            "Pobrany JSON ma nieobsługiwany format. Wymagany jest { packages, menuSections } lub schemat { eventOffers, regularMenu }.",
        },
        { status: 422 }
      );
    }

    const updated = await prisma.workspaceConfig.update({
      where: { id: "default" },
      data: {
        cachedCatalogJson: normalized as unknown as Prisma.InputJsonValue,
        cachedCatalogUpdatedAt: new Date(),
      },
    });

    return NextResponse.json({
      ...serializeWorkspaceConfig(updated),
      syncedStats: {
        packages: normalized.packages.length,
        menuSections: normalized.menuSections.length,
      },
    });
  } catch (err) {
    console.error("Catalog sync error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Błąd synchronizacji katalogu" },
      { status: 500 }
    );
  }
}
