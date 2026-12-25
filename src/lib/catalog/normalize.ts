import {
  cachedCatalogSchema,
  type CachedCatalog,
  type CatalogPackageSection,
} from "@/lib/types";

function formatServingStyle(raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return "";
  return raw
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (ch) => ch.toUpperCase());
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Normalizes external catalog JSON into OpsHub's internal CachedCatalog format.
 * Supports:
 * 1. Native format: { packages: [...], menuSections: [...] }
 * 2. Public Restaurant Catalog schema (v1.0): { venue, regularMenu, eventOffers }
 *    - Each active eventOffer keeps its OWN sections[] inside pkg.sections[].
 *    - Top-level menuSections[] contains EXCLUSIVELY regularMenu.categories[].
 */
export function normalizeExternalCatalog(
  raw: unknown,
  fallbackCurrency = "PLN"
): CachedCatalog | null {
  const root = asRecord(raw);
  if (!root) return null;

  // 1. Native format check (only if packages/menuSections keys exist explicitly)
  if ("packages" in root || "menuSections" in root) {
    const parsed = cachedCatalogSchema.safeParse(raw);
    if (parsed.success) return parsed.data;
  }

  // 2. External schema v1.0: eventOffers + regularMenu
  if (!("eventOffers" in root) && !("regularMenu" in root)) {
    return null;
  }

  const venue = asRecord(root.venue);
  const currency =
    typeof venue?.currency === "string" && venue.currency.trim()
      ? venue.currency.trim().toUpperCase()
      : fallbackCurrency;

  const packages: CachedCatalog["packages"] = [];

  for (const offerRaw of asArray(root.eventOffers)) {
    const offer = asRecord(offerRaw);
    if (!offer) continue;
    if (offer.isActive === false) continue;

    const slug =
      typeof offer.slug === "string" && offer.slug.trim()
        ? offer.slug.trim()
        : typeof offer.id === "string" && offer.id.trim()
          ? offer.id.trim()
          : "";
    const name = typeof offer.name === "string" ? offer.name.trim() : "";
    if (!slug || !name) continue;

    const price = Number(
      offer.pricePerPersonGross ?? offer.pricePerPerson ?? offer.price ?? 0
    );

    const descParts: string[] = [];
    if (typeof offer.description === "string" && offer.description.trim()) {
      descParts.push(offer.description.trim());
    }
    if (typeof offer.durationLabel === "string" && offer.durationLabel.trim()) {
      descParts.push(`Czas: ${offer.durationLabel.trim()}`);
    }
    if (typeof offer.minGuests === "number" && offer.minGuests > 0) {
      descParts.push(`Min. ${offer.minGuests} os.`);
    }

    const offerSectionsRaw = asArray(offer.sections);
    const packageSections: CatalogPackageSection[] = [];

    for (const secRaw of offerSectionsRaw) {
      const sec = asRecord(secRaw);
      if (!sec) continue;
      const title = typeof sec.title === "string" ? sec.title.trim() : "";
      if (!title) continue;

      const items: string[] = [];
      for (const optRaw of asArray(sec.options)) {
        const opt = asRecord(optRaw);
        const optName =
          typeof opt?.name === "string"
            ? opt.name.trim()
            : typeof optRaw === "string"
              ? optRaw.trim()
              : "";
        if (optName) items.push(optName);
      }

      packageSections.push({
        title,
        servingStyle: formatServingStyle(sec.defaultServingStyle),
        pickMin: typeof sec.pickMin === "number" ? sec.pickMin : null,
        pickMax: typeof sec.pickMax === "number" ? sec.pickMax : null,
        perPersonNote:
          typeof sec.perPersonNote === "string" && sec.perPersonNote.trim()
            ? sec.perPersonNote.trim()
            : null,
        items,
      });
    }

    packages.push({
      slug,
      name,
      pricePerPerson: Number.isFinite(price) && price >= 0 ? price : 0,
      currency,
      description: descParts.join(" · "),
      sections: packageSections,
      rules: {
        ...(typeof offer.vatRate === "number" ? { vatRate: offer.vatRate } : {}),
        ...(typeof offer.durationLabel === "string"
          ? { durationLabel: offer.durationLabel }
          : {}),
        ...(typeof offer.minGuests === "number" ? { minGuests: offer.minGuests } : {}),
        ...(typeof offer.maxGuests === "number" ? { maxGuests: offer.maxGuests } : {}),
        ...(typeof offer.extraNotes === "string" ? { extraNotes: offer.extraNotes } : {}),
      },
    });
  }

  // Top-level menuSections strictly represents the regular (a la carte) menu
  const regularMenu = asRecord(root.regularMenu);
  const regularSectionMap = new Map<string, { title: string; items: Set<string> }>();

  for (const catRaw of asArray(regularMenu?.categories)) {
    const cat = asRecord(catRaw);
    if (!cat) continue;
    const title = typeof cat.name === "string" ? cat.name.trim() : "";
    if (!title) continue;
    const key = title.toLowerCase();
    if (!regularSectionMap.has(key)) {
      regularSectionMap.set(key, { title, items: new Set<string>() });
    }
    const bucket = regularSectionMap.get(key)!;
    for (const itemRaw of asArray(cat.items)) {
      const item = asRecord(itemRaw);
      if (item?.isAvailable === false) continue;
      const itemName = typeof item?.name === "string" ? item.name.trim() : "";
      if (itemName) bucket.items.add(itemName);
    }
  }

  const menuSections: CachedCatalog["menuSections"] = Array.from(
    regularSectionMap.values()
  ).map((b) => ({
    title: b.title,
    servingStyle: "",
    items: Array.from(b.items),
  }));

  return { packages, menuSections };
}
