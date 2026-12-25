import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAdmin } from "@/lib/auth-helpers";
import { cachedCatalogSchema } from "@/lib/types";
import { serializeWorkspaceConfig } from "@/lib/workspace";

export async function PATCH(req: Request) {
  const authResult = await requireApiAdmin();
  if (authResult.error) return authResult.error;

  try {
    const body = await req.json();
    const parsed = cachedCatalogSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nieprawidłowa struktura katalogu" },
        { status: 400 }
      );
    }

    const updated = await prisma.workspaceConfig.upsert({
      where: { id: "default" },
      update: {
        cachedCatalogJson: parsed.data as unknown as Prisma.InputJsonValue,
        cachedCatalogUpdatedAt: new Date(),
      },
      create: {
        id: "default",
        cachedCatalogJson: parsed.data as unknown as Prisma.InputJsonValue,
        cachedCatalogUpdatedAt: new Date(),
      },
    });

    return NextResponse.json(serializeWorkspaceConfig(updated));
  } catch (err) {
    console.error("Catalog update error:", err);
    return NextResponse.json({ error: "Błąd zapisu katalogu" }, { status: 500 });
  }
}
