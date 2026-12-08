// Paint the active lane behind the meter, float and fight on the native 320 × 180 pixel grid.
import { fillProfile } from "./pixel-landscape.js";

// These patches lie on open water in all four landscapes, away from the rod and central bite rings.
const waves = [
    [74, 106, 9], [114, 88, 6], [181, 85, 7], [47, 118, 12], [8, 136, 16],
    [86, 129, 10], [126, 145, 17], [173, 134, 11], [201, 111, 8],
    [49, 157, 19], [6, 170, 15], [95, 173, 21], [161, 161, 14],
];

function drawWaves(ctx, step, night, storm) {
    ctx.fillStyle = night ? "#526d83" : "#91b1b5";
    for (const [x, y, width] of waves) {
        // A short swell rises, drifts and falls back into the water.
        const phase = (step + x) % 12;
        const height = Math.min(phase, 12 - phase);
        const crest = x + Math.floor(phase / 2);
        ctx.fillRect(crest, y, width - height, 1);
        if (storm) {
            ctx.fillRect(crest + 3, y - 1, width - 4, 1);
            ctx.fillRect(crest + 5, y - 2, 3 + Math.floor(height / 2), 1);
        }
    }
}

function drawRain(ctx, step, night, windy) {
    ctx.fillStyle = night ? "#72859e" : "#a8c1ce";
    for (let i = 0; i < 56; i++) {
        // Stable lanes of drops keep movement coherent from one weather frame to the next.
        const fall = (i * 43 + (i % 7) ** 2 * 11 + step * 3) % 184;
        const x = (i * 71 + (i % 9) ** 2 * 7 + (windy ? Math.floor(fall / 3) : 0)) % 320;
        if (x > 132 && x < 188 && fall > 77 && fall < 118) continue;
        ctx.fillRect(x, fall - 4, 1, 2);
        ctx.fillRect(x + (windy ? 1 : 0), fall - 2, 1, 2);
    }
}

function drawSky(ctx, night, storm) {
    if (night) {
        ctx.fillStyle = "rgba(10, 23, 55, 0.73)";
        ctx.fillRect(0, 0, 320, 180);
        if (!storm) {
            ctx.fillStyle = "#b5c8d2";
            for (const [x, y] of [[16, 11], [47, 6], [92, 17], [148, 7], [221, 12], [278, 6], [305, 18]]) {
                ctx.fillRect(x, y, 1, 1);
            }
        }
    }
    if (storm) {
        ctx.fillStyle = night ? "rgba(29, 33, 54, 0.20)" : "rgba(51, 61, 81, 0.26)";
        ctx.fillRect(0, 0, 320, 180);
        fillProfile(ctx, night ? "#344059" : "#738293", 0,
            [[0, 21], [25, 16], [55, 17], [77, 11], [102, 14], [129, 9], [154, 11],
             [179, 6], [203, 12], [227, 11], [254, 21], [275, 19], [297, 25], [320, 22]]);
        fillProfile(ctx, night ? "#252f46" : "#566677", 0,
            [[0, 12], [25, 9], [48, 10], [72, 4], [104, 7], [133, 2], [166, 5],
             [191, 1], [215, 8], [238, 6], [267, 13], [290, 12], [310, 18], [320, 16]]);
    }
}

// The landscape and sky change only on observations. The active phase samples the weather
// clock itself, so no extra animation loop can advance a cast, write to USB or outlive the session.
export function createWeatherScene(canvas, paintLandscape) {
    const base = document.createElement("canvas");
    base.width = canvas.width;
    base.height = canvas.height;
    const baseCtx = base.getContext("2d");
    const frame = base.cloneNode();
    const frameCtx = frame.getContext("2d");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let night = false, rain = false, windy = false, storm = false;
    let lastStep = -1;
    paintLandscape(baseCtx);

    function currentStep() {
        return (rain || windy || storm) && !motion.matches ? Math.floor(performance.now() / 150) : 0;
    }

    return {
        setWeather(isDay, hasRain, hasWind, hasStorm) {
            night = !isDay;
            rain = hasRain;
            windy = hasWind;
            storm = hasStorm;
            paintLandscape(baseCtx);
            drawSky(baseCtx, night, storm);
            lastStep = -1;
        },
        changed: () => currentStep() !== lastStep,
        draw(ctx) {
            const step = currentStep();
            if (step !== lastStep) {
                frameCtx.drawImage(base, 0, 0);
                if (windy || storm) drawWaves(frameCtx, step, night, storm);
                if (rain) drawRain(frameCtx, step, night, windy);
                lastStep = step;
            }
            ctx.drawImage(frame, 0, 0);
        },
    };
}
