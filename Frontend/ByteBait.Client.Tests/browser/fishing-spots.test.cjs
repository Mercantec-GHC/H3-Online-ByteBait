// Exercise the home page and game in Chrome with controlled account and progression responses.
const assert = require("node:assert/strict");
const { before, after, test } = require("node:test");
const { chromium } = require("playwright-core");

const home = `http://localhost:${process.env.BYTEBAIT_TEST_PORT ?? 5173}/`;
const player = { id: "c99bd18c-6e24-441b-a18e-d98fe21f23cb", userName: "angler", roles: [], money: 0 };
const spots = [
    { name: "Nordborg Sø", id: 1, water: [73, 122, 128] },
    { name: "Gudenåen", id: 3, water: [54, 92, 101] },
    { name: "Ringkøbing Havn", id: 5, water: [66, 108, 112] },
    { name: "Open sea off Vejle", id: 7, water: [49, 92, 117] },
];
let browser;
before(async () => { browser = await chromium.launch({ channel: "chrome" }); });
after(async () => { await browser?.close(); });

function lanes(experienced) {
    return spots.map(({ name, id }, i) => ({
        number: i + 1, name, unlocked: experienced || i === 0,
        levels: [
            { number: 1, id, unlocked: experienced || i === 0, completed: experienced },
            { number: 2, id: i === 3 ? 72 : id + 1, unlocked: experienced, completed: experienced && i < 3 },
        ],
    }));
}

async function openHome(t, { signedIn = true, width = 1280, handleLanes, handleMe } = {}) {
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

async function tabTo(page, link) {
    for (let i = 0; i < 16; i++) {
        await page.keyboard.press("Tab");
        if (await link.evaluate(el => el === document.activeElement)) {
            assert.ok(await link.evaluate(el => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none"));
            return;
        }
    }
    assert.fail("Link was unreachable with Tab");
}

// Sample the same bit of open water on the preview and behind the real meter.
async function checkWater(canvas, rgb) {
    await canvas.page().waitForFunction(({ element, rgb }) => {
        const pixel = element.getContext("2d").getImageData(180, 123, 1, 1).data;
        return rgb.every((value, i) => pixel[i] === value) && pixel[3] === 255;
    }, { element: await canvas.elementHandle(), rgb }, { timeout: 5000 });
}

test("a new player can play Nordborg and reads the other three spots as locked", async t => {
    let experienced = false;
    const page = await openHome(t, { handleLanes: route => route.fulfill({ json: lanes(experienced) }) });
    const menu = picker(page);
    await page.getByRole("heading", { name: "Choose a fishing spot" }).waitFor();
    const play = menu.getByRole("link", { name: /Nordborg Sø.*Play level 1/ });
    await play.waitFor();
    assert.equal(await menu.getByRole("link").count(), 1);
    assert.equal(await menu.getByText("Locked", { exact: true }).count(), 3);
    for (const spot of spots) await checkWater(menu.getByRole("listitem").filter({ hasText: spot.name }).locator("canvas"), spot.water);
    await tabTo(page, play);
    await page.keyboard.press("Tab");
    assert.ok(await practice(page).evaluate(el => el === document.activeElement), "Tab skips all locked spots");
    await play.click();
    await page.getByText("Meter ready.", { exact: true }).waitFor();
    assert.equal(page.url(), home + "game?levelId=1");
    await checkWater(page.locator("#game-canvas"), spots[0].water);
    experienced = true;
    await page.getByRole("link", { name: "Back to home" }).click();
    await menu.getByRole("link", { name: /Open sea off Vejle.*Play level 2/ }).waitFor();
    assert.equal(await menu.getByRole("link").count(), 4);
});

for (const [width, input] of [[1280, "mouse"], [390, "keyboard"]]) {
    test(`an experienced player opens all four scenes by ${input} at ${width}px`, async t => {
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
            const vejle = spot.id === 7;
            const action = vejle ? "Play level 2" : "Replay level 1";
            const link = menu.getByRole("link", { name: new RegExp(spot.name + ".*" + action) });
            await checkWater(link.locator("canvas"), spot.water);
            if (input === "mouse") await link.click();
            else {
                await tabTo(page, link);
                await page.keyboard.press("Enter");
            }
            await page.getByText("Meter ready.", { exact: true }).waitFor();
            assert.equal(page.url(), home + "game?levelId=" + (vejle ? 72 : spot.id));
            await checkWater(page.locator("#game-canvas"), spot.water);
            if (vejle) {
                await page.reload();
                await checkWater(page.locator("#game-canvas"), spot.water);
            }
            await page.getByRole("link", { name: "Back to home" }).click();
            await menu.getByRole("link").first().waitFor();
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
    const nordborg = menu.getByRole("link", { name: /Nordborg Søpark.*Replay level 1/ });
    assert.equal(await nordborg.getAttribute("href"), "/game?levelId=1");
    const closed = menu.getByRole("listitem").filter({ hasText: "Ringkøbing Havn" });
    await closed.getByText("Locked", { exact: true }).waitFor();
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
    assert.equal(await picker(page).getByText("Locked", { exact: true }).count(), 3);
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
    await picker(page).getByRole("link", { name: /Open sea off Vejle/ }).click();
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
