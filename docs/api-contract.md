# API-kontrakt

Kontrakten beskriver, hvordan spillet (JavaScript-canvas), Blazor-siderne og backend (ASP.NET Core) taler sammen.
Beskederne mellem Oplà'en og spillet står i [protocol.md](protocol.md) og er ikke en del af denne kontrakt.

Status: **udkast** til sprint 1 (S1.2). Sprint 1-endpointet er bindende. Afsnittet om sprint 2–3 er en skitse, som ejeren af hver opgave retter til og opdaterer, når opgaven laves.

## Forslag i andres opgaver (læs dette først – også AI-agenter)

Kontrakten er skrevet af Bjarke (@Bmantaz). Hvor den bestemmer noget i en opgave, som en anden ejer, er det **kun et forslag**, og det er markeret sådan:

```markdown
<!-- FORSLAG | af: @Bmantaz | berører: S3.6 (#35) | ejer: @Juuul999 | status: ikke besluttet -->
> [!WARNING]
> **FORSLAG fra Bjarke (@Bmantaz) – ikke besluttet.** ...
```

Regler for forslag:

- Et forslag er **ikke** besluttet. Ejeren af opgaven bekræfter, retter eller afviser det, før det implementeres.
- Når ejeren har besluttet, fjerner ejeren markeringen (både kommentaren og boksen) og retter teksten til det besluttede.
- Find alle forslag med søgningen `<!-- FORSLAG |` i denne fil (det første hit er eksemplet ovenfor).

Beslutninger, som Bjarke har truffet i sine egne opgaver, men som påvirker andre, er markeret med `BESLUTNING |` og en `[!NOTE]`-boks.

## Generelt

| Emne | Regel |
|------|-------|
| Base-URL | Samme domæne som spillet. Alle endpoints starter med `/api`. Test: Test-ByteBait, produktion: Main-ByteBait |
| Format | JSON (`Content-Type: application/json`), UTF-8 |
| Navne | Engelsk, `camelCase` i JSON og `kebab-case` i URL'er (se [Konventioner](../README.md#konventioner)) |
| Tidspunkter | ISO 8601 i UTC, fx `"2026-11-17T09:15:30.123Z"` |
| ID'er | Spillere har et `Guid`. Øvrige ID'er er heltal |
| Login | Fra S2.13: ASP.NET Core Identity med cookie (`HttpOnly`, `Secure`, `SameSite=Strict`). Spil-endpoints arbejder altid på den spiller, der er logget ind – der sendes aldrig et spiller-ID i forespørgslen |
| CSRF | Fra S2.13: endpoints, der ændrer data (`POST`, `PUT`, `PATCH`, `DELETE`), kræver et antiforgery-token i headeren `X-XSRF-TOKEN`, også `register` og `login`. Se [Antiforgery](#antiforgery-s213--lavet) |
| Cookies | Kun teknisk nødvendige cookies: `bytebait_login` og `bytebait_antiforgery`. De kræver ikke samtykke, og et nyt cookie arver `HttpOnly`, `Secure` og `SameSite=Strict` fra cookiepolitikken. Tracking- eller statistikcookies kræver aktivt samtykke, før de sættes. Se siden `/cookies` (S2.15) |
| Fejl | ProblemDetails (RFC 9457), se [Fejlsvar](#fejlsvar) |

## Fejlsvar

Alle fejl returneres som ProblemDetails med `Content-Type: application/problem+json`. `title` og `detail` er på engelsk.

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.10",
  "title": "Username is already taken",
  "status": 409,
  "detail": "The username 'fisker42' is already in use."
}
```

Valideringsfejl (`400`) har desuden feltet `errors` med en liste pr. felt:

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.1",
  "title": "One or more validation errors occurred.",
  "status": 400,
  "errors": {
    "zone": ["Zone must be 'red', 'yellow' or 'green'."]
  }
}
```

| Status | Betydning |
|--------|-----------|
| `400` | Ugyldig forespørgsel eller valideringsfejl |
| `401` | Ikke logget ind |
| `403` | Logget ind, men mangler rettighed (fx rollen `admin`) |
| `404` | Ressourcen findes ikke |
| `409` | Konflikt, fx brugernavn taget eller for få penge |
| `429` | For mange forsøg, fx for mange forkerte passwords |
| `500` | Uventet fejl på serveren |

## Sprint 1

### Gem et kast

`POST /api/casts`

Spillet kalder endpointet, når Oplà'en har registreret et kast, og browseren har aflæst zonen på timingmåleren.
I sprint 1 krævede endpointet ikke login. Fra S2.13 kræver det login og et antiforgery-token, ligesom resten af spillets endpoints.

**Request**

```json
{
  "zone": "green",
  "strength": 0.8,
  "castAt": "2026-11-17T09:15:30.123Z"
}
```

| Felt | Type | Krav |
|------|------|------|
| `zone` | string | `"red"`, `"yellow"` eller `"green"` |
| `strength` | number | Normalized throw strength, `0.0`–`1.0` (see normalization below) |
| `castAt` | string | Tidspunktet for kastet (ISO 8601, UTC) |

**Throw strength normalization**

The Oplà protocol sends `THROW:<strength>` with a value from `0` to `100`. Before calling
`POST /api/casts`, the game converts that value once using `strength = throwStrength / 100`.
The API receives a number from `0.0` (softest throw) to `1.0` (hardest throw).

| Protocol message | API `strength` |
|------------------|----------------|
| `THROW:0` | `0.0` |
| `THROW:72` | `0.72` |
| `THROW:100` | `1.0` |

**Response `201 Created`**

```json
{
  "id": 1,
  "zone": "green",
  "strength": 0.8,
  "castAt": "2026-11-17T09:15:30.123Z",
  "createdAt": "2026-11-17T09:15:30.456Z"
}
```

**Fejl:** `400` ved ugyldig `zone`, `strength` uden for intervallet eller manglende felter.

## Skitse: sprint 2–3

Endpoints, felter og svar er en skitse. Hver opgave opdaterer sin del af kontrakten, når den laves.
Alle endpoints nedenfor kræver login, medmindre andet er angivet. Admin-endpoints kræver rollen `admin`.

### Konto (S2.13 – lavet)

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `POST` | `/api/account/register` | Opret konto og log ind. Kræver ikke login |
| `POST` | `/api/account/login` | Log ind. Sætter login-cookien. Kræver ikke login |
| `POST` | `/api/account/logout` | Log ud. Sletter login-cookien. Svar: `204`, også hvis man ikke var logget ind |
| `GET` | `/api/account/me` | Den spiller, der er logget ind |

`register` og `login` tager samme body:

```json
{
  "userName": "fisker42",
  "password": "et langt password"
}
```

| Felt | Krav |
|------|------|
| `userName` | 3–32 tegn: bogstaver (også æ, ø og å), tal, `-` og `_`. Store og små bogstaver er samme navn |
| `password` | 8–128 tegn. Ingen krav om tal eller specialtegn |

`register` (`201 Created`), `login` (`200 OK`) og `me` (`200 OK`) svarer med spilleren:

```json
{
  "id": "5f0c1c1e-7a52-4a5e-9a0f-2f6b8f3f1a11",
  "userName": "fisker42",
  "roles": ["admin"],
  "money": 120
}
```

`roles` er tom for almindelige spillere.

**Fejl:**
- `400` ved ugyldigt navn eller password (`errors.userName` eller `errors.password`)
- `401` fra `login` ved forkert navn eller password. Svaret er det samme, uanset hvad der er forkert. `401` fra `me` uden login
- `409` fra `register`, hvis navnet er taget
- `429` fra `login`, når kontoen er låst. Det sker i 5 minutter efter 5 forkerte passwords
- `400` med titlen `Invalid antiforgery token`, hvis tokenet mangler eller er forkert (se nedenfor)

**Login-cookien** hedder `bytebait_login` og er `HttpOnly`, `Secure` og `SameSite=Strict`. Den udløber 7 dage efter, at spilleren sidst var aktiv. Den sendes kun over HTTPS.

#### Antiforgery (S2.13 – lavet)

`GET /api/account/antiforgery` kræver ikke login og svarer `200 OK`:

```json
{
  "token": "CfDJ8..."
}
```

Svaret sætter også cookien `bytebait_antiforgery` (`HttpOnly`, `Secure`, `SameSite=Strict`), som tokenet tjekkes mod.

- Alle `POST`, `PUT`, `PATCH` og `DELETE` til API'et skal sende tokenet i headeren `X-XSRF-TOKEN`. Det gælder også `register`, `login` og `logout`, så en anden side ikke kan logge spilleren ind på sin egen konto.
- Uden gyldigt token: `400` med titlen `Invalid antiforgery token`. Et endpoint, der kræver login, svarer `401` før tokenet tjekkes.
- **Tokenet hører til spilleren.** Hent et nyt efter `register`, `login` og `logout`. Det gamle virker ikke længere.
- Det hele kræver HTTPS. Lokalt skal API'et køre med https-profilen (`https://localhost:7172`), ellers sendes cookierne ikke.

Sådan bruger spillet og Blazor det:

1. `GET /api/account/antiforgery` og gem `token`
2. `POST /api/account/login` med headeren `X-XSRF-TOKEN: <token>`
3. `GET /api/account/antiforgery` igen og brug det nye token til resten af spillets kald

<!-- BESLUTNING | af: @Bmantaz og @Juuul999 | berører: S2.4 (#20), S2.5 (#21), S2.14 (#77) | ejer af beslutningen: @Juuul999 og @Bmantaz (S2.13, #76) -->
> [!NOTE]
> **BESLUTNING fra Frederik (@Juuul999) og Bjarke (@Bmantaz) i S2.13 (#76).** Påvirker S2.4 (#20) og S2.5 (#21, Andreas @Zikka1987) og S2.14 (#77, Frederik @Juuul999).
> Niveau, kast og fangst kræver login og antiforgery-token fra S2.13. Spillet skal logge ind og sende `X-XSRF-TOKEN` ved hvert `POST`. Uden login svarer API'et `401`, og Blazor sender spilleren til `/login` og tilbage til samme side bagefter (#77).

For hvert bedømt kast henter `/game` et frisk token og sender det med kastets POST. Det gælder både øvekast og niveaukast. Den [lokale browsertest](../Frontend/README.md#cast-saving-tests-in-chrome) bruger HTTPS og en spiller oprettet via API'et i samme browserkontekst.

### Kalibrering af Oplà'en (S3.17 – API lavet)

<!-- BESLUTNING | af: @Bmantaz | berører: S3.17 (#117), S2.5 (#21) | ejer af beslutningen: @Bmantaz -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz) i S3.17 (#117).** Påvirker alle fire i #117 og fighten i S2.5 (#21, Andreas @Zikka1987).
> Kalibreringen bor i spillet og gemmes på den spiller, der er logget ind. Oplà'en måler og sender målingerne, spillet regner spillerens grænser ud, gemmer dem her og sender dem til Oplà'en, når den forbindes.

| Metode | Sti | Beskrivelse |
|---|---|---|
| `GET` | `/api/account/calibration` | Spillerens kalibrering. `404` (`Not calibrated`), hvis spilleren ikke har kalibreret endnu: så viser spillet kalibreringsskærmen |
| `PUT` | `/api/account/calibration` | Gem kalibreringen. En ny kalibrering erstatter den gamle. Svar: `200` med den gemte kalibrering |

Begge kræver login, og `PUT` kræver antiforgery-token som de andre kald, der ændrer noget.

**Request (`PUT`) og svar:**

```json
{
  "grip": "horizontal",
  "restX": 0.02,
  "restY": -0.01,
  "restZ": 0.99,
  "rightX": 0.6,
  "rightY": -0.8,
  "rightZ": 0.0,
  "hookUpG": 1.56, "hookSideG": 0.19, "hookFwdG": -0.79,
  "yankUpG": 0.49, "yankSideG": -0.5, "yankFwdG": -2.9,
  "rightUpG": 0.45, "rightSideG": 2.71, "rightFwdG": -0.5,
  "leftUpG": 0.14, "leftSideG": -4.36, "leftFwdG": -0.76
}
```

Eksemplet er Bjarkes kalibrering fra 30/11 med Oplà'en holdt lodret. Hans yank er et træk tilbage, så det ses i `yankFwdG`.

Svaret har også `calibratedAt` (UTC). Hvordan værdierne måles og bruges, står i [protocol.md afsnit 11](protocol.md#11-kalibrering-fra-spillet-s317-117).

| Felt | Regel |
|---|---|
| `grip` | `horizontal` (vandret) eller `vertical` (lodret) |
| `restX`, `restY`, `restZ` | Hvilepositionen i g, hver mellem -2 og 2 |
| `rightX`, `rightY`, `rightZ` | Retningen spilleren kalder "højre", i sensorens akser. En retning med længden 1 (hver mellem -1 og 1) |
| `hook…`, `yank…`, `right…`, `left…` | Spillerens typiske ryk op, yank, træk til højre og træk til venstre. For hver: `UpG` (op), `SideG` (+ højre, − venstre) og `FwdG` (frem eller tilbage), i g mellem -16 og 16 |
| `rightSideG` | Større end 0: et træk til højre går til højre |
| `leftSideG` | Mindre end 0: et træk til venstre går til venstre |

Ugyldige værdier giver `400` med fejl på feltet (`errors.rightSideG` osv.).

### Baner, niveauer og vejr (S2.9, S3.2, S3.4)

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `GET` | `/api/lanes` | De fire baner med niveauer, krav (antal fisk), spillerens fremskridt og om banen er låst op |
| `GET` | `/api/lanes/{laneId}/weather` | Det aktuelle vejr i banens by (cachet pr. by) og vejrets effekter på spillet (S3.4), se nedenfor |

#### Baner og niveauer (S3.2 – backend lavet)

<!-- BESLUTNING | af: @Bmantaz | berører: S3.2 (#31, Andreas @Zikka1987), S2.5 (#21) | ejer af beslutningen: @Bmantaz (S3.2, #31) -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz) i S3.2 (#31).** Påvirker spillets banevalg (#31, Andreas @Zikka1987) og fighten (#21).
> Oplåsning sker **trin for trin**, og **serveren afviser** et låst niveau:
> - Bane 1, niveau 1 er altid åben.
> - Niveau 2 åbner, når niveau 1 på samme bane er klaret.
> - En bane åbner, når banen med nummeret lige før er klaret (begge niveauer).
> - `POST /api/levels/{levelId}/start` og `POST /api/casts` med `levelId` på et låst niveau giver `409` med `title: "Level is locked"`. Et øvekast uden `levelId` virker altid.
>
> Fremskridtet gemmes ikke, men tælles fra spillerens fangede fisk (se [datamodellen](data-model.md)). Hæver admin kravet på et klaret niveau, kan det næste niveau derfor blive låst igen.

`GET /api/lanes` kræver login. Svaret er banerne sorteret efter nummer, med spillerens fremskridt på hvert niveau:

```json
[
  {
    "id": 1,
    "number": 1,
    "name": "Nordborg Sø",
    "city": "Nordborg",
    "unlocked": true,
    "completed": false,
    "levels": [
      { "id": 1, "number": 1, "requiredFish": 5, "caughtFish": 5, "completed": true, "unlocked": true },
      { "id": 2, "number": 2, "requiredFish": 5, "caughtFish": 1, "completed": false, "unlocked": true }
    ]
  },
  {
    "id": 2,
    "number": 2,
    "name": "Gudenåen",
    "city": "Silkeborg",
    "unlocked": false,
    "completed": false,
    "levels": [
      { "id": 3, "number": 1, "requiredFish": 7, "caughtFish": 0, "completed": false, "unlocked": false },
      { "id": 4, "number": 2, "requiredFish": 8, "caughtFish": 0, "completed": false, "unlocked": false }
    ]
  }
]
```

| Felt | Betydning |
|------|-----------|
| `unlocked` (bane) | Banen før er klaret. Bane 1 er altid åben |
| `completed` (bane) | Alle banens niveauer er klaret |
| `levels[].id` | Det `levelId`, spillet sender til `POST /api/levels/{levelId}/start` og `POST /api/casts` |
| `levels[].caughtFish` | Fangede fisk på niveauet (mistede tæller ikke, solgte og gemte tæller stadig) |
| `levels[].completed` | `caughtFish` ≥ `requiredFish` |
| `levels[].unlocked` | Banen er åben, og niveauet før på banen er klaret. Niveau 1 er åben, når banen er |

Spillet kan hente listen igen efter en fangst, hvor `progress.completed` blev `true`, for at se, om næste niveau eller bane er åbnet.

#### Vejr pr. bane (S2.9 – lavet)

`GET /api/lanes/{laneId}/weather`

Vejret hentes fra Open-Meteo for banens by og caches i 10 minutter pr. by. Kræver ikke login endnu (kommer med S2.13).

- Kun ét kald pr. by henter fra Open-Meteo ad gangen. Kald, der kommer imens, venter og får samme svar.
- Fejler Open-Meteo, prøves der først igen efter 1 minut. Indtil da svarer endpointet med det samme (det sidste vejr med `stale: true` eller `503`), så spillet aldrig venter på timeouten (5 sek.) ved hvert kald.
- Banernes id (1–4) er de samme som i tabellen `lanes`, som seedes i S2.10.

| Bane | By |
|------|----|
| `1` | Nordborg |
| `2` | Silkeborg |
| `3` | Ringkøbing |
| `4` | Vejle |

**Response `200 OK`**

```json
{
  "laneId": 3,
  "city": "Ringkøbing",
  "temperature": 7.4,
  "windSpeed": 9.2,
  "windGusts": 15.1,
  "precipitation": 0.3,
  "weatherCode": 61,
  "isDay": true,
  "observedAt": "2026-11-18T10:15:00Z",
  "stale": false,
  "overridden": false,
  "effects": {
    "windy": true,
    "rain": true,
    "storm": false,
    "greenZoneScale": 0.75,
    "biteWaitScale": 0.5,
    "biteWindowScale": 1.25,
    "fightStrength": 1.0
  }
}
```

| Felt | Type | Betydning |
|------|------|-----------|
| `temperature` | number | Temperatur i °C |
| `windSpeed` | number | Vindhastighed i m/s (10 m over jorden) |
| `windGusts` | number | Vindstød i m/s |
| `precipitation` | number | Nedbør i mm (regn, byger og sne) |
| `weatherCode` | number | WMO-vejrkode fra Open-Meteo, fx `61` = let regn, `95` = tordenvejr |
| `isDay` | boolean | `false`, når det er mørkt i byen (nat i spillet) |
| `observedAt` | string | Tidspunktet for målingen (ISO 8601, UTC) |
| `stale` | boolean | `true`, hvis Open-Meteo ikke svarede, og det er det sidst hentede vejr |
| `overridden` | boolean | `true`, hvis admin har sat vejret på banen i hånden (kun på Test-ByteBait, se [Vejr-override](#vejr-override-kun-test-bytebait)). Spillet kan vise, at det ikke er det rigtige vejr |
| `effects` | object | Vejrets effekter på spillet (S3.4), se nedenfor |

**Fejl:**
- `404` hvis banen ikke findes
- `503` hvis Open-Meteo ikke svarer, og der aldrig er hentet vejr for byen. Spillet kan så bruge klart vejr og prøve igen senere

#### Vejrets effekter (S3.4 – lavet)

Serveren regner effekterne ud fra vejret, så spillet og valget af fisk altid er enige. De kommer i `effects` på vejret og i `weatherEffects` på et kast på et niveau (se [Kast på et niveau](#kast-på-et-niveau)). Er der intet vejr for byen, er det klart vejr: alle tal er `1.0`, og alle flag er `false`.

| Vejr | Hvornår | Effekt | Felt |
|------|---------|--------|------|
| Blæst | Vind fra 6 m/s | Den grønne zone i kastemåleren er 75 % af normal | `windy`, `greenZoneScale: 0.75` |
| Hård blæst | Vind fra 11 m/s | Den grønne zone er 50 % af normal | `greenZoneScale: 0.5` |
| Regn | Nedbør over 0,1 mm eller WMO-kode 51–67 og 80–82 (støvregn, regn, byger). Sne tæller ikke | Fisken bider hurtigere: ventetiden før biddet og pauserne mellem nappene halveres, og biddet varer 25 % længere | `rain`, `biteWaitScale: 0.5`, `biteWindowScale: 1.25` |
| Storm | Vind fra 14 m/s eller WMO-kode 95–99 (tordenvejr) | Større fisk og hårdere fights. Fisken trækkes mod artens maks. størrelse (i snit 2/3 af vejen fra min til maks. mod 1/2 i klart vejr), og fisken trækker 50 % hårdere | `storm`, `fightStrength: 1.5` |

- Spillet gør selv den grønne zone mindre (omkring midten), ganger ventetiderne i bid-forløbet med `biteWaitScale` og biddets varighed med `biteWindowScale`. Fighten bruger `gear.fightStrength` fra kastet, hvor stormen og linen (S3.5) er regnet sammen.
- Den større fisk i storm vælger serveren, når fisken trækkes ved kastet, så spillet ikke kan snyde.

<!-- BESLUTNING | af: @Bmantaz | berører: S2.4 (#20), S2.5 (#21), S3.3 (#32) | ejer af beslutningen: @Bmantaz (S3.4, #33) -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz) i S3.4 (#33).** Påvirker S2.4 og S2.5 (krogning og fight) og S3.3 (vis vejr, Andreas @Zikka1987).
> "Regn giver flere bid" betyder, at fisken bider hurtigere. Et kast giver stadig altid en fisk. Grænserne for blæst, regn og storm står i tabellen ovenfor og i `WeatherEffects` i backend.

<!-- FORSLAG | af: @Bmantaz | berører: S3.2 (#31) | ejer: @Zikka1987, @Bmantaz | status: ikke besluttet -->
> [!WARNING]
> **FORSLAG fra Bjarke (@Bmantaz) – ikke besluttet.**
> Berører S3.2 (#31, delt med Andreas @Zikka1987).
> Fremskridt og oplåsning af baner gemmes i backend og hentes via `GET /api/lanes`.

### Spil: niveau, kast og fangst (S2.7 og S2.8 – lavet)

<!-- BESLUTNING | af: @Bmantaz | berører: S2.4 (#20), S2.5 (#21) | ejer af beslutningen: @Bmantaz (S2.7, #23) -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz) i S2.7 (#23).** Påvirker S2.4 (#20) og S2.5 (#21, Andreas @Zikka1987).
> Der er **ingen session** og intet `sessionId`, som skitsen tidligere sagde. Det følger datamodellen (#96, [data-model.md](data-model.md)): spillet sender `levelId` med hvert kast, og fremskridtet tælles fra spillerens fangede fisk på niveauet.

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `POST` | `/api/levels/{levelId}/start` | Start et niveau. Svar: krav og spillerens fremskridt |
| `POST` | `/api/casts` | Samme endpoint som i sprint 1, udvidet med `levelId`. Serveren bestemmer fisken og returnerer den i svaret (`fish`) |
| `POST` | `/api/catches` | Gem resultatet af fighten: `{ "castId": 1, "result": "caught" }` eller `"lost"`. Svar: fangsten og niveauets fremskridt |

Endpoints kræver login og antiforgery-token (S2.13). De arbejder altid på den spiller, der er logget ind: kast gemmes på spilleren, og fremskridtet tælles kun fra spillerens egne fangster. `401` uden login.

#### Start et niveau

`POST /api/levels/{levelId}/start` (ingen body)

**Response `200 OK`**

```json
{
  "levelId": 1,
  "laneId": 1,
  "laneNumber": 1,
  "levelNumber": 1,
  "requiredFish": 5,
  "caughtFish": 2,
  "completed": false
}
```

| Felt | Type | Betydning |
|------|------|-----------|
| `requiredFish` | number | Antal fisk, der skal fanges for at klare niveauet |
| `caughtFish` | number | Antal fisk, spilleren har fanget på niveauet (mistede fisk tæller ikke) |
| `completed` | boolean | `true`, når `caughtFish` ≥ `requiredFish` |

**Fejl:**
- `404` hvis niveauet ikke findes
- `409` med `title: "Level is locked"`, hvis spilleren ikke har låst niveauet op endnu (S3.2, se [Baner og niveauer](#baner-og-niveauer-s32--backend-lavet))

#### Kast på et niveau

`POST /api/casts` som i sprint 1, med det nye felt `levelId`:

```json
{
  "zone": "green",
  "strength": 0.8,
  "castAt": "2026-11-24T09:15:30.123Z",
  "levelId": 1
}
```

- `levelId` er valgfrit, så kast uden niveau (som i sprint 1) stadig virker. Kun et kast med `levelId` kan ende i en fangst.
- **Fejl:**
  - `400` med `errors.levelId`, hvis niveauet ikke findes
  - `409` med `title: "Level is locked"`, hvis spilleren ikke har låst niveauet op endnu (S3.2)

**Response `201 Created`** for et kast på et niveau (S2.8):

```json
{
  "id": 17,
  "zone": "green",
  "strength": 0.8,
  "castAt": "2026-11-24T09:15:30.123Z",
  "createdAt": "2026-11-24T09:15:30.456Z",
  "levelId": 1,
  "fish": {
    "speciesId": 5,
    "name": "Zander",
    "rarity": "rare",
    "weightKg": 2.41,
    "lengthCm": 50.6
  },
  "weatherEffects": {
    "windy": false,
    "rain": true,
    "storm": false,
    "greenZoneScale": 1.0,
    "biteWaitScale": 0.5,
    "biteWindowScale": 1.25,
    "fightStrength": 1.0
  },
  "gear": {
    "rodPower": 1,
    "baitPower": 0,
    "linePower": 1,
    "fightStrength": 0.8
  }
}
```

- `fish` er den fisk, der sidder på krogen. Spillet bruger den til krogning og fight og viser den, når den er fanget.
- `weatherEffects` er vejrets effekter i banens by, som fisken blev valgt med (S3.4). Spillet bruger dem til bid, så det er de samme effekter som for fisken. Se [Vejrets effekter](#vejrets-effekter-s34--lavet).
- `gear` er det udstyr, kastet blev lavet med (S3.5). **`gear.fightStrength` er det tal, fighten skal bruge:** hvor hårdt fisken trækker, med både storm og line regnet med (`weatherEffects.fightStrength` × linens træk). Se [Udstyrets effekt](#udstyrets-effekt-s35--lavet).
- `levelId`, `fish`, `weatherEffects` og `gear` er `null` for et kast uden niveau. `fish` er også `null`, hvis banen ingen fiskearter har.

**Sådan vælges fisken (S2.8)**

1. **Dybde:** `strength` under `0.5` er et blødt kast (lavt vand), `0.5` og derover et hårdt kast (dybt vand). Kun arter på banen med den dybde kan bide. Har banen ingen arter dér, kan alle banens arter bide.
2. **Sjældenhed:** sjælden = basischance × zonens multiplikator, legendarisk = basischance × zonens multiplikator, almindelig = resten op til 100 %. Med startdataene (0,20 og 0,05) giver rød 100/0/0 %, gul 75/20/5 % og grøn 62,5/30/7,5 %.
3. Findes der ingen art med den trukne sjældenhed på dybden, bruges den næste lavere (legendarisk → sjælden → almindelig), og ellers den næste højere. Et kast får altid en fisk, hvis banen har arter.
4. **Art:** én af de passende arter, alle lige sandsynlige.
5. **Størrelse:** vægt og længde trækkes mellem artens min og max med samme tilfældige andel, så en tung fisk også er lang. I storm (S3.4) trækkes andelen mod max: i snit 2/3 i stedet for 1/2.

Chancer og multiplikatorer læses fra databasen ved hvert kast, så ændringer i admin-panelet (S3.7) gælder med det samme.

<!-- BESLUTNING | af: @Bmantaz | berører: S2.4 (#20), S2.5 (#21), S2.10 (#26) | ejer af beslutningen: @Bmantaz (S2.8, #24) -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz) i S2.8 (#24).** Påvirker S2.4 og S2.5 (Andreas @Zikka1987) og S2.10 (Frederik @Juuul999).
> Grænsen mellem blødt og hårdt kast er `strength = 0.5`. Startdataene i S2.10 bør give hver bane mindst én almindelig art på både lavt og dybt vand, så begge slags kast har fisk at vælge imellem.

#### Gem en fangst

`POST /api/catches`

```json
{
  "castId": 17,
  "result": "caught"
}
```

| Felt | Type | Krav |
|------|------|------|
| `castId` | number | Kastet, fighten hørte til (fra svaret på `POST /api/casts`) |
| `result` | string | `"caught"` eller `"lost"` |

**Response `201 Created`**

```json
{
  "id": 4,
  "castId": 17,
  "result": "caught",
  "resolvedAt": "2026-11-24T09:16:02.512Z",
  "progress": {
    "levelId": 1,
    "laneId": 1,
    "laneNumber": 1,
    "levelNumber": 1,
    "requiredFish": 5,
    "caughtFish": 3,
    "completed": false
  }
}
```

**Fejl:**
- `400` ved ugyldigt `result` eller manglende felter
- `404` hvis kastet ikke findes eller tilhører en anden spiller
- `409` hvis
  - fighten for kastet allerede er gemt (én fangst pr. kast)
  - kastet ikke blev lavet på et niveau
  - `result` er `"caught"`, men kastet har ingen fisk (`fish` var `null`). `"lost"` kan stadig gemmes

<!-- BESLUTNING | af: @Bmantaz | berører: S2.4 (#20), S2.5 (#21) | ejer af beslutningen: @Bmantaz (S2.8, #24) -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz) i S2.8 (#24).** Påvirker S2.4 (#20) og S2.5 (#21, Andreas @Zikka1987).
> Fisken forudbestemmes på serveren med RNG i det øjeblik, kastet gemmes – ud fra kastets zone, fangstchancerne og kast-multiplikatoren. Spillet får fisken i svaret fra `POST /api/casts` og kender den derfor før krogning og fight. Klienten sender aldrig art eller størrelse, så man ikke kan snyde. `POST /api/catches` gemmer kun, om fisken blev fanget eller mistet.

### Hub (S3.5 – lavet)

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `GET` | `/api/hub` | Spillerens penge, usolgte fisk, alt udstyr i butikken (med om spilleren ejer og bruger det) og spillerens udstyr |
| `POST` | `/api/hub/sell` | Sælg fisk: `{ "catchIds": [1, 2, 3] }`. Svar: hub'en efter salget |
| `POST` | `/api/hub/buy` | Køb udstyr: `{ "equipmentId": 4 }`. Svar: hub'en efter købet |

Endpoints kræver login, og `POST` kræver antiforgery-token. De arbejder altid på den spiller, der er logget ind. Siden ligger på `/hub` i spillet.

**Response `200 OK`** (alle tre)

```json
{
  "money": 150,
  "fish": [
    {
      "catchId": 12,
      "speciesId": 1,
      "name": "Perch",
      "rarity": "common",
      "weightKg": 0.65,
      "lengthCm": 27.5,
      "laneNumber": 1,
      "caughtAt": "2026-12-01T10:15:00Z",
      "price": 10
    }
  ],
  "equipment": [
    { "id": 1, "type": "rod", "name": "Carbon Rod", "price": 200, "power": 1, "owned": true, "inUse": true },
    { "id": 4, "type": "rod", "name": "Boat Rod", "price": 700, "power": 2, "owned": false, "inUse": false }
  ],
  "gear": { "rodPower": 1, "baitPower": 0, "linePower": 0 }
}
```

| Felt | Betydning |
|------|-----------|
| `fish` | Spillerens fangede fisk, der hverken er solgt eller i akvariet. Nyeste først. Mistede fisk er ikke med |
| `fish[].price` | Hvad hub'en betaler for fisken lige nu, se nedenfor |
| `equipment` | Alt udstyr i butikken: stang, madding, line, billigst først inden for hver type |
| `equipment[].inUse` | Det bedste udstyr af hver type, spilleren ejer. Det er det, der bruges |
| `gear` | Styrken (power) på det udstyr, spilleren fisker med. `0`, hvis spilleren intet ejer af typen |

**Salg**
- Alle fisk sælges på én gang, eller ingen af dem. Prisen gemmes på fangsten (`sold_for`), og pengene lægges til spillerens penge.
- **Pris:** artens pris × fiskens størrelse inden for artens grænser, fra 50 % for den mindste til 150 % for den største, rundet til hele penge. Artens aktuelle pris bruges, så en ændring i admin-panelet gælder med det samme.
- `404` (`Fish not found`), hvis en fangst ikke findes eller er en anden spillers.
- `409` (`Fish can't be sold`), hvis en fisk blev mistet, allerede er solgt eller er i akvariet. Også hvis den samme fisk sælges to steder på samme tid.
- `400`, hvis `catchIds` er tom eller har over 100 id'er.

**Køb**
- Man kan eje hvert stykke udstyr én gang. Pengene trækkes kun, hvis der er nok, så to køb på samme tid ikke kan bruge de samme penge.
- `404`, hvis udstyret ikke findes. `409` (`Not enough money`), hvis der ikke er penge nok. `409` (`Already owned`), hvis spilleren allerede ejer det.

#### Udstyrets effekt (S3.5 – lavet)

| Type | Effekt pr. styrke | Hvem bruger den |
|------|-------------------|-----------------|
| Stang | Større fisk. Størrelsen trækkes mod artens maks., halvt så meget som storm (styrke 1: i snit 60 % af vejen mod 50 % uden stang) | Serveren, når fisken vælges |
| Madding | +25 % chance for sjældne og legendariske fisk (ganges på zonens multiplikator) | Serveren, når fisken vælges |
| Line | Fisken trækker 20 % svagere i fighten, dog aldrig under 20 % af sit træk | Spillet, via `gear.fightStrength` på kastet |

Startdataene har 3 trin af hver type:

| Trin | Stang | Madding | Line |
|------|-------|---------|------|
| 1 (styrke 1) | Carbon Rod, 200 | Nightcrawler, 50 | Braided Line, 150 |
| 2 (styrke 2) | Boat Rod, 700 | Shrimp, 250 | Fluorocarbon Line, 500 |
| 3 (styrke 3) | Big Game Rod, 1600 | Live Bait, 700 | Steel Leader, 1200 |

<!-- BESLUTNING | af: @Bmantaz | berører: S2.5 (#21), S3.7 (#36), S4.2 (#44) | ejer af beslutningen: @Bmantaz (S3.5, #34) -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz) i S3.5 (#34).** Påvirker S2.5 (fight, Andreas @Zikka1987), S3.7 (admin, Frederik @Juuul999) og S4.2 (balancering).
> Fiskens pris følger størrelsen (50–150 % af artens pris). Udstyret virker som i tabellen ovenfor, og der er 3 trin af hver type. Priserne kan rettes i admin (S3.7). Styrken kan ikke rettes i admin og balanceres i S4.2.

### Akvarium (S3.6 – lavet)

<!-- BESLUTNING | af: @Juuul999 | berører: S3.6 (#35), S2.5 (#21) | bygger på Bjarkes forslag -->
> [!NOTE]
> **BESLUTNING fra Frederik (@Juuul999) i S3.6 (#35).** Bygger på Bjarkes forslag. Delingen kan også stoppes, og det delte akvarium viser spillerens brugernavn, fordi spilleren selv har valgt at dele det. Spillets fangstskærm (#21) og hub'en (#123) kan sende en fisk til akvariet med `POST /api/aquarium`.

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `GET` | `/api/aquarium` | Spillerens fisk i akvariet, de fangede fisk, der kan gemmes (`canKeep`), og delingskoden (`shareCode`, `null` hvis ikke delt) |
| `POST` | `/api/aquarium` | Flyt en fangst til akvariet i stedet for at sælge den: `{ "catchId": 1 }`. Svar: akvariet |
| `DELETE` | `/api/aquarium/{catchId}` | Tag en fisk ud af akvariet igen, så den kan sælges. Svar: akvariet |
| `POST` | `/api/aquarium/share` | Del akvariet. Svar: `{ "shareCode": "AbC123xyz0" }`. Deles det igen, er det samme kode |
| `DELETE` | `/api/aquarium/share` | Stop delingen. Gamle links holder op med at virke. Svar: `204` |
| `GET` | `/api/aquarium/shared/{shareCode}` | Et delt akvarium: `{ "userName": "...", "fish": [...] }`. Kræver ikke login |

En fisk har art, sjældenhed, størrelse, sted og tidspunkt:

```json
{
  "catchId": 4,
  "speciesId": 2,
  "name": "Pike",
  "rarity": "legendary",
  "weightKg": 7.5,
  "lengthCm": 91.2,
  "laneNumber": 1,
  "laneName": "Nordborg Lake",
  "levelNumber": 2,
  "caughtAt": "2026-12-02T09:15:00Z"
}
```

- Alt andet end det delte akvarium kræver login og gælder kun spillerens egne fisk. `POST` og `DELETE` kræver antiforgery-token.
- `404` for en fisk, der ikke findes, og for en anden spillers fisk, ligesom i hub'en.
- `409` med titlen `Fish can't be kept`, hvis fisken er mistet, solgt eller allerede i akvariet. Tjekket sker i samme SQL-sætning som flytningen, så et salg i hub'en på samme tid ikke også går igennem.
- `404` for en delingskode, der ikke findes eller er stoppet. Svaret er det samme i begge tilfælde.
- Delingskoden er 10 tegn (A–Z, a–z, 0–9), lavet med en kryptografisk tilfældighedsgenerator, så et link ikke kan gættes.
- Det delte akvarium viser kun brugernavnet og fiskene i akvariet, ikke penge, udstyr eller fisk uden for akvariet.

### Admin (S2.11, S3.7, S3.8, vejr-override)

Alle admin-endpoints kræver login og rollen `admin`: `401` uden login og `403` uden rollen. `POST`, `PUT` og `DELETE` kræver også antiforgery-token.

#### Fiskearter (S2.11 – lavet)

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `GET` | `/api/admin/species` | Alle arter, sorteret efter bane, dybde og sjældenhed |
| `GET` | `/api/admin/species/{id}` | Én art |
| `POST` | `/api/admin/species` | Opret en art. Svar: `201` med arten og `Location` |
| `PUT` | `/api/admin/species/{id}` | Ret en art. Svar: `200` med arten |
| `DELETE` | `/api/admin/species/{id}` | Slet en art. Svar: `204` |
| `GET` | `/api/admin/lanes` | Banerne (`id`, `number`, `name`), så admin-panelet kan vælge en |

`POST` og `PUT` tager samme body. Svaret har desuden `id` og `version`. `PUT` skal også sende `version`, se nedenfor:

```json
{
  "laneId": 1,
  "name": "Pike",
  "rarity": "legendary",
  "depth": "shallow",
  "minWeightKg": 3,
  "maxWeightKg": 14,
  "minLengthCm": 60,
  "maxLengthCm": 120,
  "price": 100,
  "version": 1234
}
```

| Felt | Krav |
|------|------|
| `laneId` | En bane, der findes |
| `name` | Højst 50 tegn og unikt på banen |
| `rarity` | `"common"`, `"rare"` eller `"legendary"` |
| `depth` | `"shallow"` eller `"deep"` |
| `minWeightKg`, `maxWeightKg` | 0,01–1000, og max mindst lige så stor som min |
| `minLengthCm`, `maxLengthCm` | 0,1–1000, og max mindst lige så stor som min |
| `price` | 0–100000 |
| `version` | Kun `PUT`: den `version`, arten havde, da formularen blev åbnet |

**Fejl:**
- `400` ved ugyldige felter eller en bane, der ikke findes (`errors.<felt>`)
- `404` hvis arten ikke findes
- `409` med titlen `Species has changed`, hvis en anden har gemt arten, efter formularen blev åbnet (`version` passer ikke længere). Intet bliver gemt, og arten skal hentes igen. `version` er PostgreSQL's `xmin`, som skifter ved hver ændring af rækken
- `409` hvis navnet allerede er brugt på banen. Også `409`, hvis der er kastet efter arten: så kan den hverken slettes eller flyttes til en anden bane. Ret i stedet sjældenhed eller pris

En ændring gælder kun nye kast. Fanget fisk beholder deres vægt og længde, og solgte fisk beholder prisen (`sold_for`).

#### Balancering (S3.7 – lavet)

<!-- BESLUTNING | af: @Juuul999 | berører: S3.7 (#36) | bygger på Bjarkes forslag -->
> [!NOTE]
> **BESLUTNING fra Frederik (@Juuul999) i S3.7 (#36).** Bygger på Bjarkes forslag. Udstyr og niveauer har også `GET`, så admin-panelet kan vise listerne. Kun prisen på udstyr kan rettes: `power` hører til hub'en og spillogikken.

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `GET`, `PUT` | `/api/admin/catch-chances` | Fangstchancer og kast-multiplikatorer. Gemmes samlet |
| `GET` | `/api/admin/equipment` | Udstyret med pris, sorteret efter type og navn |
| `PUT` | `/api/admin/equipment/{id}` | Ret prisen: `{ "price": 250, "version": 1234 }` |
| `GET` | `/api/admin/levels` | Niveauerne med banens nummer og navn, sorteret efter bane og niveau |
| `PUT` | `/api/admin/levels/{id}` | Ret antal fisk: `{ "requiredFish": 6, "version": 1234 }` |

`GET` og `PUT /api/admin/catch-chances` har samme body, så panelet kan sende det, det fik, tilbage med de nye tal. `GET` har også `bestBaitScale`: hvor meget den bedste madding i hub'en hæver chancerne (1 + 0,25 pr. styrke, så ×1,75 med styrke 3). `PUT` ignorerer den:

```json
{
  "rarities": [
    { "rarity": "rare", "baseChance": 0.2, "version": 1234 },
    { "rarity": "legendary", "baseChance": 0.05, "version": 1235 }
  ],
  "zones": [
    { "zone": "red", "multiplier": 0, "version": 1236 },
    { "zone": "yellow", "multiplier": 1, "version": 1237 },
    { "zone": "green", "multiplier": 1.5, "version": 1238 }
  ]
}
```

| Felt | Krav |
|------|------|
| `rarities` | Præcis én `rare` og én `legendary`. `baseChance` 0–1 (0,2 = 20 %) |
| `zones` | Præcis én `red`, `yellow` og `green`. `multiplier` 0–10 |
| Begge | `rare` + `legendary` gange den største `multiplier` gange den bedste madding i hub'en må højst være 100 %. Almindelige fisk får resten (se [datamodellen](data-model.md)) |
| `price` | 0–100000 |
| `requiredFish` | 1–1000 |
| `version` | Den `version`, rækken havde, da formularen blev åbnet. Kræves ved alle `PUT` |

**Fejl:**
- `400` ved ugyldige felter (`errors.<felt>`). Over 100 % står under `errors.rarities`
- `404` hvis udstyret eller niveauet ikke findes
- `409` med titlen `Catch chances have changed`, `Equipment has changed` eller `Level has changed`, hvis en anden har gemt, efter formularen blev åbnet. Intet bliver gemt

**Hvornår gælder det:**
- Chancer og multiplikatorer gælder fra næste kast. Fisken vælges ved kastet
- En ny pris gælder nye køb i hub'en
- Antal fisk gælder med det samme, også på niveauer, spilleren er i gang med, fordi fremskridtet tælles ud fra fangsterne

#### Statistik (S3.8 – lavet)

<!-- BESLUTNING | af: @Juuul999 | berører: S3.8 (#37) | bygger på Bjarkes forslag -->
> [!NOTE]
> **BESLUTNING fra Frederik (@Juuul999) i S3.8 (#37).** Bygger på Bjarkes forslag. Svaret har også fiskene pr. kastzone, så admin kan sammenligne dem med fangstchancerne. Tallene pr. bane lægger admin-panelet selv sammen fra arterne, fordi en art kun findes på én bane.

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `GET` | `/api/admin/stats/catches` | Antal fisk på krogen, fanget og mistet pr. art, og sjældenhed pr. kastzone |

```json
{
  "species": [
    { "id": 1, "laneNumber": 1, "laneName": "Nordborg Sø", "name": "Perch", "rarity": "common", "depth": "shallow", "hooked": 42, "caught": 30, "lost": 8 }
  ],
  "zones": [
    { "zone": "red", "common": 9, "rare": 0, "legendary": 0 },
    { "zone": "yellow", "common": 25, "rare": 7, "legendary": 1 },
    { "zone": "green", "common": 8, "rare": 4, "legendary": 2 }
  ]
}
```

| Felt | Betydning |
|------|-----------|
| `species` | Alle arter, også dem ingen har fået på krogen endnu. Sorteret efter bane, dybde (lavt før dybt) og sjældenhed |
| `hooked` | Kast, hvor serveren valgte arten. `hooked` minus `caught` og `lost` er fights, der aldrig blev afsluttet |
| `caught`, `lost` | Hvordan fightene endte. Solgte fisk og fisk i akvariet tæller stadig som fanget |
| `zones` | Altid tre rækker: `red`, `yellow`, `green`. Antal fisk på krogen af hver sjældenhed ved kast i zonen |

- Intet gemmes til statistikken. Tallene tælles fra `casts` og `catches` ved hvert kald, så de altid passer med fangsterne.
- Sjældenheden er artens sjældenhed nu. Har admin rettet en arts sjældenhed, tæller dens gamle kast under den nye.
- Madding hæver chancen for sjældne og legendariske fisk, så tallene pr. zone kan ligge lidt over chancerne uden madding.

#### Vejr-override (kun Test-ByteBait)

Admin kan sætte vejret på en bane i hånden, så vejrets effekter kan vises, uanset hvad vejret er i byen. Det virker kun på Test-ByteBait (`Staging`) og lokalt (`Development`). På Main-ByteBait svarer alle tre endpoints `404`, som om de ikke fandtes.

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `GET` | `/api/admin/weather` | De fire baner med det rigtige vejr og admins vejr (eller `null`) |
| `PUT` | `/api/admin/weather/{laneId}` | Sæt vejret på banen. Svar: `200` med banen som i `GET` |
| `DELETE` | `/api/admin/weather/{laneId}` | Tilbage til det rigtige vejr. Svar: `204` |

`PUT` tager de samme værdier, som Open-Meteo giver, så effekterne regnes ud præcis som for det rigtige vejr (se [Vejrets effekter](#vejrets-effekter-s34--lavet)):

```json
{
  "temperature": 3,
  "windSpeed": 16,
  "windGusts": 25,
  "precipitation": 4,
  "weatherCode": 95,
  "isDay": false
}
```

| Felt | Krav |
|------|------|
| `temperature` | −50 til 50 °C |
| `windSpeed` | 0–60 m/s |
| `windGusts` | 0–80 m/s |
| `precipitation` | 0–100 mm |
| `weatherCode` | WMO-kode 0–99 |
| `isDay` | `true` eller `false` |

Svaret på `PUT` og hver række i `GET`. `real` og `override` har samme felter som [Vejr pr. bane](#vejr-pr-bane-s29--lavet):

```json
{
  "laneId": 2,
  "city": "Silkeborg",
  "real": { "laneId": 2, "city": "Silkeborg", "windSpeed": 2.0, "overridden": false },
  "override": { "laneId": 2, "city": "Silkeborg", "windSpeed": 16.0, "overridden": true }
}
```

- `real` er vejret fra Open-Meteo (`null`, hvis det aldrig er hentet). `override` er admins vejr eller `null`.
- Spillet og valget af fisk bruger admins vejr, så længe det er sat: `GET /api/lanes/{laneId}/weather` svarer med `overridden: true`, og et kast på banen får effekterne fra det.
- Vejret gemmes kun i serverens hukommelse. Det gælder, til admin fjerner det, eller serveren genstarter.

**Fejl:**
- `400` ved ugyldige felter (`errors.<felt>`)
- `404` med titlen `Lane not found`, hvis banen ikke findes, og `404` med titlen `Not found` på Main-ByteBait

## Oplà over WiFi (S3.9 – backend lavet)

Backend-delen af #38. Oplà'en og spillet i browseren holder hver en WebSocket åben til serveren, og serveren sender protokollinjerne ([protocol.md](protocol.md)) uændret videre mellem dem. Serveren læser ikke spillets beskeder. Firmwaren og spillets WiFi-forbindelse laves i #38 (Abdi @AssisDk).

<!-- BESLUTNING | af: @Bmantaz | berører: S3.9 (#38) | ejer: @AssisDk -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz).** Påvirker S3.9 (#38, Abdi @AssisDk).
> Oplà'en finder sin spiller med et token, som spilleren laver i spillet og lægger i `arduino_secrets.h`. Forbindelsen er WebSocket (WSS) både fra Oplà'en og fra browseren.

### Token

| Metode | URL | Beskrivelse |
|--------|-----|-------------|
| `GET` | `/api/account/opla-token` | `{ "hasToken": true, "createdAt": "...", "connected": false }`. `connected` er `true`, når spillerens Oplà er forbundet over WiFi |
| `POST` | `/api/account/opla-token` | Laver et nyt token: `201` med `{ "token": "<32 tegn>", "createdAt": "..." }`. Tokenet vises kun her. Det gamle holder op med at virke, og en Oplà forbundet med det afbrydes |
| `DELETE` | `/api/account/opla-token` | Fjerner tokenet (`204`), og en forbundet Oplà afbrydes |

Kræver login, og `POST`/`DELETE` kræver antiforgery-token. Tokenet er 32 tegn base64url (`A-Z`, `a-z`, `0-9`, `-`, `_`). Serveren gemmer kun SHA-256 af det. I spillet ligger det under "Oplà over WiFi" på spilsiden, som også viser linjerne til `arduino_secrets.h`:

```c
#define SECRET_HOST "bytebait-test.mercantec.tech"
#define SECRET_PORT 443
#define SECRET_OPLA_TOKEN "<tokenet>"
```

### Oplà'ens WebSocket: `wss://<host>/api/opla/ws`

Oplà'en viser, hvilken spiller den tilhører, på én af to måder:
1. Headeren `Authorization: Bearer <token>` i WebSocket-handshaket. Forkert token giver `401`, før forbindelsen åbnes.
2. Kan biblioteket ikke sende den header: første besked efter forbindelsen er `AUTH:<token>`, inden for 5 sek. Forkert token eller ingen besked lukker forbindelsen (`1008`).

Tokenet må aldrig stå i URL'en, hvor proxyer logger det.

### Spillets WebSocket: `wss://<host>/api/opla/browser/ws`

Kræver login (login-cookien sendes automatisk) og at siden er fra samme site (`Origin`), ellers `401`/`403`.

### Regler for begge WebSockets

- Én tekstbesked = én protokollinje. `\r\n` til sidst fjernes. Linjer, der ikke er 1–32 printbare ASCII-tegn, smides væk.
- En besked over 64 bytes eller en binær besked lukker forbindelsen. Over 50 linjer pr. sekund lukker den også.
- Én Oplà og én browser pr. spiller. En ny forbindelse erstatter den gamle (genforbindelse eller en ny fane), og den gamle lukkes (`1008`).
- **Fra serveren til browseren:** `LINK:UP`, når spillerens Oplà er forbundet, og `LINK:DOWN`, når den ikke er. Det sendes, så snart browseren forbinder, og hver gang Oplà'en kommer eller går.
- En linje til en side, der ikke er forbundet, smides væk, ligesom over USB med en Oplà, der ikke sidder i.
- Serveren sender en WebSocket-ping hvert 15. sek., så Cloudflare ikke lukker en stille forbindelse. Spillets `PING`/`PONG` (protokollen afsnit 4) virker som over USB.
- Forbindelserne ligger i API'ets hukommelse, så API'et skal køre som én instans (det gør det på Dokploy).

## WiFi-kasteprøve til #4

I Development og Staging åbner `GET /api/test/wifi-throw` en testside med et nyt
test-ID (GUID). Siden lytter på `GET /api/test/wifi-throw/{id}/events` med
Server-Sent Events (SSE). Hændelsen `ready` bekræfter, at modtageren er registreret.
Sessionen lever i API-processens hukommelse, mens forbindelsen er åben.

Oplà'en sender `POST /api/test/wifi-throw/{id}` med `Content-Type: text/plain`.
Body er én ASCII-linje fra [protokollen](protocol.md), fx `THROW:72\n`, med heltal
0–100 og LF eller CRLF som linjeafslutning. API'et videresender linjen som
SSE-hændelsen `throw`. Sidens simulationsknap sender samme format med headeren
`X-Probe-Source: simulated`, som giver hændelsen `simulated-throw`. Kun `throw`
øger sidens fysiske tæller. Prøven skriver ingen spil- eller testdata i databasen.

| HTTP-status | Betydning |
|---|---|
| `204` | Beskeden er lagt i den åbne modtagers kø. Visning verificeres i browseren. |
| `400` / `415` | Ugyldig linje eller kilde / forkert medietype. |
| `409` | POST mangler en aktiv modtager, eller en anden forbindelse lytter allerede på ID'et. |
| `503` | Modtagerens kø er fuld, eller alle testforbindelser er optaget. |
| `404` | Prøvens ruter er utilgængelige i Production. |

Se [hardwareprøven](../Arduino/README.md) for opsætning og godkendelseskriterier.

## Åbne spørgsmål

1. **WiFi direkte til Dokploy (Abdi @AssisDk og Bjarke @Bmantaz, S3.9):** Skal Oplà'en selv kalde API'et over WiFi, eller går alt gennem spillet i browseren? Hvis Oplà'en kalder API'et direkte, kan den ikke bruge login-cookien.
