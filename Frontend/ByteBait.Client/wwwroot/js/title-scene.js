/**
 * The start page's title picture: a retro sunset over the lake with the BYTEBAIT logo, hooks on their lines,
 * fish and a fisherman on the jetty. Everything is drawn on the game's own 320 × 180 pixel grid with whole
 * pixels, so it scales up crisp like the game. It is one still frame: nothing moves.
 */
const width = 320;
const height = 180;
const horizonY = 104;

const ink = "#1a1423";

// ---------- Small helpers ----------

/** Draws a sprite: one string per row, one character per pixel. "." is transparent. */
function drawSprite(context, rows, palette, x, y, scale = 1) {
    for (const [row, line] of rows.entries()) {
        for (const [column, key] of [...line].entries()) {
            if (key === ".") continue;
            context.fillStyle = palette[key];
            context.fillRect(x + column * scale, y + row * scale, scale, scale);
        }
    }
}

/** Plots a line of whole pixels between two points. */
function drawPixelLine(context, color, x1, y1, x2, y2) {
    context.fillStyle = color;
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    for (let i = 0; i <= steps; i++) {
        const t = i / (steps || 1);
        context.fillRect(Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t), 1, 1);
    }
}

// ---------- Sky, sun and lake ----------

function drawSky(context) {
    // Bands from night at the top to a warm glow at the horizon
    const bands = [
        [0, "#1b1035"], [18, "#26144a"], [34, "#3b1f5c"], [50, "#5a2465"],
        [64, "#7e2c6a"], [76, "#a8386b"], [86, "#d4506a"], [96, "#f07c5e"],
    ];
    for (const [index, [top, color]] of bands.entries()) {
        const bottom = bands[index + 1]?.[0] ?? horizonY;
        context.fillStyle = color;
        context.fillRect(0, top, width, bottom - top);
    }

    context.fillStyle = "#f6e7c1";
    for (const [x, y] of [
        [8, 6], [30, 18], [52, 4], [118, 44], [140, 50], [176, 8], [206, 40],
        [252, 6], [276, 22], [300, 10], [314, 34], [12, 40], [96, 50],
    ]) {
        context.fillRect(x, y, 1, 1);
    }
    // Two brighter stars with a little cross
    for (const [x, y] of [[262, 30], [24, 28]]) {
        context.fillRect(x - 1, y, 3, 1);
        context.fillRect(x, y - 1, 1, 3);
    }
}

// A big striped sun sinking behind the lake, cut by gaps that grow towards the horizon
function drawSun(context) {
    const centerX = 240;
    const radius = 34;
    const gaps = [[90, 1], [95, 2], [99, 2], [102, 2]];
    for (let y = horizonY - radius; y < horizonY; y++) {
        if (gaps.some(([gapY, size]) => y >= gapY && y < gapY + size)) continue;
        const half = Math.round(Math.sqrt(radius * radius - (horizonY - y) ** 2));
        context.fillStyle = y < 80 ? "#ffd23f" : y < 92 ? "#ffad3b" : "#ff7f3f";
        context.fillRect(centerX - half, y, half * 2, 1);
    }
}

function drawHills(context) {
    context.fillStyle = "#2b1840";
    const profile = [[0, 94], [30, 90], [64, 95], [100, 92], [140, 98], [170, 99], [200, 101], [320, 101]];
    for (let i = 1; i < profile.length; i++) {
        const [x1, y1] = profile[i - 1];
        const [x2, y2] = profile[i];
        for (let x = x1; x < x2; x++) {
            const y = Math.round(y1 + (y2 - y1) * (x - x1) / (x2 - x1));
            context.fillRect(x, y, 1, horizonY - y);
        }
    }
}

function drawLake(context) {
    const bands = [[horizonY, "#3a2a5e"], [112, "#22365e"], [126, "#173452"], [146, "#112a44"]];
    for (const [index, [top, color]] of bands.entries()) {
        const bottom = bands[index + 1]?.[0] ?? height;
        context.fillStyle = color;
        context.fillRect(0, top, width, bottom - top);
    }

    // The sun's reflection: broken orange strokes that narrow with depth
    for (const [y, half, color] of [
        [106, 30, "#ff7f3f"], [109, 26, "#ffad3b"], [113, 22, "#ff7f3f"], [118, 18, "#ffad3b"],
        [124, 14, "#ff7f3f"], [131, 10, "#f07c5e"], [139, 7, "#d4506a"], [148, 4, "#a8386b"],
    ]) {
        context.fillStyle = color;
        context.fillRect(240 - half, y, half - 3, 1);
        context.fillRect(243, y, half - 3, 1);
    }

    context.fillStyle = "#4c6a99";
    for (const [x, y, w] of [
        [10, 110, 18], [60, 116, 12], [140, 108, 22], [176, 121, 10], [290, 112, 20],
        [22, 138, 14], [130, 150, 18], [280, 140, 16], [190, 166, 20], [60, 170, 12],
    ]) {
        context.fillRect(x, y, w, 1);
    }
}

// ---------- The logo ----------

const letters = {
    B: ["1111.", "1...1", "1...1", "1111.", "1...1", "1...1", "1111."],
    Y: ["1...1", "1...1", ".1.1.", "..1..", "..1..", "..1..", "..1.."],
    T: ["11111", "..1..", "..1..", "..1..", "..1..", "..1..", "..1.."],
    E: ["11111", "1....", "1....", "1111.", "1....", "1....", "11111"],
    A: [".111.", "1...1", "1...1", "11111", "1...1", "1...1", "1...1"],
    I: ["11111", "..1..", "..1..", "..1..", "..1..", "..1..", "11111"],
};

function drawWord(context, word, x, y, scale, color) {
    for (const [index, letter] of [...word].entries()) {
        drawSprite(context, letters[letter], { 1: color }, x + index * 6 * scale, y, scale);
    }
}

/** BYTEBAIT in chunky pixels with a two-step drop shadow and a light top edge on each block. */
function drawLogo(context) {
    const scale = 4;
    const word = "BYTEBAIT";
    const wordWidth = word.length * 6 * scale - scale;
    const x = Math.round((width - wordWidth) / 2);
    const y = 10;
    drawWord(context, word, x + 3, y + 3, scale, ink);
    drawWord(context, word, x + 2, y + 2, scale, "#e8572a");
    drawWord(context, word, x, y, scale, "#ffd23f");

    // A light line along the top of each letter row for a little shine
    context.fillStyle = "#fff3b0";
    for (const [index, letter] of [...word].entries()) {
        for (const [row, line] of letters[letter].entries()) {
            for (const [column, key] of [...line].entries()) {
                const above = letters[letter][row - 1]?.[column];
                if (key === "1" && above !== "1") {
                    context.fillRect(x + index * 6 * scale + column * scale, y + row * scale, scale, 1);
                }
            }
        }
    }
}

// ---------- Hooks and fish ----------

const hook = [
    "..kk.",
    ".k..k",
    "..kk.",
    "..s..",
    "..s..",
    "..s..",
    "..s..",
    "..s..",
    "s.s..",
    "sss..",
    ".s...",
];
const hookColors = { k: "#c8d3dc", s: "#e3eaf0" };

function drawHangingHook(context, x, lineEnd, scale = 2) {
    const lineX = x + Math.floor(2.5 * scale);
    drawPixelLine(context, "#c9b8ff", lineX, 0, lineX, lineEnd);
    drawSprite(context, hook, hookColors, x, lineEnd + 1, scale);
}

// A fish facing left: o body, u darker back and fins, k outline
const fish = [
    "....kkkk....",
    "..kkuuuukk.k",
    ".kkooooouk.k",
    ".kooooooukkk",
    "..kkoooouk.k",
    "....kkkk....",
];

function drawFish(context, x, y, body, back, scale = 1) {
    drawSprite(context, fish, { k: ink, o: body, u: back }, x, y, scale);
    context.fillStyle = "#ffffff";
    context.fillRect(x + 2 * scale, y + 2 * scale, scale, scale);
}

function drawJumpingFish(context) {
    drawFish(context, 186, 92, "#7fd1ae", "#3e9c7a", 2);
    // The splash where it left the water
    context.fillStyle = "#c9e4ff";
    for (const [x, y, w] of [[188, 107, 4], [200, 106, 6], [212, 107, 3], [194, 104, 1], [206, 103, 1]]) {
        context.fillRect(x, y, w, 1);
    }
}

// ---------- The fisherman ----------

// Facing right on the jetty, cap with the brim forward, sunglasses, beard and a yellow chest stripe
const fisherman = [
    "......kkkkkk........",
    ".....kccccccck......",
    "....kccccccccckkk...",
    "....kcccccccccccck..",
    "....kkkkkkkkkkkkk...",
    "....khhssssssk......",
    "....khkgggggggk.....",
    "....khsgwggwgsk.....",
    "....khsssssssk......",
    "....khhhhhhhhk......",
    ".....khhhhhhk.......",
    "......kssssk........",
    "...kkjjjjjjjjkk.....",
    "..kjjjjjjjjjjjjk....",
    "..kjJjjyyjjjjjjjsk..",
    "..kjJjjyyjjjjjjjssk.",
    "..kjJjjjjjjjjjjkkk..",
    "..kjJjjjjjjjjjjk....",
    "..kssjjjjjjjjjjk....",
    "...kkjjjjjjjjjk.....",
    "....kkkkkkkkkkk.....",
    "....kpppppppppk.....",
    "....kppppkppppk.....",
    "....kppppkppppk.....",
    "....kppppkppppk.....",
    "....kppppkppppk.....",
    "....kppppkppppk.....",
    "...kbbbbbkbbbbbk....",
    "...kbbbbbkbbbbbbk...",
    "...kkkkkkkkkkkkkk...",
];
const fishermanColors = {
    k: ink, c: "#d7263d", h: "#6b4226", s: "#e0a072", g: "#111111", w: "#9fe8ff",
    j: "#2a6f97", J: "#1d4e6b", y: "#ffd23f", p: "#3d3b5c", b: "#5a3a22",
};

const fishermanScale = 2;

function drawJetty(context) {
    const top = 130;
    context.fillStyle = "#5a3a22";
    context.fillRect(0, top, 112, 5);
    context.fillStyle = "#7a5233";
    context.fillRect(0, top, 112, 1);
    context.fillStyle = ink;
    for (let x = 8; x < 112; x += 12) context.fillRect(x, top + 1, 1, 4);
    // Posts down into the water, with their reflections
    for (const x of [10, 52, 100]) {
        context.fillStyle = "#3e2817";
        context.fillRect(x, top + 5, 4, 22);
        context.fillStyle = "#2a2a4a";
        context.fillRect(x, top + 28, 4, 1);
        context.fillRect(x + 1, top + 31, 2, 1);
    }
}

function drawFisherman(context) {
    const x = 30;
    const y = 130 - fisherman.length * fishermanScale;
    drawSprite(context, fisherman, fishermanColors, x, y, fishermanScale);

    // The rod from his hands up over the lake, with the line down to a red float
    const handX = x + 18 * fishermanScale;
    const handY = y + 15 * fishermanScale;
    const tipX = 150;
    const tipY = 62;
    for (const [dy, color] of [[2, ink], [1, "#c9a227"], [0, "#e8c547"]]) {
        drawPixelLine(context, color, handX, handY + dy, tipX, tipY + dy);
    }
    drawPixelLine(context, "#e3eaf0", tipX, tipY + 1, 160, 124);
    context.fillStyle = "#ff4f4f";
    context.fillRect(159, 121, 3, 3);
    context.fillStyle = "#ffffff";
    context.fillRect(159, 124, 3, 2);
    context.fillStyle = "#4c6a99";
    context.fillRect(154, 127, 13, 1);
}

/** Paints the whole title picture. Coordinates are native pixels on the 320 × 180 canvas. */
export function drawTitleScene(canvas) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to draw the title picture.");

    drawSky(context);
    drawSun(context);
    drawHills(context);
    drawLake(context);
    // One fish already caught: its mouth sits in the bend of the left hook
    drawFish(context, 12, 45, "#ff9f5a", "#d0603a", 2);
    drawHangingHook(context, 10, 28);
    drawHangingHook(context, 286, 40);
    drawHangingHook(context, 302, 20);
    drawLogo(context);
    drawFish(context, 224, 146, "#8fb8ff", "#4a74c9", 2);
    drawFish(context, 120, 160, "#ffd23f", "#c79a1f", 2);
    drawJumpingFish(context);
    drawJetty(context);
    drawFisherman(context);
}
