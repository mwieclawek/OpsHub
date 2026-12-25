# SPEC.md — Gastro Operations Hub & Light CRM (PWA, White-Label / Config-Driven)

Uniwersalna, w pełni konfigurowalna aplikacja webowa (PWA, mobile-first) dla zespołów zarządzających restauracjami. Łączy tablicę operacyjną z detektorem „zadań-zombie”, silnik szablonów procesów cyklicznych, lekki CRM z integracją Gmaila i asystentem AI (Gemini), obsługę imprez okolicznościowych z drukowanym „Kwitem” (BEO) oraz kolejkę zwykłych rezerwacji do przepisania do zewnętrznego systemu POS.

> **Zasada architektoniczna (ZERO HARDCODOWANIA):**
> W kodzie aplikacji, schemacie bazy (enumach) oraz interfejsie **nie wolno** zaszywać na sztywno nazwy konkretnego lokalu, imion pracowników, nazw stref (np. Sala/Patio), konkretnych cen pakietów, nazwy systemu POS ani sztywnego procesu „zmiany karty co 6 tygodni”. Wszystkie te elementy są danymi w bazie, edytowalnymi z poziomu panelu Ustawień. Konfiguracja „Bistro Poleczka” istnieje wyłącznie jako opcjonalny plik seeda (`prisma/seed.ts`).

---

## 1. Stack technologiczny i architektura

- **Framework:** Next.js 15+ (App Router), TypeScript, Tailwind CSS, shadcn/ui, Lucide Icons.
- **PWA & Powiadomienia:** Dynamiczny `manifest.json` (pobierający nazwę i kolor motywu z `WorkspaceConfig`), ikony pod iOS Safari i Android Chrome, Service Worker (`sw.js`) z obsługą **Web Push (VAPID, biblioteka `web-push`)**.
- **Baza danych:** PostgreSQL + Prisma ORM (dołączony `docker-compose.yml` pod lokalny dev i produkcję).
- **Autoryzacja (Decoupled Auth — Invite-Only):** Auth.js (NextAuth v5) rozdzielający tożsamość użytkownika od integracji lokalu:
  - **Logowanie użytkownika:** wyłącznie **Credentials (e-mail + hasło, `bcryptjs`)** ORAZ opcjonalny **Google OAuth** (aktywny tylko gdy ustawione są `AUTH_GOOGLE_ID` i `AUTH_GOOGLE_SECRET`) z podstawowymi scope'ami WYŁĄCZNIE `openid email profile` (tryb External, bez weryfikacji Google). Brak scope'ów Gmail/Calendar w logowaniu użytkownika!
  - Dostęp ograniczony (invite-only) do aktywnych użytkowników w tabeli `User` (`isActive = true`, z opcją `ALLOWED_EMAILS` dla bootstrapu pierwszego administratora).
  - **Integracja ze skrzynką i kalendarzem lokalu (`WorkspaceIntegration`):** osobny flow OAuth w panelu **Ustawienia → Integracje** (tylko `ADMIN`) z osobnymi kluczami `GOOGLE_WORKSPACE_CLIENT_ID` / `GOOGLE_WORKSPACE_CLIENT_SECRET`, scope'ami `gmail.modify`, `calendar.events`, `email` oraz szyfrowaniem tokenów **AES-256-GCM** (`INTEGRATION_ENCRYPTION_KEY`). Nie modyfikuje sesji użytkownika.
- **AI:** `@google/genai`, konfigurowalne modele w `WorkspaceConfig` / `.env`:
  - `aiModelFast` (domyślnie `GEMINI_MODEL_FAST="gemini-3.5-flash-lite"` — triage maili, ekstrakcja JSON, parsowanie potwierdzeń PDF, Voice-to-Task),
  - `aiModelDraft` (domyślnie `GEMINI_MODEL_DRAFT="gemini-3.5-flash-lite"`, z możliwością zmiany w UI np. na `gemini-3.8-flash` lub `gemini-helium`).
  - **Ważne dla `gemini-3.5-flash-lite`:** NIE przekazywać w SDK parametrów `temperature`, `topP`, `topK`, `frequencyPenalty` ani `presencePenalty` (rzucają błędem API).
- **Katalog ofert i menu (Hybrydowe źródło prawdy):** System obsługuje dwa tryby (przełączane w Ustawieniach):
  1. **Zewnętrzny sync:** cykliczne pobieranie JSON-a z podanego URL (np. `/api/public/catalog` ze strony restauracji).
  2. **Zarządzanie wewnętrzne:** pełny CRUD pakietów okolicznościowych i menu w panelu Ustawień (dla lokali bez własnego API).

---

## 2. Model danych (Prisma Schema — w pełni dynamiczny)

### 2.1. `WorkspaceConfig` (Singleton — „Mózg Lokalu”, edytowalny z UI)
- **Branding & Lokal:** `venueName` (np. „Bistro Poleczka”), `logoUrl?`, `accentColorHex`, `currency` (domyślnie `PLN`), `defaultVatRate` (domyślnie `8`), `timezone` (domyślnie `Europe/Warsaw`).
- **Nazewnictwo zewnętrznego POS:** `posSystemName` (np. „GoPOS”, „POSbistro” — używane dynamicznie w UI kolejki rezerwacji).
- **Katalog i AI:** `catalogMode` (`EXTERNAL_URL` | `INTERNAL`), `externalCatalogUrl?`, `cachedCatalogJson`, `cachedCatalogUpdatedAt?`, `toneOfVoiceExamplesJson` (przykładowe maile lokalu do few-shot promptingu), `aiModelFast` (domyślnie `gemini-3.5-flash-lite`), `aiModelDraft` (domyślnie `gemini-3.5-flash-lite`).
- **Ekonomia:** `profitabilityRulesJson` (konfigurowalne: domyślny food cost %, dni/godziny prime-time, szacowany obrót walk-in na stolik/strefę, zasady zadatków, domyślny czas wygasania wstępnej blokady w godzinach).
- **Systemowe:** `sharedGoogleCalendarId?`, `zombieThresholdDays` (domyślnie 10), `followUpSilenceHours` (domyślnie 72), `qrReportSecretSlug`, `lastGmailSyncAt?`, `lastRadarCronAt?`.

### 2.2. `User` i `PushSubscription`
- `User`: `id`, `name`, `email` (unique), `passwordHash?` (bcrypt), `roleLabel` (dowolny tekst, np. „Kuchnia”, „Sala”), `isAdmin` (Boolean), `competenciesPrompt` (opis dla AI, jakie maile i tematy kierować do tej osoby), `colorHex`, `avatarUrl?`, `isActive` (Boolean).
- `PushSubscription`: `id`, `userId`, `endpoint` (unique), `p256dh`, `auth`, `userAgent`, `createdAt`.

### 2.3. `Zone` (Dynamiczne strefy lokalu — zamiast zahardcodowanych enumów)
- Pozwala dowolnemu lokalowi zdefiniować własne przestrzenie (np. „Sala główna”, „Patio”, „Sala VIP”, „Ogródek”).
- Pola: `id`, `name`, `maxCapacity` (Int), `exclusiveBuyoutThreshold` (Int? — od ilu osób automatycznie oznacza imprezę jako zamkniętą), `isSeasonal` (Boolean), `isActive` (Boolean — przełącznik sezonowy w UI), `walkInOpportunityCost` (Decimal? — szacowany utracony obrót w prime-time przy zamknięciu strefy), `sortOrder` (Int).

### 2.4. `ProcessTemplate` i `ProcessInstance` (Uniwersalny silnik procesów cyklicznych)
- Zastępuje sztywny „cykl zmiany karty”. W UI można tworzyć dowolne szablony (np. „Zmiana karty co 6 tygodni”, „Przygotowanie do sezonu”, „Inwentaryzacja kwartalna”).
- `ProcessTemplate`: `id`, `name`, `description?`, `defaultRecurrenceDays` (Int? — np. 42), `stepsJson` (tablica kroków: `{ title, description?, offsetDays (np. -14, -7, -2), defaultOwnerUserId?, category, priority }`).
- `ProcessInstance`: `id`, `templateId`, `name` (np. „Karta Wiosna #2”), `targetDate` (DateTime — data premiery/finału), `status` (`ACTIVE` | `COMPLETED`), `tasks[]`.

### 2.5. `ReservationQueue` (Kolejka zwykłych rezerwacji ze strony do POS)
- Oddziela zwykłe rezerwacje stolików od Lejka CRM.
- Pola: `id`, `guestName`, `guestPhone`, `guestEmail?`, `reservationDate` (DateTime), `guestCount` (Int), `notes?`, `status` (`PENDING_POS` | `ENTERED_POS` | `CANCELLED`), `enteredByUserId?`, `enteredAt?`, `createdAt`.

### 2.6. `Lead` (CRM — Imprezy okolicznościowe, grupy, B2B)
- **Identyfikacja:** `id`, `source` (`GMAIL` | `WEBSITE_FORM` | `VOIP_MISSED_CALL` | `VOIP_SMS` | `MANUAL`), `status` (`NEW` | `CONSULTATION` | `OFFER_SENT` | `CONFIRMED` | `LOST` | `ARCHIVED`).
- **Własność:** `ownerId` (User), `ballInCourtUserId?` (User — u kogo aktualnie jest „piłka” do konsultacji).
- **Klient i wątek:** `clientName`, `clientEmail?`, `clientPhone?`, `gmailThreadId?`, `gmailLastMessageId?`, `subject`.
- **Parametry i strefa:** `eventDate?`, `eventTimeSlot?`, `durationLabel?`, `guestCount?`, `eventType?`, `dietaryNotes?`, `zoneId?` (relacja do `Zone`), `isExclusiveBuyout` (Boolean — auto-wyliczane na podstawie `Zone.exclusiveBuyoutThreshold`, z możliwością ręcznej zmiany).
- **AI i ekonomia:** `aiSummary`, `aiConfidence`, `aiDraftReply`, `economicsJson` (wynik deterministycznego kalkulatora).
- **Hybrydowe Menu i Realizacja:**
  - `offerTemplateSlug?`, `clientMenuToken` (String @unique), `clientMenuLinkMode` (`FORM` | `READ_ONLY_CONFIRM`), `clientMenuSubmittedAt?`.
  - `eventMenuJson`: `{ sections: [{ title, servingStyle, plannedServeTime?, items: [{ name, quantityNote?, isCustom?, requiresKitchenApproval?, kitchenNote? }] }], dietaryBreakdown: [{ label, count, notes }], beveragesAndAlcoholNotes, roomSetupNotes, missingOrDiscrepancies: string[] }`.
  - `pendingMenuDiffJson` (zmiany wykryte przez AI z nowych maili/SMS-ów — wymagają ręcznego zatwierdzenia).
- **Zadatki (4-stanowy obieg):** `depositStatus` (`NOT_REQUIRED` | `PENDING` | `REPORTED_BY_CLIENT` | `VERIFIED`), `depositAmount?`, `depositDueDate?`, `depositReportedAt?`, `depositProofNote?`, `depositVerifiedAt?`, `depositVerifiedByUserId?`, `agreedPricePerPerson?`, `extraChargesJson`.
- **Aktywność:** `offerSentAt?`, `lastActivityAt`, `nextFollowUpAt?`, `googleCalendarEventId?`, `createdAt`, `updatedAt`.

### 2.7. `LeadMessage`, `InternalNote`, `Task`
- `LeadMessage`: `id`, `leadId`, `direction` (`INBOUND` | `OUTBOUND`), `sender`, `bodyText`, `hasAttachments`, `sentAt`, `externalId`.
- `InternalNote`: `id`, `leadId?`, `taskId?`, `authorId`, `content`, `createdAt` (**NIGDY** nie wysyłane do klienta).
- `Task`: `id`, `title`, `description?`, `status` (`TODO` | `IN_PROGRESS` | `WAITING` | `DONE` | `ARCHIVED`), `waitingOn?`, `priority` (`URGENT` | `NORMAL` | `LOW`), `category` (String — konfigurowalne kategorie), `ownerId`, `dueDate?`, `lastActivityAt`, `isRecurring`, `recurrenceRule?`, `processInstanceId?`, `relatedLeadId?`, `googleCalendarEventId?`, `checklistJson`, `photoUrl?`.

### 2.8. `WorkspaceIntegration` (Poziom lokalu — tokeny zaszyfrowane AES-256-GCM)
- `id`, `provider` (`"GMAIL_OAUTH"` | `"IMAP_SMTP"`), `accountEmail`, `label?`, `encryptedAccessToken?`, `encryptedRefreshToken?`, `tokenExpiresAt?`, `scopes?`, `status` (`"CONNECTED"` | `"EXPIRED"` | `"ERROR"` | `"DISCONNECTED"`), `lastSyncAt?`, `lastError?`, `metadataJson?` (`sharedCalendarId`, `lastHistoryId`), `createdAt`, `updatedAt`.

---

## 3. Silnik AI (Konfigurowalne modele Gemini) i Deterministyczny Kalkulator

> **Zasada absolutna:** LLM nigdy nie liczy marży, VAT ani kosztów alternatywnych. AI ekstrahuje dane, klasyfikuje i pisze w stylu lokalu; matematykę wykonuje czysty TypeScript w oparciu o `WorkspaceConfig` i `Zone`.

1. **`src/lib/ai/leadProcessor.ts` (3 kroki):**
   - **Krok 1 (Triage & Ekstrakcja JSON):** Ignoruje spam/newslettery (`isSpamOrNoise`). Przypisuje `recommendedOwnerId` na podstawie aktywnych użytkowników i ich `competenciesPrompt`. Wyciąga parametry imprezy, preferowaną strefę (dopasowaną do listy aktywnych `Zone`), wybory dań i informacje o zadatku.
   - **Krok 2 (`src/lib/economics/calculator.ts` — Deterministyczny Kalkulator):**
     - Pobiera pakiety z `WorkspaceConfig.cachedCatalogJson`, stawki z `profitabilityRulesJson` oraz parametry wybranej `Zone`.
     - Liczy przychód brutto/netto i estymowany zysk po food cost dla dostępnych pakietów.
     - Wyznacza `isExclusiveBuyout` (jeśli `guestCount >= zone.exclusiveBuyoutThreshold`).
     - Sprawdza kolizje w bazie `Lead` **per `zoneId`**: jeśli w tym samym dniu jest impreza w innej aktywnej strefie, nie blokuje terminu, lecz ustawia `concurrentEventWarning: true` z łączną liczbą gości.
     - W prime-time liczy koszt alternatywny (uwzględniając aktywne strefy poboczne — np. otwarty ogródek/patio zmniejsza utratę walk-in).
   - **Krok 3 (Copywriter):** Generuje ludzki, konkretny szkic odpowiedzi na podstawie `toneOfVoiceExamplesJson`, katalogu, werdyktu kalkulatora i wykrytych braków.
2. **Hybrydowy Parser Menu i Diff (`src/lib/ai/menuParser.ts`):**
   - Mapuje treść maili/SMS-ów na `eventMenuJson` (Dopasowane / Custom z flagą akceptacji / Braki względem zasad pakietu).
   - Aktualizacje na istniejącym menu trafiają wyłącznie do `pendingMenuDiffJson` z banerem „Zatwierdź diff”.
3. **Detektor Zadatków:** Wykrywa PDF/screeny potwierdzeń przelewu oraz deklaracje tekstowe -> ustawia `REPORTED_BY_CLIENT` + Web Push.
4. **Voice-to-Task (`src/lib/ai/voiceToTask.ts`):** Audio z przeglądarki (`MediaRecorder`) -> JSON zadania z dopasowaniem do listy aktywnych `User`.

---

## 4. Integracje i endpointy API

1. **Gmail Sync (`/api/cron/sync-gmail`) & Odpisywanie (`/api/leads/[id]/reply`):** Cron co 5 min, dopinanie po `gmailThreadId`, odpisywanie z zachowaniem wątkowania (`threadId`, `In-Reply-To`, `References`).
2. **Webhook Strony (`/api/webhooks/website`, `x-api-key`):** `type: "TABLE_RESERVATION"` -> `ReservationQueue` + Web Push; `type: "EVENT_INQUIRY"` -> `leadProcessor` -> `Lead` + Web Push.
3. **Webhook VoIP / Zadarma (`/api/webhooks/voip`):** Weryfikacja `zd_echo`, obsługa nieodebranych (`NOTIFY_END`) oraz przychodzących SMS-ów.
4. **Google Calendar (1-way sync):** Eksport/aktualizacja wydarzeń z `Task` (`dueDate`) i `Lead` (`CONFIRMED`).
5. **Cron Anty-Zombie & Poranny Radar (`/api/cron/daily-radar`):** Przeterminowane zadania, zadania „Zombie”, ciche oferty, przeterminowane zadatki, odnawianie zadań cyklicznych -> spersonalizowane powiadomienia **Web Push**.
6. **Publiczny formularz QR (`/report/[secretSlug]`):** Zgłaszanie usterek/braków przez personel bez logowania (ze zdjęciem) -> `Task`.
7. **Zewnętrzne API (np. pod PlannerV2 / grafiki, `x-api-key`):**
   - `GET /api/integrations/events?from=ISO&to=ISO` — potwierdzone imprezy ze strefą i flagą wyłączności.
   - `POST /api/webhooks/tasks` — zewnętrzne tworzenie zadań (np. z checklist/HACCP).

---

## 5. UI/UX (Mobile-First PWA) i Widoki Druku

Dolny pasek nawigacji na mobile: **4 zakładki + centralny przycisk `+`** (Nowe zadanie / Podyktuj głosem / Nowy lead).

1. **Radar (Ekran startowy):** Kolejka „Do wpisania w `{posSystemName}`” (`Wpisane ✓`), Wymaga uwagi (nowe leady, nieodebrane, zgłoszone zadatki z `Potwierdź wpłatę ✓`), Moje na dziś/przeterminowane, Strefa Zombie (*Biorę dziś* / *+7 dni* / *Archiwizuj*).
2. **Lejek (CRM):** Kolumny statusów; w szczegółach wyraźny podział na **Strefę Wewnętrzną** (kalkulator, zadatek, notatki, „Przekaż piłkę”) i **Strefę Klienta** (wątek, draft AI, Wyślij z Gmaila); zakładka **Menu i Realizacja** z edytorem customowym, zatwierdzaniem diffów i opcjonalnym linkiem `/wybor-menu/[token]`.
3. **Tablica (Operacje + Procesy cykliczne):** Kanban z filtrami + widget aktywnych `ProcessInstance` (pasek postępu + przycisk „Uruchom proces z szablonu” z wyborem daty docelowej). Auto-zadanie przy `CONFIRMED` + `isExclusiveBuyout` (zablokowanie rezerwacji online + kartka na drzwi).
4. **Kalendarz & Ustawienia („Mózg Lokalu”):** Wspólny kalendarz + pełny panel administracyjny: edycja `WorkspaceConfig`, zarządzanie zespołem (`User` i ich kompetencje AI), zarządzanie strefami (`Zone` z przełącznikami sezonowymi), edytor szablonów procesów (`ProcessTemplate`), konfiguracja katalogu/ofert, status Web Push i logi synchronizacji.
5. **Widoki do druku (`@media print` — A4):**
   - **Kwit Imprezy (`/leads/[id]/print-beo`):** Czarno-biały, 1 strona A4. Nagłówek z danymi, strefą i wielkim paskiem **`IMPREZA ZAMKNIĘTA`** (jeśli dotyczy). Pogrubiona ramka **DIETY / ALERGENY**. Tabela menu ze **SPOSOBEM SERWOWANIA**. Stopka z rozliczeniem (`Suma – Zadatek = Do dopłaty`).
   - **Karta Menu na Stół (`/leads/[id]/print-guest-menu`):** Elegancka karta dla gości z nazwą lokalu z `WorkspaceConfig`, bez cen i notatek wewnętrznych.

---

## 6. Przykładowy Seed (`prisma/seed.ts` — Preset: Bistro Poleczka)

Wszystkie dane specyficzne dla Bistro Poleczka umieszczamy **wyłącznie w skrypcie seeda** (uruchamianym opcjonalnie dla instancji startowej):
- `WorkspaceConfig`: `venueName: "Bistro Poleczka"`, `posSystemName: "GoPOS"`, `catalogMode: "EXTERNAL_URL"`, przykładowe pakiety okolicznościowe 170 / 190 / 210 zł w cache na start.
- `User`: Mateusz (Sala/IT/Finanse/Koncesja), Cycu (Marketing/Bar/Eventy), Pola (Kuchnia/Menu/Alergeny) wraz z ich `competenciesPrompt`.
- `Zone`: „Sala” (`maxCapacity: 20`, `exclusiveBuyoutThreshold: 15`, `isSeasonal: false`) oraz „Patio” (`maxCapacity: 20`, `exclusiveBuyoutThreshold: null`, `isSeasonal: true`).
- `ProcessTemplate`: „Zmiana Karty (Cykl 6 tyg.)” (`defaultRecurrenceDays: 42`) z krokami T-14 (Pola), T-10 (Mateusz/Pola), T-7 (Cycu), T-3 (Mateusz — GoPOS + strona), T-2 (Cycu/Mateusz — druk + szkolenie).

---

## 7. Plan fazowy wdrożenia

- **Faza 1 (Fundament, Config-Driven UI, Auth, PWA, Tablica, Procesy, Radar, POS Queue):** Next.js + Prisma + `docker-compose.yml`, pełny dynamiczny schemat + `prisma/seed.ts` (preset Bistro Poleczka), Google OAuth, PWA + Web Push (VAPID), pełny layout mobile-first, Radar (z kolejką POS i Zombie), Tablica (Kanban + silnik `ProcessTemplate`/`ProcessInstance`), pełny panel Ustawień (CRUD dla `WorkspaceConfig`, `User`, `Zone`, `ProcessTemplate`).
- **Faza 2 (Lejek CRM, Gemini, Kalkulator, Hybrydowe Menu, Zadatki, Kwit BEO):** `gemini-2.5-flash`, deterministyczny kalkulator oparty na `Zone` i `WorkspaceConfig`, obsługa katalogu (external sync + internal CRUD), UI Lejka, Gmail Sync + odpisywanie, hybrydowy parser menu + Zatwierdź diff + `/wybor-menu/[token]`, 4-stanowe zadatki, Voice-to-Task, widoki druku A4 (`print-beo`, `print-guest-menu`).
- **Faza 3 (Webhooki, Kalendarz, Crony, QR, Zewnętrzne API):** Webhooki strony i VoIP/Zadarma, 1-way sync Google Calendar, cron `/api/cron/daily-radar` z Web Push, formularz QR `/report/[secretSlug]`, endpointy integracyjne (`/api/integrations/events`, `/api/webhooks/tasks`).
- **Faza 4 (Utwardzenie i Dokumentacja):** Obsługa błędów, odświeżanie tokenów Google, logi cronów w UI, kompletny `README.md` (wdrożenie Docker, Google OAuth, klucze VAPID, instrukcja adaptacji dla nowej restauracji).