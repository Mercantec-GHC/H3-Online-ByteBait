// The start page's title picture: every pixel lands on the 320 × 180 grid in whole pixels, so it scales up crisp.
import assert from "node:assert/strict";
import test from "node:test";
import { drawTitleScene } from "../ByteBait.Client/wwwroot/js/title-scene.js";

function recordingCanvas() {
    const rects = [];
    const context = {
        fillStyle: "",
        fillRect(x, y, width, height) { rects.push({ x, y, width, height, color: this.fillStyle }); },
    };
    return { rects, canvas: { width: 320, height: 180, getContext: () => context } };
}

test("the title picture fills the canvas with whole pixels inside its 320 × 180 grid", () => {
    const { rects, canvas } = recordingCanvas();
    drawTitleScene(canvas);

    assert.ok(rects.length > 500, "draws a detailed picture");
    for (const { x, y, width, height } of rects) {
        assert.ok([x, y, width, height].every(Number.isInteger), `whole pixels at ${x},${y}`);
        assert.ok(x >= 0 && y >= 0 && x + width <= 320 && y + height <= 180, `inside the canvas at ${x},${y}`);
    }
    // The sky starts at the top left corner and the lake reaches the bottom
    assert.ok(rects.some(r => r.x === 0 && r.y === 0 && r.width === 320));
    assert.ok(rects.some(r => r.y + r.height === 180 && r.width === 320));
});

test("the logo is drawn in its yellow letters", () => {
    const { rects, canvas } = recordingCanvas();
    drawTitleScene(canvas);

    // B, Y, T, E, B, A, I, T: 4 × 4 blocks in the logo yellow, centred at the top
    const logo = rects.filter(r => r.color === "#ffd23f" && r.width === 4 && r.height === 4);
    assert.ok(logo.length > 100);
    const left = Math.min(...logo.map(r => r.x));
    const right = Math.max(...logo.map(r => r.x + r.width));
    assert.ok(Math.abs((320 - right) - left) <= 1, "centred");
});

test("a canvas without a 2D context is reported", () => {
    assert.throws(() => drawTitleScene({ getContext: () => null }), /title picture/);
});
