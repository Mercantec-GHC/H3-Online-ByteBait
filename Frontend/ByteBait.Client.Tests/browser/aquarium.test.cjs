// The aquarium (/aquarium and /aquarium/{shareCode}, S3.6) in Chrome with a mocked API: keeping a fish, sharing,
// a shared aquarium without login, reduced motion and phone width. Runs against the standalone client on port 5173.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { chromium } = require("playwright-core");

const port = Number(process.env.BYTEBAIT_TEST_PORT ?? 5173);
const base = `http://localhost:${port}`;
const api = path => base + path;

const fish = (catchId, name, rarity, lengthCm) => ({
    catchId, speciesId: catchId, name, rarity, weightKg: 2.5, lengthCm,
    laneNumber: 1, laneName: "Nordborg Lake", levelNumber: 1, caughtAt: "2026-12-02T09:15:00Z",
});
const player = { id: "6f0f3f5e-52a1-4b0e-9d5c-0c1b7c2a8e41", userName: "Frederik", roles: [], money: 0 };

// Opens a page. loggedIn = false answers /me with 401, like a visitor following a shared link.
async function open(t, path, { loggedIn = true, width = 1280, reducedMotion = "no-preference" } = {}) {
    const browser = await chromium.launch({ channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));

    const state = { aquarium: { fish: [fish(1, "Pike", "legendary", 90)], canKeep: [fish(2, "Perch", "common", 25)], shareCode: null } };
    await page.route(api("/api/account/me"), route => loggedIn ? route.fulfill({ json: player }) : route.fulfill({ status: 401, json: {} }));
    await page.route(api("/api/account/antiforgery"), route => route.fulfill({ json: { token: "test-token" } }));
    await page.route(api("/api/aquarium"), route => route.request().method() === "GET"
        ? route.fulfill({ json: state.aquarium })
        : route.fallback());

    await page.goto(base + path);
    return { page, state };
}

const swimming = page => page.locator(".fish-tank .fish");

test("the aquarium shows its fish in the tank and the table, and a caught fish can be kept", async t => {
    const { page, state } = await open(t, "/aquarium");
    // The heading is there while the fish are still loading, so wait for the tank
    await page.getByRole("img", { name: "An aquarium with 1 fish" }).waitFor();
    assert.equal(await swimming(page).count(), 1);
    await page.getByRole("rowheader", { name: "Pike", exact: true }).waitFor();

    const sent = [];
    await page.route(api("/api/aquarium"), route => {
        if (route.request().method() !== "POST") return route.fallback();
        sent.push(route.request().postDataJSON());
        state.aquarium = { ...state.aquarium, fish: [...state.aquarium.fish, state.aquarium.canKeep[0]], canKeep: [] };
        return route.fulfill({ json: state.aquarium });
    });
    await page.getByRole("button", { name: "Keep Perch", exact: true }).click();

    await page.getByText("Perch is in your aquarium.", { exact: true }).waitFor();
    assert.deepEqual(sent, [{ catchId: 2 }]);
    assert.equal(await swimming(page).count(), 2);
    await page.getByText("No caught fish are waiting.", { exact: false }).waitFor();
});

test("a fish that was sold meanwhile can't be kept, and the list is fetched again", async t => {
    const { page, state } = await open(t, "/aquarium");
    await page.route(api("/api/aquarium"), route => {
        if (route.request().method() !== "POST") return route.fallback();
        state.aquarium = { ...state.aquarium, canKeep: [] };
        return route.fulfill({ status: 409, json: { title: "Fish can't be kept", detail: "Fish 2 can't be kept: it was lost, is sold or is already in the aquarium." } });
    });

    await page.getByRole("button", { name: "Keep Perch", exact: true }).click();

    await page.getByText("Fish 2 can't be kept: it was lost, is sold or is already in the aquarium.").waitFor();
    assert.equal(await page.getByRole("button", { name: "Keep Perch", exact: true }).count(), 0);
});

test("sharing shows a link to the aquarium, and stopping removes it", async t => {
    const { page, state } = await open(t, "/aquarium");
    await page.route(api("/api/aquarium/share"), route => {
        state.aquarium = { ...state.aquarium, shareCode: route.request().method() === "POST" ? "AbC123xyz0" : null };
        return route.request().method() === "POST"
            ? route.fulfill({ json: { shareCode: "AbC123xyz0" } })
            : route.fulfill({ status: 204 });
    });

    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.getByText("Your aquarium is shared. Send the link to anyone.").waitFor();
    assert.equal(await page.getByLabel("Your link").inputValue(), `${base}/aquarium/AbC123xyz0`);

    await page.getByRole("button", { name: "Stop sharing", exact: true }).click();
    await page.getByText("Your aquarium isn't shared anymore.", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Share", exact: true }).waitFor();
});

test("a shared aquarium opens without login and has no buttons", async t => {
    const browserSide = await open(t, "/aquarium/AbC123xyz0", { loggedIn: false });
    const { page } = browserSide;
    await page.route(api("/api/aquarium/shared/AbC123xyz0"), route =>
        route.fulfill({ json: { userName: "Frederik", fish: [fish(1, "Pike", "legendary", 90), fish(3, "Bream", "rare", 50)] } }));
    await page.reload();

    await page.getByRole("heading", { name: "Frederik's aquarium", exact: true }).waitFor();
    assert.equal(await swimming(page).count(), 2);
    // Only the page itself: the cookie notice has its own "Got it" button
    assert.equal(await page.getByRole("main").getByRole("button").count(), 0);
});

test("a wrong share link says the aquarium isn't shared", async t => {
    const { page } = await open(t, "/aquarium/NoSuchCode", { loggedIn: false });
    await page.route(api("/api/aquarium/shared/NoSuchCode"), route =>
        route.fulfill({ status: 404, json: { title: "Aquarium not found" } }));
    await page.reload();

    await page.getByRole("heading", { name: "Aquarium not found", exact: true }).waitFor();
});

test("with reduced motion the fish stay still", async t => {
    const { page } = await open(t, "/aquarium", { reducedMotion: "reduce" });
    await swimming(page).first().waitFor();

    const animation = await swimming(page).first().evaluate(element => getComputedStyle(element).animationName);
    assert.equal(animation, "none");
});

test("the aquarium fits a phone without sideways scrolling", async t => {
    const { page } = await open(t, "/aquarium", { width: 390 });
    await page.getByRole("rowheader", { name: "Pike", exact: true }).waitFor();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0);
});
