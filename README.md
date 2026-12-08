# H3-Online-ByteBait

Afsluttende projekt på H3 – et online retro-fiskespil med Arduino-integration.

Efter login viser forsiden banekort for Nordborg Sø, Gudenåen ved Silkeborg, Ringkøbing Havn og åbent hav ved Vejle. Hvert kort viser dine fangster og målet for hvert af banens to niveauer. Du starter på Nordborg Sø niveau 1 og åbner niveau 2, når du har fanget det krævede antal fisk. Begge niveauer skal være gennemført, før du kan fortsætte til næste bane. Banevalget henter din fremgang fra serveren via `GET /api/lanes`, også når du logger ind igen.

Når du har klaret Nordborg niveau 2, viser spilsiden, at Gudenåen niveau 1 er åbent. Vælg **Continue to hub**, følg **Back to the start page**, og vælg **Play level 1** på kortet for Gudenåen. Vil du skifte til en anden åben bane undervejs eller genspille et niveau, fører **Back to home** på spilsiden direkte til banevalget. [Vejledning til banevalg](Frontend/README.md#choosing-a-fishing-spot)

På begge niveauer af en bane følger landskabet vejret i banens by. Du kan se regn, vind på vandet og bølger i storm. Når det er nat i byen, bliver banen mørk. Blæst gør det grønne felt på kastemåleren smallere, og i regn bider fisken tidligere. Du kan fortsætte med at fiske, hvis vejret ikke kan hentes. [Vejr på banen og prøve i Chrome](Frontend/README.md#weather-at-the-fishing-spot)

## Struktur

| Mappe | Indhold |
|-------|---------|
| `Frontend/` | Blazor WebAssembly-app med banevalg og en spilskærm tegnet i JavaScript med Canvas 2D |
| `Backend/` | ASP.NET Core Web API, som gemmer resultater m.m. i databasen |
| `Arduino/` | Kode til Arduino-hardwaren |

## Tech-stack

- **Frontend:** Blazor WebAssembly – siderne kører i browseren. Blazor-siden indlejrer canvasset og taler med spilkoden via **JS interop** (fx når en fisk er fanget, og resultatet skal gemmes)
- **Spil:** JavaScript bruger Canvas 2D til at tegne fiskepladsen, kastemåleren og flådet. Banekortet og spilsiden bruger samme tegnefunktion for hver fiskeplads.
- **Backend:** ASP.NET Core Web API
- **Database:** [Neon.tech](https://neon.tech/) (serverless PostgreSQL)
- **Hardware:** Arduino Oplà IoT Kit (MKR WiFi 1010) – forbindes over både USB og WiFi
- **Deployment:** Skolens Dokploy – Test-ByteBait (fra `dev`) og Main-ByteBait (fra `main`), se [Deployment](#deployment-dokploy)

## Hemmeligheder

Koder, nøgler og connection strings må **aldrig** committes. Følgende er ignoreret i `.gitignore`:

- `arduino_secrets.h` / `secrets.h` (WiFi-koder, API-nøgler)
- `.env`-filer (fx Neon connection string)
- `appsettings.Development.json` og andre lokale appsettings
- Certifikater og nøglefiler (`*.pem`, `*.key`, `*.pfx` …)

Brug i stedet `dotnet user-secrets` eller miljøvariabler lokalt, og del eksempel-filer (fx `.env.example`) uden rigtige værdier.

## Branches og arbejdsgang

- **`dev`** er standard-branch. Alt arbejde kommer ind via pull requests mod `dev`.
- **`main`** bruges kun til releases. Hver fredag merges `dev` til `main` via en release-PR.
- Begge branches er beskyttet: ingen direkte push, mindst én godkendelse, og CI skal være grøn.

1. Tag dit næste issue fra det fastgjorte issue **📋 Sprint-board**.
2. Lav en branch fra `dev`, fx `S1-5-kast-detektion`.
3. Åbn en PR mod `dev` med `Closes #<nr>` i beskrivelsen.
4. En anden reviewer, CI bliver grøn, og PR'en merges. Issuet lukkes, og Dokploy deployer Test-ByteBait automatisk.

## Konventioner

| Område | Regel | Eksempel |
|--------|-------|----------|
| Sprog | **Kun engelsk** i spillet og koden: brugerflade, fejlbeskeder, cookie-politik og -banner, kode, felter, JSON og URL'er | "Username is already taken", `POST /api/account/register`, `{ "userName": "..." }` |
| Fejlsvar fra API'et | ASP.NET Core **ProblemDetails** (RFC 9457) med `title`/`detail` på engelsk | `{ "status": 409, "title": "Username is already taken", ... }` |
| Login | ASP.NET Core Identity med **cookie** (`HttpOnly`, `Secure`, `SameSite=Strict`) – spil og API ligger på samme domæne | – |
| Bruger-ID | Unikt `Guid` pr. spiller i databasen | – |
| Cookies | Kun teknisk nødvendige cookies (login, antiforgery). De kræver ikke samtykke, så login virker uden klik på banneret. Et informationsbanner ("Got it") og cookie-politikken på `/cookies` fortæller, hvilke cookies vi bruger ([cookievejledningen](https://digst.dk/tilsyn/sporingsteknologiomraadet/cookievejledningen/)) | – |

## Deployment (Dokploy)

Spillet deployes på skolens Dokploy i projektet **H3-Online-ByteBait**:

| App | Branch | Deployes når |
|-----|--------|--------------|
| **Test-ByteBait** | `dev` | CI er grøn efter en merge til `dev` (workflow **Deploy test**) |
| **Main-ByteBait** | `main` | Release-PR'en merges til `main` om fredagen (workflow **Release**) |

- Begge apps bygges fra `Dockerfile` i roden af repoet. API'et serverer også Blazor-filerne, så hver app er én container, der lytter på port 8080.
- Deploy sker via Dokploys deploy-webhooks, som ligger som GitHub Secrets `DOKPLOY_WEBHOOK_TEST` og `DOKPLOY_WEBHOOK_PRO`. Workflowet kalder først webhooket, når CI er grøn, så der kun deployes kode, der har bestået CI. Autodeploy skal være slået til i begge apps, ellers afviser Dokploy webhooket med 400.
- Skolens Cloudflare står for HTTPS. Containeren får requesten som HTTP, så API'et læser Cloudflares header `CF-Visitor` for at se, om spilleren brugte HTTPS. Siger headeren HTTP, sendes spilleren videre til HTTPS, for login og antiforgery virker kun over HTTPS. Mangler headeren, sendes man ikke videre, da Cloudflare taler HTTP med serveren og det ellers ville give en løkke.
- Domæner: Test-ByteBait kører på https://bytebait-test.mercantec.tech og Main-ByteBait på https://bytebait.mercantec.tech. Skolen står for HTTPS foran Dokploy (Cloudflare), så HTTPS er slået fra på domænerne i Dokploy.
- Miljøvariabler sættes i Dokploy under **Environment** – aldrig i repoet:
  - `ASPNETCORE_ENVIRONMENT` (`Staging` i test, `Production` i produktion)
  - `ASPNETCORE_URLS=http://+:8080`
  - `ConnectionStrings__Default` – Neon connection string i Npgsql-formatet `Host=...;Database=bytebait;Username=...;Password=...;SSL Mode=Require` (ikke `postgresql://...`, som Npgsql ikke kan læse). Branch `test` til Test-ByteBait, branch `production` til Main-ByteBait
  - `Database__MigrateOnStartup=true` – API'et opdaterer databasen med nye migrations, når containeren starter (se [Backend/README.md](Backend/README.md#migrations))

## Sprints og releases

| Sprint | Periode | Release | Mål |
|--------|---------|---------|-----|
| 1 – Hele kæden | 16.–20. nov | v0.1.0 | Oplà → browser → backend → Neon, kører på Dokploy |
| 2 – Spilbar kerne | 23.–27. nov | v0.2.0 | Fang en fisk på bane 1 kun med Oplà'en |
| 3 – Feature complete | 30. nov – 4. dec | v0.3.0 | Alle skal-krav virker, brugertest. Feature freeze |
| 4 – Finpudsning | 7.–11. dec | v1.0.0 | Fejlrettelser, balancering, docs og demo |

Hver release har et release-issue med den fælles release-DoD. Planen ligger i `.github/issues.json`.

## GitHub Actions

| Workflow | Hvad den gør |
|----------|--------------|
| **CI** | Bygger og tester .NET (mod en PostgreSQL-container, aldrig Neon), bygger Docker-imaget og tjekker, at containeren starter, tjekker JavaScript-syntaks, kører spillets modultests og kompilerer Arduino-sketchen. Kører ved PR og push til `dev` |
| **Deploy test** | Når CI er grøn på `dev`: kalder Dokploy-webhooket `DOKPLOY_WEBHOOK_TEST`, så Test-ByteBait deployes |
| **Release** | Ved merge til `main`: CI, tag + GitHub Release. Versionen tages fra PR-titlen ("Release v0.3.5") eller ellers fra sprint-milestonen, som så lukkes. Kalder derefter `DOKPLOY_WEBHOOK_PRO`, så Main-ByteBait deployes |
| **Sync sprint-plan** | Opretter labels, milestones og issues ud fra `.github/issues.json`. Overskriver ikke tekst i eksisterende issues |
| **Sprint-board** | Opdaterer **📋 Sprint-board** ved ændringer og hver hverdag kl. 07:30 |
| **PR → issue-status** | En PR med `Closes #12` sætter label `i-gang` på #12 |
