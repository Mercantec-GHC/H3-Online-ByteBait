# Frontend

ByteBait's frontend is a standalone Blazor WebAssembly app targeting .NET 10.
The project is in `Frontend/ByteBait.Client/` and is included in the root solution.

## Requirements

- .NET 10 SDK. A .NET runtime alone cannot build the project.
- A current browser, such as Chrome or Edge.
- Node.js 22 for JavaScript syntax checks and module tests; no npm packages are required.

## Run locally

Run these commands from the repository root:

```powershell
dotnet restore ByteBait.slnx
dotnet run --project Frontend/ByteBait.Client --launch-profile http
```

Open <http://localhost:5173>. The development server does not open a browser automatically.
Local development uses HTTP on localhost, so no development certificate is needed.
Stop the server with `Ctrl+C`.

The home page offers **Sign in to choose a fishing spot** and **Practice**. Signing in
from the spot link returns the player to the home page. Practice opens `/game` on Nordborg Sø.

`/game` needs a signed-in player (#77), and the standalone client has no API to sign in
against, so it shows **Couldn't check your login**. To play, run the API with a local PostgreSQL
database and the `https` profile, open <https://localhost:7172> and sign in or create
an account on that instance. Choose **Nordborg Sø → Play level 1** for a level where
catches count, or **Practice** to try the meter. The [browser tests](#cast-saving-tests-in-chrome) can use the
standalone client with controlled account, lane and cast responses. See the
[backend setup](../Backend/README.md).

## Choosing a fishing spot

After sign-in, the home page reads `GET /api/lanes` and shows one card per spot.
Each card lists both levels and shows your saved catches and the target for each.
New players can choose **Nordborg Sø → Play level 1**. The other seven levels show
**Locked**. Once you finish the first level, the same card offers **Replay level 1**
and **Play level 2**. Click the level you want or use Tab and Enter. Each link opens
the level ID supplied by the server, and the game checks access again on entry.
A spot with no levels shows **Unavailable**.

On the game page, the spot name, level number and **Level progress** show where
you are and how many fish you have caught towards the target. When a saved catch
completes a level, the game checks the latest fishing spots and names the next
level if it has opened. Choose **Continue to hub**, then **Back to the start page**
and select the new level on its card. When all eight levels are complete, the
last catch at Vejle also offers **Choose a fishing spot** for a replay.

After a hook or fight, **Cast again** starts the meter on the same level. To change
spots, choose **Back to home** next to **Casting meter**. The cards reload your
current progress. Pick an unlocked level, then start the meter and choose **Connect USB**
again on the new game page. If the lane lookup fails, choose
**Try again**. If the login expires, sign in again to see the account’s spots.
The [lane API contract](../docs/api-contract.md#baner-og-niveauer-s32--backend-lavet) describes the unlock and completion fields.

![Nordborg Sø offers Replay level 1 at 5/5 fish and Play level 2 at 2/5. Both levels at each of the other three spots are locked.](../docs/screenshots/fishing-spots.png)

### Weather at the fishing spot

After the game checks access to the selected level, it requests the weather for the parent lane.
Both levels on Gudenåen use Silkeborg's weather. The Chrome test opens `/game?levelId=43`
with controlled level data and checks for one `GET /api/lanes/2/weather`.

The line below **Level progress** shows the city and **Day** or **Night**. Rain adds falling
drops, wind ripples the water, and storm brings low clouds and breaking waves. A dry storm
can appear without rain. The needle, float and fight cues are drawn in front of the weather.
Pausing the meter freezes the scene. With reduced motion enabled, the weather stays still
throughout play. Practice and the home cards use clear daylight.

| Clear day on Gudenåen | Bite during a storm at night on the same river |
| --- | --- |
| ![Casting meter above the river in daylight](../docs/screenshots/gudenaa-weather-day.png) | ![Two bite rings visible on the dark river below the rain](../docs/screenshots/gudenaa-weather-storm-night.png) |

Both images come from Chrome with controlled weather responses. The lane observation sets the
[green zone width](#casting-meter) when the meter starts. Once a level cast is saved, its
own receipt sets the [waits and bite window](#hooking-a-fish-on-game).

You can start the meter while the weather loads. **Last known weather** shows the time
of a cached observation in UTC and the scene uses that observation. If the lookup fails,
the game shows **Weather unavailable** and uses clear daylight. Choose **Retry weather**
to fetch it again during play. Switching spots starts a lookup for the new lane.

To check a level in Chrome with the local HTTPS API and an Oplà, sign in, select an open
level and check the city above the canvas. Choose **Connect USB**, complete the grip
calibration if prompted and start the meter. Check that the five LEDs follow the needle.
Cast, then pull when the float disappears and two rings appear. Land the fish, check
that **Level progress** increases and choose **Cast again** to restart the meter.
See the [Chrome tests](#cast-saving-tests-in-chrome) to reproduce wind, storm or a weather outage.

## Accounts

The bar at the top shows who is signed in, with **Sign in** and **Create account** or
**Sign out**. `/login` and `/register` use the account endpoints in the
[API contract](../docs/api-contract.md). A page with `[Authorize]` sends a signed-out
player to `/login` and back afterwards. `/admin` is the admin panel, where fish species are
created, edited and deleted (#27). It needs the `admin` role; see the
[backend setup](../Backend/README.md) for how to give it. A warning lists the lanes that are
missing a rarity at a depth, and lanes with no species at all, where a cast gives no fish. A form remembers the
species' `version`, so if another admin saved it in the meantime, the save is turned down with
**Open the latest version**. Edit and Delete are locked while a save or delete is on its way, and if the list
can't be fetched again afterwards, **Try again** fetches it.

`/admin/balance` balances the game (#36): the catch chances and cast multipliers, equipment prices and how many
fish each level needs. A table shows what a cast in each zone gives with the values in the form, and the form
turns down rare and legendary over 100 % in the best zone before anything is sent. The chances are saved
together. A price or a level is saved one row at a time, and if another admin saved that row first, the page
shows their value instead.

`/admin/stats` shows how often each fish is caught (#37), so the admin can see whether the balancing works.
One table shows each rarity's share of the fish hooked in each cast zone, to compare with the catch chances on
`/admin/balance`. The others show hooked, caught, lost and catch rate per lane and per species. Catch rate is
caught out of the fights that ended. **Update** fetches the numbers again.

[Admin tests in Chrome](#cast-saving-tests-in-chrome) run like the cast tests:
`node --test Frontend/ByteBait.Client.Tests/browser/admin-panel.test.cjs`, `admin-balance.test.cjs` and
`admin-stats.test.cjs`.

The login cookie is `HttpOnly`,
so the client asks `GET /api/account/me` who is signed in (`PlayerAuthenticationStateProvider`).

Only a real answer is kept: `200` (signed in) or `401` (signed out). If the check gets no answer, for example a
timeout or a `503` while the API or the database is waking up, a page that needs login shows
**Couldn't check your login** with **Try again** instead of sending the player to `/login`. The player may still be
signed in, so **Try again** asks once more and opens the same page, also the same level.

Every `401` from the API means the login cookie has expired (`LoginExpiredHandler`). The page then stops showing
the player as signed in. If that happens during a cast, `/game` sends the player to `/login` and back to the same
level afterwards. Leaving the game page releases USB, so choose **Connect USB** again after signing in.

**Sign out** only signs the player out on the page once the API has confirmed it. If the API doesn't answer, the
bar shows **Couldn't confirm that you're signed out. Try again.**, so the next person on a shared PC isn't left
signed in as them.

## Aquarium

`/aquarium` (#35) shows the player's kept fish swimming in a tank, with a table of species, rarity, weight,
length, lane, level and when the fish was caught (in the player's own time zone). A longer fish is drawn bigger,
and the colour shows the rarity. With reduced motion the fish stay still.

- **Caught fish you can keep** lists the caught fish that aren't sold or kept yet. **Keep** moves one to the
  aquarium, and **Remove** takes it out again so it can be sold. The game's catch screen (#21) and the hub can
  call the same endpoint later.
- **Share** gives a link, `/aquarium/{shareCode}`, that anyone can open without logging in. It shows the
  player's username and the fish in the aquarium. **Stop sharing** makes the old link stop working.

The aquarium tests in Chrome run like the cast tests: `node --test Frontend/ByteBait.Client.Tests/browser/aquarium.test.cjs`.

## Cookie notice

On the first visit every page shows a notice that ByteBait only uses necessary cookies, with **Got it** and a link
to the cookie policy on `/cookies`. Every page also links to the policy at the bottom. **Got it** is remembered in
local storage (`bytebait_cookie_notice`), so the notice stays away until the policy changes. Raise
`CookieBanner.PolicyVersion` when a cookie is added or changed, and update the table on `/cookies`. Login and
saving casts work without clicking the notice (S2.15).

## Casting meter

After sign-in, practice (`/game`) opens on Nordborg Sø without requesting the player's lanes.
A direct level link looks up its `levelId` in `GET /api/lanes`. The parent lane's number selects
the view. With the seed data, levels 1 and 2 overlook Nordborg Sø and levels 3 and 4 overlook
the Gudenå upstream of Resenbro. Levels 5 and 6 look across Ringkøbing Havn towards
the fishing sheds at Fiskerstræde. Levels 7 and 8 face open water at the mouth of Vejle Fjord,
with Trelde Næs at the right-hand edge of the horizon.
The game draws each illustrated scene once per visit and reuses it behind the needle and float.

For example, open `/game?levelId=3`, `/game?levelId=5` or `/game?levelId=7` with a player who has unlocked that level.
While the lookup is pending, the page shows **Loading level…**. A locked lane or level shows
**This level is locked.** An unknown ID shows **Level not found.** Both provide **Back to home**.
If the lookup fails, choose **Try again**. An expired login returns you to the same level link
after sign-in. The meter and **Connect USB** become available when the open level is ready.
If the server locks this level after entry, the next cast receives a `409` titled
`Level is locked`. The game closes the meter and USB session. **Choose a fishing spot**
returns to the home page and loads the levels you can currently play.

| Before the cast | Waiting for a bite |
| --- | --- |
| ![Black needle in the green zone above Nordborg Sø](../docs/screenshots/nordborg-meter.png) | ![Red and white float on the lake, with both hands on the rod](../docs/screenshots/nordborg-float.png) |

The black needle starts at rest on the left. Choose **Start meter** to sweep across the arc
in two seconds and back in two more. Wind narrows the green zone symmetrically on a level.

| Lane weather factor (`effects.greenZoneScale`) | Green starts at | Green ends at (exclusive) | Time in green per pass |
| --- | --- | --- | --- |
| 1 (calm) | 40% | 60% | 400 ms |
| 0.75 (windy) | 42.5% | 57.5% | 300 ms |
| 0.5 (strong wind) | 45% | 55% | 200 ms |

The ready meter uses the latest observation, including **Last known weather**. Practice,
unavailable weather and a missing or unknown factor use the calm width. Once the meter
starts, its bands stay fixed for that attempt. A later observation takes effect when the
next attempt starts, either automatically or after **Cast again**.

**Pause meter** freezes the needle. **Resume meter** continues in the same direction.
The meter waits for manual start even with reduced motion enabled. Switching tabs freezes
a running needle until the game is visible again. Returning to the game after leaving the
page opens a fresh meter.

`Pages/Game.razor` reads the level from the link. For a numbered level, `LevelFishingSession`
checks the player's access before opening the game. `FishingSession` owns
the keyboard-accessible controls and status for that visit. On first render the component
creates a game with `wwwroot/js/fishing-game.js`. The game hands the same canvas to
`timing-meter.js` during casting and to `float-run.js` while waiting for a fish. JavaScript uses differences
between visible animation-frame timestamps to move and draw the needle. Removing the canvas
cancels its frame and releases its listener and observer.

The 320 × 180 drawing buffer scales with the page. The arc is centered at (160, 138),
with a radius of 96 pixels and a 16-pixel stroke. The red bands occupy the outer 20% on each
side. Yellow fills the space between red and green. At a boundary the color on the right
applies in either direction. The same bands determine each frame’s painted arc, LED color
and recorded zone.

### Reading the needle history

`readMeterAt(canvas, targetMs)` returns `{ position, zone, frameTimestampMs }` for the last
frame drawn at or before `targetMs`. Both timestamps are milliseconds on the page's
`performance.now()` clock. Each frame records its zone immediately after its needle is drawn.
For example, if a green frame is drawn at 1180 ms and a yellow frame at 1220 ms, a lookup
for 1210 ms returns green with `frameTimestampMs` equal to 1180.

The target can be up to and including 500 ms before the lookup. During a visible rendering
stall, the last frame still describes the needle on screen, even when that frame is older
than 500 ms. Each canvas starts a fresh history with its first active frame after start,
resume or return to a visible tab. Pausing, hiding the tab or leaving the page clears its
history. An invalid target or a time outside the available history returns `null`.

## USB controller

Open `/game` in desktop Chrome or Edge on localhost or HTTPS. Close Arduino Serial Monitor
if it is using the controller. Choose **Connect USB** and select the MKR WiFi 1010 in
the browser's port picker. Once **USB connected.** appears, one valid `THROW:72` line
adds one to **Throws received**. When the game accepts a new throw, it also shows its strength. A cast can arrive
while the meter is paused. A new successful connection starts at zero.

`usb-controller.js` reads the port at 115200 baud, 8N1. Each connection has a separate
32-byte ASCII line buffer. LF completes a message and CR is ignored. The reader accepts
`HELLO:USB:1`, `PONG:<counter>`, `THROW:<strength>` (integer 0–100), `HOOK` and the fight inputs below. It can receive
a cast immediately after opening the port because the controller may already have sent
its startup greeting. Protocol errors are reported to the board at most once per second.
JavaScript timestamps the chunk that completes each throw with `performance.now()`.
Blazor counts every valid throw, including those without a score. During an active cast, additional throws only increase the counter.

The USB reader delivers each complete `HOOK` directly to the game's `hook(receivedAtMs)`.
Fight gestures go to `onFightInput(event, receivedAtMs)` in the same synchronous read loop.
Both use the browser's `performance.now()` when the read containing the newline completes.
Lines in one read share that timestamp and take effect in wire order, including before
the first latency reply. Timing compensation applies only to scored throws.

| USB line | Event |
| --- | --- |
| `TILT:L` / `TILT:R` | `type: "tilt"` with `direction: "left"` or `"right"` |
| `HOLD:1` / `HOLD:0` | `type: "hold"` with `holding: true` or `false` |
| `YANK` | `type: "yank"` |

A level cast remembers its latest hold while saving and waiting for a bite. A
side pull or yank can change distance only after that cast has hooked its fish.

### USB latency

The game sends a numbered `PING` when the port opens and every five seconds thereafter,
including while the meter is paused. JavaScript timestamps the actual write and the
received `PONG` with `performance.now()`. A matching echo gives the **Round-trip time**.
Half that value is the **Estimated one-way time**, assuming similar delays in both
directions. The page keeps the latest sample at full precision and displays milliseconds
to one decimal place. For example, an echo received 20 ms after sending gives a 10 ms estimate.

Before the first match the page shows **Measuring USB latency…**. After 15 seconds
without a matching reply, measured from opening or from the last accepted reply, the game
releases the port and clears the sample. Choose **Connect USB** to start a fresh measurement.
Unknown, duplicate and superseded echoes do not extend the deadline.

Choose **Disconnect USB** to release the port. Removing the cable or leaving the game also
ends the session. After reconnecting, an incomplete line from the previous session is
discarded. See the [controller protocol](../docs/protocol.md) for the message format.

### Live zone on the Oplà LEDs

All five LEDs follow the zone under the moving needle. Connecting during green sends
`LED:GREEN` immediately, even before the first latency reply. Across a full outward
sweep the board receives red, yellow, green, yellow and red. Frames in the same zone
share one command. A scored throw stops the meter and queues `LED:OFF` immediately.
This replaces any color waiting for the writer. A write already handed to the port can finish.

`subscribeZone(canvas, listener)` reports the current zone immediately and each change
after drawing. It reports `off` while the meter is ready, paused or hidden. Resume or
return to the running game to light the LEDs on the first visible frame. The USB session
writes these updates on the same writer as its probes. If a write stalls, the newest
waiting color replaces earlier ones. Disconnecting or leaving the page removes the
listener and attempts a final `LED:OFF` before releasing the port.

### Cast zone at the trigger

The controller reports strength after its 250 ms peak-measurement window. Since the USB
message carries no trigger timestamp, the browser estimates it by subtracting 250 ms and
the current connection's latest one-way latency from the receipt time. It looks up the last
frame drawn on the game canvas at or before that instant. A throw received at 1260 ms
with a 20 ms round trip targets 1000 ms. If the last frame visible at 1000 ms was green
and the needle is yellow on receipt, the page shows **Last cast zone: Green** and replaces
the meter with a still float. The result keeps the estimated trigger time (1000 ms in this example)
as `castAt` in ISO 8601 UTC, using the page's `performance.timeOrigin`.

Before the connection's first matching echo, a throw shows **Cast not scored. Waiting
for USB latency.** A paused or hidden meter, a trigger before the first active frame, or
a target older than 500 ms gives **Cast not scored. No meter history for this throw.**
Either message replaces the previous zone. A new connection clears the last throw.

### Save a scored cast

For each scored throw, Blazor first fetches `GET /api/account/antiforgery` on the
game's origin. It sends the returned token in `X-XSRF-TOKEN` on one `POST /api/casts`.
The signed-in player's cookies accompany both calls. The JSON carries the
historical `zone`, `strength` divided by 100, and the estimated trigger time `castAt`
in UTC. For example, `THROW:72` in green sends a strength of `0.72`, while the raw
strength on screen stays at 72. Throws without a score only update the local counter.

**Saving cast…** appears below the zone while the request is pending. **Cast saved.**
means the API returned `201 Created` after writing to PostgreSQL. Both requests
share one ten-second deadline. A failed token fetch shows **Cast was not sent.**
A `401` shows **Sign in to save your cast.** and sends the player to `/login` (see [Accounts](#accounts)). A rejected POST (`400`) shows
**Cast rejected by the server.** An unexpected or lost POST response, including
a timeout, shows **Cast save could not be confirmed.** The insert may already have
succeeded, so the client never repeats the POST. After a failure the meter starts a fresh sweep
from red. A disconnected session or a previous visit cannot start the float from a late cast receipt.
See the [Sprint 1 API contract](../docs/api-contract.md#gem-et-kast).

### Hooking a fish on /game

On a scored throw the arc disappears and the float rests on the surface while the token and cast requests are pending.
On the illustrated lanes, the scenery, hands and rod stay in place through both nibbles,
the bite and the return to the meter.
USB latency probes continue during the requests.
In practice mode a 201 starts the fishing clock when the page is visible. For a level cast,
the receipt must also contain the fish for that level. Only one cast owns the canvas.
During each 800 ms nibble only the red tip is visible. A pull then shows **Fish scared away**.
When the tip disappears and two rings appear, a pull hooks the fish. Each level cast gets
its timing from the `weatherEffects` in its own receipt. In rain, `biteWaitScale` of 0.5
halves the first wait and both pauses. A `biteWindowScale` of 1.25 extends the bite
from 1,500 to 1,875 ms. Each missing or unknown numeric factor defaults to 1.
Practice uses normal timing. Each phase begins at the listed time on the visible fishing clock.

| Normal | Rain | Float | Result of a USB pull |
| --- | --- | --- | --- |
| 0 ms | 0 ms | Resting on the surface | Keep waiting |
| 1,500 ms | 750 ms | First nibble | Fish scared away |
| 2,300 ms | 1,550 ms | Resting on the surface | Keep waiting |
| 3,200 ms | 2,000 ms | Second nibble | Fish scared away |
| 4,000 ms | 2,800 ms | Resting on the surface | Keep waiting |
| 4,900 ms | 3,250 ms | Underwater, two rings visible | Start the fight on the selected level. In Practice, show **Fish hooked**. |
| 6,400 ms | 5,125 ms | Bite ends | Fish escaped if still unresolved |

Open `/game` for **Practice mode**. It omits `levelId` from the POST and allows the full
hook sequence for a signed-in player. Open `/game?levelId=<id>` with the ID of an
unlocked level for a level cast. The client includes that `levelId` alongside
`zone`, `strength` and `castAt`. Changing level or switching to practice ends the current
attempt and releases USB. Use **Connect USB** on the new screen.

For a level cast the client checks the 201 body for the requested level, a positive cast
`id` and the server's `fish`. A hook during the bite passes `{ castId, levelId, fish, fightStrength }`
to `FishingSession.OnGameState`. The client reads `gear.fightStrength` from that cast.
The server has already combined weather and line strength. Older receipts with missing or
null `gear` use a neutral factor of 1.0. Distance updates and the local outcome refer
to that same cast. The fish carries `speciesId`, `name`, `rarity`,
`weightKg` and `lengthCm`. Its details stay hidden for the fight. With a missing fish,
a mismatched level, an unreadable receipt or gear without a finite positive strength, the page shows **Cast saved, but no fish
is available for this cast.** and restarts the meter. Practice hooks carry no fish.

The level cast uses the API from [backend PR #101](https://github.com/Mercantec-GHC/H3-Online-ByteBait/pull/101).
The server uses the cast's depth when selecting a species and falls back to the lane's
other species if necessary. A lane with no species returns a null fish.

After either loss the meter starts from red with an empty previous-cast history. The
result stays visible until the next scored cast. In Practice, a successful hook shows
**Fish hooked** until **Cast again**. The LEDs stay off throughout
saving, nibbles and the bite.

Switching tabs pauses the float. When the confirmed cast starts or resumes in a visible
tab, its remaining phases must fit within the firmware's 60-second motion window,
measured from receipt of the original throw. An exact fit allows play to continue.
If time is short the game shows **Controller motion window expired. Cast again.**
and restarts the meter. If the port disconnects or its 15-second heartbeat expires,
the game discards the active cast. Choose **Connect USB** to reconnect.

### Fighting a fish

On any unlocked level, hooking the fish during the bite shows
**Fight in progress.** and **Distance: 50** on the selected level's scene.
The fish starts swimming left, so a right pull changes the displayed
distance to 40. The meter stays stopped during the fight. While the fish swims,
a pull against its direction reels it in by 10. A pull with the fish adds
`10 × fightStrength` to the distance. Each fight uses the strength from its own cast receipt.
For example, the first wrong pull takes the distance from 50 to 62 at strength 1.2
or to 58 at strength 0.8. A swim that ends without a correct pull also lets the fish
pull away by `10 × fightStrength`, so doing nothing or pulling the wrong way costs distance
(found in the integration test, #28). After
5 seconds of swimming, the model alternates between turn and flee warnings. Each
warning lasts 2.5 seconds and previews the next action. Side pulls score during swimming.
Above the canvas, the current instruction, distance and **Last pull** let the player
compare their movement with the rod's reading (left pull, right pull, hook or yank).
After a result or controller timeout the last detected pull stays visible for review.

| Fish movement | Signal on the water | Instruction |
| --- | --- | --- |
| Swimming left | A taut line reaches left from the rod tip | **Pull right.** |
| Preparing to turn right | The line shifts right towards two small crests | **Get ready to pull left.** |
| Swimming right | The line reaches right | **Pull left.** |
| Preparing to flee | A splash spreads across the water | **Fish about to flee. Get ready to hold still.** |
| Fleeing | The line runs out towards a wake farther from the player | **Hold the rod still.** |
| Ready for a yank | A blue upward arrow appears over the wake | **Yank now!** |

A left turn mirrors the right turn. With the browser's reduced-motion preference,
each cue shows its final pose immediately. The same instructions describe the canvas
for screen readers. The blue arrow and all five blue LEDs follow the same yank window.

During a flee the player has 4 seconds to complete 500 ms of confirmed hold. A hold
already in progress counts from flee onset. Completing the hold opens a 3.5-second
yank window. The first yank in that window reels the fish in by 10, even if the release
and yank arrive in the same USB read. Missing either deadline lets the fish gain the same
distance as a wrong pull. `fight-run.js` feeds frames and gestures to `fight-attempt.js`
using visible milliseconds since the hook. At 0 the page shows
**Fish caught**, and at 100 it shows **Fish lost**. Choose **Cast again** to restart
the meter on the same level. Switching tabs pauses fight
time within the rod's original 60-second window. If that window closes before the fight
is decided, the page shows **Fish lost** and the rod plays its loss sound.

`FishingSession` submits each finished fight once on any unlocked level. It checks
that the cast ID matches the active fight and that the cast belongs to the level
being played. `CatchClient` saves completed fights in play order. It fetches a fresh
antiforgery token and posts only `castId` and `result` to `/api/catches` using
the signed-in player's cookie.
A matching `201 Created` displays the server's **Level progress** (caught fish /
required fish). A win counts once and a loss keeps the same count. The last confirmed
count stays visible during the next cast on that level. Entering another level loads its own count.
While the game checks which level opened, **Cast again** remains available. If this
check fails, the confirmed count stays visible. **Try again** repeats the lane lookup only.
Practice, missed bites and fights interrupted before a result send no catch request.

After a fight, **Fish caught** or **Fish lost** shows the local outcome. A conflict
(`409`) or an unreadable reply shows **Catch save could not be confirmed.** If the
10-second deadline expires after the catch POST starts, the page also explains that
the server may already have saved it. The last confirmed count stays on screen.
After **Cast again**, a save error refers to the previous fight until the next fight
finishes. The game never automatically resubmits the result. If the session expires
(`401`), sign in to return to the same level, then choose **Connect USB** again.

The rod lights blue when **Yank now!** appears. Releasing the hold keeps blue on until
the yank or its deadline. A hidden tab turns blue off. Returning restores it if the
window and USB connection are still active. A yank that lands the fish changes blue
directly to green. While the rod stays connected, green stays on until **Cast again**. On **Fish lost**,
the LEDs go dark and the rod plays its loss sound once. A fight that runs past the
controller motion window is also **Fish lost** with the loss sound. A missed bite, a motion
window that expires before the hook or a disconnected port produces no loss sound.

Unplugging during a fight returns to the meter and clears the old hold, even if
the rod never sends `HOLD:0`. Choose **Connect USB** and make a new cast. The next
fight starts at 50 distance and needs its own `HOLD:1` to open a yank window.
If **Fish caught** or **Fish lost** is already on screen when USB disconnects,
the result stays visible and the pending save can still update level progress.
Reconnecting on the result screen leaves the rod lights off until **Cast again** restarts the meter.
Changing level opens a fresh meter with USB disconnected. A late reply from the
previous level only belongs to that earlier cast.

The USB writer replaces waiting meter colors and drops blue when its window expires.
It delivers each fight result before the next sweep starts red, even after a quick
recast. Disconnecting discards feedback still in the queue. Choose **Connect USB**
to start a fresh session.

### Physical test handoff for issue 21

On December 3, Andreas confirmed that the fight worked on his physical Oplà.
In the November 29 playtest, Chrome had shown **Last pull: Left pull** at distance
70 and the player could not identify the direction of that pull. To check a new
build, compare a deliberate pull with the on-screen direction and record the
server receipts for a win and a loss.

1. Use the same revision for the board and the game. For a Test-ByteBait run, use
   the firmware from the deployed revision.
2. Upload [the game sketch](../Arduino/bytebait/bytebait.ino) to **Arduino MKR WiFi 1010**
   using USB mode (the default). Hold it still through the yellow-to-green startup
   calibration, then close Serial Monitor so Chrome can open the port.
3. Configure and migrate a development PostgreSQL database using the [backend setup](../Backend/README.md#kom-i-gang-lokalt).
   Run `dotnet run --project Backend/ByteBait.Api --launch-profile https`. Open
   [level 1 in Chrome](https://localhost:7172/game?levelId=1), sign in, choose
   **Connect USB** and complete the grip calibration or confirm that your saved calibration
   has loaded. Start the meter, cast and hook when the float disappears and two rings appear.
4. At the first **Pull right and lift**, have one person pull right once while another
   watches the cue, **Last pull** and the immediate distance change. Expect **Right pull**
   and **50 → 40**. Repeat for the left cue. If a pull fails, record the physical
   direction, how the board was held, the displayed direction and the before/after distance.
5. To finish the hardware check, play one win and one loss. Check the green LEDs
   on a win and the buzzer on a loss. For each, record the cast ID and verify that
   `POST /api/catches` returns `201` and **Catch result saved.** appears. Only the win
   should increase level progress.

### Physical level unlock check

In the local USB playtest for #31, Andreas used a physical Oplà to land the fifth
fish on Nordborg Sø level 2. The picker showed 5/5 and offered **Play level 1**
on Gudenåen. Opening it showed the river scene and **Level progress: 0 / 7**.

## Build and test

Run from the repository root:

```powershell
dotnet restore ByteBait.slnx
dotnet build ByteBait.slnx --configuration Release --no-restore
$scripts = Get-ChildItem Frontend/ByteBait.Client/wwwroot/js/*.js, Frontend/ByteBait.Client.Tests/browser/float-preview.js
foreach ($script in $scripts) {
    node --check $script.FullName
    if ($LASTEXITCODE) { throw "Invalid JavaScript in $($script.Name)" }
}
node --test "Frontend/ByteBait.Client.Tests/*.test.mjs"
git diff --check
```

The Node suite checks zone boundaries and arc geometry, needle positions at 30 and 60 fps,
both turning points, pause and resume on the return sweep, tab visibility, rapid commands,
navigation cleanup and initialization failures. History tests cover the draw time of a
zone change, the inclusive 500 ms limit, rendering stalls and separate canvas histories.
The USB tests supply simulated serial ports. They check split and batched messages,
error replies, exclusive reader and writer locks, unplugging, and cleanup when port
selection or opening finishes after navigation. Controlled-clock tests check probe timing,
matched and stale echoes, queued writes, the 15-second deadline and manual reconnection.
Cast integration tests feed serial bytes into the running meter and check the historical
zone, UTC trigger time, missing history, fractional latency at the 500 ms limit, and the
order of throws and replies in a single delivery.
LED tests check both sweeps, pause, tab visibility, unplugging, navigation and reconnecting
mid-sweep. A simulated slow port checks that old colors are dropped and casts still arrive.
Fight tests cover blue at 500 ms of hold, release, tab suspension, and the 3.5-second
yank deadline, including a blocked write that resumes before the next animation frame.

The [issue #7 frontend README](https://github.com/Mercantec-GHC/H3-Online-ByteBait/blob/9387ca0ba1fd2f6276a42b8521d9fd6aa212f69a/Frontend/README.md) documents the original square demo and its test results.

## Browser checks

1. Start the API with the `https` profile (`dotnet run --project Backend/ByteBait.Api --launch-profile https`,
   see the [backend setup](../Backend/README.md)) and open <https://localhost:7172>. Choose **Create account**,
   then **Practice**. The standalone client on port 5173 can't sign in, so it never reaches **Connect USB**.
2. Set the viewport to 1280 CSS pixels wide, then 390. At each width check that the complete
   upper semicircle fits inside the frame, with green at the top, red at both ends and no
   horizontal page scrolling. The black needle should be still at the left endpoint.
3. Use the keyboard to activate **Start meter**, then **Pause meter** on the return sweep.
   Check that the needle stays still and **Resume meter** continues toward the left.
   Switch tabs while running and while paused. Only the running meter should resume.
4. Choose **Back to home** while running, return via **Practice**, and reload. Confirm
   a fresh, still meter on each visit. Enable reduced motion in the browser, reload and
   check that manual start and pause still work. Check the browser console for errors.
5. To check the error state, block the served `fishing-game.js` request in
   DevTools and hard-reload. Check the English error message, then remove the blocking
   rule and reload to confirm recovery.
6. For a physical USB check, connect an Oplà running the standard USB sketch, select it
   with **Connect USB**. After the first reply, check that both latency values are shown,
   including when the meter is paused. Start the meter, let it run for a full sweep, and
   cast near the middle of green. Check for **Last cast zone: Green**, a strength from
   0 to 100, and one received throw. The needle gives way to the waiting float.
   Unplug, reconnect and confirm the counter starts at zero and the previous assessment clears.
7. For the physical LED check, open the API-hosted game at <https://localhost:7172/game>
   in the signed-in browser. Start the meter and connect USB during a sweep. Watch all
   five LEDs together as the needle crosses red, yellow and green in both directions.
   Pause, resume, switch to another tab, then return. The LEDs should go dark while
   paused or hidden and follow the needle again when running and visible. Make one cast
   and check that the count increases by one and all five LEDs go dark. With hook-enabled
   firmware, pull during a dip, during the rings, and let one bite pass in separate casts.
   For the level check, use `/game?levelId=<id>` on the API host with fish available on that
   level's lane. Check the three outcomes above and look for red when the next sweep begins.
8. For physical fight feedback, choose an unlocked level. During a flee, hold the rod still until
   **Yank now!** and blue appear, then yank. Land the fish and check that all five LEDs
   stay green until **Cast again** restarts the meter on red. Lose a second fight and
   listen for one loss sound with the LEDs off.

## Local float preview

Run this from the repository root on Windows with Python installed:

```powershell
py -m http.server 5174 --bind 127.0.0.1 --directory Frontend
```

Open the [local float preview](http://127.0.0.1:5174/ByteBait.Client.Tests/browser/float-preview.html) in Chrome.
Use **Scene** to switch fishing spots. The preview opens at Nordborg Sø with a
[view of the castle from Nordborg Søpark](https://www.visitsonderjylland.dk/turist/planlaeg-din-ferie/nordborg-soepark-gdk1148124).
Choose **Gudenåen (Silkeborg)** to look along the river upstream of Resenbro. Its reed banks
and long submerged leaves are based on [Silkeborg Municipality’s field photos, pages 12–13](https://www.gudenaakomiteen.dk/media/18546/orbicon-notat6_juli-10.pdf#page=12).
Choose **Ringkøbing Havn** for the red timber sheds and a moored dinghy by the jetty.
The sheds are based on the [fishing huts at Fiskerstræde](https://www.visitringkoebing.dk/turist-info/historiske-bygninger/indianerlandsbyen).
Choose **Open sea off Vejle** to see a long sea horizon, distant wave crests and the wooded tip of
[Trelde Næs](https://www.visitdenmark.dk/danmark/explore/trelde-naes-gdk608923).
Changing scenes ends the current cast and shows open water, ready for another cast.
The scenes share the same cork-handled rod, hands and float signals.

![Red and white float between the reed banks of the Gudenå upstream of Resenbro](../docs/screenshots/silkeborg-float.png)

![Float off the jetty facing the fishing sheds at Ringkøbing Havn](../docs/screenshots/ringkobing-float.png)

![Float on the open sea off Vejle with the wooded cliffs of Trelde Næs on the right](../docs/screenshots/vejle-float.png)

This test page runs the game's hook rules and canvas renderer with simulated input. It uses
clear daylight and the normal bite timing on every spot. It runs independently of the Blazor
host, API and USB controller. Stop the local server with Ctrl+C.

1. Choose **Simulate cast**. The red tip and pale body float above the water. At each of two nibbles only the tip remains visible, then the body rises again.
2. Choose **Simulate hook** when the float disappears and two rings appear. Expect **Fish hooked**. A pull during a nibble shows **Fish scared away**. Letting the rings disappear shows **Fish escaped**.
3. **Simulate cast** starts a fresh attempt at any time. Switching tabs pauses the attempt until you return. Try at a narrow and a wide window size, using Tab and Enter to operate the controls.

With the preview server running and the Playwright dependency installed as described under
[Cast saving tests in Chrome](#cast-saving-tests-in-chrome), run:

```powershell
node --test Frontend/ByteBait.Client.Tests/browser/float-preview.test.cjs
```

The tests read actual canvas pixels in Chrome. A controlled clock places frames and keyboard
input just before and at the edges of the bite, including a late pull between animation frames.

## Backend tests

`dotnet test ByteBait.slnx --configuration Release --no-build` runs the .NET tests.
Database tests require a dedicated PostgreSQL test database through `ConnectionStrings__Default`.
Leave it unset to skip those tests locally. Never point automated tests at a shared Neon database.

## Cast saving tests in Chrome

For mocked HTTP responses, start the standalone client on port 5173 (or set
`BYTEBAIT_TEST_PORT` to its local HTTP port).
From the repository root, run the optional browser
suite with Chrome installed. Its Playwright dependency is local to the browser tests.

```powershell
npm install --prefix Frontend/ByteBait.Client.Tests/browser --no-save --package-lock=false playwright-core@1.63.0
node --test Frontend/ByteBait.Client.Tests/browser/cast-saving.test.cjs
node --test Frontend/ByteBait.Client.Tests/browser/fishing-spots.test.cjs
```

For a focused weather check, use the same standalone client and browser setup. These
two commands cover the lane lookup, a failed lookup and retry, storm at night on all
four spots, and throws delivered after the needle crosses a green boundary.

```powershell
node --test --test-name-pattern "weather by lane ID|weather outage|both levels of each spot" Frontend/ByteBait.Client.Tests/browser/fishing-spots.test.cjs
node --test --test-name-pattern "storm night at|before a delayed USB throw|a rain receipt" Frontend/ByteBait.Client.Tests/browser/cast-saving.test.cjs
```

The home page tests use controlled progress for a new and an experienced player.
They open both levels on all four cards with a mouse and keyboard, compare the
thumbnails to the game scenes and check the counts after a target change and reload.
They also cover locked links, retry, sign-in, sign-out and late responses during navigation.
Controlled weather responses cover day, night, an older observation and an outage.
The tests keep the meter running through a weather retry and switch spots during a pending lookup.
A dry lane with a delayed rain receipt shows two rings at 3,500 ms. A simulated USB
pull hooks that cast's fish. At the same time on a new cast with a legacy receipt,
only the red tip is showing and a pull scares the fish away.
At each wind factor, Chrome samples the painted arc and checks the simulated LED color at
the trigger. It delivers the throw 260 ms later, after the needle crosses a green boundary,
and compares the posted zone and timestamp with the trigger. A late observation is also
tested while running and paused, through automatic restart and **Cast again**.
One cast test follows the visible links from home to Ringkøbing Havn, through both
nibbles, the bite and **Cast again**, then back home to Gudenåen. It checks that the
new USB session starts at zero throws and that each throw posts its own level ID once.

The scene tests open both levels on each of the Silkeborg, Ringkøbing and Vejle lanes and repeat casts with different
level IDs supplied by the mocked API. They check the scenery behind the meter and float, access to
locked and unknown levels, retry after a failed lookup, return from login and navigation
during a pending lookup. They also check practice, both Nordborg levels and a switch
from the harbour to the river during a bite. Canvas pixels show where the needle stops and resumes.
During a cast the tests also read the float, rings and scenery from the canvas, including
while the HTTP response is pending and when the meter returns after a loss or **Cast again**.
Cast tests drive the real game with simulated serial messages and controlled HTTP
responses. Four consecutive level-one casts cover a scared fish, a missed bite,
a landed fish and a fish lost after a missed hold. The tests verify the order of hook and
tilt in one USB read, hold carried from before the bite, local outcomes and cast
identities. On Nordborg's first level and Gudenåen's second, two casts in one USB session
check that the same left pull shows 62 for the first fish and 58 for the next. A separate
case checks a fractional distance of 62.5. Practice finishes at **Fish hooked**.
Both levels of each spot start a fight after a successful hook. A separate test splits a `HOOK` line
across a simulated unplug during the bite and a manual reconnection. The suite also
covers stalled writes, tab switches, timeouts and late receipts across navigation.
The level-one tests unplug during a hold and after a fight, switch levels during
a yank window, and resume a hidden fight before and exactly at the 60-second
deadline. The simulated rod keeps answering pings during those tab switches.
The fight cue tests compare the instruction and canvas pixels on the real game page at
1280 × 720 and 390 × 844, with both normal and reduced motion.
The fight feedback tests inspect every LED and buzzer line. They stall the USB writer
through a win or loss and an immediate recast, then disconnect and reconnect with a
result still waiting in a separate run.
To run the real API cases, point the API at a dedicated local PostgreSQL test database
with the current migrations and seed data. Start its HTTPS profile, then run these
commands in a separate PowerShell window from the repository root.

```powershell
$env:BYTEBAIT_TEST_CAST_DATABASE = '1'
$env:BYTEBAIT_TEST_LEVEL_ID = '1'
node --test --test-name-pattern "the API rejects|real API|real level endpoint" Frontend/ByteBait.Client.Tests/browser/cast-saving.test.cjs
```

Chrome opens the API-hosted game at `https://localhost:7172`
(override the port with `BYTEBAIT_TEST_PORT`). The tests create temporary players via
`/api/account/register`. Registration signs the player in using the same cookie jar as
the game. The Nordborg weather test compares the displayed day or night with the
response received by Chrome and checks that the meter stays ready if the API returns 503.
A separate level-one cast uses controlled strong wind and a simulated USB throw. Chrome
checks that the real API saves the yellow trigger zone after the needle has reached green.
Chrome checks anonymous and stale-token rejections, one POST per scored
throw, and the cast ID and fish that reach Blazor after a real 201. The tests print
the cast IDs for comparison with PostgreSQL. The catch tests play a win and a loss
on each Nordborg level with a fresh player for each test. The level-two test first
earns the required catches on level one through the API, then selects **Play level 2**
from the home page. Five right pulls land the first fish. For the loss,
the test reads `gear.fightStrength` from the second cast and sends enough left pulls
to reach 100. At strength 0.8 the sixth pull reaches 98 and the seventh loses the fish.
Each test logs the cast ID, strength, pull count and catch ID. It checks an initial
server count of zero, both HTTP 201 receipts and a displayed count of one after each
fight. After a reload, the level-two test also checks the home card and the real lane
response for both Nordborg levels. USB input is simulated.
A separate test takes one player through all eight levels. At each level it prepares
all but the last catch through the real API, then lands the final fish in the game
with simulated USB. Chrome compares the catch receipt and the updated level list
with the on-screen count. The player follows **Continue to hub** and the spot picker
to each new level. After the final Vejle catch, all eight levels offer replay.
The test reloads the picker and signs out and back in after Nordborg and after Vejle.
A second player in a separate session still has zero catches and only Nordborg level 1 open.
To repeat just this run with the real API settings above, use
`node --test --test-name-pattern "the real API saves all eight" Frontend/ByteBait.Client.Tests/browser/cast-saving.test.cjs`.
The output includes the two player IDs and the cast, catch, level and counts for each decisive fight.

For a win-and-loss test, set `won_cast_id` and `lost_cast_id` in `psql` to its two printed cast IDs with `\set`,
then check for one result per cast and the expected player and level on both rows. Compare
the catch IDs and results with the two receipts.

```sql
SELECT c.id AS cast_id, c.player_id, c.level_id, k.id AS catch_id, k.result,
       count(k.id) OVER (PARTITION BY c.id) AS rows_per_cast
FROM casts AS c
LEFT JOIN catches AS k ON k.cast_id = c.id
WHERE c.id IN (:won_cast_id, :lost_cast_id)
ORDER BY c.id;
```

The mocked fight tests save a win and a loss on Gudenåen with server level ID 42.
They repeat a finish, send a finish for another cast or level, delay a save through
the next fight and deliver a late reply after leaving the level. A receipt for
another cast, result or level must preserve the last confirmed count. The tests also expire
the login during a catch, return a conflict, and let the deadline expire before
and after the POST. They check the messages, confirmed count and number of catch
requests through recasting and signing back in.

For a physical check, open the API-hosted game in Chrome and filter the Network tab
to `/api/casts`. Connect the Oplà, wait for the latency measurement and start the meter.
Note the counter and make one cast. Check for one increment, one POST returning 201,
and **Cast saved.** Use the response ID to check the new row and compare its zone,
normalized strength and UTC cast time with the request.
