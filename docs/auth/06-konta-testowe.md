# Środowisko i konta testowe – etap 6 (2026-11-25)

Jak podnieść od zera Keycloak z realmem `sbank`, API i bazę oraz jak przygotować konta testowe dla trzech ról. Haseł nie ma w repozytorium i nie wpisuje się ich do czatu.

## 1. Co jest w repozytorium

| Plik                              | Zawartość                                                                                                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `infra/keycloak/themes/sbank/`    | motyw strony logowania S-Bank (P-16), montowany do `/opt/keycloak/themes/sbank`; w `start-dev` zmiany widać po odświeżeniu strony                                                                            |
| `infra/keycloak/sbank-realm.json` | realm `sbank`, importowany przy pierwszym starcie (`start-dev --import-realm`): klient `sbank-app`, role, przepływy, polityki i 5 kont testowych bez haseł                                                   |
| `docker-compose.yml`              | Postgres, Keycloak (stały wystawca `http://localhost:8080`), API w trybie OIDC (`127.0.0.1:3000`), Caddy (mTLS partnerów, `8443`)                                                                            |
| `.env` (poza Gitem)               | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `KEYCLOAK_ADMIN_USERNAME`, `KEYCLOAK_ADMIN_PASSWORD`, `PARTNER_PROXY_TOKEN`, `PARTNER1_CERT_SHA256`, `PARTNER2_CERT_SHA256`. Hasła i token generuje `pnpm secrets:dev` |
| `certs/` (poza Gitem)             | CA, certyfikat serwera `partners.sbank.local`, certyfikaty `partner1`/`partner2` (potrzebne tylko Caddy)                                                                                                     |

### Ustawienia realmu po etapie 6

| Obszar                          | Wartość                                                                                                                      | Propozycja |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Adresy przekierowań `sbank-app` | `sbank://oauth/callback`, `http://localhost:8081/oauth/callback` (także po wylogowaniu); Web Origins `http://localhost:8081` | P-01       |
| Rejestracja                     | wyłączona                                                                                                                    | P-02       |
| Polityka haseł                  | `length(12) and notUsername and notEmail and passwordHistory(3)`                                                             | P-03       |
| 2FA klienta                     | podprzepływ `sbank-customer-otp` w LoA 1: rola `customer` → formularz OTP (TOTP, 6 cyfr, 30 s, HmacSHA1)                     | P-03       |
| Limit logowań                   | 5 prób → blokada 1–15 min                                                                                                    | D10        |
| Wystawca                        | `KC_HOSTNAME=http://localhost:8080`; API pobiera klucze z `http://keycloak:8080/…/certs` (`OIDC_JWKS_URL`)                   | P-04, A12  |
| Role domyślne                   | `customer` + role konsoli konta; `offline_access` usuwany po imporcie (krok 2.3)                                             | etap 3 R-5 |
| Konta                           | tabela niżej                                                                                                                 | P-05       |

### Konta testowe

| Login                             | `id` (= `sub`)                         | Role             | E-mail zweryfikowany | Wymagane akcje                                      | Powiązanie w API                                    | Scenariusze                        |
| --------------------------------- | -------------------------------------- | ---------------- | -------------------- | --------------------------------------------------- | --------------------------------------------------- | ---------------------------------- |
| `jan.kowalski@example.com`        | `c8df368e-a7d3-45d7-a5d6-f1e9ab242ab6` | `customer`       | tak                  | `UPDATE_PASSWORD`, `CONFIGURE_TOTP`                 | `client-1` (`keycloakSub` z seeda)                  | TL-01, TL-05–TL-20                 |
| `anna.nowak@example.com`          | `5b0f6a1e-3c2d-4e8f-9a7b-2d4c6e8f0a12` | `customer`       | tak                  | jak wyżej                                           | `client-2` – wiązanie przy pierwszym logowaniu (A1) | BOLA, TL-11, TL-12, odbiorca TL-16 |
| `piotr.niepowiazany`              | `9e3a7c51-8b24-4f6d-a0e1-7c5b3d9f2e48` | `customer`       | brak e-maila         | jak wyżej                                           | brak → 401                                          | TL-04a                             |
| `katarzyna.zielinska@sbank.local` | `2f8d4b6a-1e3c-4a5b-8d7f-6c9e0a2b4d13` | tylko `employee` | tak                  | `UPDATE_PASSWORD`, `webauthn-register-passwordless` | nie dotyczy                                         | TL-02, TL-21                       |
| `admin@sbank.local`               | `7a1c3e5b-9d2f-4b6a-8c0e-3f5a7b9d1c24` | tylko `admin`    | tak                  | jak wyżej                                           | nie dotyczy                                         | TL-03                              |

**Uwagi o kontach:**

- **Role tylko jawne.** Konta z importu nie dostają ról domyślnych, a API wymaga dokładnie jednej roli aplikacji (D4).
- **Piotr nie ma e-maila.** Keycloak może przy pierwszym logowaniu poprosić o uzupełnienie profilu (wymagana akcja `VERIFY_PROFILE` jest w realmie włączona). Wpisany wtedy e-mail **nie jest zweryfikowany**, więc API i tak zwróci 401 (TL-04a).

## 2. Podniesienie środowiska od zera

Wszystkie polecenia uruchamiaj w katalogu repozytorium. Na tej maszynie Docker wymaga `sg docker -c "…"`.

### 2.1. Start

```bash
pnpm secrets:dev                      # tylko gdy brakuje haseł w .env
sg docker -c "docker compose down -v" # UWAGA: usuwa dane Keycloak i bazy API tego stosu
sg docker -c "docker compose up -d --build --wait"
until curl -fs http://127.0.0.1:9000/health/ready >/dev/null; do sleep 3; done
sg docker -c "docker compose logs keycloak" | grep "Realm 'sbank' imported"
```

Import działa tylko przy pierwszym starcie na pustej bazie Keycloak (strategia `IGNORE_EXISTING`). Zmiana pliku realmu zadziała dopiero po `docker compose down -v` albo trzeba ją wprowadzić ręcznie w konsoli.

### 2.2. Baza API (migracje i seed)

Kontener API nie wykonuje migracji ani seeda (A9). Do tego historia migracji nie działa na pustej bazie: `20261111000000_init_postgres` i `20261115135902_init` tworzą te same tabele (A13, zgłoszone). Na świeżej bazie dev:

```bash
sg docker -c "docker compose exec -T api sh -c 'pnpm exec prisma db push --force-reset --skip-generate'"
sg docker -c "docker compose exec -T api sh -c 'node --experimental-strip-types prisma/seed.ts'"
```

`db push` buduje tabele bezpośrednio ze `schema.prisma`, bez historii migracji. Nadaje się tylko do lokalnej bazy dev.

### 2.3. Kroki po imporcie realmu

Keycloak przy tworzeniu realmu sam dokłada `offline_access` do roli domyślnej, nawet jeśli plik jej nie zawiera. Usuń ją:

```bash
kc() { sg docker -c "docker compose exec -T keycloak sh -c '/opt/keycloak/bin/kcadm.sh config credentials --server http://localhost:8080 --realm master --user \"\$KC_BOOTSTRAP_ADMIN_USERNAME\" --password \"\$KC_BOOTSTRAP_ADMIN_PASSWORD\" >/dev/null 2>&1 && /opt/keycloak/bin/kcadm.sh $*'"; }
kc remove-roles -r sbank --rname default-roles-sbank --rolename offline_access
kc get roles/default-roles-sbank/composites -r sbank --fields name   # oczekiwane: customer, manage-account, view-profile
```

Konta z importu nie mają tej roli niezależnie od tego kroku. Krok chroni konta zakładane później przez administratora.

### 2.4. Sprawdzenie

```bash
curl -s http://localhost:8080/realms/sbank/.well-known/openid-configuration | grep -o '"issuer":"[^"]*"'  # http://localhost:8080/realms/sbank
kc get users -r sbank --fields username,requiredActions                                                   # 5 kont
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/accounts                                    # 401 (bez tokenu)
```

## 3. Hasła tymczasowe (wykonuje właściciel)

Hasło musi spełniać politykę: co najmniej 12 znaków, różne od loginu i e-maila (hasło zawierające e-mail Keycloak przyjmie). Każdemu kontu nadaj inne hasło i nigdzie go nie zapisuj w repozytorium.

**Konsola (zalecane):**

1. `http://localhost:8080/admin/` → zaloguj się kontem administratora z `.env` (realm `master`).
2. Przełącz realm na `sbank` → Users → wybierz konto → Credentials → „Set password”.
3. Wpisz hasło dwa razy, „Temporary” = **On** → Save.

**Terminal (hasło wpisywane interaktywnie, nie trafia do historii powłoki):**

```bash
read -rs -p "Hasło tymczasowe: " PW; echo; export PW
sg docker -c "docker compose exec -T -e PW keycloak sh -c '/opt/keycloak/bin/kcadm.sh config credentials --server http://localhost:8080 --realm master --user \"\$KC_BOOTSTRAP_ADMIN_USERNAME\" --password \"\$KC_BOOTSTRAP_ADMIN_PASSWORD\" >/dev/null && /opt/keycloak/bin/kcadm.sh set-password -r sbank --username jan.kowalski@example.com --new-password \"\$PW\" --temporary'"
unset PW
```

Uwaga: `-e PW` przekazuje zmienną z bieżącej powłoki do kontenera bez wpisywania wartości w polecenie. Hasło jest jednak przez chwilę widoczne w argumentach procesu `kcadm` wewnątrz kontenera. Dla środowiska dev to akceptowalne.

Po nadaniu hasła pierwsze logowanie wymusza:

- **klient:** zmianę hasła i konfigurację OTP;
- **personel:** zmianę hasła i rejestrację klucza dostępu.

## 4. Klucz dostępu (WebAuthn) na komputerze

RP ID realmu to `localhost`. Klucz działa na `http://localhost:8080` i `http://localhost:8081`.

1. **Chrome → DevTools** (F12) → menu ⋮ → More tools → **WebAuthn**.
2. **„Enable virtual authenticator environment”** → Add authenticator:
   - Protocol: `ctap2`;
   - Transport: `internal`;
   - Supports resident keys: **tak**;
   - Supports user verification: **tak**;
   - Is user verified: **tak**.
3. **Wirtualny autentykator działa tylko przy otwartym DevTools w tej karcie** i znika po jej zamknięciu. Zarejestrowany w nim klucz przepada razem z nim. Żeby zalogować się ponownie, zarejestruj klucz jeszcze raz albo usuń go w konsoli (Users → Credentials).
4. **Alternatywy:** Windows Hello, Touch ID, klucz sprzętowy (FIDO2) albo menedżer haseł z passkeys.

## 5. Telefon z Androidem – development build (etap 11, TL-17 / TL-18)

Expo Go nie wystarczy: nie obsługuje powrotu z logowania przez `sbank://` ani biometrii w SecureStore. Potrzebny jest development build zainstalowany na telefonie.

### 5.1. Co przygotować (jednorazowo)

| Element     | Szczegóły                                                                                                                                                                                                                                                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Komputer    | ten, na którym działa stos (`docker compose`) i do którego podłączysz telefon kablem USB. Telefon łączy się z Keycloak, API i Metro przez `adb reverse` na `localhost`, czyli tak samo jak przeglądarka (ten sam wystawca, RP ID klucza `localhost`).                                                                                                      |
| Android SDK | Android Studio albo same narzędzia. Wymagane przez React Native 0.86 / Expo 57: `platform-tools` (`adb`), `platforms;android-36`, `build-tools;36.0.0`, `ndk;27.1.12297006`. Zmienna `ANDROID_HOME` (zwykle `~/Android/Sdk`) i `$ANDROID_HOME/platform-tools` w `PATH`. Bez SDK Gradle kończy się błędem `SDK location not found` (sprawdzone 2026-11-27). |
| JDK         | 17 albo 21 (Android Studio ma własny – wtedy `JAVA_HOME` na `<Android Studio>/jbr`). Systemowa Java 25 jest za nowa dla Kotlin 2.1 używanego przez React Native 0.86.                                                                                                                                                                                      |
| Telefon     | Android 9+ z **odciskiem palca** (biometria „silna”; samo rozpoznawanie twarzy w wielu telefonach jest „słabe” i nie wystarczy do Keystore). Ustawienia → Informacje o telefonie → 7 × „Numer kompilacji” → Opcje programisty → **Debugowanie USB** włączone.                                                                                              |

### 5.2. Budowanie i uruchomienie

```bash
cd /mnt/ssd/source/Sbank
adb devices                      # telefon na liście jako "device" (zaakceptuj na telefonie "Zezwolić na debugowanie USB?")
adb reverse tcp:8080 tcp:8080    # Keycloak
adb reverse tcp:3000 tcp:3000    # API
adb reverse tcp:8081 tcp:8081    # Metro (kod aplikacji)

# zatrzymaj serwer web, jeśli działa na 8081, potem:
cd app
EXPO_PUBLIC_API_MODE=live npx expo run:android --device
```

`expo run:android` tworzy projekt natywny (`app/android/`, ignorowany przez Git), buduje wersję debug, instaluje ją na wybranym telefonie i uruchamia Metro. Pierwsze budowanie trwa kilka–kilkanaście minut. Po odłączeniu kabla powtórz trzy polecenia `adb reverse`.

Jeśli `run:android` nie widzi SDK: `export ANDROID_HOME=~/Android/Sdk; export PATH=$ANDROID_HOME/platform-tools:$PATH`.

### 5.3. Scenariusze na telefonie

1. **Logowanie i propozycja biometrii (B-21):** „Zaloguj się hasłem” → Jan, hasło, OTP → powrót do aplikacji (pulpit) → okno „Odblokowanie biometrią” → **Włącz** → monit odcisku palca (Android). Bez zgody („Anuluj”) nic nie jest zapisywane.
2. **TL-17:**
   - zamknij aplikację (przełącznik aplikacji → przesuń w górę) i otwórz ponownie → przycisk **„Odblokuj biometrią”** → odcisk → pulpit bez logowania;
   - powtórz i **anuluj** monit → komunikat „Odblokowanie anulowane…”, przycisk zostaje.
3. **Rotacja:** zaloguj się, odczekaj ponad 5 min z aplikacją na pierwszym planie (odświeżenie tokenu), zamknij, odblokuj → nadal działa. Zapisany token jest podmieniany po każdej rotacji, bez monitu.
4. **TL-18:** dodaj nowy odcisk w ustawieniach telefonu → otwórz aplikację → „Odblokuj biometrią” → komunikat „Zapisana sesja nie jest już dostępna…” → zwykłe logowanie.
5. **Wylogowanie:** „Wyloguj” → zamknij i otwórz aplikację → brak przycisku odblokowania.
6. **Ustawienia (Profil):** przełącznik „Odblokowanie biometrią” – wyłączenie usuwa zapisaną sesję, włączenie pokazuje monit.
7. **TL-24 (częściowo):** `adb logcat -d | grep -iE "eyJ|refresh_token|Bearer"` → brak wyników.

Dla każdego punktu zanotuj wynik (działa / co się stało) – trafi do `05-scenariusze-testowe.md`.

### 5.4. Emulator (opcjonalnie)

Te same kroki działają na emulatorze z obrazem Google APIs: Settings → Security → Fingerprint, a palec „przykłada się” w Extended controls → Fingerprint. Uruchomienie: `npx expo run:android` (bez `--device` wybiera emulator).

## 6. Sprzątanie po testach

```bash
uid() { kc get users -r sbank -q username="$1" --fields id --format csv --noquotes; }
kc delete attack-detection/brute-force/users/$(uid jan.kowalski@example.com) -r sbank   # zdjęcie blokady (TL-05)
kc create users/$(uid jan.kowalski@example.com)/logout -r sbank                         # wylogowanie ze wszystkich sesji
kc update users/$(uid anna.nowak@example.com) -r sbank -s enabled=true                  # po TL-11
kc add-roles -r sbank --uusername anna.nowak@example.com --rolename customer            # po TL-12
kc update realms/sbank -s ssoSessionIdleTimeout=1800                                    # po TL-14
```

Pełny reset: kroki 2.1–2.3. Usuwa konta, hasła, OTP, klucze dostępu i dane API.

## 7. Zmiana względem trybu `hybrid` aplikacji

API z Compose działa teraz w trybie `AUTH_MODE=oidc` i odrzuca nagłówki `x-user-id` / `x-user-role`. Tryb `hybrid` wymaga więc API w trybie mock poza Compose: `AUTH_MODE=mock pnpm api:dev` na innym porcie albo po zatrzymaniu kontenera `api`.
