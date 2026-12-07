// The hub's fish market picture: every pixel lands on the 320 × 180 grid in whole pixels, so it scales up crisp.
import assert from "node:assert/strict";
import test from "node:test";
import { drawMarketScene } from "../ByteBait.Client/wwwroot/js/market-scene.js";

function recordingCanvas() {
    const rects = [];
    const context = {
        fillStyle: "",
        fillRect(x, y, width, height) { rects.push({ x, y, width, height, color: this.fillStyle }); },
    };
    return { rects, canvas: { width: 320, height: 180, getContext: () => context } };
}

test("the market picture uses whole pixels inside its 320 × 180 grid", () => {
    const { rects, canvas } = recordingCanvas();
    drawMarketScene(canvas);

    assert.ok(rects.length > 1000, "draws a detailed picture");
    for (const { x, y, width, height } of rects) {
        assert.ok([x, y, width, height].every(Number.isInteger), `whole pixels at ${x},${y}`);
        assert.ok(x >= 0 && y >= 0 && x + width <= 320 && y + height <= 180, `inside the canvas at ${x},${y}`);
    }
});

test("the three stalls have their striped awnings", () => {
    const { rects, canvas } = recordingCanvas();
    drawMarketScene(canvas);

    for (const awning of ["#e63946", "#2a6fdb", "#3fae5a"]) {
        assert.ok(rects.some(r => r.color === awning && r.y === 64 && r.height === 14), `awning ${awning}`);
    }
});

test("a canvas without a 2D context is reported", () => {
    assert.throws(() => drawMarketScene({ getContext: () => null }), /fish market/);
});
