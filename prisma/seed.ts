import { PrismaClient, CatalogMode, TaskPriority, TaskStatus, ReservationStatus } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const prisma = new PrismaClient();

function getDefaultPasswordHash(): string {
  const defaultPassword = process.env.SEED_DEFAULT_PASSWORD || "dev12345";
  return hashPassword(defaultPassword);
}

function getSeedUserEmails(): string[] {
  return (process.env.SEED_USER_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

async function seedMinimal() {
  const firstAllowedEmail = (process.env.ALLOWED_EMAILS || "admin@example.com")
    .split(",")[0]
    ?.trim()
    .toLowerCase() || "admin@example.com";

  await prisma.workspaceConfig.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      venueName: "Moja Restauracja",
      accentColorHex: "#0f172a",
      currency: "PLN",
      defaultVatRate: 8,
      timezone: "Europe/Warsaw",
      posSystemName: "System POS",
      catalogMode: CatalogMode.INTERNAL,
      cachedCatalogJson: { packages: [], menuSections: [] },
      toneOfVoiceExamplesJson: [],
      aiModelFast: process.env.GEMINI_MODEL_FAST || "gemini-3.5-flash-lite",
      aiModelDraft: process.env.GEMINI_MODEL_DRAFT || "gemini-3.5-flash-lite",
      profitabilityRulesJson: {
        defaultFoodCostPercent: 30,
        primeTimeDays: [5, 6],
        primeTimeStartHour: 17,
        primeTimeEndHour: 23,
        defaultWalkInRevenuePerZone: 2500,
        depositPercent: 30,
        holdExpiryHours: 48,
      },
      taskCategoriesJson: ["Operacje", "Kuchnia", "Sala", "Marketing", "Administracja"],
      zombieThresholdDays: 10,
      followUpSilenceHours: 72,
    },
  });

  const defaultHash = getDefaultPasswordHash();

  await prisma.user.upsert({
    where: { email: firstAllowedEmail },
    update: {},
    create: {
      name: "Administrator",
      email: firstAllowedEmail,
      passwordHash: defaultHash,
      roleLabel: "Zarządzanie",
      isAdmin: true,
      competenciesPrompt: "Ogólne zarządzanie lokalem, rezerwacje, finanse i sprawy administracyjne.",
      colorHex: "#0f172a",
      isActive: true,
    },
  });

  await prisma.user.updateMany({
    where: { passwordHash: null },
    data: { passwordHash: defaultHash },
  });

  await prisma.zone.upsert({
    where: { name: "Sala główna" },
    update: {},
    create: {
      name: "Sala główna",
      maxCapacity: 30,
      exclusiveBuyoutThreshold: 20,
      isSeasonal: false,
      isActive: true,
      walkInOpportunityCost: 3000,
      sortOrder: 0,
    },
  });

  console.log("Seeded minimal preset.");
}

async function seedBistroPoleczka() {
  const cachedCatalog = {
    packages: [
      {
        slug: "pakiet-klasyczny",
        name: "Pakiet Klasyczny",
        pricePerPerson: 170,
        currency: "PLN",
        description: "Przystawka, zupa, danie główne, deser oraz podstawowy bufet napojów bezalkoholowych.",
        rules: { starters: 1, soups: 1, mains: 1, desserts: 1 },
      },
      {
        slug: "pakiet-rozszerzony",
        name: "Pakiet Rozszerzony",
        pricePerPerson: 190,
        currency: "PLN",
        description: "Rozszerzony zestaw z deską przystawek, wyborem dania głównego, deserem i napojami.",
        rules: { starters: 2, soups: 1, mains: 2, desserts: 1 },
      },
      {
        slug: "pakiet-premium",
        name: "Pakiet Premium",
        pricePerPerson: 210,
        currency: "PLN",
        description: "Pełna oferta okolicznościowa z kolacją na ciepło, słodkim stołem i serwisem barmańskim.",
        rules: { starters: 2, soups: 1, mains: 2, desserts: 2 },
      },
    ],
    menuSections: [
      {
        title: "Przystawki",
        servingStyle: "Patery na stół",
        items: ["Tatar wołowy", "Carpaccio z buraka z kozim serem", "Deska serów i wędlin"],
      },
      {
        title: "Zupy",
        servingStyle: "Talerzowo",
        items: ["Rosół z makaronem domowym", "Krem z pieczonego pomidora"],
      },
      {
        title: "Dania główne",
        servingStyle: "Talerzowo / półmiski",
        items: ["Policzki wołowe w winie", "Łosoś pieczony z ziołami", "Risotto z borowikami (wege)"],
      },
      {
        title: "Desery",
        servingStyle: "Talerzowo",
        items: ["Sernik baskijski", "Panna cotta z musem malinowym"],
      },
    ],
  };

  await prisma.workspaceConfig.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      venueName: "Bistro Poleczka",
      accentColorHex: "#1e293b",
      currency: "PLN",
      defaultVatRate: 8,
      timezone: "Europe/Warsaw",
      posSystemName: "GoPOS",
      catalogMode: CatalogMode.EXTERNAL_URL,
      externalCatalogUrl: "https://example.com/api/public/catalog",
      cachedCatalogJson: cachedCatalog,
      cachedCatalogUpdatedAt: new Date(),
      toneOfVoiceExamplesJson: [
        "Cześć! Dziękujemy za wiadomość — chętnie przygotujemy dla Was kolację okolicznościową w naszym bistro.",
      ],
      aiModelFast: process.env.GEMINI_MODEL_FAST || "gemini-3.5-flash-lite",
      aiModelDraft: process.env.GEMINI_MODEL_DRAFT || "gemini-3.5-flash-lite",
      profitabilityRulesJson: {
        defaultFoodCostPercent: 29,
        primeTimeDays: [5, 6],
        primeTimeStartHour: 17,
        primeTimeEndHour: 23,
        defaultWalkInRevenuePerZone: 3500,
        depositPercent: 30,
        holdExpiryHours: 48,
      },
      taskCategoriesJson: [
        "Operacje",
        "Kuchnia",
        "Sala",
        "Bar",
        "Marketing",
        "IT & POS",
        "Finanse",
        "Eventy",
      ],
      zombieThresholdDays: 10,
      followUpSilenceHours: 72,
    },
  });

  // Optional private email overrides via SEED_USER_EMAILS (comma-separated) or ALLOWED_EMAILS
  const firstAllowed = (process.env.ALLOWED_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)[0];
  const seedEmails = getSeedUserEmails();
  const mateuszEmail = seedEmails[0] || firstAllowed || "mateusz@bistropoleczka.local";
  const cycuEmail = seedEmails[1] || "cycu@bistropoleczka.local";
  const polaEmail = seedEmails[2] || "pola@bistropoleczka.local";

  const defaultHash = getDefaultPasswordHash();

  const mateusz = await prisma.user.upsert({
    where: { email: mateuszEmail },
    update: {},
    create: {
      name: "Mateusz",
      email: mateuszEmail,
      passwordHash: defaultHash,
      roleLabel: "Sala / IT / Finanse",
      isAdmin: true,
      competenciesPrompt:
        "Zarządzanie salą, system POS (GoPOS), strona internetowa, IT, finanse, faktury, zadatki, koncesja alkoholowa, formalności i umowy.",
      colorHex: "#1d4ed8",
      isActive: true,
    },
  });

  const cycu = await prisma.user.upsert({
    where: { email: cycuEmail },
    update: {},
    create: {
      name: "Cycu",
      email: cycuEmail,
      passwordHash: defaultHash,
      roleLabel: "Marketing / Bar / Eventy",
      isAdmin: true,
      competenciesPrompt:
        "Marketing, social media, grafiki, druk kart menu, bar, alkohole, eventy, kontakt z gośćmi i szkolenia zespołu sali.",
      colorHex: "#0f766e",
      isActive: true,
    },
  });

  const pola = await prisma.user.upsert({
    where: { email: polaEmail },
    update: {},
    create: {
      name: "Pola",
      email: polaEmail,
      passwordHash: defaultHash,
      roleLabel: "Kuchnia / Menu / Alergeny",
      isAdmin: false,
      competenciesPrompt:
        "Kuchnia, tworzenie i modyfikacja kart menu, receptury, food cost, diety specjalne, alergeny, zamówienia spożywcze i zatwierdzanie dań customowych na eventy.",
      colorHex: "#b45309",
      isActive: true,
    },
  });

  await prisma.user.updateMany({
    where: { passwordHash: null },
    data: { passwordHash: defaultHash },
  });

  await prisma.zone.upsert({
    where: { name: "Sala" },
    update: {},
    create: {
      name: "Sala",
      maxCapacity: 20,
      exclusiveBuyoutThreshold: 15,
      isSeasonal: false,
      isActive: true,
      walkInOpportunityCost: 3500,
      sortOrder: 0,
    },
  });

  await prisma.zone.upsert({
    where: { name: "Patio" },
    update: {},
    create: {
      name: "Patio",
      maxCapacity: 20,
      exclusiveBuyoutThreshold: null,
      isSeasonal: true,
      isActive: true,
      walkInOpportunityCost: 2000,
      sortOrder: 1,
    },
  });

  const templateSteps = [
    {
      title: "Propozycja nowych dań i lista alergenów",
      description: "Przygotowanie sezonowych pozycji, kalkulacji food cost oraz oznaczeń alergenów.",
      offsetDays: -14,
      defaultOwnerUserId: pola.id,
      category: "Kuchnia",
      priority: TaskPriority.NORMAL,
    },
    {
      title: "Finalna akceptacja menu i wycena",
      description: "Weryfikacja marży, cen sprzedaży i spójności oferty z kuchnią.",
      offsetDays: -10,
      defaultOwnerUserId: mateusz.id,
      category: "Finanse",
      priority: TaskPriority.NORMAL,
    },
    {
      title: "Projekt graficzny nowej karty i zapowiedzi SM",
      description: "Skład kart do druku oraz przygotowanie materiałów promocyjnych.",
      offsetDays: -7,
      defaultOwnerUserId: cycu.id,
      category: "Marketing",
      priority: TaskPriority.NORMAL,
    },
    {
      title: "Aktualizacja pozycji w GoPOS i na stronie WWW",
      description: "Wprowadzenie nowych produktów, cen, modyfikatorów i alergenów w systemie POS.",
      offsetDays: -3,
      defaultOwnerUserId: mateusz.id,
      category: "IT & POS",
      priority: TaskPriority.URGENT,
    },
    {
      title: "Druk kart menu i briefing zespołu sali",
      description: "Odebranie wydruków oraz omówienie nowości i pairingów z obsługą.",
      offsetDays: -2,
      defaultOwnerUserId: cycu.id,
      category: "Sala",
      priority: TaskPriority.URGENT,
    },
  ];

  const menuTemplate = await prisma.processTemplate.upsert({
    where: { name: "Zmiana Karty (Cykl 6 tyg.)" },
    update: {},
    create: {
      name: "Zmiana Karty (Cykl 6 tyg.)",
      description: "Powtarzalny proces wdrażania nowej karty menu od propozycji kuchni po szkolenie zespołu.",
      defaultRecurrenceDays: 42,
      stepsJson: templateSteps,
    },
  });

  // Seed one active process instance only if none exist yet
  const existingInstances = await prisma.processInstance.count();
  if (existingInstances === 0) {
    const targetDate = addDays(new Date(), 18);
    const instance = await prisma.processInstance.create({
      data: {
        templateId: menuTemplate.id,
        name: "Karta Wiosna #1",
        targetDate,
        status: "ACTIVE",
      },
    });

    await prisma.task.createMany({
      data: templateSteps.map((step, idx) => ({
        title: step.title,
        description: step.description,
        status: idx === 0 ? TaskStatus.DONE : idx === 1 ? TaskStatus.IN_PROGRESS : TaskStatus.TODO,
        priority: step.priority,
        category: step.category,
        ownerId: step.defaultOwnerUserId,
        dueDate: addDays(targetDate, step.offsetDays),
        processInstanceId: instance.id,
        lastActivityAt: new Date(),
      })),
    });
  }

  // Seed one sample stale "zombie" task and one pending POS reservation for immediate demo UX
  const existingTasks = await prisma.task.count({ where: { processInstanceId: null } });
  if (existingTasks === 0) {
    await prisma.task.createMany({
      data: [
        {
          title: "Sprawdzić ofertę dostawcy kawy na nowy kwartał",
          description: "Porównać ceny ziaren i warunki serwisu ekspresu.",
          status: TaskStatus.TODO,
          priority: TaskPriority.NORMAL,
          category: "Operacje",
          ownerId: mateusz.id,
          dueDate: new Date(),
          lastActivityAt: addDays(new Date(), -14),
        },
        {
          title: "Zamówić zapas szkła do koktajli",
          description: "Brakuje 12 szklanek typu coupe po ostatnim weekendzie.",
          status: TaskStatus.TODO,
          priority: TaskPriority.URGENT,
          category: "Bar",
          ownerId: cycu.id,
          dueDate: new Date(),
          lastActivityAt: new Date(),
        },
      ],
    });
  }

  const existingReservations = await prisma.reservationQueue.count();
  if (existingReservations === 0) {
    await prisma.reservationQueue.create({
      data: {
        guestName: "Anna Nowak",
        guestPhone: "+48 500 100 200",
        guestEmail: "anna.nowak@example.com",
        reservationDate: addDays(new Date(), 2),
        guestCount: 4,
        notes: "Stolik blisko okna, prośba o krzesełko dziecięce.",
        status: ReservationStatus.PENDING_POS,
      },
    });
  }

  console.log("Seeded preset: Bistro Poleczka.");
}

async function main() {
  const preset = (process.env.SEED_PRESET || "bistro-poleczka").trim().toLowerCase();
  console.log(`Running Prisma seed with preset: ${preset}`);

  if (preset === "minimal") {
    await seedMinimal();
  } else {
    await seedBistroPoleczka();
  }
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
