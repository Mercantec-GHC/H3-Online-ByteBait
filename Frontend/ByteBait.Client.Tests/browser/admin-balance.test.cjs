// The admin panel's Balance page (/admin/balance, S3.7) in Chrome with a mocked API: the catch chances preview and
// 100 % rule, saving with versions, and another admin saving first. Runs against the standalone client on port 5173.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { chromium } = require("playwright-core");

const port = Number(process.env.BYTEBAIT_TEST_PORT ?? 5173);
const balanceUrl = `http://localhost:${port}/admin/balance`;
const api = path => new URL(path, balanceUrl).href;

const chances = (rare, green, version) => ({
    rarities: [{ rarity: "rare", baseChance: rare, version }, { rarity: "legendary", baseChance: 0.05, version }],
    zones: [{ zone: "red", multiplier: 0, version }, { zone: "yellow", multiplier: 1, version }, { zone: "green", multiplier: green, version }],
    // The best bait in the hub (power 3) raises rare and legendary x1.75
    bestBaitScale: 1.75,
});
const rod = (price, version) => ({ id: 1, type: "rod", name: "Carbon Rod", price, version });
const level = (requiredFish, version) =>
    ({ id: 1, laneId: 1, laneNumber: 1, laneName: "Nordborg Lake", number: 1, requiredFish, version });

// Opens /admin/balance as an admin. state holds what the GETs answer until a test changes it.
async function openBalance(t, width = 1280) {
    const browser = await chromium.launch({ channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));

    const state = { chances: chances(0.2, 1.5, 7), equipment: [rod(200, 7)], levels: [level(5, 7)] };
    const puts = [];
    await page.route(api("/api/account/me"), route =>
        route.fulfill({ json: { id: "6f0f3f5e-52a1-4b0e-9d5c-0c1b7c2a8e41", userName: "admin", roles: ["admin"], money: 0 } }));
    await page.route(api("/api/account/antiforgery"), route => route.fulfill({ json: { token: "test-token" } }));
    for (const [path, key] of [["/api/admin/catch-chances", "chances"], ["/api/admin/equipment", "equipment"], ["/api/admin/levels", "levels"]]) {
        await page.route(api(path), route => route.request().method() === "GET"
            ? route.fulfill({ json: state[key] })
            : route.fallback());
    }

    await page.goto(balanceUrl);
    await page.getByRole("heading", { name: "Balance", exact: true }).waitFor();
    await page.locator("#green").waitFor();
    return { page, state, puts };
}

// The text of a zone's row in one of the preview tables, e.g. "Green 62.5 % 30 % 7.5 %"
const withoutBait = "What a cast in each zone gives without bait";
const withBestBait = "With the best bait in the hub (×1.75)";
const outcome = (page, table, zone) => page.getByRole("table", { name: table, exact: true }).getByRole("row").filter({ has: page.getByRole("rowheader", { name: zone, exact: true }) }).innerText();

test("the preview follows the form, more than 100 % is caught before saving, and a save sends fractions and versions", async t => {
    const { page, state } = await openBalance(t);
    assert.match(await outcome(page, withoutBait, "Green"), /62\.5 %\s+30 %\s+7\.5 %/);
    assert.match(await outcome(page, withBestBait, "Green"), /34\.4 %\s+52\.5 %\s+13\.1 %/);

    const sent = [];
    await page.route(api("/api/admin/catch-chances"), route => {
        if (route.request().method() !== "PUT") return route.fallback();
        sent.push(route.request().postDataJSON());
        state.chances = chances(0.2, 2, 8);
        return route.fulfill({ json: state.chances });
    });

    // (20 % + 5 %) x 5 x 1.75 = 218.75 %
    await page.locator("#green").fill("5");
    await page.locator("#green").press("Tab");
    await page.getByRole("button", { name: "Save chances", exact: true }).click();
    await page.getByText("Rare and legendary together would be 218.8 % in the best zone with the best bait (×1.75). Keep it at 100 % or less.").waitFor();
    assert.equal(sent.length, 0);

    await page.locator("#green").fill("2");
    await page.locator("#green").press("Tab");
    assert.match(await outcome(page, withoutBait, "Green"), /50 %\s+40 %\s+10 %/);
    assert.match(await outcome(page, withBestBait, "Green"), /12\.5 %\s+70 %\s+17\.5 %/);
    await page.getByRole("button", { name: "Save chances", exact: true }).click();

    await page.waitForFunction(() => document.querySelector("#green")?.value === "2");
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0], chances(0.2, 2, 7));
});

test("catch chances saved by another admin first can be opened again with their values", async t => {
    const { page, state } = await openBalance(t);
    await page.route(api("/api/admin/catch-chances"), route => route.request().method() === "PUT"
        ? route.fulfill({ status: 409, json: { title: "Catch chances have changed", detail: "Another admin saved the catch chances after you opened them. Open them again to see their change." } })
        : route.fallback());

    await page.locator("#rare").fill("30");
    await page.getByRole("button", { name: "Save chances", exact: true }).click();
    await page.getByText("Another admin saved the catch chances after you opened them.", { exact: false }).waitFor();

    state.chances = chances(0.1, 1.5, 9);
    await page.getByRole("button", { name: "Open the latest version", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#rare")?.value === "10");
});

test("a price is saved with its version, and a price saved by another admin first is shown instead", async t => {
    const { page, state } = await openBalance(t);
    const sent = [];
    let answer = 200;
    await page.route(api("/api/admin/equipment/1"), route => {
        sent.push(route.request().postDataJSON());
        if (answer === 409) {
            state.equipment = [rod(300, 9)];
            return route.fulfill({ status: 409, json: { title: "Equipment has changed", detail: "Another admin saved Carbon Rod after you opened it." } });
        }
        state.equipment = [rod(sent.at(-1).price, 8)];
        return route.fulfill({ json: state.equipment[0] });
    });

    await page.getByLabel("Price of Carbon Rod").fill("250");
    await page.getByRole("button", { name: "Save Carbon Rod", exact: true }).click();
    await page.getByText("Carbon Rod saved.", { exact: true }).waitFor();
    assert.deepEqual(sent[0], { price: 250, version: 7 });

    answer = 409;
    await page.getByLabel("Price of Carbon Rod").fill("100");
    await page.getByRole("button", { name: "Save Carbon Rod", exact: true }).click();
    await page.getByText("Another admin changed Carbon Rod in the meantime. Their value is shown now.").waitFor();
    assert.equal(await page.getByLabel("Price of Carbon Rod").inputValue(), "300");
    assert.deepEqual(sent[1], { price: 100, version: 8 });
});

test("fish per level is checked before it is sent", async t => {
    const { page } = await openBalance(t);
    let puts = 0;
    await page.route(api("/api/admin/levels/1"), route => { puts++; return route.fulfill({ json: level(0, 8) }); });

    await page.getByLabel("Fish to catch on Nordborg Lake level 1").fill("0");
    await page.getByRole("button", { name: "Save Nordborg Lake level 1", exact: true }).click();
    await page.getByText("Fish to catch on Nordborg Lake level 1 must be a whole number from 1 to 1000.").waitFor();
    assert.equal(puts, 0);
});

test("the page fits a phone without sideways scrolling", async t => {
    const { page } = await openBalance(t, 390);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0);
});
