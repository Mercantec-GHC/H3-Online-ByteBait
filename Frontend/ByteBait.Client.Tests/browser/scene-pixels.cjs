// Search small canvas regions so a landmark can move a few pixels without breaking a scene test.
const assert = require("node:assert/strict");

const hands = [
    ["forward hand", 240, 120, 32, 18, 0xdd9e77],
    ["supporting hand", 252, 156, 31, 16, 0xdd9e77],
];
const harbour = [
    ["Fiskerstræde shed", 0, 40, 100, 25, 0xa65340],
    ["timber quay", 0, 84, 36, 34, 0x695a4c],
    ...hands,
];
const sea = [
    ["open horizon to the left", 5, 57, 55, 6, 0x829eaa],
    ["open horizon in the middle", 170, 57, 35, 6, 0x829eaa],
    ["wooded headland on the right", 265, 41, 55, 18, 0x536f68],
    ...hands,
];

async function assertSceneDetails(page, regions) {
    const missing = await page.locator("canvas").evaluate((canvas, regions) => {
        const context = canvas.getContext("2d");
        return regions.filter(([, x, y, w, h, color]) => {
            const { data } = context.getImageData(x, y, w, h);
            for (let i = 0; i < data.length; i += 4) {
                if (((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) === color) return false;
            }
            return true;
        }).map(([name]) => name);
    }, regions);
    assert.deepEqual(missing, [], "missing details on the canvas: " + missing.join(", "));
}

module.exports = { assertSceneDetails, harbour, sea };
