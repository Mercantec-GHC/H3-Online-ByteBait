// The weather's effects in the game (S3.4): a narrower green zone in wind and a sooner bite in rain.
// The server works the numbers out (WeatherEffects); these tests check that the game uses them as documented.
import assert from "node:assert/strict";
import test from "node:test";
import { drawTimingMeter, getZone, zonesFor } from "../ByteBait.Client/wwwroot/js/timing-meter.js";
import { createHookAttempt, hookDurationMs } from "../ByteBait.Client/wwwroot/js/hook-attempt.js";

test("clear weather keeps the five zones of 20 % each", () => {
    assert.deepEqual(zonesFor(1).map(zone => zone.start), [0, 0.2, 0.4, 0.6, 0.8]);
    assert.equal(getZone(0.41), "green");
});

test("wind narrows the green zone around the centre and yellow takes the rest", () => {
    for (const [scale, greenFrom, greenTo] of [[0.75, 0.425, 0.575], [0.5, 0.45, 0.55]]) {
        assert.equal(getZone(0.5, scale), "green");
        assert.equal(getZone(greenFrom - 0.0001, scale), "yellow");
        assert.equal(getZone(greenFrom, scale), "green");
        assert.equal(getZone(greenTo - 0.0001, scale), "green");
        assert.equal(getZone(greenTo, scale), "yellow");
        // Red never changes
        assert.equal(getZone(0.1999, scale), "red");
        assert.equal(getZone(0.8, scale), "red");
    }
});

test("a needle that was green in clear weather can be yellow in hard wind", () => {
    assert.equal(getZone(0.42), "green");
    assert.equal(getZone(0.42, 0.5), "yellow");
});

test("an invalid green zone scale is refused", () => {
    for (const scale of [0, -0.5, 1.5, NaN, "0.5"]) {
        assert.throws(() => zonesFor(scale), RangeError);
    }
});

test("the meter draws the green zone as wide as the weather allows", () => {
    const strokes = [];
    let path;
    const context = {
        fillRect() {},
        beginPath() { path = []; },
        arc(...args) { path.push(args); },
        moveTo() {},
        lineTo() {},
        stroke() { strokes.push({ path, color: this.strokeStyle }); },
    };
    drawTimingMeter({ width: 320, height: 180, getContext: () => context }, 0.5, null, 0.5);

    const green = strokes.find(stroke => stroke.color === "#60bd82");
    const [, , , startAngle, endAngle] = green.path[0];
    // 10 % of the half circle (18 degrees) instead of 20 % (36 degrees)
    assert.ok(Math.abs((endAngle - startAngle) - Math.PI * 0.1) < 1e-12);
    assert.ok(Math.abs(startAngle - Math.PI * 1.45) < 1e-12);
});

test("rain halves the waits, keeps the nibbles and makes the bite 25 % longer", () => {
    const attempt = createHookAttempt({ biteWaitScale: 0.5, biteWindowScale: 1.25 });
    for (const [elapsedMs, expected] of [
        [0, "waiting"],
        [749, "waiting"], [750, "nibble"],
        [1549, "nibble"], [1550, "waiting"],
        [1999, "waiting"], [2000, "nibble"],
        [2799, "nibble"], [2800, "waiting"],
        [3249, "waiting"], [3250, "bite"],
        [5124, "bite"], [5125, "escaped"],
    ]) {
        assert.equal(attempt.update(elapsedMs), expected, `phase at ${elapsedMs} ms`);
    }
    assert.equal(attempt.durationMs, 5125);
});

test("the fish bites 1.65 seconds sooner in rain", () => {
    const clear = createHookAttempt();
    const rain = createHookAttempt({ biteWaitScale: 0.5, biteWindowScale: 1.25 });
    assert.equal(clear.hook(4900), "hooked");
    assert.equal(rain.hook(3250), "hooked");
    assert.equal(clear.durationMs, hookDurationMs);
});

test("clear weather effects give the same cast as no weather", () => {
    const attempt = createHookAttempt({ biteWaitScale: 1, biteWindowScale: 1 });
    assert.equal(attempt.durationMs, 6400);
    assert.equal(attempt.update(4899), "waiting");
    assert.equal(attempt.update(4900), "bite");
});

test("an invalid bite scale is refused", () => {
    for (const effects of [{ biteWaitScale: 0 }, { biteWindowScale: -1 }, { biteWaitScale: NaN }]) {
        assert.throws(() => createHookAttempt(effects), RangeError);
    }
});
