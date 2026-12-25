import type {
  ExtraCharge,
  LeadCollisionRef,
  LeadEconomicsResult,
  PackageEconomicsItem,
  WorkspaceConfigDTO,
  ZoneDTO,
} from "@/lib/types";

// ============================================================
// 100% DETERMINISTIC TYPESCRIPT CALCULATOR (ZERO LLM MATH)
// ============================================================

export interface SameDayLeadInput {
  id: string;
  clientName: string;
  zoneId: string | null;
  zoneName: string | null;
  guestCount: number | null;
  status: string;
  isExclusiveBuyout: boolean;
}

export interface CalculateLeadEconomicsInput {
  config: WorkspaceConfigDTO;
  zones: ZoneDTO[];
  zoneId: string | null;
  guestCount: number | null;
  eventDate: Date | null;
  eventTimeSlot?: string | null;
  agreedPricePerPerson?: number | null;
  sameDayLeads: SameDayLeadInput[];
  excludeLeadId?: string;
}

const ACTIVE_COLLISION_STATUSES = new Set([
  "NEW",
  "CONSULTATION",
  "OFFER_SENT",
  "CONFIRMED",
]);

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseStartHour(eventTimeSlot: string | null | undefined, eventDate: Date | null): number | null {
  if (eventTimeSlot) {
    const match = eventTimeSlot.match(/(\d{1,2})(?::(\d{2}))?/);
    if (match) {
      const hour = Number(match[1]);
      if (hour >= 0 && hour <= 23) return hour;
    }
  }
  if (eventDate && !Number.isNaN(eventDate.getTime())) {
    const h = eventDate.getHours();
    if (h > 0 || eventDate.getMinutes() > 0) return h;
  }
  return null;
}

export function checkIsExclusiveBuyout(
  zone: Pick<ZoneDTO, "exclusiveBuyoutThreshold"> | null | undefined,
  guestCount: number | null | undefined
): boolean {
  if (!zone || zone.exclusiveBuyoutThreshold == null || !guestCount) return false;
  return guestCount >= zone.exclusiveBuyoutThreshold;
}

export function calculateLeadEconomics(
  input: CalculateLeadEconomicsInput
): LeadEconomicsResult {
  const { config, zones, zoneId, guestCount, eventDate, eventTimeSlot, agreedPricePerPerson } =
    input;
  const rules = config.profitabilityRulesJson;
  const guests = Math.max(0, guestCount ?? 0);
  const vatRate = config.defaultVatRate;
  const foodCostPercent = rules.defaultFoodCostPercent;
  const depositMode = rules.depositMode ?? "PERCENT";
  const depositPercent = rules.depositPercent;
  const depositFixedAmount = rules.depositFixedAmount ?? 0;

  const selectedZone = zoneId ? zones.find((z) => z.id === zoneId) ?? null : null;
  const activeZones = zones.filter((z) => z.isActive);
  const otherActiveZonesCount = selectedZone
    ? activeZones.filter((z) => z.id !== selectedZone.id).length
    : Math.max(0, activeZones.length - 1);

  const isExclusiveBuyout = checkIsExclusiveBuyout(selectedZone, guests);
  const capacityExceeded = Boolean(
    selectedZone && guests > 0 && guests > selectedZone.maxCapacity
  );

  // Prime-time evaluation (0 = Sunday ... 6 = Saturday)
  let isPrimeTime = false;
  if (eventDate && !Number.isNaN(eventDate.getTime())) {
    const dayOfWeek = eventDate.getDay();
    const isPrimeDay = rules.primeTimeDays.includes(dayOfWeek);
    const startHour = parseStartHour(eventTimeSlot, eventDate);
    if (isPrimeDay) {
      if (startHour === null) {
        isPrimeTime = true;
      } else {
        isPrimeTime =
          startHour >= rules.primeTimeStartHour && startHour <= rules.primeTimeEndHour;
      }
    }
  }

  // Same-day collision detection per zoneId
  const relevantLeads = input.sameDayLeads.filter(
    (l) => l.id !== input.excludeLeadId && ACTIVE_COLLISION_STATUSES.has(l.status)
  );

  const conflictingLeads: LeadCollisionRef[] = [];
  const concurrentLeads: LeadCollisionRef[] = [];

  for (const other of relevantLeads) {
    if (zoneId && other.zoneId === zoneId) {
      conflictingLeads.push(other);
    } else if (other.zoneId !== zoneId || !zoneId) {
      concurrentLeads.push(other);
    }
  }

  const sameZoneCollision = conflictingLeads.length > 0;
  const concurrentEventWarning = concurrentLeads.length > 0;
  const totalConcurrentGuests =
    guests + concurrentLeads.reduce((sum, l) => sum + (l.guestCount ?? 0), 0);

  // Opportunity cost (walk-in loss mitigated if secondary zones remain open)
  const notes: string[] = [];
  const rawWalkInOpportunityCost =
    isPrimeTime || isExclusiveBuyout
      ? selectedZone?.walkInOpportunityCost ?? rules.defaultWalkInRevenuePerZone
      : 0;

  // If another active zone remains open, walk-in loss is reduced by 40%
  const mitigationFactor = otherActiveZonesCount > 0 ? 0.6 : 1;
  const walkInOpportunityCost = round2(rawWalkInOpportunityCost * mitigationFactor);

  if (capacityExceeded && selectedZone) {
    notes.push(
      `Liczba gości (${guests}) przekracza maksymalną pojemność strefy ${selectedZone.name} (${selectedZone.maxCapacity}).`
    );
  }
  if (isExclusiveBuyout && selectedZone) {
    notes.push(
      `Automatyczna flaga wyłączności: liczba gości osiągnęła próg ${selectedZone.exclusiveBuyoutThreshold} os. dla strefy ${selectedZone.name}.`
    );
  }
  if (sameZoneCollision) {
    notes.push(
      `KOLIZJA STREFY: w tym samym dniu istnieje już ${conflictingLeads.length} zapytanie/impreza w tej samej strefie.`
    );
  }
  if (concurrentEventWarning) {
    notes.push(
      `Równoległe wydarzenie w innej strefie (nie blokuje terminu). Łącznie gości tego dnia: ${totalConcurrentGuests}.`
    );
  }
  if (rawWalkInOpportunityCost > 0 && otherActiveZonesCount > 0) {
    notes.push(
      `Koszt alternatywny walk-in obniżony o 40% (${otherActiveZonesCount} dodatkowa aktywna strefa przyjmuje gości).`
    );
  }

  const buildPackageCalc = (
    slug: string,
    name: string,
    pricePerPerson: number
  ): PackageEconomicsItem => {
    const grossRevenue = round2(guests * pricePerPerson);
    const netRevenue = round2(grossRevenue / (1 + vatRate / 100));
    const estimatedFoodCost = round2(netRevenue * (foodCostPercent / 100));
    const estimatedGrossProfit = round2(netRevenue - estimatedFoodCost);
    const netProfitAfterOpportunityCost = round2(
      estimatedGrossProfit - walkInOpportunityCost
    );
    const recommendedDeposit =
      depositMode === "FIXED_AMOUNT"
        ? guests > 0
          ? round2(depositFixedAmount)
          : 0
        : round2(grossRevenue * (depositPercent / 100));

    let verdict: PackageEconomicsItem["verdict"] = "PROFITABLE";
    if (guests === 0 || netProfitAfterOpportunityCost < 0) {
      verdict = "RISK";
    } else if (
      walkInOpportunityCost > 0 &&
      netProfitAfterOpportunityCost < estimatedGrossProfit * 0.35
    ) {
      verdict = "MARGINAL";
    }

    return {
      slug,
      name,
      pricePerPerson,
      grossRevenue,
      netRevenue,
      estimatedFoodCost,
      estimatedGrossProfit,
      netProfitAfterOpportunityCost,
      recommendedDeposit,
      verdict,
    };
  };

  const packages: PackageEconomicsItem[] = config.cachedCatalogJson.packages.map((pkg) =>
    buildPackageCalc(pkg.slug, pkg.name, pkg.pricePerPerson)
  );

  if (agreedPricePerPerson != null && agreedPricePerPerson > 0) {
    packages.unshift(
      buildPackageCalc("custom-agreed", "Ustalona stawka indywidualna", agreedPricePerPerson)
    );
  }

  return {
    calculatedAt: new Date().toISOString(),
    currency: config.currency,
    guestCount: guests,
    zoneId: selectedZone?.id ?? null,
    zoneName: selectedZone?.name ?? null,
    zoneMaxCapacity: selectedZone?.maxCapacity ?? null,
    capacityExceeded,
    vatRate,
    foodCostPercent,
    depositMode,
    depositPercent,
    depositFixedAmount,
    isExclusiveBuyout,
    isPrimeTime,
    rawWalkInOpportunityCost: round2(rawWalkInOpportunityCost),
    walkInOpportunityCost,
    otherActiveZonesCount,
    sameZoneCollision,
    conflictingLeads,
    concurrentEventWarning,
    concurrentLeads,
    totalConcurrentGuests,
    packages,
    notes,
  };
}

export interface SettlementResult {
  baseTotal: number;
  extrasTotal: number;
  grandTotal: number;
  depositPaid: number;
  depositDeclared: number;
  balanceDue: number;
}

export function calculateSettlement(
  guestCount: number | null | undefined,
  agreedPricePerPerson: number | null | undefined,
  extraCharges: ExtraCharge[],
  depositAmount: number | null | undefined,
  depositStatus: "NOT_REQUIRED" | "PENDING" | "REPORTED_BY_CLIENT" | "VERIFIED"
): SettlementResult {
  const guests = Math.max(0, guestCount ?? 0);
  const price = Math.max(0, agreedPricePerPerson ?? 0);
  const baseTotal = round2(guests * price);
  const extrasTotal = round2(
    extraCharges.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  );
  const grandTotal = round2(baseTotal + extrasTotal);
  const dep = Math.max(0, depositAmount ?? 0);
  const depositPaid = depositStatus === "VERIFIED" ? dep : 0;
  const depositDeclared =
    depositStatus === "REPORTED_BY_CLIENT" ? dep : 0;
  const balanceDue = round2(Math.max(0, grandTotal - depositPaid));

  return {
    baseTotal,
    extrasTotal,
    grandTotal,
    depositPaid,
    depositDeclared,
    balanceDue,
  };
}
