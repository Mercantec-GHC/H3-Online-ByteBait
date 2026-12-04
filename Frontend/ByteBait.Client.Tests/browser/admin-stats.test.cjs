// The admin panel's Statistics page (/admin/stats, S3.8) in Chrome with a mocked API: shares per zone, lane totals,
// catch rate, updating, a lost connection and phone width. Runs against the standalone client on port 5173.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { chromium } = require("playwright-core");

const port = Number(process.env.BYTEBAIT_TEST_PORT ?? 5173);
const statsUrl = `http://localhost:${port}/admin/stats`;
const api = path => new URL(path, statsUrl).href;

const species = (id, laneNumber, laneName, name, rarity, depth, hooked, caught, lost) =>
    ({ id, laneNumber, laneName, name, rarity, depth, hooked, caught, lost });

const stats = {
    species: [
        species(1, 1, "Nordborg Lake", "Perch", "common", "shallow", 12, 8, 2),
        species(2, 1, "Nordborg Lake", "Pike", "legendary", "shallow", 3, 0, 3),
        species(3, 2, "Gudenaa", "Trout", "rare", "shallow", 0, 0, 0),
    ],
    zones: [
        { zone: "red", common: 4, rare: 0, legendary: 0 },
        { zone: "yellow", common: 15, rare: 4, legendary: 1 },
        { zone: "green", common: 0, rare: 0, legendary: 0 },
    ],
};

// Opens /admin/stats as an admin. answer() gives the GET's answer and can be changed by a test.
async function openStats(t, width = 1280) {
    const browser = await chromium.launch({ channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));

    const mock = { answer: route => route.fulfill({ json: stats }), gets: 0 };
    await page.route(api("/api/account/me"), route =>
        route.fulfill({ json: { id: "6f0f3f5e-52a1-4b0e-9d5c-0c1b7c2a8e41", userName: "admin", roles: ["admin"], money: 0 } }));
    await page.route(api("/api/account/antiforgery"), route => route.fulfill({ json: { token: "test-token" } }));
    await page.route(api("/api/admin/stats/catches"), route => { mock.gets++; return mock.answer(route); });

    await page.goto(statsUrl);
    await page.getByRole("heading", { name: "Statistics", exact: true }).waitFor();
    return { page, mock };
}

// The text of a row in a table, found by its row header, e.g. "Yellow 20 75 % 20 % 5 %"
const row = (page, table, header) => page.getByRole("table", { name: table, exact: true }).getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: header, exact: true }) }).innerText();

test("each zone shows its rarities as shares, and a zone without casts shows dashes", async t => {
    const { page } = await openStats(t);

    assert.match(await row(page, "Share of the fish hooked in each zone", "Yellow"), /20\s+75 %\s+20 %\s+5 %/);
    assert.match(await row(page, "Share of the fish hooked in each zone", "Red"), /4\s+100 %\s+0 %\s+0 %/);
    assert.match(await row(page, "Share of the fish hooked in each zone", "Green"), /0\s+–\s+–\s+–/);
});

test("lanes add up their species, and the catch rate leaves out unfinished fights", async t => {
    const { page } = await openStats(t);

    // Nordborg Lake: 15 hooked, 8 caught and 5 lost, so 8 of 13 ended fights = 61.5 %
    assert.match(await row(page, "Catches per lane", "1. Nordborg Lake"), /15\s+8\s+5\s+61\.5 %/);
    assert.match(await row(page, "Catches per lane", "2. Gudenaa"), /0\s+0\s+0\s+–/);

    assert.match(await row(page, "Catches per species", "Perch"), /common\s+shallow\s+12\s+8\s+2\s+80 %/);
    assert.match(await row(page, "Catches per species", "Pike"), /legendary\s+shallow\s+3\s+0\s+3\s+0 %/);
});

test("update fetches the numbers again", async t => {
    const { page, mock } = await openStats(t);
    await page.getByRole("rowheader", { name: "Perch", exact: true }).waitFor();
    const before = mock.gets;

    const newer = structuredClone(stats);
    newer.species[0].hooked = 13;
    newer.species[0].caught = 9;
    mock.answer = route => route.fulfill({ json: newer });
    await page.getByRole("button", { name: "Update", exact: true }).click();

    await page.waitForFunction(() => [...document.querySelectorAll("th")].some(th => th.textContent === "Perch"
        && th.parentElement.innerText.includes("13")));
    assert.equal(mock.gets, before + 1);
    assert.match(await row(page, "Catches per species", "Perch"), /13\s+9\s+2\s+81\.8 %/);
});

test("a lost connection keeps the numbers and offers to try again", async t => {
    const { page, mock } = await openStats(t);
    await page.getByRole("rowheader", { name: "Perch", exact: true }).waitFor();

    mock.answer = route => route.abort("connectionrefused");
    await page.getByRole("button", { name: "Update", exact: true }).click();
    await page.getByText("Couldn't load the latest statistics, so the numbers may be out of date.", { exact: true }).waitFor();
    await page.getByRole("rowheader", { name: "Perch", exact: true }).waitFor();

    mock.answer = route => route.fulfill({ json: stats });
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page.getByText("Couldn't load the latest statistics", { exact: false }).waitFor({ state: "detached" });
});

test("the admin menu links to the page, and it fits a phone without sideways scrolling", async t => {
    const { page } = await openStats(t, 390);
    await page.getByRole("rowheader", { name: "Perch", exact: true }).waitFor();

    const link = page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Statistics", exact: true });
    assert.equal(await link.getAttribute("aria-current"), "page");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0);
});
