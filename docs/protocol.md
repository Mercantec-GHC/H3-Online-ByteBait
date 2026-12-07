# Beskedprotokol: Oplà ⇄ spil (v1)

Samme beskeder bruges uanset om forbindelsen er USB eller WiFi.
Hardware: Arduino MKR WiFi 1010 + MKR IoT Carrier Rev2.

## 1. Linjeformat

- ASCII-tekst, én besked pr. linje over USB, afsluttet med `\n` (`\r` ignoreres).
- `KOMMANDO` eller `KOMMANDO:arg1:arg2`. Kommandoer med STORE BOGSTAVER, argumenter er heltal eller faste ord.
- Maks. 32 tegn pr. spilbesked (uden `\n`).
- USB: 115200 baud, 8N1. Browseren bruger Web Serial (Chrome/Edge).
- WiFi: Oplà'en forbinder ud til backend (Dokploy) over en sikker WebSocket-forbindelse (WSS). Hver spilbesked sendes som en individuel tekstframe uden linjeskift. Backend sender beskederne videre til spillet. Oplà'en kører ingen server.

## 2. Oplà → spil

| Besked | Betydning | Argumenter |
|---|---|---|
| `HELLO:<via>:<v>` | Sendes ved opstart/forbindelse | via = `USB`/`WIFI`, v = protokolversion (`1`) |
| `THROW:<styrke>` | Kastebevægelse registreret | 0–100 (blødt = lavt vand, hårdt = dybt vand) |
| `HOOK` | Ryk opad. Spillet afgør udfaldet ud fra flådets tilstand | – |
| `TILT:L` / `TILT:R` | Træk til venstre/højre og løft (hale ind) | – |
| `HOLD:1` / `HOLD:0` | Holdt helt stille / bevæger sig igen (give line) | – |
| `YANK` | Spillerens hårde træk, når LED'erne er blå. Med kalibrering fra spillet: det træk, spilleren selv har vist, fx tilbage som et omvendt kast (afsnit 11) | – |
| `PONG:<n>` | Svar på `PING:<n>` | n = tæller |
| `CALREST:<x>,<y>,<z>` | Hvilepositionen, svar på `CAL:REST` (S3.17) | milli-g, heltal |
| `CALMOVE:<op>,<hx>,<hy>,<hz>` | Én målt bevægelse, svar på `CAL:MOVE` (S3.17) | milli-g, heltal, se afsnit 11 |
| `CALFAIL:<trin>` | Ingen måling inden for 10 sek. (S3.17) | `REST` eller `MOVE` |
| `CFG:OK` | Spillerens kalibrering er taget i brug, svar på den sidste af `REST`, `RIGHT` og de fire `MOVE` (S3.17) | – |

`HOLD` sendes kun ved skift (1 = stille, 0 = bevægelse), ikke løbende.
Gentagne beskeder af samme type må ikke sendes oftere end hvert 100. ms.

## 3. Spil → Oplà

| Besked | Betydning | Argumenter |
|---|---|---|
| `LED:<farve>` | Alle 5 LED'er i samme farve | `RED`, `YELLOW`, `GREEN`, `BLUE`, `OFF` |
| `BUZZ:LOST` | Fisk mistet ("EEEEEEEUUHH") | – |
| `PING:<n>` | Tjek forbindelse og mål forsinkelse | n = tæller |
| `CAL:<trin>` | Kalibrering: mål hvile eller næste bevægelse, eller afslut (S3.17) | `REST`, `MOVE`, `END` |
| `REST:<x>,<y>,<z>` | Spillerens hvileposition (S3.17) | milli-g |
| `RIGHT:<x>,<y>,<z>` | Spillerens retning for "højre" (S3.17) | enhedsvektor × 1000 |
| `MOVE:<b>,<op>,<side>,<frem>` | Én af spillerens typiske bevægelser (S3.17) | b = `H` (ryk), `Y` (yank), `R` (højre), `L` (venstre). milli-g |

Brug af `LED`:
- Timingmåleren sender zonens farve (`RED`/`YELLOW`/`GREEN`) ved zoneskift. Ved et bedømt kast erstatter `LED:OFF` ventende zonefarver. Lysene forbliver slukket under gemning, nap og bid, og næste kastemåling begynder med rød.
- På niveau 1 åbner `Yank now!` og `LED:BLUE` samme yank-vindue. `HOLD:0` alene holder vinduet åbent. Fortsætter fighten efter et yank eller fristens udløb, sendes `LED:OFF`. Blåt slukkes i en skjult fane og kan tændes igen, når spilleren vender tilbage til et aktivt vindue.
- Ved fangst sendes `LED:GREEN` én gang. På den tilsluttede stang lyser alle fem LED’er grønt, indtil spilleren vælger **Cast again**. Genforbindes stangen på resultatskærmen, sender spillet `LED:OFF`. Ved tab slukkes eventuelt lys, og `BUZZ:LOST` sendes én gang. Når stangens 60 sekunder løber ud under en fight, er fisken tabt: spillet viser "Fish lost", gemmer tabet og sender `BUZZ:LOST`. Et mistet bid (fisken når aldrig at blive kroget), udløb af de 60 sekunder før krogningen eller en afbrudt USB-forbindelse udløser ingen tabslyd.
- Skrivekøen erstatter ventende zonefarver og forældet blåt. Kampens udfald kommer før næste kastemålers `LED:RED`. En afbrudt forbindelse kasserer ventende feedback. Ved bevidst frakobling forsøger spillet at afslutte med `LED:OFF`.

## 4. Ugyldige beskeder

- Ukendt kommando, forkert antal argumenter eller tal uden for området: **ignorer** beskeden.
- Svar højst én gang pr. sekund med `ERR:<kode>`: `UNKNOWN`, `ARGS`, `RANGE`, `TOOLONG`.
- Over 32 tegn: kassér resten af linjen, send `ERR:TOOLONG`.
- Dårlig input må aldrig få programmet til at crashe eller hænge.
- Spillet sender `PING` hvert femte sekund. Hvis spillet ikke har modtaget et matchende `PONG` i 15 sekunder, er forbindelsen tabt.
- Ved USB-timeout frigiver spillet porten og viser `USB connection lost. No reply for 15 seconds.` Spilleren vælger **Connect USB** for at oprette en ny forbindelse.

## 5. Forsinkelse

- Spillet måler tur/retur-tid med `PING:<n>` / `PONG:<n>` (forsinkelse ≈ halvdelen).
- Spillet bruger tallet til at aflæse nålen, hvor den var, da kastet skete.
- Ved USB-krogning bruger spillet tidspunktet, hvor browseren modtog linjeskiftet i `HOOK`. De 250 ms til kastets styrkemåling og den målte USB-forsinkelse gælder kun `THROW`. Et ryk ved nap skræmmer fisken. Under biddet kroger det fisken. [Flådets timing og de tre udfald](../Frontend/README.md#hooking-a-fish-on-game)
- Oplà'en svarer på `PING` med det samme og må ikke vente på andet.

## 6. Valg af USB eller WiFi

I sprint 1 bruger spillets sketch USB som standard. Den særskilte [WiFi-prøve](../Arduino/README.md#ét-fysisk-kast-over-wifi-til-browseren-44b) vælges ved at bygge med `WIFI_THROW_PROBE=1`. Den sender ét `THROW` pr. kast over HTTPS til testfanen og bruger Serial til log.

Trinnene nedenfor beskriver det automatiske transportvalg implementeret i S3.9 (#38).

1. Ved opstart venter Oplà'en op til 5 sek. på, at USB-porten åbnes (`Serial`). Er Serial aktiv, afsluttes ventetiden tidligst efter 1 sek.
2. USB er førstevalget. Er der ingen aktiv seriel forbindelse, forsøger Oplà'en automatisk at oprette en WiFi-forbindelse.
3. Hold touch-knap 0 nede ved opstart for at tvinge WiFi. Ventetiden afsluttes straks, når trykket registreres. Tvungen WiFi gælder indtil næste genstart.
4. Oplà'en sender `HELLO:<via>:1`, når opstartskalibreringen er afsluttet og transporten er tilgængelig. Beskeden sendes også ved transportskift og genforbindelse.
5. WiFi-navn, kode, backend-adresse, port og autentificeringstoken ligger i `arduino_secrets.h` (aldrig i git).
6. Åbnes en seriel forbindelse efter etableret WiFi, skifter Oplà'en automatisk til USB, medmindre WiFi er tvunget. Lukkes den serielle forbindelse, forsøger Oplà'en igen at forbinde via WiFi.

### Opstartsvindue

Opstartsvinduet er ændret fra de planlagte 2 til maksimalt 5 sekunder for at give spilleren bedre tid til at aktivere touch-knap 0. Ved aktiv Serial kan opstarten fortsætte efter 1 sekund, så USB-brugere ikke skal vente unødvendigt.

### WebSocket og autentificering

- Oplà'en forbinder til `wss://bytebait-test.mercantec.tech/api/opla/ws`.
- Oplà'en anvender backendens eksisterende tokenbaserede autentificering fra PR #124.
- Efter etablering af WebSocket-forbindelsen sender Oplà'en `AUTH:<token>`.
- Token oprettes på spilsiden under Oplà over WiFi.
- Ved normal USB/WiFi-kommunikation anvendes `WIFI_THROW_PROBE=0`.

### Genforbindelse og beskedkø

- Oplà'en forsøger automatisk at genoprette WiFi-forbindelsen ved forbindelsestab.
- Nye forbindelsesforsøg udskydes under kamp og kalibrering.
- Beskedkøen kan indeholde op til 8 udgående beskeder og regulerer afsendelseshastigheden under en aktiv WiFi-forbindelse.
- Køen tømmes ved forbindelsestab. Beskeder fra perioden uden forbindelse gemmes ikke til senere afsendelse.
- Et forbindelsesforsøg kan midlertidigt blokere firmwaren. Kast, der udføres under et blokerende forbindelsesforsøg, kan derfor gå tabt.

## 7. Eksempel

```
Oplà → spil:  HELLO:USB:1
Spil → Oplà:  PING:1
Oplà → spil:  PONG:1
Spil → Oplà:  LED:YELLOW
Spil → Oplà:  LED:GREEN
Oplà → spil:  THROW:72
Spil → Oplà:  LED:OFF
Oplà → spil:  HOOK
Spil → Oplà:  LED:BLUE
Oplà → spil:  YANK
Spil → Oplà:  LED:GREEN
```

## 8. Til v0.1.0 (20/11)

Kun disse beskeder skal virke i første release: `HELLO`, `THROW`, `LED:<farve>`, `PING`/`PONG`.
Resten (`HOOK`, `TILT`, `HOLD`, `YANK`, `BUZZ`) kommer i sprint 2.

## 9. Bevægelser og kampfase (S2.1, #17)

`HOOK`, `TILT:L`, `TILT:R`, `HOLD:1`/`HOLD:0` og `YANK` er alle accelerationer, ligesom `THROW`.
Oplà'en kan ikke se forskel på dem uden at kende fasen, så den har to tilstande:

| Tilstand | Hvad Oplà'en leder efter | Skifter til næste tilstand når |
|---|---|---|
| **Kast** (ved start) | kun `THROW` | `THROW` er sendt → kamp |
| **Kamp** | kun `HOOK`, `TILT`, `HOLD`, `YANK` | spillet sender `LED:RED` eller `LED:YELLOW` (nyt timingmåler-kast), `BUZZ:LOST` eller efter 60 sek. → kast |

Konsekvenser for spillet:
- Spillet kan ikke få `THROW` og `HOOK` for den samme bevægelse. Skiftet venter på, at armen er stoppet, begge veje:
  - **Efter `THROW`** leder Oplà'en først efter ryk, når den har været i ro i 150 ms (højst 1,5 sek.). Så læser den også igen, hvad der er "op", fordi stangen kan holdes i en ny vinkel efter kastet.
  - **Efter kampen** starter kastgenkendelsen i sin pause: næste `THROW` kommer tidligst efter 1 sek. og først, når Oplà'en er i ro (højst 3 sek.). Et ryk, der får spillet til at sende `LED:RED`, bliver altså ikke også til et kast.
- `THROW` starter kampfasen. Den fortsætter, når spillet sender `LED:OFF` under nap og bid, så `LED:OFF` afslutter ikke kampen.
- Næste kast kan først registreres, når kampfasen er slut. Den slutter, når spillet sender `LED:RED` eller `LED:YELLOW`, når spillet sender `BUZZ:LOST`, eller efter 60 sekunders timeout.
- `LED:RED` og `LED:YELLOW` i de første 300 ms efter `THROW` afslutter ikke kampen. Det er en zonefarve, der allerede var på vej, før spillet fik kastet. Næste zoneskift afslutter den i stedet.
- `BUZZ:LOST` afspiller lyden "EEEEEEEUUHH" og afslutter kampfasen. Andre værdier end `LOST` giver `ERR:RANGE`, og kampen fortsætter.
- Alle beskeder fra spillet har præcis ét argument. Mangler det, er det tomt, eller er der flere dele (`LED`, `LED:`, `LED:RED:EXTRA`, `BUZZ::LOST`, `PING:1:2`), giver det `ERR:ARGS`. `PING` skal have et tal, ellers `ERR:RANGE`.
- `HOLD:1` kommer, når Oplà'en har holdt sig helt stille i 400 ms, også før fisken bider. Spillet bruger den kun i kampfasen.
- Browseren husker kun `HOLD` for det aktuelle kast. Ved kampens afslutning, kabelbrud eller niveauskift starter næste kast uden hold, også hvis Oplà’en aldrig sendte `HOLD:0`. Efter kabelbrud vælger spilleren **Connect USB**. Den nye forbindelse gentager ingen lys- eller lydsignaler fra fighten.
- En skjult fane pauser fightens reaktionstid. De 60 sekunder regnes fortsat fra det oprindelige `THROW`. Er fristen nået ved tilbagekomst under en fight, er fisken tabt (`BUZZ:LOST`). Er den nået, mens flåddet stadig var ude, genstarter måleren uden fangst eller tabslyd.
- Bevægelserne kommer først ca. 150 ms efter, de er startet (Oplà'en måler toppen, før den vælger).
- `HOOK` = moderat ryk opad, `YANK` = hårdere og hurtigere ryk opad.

## 10. Kalibrering og følsomhed (S2.2, #18)

Kalibreringen ændrer ingen beskeder. Den påvirker kun, hvornår og hvor let Oplà'en sender dem.

- **Ved opstart** venter Oplà'en, til den holdes stille i 1,5 sek. (LED'erne er gule), og gemmer hvilepositionen (grøn). Giver den op efter 6 sek. (rød), bruges standardværdierne.
- `HELLO:<via>:1` sendes først efter opstartskalibreringen, når transporten er tilgængelig. Ved aktiv USB-forbindelse fra opstart kan der gå ca. 7 sek. fra opstart, før spillet hører noget. Ved WiFi afhænger den samlede opstartstid også af etableringen af netværks- og WebSocket-forbindelsen.
- **Følsomhed:** fem niveauer (standard 3). Grænserne, der starter et kast eller en bevægelse, divideres med niveauets værdi, så niveau 3 giver præcis værdierne i `config.h`. Grænserne for at være i ro (`HOLD`, og hvornår et kast eller ryk er slut) er de samme på alle niveauer. Niveauet nulstilles ved genstart.
- **Lysene:** mens Oplà'en selv bruger LED'erne (gul kalibrering, grønt/rødt resultat, lilla niveauvisning), gemmes spillets farver og vises først bagefter.
- **Berøringsknapper:** pad 1 = mindre følsom, pad 2 = mere følsom, pad 3 = kalibrér igen. Pad 0 er reserveret til at tvinge WiFi (#38). Knapperne ignoreres i kamp-tilstand.
- Ny kalibrering via pad 3 blokerer ikke: `PING` besvares, mens LED'erne er gule, og giver den op, bruges standardhvilepositionen.

## 11. Kalibrering fra spillet (S3.17, #117)

<!-- BESLUTNING | af: @Bmantaz | berører: S3.17 (#117), S2.5 (#21) | ejer af beslutningen: @Bmantaz -->
> [!NOTE]
> **BESLUTNING fra Bjarke (@Bmantaz) i S3.17 (#117):**
> - Kalibreringen bor i spillet og gemmes på den spiller, der er logget ind (`/api/account/calibration`, se `api-contract.md`). Oplà'en måler kun og bruger det, spillet sender.
> - **Yank er spillerens eget hårde træk**, fx tilbage mod sig selv som et omvendt kast. Det er ikke længere kun "hurtigt træk opad". Spilleren viser selv, hvordan ryk, yank og træk til hver side ser ud.

**Hvorfor:** Folk holder Oplà'en forskelligt. Med faste grænser og en fast sensorakse for "til siden" (`MOTION_LAT_AXIS`) virkede sidetræk ikke, når Oplà'en blev holdt lodret, og "træk og løft" kunne blive til `HOOK`.

**Tre retninger.** Hver bevægelse beskrives med, hvor langt den går:
- **op**: langs tyngdekraften fra hvilepositionen
- **side**: langs spillerens "højre" (+) eller "venstre" (−)
- **frem**: den tredje retning, frem eller tilbage (op × højre). Et yank tilbage som et omvendt kast ses her.

**Forløbet første gang** (kalibreringsskærmen under USB-kontrollen på `/game`):
1. Spilleren vælger greb: vandret eller lodret.
2. `CAL:REST`: Oplà'en venter, til den er stille i 1 sek., og svarer `CALREST:<x>,<y>,<z>`. Hvilepositionen bliver "op".
3. `CAL:MOVE` tre gange for hver bevægelse: ryk op, yank, træk til højre, træk til venstre. Oplà'en venter, til forrige forsøg er stoppet (0,2 sek. i ro). Den begynder at måle ved 0,5 g, som i kampen, så en lille bevægelse før trækket ikke tæller. Den måler i 150 ms (samme vindue som i kampen) og svarer `CALMOVE:<op>,<hx>,<hy>,<hz>`:
   - `op` er den største acceleration opad.
   - `hx, hy, hz` er det **første** skub på tværs af "op", i sensorens akser. Et træk til højre accelererer først til højre og bremser derefter til venstre. Retningen er starten af trækket, ikke opbremsningen.
4. `CAL:END`: Oplà'en leder efter kast igen. Kast og bevægelser er slået fra fra første `CAL:` til `CAL:END`, så et yank under kalibreringen ikke bliver et `THROW`. Siger spillet intet i 60 sek., slutter kalibreringen af sig selv.

**Spillet regner ud** (`CalibrationMath` i Blazor-klienten):
- "Højre" er gennemsnittet af retningerne for højretræk og de modsatte retninger for venstretræk. Et træk, der peger den forkerte vej, giver en fejl.
- Hver bevægelse bliver et punkt (op, side, frem), gennemsnittet af forsøgene.
- **Hvert forsøg skal ligge tættest på sin egen bevægelse.** Ellers ville Oplà'en blande dem sammen i kampen, og spilleren får fx "A 'Yank' looked like 'Pull right'" og tager kalibreringen om.

**Ved hver forbindelse** henter spillet kalibreringen og sender `REST`, `RIGHT` og `MOVE:H`, `MOVE:Y`, `MOVE:R`, `MOVE:L`. Når den sidste af de seks er kommet, svarer Oplà'en `CFG:OK` og bruger spillerens kalibrering, til den genstarter:
- En bevægelse starter ved halvdelen af spillerens blødeste bevægelse (mindst 0,15 g).
- Oplà'en sender den af spillerens fire bevægelser, hvis punkt den nye bevægelse ligger tættest på. Er den svagere end startgrænsen, sendes intet.
- "Højre" og "frem" følger med, hvis stangen holdes i en ny vinkel, fordi opad-delen trækkes fra.
- `HOLD` og kastet bruger stadig grænserne i `config.h`.

Uden kalibrering fra spillet virker Oplà'en som før (afsnit 9 og 10).

**Testet 30/11** på Bjarkes Oplà, holdt lodret: kalibreringen blev godkendt, og i kampen gav ryk, højre, venstre, yank (tilbage), højre, venstre præcis `HOOK`, `TILT:R`, `TILT:L`, `YANK`, `TILT:R`, `TILT:L`.

**Linjelængde:** Alle værdier er heltal i milli-g og højst 9999, så den længste linje (`MOVE:H,-9999,-9999,-9999`) holder sig under 32 tegn.
