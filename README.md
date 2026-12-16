# S-Bank

Uproszczona aplikacja bankowa (web i mobile), zbudowana w celu praktycznej demonstracji poprawnie skonfigurowanych mechanizmów bezpieczeństwa w nowoczesnych aplikacjach webowych i mobilnych.

## Członkowie zespołu

| Imię i nazwisko | Główna odpowiedzialność |
| :--- | :--- |
| **Michał Pokrzywa** | Aplikacja (React Native / Expo – mobile i web) |
| **Mateusz Falfus** | Backend API (NestJS), logika biznesowa i baza danych |
| **Kacper Sikorski** | Tożsamość (Keycloak), infrastruktura Docker i CI/CD |

## Wybrany język i technologie

W całym projekcie będzie wykorzystywany język **TypeScript**.

| Część | Technologie |
| :--- | :--- |
| **Aplikacja (web, Android, iOS)** | React Native + Expo, react-native-web |
| **Backend – własne API** | Node.js + NestJS, REST API z dokumentacją OpenAPI (Swagger) |
| **Baza danych** | PostgreSQL + Prisma ORM |
| **Logowanie i tożsamość** | Keycloak |
| **Infrastruktura** | Docker Compose, Caddy |
| **CI/CD i bezpieczeństwo kodu** | GitHub Actions, CodeQL, Semgrep, Trivy, Gitleaks, Dependabot |
| **Zewnętrzne API** | NBP Web API – pobieranie aktualnych kursów walut |

## Krótki opis

S-Bank pozwala użytkownikowi założyć konto, bezpiecznie się zalogować, sprawdzić saldo oraz historię operacji, wykonać tradycyjny przelew lub szybką płatność kodem QR, a także przeliczyć kwotę po aktualnych kursach NBP. Z systemu korzystają klienci banku, pracownicy obsługi klienta (posiadający wgląd w dane w trybie tylko do odczytu) oraz administratorzy zarządzający kontami i limitami transakcyjnymi.

Główną funkcjonalnością w aplikacji jest bezpieczny przelew z własnego rachunku, serwer weryfikuje uprawnienia, stan konta oraz dzienny limit operacji, a przelewy powyżej określonej kwoty (np. 1 000 zł) wymagają dodatkowego potwierdzenia kluczem dostępu (Passkey). Główny nacisk położono na mechanizmy ochrony: uwierzytelnianie OIDC z PKCE, kontrolę dostępu po stronie serwera, bezpieczne przechowywanie sesji i ochronę ekranu na urządzeniu mobilnym, szyfrowanie ruchu oraz automatyczną analizę bezpieczeństwa kodu i kontenerów w CI/CD.

---

## Wymagania środowiskowe

- **Docker** (w wersji `>= 24.0`) oraz **Docker Compose** (w wersji `>= 2.20`)
- **Node.js** (w wersji `>= 20.x` LTS)
- **pnpm** (w wersji `>= 9.x`, np. przez `corepack enable`)

---

## Sposób instalacji

1. Sklonuj repozytorium projektu na dysk lokalny:
   ```bash
   git clone -b DSO-main [https://github.com/Cybersec-Org/S-Bank](https://github.com/Cybersec-Org/S-Bank)
   cd S-Bank
   ```

2. Wszystkie pakiety, plik konfiguracyjny `.env` oraz tabele w bazie danych PostgreSQL tworzone są automatycznie podczas uruchomienia skryptu startowego.

---

## Sposób uruchomienia

Zalecanym sposobem uruchomienia projektu jest wykonanie skryptu **`RUNME.sh`** znajdującego się w głównym katalogu repozytorium:

```bash
./RUNME.sh
```

Skrypt automatycznie skonfiguruje środowisko (`.env`), uruchomi bazę danych PostgreSQL w kontenerze Docker, utworzy tabele i wypełni je danymi startowymi (`seed.ts`), a następnie podniesie serwer API oraz odpali aplikację (`app`).

---

## Adres aplikacji

- **Backend API:** `http://localhost:3000`
- **Endpoint statusu aplikacji (Healthcheck):** `http://localhost:3000/health`
- **Dokumentacja OpenAPI (Swagger UI):** `http://localhost:3000/api`
- **Aplikacja webowa / Expo:** `http://localhost:8081`

---

## Opis endpointów

| Metoda | Ścieżka | Opis endpointu |
| :--- | :--- | :--- |
| `GET` | `/health` | Sprawdza, czy aplikacja jest uruchomiona i zwraca odpowiedni status (`200 OK`). |
| `GET` | `/public/rates` | Pobiera aktualną tabelę średnich kursów walut z zewnętrznego API NBP. |
| `GET` | `/public/convert` | Przelicza podaną kwotę (`amount`) pomiędzy wybranymi walutami (`from`, `to`). |
| `GET` | `/accounts` | Zwraca listę rachunków bankowych wraz z saldem, limitem dziennym i kwotą wykorzystaną danego dnia (`dailyUsed`). |
| `GET` | `/accounts/audit-logs` | Zwraca dziennik audytowy bezpieczeństwa z zarejestrowanymi zdarzeniami. |
| `GET` | `/accounts/{id}` | Zwraca szczegóły pojedynczego rachunku bankowego na podstawie jego identyfikatora. |
| `GET` | `/accounts/{id}/transactions` | Zwraca historię zrealizowanych transakcji dla wskazanego rachunku. |
| `PATCH` | `/accounts/{id}/limit` | Zmienia dzienny limit operacji na wskazanym rachunku bankowym. |
| `PATCH` | `/accounts/{id}/status` | Zmienia status rachunku bankowego (`ACTIVE`, `FROZEN`, `CLOSED`). |
| `POST` | `/transfers` | **Krok 1 przelewu:** Waliduje stan konta oraz limit dzienny i tworzy szkic przelewu (`DRAFT`). |
| `POST` | `/transfers/{id}/confirm` | **Krok 2 przelewu:** Zatwierdza szkic przelewu i wykonuje transfer środków pomiędzy rachunkami (`COMPLETED`). |
| `POST` | `/transfers/{id}/cancel` | **Krok 2 (alternatywny):** Anuluje utworzony wcześniej szkic przelewu (`CANCELLED`). |
| `GET` | `/customers/me` | Zwraca profil zalogowanego klienta wraz z jego rachunkami i historią transakcji. |
| `GET` | `/customers` | Wyszukuje klientów po imieniu, nazwisku, adresie e-mail lub numerze klienta (`?query=`). |
| `GET` | `/customers/{id}` | Zwraca szczegółowe dane wskazanego klienta wraz z rachunkami i historią operacji. |

---

## Przykładowe żądania

### 1. Sprawdzenie czy aplikacja jest uruchomiona (`GET /health`)
**Żądanie:**
```bash
curl -i -X GET http://localhost:3000/health
```
**Odpowiedź (`200 OK`):**
```json
{
  "status": "ok",
  "timestamp": "2026-11-11T21:57:56.684Z"
}
```

### 2. Przeliczenie kwoty po aktualnym kursie NBP (`GET /public/convert`)
**Żądanie:**
```bash
curl -X GET "http://localhost:3000/public/convert?amount=100&from=PLN&to=EUR"
```
**Odpowiedź (`200 OK`):**
```json
{
  "amount": 100,
  "fromCurrency": "PLN",
  "toCurrency": "EUR",
  "convertedAmount": 22.78,
  "exchangeRate": 0.2278,
  "effectiveDate": "2026-11-10"
}
```

### 3. Pobranie profilu, rachunków i historii operacji zalogowanego klienta (`GET /customers/me`)
**Żądanie:**
```bash
curl -X GET http://localhost:3000/customers/me \
  -H "x-user-id: client-1" \
  -H "x-user-role: CLIENT"
```
**Odpowiedź (`200 OK`):**
```json
{
  "id": "client-1",
  "firstName": "Jan",
  "lastName": "Kowalski",
  "email": "jan.kowalski@example.com",
  "customerNumber": "CUST-1001",
  "accounts": [
    {
      "id": "e9ba1e61-dda3-46e4-84e8-efe9a3bb87ef",
      "iban": "PL11102010260000140202736451",
      "ownerId": "client-1",
      "currency": "PLN",
      "balance": 5000,
      "dailyLimit": 2000,
      "status": "ACTIVE",
      "createdAt": "2026-11-11T21:57:44.280Z",
      "updatedAt": "2026-11-11T21:57:44.280Z",
      "dailyUsed": 250
    },
    {
      "id": "57380ccc-877d-45e0-a162-525779fc79f6",
      "iban": "PL22102010260000140202736452",
      "ownerId": "client-1",
      "currency": "EUR",
      "balance": 1200.5,
      "dailyLimit": 500,
      "status": "ACTIVE",
      "createdAt": "2026-11-11T21:57:44.283Z",
      "updatedAt": "2026-11-11T21:57:44.283Z",
      "dailyUsed": 0
    }
  ],
  "transactions": [
    {
      "id": "a7b4ac9f-ec52-43e7-b3ce-dd2a01fc4629",
      "operationNumber": "OP-SEED-001",
      "senderAccountId": "e9ba1e61-dda3-46e4-84e8-efe9a3bb87ef",
      "receiverAccountId": "2e8c80ff-150a-4f2a-9ea5-960496541a19",
      "receiverIban": "PL99102010260000140202736451",
      "receiverName": "Anna Nowak",
      "amount": 250,
      "currency": "PLN",
      "title": "Initial seed transfer",
      "status": "COMPLETED",
      "createdAt": "2026-11-11T21:57:44.287Z",
      "executedAt": "2026-11-11T21:57:44.286Z"
    }
  ]
}
```

---

## Testy automatyczne

Projekt posiada **47 zestawów testów automatycznych (466 przypadków)** w frameworku **Jest**, pokrywających backend API (`@sbank/api`) oraz aplikację kliencką (`@sbank/app`). 

| Moduł | Kategoria | Zestawy | Przypadki | Zakres |
| :--- | :--- | :---: | :---: | :--- |
| **`@sbank/api`** | Jednostkowe, kontrolera i bezpieczeństwa | 9 | 92 | RBAC/ABAC (CASL), autoryzacja ról (`CLIENT`, `EMPLOYEE`, `ADMIN`), walidacja OIDC/JWT i Passkey step-up (`acr=2`), blokada trybu `mock` w produkcji, mTLS i uprawnienia partnerów, ochrona BOLA, logika przelewów i limitów dziennych |
| **`@sbank/api`** | Integracyjne (PostgreSQL `sbank_test`) | 1 | 6 | Odporność na *race conditions* i *deadlocki*: jednokrotne potwierdzenie szkicu, brak przekroczenia salda i limitu dziennego przy równoległych przelewach, wyścig potwierdzenia z anulowaniem, przeciwne przelewy między parą kont, jednokrotna realizacja żądania płatności |
| **`@sbank/app`** | Jednostkowe, ekranów i bezpieczeństwa sesji | 37 | 368 | Ekrany i przepływy użytkownika (panel główny, historia, przelewy, odbiorcy, skaner QR / żądania płatności, kursy NBP, bankomaty, widoki pracownika i administratora), bezpieczne przechowywanie sesji (`secure-storage` native/web, `SessionProvider`), warstwa API (`client`, `repositories`, `problem`), walidacja IBAN, kwot i formularzy |
| **Łącznie** | — | **47** | **466** | — |

### Uruchomienie testów

**1. Testy jednostkowe i komponentowe (bez bazy danych):**

```bash
# Backend API (9 zestawów, 92 przypadki)
pnpm --filter @sbank/api test

# Aplikacja kliencka (37 zestawów, 368 przypadków)
pnpm --filter @sbank/app test --maxWorkers=2

# Raport pokrycia kodu API
pnpm --filter @sbank/api run test:cov
```

**2. Testy integracyjne API (wymagają uruchomionego kontenera `postgres` i osobnej bazy `sbank_test`):**

Testy celowo blokują uruchomienie przeciwko głównej bazie `sbank`, aby nie nadpisać danych deweloperskich.

```bash
# Jednorazowe utworzenie bazy testowej
docker exec -i s-bank-postgres-1 psql -U sbank -d postgres -c "CREATE DATABASE sbank_test;"

# Migracje i uruchomienie testów z katalogu api/
cd api
DATABASE_URL="postgresql://sbank:<POSTGRES_PASSWORD>@127.0.0.1:5432/sbank_test?schema=public" pnpm prisma migrate deploy
DATABASE_URL="postgresql://sbank:<POSTGRES_PASSWORD>@127.0.0.1:5432/sbank_test?schema=public" pnpm run test:integration
```

## Ciągła integracja (CI/CD)

### Narzędzie i lokalizacja konfiguracji

W projekcie wdrożono ciągłą integrację oraz automatyczne kontrole bezpieczeństwa z wykorzystaniem **GitHub Actions**. Pliki konfiguracyjne wszystkich pipeline'ów znajdują się w katalogu **`.github/workflows/`**:

- `.github/workflows/tests.yml` – główny pipeline CI (generowanie klienta Prisma, linting, kontrola typów, testy automatyczne, budowanie projektu),
- `.github/workflows/codeql.yml` – statyczna analiza kodu (SAST) w CodeQL dla JavaScript/TypeScript oraz GitHub Actions,
- `.github/workflows/semgrep.yml` – statyczna analiza bezpieczeństwa (SAST) w Semgrep,
- `.github/workflows/gitleaks.yml` – skanowanie repozytorium pod kątem wycieków sekretów i kluczy (Gitleaks),
- `.github/workflows/trivy.yml` – skanowanie zależności, plików konfiguracyjnych i sekretów pod kątem podatności `HIGH`/`CRITICAL` (Trivy).

### Jak działa ciągła integracja w projekcie

Pipeline'y uruchamiane są automatycznie po każdym zdarzeniu **`push`** oraz **`pull_request`** skierowanym do gałęzi **`DSO-main`**, a także mogą być wywoływane ręcznie (`workflow_dispatch`; analiza CodeQL uruchamia się dodatkowo cyklicznie według harmonogramu). Mechanizm `concurrency` automatycznie anuluje starsze, niezakończone przebiegi dla tej samej gałęzi przy kolejnych pushach.

Główny workflow jakości kodu (**`.github/workflows/tests.yml`**) wykonuje na runnerze `ubuntu-latest` (Node.js 24, pnpm 12.9.1) następujące etapy:
1. Pobranie kodu repozytorium oraz instalacja zależności (`pnpm install --frozen-lockfile`).
2. Wygenerowanie klienta bazy danych Prisma (`pnpm --filter @sbank/api exec prisma generate`).
3. Analiza stylu kodu (`pnpm lint`) i weryfikacja typów TypeScript (`pnpm typecheck`).
4. Sekwencyjne uruchomienie testów automatycznych dla backendu i aplikacji (`pnpm --filter @sbank/api test` oraz `pnpm --filter @sbank/app test --maxWorkers=2 --testTimeout=15000`) – niepowodzenie dowolnego testu przerywa pipeline i oznacza zmianę jako błędną.
5. Zbudowanie pakietów projektu (`pnpm build`) w celu potwierdzenia poprawności kompilacji.

---

## Kontrola bezpieczeństwa

### Wykorzystane narzędzia i zakres analizy

| Narzędzie (plik CI) | Co jest analizowane | Kiedy uruchamiane w CI |
| :--- | :--- | :--- |
| **CodeQL** (`codeql.yml`) | Statyczna analiza kodu (SAST) dla `javascript-typescript` oraz plików workflow (`actions`). | `push` i `pull_request` na `DSO-main` oraz cyklicznie w środy o 10:00 UTC (`00 10 * * 3`). |
| **Semgrep** (`semgrep.yml`) | Statyczna analiza bezpieczeństwa (`p/default`) plików śledzonych przez Git (TS, JS, YAML, JSON, Dockerfile, Bash). Zapisuje artefakt `semgrep.sarif`. | `push` i `pull_request` na `DSO-main` oraz ręcznie (`workflow_dispatch`). |
| **Trivy** (`trivy.yml`) | Skan systemu plików (`fs`) po instalacji zależności (`pnpm`): podatności (`vuln`), konfiguracje (`misconfig`) i sekrety (`secret`) o poziomie `HIGH`/`CRITICAL` (z `ignore-unfixed: true`). Zapisuje artefakt `trivy-results.sarif`. | `push` i `pull_request` na `DSO-main` oraz ręcznie (`workflow_dispatch`). |
| **Gitleaks** (`gitleaks.yml`) | Wykrywanie wycieków sekretów (kluczy, haseł, tokenów) w pełnej historii commitów Git (`fetch-depth: 0`, maskowanie `--redact`). | `push` i `pull_request` na `DSO-main` oraz ręcznie (`workflow_dispatch`). |

### Jak uruchomić analizy

Analizy uruchamiane są w **GitHub Actions**:
- **Automatycznie** – przy każdym `push` lub `pull_request` do gałęzi `DSO-main` (oraz według harmonogramu CRON dla CodeQL).
- **Ręcznie** – w repozytorium GitHub w zakładce **Actions** należy wybrać workflow (`Semgrep SAST`, `Trivy Security Scan` lub `Gitleaks Secret Scan`) i kliknąć **Run workflow** na gałęzi `DSO-main`.

Wyniki dostępne są w logach poszczególnych jobów, w sekcji **Artifacts** podsumowania uruchomienia (`semgrep-report`, `trivy-report` – przechowywane 30 dni) oraz w zakładce **Security → Code scanning** (CodeQL).