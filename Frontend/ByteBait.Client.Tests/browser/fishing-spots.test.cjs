// Exercise the home page and game in Chrome with controlled account, progression and weather responses.
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { chromium } = require("playwright-core");
const { tabTo } = require("./keyboard.cjs");
const { skyBrightness, checkSceneWeather, shoreline, checkShoreline, checkClearLandscape, captureWeather } = require("./weather-pixels.cjs");

const home = `http://localhost:${process.env.BYTEBAIT_TEST_PORT ?? 5173}/`;
const player = { id: "c99bd18c-6e24-441b-a18e-d98fe21f23cb", userName: "angler", roles: [], money: 0 };
const spots = [
    { name: "Nordborg Sø", city: "Nordborg", ids: [1, 42], targets: [5, 5], water: [73, 122, 128] },
    { name: "Gudenåen", city: "Silkeborg", ids: [3, 4], targets: [7, 8], water: [54, 92, 101] },
    { name: "Ringkøbing Havn", city: "Ringkøbing", ids: [5, 6], targets: [10, 10], water: [66, 108, 112] },
    { name: "Open sea off Vejle", city: "Vejle", ids: [7, 72], targets: [12, 13], water: [49, 92, 117] },
];
let browser;
before(async () => { browser = await chromium.launch({ channel: "chrome" }); });
after(async () => { await browser?.close(); });

function lanes(experienced) {
    return spots.map(({ name, city, ids, targets }, i) => {
        const unlocked = experienced || i === 0;
        return {
            id: i + 1, number: i + 1, name, city, unlocked,
            levels: ids.map((id, j) => {
                const completed = experienced && (i < 3 || j === 0);
                return {
                    number: j + 1, id, unlocked: experienced || (i === 0 && j === 0), completed,
                    requiredFish: targets[j], caughtFish: completed ? targets[j] : 0,
                };
            }),
        };
    });
}

function observation(laneId, city, changes = {}) {
    return {
        laneId, city, temperature: 7, windSpeed: 3, windGusts: 4, precipitation: 0, weatherCode: 0,
        isDay: true, observedAt: "2026-12-08T10:00:00Z", stale: false,
        effects: { windy: false, rain: false, storm: false, greenZoneScale: 1,
            biteWaitScale: 1, biteWindowScale: 1, fightStrength: 1 },
        ...changes,
    };
}

async function openHome(t, { signedIn = true, width = 1280, handleLanes, handleMe, handleWeather } = {}) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 720 } });
    t.after(() => page.close());
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", msg => {
        if (msg.type() === "error" && msg.text().includes("Unhandled exception")) errors.push(msg.text());
    });
    t.after(() => assert.deepEqual(errors, []));
    page.setDefaultTimeout(7000);
    await page.addInitScript(() => localStorage.setItem("bytebait_cookie_notice", "1"));
    await page.route("**/api/account/me", handleMe ?? (route => route.fulfill(signedIn ? { json: player } : { status: 401 })));
    await page.route("**/api/account/opla-token", route => route.fulfill({ json: { hasToken: false, connected: false } }));
    await page.route("**/api/account/antiforgery", route => route.fulfill({ json: { token: "test-token" } }));
    await page.route("**/api/account/login", route => {
        signedIn = true;
        return route.fulfill({ json: player });
    });
    await page.route("**/api/account/logout", route => {
        signedIn = false;
        return route.fulfill({ status: 204 });
    });
    await page.route("**/api/lanes", handleLanes ?? (route => route.fulfill({ json: lanes(false) })));
    await page.route("**/api/lanes/*/weather", handleWeather ?? (route => {
        const id = Number(new URL(route.request().url()).pathname.split("/")[3]);
        const spot = spots[id - 1];
        return route.fulfill(spot ? { json: observation(id, spot.city) } : { status: 404 });
    }));
    await page.goto(home);
    return page;
}

const picker = page => page.getByRole("region", { name: "Choose a fishing spot" });
const guestLink = page => page.getByRole("link", { name: "Sign in to choose a fishing spot" });
const practice = page => page.getByRole("link", { name: /^Practice\b/ });

async function signInFromHome(page) {
    await guestLink(page).click();
    await page.getByLabel("Username").fill(player.userName);
    await page.getByLabel("Password").fill("test-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await picker(page).getByRole("link").first().waitFor();
    assert.equal(page.url(), home);
}

// Sample the same bit of open water on the preview and behind the real meter.
async function checkWater(canvas, rgb) {
    await canvas.page().waitForFunction(({ element, rgb }) => {
        const pixel = element.getContext("2d").getImageData(180, 123, 1, 1).data;
        return rgb.every((value, i) => pixel[i] === value) && pixel[3] === 255;
    }, { element: await canvas.elementHandle(), rgb }, { timeout: 5000 });
}

test("a late Silkeborg night darkens the scene during the same meter run", async t => {
    const pending = Promise.withResolvers();
    let lookups = 0;
    const page = await openHome(t, {
        handleLanes: route => route.fulfill({ json: lanes(true) }),
        handleWeather: route => { lookups++; pending.resolve(route); },
    });
    await picker(page).getByRole("link", { name: "Gudenåen, Replay level 1" }).click();
    await page.getByRole("button", { name: "Start meter" }).click();
    await page.getByText("Meter running.", { exact: true }).waitFor();
    const canvas = page.locator("#game-canvas");
    const daylight = await skyBrightness(canvas);
    const night = observation(2, "Silkeborg", { isDay: false });
    await (await pending.promise).fulfill({ json: night });
    await page.getByText("Silkeborg · Night", { exact: true }).waitFor();
    await checkSceneWeather(canvas, night);
    assert.ok(await skyBrightness(canvas) < daylight * 0.55, "the visible sky darkens after the night observation");
    assert.ok(await page.getByText("Meter running.", { exact: true }).isVisible());
    assert.equal(lookups, 1);
});

test("opening a Gudenåen level requests Silkeborg weather by lane ID", async t => {
    const progress = lanes(true);
    const silkeborg = progress.find(lane => lane.city === "Silkeborg");
    silkeborg.levels[0].id = 43;
    const page = await openHome(t, { handleLanes: route => route.fulfill({ json: progress }) });

    const expected = "GET /api/lanes/2/weather";
    const observed = [];
    await page.route(url => url.pathname.startsWith("/api/") && url.pathname.endsWith("/weather"), route => {
        const request = route.request();
        const lookup = request.method() + " " + new URL(request.url()).pathname;
        observed.push(lookup);
        if (lookup !== expected) return route.fulfill({ status: 404 });
        return route.fulfill({ json: observation(2, "Silkeborg") });
    });

    await picker(page).getByRole("link", { name: "Gudenåen, Replay level 1", exact: true }).click();
    await page.getByRole("heading", { name: "Gudenåen · Level 1", exact: true }).waitFor();
    await page.getByText("Meter ready.", { exact: true }).waitFor();
    assert.equal(page.url(), home + "game?levelId=43");
    await page.getByText("Silkeborg · Day", { exact: true }).waitFor();
    assert.deepEqual(observed, [expected]);
});

test("both levels of each spot use their parent lane ID and show the reported day or night", async t => {
    const progress = lanes(true);
    // Keep scene number, level ID and weather ID distinct, even for the first spot.
    for (const lane of progress) lane.id += 20;
    const requests = [];
    const page = await openHome(t, {
        handleLanes: route => route.fulfill({ json: progress }),
        handleWeather: route => {
            const request = route.request();
            const path = new URL(request.url()).pathname;
            requests.push(request.method() + " " + path);
            const lane = progress.find(lane => path === `/api/lanes/${lane.id}/weather`);
            if (!lane) return route.fulfill({ status: 404 });
            return route.fulfill({ json: observation(lane.id, lane.city, { isDay: lane.number % 2 === 1 }) });
        },
    });
    const expected = [];
    for (const lane of progress) {
        for (const level of lane.levels) {
            await picker(page).locator(`a[href="/game?levelId=${level.id}"]`).click();
            await page.getByText(`${lane.city} · ${lane.number % 2 === 1 ? "Day" : "Night"}`, { exact: true }).waitFor();
            await checkSceneWeather(page.locator("#game-canvas"), observation(lane.id, lane.city, { isDay: lane.number % 2 === 1 }));
            expected.push(`GET /api/lanes/${lane.id}/weather`);
            assert.deepEqual(requests, expected);
            await page.getByRole("link", { name: "Back to home" }).click();
        }
    }
});

test("weather is only requested after both unlock checks", async t => {
    const calls = [];
    const progress = lanes(false);
    progress[1].levels[0].unlocked = true; // Its parent lane is still locked.
    const page = await openHome(t, {
        handleLanes: route => route.fulfill({ json: progress }),
        handleWeather: route => { calls.push(route.request().url()); return route.fulfill({ status: 404 }); },
    });
    await picker(page).getByRole("link").first().waitFor();
    await practice(page).click();
    await page.getByText("Meter ready.", { exact: true }).waitFor();
    for (const [id, message] of [[42, "This level is locked."], [3, "This level is locked."], [99, "Level not found."]]) {
        await page.goto(home + "game?levelId=" + id);
        await page.getByText(message, { exact: true }).waitFor();
    }
    assert.deepEqual(calls, []);
});

test("the meter runs during a weather outage and a keyboard retry restores only the observation", async t => {
    const first = Promise.withResolvers();
    const retry = Promise.withResolvers();
    let weatherCalls = 0;
    let laneCalls = 0;
    const page = await openHome(t, {
        width: 390,
        handleLanes: route => { laneCalls++; return route.fulfill({ json: lanes(true) }); },
        handleWeather: route => { (++weatherCalls === 1 ? first : retry).resolve(route); },
    });
    const casts = [];
    page.on("request", r => { if (new URL(r.url()).pathname === "/api/casts") casts.push(r.method()); });
    await picker(page).getByRole("link", { name: "Gudenåen, Replay level 1" }).click();
    await page.getByText("Loading weather…").waitFor();
    const meter = page.getByText("Meter running.", { exact: true });
    await page.getByRole("button", { name: "Start meter" }).click();
    await meter.waitFor();
    await (await first.promise).fulfill({ status: 503 });
    await page.getByText("Silkeborg · Weather unavailable", { exact: true }).waitFor();
    await checkWater(page.locator("#game-canvas"), spots[1].water);
    const button = page.getByRole("button", { name: "Retry weather" });
    await tabTo(page, button);
    await page.keyboard.press("Enter");
    await page.getByText("Loading weather…").waitFor();
    assert.equal(await button.count(), 0);
    await (await retry.promise).fulfill({ json: observation(2, "Silkeborg", {
        isDay: false, stale: true, observedAt: "2026-12-07T22:15:00+01:00",
    }) });
    await page.getByText("Silkeborg · Night", { exact: true }).waitFor();
    await page.getByText(/Last known weather \(2026-12-07 21:15 UTC\)/).waitFor();
    await checkSceneWeather(page.locator("#game-canvas"), observation(2, "Silkeborg", { isDay: false }));
    assert.ok(await meter.isVisible());
    assert.equal(laneCalls, 2, "only the home and game look up the lanes");
    assert.equal(weatherCalls, 2);
    assert.deepEqual(casts, []);
});

for (const [label, fail] of [
    ["404", route => route.fulfill({ status: 404 })],
    ["network failure", route => route.abort("failed")],
    ["missing day flag", route => route.fulfill({ json: observation(1, "Nordborg", { isDay: undefined }) })],
    ["missing weather flags", route => route.fulfill({ json: observation(1, "Nordborg", { effects: {} }) })],
    ["another lane", route => route.fulfill({ json: observation(2, "Silkeborg") })],
]) {
    test(`the player can fish and retry after a weather response with ${label}`, async t => {
        const page = await openHome(t, { handleWeather: fail });
        await picker(page).getByRole("link").first().click();
        await page.getByText("Nordborg · Weather unavailable", { exact: true }).waitFor();
        assert.ok(await page.getByRole("button", { name: "Retry weather" }).isEnabled());
        await page.getByRole("button", { name: "Start meter" }).click();
        await page.getByText("Meter running.", { exact: true }).waitFor();
    });
}

test("a delayed Silkeborg night cannot replace Vejle day after changing spots", async t => {
    const river = Promise.withResolvers();
    const page = await openHome(t, {
        handleLanes: route => route.fulfill({ json: lanes(true) }),
        handleWeather: route => {
            if (new URL(route.request().url()).pathname === "/api/lanes/2/weather") return river.resolve(route);
            return route.fulfill({ json: observation(4, "Vejle") });
        },
    });
    await picker(page).getByRole("link", { name: "Gudenåen, Replay level 1" }).click();
    await page.getByText("Loading weather…").waitFor();
    const pending = await river.promise;
    const cancelled = page.waitForEvent("requestfailed", r => r === pending.request());
    await page.getByRole("link", { name: "Back to home" }).click();
    await picker(page).getByRole("link", { name: "Open sea off Vejle, Play level 2" }).click();
    const current = page.getByText("Vejle · Day", { exact: true });
    await current.waitFor();
    await pending.fulfill({ json: observation(2, "Silkeborg", { isDay: false }) });
    await cancelled;
    await page.getByRole("button", { name: "Start meter" }).click();
    await page.getByText("Meter running.", { exact: true }).waitFor();
    assert.ok(await current.isVisible());
    await checkWater(page.locator("#game-canvas"), spots[3].water);
    assert.equal(await page.getByText("Silkeborg · Night", { exact: true }).count(), 0);
});

for (const width of [1280, 390]) {
    test(`all landscapes show clear day, night and storm at ${width}px`, async t => {
        const open = lanes(true);
        let current;
        const page = await openHome(t, { width,
            handleLanes: route => route.fulfill({ json: open }),
            handleWeather: route => route.fulfill({ json: current }),
        });
        for (const lane of open) {
            const link = picker(page).locator(`a[href="/game?levelId=${lane.levels[0].id}"]`);
            const card = picker(page).getByRole("listitem").filter({ hasText: lane.name }).locator("canvas");
            await checkWater(card, spots[lane.number - 1].water);
            const reference = await shoreline(card);
            const preview = await card.elementHandle();
            for (const sky of ["day", "night", "storm"]) {
                current = observation(lane.id, lane.city, { isDay: sky === "day" });
                if (sky === "storm") Object.assign(current.effects, { rain: true, windy: true, storm: true });
                await checkWater(card, spots[lane.number - 1].water);
                await link.click();
                await page.getByText("Meter ready.", { exact: true }).waitFor();
                await page.getByText(lane.city + (current.isDay ? " · Day" : " · Night"), { exact: true }).waitFor();
                const canvas = page.locator("#game-canvas");
                await checkSceneWeather(canvas, current);
                await checkShoreline(canvas, reference);
                if (sky === "day") await checkClearLandscape(canvas, preview);
                await captureWeather(canvas, `lane-${lane.id}-${width}-${sky}`);
                await page.getByRole("link", { name: "Back to home" }).click();
            }
            await preview.dispose();
        }
        await practice(page).click();
        await page.getByText("Meter ready.", { exact: true }).waitFor();
        await checkWater(page.locator("#game-canvas"), spots[0].water);
    });
}

test("the river renders rain, wind and a dry storm independently", async t => {
    const weather = observation(2, "Silkeborg");
    const page = await openHome(t, {
        handleLanes: route => route.fulfill({ json: lanes(true) }),
        handleWeather: route => route.fulfill({ json: weather }),
    });
    for (const flag of ["rain", "windy", "storm"]) {
        weather.effects[flag] = true;
        await picker(page).getByRole("link", { name: "Gudenåen, Replay level 1" }).click();
        await page.getByText("Silkeborg · Day", { exact: true }).waitFor();
        await checkSceneWeather(page.locator("#game-canvas"), weather);
        await page.getByRole("link", { name: "Back to home" }).click();
        weather.effects[flag] = false;
    }
});

test("Nordborg offers replay and play together and rechecks an increased target on reload", async t => {
    const progress = lanes(false);
    const [first, second] = progress[0].levels;
    Object.assign(first, { caughtFish: 5, completed: true });
    Object.assign(second, { caughtFish: 2, unlocked: true });
    const page = await openHome(t, { handleLanes: route => route.fulfill({ json: progress }) });
    const card = picker(page).getByRole("listitem").filter({ hasText: "Nordborg Sø" });
    await card.getByRole("link").first().waitFor();
    assert.equal(await card.getByRole("link").count(), 2, "both Nordborg levels are selectable");
    const replay = card.getByRole("link", { name: /Nordborg Sø.*Replay level 1/ });
    const play = card.getByRole("link", { name: /Nordborg Sø.*Play level 2/ });
    assert.equal(await replay.getAttribute("href"), "/game?levelId=1");
    assert.equal(await play.getAttribute("href"), "/game?levelId=42");
    await card.getByText("5/5 fish caught", { exact: true }).waitFor();
    await card.getByText("2/5 fish caught", { exact: true }).waitFor();
    await play.click();
    await page.getByText("Meter ready.", { exact: true }).waitFor();
    await checkWater(page.locator("#game-canvas"), spots[0].water);
    assert.equal(page.url(), home + "game?levelId=42");
    await page.getByRole("link", { name: "Back to home" }).click();
    await play.waitFor();
    Object.assign(first, { requiredFish: 6, completed: false });
    second.unlocked = false;
    await page.reload();
    await card.getByText("5/6 fish caught", { exact: true }).waitFor();
    await card.getByText("2/5 fish caught", { exact: true }).waitFor();
    await card.getByText("Locked", { exact: true }).waitFor();
    assert.equal(await card.getByRole("link").count(), 1);
    assert.equal(await card.getByRole("link").getAttribute("href"), "/game?levelId=1");
    await page.goto(home + "game?levelId=42");
    await page.getByText("This level is locked.", { exact: true }).waitFor();
    assert.equal(await page.locator("#game-canvas").count(), 0);
});

for (const [width, input] of [[1280, "mouse"], [390, "keyboard"]]) {
    test(`a new player can choose only Nordborg level 1 by ${input} at ${width}px`, async t => {
        let experienced = false;
        const page = await openHome(t, { width, handleLanes: route => route.fulfill({ json: lanes(experienced) }) });
        const menu = picker(page);
        const play = menu.getByRole("link", { name: /Nordborg Sø.*Play level 1/ });
        await play.waitFor();
        assert.equal(await menu.getByRole("link").count(), 1);
        assert.equal(await menu.getByText("Locked", { exact: true }).count(), 7);
        for (const spot of spots) {
            const card = menu.getByRole("listitem").filter({ hasText: spot.name });
            await checkWater(card.locator("canvas"), spot.water);
            assert.deepEqual(await card.getByText(/fish caught$/).allTextContents(), spot.targets.map(n => `0/${n} fish caught`));
        }
        if (input === "mouse") await play.click();
        else {
            await tabTo(page, play);
            await page.keyboard.press("Tab");
            assert.ok(await practice(page).evaluate(el => el === document.activeElement), "Tab skips all locked levels");
            await page.keyboard.press("Shift+Tab");
            await page.keyboard.press("Enter");
        }
        await page.getByText("Meter ready.", { exact: true }).waitFor();
        assert.equal(page.url(), home + "game?levelId=1");
        await checkWater(page.locator("#game-canvas"), spots[0].water);
        experienced = true;
        await page.getByRole("link", { name: "Back to home" }).click();
        await menu.getByRole("link", { name: /Open sea off Vejle.*Play level 2/ }).waitFor();
        assert.equal(await menu.getByRole("link").count(), 8);
    });

    test(`an experienced player opens both levels at all four spots by ${input} at ${width}px`, async t => {
        const page = await openHome(t, { width, handleLanes: route => route.fulfill({ json: lanes(true) }) });
        const menu = picker(page);
        await menu.getByRole("link").first().waitFor();
        const cards = await menu.getByRole("listitem").all();
        const boxes = await Promise.all(cards.map(card => card.boundingBox()));
        assert.equal(boxes.length, 4);
        assert.ok(boxes.every(box => box.x >= 0 && box.x + box.width <= width + 1));
        if (width === 390) assert.ok(boxes.every((box, i) => i === 0 || box.y >= boxes[i - 1].y + boxes[i - 1].height));
        else assert.ok(boxes[0].y === boxes[1].y && boxes[2].y === boxes[3].y && boxes[0].y < boxes[2].y);
        for (const spot of spots) {
            const card = menu.getByRole("listitem").filter({ hasText: spot.name });
            await checkWater(card.locator("canvas"), spot.water);
            for (const [index, id] of spot.ids.entries()) {
                const action = id === 72 ? "Play" : "Replay";
                const link = card.getByRole("link", { name: `${spot.name}, ${action} level ${index + 1}`, exact: true });
                if (input === "mouse") await link.click();
                else {
                    await tabTo(page, link);
                    await page.keyboard.press("Enter");
                }
                await page.getByText("Meter ready.", { exact: true }).waitFor();
                assert.equal(page.url(), home + "game?levelId=" + id);
                await checkWater(page.locator("#game-canvas"), spot.water);
                if (id === 72) {
                    await page.reload();
                    await checkWater(page.locator("#game-canvas"), spot.water);
                }
                await page.getByRole("link", { name: "Back to home" }).click();
                await menu.getByRole("link").first().waitFor();
            }
        }
    });
}

test("guests see sign-in and practice; signing in returns to their own spots", async t => {
    let lookups = 0;
    const page = await openHome(t, { signedIn: false, handleLanes: route => {
        lookups++;
        return route.fulfill({ json: lanes(false) });
    } });
    await guestLink(page).waitFor();
    assert.equal(await picker(page).count(), 0);
    assert.equal(await practice(page).getAttribute("href"), "/game");
    assert.equal(lookups, 0);
    await signInFromHome(page);
    assert.equal(lookups, 1);
    await practice(page).click();
    await page.getByText("Practice mode", { exact: true }).waitFor();
    await checkWater(page.locator("#game-canvas"), spots[0].water);
    assert.equal(lookups, 1);
});

test("missing progress fields show a retry instead of a zero count", async t => {
    let missing = "caughtFish";
    const page = await openHome(t, { handleLanes: route => {
        const result = lanes(false);
        if (missing) delete result[0].levels[0][missing];
        return route.fulfill({ json: result });
    } });
    const menu = picker(page);
    for (const next of ["requiredFish", null]) {
        await menu.getByText("Unable to load fishing spots.", { exact: true }).waitFor();
        assert.equal(await menu.getByRole("link").count(), 0);
        missing = next;
        await menu.getByRole("button", { name: "Try again" }).click();
    }
    await menu.getByRole("link", { name: /Nordborg Sø.*Play level 1/ }).waitFor();
});

test("retry recovers from transport and payload errors and only links playable levels", async t => {
    let calls = 0;
    const page = await openHome(t, { handleLanes: route => {
        const result = lanes(true);
        calls++;
        if (calls === 1) return route.abort("connectionreset");
        if (calls === 2) return route.fulfill({ status: 503 });
        result[0].name = calls === 3 ? "" : "Nordborg Søpark";
        result[0].levels.reverse();
        result[1].levels = [];
        result[2].unlocked = false;
        return route.fulfill({ json: result });
    } });
    const menu = picker(page);
    for (let attempt = 1; attempt <= 3; attempt++) {
        await menu.getByText("Unable to load fishing spots.", { exact: true }).waitFor();
        assert.equal(calls, attempt);
        assert.equal(await menu.getByRole("link").count(), 0);
        await menu.getByRole("button", { name: "Try again" }).click();
    }
    const nordborg = menu.getByRole("listitem").filter({ hasText: "Nordborg Søpark" });
    await nordborg.getByRole("link").first().waitFor();
    assert.deepEqual(await nordborg.getByRole("link").allTextContents(), ["Replay level 1", "Replay level 2"]);
    const closed = menu.getByRole("listitem").filter({ hasText: "Ringkøbing Havn" });
    assert.equal(await closed.getByText("Locked", { exact: true }).count(), 2);
    assert.equal(await closed.getByRole("link").count(), 0);
    const empty = menu.getByRole("listitem").filter({ hasText: "Gudenåen" });
    await empty.getByText("Unavailable", { exact: true }).waitFor();
    assert.equal(await empty.getByRole("link").count(), 0);
});

test("expired login clears the picker; the next sign-in fetches fresh progress", async t => {
    let calls = 0;
    const page = await openHome(t, { handleLanes: route => {
        calls++;
        if (calls === 2) return route.fulfill({ status: 401 });
        return route.fulfill({ json: lanes(calls === 1) });
    } });
    await picker(page).getByRole("link", { name: /Open sea off Vejle.*Play level 2/ }).waitFor();
    await practice(page).click();
    await page.getByRole("link", { name: "Back to home" }).click();
    await guestLink(page).waitFor();
    assert.equal(await picker(page).count(), 0);
    await signInFromHome(page);
    assert.equal(await picker(page).getByText("Locked", { exact: true }).count(), 7);
    assert.equal(calls, 3);
});

test("a failed account check can retry on home before any player lanes are requested", async t => {
    let checks = 0;
    let lookups = 0;
    const page = await openHome(t, {
        handleMe: route => route.fulfill(++checks === 1 ? { status: 503 } : { json: player }),
        handleLanes: route => {
            lookups++;
            return route.fulfill({ json: lanes(false) });
        },
    });
    await page.getByText("Couldn't check your login.", { exact: true }).waitFor();
    assert.equal(lookups, 0);
    await page.getByRole("button", { name: "Try again" }).click();
    await picker(page).getByRole("link", { name: /Nordborg Sø/ }).waitFor();
    assert.equal(lookups, 1);
});

test("the game rechecks the selected level even if its card was open on the home page", async t => {
    let calls = 0;
    const page = await openHome(t, { handleLanes: route => route.fulfill({ json: lanes(++calls === 1) }) });
    await picker(page).getByRole("link", { name: /Open sea off Vejle.*Play level 2/ }).click();
    await page.getByText("This level is locked.", { exact: true }).waitFor();
    assert.equal(page.url(), home + "game?levelId=72");
    assert.equal(await page.locator("#game-canvas").count(), 0);
});

for (const leaveBy of ["sign-out", "practice"]) {
    test(`a late lane response after ${leaveBy} cannot restore the old cards`, async t => {
        const pending = Promise.withResolvers();
        let calls = 0;
        const page = await openHome(t, { handleLanes: route => {
            if (++calls === 1) pending.resolve(route);
            else return route.fulfill({ json: lanes(false) });
        } });
        await picker(page).getByText("Loading fishing spots…", { exact: true }).waitFor();
        if (leaveBy === "sign-out") {
            await page.getByRole("button", { name: "Sign out" }).click();
            await guestLink(page).waitFor();
            await signInFromHome(page);
        } else {
            await practice(page).click();
            await page.getByText("Meter ready.", { exact: true }).waitFor();
            await page.getByRole("link", { name: "Back to home" }).click();
        }
        await picker(page).getByRole("link", { name: /Nordborg Sø.*Play level 1/ }).waitFor();
        await (await pending.promise).fulfill({ json: lanes(true) });
        assert.equal(await picker(page).getByRole("link").count(), 1);
        assert.equal(calls, 2);
    });
}
