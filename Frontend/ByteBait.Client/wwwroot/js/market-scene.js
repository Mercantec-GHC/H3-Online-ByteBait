/**
 * The hub's picture: a harbour fish market with three stalls (fish, bait and rods), their sellers and people
 * walking on the cobbles. Drawn on the game's 320 × 180 pixel grid in whole pixels, like the lake and the
 * title picture, so it scales up crisp. One still frame: nothing moves.
 */
const width = 320;
const height = 180;
const ink = "#1a1423";

// ---------- Helpers ----------

/** Draws a sprite: one string per row, one character per pixel. "." is transparent. */
function drawSprite(context, rows, palette, x, y, scale = 1) {
    for (const [row, line] of rows.entries()) {
        for (const [column, key] of [...line].entries()) {
            if (key === "." || palette[key] === undefined) continue;
            context.fillStyle = palette[key];
            context.fillRect(x + column * scale, y + row * scale, scale, scale);
        }
    }
}

function rect(context, color, x, y, w, h) {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
}

// A tiny 3 × 5 font for the stall signs
const glyphs = {
    F: ["111", "1..", "11.", "1..", "1.."],
    I: ["111", ".1.", ".1.", ".1.", "111"],
    S: ["111", "1..", "111", "..1", "111"],
    H: ["1.1", "1.1", "111", "1.1", "1.1"],
    B: ["11.", "1.1", "11.", "1.1", "11."],
    A: [".1.", "1.1", "111", "1.1", "1.1"],
    T: ["111", ".1.", ".1.", ".1.", ".1."],
    R: ["11.", "1.1", "11.", "1.1", "1.1"],
    O: ["111", "1.1", "1.1", "1.1", "111"],
    D: ["11.", "1.1", "1.1", "1.1", "11."],
};

function drawText(context, text, centerX, y, scale, color) {
    const textWidth = text.length * 4 * scale - scale;
    let x = Math.round(centerX - textWidth / 2);
    for (const letter of text) {
        drawSprite(context, glyphs[letter], { 1: color }, x, y, scale);
        x += 4 * scale;
    }
}

// ---------- Background: sky, gulls and the harbour houses ----------

function drawSky(context) {
    for (const [top, color] of [[0, "#7ec8e3"], [14, "#94d3e8"], [28, "#aadced"], [40, "#c1e6f0"]]) {
        rect(context, color, 0, top, width, 60 - top);
    }
    // Two puffy clouds
    for (const [x, y] of [[30, 8], [214, 14]]) {
        rect(context, "#ffffff", x + 4, y, 18, 3);
        rect(context, "#ffffff", x, y + 3, 30, 4);
        rect(context, "#e3f2f7", x + 2, y + 7, 26, 1);
    }
    // Gulls: small "v" shapes
    context.fillStyle = "#ffffff";
    for (const [x, y] of [[120, 10], [134, 6], [282, 26], [96, 22]]) {
        context.fillRect(x, y, 2, 1);
        context.fillRect(x + 2, y + 1, 1, 1);
        context.fillRect(x + 3, y, 2, 1);
        context.fillStyle = ink;
        context.fillRect(x + 2, y + 1, 1, 1);
        context.fillStyle = "#ffffff";
    }
}

// A row of tall, coloured harbour houses with gables, like an old fishing town
function drawHouses(context) {
    const houses = [
        [0, 30, 26, "#d9534f"], [26, 24, 22, "#f0ad4e"], [48, 34, 24, "#5bc0de"], [72, 26, 22, "#e8e1c9"],
        [94, 32, 26, "#6f9e5a"], [120, 22, 22, "#c96f9e"], [142, 30, 26, "#f0ad4e"], [168, 26, 22, "#d9534f"],
        [190, 34, 24, "#e8e1c9"], [214, 24, 22, "#5b8fd9"], [236, 30, 26, "#f6d55c"], [262, 26, 22, "#6f9e5a"],
        [284, 32, 36, "#c96f9e"],
    ];
    for (const [x, top, w, color] of houses) {
        rect(context, color, x, top, w, 64 - top);
        // A stepped gable roof
        const middle = x + Math.floor(w / 2);
        for (let step = 0; step < 6; step++) {
            rect(context, "#6b3b2a", middle - (6 - step) * 2, top - 1 - step, (6 - step) * 4, 1);
        }
        rect(context, ink, x, top, 1, 64 - top);
        // Windows
        for (let wy = top + 5; wy < 58; wy += 9) {
            for (let wx = x + 4; wx + 4 <= x + w - 2; wx += 8) {
                rect(context, "#2d4a5e", wx, wy, 4, 5);
                rect(context, "#ffffff", wx, wy, 4, 1);
            }
        }
    }
}

// Bunting across the market, in the awning colours
function drawBunting(context) {
    const colors = ["#e63946", "#ffd23f", "#2a6fdb", "#3fae5a"];
    for (let x = 0; x < width; x += 8) {
        const sag = Math.round(3 * Math.sin((x / width) * Math.PI * 3));
        const y = 44 + Math.abs(sag);
        rect(context, "#3a2a20", x, y, 8, 1);
        context.fillStyle = colors[(x / 8) % colors.length];
        context.fillRect(x + 1, y + 1, 5, 1);
        context.fillRect(x + 2, y + 2, 3, 1);
        context.fillRect(x + 3, y + 3, 1, 1);
    }
}

// The harbour behind the market, seen between the stalls
function drawHarbour(context) {
    rect(context, "#3f7fa6", 0, 64, width, 56);
    rect(context, "#5a9cc2", 0, 64, width, 3);
    context.fillStyle = "#77b4d6";
    for (const [x, y, w] of [[4, 72, 10], [104, 76, 8], [108, 90, 6], [206, 74, 8], [210, 88, 6], [300, 80, 12], [104, 104, 8], [208, 102, 8]]) {
        context.fillRect(x, y, w, 1);
    }
    // A little fishing boat in the gap between the first two stalls
    rect(context, ink, 103, 81, 12, 1);
    rect(context, "#e63946", 104, 82, 10, 3);
    rect(context, "#f5f1e6", 105, 85, 8, 1);
    rect(context, "#f5f1e6", 108, 74, 1, 7);
    rect(context, "#ffd23f", 109, 75, 3, 4);
    // The quay edge in front of the water
    rect(context, "#7d7163", 0, 116, width, 4);
    rect(context, "#5f5548", 0, 119, width, 1);
}

// ---------- Ground ----------

function drawCobbles(context) {
    rect(context, "#a39684", 0, 120, width, height - 120);
    rect(context, "#8d806f", 0, 120, width, 2);
    context.fillStyle = "#857867";
    for (let y = 124, row = 0; y + 6 <= height; y += 6, row++) {
        context.fillRect(0, y + 5, width, 1);
        for (let x = (row % 2) * 6; x < width; x += 12) context.fillRect(x, y, 1, 5);
    }
    // A few lighter stones
    context.fillStyle = "#b8ab98";
    for (const [x, y] of [[20, 131], [74, 143], [140, 137], [190, 155], [250, 131], [296, 149], [110, 167], [36, 161]]) {
        context.fillRect(x, y, 6, 1);
    }
}

// ---------- People ----------

// A person seen from the front. a = apron (shirt colour when there is none).
const person = [
    "..kkkkkk..",
    ".khhhhhhk.",
    ".kshhhhsk.",
    ".kssssssk.",
    ".kskssksk.",
    ".kssssssk.",
    "..kssssk..",
    "...kssk...",
    ".kkttttkk.",
    "kttttttttk",
    "kttttttttk",
    "kttaaaattk",
    "kttaaaattk",
    "kstaaaatsk",
    ".ktaaaatk.",
    ".kppppppk.",
    ".kppppppk.",
    ".kppkkppk.",
    ".kpk..kpk.",
    ".kpk..kpk.",
    ".kbk..kbk.",
    "kbbk..kbbk",
    "kkkk..kkkk",
];
const cap = ["..kkkkkk..", ".kcccccck.", "kccccccccck"];
const beanie = ["...kkkk...", "..kcccck..", ".kccccccк.".replace("к", "k")];

function drawPerson(context, x, feetY, look) {
    const y = feetY - person.length;
    drawSprite(context, person, {
        k: ink, h: look.hair, s: look.skin, t: look.shirt, a: look.apron ?? look.shirt,
        p: look.pants, b: look.shoes ?? "#3a2a20",
    }, x, y);
    if (look.hat === "cap") drawSprite(context, cap, { k: ink, c: look.hatColor }, x, y - 1);
    if (look.hat === "beanie") drawSprite(context, beanie, { k: ink, c: look.hatColor }, x, y - 2);
    return y;
}

// ---------- Stalls ----------

// The sellers stand behind the counter, so only their head, shoulders and apron show above it
const vendorFeetY = 106;

const smallFish = [".kkkk.k", "koooookk", ".kkkk.k"];

function drawSmallFish(context, x, y, color) {
    drawSprite(context, smallFish, { k: ink, o: color }, x, y);
}

function drawAwning(context, x, w, top, colorA, colorB) {
    for (let sx = 0; sx < w; sx += 6) {
        const color = (sx / 6) % 2 === 0 ? colorA : colorB;
        rect(context, color, x + sx, top, Math.min(6, w - sx), 14);
        // Scalloped edge
        rect(context, color, x + sx + 1, top + 14, Math.min(4, w - sx - 1), 1);
        rect(context, color, x + sx + 2, top + 15, Math.min(2, w - sx - 2), 1);
    }
    rect(context, ink, x, top - 1, w, 1);
    rect(context, "rgba(0, 0, 0, 0.18)", x, top + 11, w, 3);
}

function drawStall(context, x, w, sign, colorA, colorB) {
    const awningTop = 64;
    // The dark inside of the stall
    rect(context, "#4a3326", x + 2, awningTop + 14, w - 4, 30);
    // Poles
    rect(context, "#6b4a33", x + 1, awningTop + 14, 3, 44);
    rect(context, "#6b4a33", x + w - 4, awningTop + 14, 3, 44);
    drawAwning(context, x, w, awningTop, colorA, colorB);
    // The sign board on top
    const signWidth = sign.length * 8 + 6;
    const signX = Math.round(x + w / 2 - signWidth / 2);
    rect(context, ink, signX - 1, awningTop - 15, signWidth + 2, 14);
    rect(context, "#8a5a33", signX, awningTop - 14, signWidth, 12);
    rect(context, "#a8743f", signX, awningTop - 14, signWidth, 1);
    drawText(context, sign, x + w / 2, awningTop - 11, 2, "#fff3b0");
}

function drawCounter(context, x, w) {
    const top = 104;
    rect(context, ink, x + 3, top - 1, w - 6, 1);
    rect(context, "#c08a50", x + 3, top, w - 6, 3);
    rect(context, "#8a5a33", x + 3, top + 3, w - 6, 15);
    context.fillStyle = "#6b4426";
    for (let px = x + 10; px < x + w - 6; px += 10) context.fillRect(px, top + 4, 1, 13);
    rect(context, "#5a3a22", x + 3, top + 17, w - 6, 1);
}

function drawFishStall(context, x, w) {
    drawStall(context, x, w, "FISH", "#e63946", "#f5f1e6");
    drawPerson(context, x + w / 2 - 5, vendorFeetY, {
        hair: "#2b2b2b", skin: "#c68642", shirt: "#ffffff", apron: "#2a6fdb", pants: "#333344", hat: "cap", hatColor: "#2a6fdb",
    });
    drawCounter(context, x, w);
    // Ice with fish on it
    rect(context, "#e8f6ff", x + 6, 100, w - 12, 4);
    rect(context, "#bfe3f5", x + 6, 103, w - 12, 1);
    const colors = ["#8fb8ff", "#ff9f5a", "#c0c8d0", "#7fd1ae", "#ffd23f", "#c0c8d0", "#8fb8ff", "#ff9f5a"];
    for (let i = 0; i * 10 + 8 < w - 12; i++) drawSmallFish(context, x + 8 + i * 10, 98 + (i % 2), colors[i % colors.length]);
    // A price tag
    rect(context, "#ffffff", x + w - 18, 108, 10, 6);
    rect(context, ink, x + w - 16, 110, 6, 1);
    rect(context, ink, x + w - 16, 112, 4, 1);
}

function drawBaitStall(context, x, w) {
    drawStall(context, x, w, "BAIT", "#2a6fdb", "#f5f1e6");
    drawPerson(context, x + w / 2 - 5, vendorFeetY, {
        hair: "#e3c26a", skin: "#f1c49a", shirt: "#3fae5a", apron: "#8a5a33", pants: "#3d3b5c", hat: "beanie", hatColor: "#e63946",
    });
    drawCounter(context, x, w);
    // Tins and jars of bait
    for (let i = 0, bx = x + 8; bx + 8 < x + w - 6; i++, bx += 11) {
        const lid = ["#e63946", "#ffd23f", "#3fae5a", "#2a6fdb"][i % 4];
        rect(context, ink, bx - 1, 95, 9, 9);
        rect(context, "#d8d0bc", bx, 96, 7, 8);
        rect(context, lid, bx, 95, 7, 2);
        rect(context, "#b5654a", bx + 2, 99, 3, 3);
    }
}

function drawRodStall(context, x, w) {
    drawStall(context, x, w, "RODS", "#3fae5a", "#f5f1e6");
    // Rods leaning against the back of the stall
    for (const [rx, color] of [[x + 10, "#c9a227"], [x + 16, "#e63946"], [x + w - 20, "#2a6fdb"], [x + w - 14, "#c9a227"]]) {
        rect(context, color, rx, 70, 1, 36);
        rect(context, "#c8d3dc", rx - 1, 96, 3, 3);
    }
    drawPerson(context, x + w / 2 - 5, vendorFeetY, {
        hair: "#8a4b2a", skin: "#e0a072", shirt: "#f0ad4e", apron: "#3d3b5c", pants: "#2b2b3a",
    });
    drawCounter(context, x, w);
    // Reels and a box of hooks on the counter
    for (const rx of [x + 10, x + 24, x + 38]) {
        rect(context, ink, rx - 1, 97, 8, 7);
        rect(context, "#c8d3dc", rx, 98, 6, 5);
        rect(context, "#7d8b99", rx + 2, 99, 2, 3);
    }
    rect(context, ink, x + w - 26, 97, 16, 7);
    rect(context, "#ffd23f", x + w - 25, 98, 14, 5);
}

// ---------- The crowd and things on the ground ----------

function drawCrate(context, x, y) {
    rect(context, ink, x - 1, y - 1, 22, 13);
    rect(context, "#a8743f", x, y, 20, 11);
    rect(context, "#8a5a33", x, y + 5, 20, 1);
    for (const [fx, color] of [[1, "#c0c8d0"], [8, "#8fb8ff"], [13, "#c0c8d0"]]) drawSmallFish(context, x + fx, y - 3, color);
}

function drawBarrel(context, x, y) {
    rect(context, ink, x - 1, y - 1, 14, 18);
    rect(context, "#8a5a33", x, y, 12, 16);
    rect(context, "#5a3a22", x, y + 3, 12, 1);
    rect(context, "#5a3a22", x, y + 12, 12, 1);
    rect(context, "#a8743f", x + 3, y, 2, 16);
}

const dog = [
    "k.......kk",
    "kk.....kook",
    ".kkkkkkkoko",
    ".kooooooook",
    ".kok...kok.",
    ".kk....kk..",
];

const gull = [
    "..kkk..",
    ".kwwwko",
    "kwwwwk.",
    ".kggk..",
    "..k.k..",
];

function drawCrowd(context) {
    drawCrate(context, 6, 150);
    drawBarrel(context, 300, 142);
    // A gull waiting by the crate for a fish
    drawSprite(context, gull, { k: ink, w: "#ffffff", g: "#c8d3dc", o: "#ffad3b" }, 30, 145);

    drawPerson(context, 46, 170, { hair: "#6b4226", skin: "#e0a072", shirt: "#d7263d", pants: "#3d3b5c", hat: "cap", hatColor: "#1d4e6b" });
    // A happy customer walking off with a fish
    drawPerson(context, 98, 160, { hair: "#111111", skin: "#8d5524", shirt: "#f6d55c", pants: "#2a6f97" });
    drawSmallFish(context, 107, 148, "#8fb8ff");
    drawPerson(context, 150, 172, { hair: "#c9a227", skin: "#f1c49a", shirt: "#7e2c6a", pants: "#2b2b3a", hat: "beanie", hatColor: "#3fae5a" });
    drawSprite(context, dog, { k: ink, o: "#c08a50" }, 164, 166);
    drawPerson(context, 208, 158, { hair: "#a8a8a8", skin: "#e0a072", shirt: "#2a6fdb", pants: "#5a3a22" });
    drawPerson(context, 262, 168, { hair: "#e3c26a", skin: "#c68642", shirt: "#3fae5a", pants: "#3d3b5c", hat: "cap", hatColor: "#e63946" });
}

/** Paints the whole market. Coordinates are native pixels on the 320 × 180 canvas. */
export function drawMarketScene(canvas) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to draw the fish market.");

    drawSky(context);
    drawHouses(context);
    drawHarbour(context);
    drawBunting(context);
    drawCobbles(context);
    drawFishStall(context, 8, 96);
    drawBaitStall(context, 114, 92);
    drawRodStall(context, 216, 96);
    drawCrowd(context);
}
