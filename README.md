# Gastro Operations Hub & Light CRM (PWA, White-Label)

Uniwersalna, w pełni konfigurowalna aplikacja webowa (PWA, mobile-first) dla zespołów zarządzających restauracjami.

Zasada architektoniczna: **ZERO HARDCODOWANIA**. Nazwa lokalu, zespół, strefy, nazwa systemu POS, cenniki pakietów, tryby zadatków, modele AI oraz szablony procesów cyklicznych są przechowywane w bazie danych i edytowalne z poziomu panelu **Ustawienia („Mózg Lokalu”)**.

---

## Najważniejsze moduły

- **Radar (`/`)** — kolejka zwykłych rezerwacji do przepisania do zewnętrznego POS, pilne zapytania i zgłoszone zadatki (`Potwierdź wpłatę ✓`), zadania na dziś/przeterminowane oraz **Strefa Zombie** (*Biorę dziś* / *+7 dni* / *Archiwizuj*).
- **Lejek CRM (`/leads`, `/leads/[id]`)** — podział na **Strefę Wewnętrzną** (deterministyczny kalkulator TypeScript, detekcja kolizji stref, auto-flaga `isExclusiveBuyout`, 4-stanowy zadatek, `InternalNote`) i **Strefę Klienta** (wątek mailowy, szkice AI, twarda blokada read-only lub wysyłka z Gmaila).
- **Menu i Realizacja** — edytor hybrydowy, parser AI z limitami `pickMin/pickMax`, zatwierdzanie diffów (`pendingMenuDiffJson`), publiczny link klienta `/wybor-menu/[token]` oraz widoki druku A4 (`print-beo`, `print-guest-menu`).
- **Tablica (`/board`)** — Kanban 4-kolumnowy, checklista, `InternalNote`, widget aktywnych `ProcessInstance` uruchamianych z szablonów `ProcessTemplate` oraz auto-zadanie przy `CONFIRMED` + `isExclusiveBuyout`.
- **Kalendarz (`/calendar`)** — wspólny widok imprez i zadań z opcjonalnym 1-way sync do Google Calendar.
- **Ustawienia (`/settings`)** — pełna konfiguracja `WorkspaceConfig`, **Katalog & Oferty** (sync JSON lub CRUD), **Zespół**, **Strefy**, **Szablony procesów**, **Integracje** (OAuth skrzynki z szyfrowaniem AES-256-GCM), **Powiadomienia Web Push (VAPID)** oraz **Logi cronów i synchronizacji**.
- **Formularz QR (`/report/[secretSlug]`)** — zgłaszanie usterek/braków przez personel bez logowania (ze zdjęciem).

---

## Szybki start lokalny (Docker + Next.js)

```bash
cp .env.example .env
# Uzupełnij w .env co najmniej AUTH_SECRET, INTEGRATION_ENCRYPTION_KEY i (opcjonalnie) klucze Google / Gemini / VAPID

docker compose up -d postgres
npm install
npx prisma db push
npx prisma generate
npx prisma db seed
npm run dev
```

Aplikacja będzie dostępna pod `http://localhost:3000`.

### Presety seeda (`SEED_PRESET`)
- `SEED_PRESET="minimal"` — neutralny lokal startowy („Moja Restauracja”, 1 administrator, 1 strefa).
- `SEED_PRESET="bistro-poleczka"` — opcjonalny przykładowy preset startowy opisany w `SPEC.md`.

Domyślne hasło dev dla kont utworzonych przez seed pochodzi z `SEED_DEFAULT_PASSWORD` (domyślnie `dev12345`). Prywatne adresy e-mail można podstawić przez `SEED_USER_EMAILS`.

---

## Wdrożenie produkcyjne (Docker Compose)

```bash
# Upewnij się, że w .env ustawiono bezpieczne AUTH_SECRET, INTEGRATION_ENCRYPTION_KEY, CRON_SECRET, WEBHOOK_API_KEY
docker compose --profile prod up -d --build
```

Po starcie uruchom jednorazowo synchronizację schematu w kontenerze (lub z maszyny z dostępem do bazy):

```bash
npx prisma db push
# opcjonalnie przy pierwszym wdrożeniu:
SEED_PRESET=minimal npx prisma db seed
```

### Healthcheck
Endpoint `GET /api/health` sprawdza połączenie z PostgreSQL (`SELECT 1`) i zwraca `200 { ok: true, db: "up" }` lub `503`.

> **HTTPS:** Web Push (VAPID), Service Worker, mikrofon (`MediaRecorder` Voice-to-Task) oraz produkcyjne OAuth wymagają HTTPS (np. reverse proxy Caddy / Nginx / Traefik / Cloudflare).

---

## Konfiguracja autoryzacji (Decoupled Auth)

Tożsamość użytkowników jest rozdzielona od integracji skrzynki lokalu:

1. **Logowanie użytkowników (invite-only):**
   - Podstawowo: **e-mail + hasło** (`bcryptjs`). Logują się wyłącznie aktywne rekordy w tabeli `User` (`isActive = true`).
   - Opcjonalnie: Google OAuth — pojawia się wyłącznie gdy ustawione są obie zmienne `AUTH_GOOGLE_ID` i `AUTH_GOOGLE_SECRET`. Żąda **wyłącznie** `openid email profile` (bez dostępu do Gmaila ani Kalendarza).
   - `ALLOWED_EMAILS` służy do bootstrapu pierwszego administratora przy logowaniu Google.

2. **Integracja skrzynki i kalendarza lokalu (`WorkspaceIntegration`):**
   - Wygeneruj 32-bajtowy klucz szyfrowania AES-256-GCM:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
     i wklej jako `INTEGRATION_ENCRYPTION_KEY`.
   - Utwórz klienta OAuth w Google Cloud Console, włącz **Gmail API** oraz **Google Calendar API**, dodaj Redirect URI:
     ```text
     https://TWOJA-DOMENA/api/integrations/google/callback
     ```
   - Uzupełnij w `.env`: `GOOGLE_WORKSPACE_CLIENT_ID` oraz `GOOGLE_WORKSPACE_CLIENT_SECRET`.
   - W aplikacji wejdź w **Ustawienia → Integracje** i kliknij **Podłącz konto Google Workspace**.

### Twarda blokada wysyłania maili (tryb Read-Only)
Domyślnie wysyłanie maili z aplikacji jest **wyłączone** w 3 warstwach:
1. `.env`: `DISABLE_EMAIL_SENDING="true"` (nadrzędna blokada — wyłącza wysyłkę nawet jeśli w bazie włączono toggle).
2. OAuth scope: przy zablokowanej wysyłce integracja żąda **wyłącznie** `gmail.readonly` (zamiast `gmail.modify`).
3. Backend & UI: `POST /api/leads/[id]/reply` oraz `GmailApiProvider.sendReply()` zwracają `403`, a UI pokazuje przyciski **Kopiuj szkic** oraz **Otwórz w Gmailu**.

Aby włączyć wysyłanie, ustaw `DISABLE_EMAIL_SENDING="false"`, włącz przełącznik w **Ustawienia → Integracje** oraz **odłącz i podłącz ponownie** konto Google.

---

## Web Push (VAPID) i instalacja PWA

Aplikacja korzysta **wyłącznie** z Web Push (VAPID + Service Worker `public/sw.js`).

1. Wygeneruj parę kluczy VAPID:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Wpisz do `.env`:
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT="mailto:kontakt@twojalokal.pl"`
3. Instalacja na telefonach:
   - **Android Chrome:** otwórz stronę po HTTPS → *Zainstaluj aplikację / Dodaj do ekranu głównego* → włącz powiadomienia w **Ustawienia → Powiadomienia & System**.
   - **iOS Safari (16.4+):** otwórz w Safari → **Udostępnij → Dodaj do ekranu początkowego** → uruchom aplikację z ikony na ekranie głównym → włącz powiadomienia w Ustawieniach.

---

## Konfiguracja AI (Gemini)

W `.env` ustaw:
```env
GEMINI_API_KEY="..."
GEMINI_MODEL_FAST="gemini-3.5-flash-lite"
GEMINI_MODEL_DRAFT="gemini-3.5-flash-lite"
GEMINI_MIN_DELAY_MS="4500"
GMAIL_SYNC_BATCH_SIZE="5"
GMAIL_INITIAL_LOOKBACK_DAYS="7"
AI_AUTO_DRAFT_ON_SYNC="false"
```

- Modele `aiModelFast` i `aiModelDraft` można zmieniać także z poziomu **Ustawienia → Lokal & Konfiguracja**.
- **Ważne:** dla `gemini-3.5-flash-lite` SDK celowo **nie przekazuje** parametrów `temperature`, `topP`, `topK`, `frequencyPenalty` ani `presencePenalty`.
- Ochrona limitu Free Tier (15 RPM): deduplikacja po `ProcessedEmail` (spam nie wraca do AI), domyślny batch 5 maili, lookback 7 dni przy pierwszym syncu, pacing 4.5s oraz graceful partial sync przy błędzie `429` (bez zmiany statusu integracji OAuth).

---

## Harmonogram Cronów

Wywołuj endpointy z nagłówkiem `Authorization: Bearer <CRON_SECRET>`:

```cron
# Synchronizacja Gmaila co 5 minut
*/5 * * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://TWOJA-DOMENA/api/cron/sync-gmail

# Poranny Radar, odnawianie zadań cyklicznych i Web Push codziennie o 08:30
30 8 * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://TWOJA-DOMENA/api/cron/daily-radar
```

Historię ostatnich 20 uruchomień (wraz z `calendar-sync`) zobaczysz w **Ustawienia → Powiadomienia & System**.

---

## Webhooki i zewnętrzne API

| Endpoint | Metoda | Autoryzacja | Opis |
| --- | --- | --- | --- |
| `/api/webhooks/website` | `POST` | `x-api-key` | `type: "TABLE_RESERVATION"` → `ReservationQueue`; `type: "EVENT_INQUIRY"` → `Lead` + AI + Web Push |
| `/api/webhooks/voip` | `GET` / `POST` | `?zd_echo=` / opcj. `ZADARMA_API_SECRET` | Nieodebrane połączenia (`NOTIFY_END`) i SMS-y (dopinane do leadów, diff menu, zadatki) |
| `/api/webhooks/tasks` | `POST` | `x-api-key` | Tworzenie zadań z zewnętrznych systemów (np. HACCP / checklisty) |
| `/api/integrations/events` | `GET` | `x-api-key` | Parametry `?from=ISO&to=ISO`; zwraca wyłącznie potwierdzone imprezy (bez `InternalNote`, finansów, maili i telefonów) |
| `/report/[secretSlug]` | Public | `qrReportSecretSlug` | Formularz zgłoszeń usterek/braków dla personelu bez logowania |
| `/wybor-menu/[token]` | Public | unikalny `clientMenuToken` | Bezpieczny widok wyboru/potwierdzenia menu dla klienta |

---

## Instrukcja adaptacji dla nowej restauracji (bez zmian w kodzie)

1. Wdróż aplikację ze zmienną `SEED_PRESET="minimal"` i ustaw `ALLOWED_EMAILS` / `SEED_DEFAULT_PASSWORD`.
2. Zaloguj się jako administrator i przejdź do **Ustawienia → Lokal & Konfiguracja**:
   - ustaw nazwę lokalu, logo, kolor motywu (aktualizuje też `manifest.webmanifest` PWA), walutę, VAT i strefę czasową,
   - wpisz nazwę używanego systemu POS (`posSystemName` — automatycznie podmieni etykiety w całym UI),
   - skonfiguruj food cost %, próg Zombie, godziny follow-up, **tryb zadatku** (`PERCENT` lub `FIXED_AMOUNT`), ID kalendarza Google oraz unikalny `qrReportSecretSlug`.
3. W zakładce **Katalog & Oferty** wybierz:
   - `EXTERNAL_URL` (podaj adres JSON i kliknij **Synchronizuj z URL** — obsługiwany jest zarówno format `{ packages, menuSections }`, jak i schemat `{ venue, regularMenu, eventOffers }`), albo
   - `INTERNAL` i dodaj pakiety (wraz z ich własnymi sekcjami menu) ręcznie.
4. W zakładce **Zespół** dodaj konta pracowników, ich hasła, role, kolory i `competenciesPrompt` dla AI.
5. W zakładce **Strefy** zdefiniuj sale/ogródki, pojemność, progi wyłączności (`exclusiveBuyoutThreshold`), koszt walk-in i flagę sezonowości.
6. W zakładce **Szablony procesów** zdefiniuj powtarzalne procesy operacyjne lokalu.
7. W zakładce **Integracje** podłącz wspólną skrzynkę Google Workspace lokalu i kliknij **Testuj połączenie**.
8. Wygeneruj kod QR prowadzący do `/report/<qrReportSecretSlug>` i powieś go na zapleczu dla zespołu.
