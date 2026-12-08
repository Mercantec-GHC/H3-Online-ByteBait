// Exercises the real Blazor page with a simulated Oplà. HTTP is intercepted unless the database test is enabled.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { chromium } = require("playwright-core");
const { tabTo } = require("./keyboard.cjs");
const { readSignal, openWater, waiting, nibble, bite } = require("./float-pixels.cjs");
const { assertSceneDetails, harbour, sea } = require("./scene-pixels.cjs");
const { checkSceneWeather, shoreline, checkShoreline, captureWeather, movingMarks, needleBand } = require("./weather-pixels.cjs");

const realDatabase = process.env.BYTEBAIT_TEST_CAST_DATABASE === "1";
const port = Number(process.env.BYTEBAIT_TEST_PORT ?? (realDatabase ? 7172 : 5173));
const gameUrl = `${realDatabase ? "https" : "http"}://localhost:${port}/game`;
const castUrl = new URL("/api/casts", gameUrl).href;
const catchUrl = new URL("/api/catches", gameUrl).href;
const tokenUrl = new URL("/api/account/antiforgery", gameUrl).href;
const meUrl = new URL("/api/account/me", gameUrl).href;
const lanesUrl = new URL("/api/lanes", gameUrl).href;

// An already progressed player can reach each scene. The real API tests use the player's actual unlocks.
function playableLanes({ riverLevel = 3, harbourLevel = 5, seaLevel = 7 } = {}) {
    const names = ["Nordborg Sø", "Gudenåen", "Ringkøbing Havn", "Open sea off Vejle"];
    const cities = ["Nordborg", "Silkeborg", "Ringkøbing", "Vejle"];
    const targets = [[5, 5], [7, 8], [10, 10], [12, 13]];
    return [[1, 2], [riverLevel, 4], [harbourLevel, 6], [seaLevel, 8]].map((ids, i) => ({
        id: i + 1, number: i + 1, name: names[i], city: cities[i], unlocked: true,
        levels: ids.map((id, j) => ({
            id, number: j + 1, completed: true, unlocked: true,
            requiredFish: targets[i][j], caughtFish: targets[i][j],
        })),
    }));
}

async function openGame(t, query = "", connect = true, {
    failedMeChecks = 0, lanes = route => route.fulfill({ json: playableLanes() }),
    weather = realDatabase ? null : route => route.fulfill({ status: 503 }), spotLink, preparePlayer, credentials,
} = {}) {
    const browser = await chromium.launch({ channel: "chrome" });
    t.after(() => browser.close());
    // Only the real, loopback API uses the local ASP.NET development certificate.
    const page = await browser.newPage({ ignoreHTTPSErrors: realDatabase });
    page.setDefaultTimeout(8000);
    const errors = [];
    const catchRequests = [];
    const expectedCatches = [];
    const expectCatch = (castId, result) => expectedCatches.push({ castId, result });
    page.on("request", request => {
        if (request.url() === catchUrl) {
            assert.equal(request.method(), "POST");
            catchRequests.push(request.postDataJSON());
        }
    });
    t.after(() => assert.deepEqual(catchRequests, expectedCatches));
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
        if (message.type() === "error" && message.text().includes("Unhandled exception")) errors.push(message.text());
    });
    t.after(() => assert.deepEqual(errors, []));
    await page.addInitScript(() => {
        const serial = new EventTarget();
        const port = {
            async open() {
                this.readable = new ReadableStream({ start(controller) {
                    window.feedUsb = line => controller.enqueue(new TextEncoder().encode(line));
                } });
                this.writable = new WritableStream({ write(bytes) {
                    const line = new TextDecoder().decode(bytes);
                    window.usbWrites.push(line.trim());
                    if (line.startsWith("PING:")) {
                        window.lastPing = line;
                        if (window.echoPings) window.feedUsb(line.replace("PING:", "PONG:"));
                    }
                    if (line.startsWith("LED:") && window.stallLed) {
                        window.stallLed = false;
                        return new Promise(resolve => { window.releaseLed = resolve; });
                    }
                } });
            },
            async close() {},
        };
        window.usbWrites = [];
        window.unplugUsb = () => {
            const event = new Event("disconnect");
            // Web Serial bubbles the port's disconnect event to navigator.serial.
            Object.defineProperty(event, "target", { value: port });
            serial.dispatchEvent(event);
        };
        serial.requestPort = async () => port;
        Object.defineProperty(navigator, "serial", { value: serial });
    });
    const epoch = Date.UTC(2026, 0, 1);
    await page.clock.install({ time: new Date(epoch) });
    // /game needs a logged-in player (S2.14). The real API gets a new one, the mocked API answers for one.
    // The token fetched before registering belongs to the anonymous visitor, so a test can replay it.
    let anonymousToken = null;
    if (realDatabase) {
        anonymousToken = await registerTestPlayer(page, credentials);
        if (preparePlayer) await preparePlayer(page.context().request);
    } else {
        const player = { id: randomUUID(), userName: "tester", roles: [], money: 0 };
        let meChecks = 0;
        await page.route(meUrl, route => route.fulfill(meChecks++ < failedMeChecks ? { status: 503, json: {} } : { json: player }));
        // The game reads WiFi status on entry and calibration on USB connect for the same player.
        await page.route("**/api/account/opla-token", route => route.fulfill({ json: { hasToken: false, connected: false } }));
        await page.route("**/api/account/calibration", route => route.fulfill({ status: 404 }));
    }
    if (weather) await page.route("**/api/lanes/*/weather", weather);
    if (lanes) await page.route(lanesUrl, lanes);
    if (spotLink) {
        await page.goto(new URL("/", gameUrl).href);
        await page.getByRole("link", { name: spotLink }).click();
    } else {
        await page.goto(gameUrl + query);
    }
    const visible = text => page.getByText(text, { exact: true }).waitFor();
    // Fetch and WebAssembly continuations cross real network and browser timer queues.
    const receipt = async text => {
        const status = page.getByText(text, { exact: true });
        const deadline = Date.now() + 8000;
        while (!(await status.isVisible()) && Date.now() < deadline) await page.clock.runFor(16);
        assert.ok(await status.isVisible(), await page.locator("body").innerText());
    };
    const click = async name => {
        await page.getByRole("button", { name, exact: true }).focus();
        await page.keyboard.press("Enter");
    };
    const feed = strength => page.evaluate(n => window.feedUsb("THROW:" + n + "\n"), strength);
    const connectMeter = async pauseTime => {
        await visible("USB disconnected.");
        await page.clock.pauseAt(pauseTime);
        await click("Start meter");
        await click("Connect USB");
        await visible("USB connected.");
    };
    if (connect) await connectMeter(new Date(epoch + 15000));
    const calibrate = async (elapsedMs = 1260) => {
        await page.clock.runFor(20);
        await page.evaluate(() => window.feedUsb(window.lastPing.replace("PING:", "PONG:")));
        await visible("Estimated one-way time: 10.0 ms");
        await page.clock.runFor(elapsedMs - 20);
    };
    const hook = () => page.evaluate(() => window.feedUsb("HOOK\n"));
    const leds = () => page.evaluate(() => window.usbWrites.filter(line => line.startsWith("LED:")));
    const feedback = () => page.evaluate(() => window.usbWrites.filter(line => /^(LED|BUZZ):/.test(line)));
    const signal = () => page.locator("canvas").getAttribute("aria-label");
    const setHidden = hidden => page.evaluate(value => {
        Object.defineProperty(document, "hidden", { configurable: true, value });
        document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    return { page, click, feed, visible, receipt, connectMeter, calibrate, hook, leds, feedback, signal, setHidden, anonymousToken, expectCatch };
}

// An expired login sends the player to /login, with the level they were on as the way back
async function expectLoginPage(game, query) {
    const { page } = game;
    const login = new URL("/login", gameUrl);
    login.searchParams.set("returnUrl", "/game" + query);
    const deadline = Date.now() + 8000;
    while (page.url() !== login.href && Date.now() < deadline) await page.clock.runFor(16);
    assert.equal(page.url(), login.href);
    await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
    await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
}

async function signInAgain(game, query) {
    const { page } = game;
    await page.route(new URL("/api/account/login", gameUrl).href, route =>
        route.fulfill({ json: { id: randomUUID(), userName: "tester", roles: [], money: 0 } }));
    await page.getByLabel("Username").fill("tester");
    await page.getByLabel("Password").fill("password123");
    await game.click("Sign in");
    await game.receipt("USB disconnected.");
    assert.equal(page.url(), gameUrl + query);
}

// Hold each request until the test chooses its outcome, including out-of-order replies.
async function interceptCasts(game, levelId = 1, lanes = playableLanes()) {
    const requests = [];
    let lastRoute;
    let tokenCount = 0;
    await game.page.route(tokenUrl, route => {
        assert.equal(route.request().method(), "GET");
        return route.fulfill({ json: { token: "test-token-" + ++tokenCount } });
    });
    await game.page.route(castUrl, route => {
        assert.equal(route.request().headers()["x-xsrf-token"], "test-token-" + tokenCount);
        requests.push(route.request());
        lastRoute = route;
    });
    await game.page.route(catchUrl, route => {
        assert.equal(route.request().headers()["x-xsrf-token"], "test-token-" + tokenCount);
        const { castId, result } = route.request().postDataJSON();
        return route.fulfill({ status: 201, json: catchReceipt(castId, result, 1, levelId, lanes) });
    });
    const send = async strength => {
        const previous = requests.length;
        await game.feed(strength);
        // Let the WASM continuation read the token and dispatch the POST on the paused clock.
        const deadline = Date.now() + 8000;
        while (requests.length === previous && Date.now() < deadline) await game.page.clock.runFor(1);
        assert.equal(requests.length, previous + 1, await game.page.locator("body").innerText());
        return lastRoute;
    };
    return { send, requests };
}

// Record outcomes after the actual Blazor receiver has accepted the game state.
async function watchFishingOutcomes(page) {
    await page.evaluate(() => {
        window.fishingOutcomes = [];
        let previousPhase;
        const prototype = DotNet.DotNetObject.prototype;
        const invoke = prototype.invokeMethodAsync;
        prototype.invokeMethodAsync = async function (method, ...args) {
            const result = await invoke.call(this, method, ...args);
            if (method === "OnGameState") {
                const [phase, outcome, cast] = args;
                if (phase === "fighting" && previousPhase !== phase) {
                    window.fishingOutcomes.push({ outcome: "hooked", cast });
                } else if (["scared", "escaped", "hooked", "caught", "lost"].includes(outcome)) {
                    window.fishingOutcomes.push({ outcome, cast });
                }
                previousPhase = phase;
            }
            return result;
        };
    });
    return () => page.evaluate(() => window.fishingOutcomes);
}

async function watchHooks(page) {
    const outcomes = await watchFishingOutcomes(page);
    return async () => (await outcomes()).filter(event => event.outcome === "hooked").map(event => event.cast);
}

// Simulated PR #101 receipts with deliberately distinct server identities and sizes.
const firstFish = { speciesId: 8, name: "Test perch", rarity: "common", weightKg: 0.82, lengthCm: 28 };
const secondFish = { speciesId: 3, name: "Test pike", rarity: "rare", weightKg: 2.41, lengthCm: 63.5 };
const thirdFish = { speciesId: 9, name: "Test trout", rarity: "common", weightKg: 1.35, lengthCm: 42 };

async function saveLevelCast(game, send, receipt) {
    const route = await send(74);
    assert.equal(route.request().method(), "POST");
    assert.equal(route.request().postDataJSON().levelId, receipt.levelId);
    await game.visible("Saving cast…");
    await route.fulfill({ status: 201, json: receipt });
    await game.receipt("Cast saved.");
}

// Sample the bite at a time that distinguishes the rain and calm timelines.
async function advanceToLevelBite(game, weatherEffects) {
    await game.page.clock.runFor(weatherEffects?.biteWaitScale === 0.5 ? 3500 : 5400);
    assert.deepEqual(await readSignal(game.page), bite);
}

// During the first swim, right pulls reel in 10 and left pulls let the fish gain its scaled step.
async function finishLevelFight(game, result, fightStrength, weatherEffects) {
    assert.ok(Number.isFinite(fightStrength) && fightStrength > 0, "A level cast must supply a finite positive fight strength.");
    const step = result === "caught" ? -10 : 10 * fightStrength;
    const pulls = Math.ceil(50 / Math.abs(step));
    const tilt = result === "caught" ? "TILT:R\n" : "TILT:L\n";

    await advanceToLevelBite(game, weatherEffects);
    await game.page.evaluate(lines => window.feedUsb(lines), "HOOK\n" + tilt.repeat(pulls - 1));
    await game.receipt(`Distance: ${50 + (pulls - 1) * step}`);
    await game.visible("Fight in progress.");
    await game.page.evaluate(line => window.feedUsb(line), tilt);
    // Let Blazor render the last pull while the fish is still in its first swim.
    await game.page.clock.runFor(32);
    await game.visible(result === "caught" ? "Fish caught" : "Fish lost");
    return pulls;
}

// Earlier levels are complete, the selected level is in progress and later levels are locked.
function lanesAtLevel(id, caughtFish) {
    const lanes = playableLanes();
    let pastSelected = false;
    for (const lane of lanes) {
        lane.unlocked = !pastSelected;
        for (const level of lane.levels) {
            if (level.id === id || pastSelected) {
                Object.assign(level, { caughtFish: pastSelected ? 0 : caughtFish, completed: false, unlocked: !pastSelected });
                pastSelected = true;
            }
        }
    }
    return lanes;
}

// Each fight uses the real game and USB reader. Its catch POST waits for the test's reply.
async function openFightSaves(t, levelId = 1, lanes = lanesAtLevel(levelId, 0)) {
    const game = await openGame(t, "?levelId=" + levelId, true, {
        lanes: route => route.fulfill({ json: lanes }),
    });
    const { page } = game;
    const { send } = await interceptCasts(game, levelId, lanes);
    const pending = [];
    await page.route(catchUrl, route => { pending.push(route); });
    async function waitForPost(count) {
        const deadline = Date.now() + 8000;
        while (pending.length < count && Date.now() < deadline) await page.clock.runFor(1);
        assert.equal(pending.length, count, await page.locator("body").innerText());
        return pending[count - 1];
    }
    await game.calibrate();
    await page.evaluate(() => { window.echoPings = true; });
    async function finish(castId, result) {
        await saveLevelCast(game, send, { id: castId, levelId, fish: firstFish });
        game.expectCatch(castId, result);
        await finishLevelFight(game, result, 1);
    }
    return { game, page, pending, waitForPost, finish };
}

test("completed level fights save in order while the player recasts, and only matching receipts update progress", async t => {
    const { game, page, pending, waitForPost, finish } = await openFightSaves(t, 2, lanesAtLevel(2, 2));
    await finish(87, "caught");
    await waitForPost(1);
    assert.equal(pending[0].request().headers()["x-xsrf-token"], "test-token-2");
    await game.click("Cast again");
    await game.visible("Meter running.");
    await page.clock.runFor(320);
    await finish(93, "lost");
    assert.equal(pending.length, 1, "the second result waits for the first receipt");
    await game.visible("Level progress: 2 / 5");
    await pending[0].fulfill({ status: 201, json: catchReceipt(87, "caught", 3, 2) });
    await game.receipt("Level progress: 3 / 5");
    await waitForPost(2);
    assert.equal(pending[1].request().headers()["x-xsrf-token"], "test-token-4");
    await pending[1].fulfill({ status: 201, json: catchReceipt(87, "lost", 4, 2) });
    await game.receipt("Catch save could not be confirmed.");
    await game.visible("Level progress: 3 / 5");

    await game.click("Cast again");
    await game.visible("Meter running.");
    await page.clock.runFor(320);
    await finish(104, "caught");
    await waitForPost(3);
    await pending[2].fulfill({ status: 201, contentType: "application/json; charset=invalid-catch-charset",
        body: JSON.stringify(catchReceipt(104, "caught", 4, 2)) });
    await game.receipt("Catch save could not be confirmed.");
    await game.visible("Level progress: 3 / 5");
    await game.click("Cast again");
    await game.visible("Meter running.");
    await page.clock.runFor(320);
    await finish(109, "lost");
    await waitForPost(4);
    await page.evaluate(() => Blazor.navigateTo("/game?levelId=1"));
    await game.receipt("Nordborg Sø · Level 1");
    const lateReply = page.waitForResponse(catchUrl);
    await pending[3].fulfill({ status: 201, json: catchReceipt(109, "lost", 3, 2) });
    await (await lateReply).finished();
    await page.clock.runFor(100);
    await game.visible("USB disconnected.");
    await game.visible("Meter ready.");
    assert.equal(await game.signal(), "Casting meter");
    assert.equal(await page.getByText(/Catch result saved|could not be confirmed/).count(), 0);
    await game.visible("Level progress: 5 / 5");
});

function catchReceipt(castId, result, caughtFish, levelId = 1, lanes = playableLanes()) {
    const lane = lanes.find(lane => lane.levels.some(level => level.id === levelId));
    const level = lane.levels.find(level => level.id === levelId);
    return { id: castId + 100, castId, result, resolvedAt: "2026-11-29T10:00:00Z",
        progress: { levelId, laneId: lane.id, laneNumber: lane.number, levelNumber: level.number,
            requiredFish: level.requiredFish, caughtFish, completed: caughtFish >= level.requiredFish } };
}

test("river level ID 42 saves a win and a loss once each and counts only the confirmed win", async t => {
    const lanes = playableLanes({ riverLevel: 42 });
    Object.assign(lanes[1].levels[0], { caughtFish: 2, completed: false });
    const { game, page, finish, waitForPost } = await openFightSaves(t, 42, lanes);
    await game.visible("Gudenåen · Level 1");
    await game.visible("Level progress: 2 / 7");
    await finish(211, "caught");
    const win = await waitForPost(1);
    await game.visible("Saving catch result…");
    assert.equal(await page.getByText("Level progress: 3 / 7").count(), 0);
    await win.fulfill({ status: 201, json: catchReceipt(211, "caught", 3, 42, lanes) });
    await game.receipt("Catch result saved.");
    await game.visible("Level progress: 3 / 7");

    await game.click("Cast again");
    await page.clock.runFor(320);
    await finish(212, "lost");
    const loss = await waitForPost(2);
    await game.visible("Saving catch result…");
    await game.visible("Level progress: 3 / 7");
    await loss.fulfill({ status: 201, json: catchReceipt(212, "lost", 3, 42, lanes) });
    await game.receipt("Catch result saved.");
    await game.visible("Level progress: 3 / 7");
});

test("Nordborg keeps four confirmed fish through a loss and only announces level two after the fifth is confirmed", async t => {
    const lanes = lanesAtLevel(1, 4);
    const [first, second] = lanes[0].levels;
    const { game, page, finish, waitForPost } = await openFightSaves(t, first.id, lanes);
    let lookups = 0;
    await page.route(lanesUrl, route => { lookups++; return route.fulfill({ json: lanes }); });
    await game.visible("Level progress: 4 / 5");
    await finish(301, "lost");
    await (await waitForPost(1)).fulfill({ status: 201, json: catchReceipt(301, "lost", 4) });
    await game.receipt("Catch result saved.");
    await game.visible("Level progress: 4 / 5");
    assert.equal(lookups, 0);
    await game.click("Cast again");
    await page.clock.runFor(320);
    await finish(302, "caught");
    const win = await waitForPost(2);
    await game.visible("Level progress: 4 / 5");
    assert.equal(lookups, 0);
    Object.assign(first, { caughtFish: 5, completed: true });
    second.unlocked = true;
    await win.fulfill({ status: 201, json: catchReceipt(302, "caught", 5) });
    await game.receipt("Level progress: 5 / 5");
    await game.receipt("Nordborg Sø · Level 2 unlocked.");
    assert.equal(lookups, 1);
    await game.click("Cast again");
    await page.clock.runFor(320);
    await finish(303, "caught");
    await (await waitForPost(3)).fulfill({ status: 201, json: catchReceipt(303, "caught", 6) });
    await game.receipt("Level progress: 6 / 5");
    assert.equal(lookups, 1, "a replay never repeats the completion lookup");
});

test("the last Vejle catch keeps the meter available and retries only the lane lookup", async t => {
    const lanes = lanesAtLevel(8, 12);
    const final = lanes[3].levels[1];
    const { game, page, finish, waitForPost } = await openFightSaves(t, final.id, lanes);
    const pending = Promise.withResolvers();
    let lookups = 0;
    await page.route(lanesUrl, route => {
        if (++lookups === 1) pending.resolve(route);
        else return route.fulfill({ json: lanes });
    });
    await finish(308, "caught");
    Object.assign(final, { caughtFish: 13, completed: true });
    await (await waitForPost(1)).fulfill({ status: 201, json: catchReceipt(308, "caught", 13, final.id) });
    await game.receipt("Level progress: 13 / 13");
    await game.receipt("Checking fishing spots…");
    await game.click("Cast again");
    await game.receipt("Meter running.");
    await (await pending.promise).fulfill({ status: 503 });
    await game.receipt("Unable to check fishing spots.");
    await game.visible("Level progress: 13 / 13");
    assert.equal(await page.getByText("All fishing spots completed.").count(), 0);
    await game.click("Try again");
    await game.receipt("All fishing spots completed.");
    assert.equal(lookups, 2);
    assert.equal(await page.getByRole("link", { name: "Continue to hub" }).getAttribute("href"), "/hub");
    await page.getByRole("link", { name: "Choose a fishing spot" }).press("Enter");
    await game.receipt("Open sea off Vejle");
    await page.getByRole("link", { name: /Vejle.*Replay level 2/ }).waitFor();
});

test("a completion lookup arriving after a level change cannot announce the old unlock", async t => {
    const lanes = lanesAtLevel(2, 4);
    const { game, page, finish, waitForPost } = await openFightSaves(t, 2, lanes);
    const pending = Promise.withResolvers();
    await page.route(lanesUrl, route => { pending.resolve(route); }, { times: 1 });
    await finish(305, "caught");
    await (await waitForPost(1)).fulfill({ status: 201, json: catchReceipt(305, "caught", 5, 2) });
    await game.receipt("Checking fishing spots…");
    const oldLookup = await pending.promise;
    Object.assign(lanes[0].levels[1], { caughtFish: 5, completed: true });
    lanes[1].unlocked = true;
    lanes[1].levels[0].unlocked = true;
    await page.evaluate(() => Blazor.navigateTo("/game?levelId=1"));
    await game.receipt("Nordborg Sø · Level 1");
    await oldLookup.fulfill({ json: lanes });
    await page.clock.runFor(100);
    await game.visible("Meter ready.");
    assert.equal(await page.getByRole("link", { name: "Continue to hub" }).count(), 0);
    assert.equal(await page.getByText("Gudenåen · Level 1 unlocked.").count(), 0);
});

test("the final catch cannot announce all spots when an earlier level is incomplete", async t => {
    const lanes = lanesAtLevel(8, 12);
    const { game, page, finish, waitForPost } = await openFightSaves(t, 8, lanes);
    await finish(318, "caught");
    Object.assign(lanes[3].levels[1], { caughtFish: 13, completed: true });
    Object.assign(lanes[0].levels[0], { requiredFish: 6, completed: false });
    await (await waitForPost(1)).fulfill({ status: 201, json: catchReceipt(318, "caught", 13, 8, lanes) });
    await game.receipt("Level completed.");
    assert.equal(await page.getByText("All fishing spots completed.").count(), 0);
    await game.visible("Level progress: 13 / 13");
});

test("a cast rejected because the level is locked returns to the updated spot picker", { timeout: 20000 }, async t => {
    const lanes = lanesAtLevel(2, 0);
    const pending = Promise.withResolvers();
    const game = await openGame(t, "?levelId=2", true, {
        lanes: route => route.fulfill({ json: lanes }), weather: route => pending.resolve(route),
    });
    const { page } = game;
    const weather = await pending.promise;
    const cancelled = page.waitForEvent("requestfailed", r => r === weather.request());
    const { send, requests } = await interceptCasts(game, 2);
    await game.calibrate();
    const cast = await send(74);
    Object.assign(lanes[0].levels[0], { requiredFish: 6, completed: false });
    lanes[0].levels[1].unlocked = false;
    await cast.fulfill({ status: 409, json: { title: "Level is locked", status: 409 } });
    await game.receipt("This level is locked.");
    await weather.fulfill({ status: 503 });
    await cancelled;
    assert.equal(await page.getByRole("status", { name: "Weather" }).count(), 0);
    assert.equal(await page.locator("#game-canvas").count(), 0);
    await page.getByRole("link", { name: "Choose a fishing spot" }).press("Enter");
    await game.receipt("Nordborg Sø");
    const card = page.locator(".spot-card").filter({ hasText: "Nordborg Sø" });
    await card.getByText("5/6 fish caught").waitFor();
    await card.getByText("Locked", { exact: true }).waitFor();
    assert.equal(await card.getByRole("link").count(), 1);
    assert.equal(requests.length, 1);
});

test("only the active cast on this level can finish the fight, and a repeated finish is ignored", async t => {
    const game = await openGame(t, "?levelId=3");
    const { page } = game;
    const { send } = await interceptCasts(game, 3);
    // Keep the receiver for the real fight so the test can deliver stale and repeated callbacks.
    await page.evaluate(() => {
        const prototype = DotNet.DotNetObject.prototype;
        const invoke = prototype.invokeMethodAsync;
        prototype.invokeMethodAsync = function (method, ...args) {
            if (method === "OnGameState" && args[0] === "fighting") {
                window.sendFinish = (cast, result) =>
                    invoke.call(this, method, "finished", result, { ...args[2], ...cast }, 0, null, null);
            }
            return invoke.call(this, method, ...args);
        };
    });
    await game.calibrate();
    await saveLevelCast(game, send, { id: 213, levelId: 3, fish: firstFish });
    await page.clock.runFor(5050);
    await game.hook();
    await game.receipt("Fight in progress.");
    await page.evaluate(async () => {
        await window.sendFinish({ castId: 212 }, "caught");
        await window.sendFinish({ levelId: 1 }, "caught");
    });
    await page.clock.runFor(32);
    await game.visible("Fight in progress.");
    await game.visible("Distance: 50");
    assert.equal(await page.getByText("Fish caught", { exact: true }).count(), 0);

    game.expectCatch(213, "caught");
    await page.evaluate(() => window.feedUsb("TILT:R\n".repeat(5)));
    await game.receipt("Catch result saved.");
    await page.evaluate(async () => {
        await window.sendFinish({}, "caught");
        await window.sendFinish({}, "lost");
    });
    await page.clock.runFor(32);
    await game.visible("Fish caught");
    await game.visible("Level progress: 1 / 7");
});

test("only a matching 201 receipt can change confirmed progress", async t => {
    const { game, page, finish, waitForPost } = await openFightSaves(t, 3, lanesAtLevel(3, 5));
    let lookups = 0;
    page.on("request", request => { if (request.url() === lanesUrl) lookups++; });
    await finish(131, "caught");
    await (await waitForPost(1)).fulfill({ status: 201, json: catchReceipt(131, "caught", 6, 3) });
    await game.receipt("Level progress: 6 / 7");
    const unconfirmed = [
        { status: 201, json: catchReceipt(132, "caught", 5, 1) },
        { status: 201, json: catchReceipt(133, "lost", 7, 3) },
        { status: 200, json: catchReceipt(134, "caught", 7, 3) },
    ];
    for (const [index, response] of unconfirmed.entries()) {
        await game.click("Cast again");
        await page.clock.runFor(320);
        await finish(response.json.castId, "caught");
        await (await waitForPost(index + 2)).fulfill(response);
        await game.receipt("Catch save could not be confirmed.");
        await game.visible("Level progress: 6 / 7");
        assert.equal(await page.getByRole("link", { name: "Continue to hub" }).count(), 0);
    }
    assert.equal(lookups, 0);
});

test("a finished fight keeps its result while a pending catch is confirmed after unplugging", async t => {
    const { game, page, waitForPost, finish } = await openFightSaves(t, 1, lanesAtLevel(1, 2));
    await finish(129, "caught");
    const post = await waitForPost(1);
    await page.evaluate(() => window.unplugUsb());
    await game.receipt("USB disconnected.");
    await game.visible("Fish caught");
    await game.visible("Saving catch result…");
    assert.equal(await page.getByRole("button", { name: "Cast again" }).isEnabled(), true);
    await post.fulfill({ status: 201, json: catchReceipt(129, "caught", 3) });
    await game.receipt("Catch result saved.");
    await game.visible("Level progress: 3 / 5");
    const afterUnplug = (await game.feedback()).length;
    await game.click("Connect USB");
    await game.receipt("USB connected.");
    await game.visible("Fish caught");
    assert.deepEqual((await game.feedback()).slice(afterUnplug), ["LED:OFF"]);
    await game.click("Cast again");
    await game.receipt("Meter running.");
    assert.equal((await game.leds()).at(-1), "LED:RED");
});

test("a catch 401 returns the player to level one after sign-in without replaying the fight", { skip: realDatabase }, async t => {
    const { game, page, waitForPost, finish } = await openFightSaves(t);
    await finish(121, "caught");
    await game.visible("Level progress: 0 / 5");
    await (await waitForPost(1)).fulfill({ status: 401, json: {} });
    await expectLoginPage(game, "?levelId=1");
    await signInAgain(game, "?levelId=1");
    await game.visible("Nordborg Sø · Level 1");
    await game.click("Connect USB");
    await game.receipt("USB connected.");
    await game.visible("Level progress: 0 / 5");
});

test("a catch 409 preserves the local outcome and confirmed count through the next cast", async t => {
    const { game, page, waitForPost, finish } = await openFightSaves(t, 2, lanesAtLevel(2, 3));
    await finish(122, "lost");
    await (await waitForPost(1)).fulfill({ status: 201, json: catchReceipt(122, "lost", 3, 2) });
    await game.receipt("Level progress: 3 / 5");
    await game.click("Cast again");
    await page.clock.runFor(320);
    await finish(123, "caught");
    await (await waitForPost(2)).fulfill({ status: 409, json: {} });
    await game.receipt("Catch save could not be confirmed.");
    await game.visible("Fish caught");
    await game.visible("Level progress: 3 / 5");
    assert.equal(await page.getByText("The server may already have saved it.").count(), 0);
    await game.click("Cast again");
    await game.receipt("The previous fight's save could not be confirmed.");
    await game.visible("Meter running.");
    await game.visible("Level progress: 3 / 5");
});

test("a catch timeout after recasting explains the uncertain save until the next fight finishes", async t => {
    const { game, page, waitForPost, finish } = await openFightSaves(t, 2, lanesAtLevel(2, 1));
    await finish(124, "lost");
    await waitForPost(1);
    await game.click("Cast again");
    await game.receipt("Meter running.");
    await page.clock.runFor(10010);
    await game.receipt("The previous fight's save could not be confirmed.");
    await game.visible("The server may already have saved it.");
    await game.visible("Meter running.");
    await game.visible("Level progress: 1 / 5");

    await finish(125, "caught");
    await game.receipt("Saving catch result…");
    assert.equal(await page.getByText(/could not be confirmed|may already have saved/).count(), 0);
    await (await waitForPost(2)).fulfill({ status: 201, json: catchReceipt(125, "caught", 2, 2) });
    await game.receipt("Catch result saved.");
    await game.visible("Level progress: 2 / 5");
});

test("a catch token timeout leaves the fight unconfirmed without posting it", async t => {
    const game = await openGame(t, "?levelId=2");
    const { page } = game;
    const { send } = await interceptCasts(game);
    await game.calibrate();
    await page.evaluate(() => { window.echoPings = true; });
    await saveLevelCast(game, send, { id: 126, levelId: 2, fish: firstFish });
    await page.route(tokenUrl, () => {}); // Hold the catch token beyond the client's deadline.
    await finishLevelFight(game, "caught", 1);
    await page.clock.runFor(10010);
    await game.receipt("Catch save could not be confirmed.");
    await game.visible("Fish caught");
    assert.equal(await page.getByText(/may already have saved/).count(), 0);
    await game.visible("Level progress: 5 / 5");
});

test("a late catch conflict cannot replace a newer fight's pending result", async t => {
    const { game, page, waitForPost, finish } = await openFightSaves(t, 1, lanesAtLevel(1, 3));
    await finish(127, "caught");
    const firstPost = await waitForPost(1);
    await game.click("Cast again");
    await page.clock.runFor(320);
    await finish(128, "lost");
    await firstPost.fulfill({ status: 409, json: {} });
    const secondPost = await waitForPost(2);
    await game.visible("Fish lost");
    await game.visible("Saving catch result…");
    assert.equal(await page.getByText(/could not be confirmed/).count(), 0);
    await game.visible("Level progress: 3 / 5");
    await secondPost.fulfill({ status: 201, json: catchReceipt(128, "lost", 3) });
    await game.receipt("Catch result saved.");
    await game.visible("Level progress: 3 / 5");
});

// Read the player's distance after the same wrong pull while each fish is still swimming left.
async function distanceAfterFirstLeftPull(game, send, castReceipt) {
    await saveLevelCast(game, send, castReceipt);
    await game.page.clock.runFor(5050);
    await game.hook();
    await game.receipt("Fight in progress.");
    await game.visible("Distance: 50");
    await game.page.evaluate(() => window.feedUsb("TILT:L\n"));
    await game.receipt("Last pull: Left pull");
    return game.page.getByText(/^Distance: /).innerText();
}

for (const levelId of [1, 4]) {
    test(`each cast on level ID ${levelId} uses its own fight strength after Cast again`, async t => {
        const game = await openGame(t, "?levelId=" + levelId);
        const { send } = await interceptCasts(game, levelId);
        await game.calibrate();
        await game.page.evaluate(() => { window.echoPings = true; });

        assert.equal(await distanceAfterFirstLeftPull(game, send, {
            id: 211, levelId, fish: firstFish,
            weatherEffects: { fightStrength: 1.5 }, gear: { fightStrength: 1.2 },
        }), "Distance: 62");
        game.expectCatch(211, "caught");
        await game.page.evaluate(() => window.feedUsb("TILT:R\n".repeat(7)));
        await game.receipt("Fish caught");
        await game.receipt("Catch result saved.");
        await game.click("Cast again");
        await game.visible("Meter running.");
        await game.page.clock.runFor(320);

        assert.equal(await distanceAfterFirstLeftPull(game, send, {
            id: 212, levelId, fish: secondFish,
            weatherEffects: { fightStrength: 1 }, gear: { fightStrength: 0.8 },
        }), "Distance: 58");
    });
}

test("a rain receipt on a dry lane gives rings and a hooked fish at 3500 ms", async t => {
    const game = await openGame(t, "?levelId=1", true, { weather: route => route.fulfill({ json: nordborgWind(1) }) });
    const { page } = game;
    const outcomes = await watchFishingOutcomes(page);
    const { send } = await interceptCasts(game);
    await game.calibrate();
    await page.evaluate(() => { window.echoPings = true; });
    await game.visible("Nordborg · Day");
    const route = await send(74);
    await page.clock.runFor(2000);
    assert.deepEqual(await readSignal(page), waiting);
    await game.hook();
    await game.setHidden(true);
    await route.fulfill({ status: 201, json: { id: 325, levelId: 1, fish: firstFish,
        weatherEffects: { rain: true, biteWaitScale: 0.5, biteWindowScale: 1.25, fightStrength: 1.5 },
        gear: { fightStrength: 1.2 } } });
    await game.receipt("Cast saved.");
    await page.clock.runFor(1000);
    await game.setHidden(false); // The confirmed cast starts its visible clock here.
    const signals = [];
    for (const ms of [800, 800, 500, 800, 600]) {
        await page.clock.runFor(ms);
        signals.push(await readSignal(page));
    }
    await game.hook();
    await page.clock.runFor(32);
    assert.deepEqual(await outcomes(), [{ outcome: "hooked",
        cast: { castId: 325, levelId: 1, fish: firstFish, fightStrength: 1.2 } }]);
    assert.deepEqual(signals, [nibble, waiting, nibble, waiting, bite]);
    await game.visible("Fight in progress.");
    await page.evaluate(() => window.feedUsb("TILT:L\n"));
    await game.receipt("Distance: 62");
    game.expectCatch(325, "caught");
    await page.evaluate(() => window.feedUsb("TILT:R\n".repeat(7)));
    await game.receipt("Catch result saved.");
    await game.click("Cast again");
    await page.clock.runFor(320);
    await saveLevelCast(game, send, { id: 326, levelId: 1, fish: secondFish });
    await page.clock.runFor(3500);
    assert.deepEqual(await readSignal(page), nibble);
    await game.hook();
    await game.receipt("Fish scared away");
});

test("each optional bite factor falls back independently across receipts", async t => {
    const game = await openGame(t, "?levelId=1");
    const { send } = await interceptCasts(game);
    await game.calibrate();
    await game.page.evaluate(() => { window.echoPings = true; });
    await saveLevelCast(game, send, { id: 327, levelId: 1, fish: firstFish,
        weatherEffects: { biteWaitScale: 0.5 } });
    await game.page.clock.runFor(3500);
    assert.deepEqual(await readSignal(game.page), bite);
    await game.page.clock.runFor(1400); // Default bite length ends this cast at 4750 ms.
    await game.visible("Fish escaped");
    await game.page.clock.runFor(320);
    await saveLevelCast(game, send, { id: 328, levelId: 1, fish: secondFish,
        weatherEffects: { biteWaitScale: 0.75, biteWindowScale: 1.25 } });
    await game.page.clock.runFor(3500);
    assert.deepEqual(await readSignal(game.page), nibble);
    await game.page.clock.runFor(3100); // Default waits and the longer bite leave both rings at 6600 ms.
    assert.deepEqual(await readSignal(game.page), bite);
    await game.hook();
    await game.receipt("Fight in progress.");
});

test("a fish with strength 0.8 is still fighting at 98 after six wrong pulls and is lost on the seventh", async t => {
    const game = await openGame(t, "?levelId=1");
    const { send } = await interceptCasts(game);
    await game.calibrate();
    const cast = { id: 214, levelId: 1, fish: firstFish, gear: { fightStrength: 0.8 } };
    await saveLevelCast(game, send, cast);
    game.expectCatch(cast.id, "lost");
    const pulls = await finishLevelFight(game, "lost", cast.gear.fightStrength);
    assert.equal(pulls, 7);
    await game.receipt("Catch result saved.");
});

test("level-one fight strength can produce a fractional distance on screen", async t => {
    const game = await openGame(t, "?levelId=1");
    const { send } = await interceptCasts(game);
    await game.calibrate();
    assert.equal(await distanceAfterFirstLeftPull(game, send, {
        id: 213, levelId: 1, fish: thirdFish, gear: { fightStrength: 1.25 },
    }), "Distance: 62.5");
});

test("Nordborg level 1 starts one fight in USB line order and keeps the cast through each local result", async t => {
    const game = await openGame(t, "?levelId=1");
    const { page, visible, feedback } = game;
    await visible("Nordborg Sø · Level 1");
    const outcomes = await watchFishingOutcomes(page);
    const apiCalls = [];
    page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) apiCalls.push(request.url()); });
    const { send } = await interceptCasts(game);
    await game.calibrate();
    await page.evaluate(() => { window.echoPings = true; });

    // Compare all writes from the throw onward so a briefly queued color also fails the test.
    let fromThrow = (await feedback()).length;
    await saveLevelCast(game, send, { id: 41, levelId: 1, fish: firstFish });
    await page.clock.runFor(3400);
    assert.match(await game.signal(), /Only the red tip/);
    await assertFloatView(page, nordborgWater, nibble);
    assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF"]);
    await game.hook();
    await game.receipt("Fish scared away");
    await visible("Meter running.");
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
    assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "LED:RED"]);
    await page.clock.runFor(320);

    fromThrow = (await feedback()).length;
    await saveLevelCast(game, send, { id: 58, levelId: 1, fish: secondFish });
    await page.clock.runFor(5100);
    assert.match(await game.signal(), /Two rings/);
    assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF"]);
    await page.clock.runFor(1320); // Cross the 6400 ms timeout and allow its next animation frame.
    await visible("Fish escaped");
    await game.hook();
    await page.clock.runFor(32);
    await visible("Fish escaped");
    await visible("Meter running.");
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
    assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "LED:RED"]);
    await page.clock.runFor(320);

    fromThrow = (await feedback()).length;
    await saveLevelCast(game, send, {
        id: 87, levelId: 1, fish: thirdFish,
        weatherEffects: { fightStrength: 1.5 }, gear: { fightStrength: 1.2 },
    });
    await page.evaluate(() => window.feedUsb("TILT:R\nHOLD:1\nYANK\n"));
    await page.clock.runFor(5100);
    assert.match(await game.signal(), /Two rings/);
    await page.evaluate(() => window.feedUsb("TILT:R\nHOOK\n"));
    await game.receipt("Fight in progress.");
    await visible("Distance: 50");
    await visible("Last pull: —");
    assert.equal(await page.getByRole("button", { name: "Cast again" }).count(), 0);
    await page.clock.runFor(3000); // Read the instruction, recover from the hook, then pull.
    await page.evaluate(() => window.feedUsb("TILT:R\n"));
    await game.receipt("Distance: 40");
    await visible("Last pull: Right pull");
    await page.evaluate(() => window.feedUsb("HOOK\n"));
    await game.receipt("Last pull: Hook");
    await visible("Distance: 40");
    assert.deepEqual(await readSceneLayers(page), nordborgWater);
    await visible("Pull right.");
    await visible("Throws received: 3");
    assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF"]);
    await page.clock.runFor(14550); // React more than two seconds after blue first appeared.
    await visible("Yank now!");
    assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "LED:BLUE"]);
    await page.evaluate(() => window.feedUsb("HOLD:0\nYANK\n"));
    // The second swim was unanswered: 40 + 12 for that fish, then 10 reeled in by the yank.
    await game.receipt("Distance: 42");
    await visible("Last pull: Yank");
    assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "LED:BLUE", "LED:OFF"]);
    game.expectCatch(87, "caught");
    await page.evaluate(() => window.feedUsb("HOLD:1\n" + "TILT:L\n".repeat(5) + "HOOK\n"));
    await game.receipt("Fish caught");
    await visible("Last pull: Left pull");
    await game.receipt("Catch result saved.");
    await assertFloatView(page, nordborgWater, openWater);
    assert.equal((await readFightSignal(page)).right, -1);
    await visible("Choose Cast again to return to the meter.");
    const caughtFeedback = ["LED:OFF", "LED:BLUE", "LED:OFF", "LED:GREEN"];
    await page.clock.runFor(1500);
    assert.deepEqual((await feedback()).slice(fromThrow), caughtFeedback);
    const landedCast = { castId: 87, levelId: 1, fish: thirdFish, fightStrength: 1.2 };
    assert.deepEqual(await outcomes(), [
        { outcome: "scared", cast: null },
        { outcome: "escaped", cast: null },
        { outcome: "hooked", cast: landedCast },
        { outcome: "caught", cast: landedCast },
    ]);
    assert.doesNotMatch(await page.locator("body").innerText(), /Test perch|Test pike|Test trout|63\.5/);
    await game.click("Cast again");
    await visible("Meter running.");
    assert.equal(await page.getByText(/^Last pull:/).count(), 0);
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
    assert.deepEqual((await feedback()).slice(fromThrow), [...caughtFeedback, "LED:RED"]);
    await page.clock.runFor(320);
    fromThrow = (await feedback()).length;
    await saveLevelCast(game, send, { id: 93, levelId: 1, fish: secondFish });
    await page.clock.runFor(5100);
    await page.evaluate(() => window.feedUsb("HOOK\nTILT:R\n"));
    await game.receipt("Distance: 40");
    await page.evaluate(() => window.feedUsb("TILT:L\n".repeat(4)));
    await game.receipt("Distance: 80");
    await page.clock.runFor(15600);
    await visible("Distance: 90");
    await visible("Hold the rod still.");
    await page.evaluate(() => window.feedUsb("YANK\n"));
    await page.clock.runFor(3450); // The missed hold ends the fight without another USB input.
    await visible("Fish lost");
    game.expectCatch(93, "lost");
    await game.receipt("Catch result saved.");
    assert.equal((await readFightSignal(page)).arrowPixels, 0);
    await visible("Choose Cast again to return to the meter.");
    const lostCast = { castId: 93, levelId: 1, fish: secondFish, fightStrength: 1 };
    assert.deepEqual((await outcomes()).slice(4), [
        { outcome: "hooked", cast: lostCast }, { outcome: "lost", cast: lostCast },
    ]);
    await page.evaluate(() => window.feedUsb("YANK\nTILT:R\n"));
    await game.click("Cast again");
    await visible("Meter running.");
    assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "BUZZ:LOST", "LED:RED"]);
    assert.deepEqual(apiCalls, [tokenUrl, castUrl, tokenUrl, castUrl, tokenUrl, castUrl, tokenUrl, catchUrl,
        tokenUrl, castUrl, tokenUrl, catchUrl]);
});

for (const scenario of ["caught", "lost", "unplugged"]) {
    test(`a stalled rod writer preserves the fight result before recast or drops it on unplug: ${scenario}`, async t => {
        const game = await openGame(t, "?levelId=1");
        const { page, feedback } = game;
        const { send } = await interceptCasts(game);
        await game.calibrate();
        await page.evaluate(() => { window.echoPings = true; });
        const fromThrow = (await feedback()).length;
        await saveLevelCast(game, send, { id: 61, levelId: 1, fish: firstFish });
        await page.clock.runFor(5050);
        // Reach the blue window one step from the intended outcome, accounting for both swims.
        await page.evaluate(catching => {
            window.feedUsb("HOLD:1\nHOOK\n" + (catching ? "TILT:R\n".repeat(3) : "TILT:L\n".repeat(2)));
            window.stallLed = true;
        }, scenario === "caught");
        await game.receipt(scenario === "caught" ? "Distance: 20" : "Distance: 70");
        await page.clock.runFor(8000);
        if (scenario === "caught") {
            await page.evaluate(() => window.feedUsb("TILT:L\n"));
            await game.receipt("Distance: 10");
        }
        await page.clock.runFor(7550);
        await game.visible("Yank now!");
        await game.visible(scenario === "caught" ? "Distance: 10" : "Distance: 90");
        assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "LED:BLUE"]);
        game.expectCatch(61, scenario === "caught" ? "caught" : "lost");
        if (scenario === "caught") {
            await page.evaluate(() => window.feedUsb("HOLD:0\nYANK\nYANK\n"));
            await game.receipt("Fish caught");
        } else {
            await page.clock.runFor(3500);
            await game.visible("Fish lost");
        }
        await game.receipt("Catch result saved.");

        if (scenario === "unplugged") {
            await page.evaluate(() => { window.unplugUsb(); window.releaseLed(); });
            await game.receipt("USB disconnected.");
            await game.visible("Fish lost");
            await game.click("Connect USB");
            await game.receipt("USB connected.");
            await game.visible("Catch result saved.");
            assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "LED:BLUE", "LED:OFF"]);
            await game.click("Cast again");
            await game.receipt("Meter running.");
            assert.equal((await feedback()).at(-1), "LED:RED");
            return;
        }

        await game.click("Cast again");
        await game.visible("Meter running.");
        await page.clock.runFor(550); // The new needle has already reached yellow before the writer drains.
        assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "LED:BLUE"]);
        await page.evaluate(() => window.releaseLed());
        await page.clock.runFor(32);
        const result = scenario === "caught" ? ["LED:GREEN"] : ["LED:OFF", "BUZZ:LOST"];
        assert.deepEqual((await feedback()).slice(fromThrow), ["LED:OFF", "LED:BLUE", ...result, "LED:RED", "LED:YELLOW"]);
    });
}

test("Nordborg level 2 starts one fight with its hooked fish and returns to the lake after the catch", async t => {
    const game = await openGame(t, "?levelId=2");
    const { send } = await interceptCasts(game, 2);
    const hooks = await watchHooks(game.page);
    await game.calibrate();
    const fromThrow = (await game.feedback()).length;
    await saveLevelCast(game, send, {
        id: 41, levelId: 2, fish: firstFish, weatherEffects: { fightStrength: 1.5 }, gear: null,
    });
    await game.page.clock.runFor(5100);
    await game.hook();
    await game.receipt("Fight in progress.");
    await game.visible("Distance: 50");
    await game.page.evaluate(() => window.feedUsb("TILT:R\n"));
    await game.receipt("Distance: 40");
    await game.visible("Pull right.");
    assert.deepEqual(await hooks(), [{ castId: 41, levelId: 2, fish: firstFish, fightStrength: 1 }]);
    assert.deepEqual((await game.feedback()).slice(fromThrow), ["LED:OFF"]);
    assert.equal(await game.page.getByRole("button", { name: "Cast again" }).count(), 0);
    game.expectCatch(41, "caught");
    await game.page.evaluate(() => window.feedUsb("TILT:R\n".repeat(4)));
    await game.receipt("Fish caught");
    await game.receipt("Catch result saved.");
    await game.click("Cast again");
    await game.visible("Meter running.");
    assert.deepEqual(await readSceneLayers(game.page), nordborgMeter);
    assert.deepEqual((await game.feedback()).slice(fromThrow), ["LED:OFF", "LED:GREEN", "LED:RED"]);
});

// Locate bright foam and the blue arrow on the actual 320 x 180 fight canvas.
async function readFightSignal(page) {
    return page.locator("#game-canvas").evaluate(canvas => {
        const { data, width } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
        let left = width, right = -1, top = canvas.height, bottom = -1, arrowPixels = 0;
        for (let i = 0; i < data.length; i += 4) {
            const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
            if (rgb === 0x68c9ff) arrowPixels++;
            if (rgb !== 0xdef2df) continue;
            const x = (i / 4) % width, y = Math.floor(i / 4 / width);
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
        return { left, right, top, bottom, arrowPixels };
    });
}

for (const [width, height] of [[1280, 720], [390, 844]]) {
    for (const motion of ["no-preference", "reduce"]) {
        test(`fight cues on the lake at ${width} x ${height} with motion ${motion}`, async t => {
            const game = await openGame(t, "?levelId=1");
            const { page } = game;
            await page.setViewportSize({ width, height });
            await page.emulateMedia({ reducedMotion: motion });
            const { send } = await interceptCasts(game);
            await game.calibrate();
            await page.evaluate(() => { window.echoPings = true; });
            await saveLevelCast(game, send, { id: 41, levelId: 1, fish: firstFish });
            await page.clock.runFor(5050);
            const hookedAt = await page.evaluate(() => {
                window.feedUsb("HOLD:1\nHOOK\n");
                return performance.now();
            });
            await game.receipt("Fight in progress.");
            const description = page.locator("#meter-description");
            await description.evaluate(el => el.scrollIntoView({ block: "start" }));
            assert.equal(await page.locator("canvas").getAttribute("aria-describedby"), "meter-description");

            async function cueAt(ms, instruction) {
                const now = await page.evaluate(() => performance.now());
                await page.clock.runFor(hookedAt + ms - now);
                assert.equal((await description.innerText()).trim(), instruction);
                const textBox = await description.boundingBox();
                const canvasBox = await page.locator("canvas").boundingBox();
                assert.ok(textBox.y + textBox.height <= canvasBox.y);
                assert.ok(textBox.x >= 0 && canvasBox.x + canvasBox.width <= width);
                return readFightSignal(page);
            }

            const left = await cueAt(100, "Pull right.");
            assert.ok(left.right > 0 && left.right < 160);
            const turning = await cueAt(5050, "Get ready to pull left.");
            const turned = await cueAt(5700, "Get ready to pull left.");
            assert.ok(turning.left > 202 && turning.left <= turning.right);
            if (motion === "reduce") assert.deepEqual(turned, turning);
            else assert.ok(turned.right > turning.right);
            const right = await cueAt(7550, "Pull left.");
            assert.ok(right.left > 202 && right.left <= right.right);
            assert.notDeepEqual(right, turned);
            const splash = await cueAt(12550, "Fish about to flee. Get ready to hold still.");
            const spread = await cueAt(13150, "Fish about to flee. Get ready to hold still.");
            assert.ok(splash.left < 159 && splash.right > 159);
            if (motion === "reduce") assert.deepEqual(spread, splash);
            else assert.ok(spread.right > splash.right);
            const fleeing = await cueAt(15050, "Hold the rod still.");
            assert.notDeepEqual(fleeing, spread);
            assert.equal(fleeing.arrowPixels, 0);
            const signal = await cueAt(15550, "Yank now!");
            assert.ok(signal.arrowPixels > 30);
            await game.visible("Distance: 70");
            await page.evaluate(() => window.feedUsb("HOLD:0\nYANK\n"));
            await game.receipt("Distance: 60");
            assert.equal((await readFightSignal(page)).arrowPixels, 0);
            await game.visible("Pull left.");
            const nextTurn = await cueAt(20700, "Get ready to pull right.");
            assert.ok(nextTurn.right > 0 && nextTurn.right < 160);
            await page.evaluate(() => window.unplugUsb());
            await game.receipt("Cast ended when USB disconnected.");
            assert.equal((await readFightSignal(page)).right, -1);
            assert.deepEqual(await readSceneLayers(page), nordborgMeter);
        });
    }
}

function nordborgWind(greenZoneScale, stale = false) {
    return { laneId: 1, city: "Nordborg", isDay: true, observedAt: "2026-12-08T10:00:00Z",
        stale, effects: { windy: greenZoneScale < 1, rain: false, storm: false, greenZoneScale } };
}

// Sample the middle of the painted band at a known fraction of the semicircle.
function arcColor(canvas, position) {
    return canvas.evaluate((el, p) => {
        const angle = Math.PI * (1 + p);
        const x = Math.round(160 + 96 * Math.cos(angle)), y = Math.round(138 + 96 * Math.sin(angle));
        const [r, g, b] = el.getContext("2d").getImageData(x, y, 1, 1).data;
        return ({ 0x000000: "needle", 0xed625d: "red", 0xf1c553: "yellow", 0x60bd82: "green" })[r * 65536 + g * 256 + b];
    }, position);
}

test("strong wind paints 43 percent yellow before the first cast", async t => {
    const game = await openGame(t, "?levelId=1", false, { weather: route => route.fulfill({ json: nordborgWind(0.5) }) });
    await game.visible("Nordborg · Day");
    await game.visible("Meter ready.");
    const canvas = game.page.locator("#game-canvas");
    assert.equal(await arcColor(canvas, 0.43), "yellow");
    await game.connectMeter(new Date(Date.UTC(2026, 0, 1) + 15000));
    await game.calibrate(880);
    assert.equal(await arcColor(canvas, 0.43), "needle");
    assert.equal((await game.leds()).at(-1), "LED:YELLOW");
});

// On each attempt the simulated rod waits 250 ms to measure strength and another 10 ms in transit.
for (const [scale, leftMs, rightMs] of [[1, 800, 1200], [0.75, 850, 1150], [0.5, 900, 1100]]) {
    for (const [edge, time, trigger, arrival] of [
        ["left", leftMs - 140, "yellow", "green"], ["right", rightMs - 100, "green", "yellow"],
    ]) {
        test(`wind scale ${scale} scores the visible ${edge} edge before a delayed USB throw`, async t => {
            const game = await openGame(t, "?levelId=1", false, {
                weather: route => route.fulfill({ json: nordborgWind(scale, true) }),
            });
            const { page } = game;
            const canvas = page.locator("#game-canvas");
            await game.visible("Nordborg · Day");
            await game.visible("Meter ready.");
            // Read the ready arc just inside and outside each intended boundary, clear of antialiasing.
            for (const [ms, color] of [[leftMs - 16, "yellow"], [leftMs + 16, "green"],
                [rightMs - 16, "green"], [rightMs + 16, "yellow"]]) {
                assert.equal(await arcColor(canvas, ms / 2000), color);
            }
            const { send } = await interceptCasts(game);
            await game.connectMeter(new Date(Date.UTC(2026, 0, 1) + 15000));
            await game.calibrate(time + 16); // First animation frame starts the sweep.
            assert.equal(await needleBand(canvas), trigger);
            assert.equal((await game.leds()).at(-1), "LED:" + trigger.toUpperCase());
            const castAt = await page.evaluate(() => new Date(performance.timeOrigin + performance.now()).toISOString());
            await page.clock.runFor(260);
            assert.equal(await needleBand(canvas), arrival);
            assert.equal((await game.leds()).at(-1), "LED:" + arrival.toUpperCase());
            const route = await send(72);
            assert.deepEqual(route.request().postDataJSON(), { levelId: 1, strength: 0.72, zone: trigger, castAt });
            await route.fulfill({ status: 201, json: { id: 41, levelId: 1, fish: firstFish } });
            await game.receipt("Cast saved.");
        });
    }
}

for (const paused of [false, true]) {
    test(`wind arriving while ${paused ? "paused" : "running"} takes effect at the next attempt`, async t => {
        const pending = Promise.withResolvers();
        const game = await openGame(t, "?levelId=1", true, { weather: route => pending.resolve(route) });
        const { page } = game;
        const canvas = page.locator("#game-canvas");
        const { send } = await interceptCasts(game);
        await game.calibrate(400);
        if (paused) await game.click("Pause meter");
        await (await pending.promise).fulfill({ json: nordborgWind(0.5) });
        await game.receipt("Nordborg · Day");
        assert.equal(await arcColor(canvas, 0.43), "green");
        if (paused) await game.click("Resume meter");
        await page.clock.runFor(450);
        // The throw still belongs to this calm attempt, even though the weather arrived before the gesture.
        assert.equal((await game.leds()).at(-1), "LED:GREEN");
        await page.clock.runFor(260);
        const route = await send(72);
        assert.equal(route.request().postDataJSON().zone, "green");
        await route.fulfill({ status: 201, json: { id: 41, levelId: 1, fish: firstFish } });
        await game.receipt("Cast saved.");
        if (paused) {
            await page.clock.runFor(6600); // Missing the bite automatically rearms the meter.
        } else {
            game.expectCatch(41, "caught");
            await finishLevelFight(game, "caught", 1);
            await game.click("Cast again");
        }
        await game.receipt("Meter running.");
        assert.equal(await arcColor(canvas, 0.43), "yellow");
    });
}

test("weather repaints a paused needle and stops with a hidden or unmounted session", async t => {
    const pending = Promise.withResolvers();
    const game = await openGame(t, "?levelId=1", false, { weather: route => pending.resolve(route) });
    const { page } = game;
    await game.visible("Meter ready.");
    await page.clock.pauseAt(new Date(Date.UTC(2026, 0, 1) + 15000));
    await game.click("Start meter");
    await page.clock.runFor(1016);
    await game.click("Pause meter");
    const canvas = page.locator("#game-canvas");
    const reading = { laneId: 1, city: "Nordborg", isDay: false, observedAt: "2026-12-08T22:00:00Z",
        stale: false, effects: { windy: true, rain: true, storm: true } };
    await (await pending.promise).fulfill({ json: reading });
    await game.receipt("Nordborg · Night");
    await checkSceneWeather(canvas, reading);
    assert.deepEqual(await needleLocations(page), [false, true, false]);
    const paused = await movingMarks(canvas);
    await page.clock.runFor(500);
    assert.deepEqual(await movingMarks(canvas), paused);
    await game.click("Resume meter");
    await page.clock.runFor(450);
    assert.notDeepEqual(await movingMarks(canvas), paused);
    await game.setHidden(true);
    const hidden = await canvas.evaluate(el => el.toDataURL());
    await page.clock.runFor(750);
    assert.ok(await canvas.evaluate(el => el.toDataURL()) === hidden);
    await game.setHidden(false);
    await page.clock.runFor(300);
    const old = await canvas.elementHandle();
    await page.evaluate(() => Blazor.navigateTo("/game"));
    await game.receipt("Practice mode");
    const oldFrame = await old.evaluate(el => el.toDataURL());
    await page.clock.runFor(750);
    assert.ok(await old.evaluate(el => !el.isConnected && el.toDataURL()) === oldFrame);
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
});

// Follow the same storm through the phase handoffs, sampling the actual foreground signals.
for (const lane of playableLanes()) {
    for (const width of [1280, 390]) {
        test(`storm night at ${lane.city} keeps the cast and fight readable at ${width}px`, async t => {
            const levelId = lane.levels[0].id;
            const reading = { laneId: lane.id, city: lane.city, isDay: false, observedAt: "2026-12-08T22:00:00Z",
                stale: false, effects: { rain: true, windy: true, storm: true } };
            const game = await openGame(t, "?levelId=" + levelId, true, { weather: route => route.fulfill({ json: reading }) });
            const { page } = game;
            const canvas = page.locator("#game-canvas");
            const reduced = width === 390;
            await page.setViewportSize({ width, height: reduced ? 844 : 720 });
            await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
            await game.visible(lane.city + " · Night");
            await checkSceneWeather(canvas, reading);
            assert.equal(await needleBand(canvas), "red");
            const { send, requests } = await interceptCasts(game, levelId);
            await game.calibrate();
            await page.evaluate(() => { window.echoPings = true; });
            await page.clock.runFor(120);
            assert.equal(await needleBand(canvas), "yellow");
            await page.clock.runFor(1650);
            assert.equal(await needleBand(canvas), "green");

            await saveLevelCast(game, send, { id: 41, levelId, fish: firstFish });
            assert.deepEqual(await readSignal(page), waiting);
            const marks = await movingMarks(canvas);
            await page.clock.runFor(400);
            const next = await movingMarks(canvas);
            for (const key of ["rain", "waves"]) {
                assert.ok(marks[key].length > 0);
                assert.equal(next[key] === marks[key], reduced, key + " follows the motion preference");
            }
            const shot = phase => captureWeather(canvas, `lane-${lane.id}-${width}-${phase}`);
            for (const [ms, state] of [[1200, nibble], [900, waiting], [850, nibble], [1700, bite]]) {
                await page.clock.runFor(ms);
                assert.deepEqual(await readSignal(page), state);
                if (state === nibble && ms === 1200) await shot("nibble");
                if (state === bite) await shot("bite");
            }
            await page.evaluate(() => window.feedUsb("HOLD:1\nHOOK\n"));
            await game.receipt("Fight in progress.");
            await game.visible("Pull right.");
            const pull = await readFightSignal(page);
            assert.ok(pull.right > 0 && pull.right < 160);
            await page.clock.runFor(12550);
            await game.visible("Fish about to flee. Get ready to hold still.");
            const splash = await readFightSignal(page);
            assert.ok(splash.left < 159 && splash.right > 159);
            await page.clock.runFor(3000);
            await game.visible("Yank now!");
            assert.ok((await readFightSignal(page)).arrowPixels > 30);
            await shot("yank");
            assert.equal(requests.length, 1);
        });
    }
}

// Open a live yank window, with the simulated rod still answering heartbeat probes.
async function openHeldFight(t) {
    const game = await openGame(t, "?levelId=1");
    const { page } = game;
    const { send } = await interceptCasts(game);
    await game.calibrate();
    await page.evaluate(() => { window.echoPings = true; });
    const thrownAt = await page.evaluate(() => performance.now()); // The test clock is paused until the throw is read.
    await saveLevelCast(game, send, { id: 201, levelId: 1, fish: firstFish });
    await page.clock.runFor(5050);
    await page.evaluate(() => window.feedUsb("HOOK\nHOLD:1\n"));
    await game.receipt("Fight in progress.");
    await page.clock.runFor(15550);
    await game.visible("Yank now!");
    assert.equal((await game.leds()).at(-1), "LED:BLUE");
    return { game, page, send, thrownAt };
}

test("unplugging a held fight clears the hold before the next fish", async t => {
    const { game, page, send } = await openHeldFight(t);
    await page.evaluate(() => window.unplugUsb());
    await game.receipt("USB disconnected.");
    await game.visible("Cast ended when USB disconnected.");
    await game.visible("Meter running.");
    assert.equal(await game.signal(), "Casting meter");

    const afterUnplug = (await game.feedback()).length;
    await game.click("Connect USB");
    await game.receipt("USB connected.");
    await game.receipt("Estimated one-way time: 0.0 ms");
    await page.clock.runFor(320);
    await saveLevelCast(game, send, { id: 202, levelId: 1, fish: secondFish });
    await page.clock.runFor(5050);
    await game.hook();
    await game.receipt("Distance: 50");
    await page.clock.runFor(15600);
    await game.visible("Hold the rod still.");
    await page.evaluate(() => window.feedUsb("HOLD:1\n"));
    await page.clock.runFor(499);
    await game.visible("Hold the rod still.");
    assert.doesNotMatch((await game.feedback()).slice(afterUnplug).join(" "), /LED:BLUE|BUZZ:LOST/);
    await page.clock.runFor(17); // First animation frame after the new hold has lasted 500 ms.
    await game.visible("Yank now!");
    assert.equal((await game.leds()).at(-1), "LED:BLUE");
    await page.evaluate(() => window.feedUsb("YANK\n"));
    await game.receipt("Distance: 60");
});

test("switching levels during a held fight releases its rod and canvas", async t => {
    const { game, page } = await openHeldFight(t);
    await page.evaluate(() => Blazor.navigateTo("/game?levelId=2"));
    await game.receipt("Nordborg Sø · Level 2");
    await game.receipt("USB disconnected.");
    await game.receipt("Meter ready.");
    await page.clock.runFor(4000); // The old yank would have expired by now.
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
    assert.equal(await game.signal(), "Casting meter");
    assert.equal(await page.getByText(/Yank now|Distance:|Fish lost/).count(), 0);
    await game.visible("Level progress: 5 / 5");
    await game.click("Connect USB");
    await game.receipt("USB connected.");
    await page.evaluate(() => window.feedUsb("TILT:L\nYANK\n"));
    await page.clock.runFor(32);
    await game.visible("Meter ready.");
    assert.equal((await game.feedback()).at(-1), "LED:OFF");
});

for (const resume of ["before", "at"]) {
    test(`a hidden fight resumes ${resume} the rod deadline with live USB`, async t => {
        const { game, page, thrownAt } = await openHeldFight(t);
        await game.hook(); // A vertical pull can be classified as a hook even during blue.
        await game.receipt("Last pull: Hook");
        await game.setHidden(true);
        assert.equal((await game.leds()).at(-1), "LED:OFF");
        await page.evaluate(() => window.feedUsb("YANK\n"));
        // Time in the background exceeds the yank window. Keep PONGs flowing every few seconds.
        const resumeAt = thrownAt + (resume === "at" ? 60000 : 55000);
        let remaining = resumeAt - await page.evaluate(() => performance.now());
        while (remaining > 0) {
            const step = Math.min(4000, remaining);
            await page.clock.fastForward(step);
            remaining -= step;
        }
        assert.equal(await page.evaluate(() => performance.now()), resumeAt);
        const beforeReturn = (await game.feedback()).length;
        if (resume === "at") game.expectCatch(201, "lost");
        await game.setHidden(false);
        await game.visible("USB connected.");
        if (resume === "before") {
            await game.visible("Yank now!");
            assert.equal((await game.leds()).at(-1), "LED:BLUE");
            await page.evaluate(() => window.feedUsb("YANK\n"));
            await game.receipt("Distance: 60");
        } else {
            // The rod sends no gestures after its deadline, so the unfinished fight ends with the fish lost
            await game.receipt("Fish lost");
            await game.receipt("Catch result saved.");
            await game.visible("Last pull: Hook");
            await page.evaluate(() => window.feedUsb("YANK\nTILT:R\n"));
            await page.clock.runFor(32);
            await game.visible("Cast again");
            assert.ok((await game.feedback()).slice(beforeReturn).includes("BUZZ:LOST"));
        }
    });
}

test("unplugging during a bite discards a partial hook before the next port and fish", async t => {
    const game = await openGame(t, "?levelId=3");
    const { page, visible } = game;
    const outcomes = await watchFishingOutcomes(page);
    const { send, requests } = await interceptCasts(game);
    await game.calibrate();
    await saveLevelCast(game, send, { id: 41, levelId: 3, fish: firstFish });
    await page.clock.runFor(5100);
    assert.match(await game.signal(), /Two rings/);
    await assertFloatView(page, silkeborgWater, bite);
    // The throw count confirms the reader processed this chunk, including its unfinished HO suffix.
    await page.evaluate(() => window.feedUsb("THROW:20\nHO"));
    await game.receipt("Throws received: 2");
    await page.evaluate(() => window.unplugUsb());
    await visible("USB disconnected.");
    await visible("Cast ended when USB disconnected.");
    assert.deepEqual(await readSceneLayers(page), silkeborgMeter);

    await game.click("Connect USB");
    await visible("USB connected.");
    await visible("Measuring USB latency…");
    await visible("Throws received: 0");
    await game.calibrate();
    await saveLevelCast(game, send, { id: 87, levelId: 3, fish: secondFish });
    await page.clock.runFor(5100);
    assert.match(await game.signal(), /Two rings/);
    const priorWrites = await page.evaluate(() => window.usbWrites.length);
    await page.evaluate(() => window.feedUsb("OK\n"));
    await page.clock.runFor(32);
    const replies = await page.evaluate(start => window.usbWrites.slice(start), priorWrites);
    assert.ok(replies.includes("ERR:UNKNOWN"), "The reopened port must parse OK as a separate line");
    await visible("Cast in progress.");
    assert.deepEqual(await outcomes(), []);

    await game.hook();
    await game.receipt("Fight in progress.");
    assert.deepEqual(await outcomes(), [
        { outcome: "hooked", cast: { castId: 87, levelId: 3, fish: secondFish, fightStrength: 1 } },
    ]);
    assert.equal(requests.length, 2);
});

test("missing, malformed or mismatched level receipts rearm the meter and discard hooks", async t => {
    const game = await openGame(t, "?levelId=1");
    const hooks = await watchHooks(game.page);
    const { send, requests } = await interceptCasts(game);
    await game.calibrate();
    const valid = { id: 21, levelId: 1, fish: firstFish };
    const invalidReceipts = [
        JSON.stringify({ id: 21 }), JSON.stringify({ ...valid, fish: null }),
        JSON.stringify({ ...valid, levelId: 4 }), JSON.stringify({ ...valid, id: 0 }),
        JSON.stringify({ ...valid, fish: { ...firstFish, speciesId: 0 } }),
        JSON.stringify({ ...valid, fish: { ...firstFish, name: "" } }),
        JSON.stringify({ ...valid, fish: { ...firstFish, rarity: "unknown" } }),
        JSON.stringify({ ...valid, fish: { ...firstFish, lengthCm: 0 } }),
        JSON.stringify({ ...valid, fish: { ...firstFish, weightKg: -1 } }), "{",
        JSON.stringify({ ...valid, gear: {} }),
        JSON.stringify({ ...valid, gear: { fightStrength: null } }),
        JSON.stringify({ ...valid, gear: { fightStrength: 0 } }),
        JSON.stringify({ ...valid, gear: { fightStrength: -1 } }),
        JSON.stringify({ ...valid, gear: { fightStrength: "Infinity" } }),
    ];
    for (const body of invalidReceipts) {
        const route = await send(55);
        await route.fulfill({ status: 201, contentType: "application/json", body });
        await game.receipt("Cast saved, but no fish is available for this cast.");
        await game.visible("Meter running.");
        await game.hook();
        await game.page.clock.runFor(320);
    }
    assert.equal(requests.length, invalidReceipts.length);
    assert.deepEqual(await hooks(), []);
});

// Sample the scene outside the float area. Two points in the green zone ensure
// the black needle cannot hide the arc from both samples at once.
async function readSceneLayers(page) {
    return page.locator("#game-canvas").evaluate(canvas => {
        const context = canvas.getContext("2d");
        function colorAt(x, y) {
            const [r, g, b] = context.getImageData(x, y, 1, 1).data;
            return (r << 16) | (g << 8) | b;
        }
        return {
            water: colorAt(180, 123),
            grip: colorAt(270, 161),
            meter: colorAt(149, 43) === 0x60bd82 || colorAt(171, 43) === 0x60bd82,
        };
    });
}

const nordborgMeter = { water: 0x497a80, grip: 0xdd9e77, meter: true };
const nordborgWater = { ...nordborgMeter, meter: false };
const silkeborgMeter = { water: 0x365c65, grip: 0xdd9e77, meter: true };
const silkeborgWater = { ...silkeborgMeter, meter: false };
const ringkobingMeter = { water: 0x426c70, grip: 0xdd9e77, meter: true };
const vejleMeter = { water: 0x315c75, grip: 0xdd9e77, meter: true };

async function assertFloatView(page, scene, signal) {
    assert.deepEqual(await readSceneLayers(page), scene);
    assert.deepEqual(await readSignal(page), signal);
}

for (const [spot, levelId, width, meter, landmarks, ids] of [
    ["Silkeborg", 3, 1280, silkeborgMeter], ["Silkeborg", 4, 390, silkeborgMeter],
    ["Silkeborg", 42, 1280, silkeborgMeter, null, { riverLevel: 42 }],
    ["Ringkøbing", 5, 1280, ringkobingMeter, harbour], ["Ringkøbing", 6, 390, ringkobingMeter, harbour],
    ["Ringkøbing", 52, 1280, ringkobingMeter, harbour, { harbourLevel: 52 }],
    ["Vejle", 7, 1280, vejleMeter, sea], ["Vejle", 8, 390, vejleMeter, sea],
    ["Vejle", 72, 1280, vejleMeter, sea, { seaLevel: 72 }],
]) {
    test(`${spot} direct link ${levelId} keeps its scenery through a cast and fight at ${width}px`, async t => {
        const lanes = playableLanes(ids);
        const game = await openGame(t, "?levelId=" + levelId, true, {
            lanes: route => route.fulfill({ json: lanes }),
        });
        const { page } = game;
        const hooks = await watchHooks(page);
        await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
        const { send, requests } = await interceptCasts(game, levelId, lanes);
        const water = { ...meter, meter: false };
        if (landmarks) await assertSceneDetails(page, landmarks);
        assert.deepEqual(await readSceneLayers(page), meter);
        assert.deepEqual(await needleLocations(page), [true, false, false]);
        await game.calibrate();
        await page.clock.runFor(760);
        assert.deepEqual(await needleLocations(page), [false, false, true]);
        const route = await send(74);
        assert.equal(route.request().postDataJSON().levelId, levelId);
        await game.visible("Saving cast…");
        await assertFloatView(page, water, waiting);
        await route.fulfill({ status: 201, json: { id: 41, levelId, fish: firstFish } });
        await game.receipt("Cast in progress.");
        for (const [elapsed, signal] of [[1600, nibble], [900, waiting], [850, nibble], [1700, bite]]) {
            await page.clock.runFor(elapsed);
            await assertFloatView(page, water, signal);
            if (landmarks) await assertSceneDetails(page, landmarks);
        }
        await game.hook();
        await game.receipt("Fight in progress.");
        await game.visible("Pull right.");
        assert.equal(await game.signal(), "Fishing line on the water");
        assert.deepEqual(await readSceneLayers(page), water);
        if (landmarks) await assertSceneDetails(page, landmarks);
        assert.deepEqual(await hooks(), [{ castId: 41, levelId, fish: firstFish, fightStrength: 1 }]);
        game.expectCatch(41, "caught");
        await page.evaluate(() => window.feedUsb("TILT:R\n".repeat(5)));
        await game.receipt("Fish caught");
        await game.receipt("Catch result saved.");
        await game.click("Cast again");
        await game.receipt("Meter running.");
        assert.deepEqual(await readSceneLayers(page), meter);
        assert.equal(requests.length, 1);
    });
}

test("choosing the harbour from home, recasting and choosing the river saves one throw per spot", async t => {
    const lanes = playableLanes({ harbourLevel: 52, riverLevel: 42 });
    const game = await openGame(t, "", true, {
        spotLink: /Ringkøbing Havn.*Replay level 1/,
        lanes: route => route.fulfill({ json: lanes }),
    });
    const { page } = game;
    const { send, requests } = await interceptCasts(game, 52, lanes);
    assert.equal(page.url(), gameUrl + "?levelId=52");
    assert.deepEqual(await readSceneLayers(page), ringkobingMeter);
    await game.calibrate();
    await saveLevelCast(game, send, { id: 41, levelId: 52, fish: firstFish });
    const harbourWater = { ...ringkobingMeter, meter: false };
    await assertFloatView(page, harbourWater, waiting);
    for (const [elapsed, signal] of [[1600, nibble], [900, waiting], [850, nibble], [1700, bite]]) {
        await page.clock.runFor(elapsed);
        await assertFloatView(page, harbourWater, signal);
    }
    await game.hook();
    await game.receipt("Fight in progress.");
    game.expectCatch(41, "caught");
    await page.evaluate(() => window.feedUsb("TILT:R\n".repeat(5)));
    await game.receipt("Fish caught");
    await game.receipt("Catch result saved.");
    await game.click("Cast again");
    await game.receipt("Meter running.");
    assert.deepEqual(await readSceneLayers(page), ringkobingMeter);

    await page.getByRole("link", { name: "Back to home" }).press("Enter");
    // Let the home page fetch and render fresh progress on the paused browser clock.
    await game.receipt("Gudenåen");
    await page.getByRole("link", { name: /Gudenåen.*Replay level 1/ }).press("Enter");
    await game.receipt("USB disconnected.");
    assert.equal(page.url(), gameUrl + "?levelId=42");
    assert.deepEqual(await readSceneLayers(page), silkeborgMeter);
    await game.visible("Throws received: 0");
    await game.click("Start meter");
    await game.click("Connect USB");
    await game.visible("USB connected.");
    await game.calibrate();
    await saveLevelCast(game, send, { id: 42, levelId: 42, fish: secondFish });
    await assertFloatView(page, silkeborgWater, waiting);
    await game.visible("Throws received: 1");
    assert.deepEqual(requests.map(request => request.postDataJSON().levelId), [52, 42]);
});

test("leaving the harbour during a bite starts a fresh river session and saves the next cast there", async t => {
    const game = await openGame(t, "?levelId=5");
    const { page } = game;
    const { send, requests } = await interceptCasts(game);
    await game.calibrate();
    await saveLevelCast(game, send, { id: 41, levelId: 5, fish: firstFish });
    await page.clock.runFor(5100);
    await assertSceneDetails(page, harbour);
    assert.deepEqual(await readSignal(page), bite);
    await page.evaluate(() => Blazor.navigateTo("/game?levelId=3"));
    await game.receipt("USB disconnected.");
    assert.deepEqual(await readSceneLayers(page), silkeborgMeter);
    assert.deepEqual(await readSignal(page), openWater);
    await game.click("Start meter");
    await game.click("Connect USB");
    await game.visible("USB connected.");
    await game.calibrate();
    await saveLevelCast(game, send, { id: 42, levelId: 3, fish: secondFish });
    await assertFloatView(page, silkeborgWater, waiting);
    assert.deepEqual(requests.map(request => request.postDataJSON().levelId), [5, 3]);
});

test("practice and both Nordborg levels open with the lake; a level change replaces the scene", async t => {
    let lookups = 0;
    const { page, visible, receipt } = await openGame(t, "", false, { lanes: route => {
        lookups++;
        return route.fulfill({ json: playableLanes() });
    } });
    await visible("Meter ready.");
    assert.equal(lookups, 0);
    assert.equal(await page.getByText(/Level progress:/).count(), 0);
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
    for (const [level, scene, label] of [[1, nordborgMeter, "Nordborg Sø · Level 1"],
        [5, ringkobingMeter, "Ringkøbing Havn · Level 1"], [3, silkeborgMeter, "Gudenåen · Level 1"],
        [2, nordborgMeter, "Nordborg Sø · Level 2"], [8, vejleMeter, "Open sea off Vejle · Level 2"]]) {
        // Use the client router so a stale canvas cannot be hidden by a full reload.
        await page.evaluate(id => Blazor.navigateTo("/game?levelId=" + id), level);
        await receipt(label);
        await receipt("Meter ready.");
        assert.deepEqual(await readSceneLayers(page), scene);
    }
});

for (const [id, message] of [[3, "This level is locked."], [2, "This level is locked."], [404, "Level not found."]]) {
    test(`unavailable level link ${id} keeps the canvas and USB controls closed`, async t => {
        const lanes = playableLanes();
        lanes[1].unlocked = false;
        lanes[0].levels[1].unlocked = false;
        const game = await openGame(t, "?levelId=" + id, false, { lanes: route => route.fulfill({ json: lanes }) });
        await game.visible(message);
        assert.equal(await game.page.locator("#game-canvas").count(), 0);
        assert.equal(await game.page.getByRole("button", { name: "Connect USB" }).count(), 0);
        assert.equal(await game.page.getByRole("link", { name: "Back to home" }).getAttribute("href"), "/");
    });
}

test("a failed lane lookup can retry and open the same level", async t => {
    let lookups = 0;
    const game = await openGame(t, "?levelId=4", false, { lanes: route => {
        lookups++;
        if (lookups === 1) return route.abort("connectionreset");
        if (lookups === 2) return route.fulfill({ status: 503 });
        if (lookups === 3) return route.fulfill({ json: [{ number: 2, unlocked: true, levels: null }] });
        return route.fulfill({ json: playableLanes() });
    } });
    for (let attempt = 1; attempt <= 3; attempt++) {
        await game.visible("Unable to load the level.");
        assert.equal(lookups, attempt);
        assert.equal(await game.page.locator("#game-canvas").count(), 0);
        await game.click("Try again");
    }
    await game.receipt("Meter ready.");
    assert.deepEqual(await readSceneLayers(game.page), silkeborgMeter);
    assert.equal(lookups, 4);
});

test("leaving a pending lane lookup keeps the newer level on screen", { timeout: 20000 }, async t => {
    let lookups = 0;
    const first = Promise.withResolvers();
    const game = await openGame(t, "?levelId=3", false, { lanes: route => {
        if (++lookups === 1) first.resolve(route);
        else return route.fulfill({ json: playableLanes() });
    } });
    const pending = await first.promise;
    await game.visible("Loading level…");
    assert.equal(await game.page.locator("#game-canvas").count(), 0);
    assert.equal(await game.page.getByRole("button", { name: "Connect USB" }).count(), 0);
    await game.page.evaluate(() => Blazor.navigateTo("/game?levelId=1"));
    await game.receipt("Meter ready.");
    await pending.fulfill({ json: playableLanes() });
    await game.page.clock.runFor(64);
    await game.visible("Nordborg Sø · Level 1");
    assert.deepEqual(await readSceneLayers(game.page), nordborgMeter);
});

test("a lane lookup 401 returns to the same river level after login", { skip: realDatabase }, async t => {
    let lookups = 0;
    const game = await openGame(t, "?levelId=4", false, { lanes: route =>
        route.fulfill(++lookups === 1 ? { status: 401 } : { json: playableLanes() }) });
    await expectLoginPage(game, "?levelId=4");
    await game.page.route(tokenUrl, route => route.fulfill({ json: { token: "login-token" } }));
    await signInAgain(game, "?levelId=4");
    assert.deepEqual(await readSceneLayers(game.page), silkeborgMeter);
    assert.equal(lookups, 2);
});

// Small regions around the ends and apex allow for a frame either side of the exact angle.
function needleLocations(page) {
    return page.locator("#game-canvas").evaluate(element => {
        const context = element.getContext("2d");
        return [[64, 138], [160, 42], [256, 138]].map(([x, y]) => {
            const { data } = context.getImageData(x - 5, y - 5, 11, 11);
            for (let i = 0; i < data.length; i += 4) {
                if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 255) return true;
            }
            return false;
        });
    });
}

test("the black needle sweeps across the lake and resumes at the paused position", async t => {
    const { page, click, visible } = await openGame(t, "", false);
    await visible("Meter ready.");
    await page.clock.pauseAt(new Date(Date.UTC(2026, 0, 1) + 15000));
    const canvas = page.locator("#game-canvas");
    const snapshot = () => canvas.evaluate(element => element.toDataURL());
    assert.deepEqual(await needleLocations(page), [true, false, false]);
    await click("Start meter");
    await visible("Meter running.");
    await page.clock.runFor(1016);
    assert.deepEqual(await needleLocations(page), [false, true, false]);
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
    await click("Pause meter");
    await visible("Meter paused.");
    const paused = await snapshot();
    await page.clock.runFor(1500);
    assert.ok(await snapshot() === paused, "The paused meter must stay still.");
    await click("Resume meter");
    await visible("Meter running.");
    await page.clock.runFor(16);
    assert.ok(await snapshot() === paused, "The first resumed frame must start from the paused position.");
    await page.clock.runFor(1000);
    assert.deepEqual(await needleLocations(page), [false, false, true]);
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
});

test("invalid level links block casting including empty or repeated IDs", async t => {
    const game = await openGame(t, "?levelId=", false);
    await game.visible("Invalid level link. Open a level with a positive numeric ID.");
    for (const ending of ["0", "-1", "abc", "2147483648", "7&levelId=8"]) {
        await game.page.goto(gameUrl + "?levelId=" + ending);
        await game.visible("Invalid level link. Open a level with a positive numeric ID.");
        assert.equal(await game.page.getByRole("button", { name: "Connect USB" }).count(), 0);
    }
});

test("changing the level on the same game page discards a pending receipt", async t => {
    const game = await openGame(t, "?levelId=1");
    const { page } = game;
    const hooks = await watchHooks(page);
    await game.calibrate();
    const { send, requests } = await interceptCasts(game);
    const old = await send(50);
    await page.evaluate(() => Blazor.navigateTo("/game?levelId=2"));
    await game.receipt("Nordborg Sø · Level 2");
    await game.receipt("USB disconnected.");
    await game.visible("Meter ready.");
    await game.click("Start meter");
    await game.click("Connect USB");
    await game.visible("USB connected.");
    await game.calibrate();
    const next = await send(61);
    assert.equal(next.request().postDataJSON().levelId, 2);
    await old.fulfill({ status: 201, json: { id: 41, levelId: 1, fish: firstFish } });
    await page.clock.runFor(64);
    await game.visible("Saving cast…");
    await next.fulfill({ status: 201, json: { id: 87, levelId: 2, fish: secondFish } });
    await game.receipt("Cast saved.");
    await page.clock.runFor(5020);
    await game.hook();
    await game.receipt("Fight in progress.");
    await page.clock.runFor(64);
    assert.deepEqual(await hooks(), [{ castId: 87, levelId: 2, fish: secondFish, fightStrength: 1 }]);
    assert.equal(requests.length, 2);
});

test("fight inputs leave the game connected for USB hooks and subsequent throws", async t => {
    const { page, feed, visible, receipt } = await openGame(t);
    await page.evaluate(() => window.feedUsb("TILT:L\nHOLD:1\nHOLD:0\nYANK\nHOOK\n"));
    // A practice session can receive fight gestures while the meter is running.
    await feed(72);
    await receipt("Throws received: 1");
    await visible("Last throw strength: 72");
    await visible("USB connected.");
    assert.deepEqual(await page.evaluate(() => window.usbWrites.filter(line => line.startsWith("ERR:"))), []);
});

test("one scored throw waits for 201, then a USB pull in the bite hooks that cast", async t => {
    const game = await openGame(t);
    const { page, feed, visible, hook, leds } = game;
    await visible("Practice mode");
    const hooks = await watchHooks(page);
    const { send, requests } = await interceptCasts(game);
    await feed(72);
    await visible("Cast not scored. Waiting for USB latency.");
    await game.calibrate();
    const expectedUtc = await page.evaluate(() => new Date(performance.timeOrigin + performance.now() - 260).toISOString());
    const route = await send(72);
    await visible("Last cast zone: Green");
    await visible("Saving cast…");
    await assertFloatView(page, nordborgWater, waiting);
    assert.equal(route.request().method(), "POST");
    assert.match(route.request().headers()["content-type"], /application\/json/);
    const body = route.request().postDataJSON();
    assert.match(body.castAt, /Z$/);
    assert.deepEqual({ ...body, castAt: new Date(body.castAt).toISOString() }, { zone: "green", strength: 0.72, castAt: expectedUtc });
    const before = await leds();
    assert.equal(before.at(-1), "LED:OFF");

    await feed(99);
    await page.clock.runFor(6000);
    await hook();
    await visible("Throws received: 3");
    await visible("Last throw strength: 72");
    assert.match(await game.signal(), /pale body/);
    await assertFloatView(page, nordborgWater, waiting);
    await route.fulfill({ status: 201, json: { id: 1 } });
    await game.receipt("Cast saved.");
    await visible("Cast in progress.");
    await page.clock.runFor(1600);
    assert.match(await game.signal(), /Only the red tip/);
    await assertFloatView(page, nordborgWater, nibble);
    await page.clock.runFor(900);
    await assertFloatView(page, nordborgWater, waiting);
    await page.clock.runFor(850);
    assert.match(await game.signal(), /Only the red tip/);
    await assertFloatView(page, nordborgWater, nibble);
    await page.clock.runFor(1700);
    assert.match(await game.signal(), /Two rings/);
    await assertFloatView(page, nordborgWater, bite);
    await hook();
    await visible("Fish hooked");
    await feed(0);
    await hook();
    await page.clock.runFor(1000);
    await visible("Throws received: 4");
    await visible("Fish hooked");
    assert.equal(await game.signal(), "Open water");
    await assertFloatView(page, nordborgWater, openWater);
    assert.deepEqual(await hooks(), [null]);
    assert.deepEqual(await leds(), before);
    assert.deepEqual(await game.feedback(), before);
    assert.equal(requests.length, 1);
    await game.click("Cast again");
    await visible("Meter running.");
    assert.equal((await leds()).at(-1), "LED:RED");
    assert.deepEqual(await readSceneLayers(page), nordborgMeter);
});

test("a stalled writer drops waiting zone colors and the meter restarts after either loss", async t => {
    const game = await openGame(t);
    const { page, visible, leds } = game;
    await page.setViewportSize({ width: 390, height: 844 });
    const { send, requests } = await interceptCasts(game);
    await game.calibrate();
    // Hold a write that has already reached the port, then cross into another zone behind it.
    await page.evaluate(() => { window.stallLed = true; });
    await page.clock.runFor(870);
    const sentBeforeThrow = await leds();
    assert.equal(sentBeforeThrow.at(-1), "LED:RED");
    await page.clock.runFor(550);
    const first = await send(60);
    await visible("Saving cast…");
    await page.evaluate(() => window.releaseLed());
    await page.clock.runFor(32);
    const off = [...sentBeforeThrow, "LED:OFF"];
    assert.deepEqual(await leds(), off);
    await first.fulfill({ status: 201, json: {} });
    await game.receipt("Cast saved.");
    await page.clock.runFor(1600);
    assert.deepEqual(await leds(), off);
    await game.hook();
    await visible("Fish scared away");
    await visible("Meter running.");
    assert.equal((await leds()).at(-1), "LED:RED");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    // A new cast cannot score against the previous sweep's history.
    await game.feed(12);
    await game.receipt("Cast not scored. No meter history for this throw.");
    await page.clock.runFor(310);
    const next = await send(80);
    assert.equal(next.request().postDataJSON().zone, "red");
    await next.fulfill({ status: 201, json: {} });
    await game.receipt("Cast saved.");
    await page.clock.runFor(6450);
    await visible("Fish escaped");
    await visible("Meter running.");
    await game.hook();
    assert.equal((await leds()).at(-1), "LED:RED");
    await page.clock.runFor(310);
    const third = await send(20);
    await third.fulfill({ status: 400, json: {} });
    await game.receipt("Cast rejected by the server.");
    assert.equal(requests.length, 3);
});

test("rejected, unexpected and lost replies each rearm the meter without replaying the POST", async t => {
    const game = await openGame(t);
    const { page, visible } = game;
    const { send, requests } = await interceptCasts(game);
    await game.calibrate();
    for (const [raw, status, message] of [
        [0, 400, "Cast rejected by the server."],
        [100, 200, "Cast save could not be confirmed."],
        [30, null, "Cast save could not be confirmed."],
    ]) {
        const route = await send(raw);
        await visible("Saving cast…");
        assert.equal(route.request().postDataJSON().strength, raw / 100);
        if (status) await route.fulfill({ status, json: {} });
        else await route.abort("failed");
        await game.receipt(message);
        await visible("Meter running.");
        assert.deepEqual(await readSceneLayers(page), nordborgMeter);
        assert.equal((await game.leds()).at(-1), "LED:RED");
        await page.clock.runFor(320);
    }
    await game.click("Pause meter");
    await game.feed(31);
    await visible("Cast not scored. No meter history for this throw.");
    await visible("Throws received: 4");
    assert.equal(requests.length, 3);
});

test("a 401 sends the player to login and back to the same level afterwards", { skip: realDatabase }, async t => {
    const game = await openGame(t, "?levelId=7");
    const { send } = await interceptCasts(game);
    await game.calibrate();
    const route = await send(55);
    await route.fulfill({ status: 401, json: {} });
    await expectLoginPage(game, "?levelId=7");

    await signInAgain(game, "?levelId=7");
});

test("a 503 from the login check keeps the player on the level until the check works", { skip: realDatabase }, async t => {
    const game = await openGame(t, "?levelId=7", false, { failedMeChecks: 1 });
    const { page } = game;
    await page.getByRole("heading", { name: "Couldn't check your login", exact: true }).waitFor();
    assert.equal(page.url(), gameUrl + "?levelId=7");

    await game.click("Try again");
    await game.visible("USB disconnected.");
    assert.equal(page.url(), gameUrl + "?levelId=7");
});

test("late receipts cannot start the float after unplugging, reconnecting or leaving the page", async t => {
    const game = await openGame(t, "?levelId=7");
    const { page, visible, click } = game;
    const { send, requests } = await interceptCasts(game);
    await game.calibrate();
    const oldSession = await send(50);
    await page.evaluate(() => window.unplugUsb());
    await visible("USB disconnected.");
    await visible("Cast ended when USB disconnected.");
    await click("Connect USB");
    await visible("Throws received: 0");
    await game.calibrate();
    const onPreviousPage = await send(80);
    await oldSession.fulfill({ status: 201, json: { id: 2, levelId: 7, fish: firstFish } });
    await page.clock.runFor(64);
    await visible("Saving cast…");
    await visible("Last throw strength: 80");
    await page.getByRole("link", { name: "Back to home" }).press("Enter");
    await page.getByRole("link", { name: /^Practice\b/ }).press("Enter");
    await visible("USB disconnected.");
    await onPreviousPage.fulfill({ status: 201, json: { id: 3, levelId: 7, fish: secondFish } });
    await page.clock.runFor(32);
    await visible("Throws received: 0");
    await visible("Meter ready.");
    await visible("Practice mode");
    assert.equal(await page.getByText("Cast saved.", { exact: true }).count(), 0);
    assert.equal(requests.length, 2);
});

test("leaving during the bite releases the cast and the next visit starts with a still meter", async t => {
    const game = await openGame(t);
    const { page, visible } = game;
    await game.calibrate();
    const { send, requests } = await interceptCasts(game);
    const cast = await send(75);
    await cast.fulfill({ status: 201, json: {} });
    await game.receipt("Cast saved.");
    await page.clock.runFor(5020);
    assert.match(await game.signal(), /Two rings/);
    await page.getByRole("link", { name: "Back to home" }).press("Enter");
    await page.getByRole("link", { name: /^Practice\b/ }).press("Enter");
    await visible("USB disconnected.");
    await page.clock.runFor(6000);
    await visible("Meter ready.");
    await visible("Throws received: 0");
    assert.equal(await game.signal(), "Casting meter");
    assert.equal(await page.getByText("Fish escaped", { exact: true }).count(), 0);
    assert.equal(requests.length, 1);
});

test("a hidden receipt and hidden pulls wait for visible time, while the firmware deadline stays fixed", async t => {
    const game = await openGame(t);
    const { page, visible, setHidden } = game;
    const { send } = await interceptCasts(game);
    await game.calibrate();
    await page.evaluate(() => { window.echoPings = true; });
    const first = await send(70);
    await setHidden(true);
    await first.fulfill({ status: 201, json: {} });
    await game.receipt("Cast saved.");
    await page.clock.runFor(6000);
    await setHidden(false);
    assert.match(await game.signal(), /pale body/);
    await page.clock.runFor(1600);
    await setHidden(true);
    await game.hook();
    await page.clock.runFor(3000);
    await setHidden(false);
    assert.match(await game.signal(), /Only the red tip/);
    await game.hook();
    await visible("Fish scared away");

    await page.clock.runFor(310);
    const second = await send(80);
    await page.clock.runFor(3200);
    await second.fulfill({ status: 201, json: {} });
    await game.receipt("Cast saved.");
    await setHidden(true);
    // The save and time spent hidden together leave too little time for the complete cadence.
    for (let i = 0; i < 13; i++) await page.clock.fastForward(4000);
    await setHidden(false);
    await visible("Controller motion window expired. Cast again.");
    await visible("Meter running.");
    await visible("USB connected.");
    assert.equal((await game.leds()).at(-1), "LED:RED");
});

test("losing the USB heartbeat discards a float paused in another tab", async t => {
    const game = await openGame(t);
    await game.calibrate();
    const { send } = await interceptCasts(game);
    const cast = await send(40);
    await cast.fulfill({ status: 201, json: {} });
    await game.receipt("Cast saved.");
    await game.setHidden(true);
    await game.page.clock.fastForward(16000);
    await game.visible("USB connection lost. No reply for 15 seconds.");
    await game.setHidden(false);
    await game.visible("Cast ended when USB disconnected.");
    assert.equal(await game.signal(), "Casting meter");
});

test("a timed-out POST stays unconfirmed and is not sent a second time", async t => {
    const game = await openGame(t);
    const { send, requests } = await interceptCasts(game);
    await game.calibrate();
    await send(90);
    await game.visible("Saving cast…");
    await game.page.clock.runFor(10010);
    await game.receipt("Cast save could not be confirmed.");
    await game.visible("USB connected.");
    await game.visible("Meter running.");
    assert.equal(requests.length, 1);
});

test("a failed token request rearms the meter without posting a cast", async t => {
    const game = await openGame(t);
    const { requests } = await interceptCasts(game);
    await game.page.route(tokenUrl, route => route.fulfill({ status: 503 }));
    await game.calibrate();
    await game.feed(72);
    await game.receipt("Cast was not sent.");
    await game.visible("Meter running.");
    assert.equal(requests.length, 0);
});

test("a token arriving after USB disconnect cannot send the abandoned cast", async t => {
    const game = await openGame(t);
    const { requests } = await interceptCasts(game);
    const pending = Promise.withResolvers();
    await game.page.route(tokenUrl, route => pending.resolve(route));
    await game.calibrate();
    await game.feed(72);
    const route = await pending.promise;
    await game.page.evaluate(() => window.unplugUsb());
    await game.visible("USB disconnected.");
    const delivered = game.page.waitForResponse(tokenUrl);
    await route.fulfill({ json: { token: "obsolete" } });
    await (await delivered).finished();
    await game.page.clock.runFor(100);
    assert.equal(requests.length, 0);
});

// Logging out through the API leaves the game open, so its next cast is anonymous, like an expired cookie
async function logoutTestPlayer(page) {
    const api = page.context().request;
    const { token } = await (await api.get(tokenUrl)).json();
    const response = await api.post(new URL("/api/account/logout", gameUrl).href, { headers: { "X-XSRF-TOKEN": token } });
    assert.equal(response.status(), 204);
}

// Registration signs a unique local player in. The browser and APIRequestContext share cookies.
async function registerTestPlayer(page, credentials = { userName: "cast" + randomUUID().slice(0, 8), password: randomUUID() }) {
    const api = page.context().request;
    const tokenResponse = await api.get(tokenUrl);
    assert.equal(tokenResponse.status(), 200);
    const { token } = await tokenResponse.json();
    const response = await api.post(new URL("/api/account/register", gameUrl).href, {
        headers: { "X-XSRF-TOKEN": token },
        data: credentials,
    });
    assert.equal(response.status(), 201);
    return token;
}

test("the real API saves the wind zone seen before a delayed level throw", { skip: !realDatabase }, async t => {
    const game = await openGame(t, "?levelId=1", false, {
        lanes: null, weather: route => route.fulfill({ json: nordborgWind(0.5) }),
    });
    const { page } = game;
    await game.visible("Nordborg · Day");
    await game.visible("Meter ready.");
    await game.connectMeter(new Date(Date.UTC(2026, 0, 1) + 15000));
    const canvas = page.locator("#game-canvas");
    await game.calibrate(2840); // Near 59% on the return sweep: calm green, strong-wind yellow.
    assert.equal(await needleBand(canvas), "yellow");
    assert.equal((await game.leds()).at(-1), "LED:YELLOW");
    const triggerMs = await page.evaluate(() => performance.timeOrigin + performance.now());
    await page.clock.runFor(260);
    assert.equal(await needleBand(canvas), "green");
    assert.equal((await game.leds()).at(-1), "LED:GREEN");
    const reply = page.waitForResponse(castUrl);
    await game.feed(72);
    await game.receipt("Cast saved.");
    const response = await reply;
    const sent = response.request().postDataJSON(), saved = await response.json();
    assert.equal(response.status(), 201);
    assert.deepEqual([sent.zone, sent.levelId, sent.strength, Date.parse(sent.castAt)], ["yellow", 1, 0.72, triggerMs]);
    assert.deepEqual([saved.zone, saved.levelId, saved.strength, Date.parse(saved.castAt)], ["yellow", 1, 0.72, triggerMs]);
    assert.ok(saved.id > 0);
    t.diagnostic(`Strong wind cast ${saved.id}, level ${saved.levelId}: trigger LED:YELLOW, arrival LED:GREEN, saved ${saved.zone}.`);
});

test("the real API weather response agrees with the opened Nordborg level", { skip: !realDatabase }, async t => {
    const browser = await chromium.launch({ channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    await registerTestPlayer(page);
    await page.goto(new URL("/", gameUrl).href);
    const responsePromise = page.waitForResponse(new URL("/api/lanes/1/weather", gameUrl).href);
    await page.getByRole("link", { name: "Nordborg Sø, Play level 1" }).click();
    const response = await responsePromise;
    await page.getByText("Meter ready.", { exact: true }).waitFor();
    const weather = page.getByRole("status", { name: "Weather" });
    if (response.status() === 503) {
        await page.getByText("Nordborg · Weather unavailable", { exact: true }).waitFor();
        await page.getByRole("button", { name: "Retry weather" }).waitFor();
        assert.deepEqual(await readSceneLayers(page), nordborgMeter);
        t.diagnostic("Nordborg weather returned HTTP 503; the meter stayed ready.");
        return;
    }
    assert.equal(response.status(), 200);
    const reading = await response.json();
    assert.equal(reading.laneId, 1);
    assert.equal(reading.city, "Nordborg");
    const label = reading.city + " · " + (reading.isDay ? "Day" : "Night");
    await weather.getByText(label, { exact: true }).waitFor();
    await checkSceneWeather(page.locator("#game-canvas"), reading);
    assert.equal(await weather.getByText(/Last known weather/).count(), reading.stale ? 1 : 0);
    t.diagnostic(`HTTP 200, ${label}, stale=${reading.stale}, observedAt=${reading.observedAt}`);
});

test("the API rejects an anonymous cast and the page sends the player to login", {
    skip: !realDatabase,
}, async t => {
    const game = await openGame(t);
    await logoutTestPlayer(game.page);
    await game.calibrate();
    const unauthorized = game.page.waitForResponse(castUrl);
    await game.feed(72);
    // Waiting for the login page also runs the paused clock, which the cast's reply needs
    await expectLoginPage(game, "");
    assert.equal((await unauthorized).status(), 401);
});

test("the API rejects a signed-in cast carrying the pre-login token", {
    skip: !realDatabase,
}, async t => {
    const game = await openGame(t);
    await game.calibrate();
    const { anonymousToken } = game;
    await game.page.route(tokenUrl, route => route.fulfill({ json: { token: anonymousToken } }));
    await game.page.clock.runFor(320);
    const rejected = game.page.waitForResponse(castUrl);
    await game.feed(72);
    await game.receipt("Cast rejected by the server.");
    const response = await rejected;
    assert.equal(response.status(), 400);
    assert.equal((await response.json()).title, "Invalid antiforgery token");
});

test("one simulated throw through the real API receives a database receipt", {
    skip: process.env.BYTEBAIT_TEST_CAST_DATABASE !== "1",
}, async t => {
    const game = await openGame(t);
    const requests = [];
    game.page.on("request", r => { if (r.url() === castUrl) requests.push(r); });
    await game.calibrate();
    const reply = game.page.waitForResponse(castUrl);
    await game.feed(72);
    await game.receipt("Cast saved.");
    const response = await reply;
    assert.equal(response.status(), 201);
    await game.visible("Throws received: 1");
    assert.equal(requests.length, 1);
    const sent = requests[0].postDataJSON();
    const saved = await response.json();
    assert.ok(Number.isInteger(saved.id) && saved.id > 0);
    assert.equal(saved.zone, "green");
    assert.equal(saved.strength, 0.72);
    assert.equal(Date.parse(saved.castAt), Date.parse(sent.castAt));
    t.diagnostic("PostgreSQL cast receipt " + JSON.stringify(saved));
});

test("the fish from the real level endpoint reaches the fight unchanged", {
    skip: process.env.BYTEBAIT_TEST_CAST_DATABASE !== "1" || !process.env.BYTEBAIT_TEST_LEVEL_ID,
}, async t => {
    const levelId = Number(process.env.BYTEBAIT_TEST_LEVEL_ID);
    assert.ok(Number.isInteger(levelId) && levelId > 0);
    const game = await openGame(t, "?levelId=" + levelId, true, { lanes: null });
    const { page } = game;
    const hooks = await watchHooks(page);
    const apiCalls = [];
    page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) apiCalls.push(request.url()); });
    await game.calibrate();
    // Keep the simulated rod connected while the real server prepares the fish.
    await page.evaluate(() => { window.echoPings = true; });
    const reply = page.waitForResponse(castUrl);
    await game.feed(72);
    await game.receipt("Cast in progress.");
    const response = await reply;
    assert.equal(response.status(), 201);
    const saved = await response.json();
    assert.equal(saved.levelId, levelId);
    assert.ok(saved.id > 0 && saved.fish?.speciesId > 0);
    await advanceToLevelBite(game, saved.weatherEffects);
    await game.hook();
    await game.receipt("Fight in progress.");
    await game.hook();
    await page.clock.runFor(100);
    assert.deepEqual(await hooks(), [
        { castId: saved.id, levelId, fish: saved.fish, fightStrength: saved.gear.fightStrength },
    ]);
    assert.deepEqual(apiCalls, [tokenUrl, castUrl]);
    t.diagnostic("Verified PostgreSQL level cast " + JSON.stringify(saved));
});

test("the real API saves one level-one win and loss for the same player", { skip: !realDatabase }, async t => {
    const game = await openGame(t, "?levelId=1", true, { lanes: null });
    await playAndCheckRealResults(t, game, 1);
});

// Prepare earlier catches through the same authenticated API as the game.
async function prepareCaughtFish(api, level, target) {
    const { token } = await (await api.get(tokenUrl)).json();
    const headers = { "X-XSRF-TOKEN": token };
    for (let count = level.caughtFish + 1; count <= target; count++) {
        const cast = await api.post(castUrl, { headers,
            data: { zone: "green", strength: 0.72, castAt: new Date().toISOString(), levelId: level.id } });
        assert.equal(cast.status(), 201);
        const saved = await api.post(catchUrl, { headers, data: { castId: (await cast.json()).id, result: "caught" } });
        assert.equal(saved.status(), 201);
        assert.equal((await saved.json()).progress.caughtFish, count);
    }
}

async function readLevels(response) {
    assert.equal(response.status(), 200);
    const lanes = await response.json();
    return lanes.flatMap(lane => lane.levels.map(level => ({
        ...level, spot: lane.name, laneNumber: lane.number, laneUnlocked: lane.unlocked
    })));
}

// All earlier levels are full, the active one has the given count and all later ones are locked.
function checkProgress(levels, completed, activeCount = 0) {
    assert.deepEqual(levels.map(level => level.requiredFish), [5, 5, 7, 8, 10, 10, 12, 13]);
    for (const [i, level] of levels.entries()) {
        assert.equal(level.laneNumber, 1 + Math.floor(i / 2));
        assert.equal(level.number, 1 + i % 2);
        assert.equal(level.laneUnlocked, level.laneNumber <= 1 + Math.floor(completed / 2));
        assert.equal(level.unlocked, i <= completed);
        assert.equal(level.completed, i < completed);
        const count = i < completed ? level.requiredFish : i === completed ? activeCount : 0;
        assert.equal(level.caughtFish, count, `${level.spot} level ${level.number}`);
    }
}

async function checkPicker(page, levels) {
    for (const level of levels) {
        const card = page.locator(".spot-card").filter({ has: page.getByRole("heading", { name: level.spot, exact: true }) });
        const row = card.locator(".spot-level").nth(level.number - 1);
        await row.getByText(`${level.caughtFish}/${level.requiredFish} fish caught`, { exact: true }).waitFor();
        if (level.unlocked) {
            const action = level.completed ? "Replay" : "Play";
            const link = row.getByRole("link", { name: `${level.spot}, ${action} level ${level.number}`, exact: true });
            assert.equal(await link.getAttribute("href"), `/game?levelId=${level.id}`);
        } else {
            await row.getByText("Locked", { exact: true }).waitFor();
            assert.equal(await row.getByRole("link").count(), 0);
        }
    }
}

async function checkAfterLogin(page, credentials, expected) {
    await page.getByRole("heading", { name: "Choose a fishing spot" }).waitFor();
    const reloadReply = page.waitForResponse(lanesUrl);
    await page.reload();
    assert.deepEqual(await readLevels(await reloadReply), expected);
    await checkPicker(page, expected);
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Username").fill(credentials.userName);
    await page.getByLabel("Password").fill(credentials.password);
    const lanesReply = page.waitForResponse(lanesUrl);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    assert.deepEqual(await readLevels(await lanesReply), expected);
    await page.getByRole("navigation", { name: "Account" }).getByText(credentials.userName, { exact: true }).waitFor();
    await checkPicker(page, expected);
}

async function followLink(page, name) {
    await tabTo(page, page.getByRole("link", { name, exact: true }));
    await page.keyboard.press("Enter");
}

test("the real API saves all eight levels through the hub across logins for only the player who caught them", { skip: !realDatabase }, async t => {
    const credentials = { userName: "run" + randomUUID().slice(0, 8), password: randomUUID() };
    const game = await openGame(t, "", false, { lanes: null, spotLink: /Nordborg.*Play level 1/, credentials });
    const { page } = game;
    const api = page.context().request;
    const initial = await readLevels(await api.get(lanesUrl));
    checkProgress(initial, 0);

    const other = await page.context().browser().newPage({ ignoreHTTPSErrors: true });
    await registerTestPlayer(other);
    await other.goto(new URL("/", gameUrl).href);
    assert.deepEqual(await readLevels(await other.context().request.get(lanesUrl)), initial);
    await checkPicker(other, initial);

    const player = await (await api.get(meUrl)).json();
    const controlPlayer = await (await other.context().request.get(meUrl)).json();
    assert.notEqual(player.id, controlPlayer.id);
    t.diagnostic(`Progression player ${player.id}; control player ${controlPlayer.id}`);
    const shorelines = await Promise.all((await other.locator(".spot-card canvas").all()).map(shoreline));
    for (const [i, level] of initial.entries()) {
        const next = initial[i + 1];
        const target = level.requiredFish;
        await game.visible(`${level.spot} · Level ${level.number}`);
        await game.visible(`Level progress: 0 / ${target}`);
        await game.visible("Meter ready.");
        assert.equal(page.url(), gameUrl + "?levelId=" + level.id);
        assert.ok((await readSceneLayers(page)).meter);
        await checkShoreline(page.locator("#game-canvas"), shorelines[level.laneNumber - 1]);

        // Re-enter after API preparation so the game starts the fight one fish short of the target.
        await prepareCaughtFish(api, level, target - 1);
        const entered = page.waitForResponse(lanesUrl);
        await page.reload();
        checkProgress(await readLevels(await entered), i, target - 1);
        await game.visible(`Level progress: ${target - 1} / ${target}`);
        const now = await page.evaluate(() => Date.now());
        await game.connectMeter(new Date(now + 1000));
        await game.calibrate();
        await page.evaluate(() => { window.echoPings = true; });

        const castReply = page.waitForResponse(castUrl);
        await game.feed(72);
        await game.receipt("Cast in progress.");
        const castResponse = await castReply;
        assert.equal(castResponse.status(), 201);
        const cast = await castResponse.json();
        assert.equal(cast.levelId, level.id);
        game.expectCatch(cast.id, "caught");
        const catchReply = page.waitForResponse(catchUrl);
        const lanesReply = page.waitForResponse(lanesUrl);
        await finishLevelFight(game, "caught", cast.gear.fightStrength, cast.weatherEffects);
        await game.receipt(next ? `${next.spot} · Level ${next.number} unlocked.` : "All fishing spots completed.");
        const response = await catchReply;
        assert.equal(response.status(), 201);
        const saved = await response.json();
        assert.equal(saved.castId, cast.id);
        assert.equal(saved.result, "caught");
        assert.equal(saved.progress.levelId, level.id);
        assert.equal(saved.progress.completed, true);
        assert.equal(saved.progress.requiredFish, target);
        assert.equal(saved.progress.caughtFish, target);
        await game.visible(`Level progress: ${target} / ${target}`);
        const after = await readLevels(await lanesReply);
        checkProgress(after, i + 1);
        t.diagnostic(`${level.spot} ${level.number}: levelId=${level.id} castId=${cast.id} catchId=${saved.id} ${target - 1}/${target} -> ${target}/${target}`);

        await page.clock.resume();
        if (next) {
            await followLink(page, "Continue to hub");
            await page.getByRole("heading", { name: "Hub: the fish market" }).waitFor();
            await followLink(page, "Back to the start page");
            if (i === 1) await checkAfterLogin(page, credentials, after);
            await followLink(page, `${next.spot}, Play level ${next.number}`);
        } else {
            await followLink(page, "Choose a fishing spot");
            await checkAfterLogin(page, credentials, after);
        }
    }

    await other.reload();
    assert.deepEqual(await readLevels(await other.context().request.get(lanesUrl)), initial);
    await checkPicker(other, initial);
});

test("the real API saves both Nordborg level-two results across reload", { skip: !realDatabase }, async t => {
    let first, second;
    async function preparePlayer(api) {
        const lanes = await (await api.get(lanesUrl)).json();
        [first, second] = lanes.find(lane => lane.number === 1).levels;
        assert.equal(second.unlocked, false);
        await prepareCaughtFish(api, first, first.requiredFish);
    }
    const game = await openGame(t, "", true, { lanes: null, spotLink: /Nordborg.*Play level 2/, preparePlayer });
    assert.equal(game.page.url(), gameUrl + "?levelId=" + second.id);
    await playAndCheckRealResults(t, game, second.id);

    await game.page.getByRole("link", { name: "Back to home" }).press("Enter");
    await game.receipt("Nordborg Sø");
    // Let Blazor's startup timers run normally when the authenticated home page reloads.
    await game.page.clock.resume();
    const lanesReply = game.page.waitForResponse(lanesUrl);
    await game.page.reload();
    const response = await lanesReply;
    assert.equal(response.status(), 200);
    const nordborg = (await response.json()).find(lane => lane.number === 1);
    assert.deepEqual(nordborg.levels.map(level => [level.id, level.caughtFish]),
        [[first.id, first.requiredFish], [second.id, 1]]);
    const card = game.page.locator(".spot-card").filter({ hasText: "Nordborg Sø" });
    await card.getByText(`${first.requiredFish}/${first.requiredFish} fish caught`, { exact: true }).waitFor();
    await card.getByText(`1/${second.requiredFish} fish caught`, { exact: true }).waitFor();
});

async function playAndCheckRealResults(t, game, levelId) {
    const { page } = game;
    const api = page.context().request;
    const { token } = await (await api.get(tokenUrl)).json();
    const start = await api.post(new URL(`/api/levels/${levelId}/start`, gameUrl).href, { headers: { "X-XSRF-TOKEN": token } });
    assert.equal(start.status(), 200);
    const baseline = await start.json();
    assert.equal(baseline.caughtFish, 0);
    assert.equal(baseline.levelId, levelId);
    await game.calibrate();
    await page.evaluate(() => { window.echoPings = true; });
    const castIds = [];
    const catchResponses = [];
    page.on("response", response => {
        if (response.url() === catchUrl) catchResponses.push(response);
    });
    for (const result of ["caught", "lost"]) {
        const castReply = page.waitForResponse(castUrl);
        await game.feed(72);
        // Cast again keeps the old save message. Wait until this cast's float has started.
        await game.receipt("Cast in progress.");
        const castResponse = await castReply;
        assert.equal(castResponse.status(), 201);
        const cast = await castResponse.json();
        assert.ok(cast.id > 0 && cast.levelId === levelId && cast.fish?.speciesId > 0);
        castIds.push(cast.id);
        game.expectCatch(cast.id, result);
        const fightStrength = cast.gear?.fightStrength;
        const pulls = await finishLevelFight(game, result, fightStrength, cast.weatherEffects);
        // Advance the paused browser clock through the token fetch, POST and Blazor render.
        await game.receipt("Catch result saved.");
        assert.equal(catchResponses.length, castIds.length);
        const response = catchResponses.at(-1);
        assert.equal(response.status(), 201);
        const saved = await response.json();
        assert.ok(Number.isInteger(saved.id) && saved.id > 0);
        assert.equal(saved.castId, cast.id);
        assert.equal(saved.result, result);
        assert.deepEqual(saved.progress, { ...baseline, caughtFish: 1, completed: 1 >= baseline.requiredFish });
        await game.visible(`Level progress: 1 / ${baseline.requiredFish}`);
        t.diagnostic(`Level ID ${levelId} cast ${cast.id}: ${result}, strength ${fightStrength}, ${pulls} pulls, catch ${saved.id}, progress ${saved.progress.caughtFish} / ${saved.progress.requiredFish}`);
        if (result === "caught") {
            await game.click("Cast again");
            await game.visible("Meter running.");
            await page.clock.runFor(320);
        }
    }
    assert.notEqual(castIds[0], castIds[1]);
}
