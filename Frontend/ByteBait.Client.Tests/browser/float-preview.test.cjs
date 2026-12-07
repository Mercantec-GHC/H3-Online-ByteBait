// Exercises the local simulation in Chrome. Each test chooses exactly when the next frame is drawn.
const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const { chromium } = require("playwright-core");
const { readSignal, openWater, waiting, nibble, bite } = require("./float-pixels.cjs");
const { assertSceneDetails, harbour, sea } = require("./scene-pixels.cjs");

const previewUrl = "http://127.0.0.1:5174/ByteBait.Client.Tests/browser/float-preview.html";
let browser;
before(async () => { browser = await chromium.launch({ channel: "chrome" }); });
after(async () => { await browser?.close(); });

async function openPreview(t) {
    const page = await browser.newPage();
    t.after(() => page.close());
    // A 60 Hz timer rarely lands exactly on a bite boundary. Deliver a frame and
    // any subsequent keyboard input at the same instant, using the real page handlers.
    await page.addInitScript(() => {
        const pending = new Map();
        let now = 0;
        let frameId = 0;
        Object.defineProperty(performance, "now", { value: () => now });
        window.requestAnimationFrame = callback => {
            pending.set(++frameId, callback);
            return frameId;
        };
        window.cancelAnimationFrame = id => pending.delete(id);
        window.advanceFrame = (deltaMs, draw = true) => {
            now += deltaMs;
            if (!draw) return pending.size;
            const callbacks = [...pending.values()];
            pending.clear();
            for (const callback of callbacks) callback(now);
            return pending.size;
        };
    });
    await page.goto(previewUrl);
    await page.getByText("Ready to cast.", { exact: true }).waitFor();
    const press = name => page.getByRole("button", { name }).press("Enter");
    return {
        page,
        cast: () => press("Simulate cast"),
        hook: () => press("Simulate hook"),
        advance: (delta, draw = true) => page.evaluate(([ms, drawFrame]) => window.advanceFrame(ms, drawFrame), [delta, draw]),
        status: () => page.getByRole("status").textContent(),
    };
}

test("the castle, hands and rod remain visible before, during and after a cast", async t => {
    const preview = await openPreview(t);
    async function checkView(state) {
        // Broad windows allow the artwork to change while detecting missing layers.
        const details = await preview.page.locator("canvas").evaluate(canvas => {
            const context = canvas.getContext("2d");
            function hasColor(x, y, width, height, color) {
                const { data } = context.getImageData(x, y, width, height);
                for (let i = 0; i < data.length; i += 4) {
                    if (((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) === color) return true;
                }
                return false;
            }
            return {
                roof: hasColor(0, 0, 128, 74, 0xad694f),
                facade: hasColor(0, 0, 128, 74, 0xe4d9b6),
                rod: hasColor(195, 65, 45, 48, 0x293b46),
                reel: hasColor(222, 132, 28, 22, 0xb6c5ba),
                rightHand: hasColor(239, 116, 33, 22, 0xdd9e77),
                corkBetweenHands: hasColor(250, 141, 25, 10, 0xc8a164),
                leftHand: hasColor(251, 155, 32, 16, 0xdd9e77),
            };
        });
        for (const [part, visible] of Object.entries(details)) assert.ok(visible, `${state}: ${part}`);
    }
    await checkView("idle");
    await preview.cast();
    await checkView("waiting");
    await preview.advance(1500);
    await checkView("nibble");
    await preview.advance(3400);
    await checkView("bite");
    await preview.hook();
    assert.equal(await preview.status(), "Fish hooked");
    await checkView("resolved");
});

test("both nibbles leave a lower red tip, and rings replace it for the entire bite", async t => {
    const preview = await openPreview(t);
    assert.deepEqual(await readSignal(preview.page), openWater);
    await preview.cast();
    const waiting = await readSignal(preview.page);
    assert.notEqual(waiting.tipTop, null);
    assert.deepEqual(waiting, { ...openWater, tipTop: waiting.tipTop, body: true });
    await preview.advance(1500);
    const nibble = await readSignal(preview.page);
    assert.ok(nibble.tipTop > waiting.tipTop);
    assert.deepEqual(nibble, { ...openWater, tipTop: nibble.tipTop });

    let previous = 1500;
    for (const [time, signal] of [
        [2299, nibble], [2300, waiting], [3199, waiting], [3200, nibble], [3999, nibble],
        [4000, waiting], [4899, waiting], [4900, bite], [6399, bite], [6400, openWater],
    ]) {
        await preview.advance(time - previous);
        assert.deepEqual(await readSignal(preview.page), signal, `canvas at ${time} ms`);
        previous = time;
    }
    assert.equal(await preview.status(), "Fish escaped");
    assert.equal(await preview.advance(16), 0);
});

for (const width of [1280, 390]) {
    test(`Silkeborg shows both nibbles and the bite, and changing scene clears the cast at ${width}px`, async t => {
        const preview = await openPreview(t);
        const { page } = preview;
        await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
        const scene = page.getByRole("combobox", { name: "Scene" });
        assert.ok(await scene.isVisible(), "the preview has a labelled scene picker");
        assert.equal(await scene.inputValue(), "nordborg");

        const canvas = page.locator("canvas");
        const idleView = () => canvas.evaluate(element => element.toDataURL());
        const lake = await idleView();
        await scene.selectOption("silkeborg");
        // The near bank has green underwater plants where Nordborg has open lake water.
        const hasRiverPlants = () => canvas.evaluate(element => {
            const { data } = element.getContext("2d").getImageData(8, 126, 112, 48);
            for (let i = 0; i < data.length; i += 4) {
                if (data[i + 1] > data[i] && data[i + 1] > data[i + 2] + 15) return true;
            }
            return false;
        });
        assert.ok(await hasRiverPlants(), "river plants before the cast");
        assert.deepEqual(await readSignal(page), openWater);

        await preview.cast();
        let previous = 0;
        for (const [time, signal] of [
            [0, waiting], [1500, nibble], [2300, waiting], [3200, nibble], [4000, waiting], [4900, bite],
        ]) {
            await preview.advance(time - previous);
            assert.deepEqual(await readSignal(page), signal, `river float at ${time} ms`);
            assert.ok(await hasRiverPlants(), `river still visible at ${time} ms`);
            previous = time;
        }

        await scene.selectOption("nordborg");
        assert.equal(await preview.advance(2000), 0, "the abandoned cast has no pending frame");
        assert.equal(await preview.status(), "Ready to cast.");
        assert.ok(await page.getByRole("button", { name: "Simulate hook" }).isDisabled());
        assert.equal(await idleView(), lake, "the original lake and open water return");
        await preview.cast();
        assert.deepEqual(await readSignal(page), waiting);
        assert.equal(await hasRiverPlants(), false);
    });
}

for (const [spot, landmarks] of [["ringkobing", harbour], ["vejle", sea]]) {
    test(`the ${spot} preview keeps its landmarks through the bite until switching to the river`, async t => {
        const preview = await openPreview(t);
        const { page } = preview;
        const scene = page.getByRole("combobox", { name: "Scene" });
        await scene.selectOption(spot);
        await preview.cast();
        await assertSceneDetails(page, landmarks);
        assert.deepEqual(await readSignal(page), waiting);
        await preview.advance(4900);
        await assertSceneDetails(page, landmarks);
        assert.deepEqual(await readSignal(page), bite);
        await scene.selectOption("silkeborg");
        assert.equal(await preview.advance(2000), 0);
        assert.deepEqual(await readSignal(page), openWater);
        await preview.cast();
        assert.deepEqual(await readSignal(page), waiting);
    });
}

test("the visible signal agrees with a keyboard hook at the same instant", async t => {
    const preview = await openPreview(t);
    for (const [time, expected] of [
        [3200, "Fish scared away"], [4899, "Cast in progress."], [4900, "Fish hooked"],
        [6399, "Fish hooked"], [6400, "Fish escaped"],
    ]) {
        await preview.cast();
        await preview.advance(time);
        const signal = await readSignal(preview.page);
        assert.equal(signal.innerRing && signal.outerRing, expected === "Fish hooked");
        if (time < 6400) await preview.hook();
        assert.equal(await preview.status(), expected);
        if (expected !== "Cast in progress.") {
            assert.deepEqual(await readSignal(preview.page), openWater);
            assert.ok(await preview.page.getByRole("button", { name: "Simulate hook" }).isDisabled());
        }
    }
});

test("a pull at the closing boundary expires the cast even before the next frame", async t => {
    const preview = await openPreview(t);
    await preview.cast();
    await preview.advance(6399);
    assert.deepEqual(await readSignal(preview.page), bite);
    await preview.advance(1, false);
    await preview.hook();
    assert.equal(await preview.status(), "Fish escaped");
    assert.deepEqual(await readSignal(preview.page), openWater);
    assert.equal(await preview.advance(16), 0);
});

test("a hidden tab pauses the cast and restarting replaces the previous animation", async t => {
    const preview = await openPreview(t);
    const setHidden = hidden => preview.page.evaluate(value => {
        Object.defineProperty(document, "hidden", { configurable: true, value });
        document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    await preview.cast();
    await preview.advance(4899);
    await setHidden(true);
    assert.equal(await preview.advance(6000), 0);
    await setHidden(false);
    assert.equal((await readSignal(preview.page)).body, true);
    assert.equal(await preview.advance(1), 1);
    assert.deepEqual(await readSignal(preview.page), bite);
    await preview.cast();
    assert.equal(await preview.advance(1), 1);
    assert.equal((await readSignal(preview.page)).body, true);
    await preview.hook();
    assert.equal(await preview.status(), "Cast in progress.");
});
