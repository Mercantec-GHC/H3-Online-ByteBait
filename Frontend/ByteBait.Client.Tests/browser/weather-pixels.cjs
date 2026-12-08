// Compare the rendered landscape and signals on the real game canvas in Chrome.
const assert = require("node:assert/strict");
const path = require("node:path");

// Sample the sky above the meter, rod and fight signals.
async function skyBrightness(canvas) {
    return canvas.evaluate(element => {
        const { data } = element.getContext("2d").getImageData(0, 0, 320, 16);
        let total = 0;
        for (let i = 0; i < data.length; i += 4) {
            total += data[i] * 0.21 + data[i + 1] * 0.72 + data[i + 2] * 0.07;
        }
        return total / (data.length / 4);
    });
}

// Identify each painted effect independently of the Blazor text and the renderer.
async function checkSceneWeather(canvas, { isDay, effects }) {
    await canvas.page().waitForFunction(({ element, day, rain, waves, storm }) => {
        const { data } = element.getContext("2d").getImageData(0, 0, 320, 180);
        let drops = 0, crests = 0, clouds = 0, sky = 0;
        for (let i = 0; i < data.length; i += 4) {
            const rgb = data[i] * 65536 + data[i + 1] * 256 + data[i + 2];
            if (rgb === 0x72859e || rgb === 0xa8c1ce) drops++;
            if (rgb === 0x526d83 || rgb === 0x91b1b5) crests++;
            if (rgb === 0x252f46 || rgb === 0x566677) clouds++;
            if (i < 320 * 16 * 4) sky += data[i + 1];
        }
        return (sky / (320 * 16) > 85) === day && (drops > 24) === rain
            && (crests > 24) === waves && (clouds > 200) === storm;
    }, { element: await canvas.elementHandle(), day: isDay, rain: effects.rain,
        waves: effects.windy || effects.storm, storm: effects.storm }, { timeout: 3500 });
}

// Compare the contours of the left bank with its own home card, even after the sky is tinted.
// The meter and fight cues are outside this crop. A few edges may be covered by passing drops.
async function shoreline(canvas) {
    return canvas.evaluate(el => {
        const { data, width } = el.getContext("2d").getImageData(0, 30, 70, 56);
        const changes = [];
        for (let i = width * 4; i < data.length; i += 4) {
            const above = i - width * 4;
            changes.push(data[i] + data[i + 1] + data[i + 2] - data[above] - data[above + 1] - data[above + 2]);
        }
        return changes;
    });
}

async function checkShoreline(canvas, reference) {
    const current = await shoreline(canvas);
    let edges = 0, matched = 0;
    reference.forEach((value, i) => {
        if (Math.abs(value) < 30) return;
        edges++;
        if (Math.sign(current[i]) === Math.sign(value)) matched++;
    });
    assert.ok(edges > 20 && matched / edges > 0.85, `shoreline matched ${matched}/${edges} edges`);
}

// Compare every RGB pixel outside the semicircular meter with the clear home card.
async function checkClearLandscape(canvas, preview) {
    const same = await canvas.evaluate((el, thumbnail) => {
        const pixels = c => c.getContext("2d").getImageData(0, 0, 320, 180).data;
        const game = pixels(el), home = pixels(thumbnail);
        for (let y = 0; y < 180; y++) {
            for (let x = 0; x < 320; x++) {
                const radius = Math.hypot(x - 160, y - 138);
                if (y <= 141 && radius >= 85 && radius <= 107) continue;
                const i = (y * 320 + x) * 4;
                if (game[i] !== home[i] || game[i + 1] !== home[i + 1] || game[i + 2] !== home[i + 2]) return false;
            }
        }
        return true;
    }, preview);
    assert.ok(same, "clear landscape matches its home artwork");
}

// Keep optional review screenshots outside the repository when running the Chrome suite.
async function captureWeather(canvas, name) {
    const directory = process.env.BYTEBAIT_WEATHER_SCREENSHOTS;
    if (directory) await canvas.screenshot({ path: path.join(directory, name + ".png") });
}

// Read the band a few pixels to either side of the visible black needle.
async function needleBand(canvas) {
    return canvas.evaluate(el => {
        const ctx = el.getContext("2d");
        function pixel(degrees) {
            const radians = (180 + degrees) * Math.PI / 180;
            const x = Math.round(160 + 96 * Math.cos(radians)), y = Math.round(138 + 96 * Math.sin(radians));
            const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
            return r * 65536 + g * 256 + b;
        }
        for (let angle = 0; angle <= 180; angle++) {
            if (pixel(angle) !== 0) continue;
            const band = pixel(angle > 175 ? angle - 5 : angle + 5);
            return ({ 0xed625d: "red", 0xf1c553: "yellow", 0x60bd82: "green" })[band];
        }
        return null;
    });
}

async function movingMarks(canvas) {
    return canvas.evaluate(el => {
        const ctx = el.getContext("2d");
        function positions(y, height, ink) {
            const { data } = ctx.getImageData(0, y, 320, height);
            const hits = [];
            for (let i = 0; i < data.length; i += 4) {
                if (data[i] * 65536 + data[i + 1] * 256 + data[i + 2] === ink) hits.push(i / 4);
            }
            return hits.join(",");
        }
        return { rain: positions(0, 25, 0x72859e), waves: positions(145, 35, 0x526d83) };
    });
}

module.exports = { skyBrightness, checkSceneWeather, shoreline, checkShoreline, checkClearLandscape, captureWeather, needleBand, movingMarks };
