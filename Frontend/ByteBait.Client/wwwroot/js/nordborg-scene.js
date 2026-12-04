/**
 * The daylight view from Nordborg Søpark towards the castle. All shapes use
 * the game's native 320 × 180 pixel grid. The float is a separate layer.
 */
import { drawFishingRod } from "./fishing-rod.js";

// The sky in clear weather, under rain clouds and in a storm (S3.4). The weather layer below adds the rest.
const skies = {
    clear: { sky: "#accfd9", haze: "#d2dfcf", cloud: "#e7ead7" },
    rain: { sky: "#8f9fa5", haze: "#aab4ae", cloud: "#c4c9c1" },
    storm: { sky: "#4a5560", haze: "#5e6a70", cloud: "#7a8489" },
};
const hill = "#84a596", meadow = "#a7b482", willow = "#758f71";
const leaves = "#517563", shade = "#345955", reeds = "#9d9f71";
const shallows = "#82a99e", water = "#497a80", deep = "#3d6972";
const reflectedTrees = "#587f78", glint = "#aac2ae";
const roof = "#ad694f", plaster = "#e4d9b6";

// Join landmarks with a stepped outline and fill to a common shoreline or eave.
// Putting the baseline above the outline draws the banks' reflections instead.
function fillProfile(context, color, baseline, points) {
    context.fillStyle = color;
    for (let i = 1; i < points.length; i++) {
        const [left, fromY] = points[i - 1];
        const [right, toY] = points[i];
        for (let x = left; x < right; x++) {
            const y = fromY + Math.round((toY - fromY) * (x - left) / (right - left));
            context.fillRect(x, Math.min(y, baseline), 1, Math.abs(baseline - y));
        }
    }
}

// Broken horizontal strokes suggest clouds, reed beds and movement on the lake.
function drawStrokes(context, color, strokes) {
    context.fillStyle = color;
    for (const [x, y, width] of strokes) context.fillRect(x, y, width, 1);
}

function drawFoliage(context, color, clusters) {
    context.fillStyle = color;
    for (const [x, y, width] of clusters) {
        context.fillRect(x + 2, y, width - 4, 1);
        context.fillRect(x, y + 1, width, 2);
        context.fillRect(x + 1, y + 3, width - 3, 1);
    }
}

function drawCastle(context) {
    // The round tower and the long, low wing share a warm facade. Trees
    // overlap the lower storey as they do in the view across the water.
    context.fillStyle = plaster;
    context.fillRect(80, 46, 9, 19);
    context.fillRect(89, 54, 31, 11);
    fillProfile(context, roof, 55, [[87, 54], [93, 48], [115, 48], [121, 55]]);
    fillProfile(context, roof, 47, [[79, 46], [82, 41], [84, 36], [85, 36], [87, 41], [90, 47]]);
    context.fillStyle = shade;
    context.fillRect(84, 33, 1, 4);
    drawStrokes(context, shade, [[79, 47, 11], [90, 55, 31]]);
    for (const x of [82, 86, 93, 98, 103, 108, 113, 118]) context.fillRect(x, 59, 1, 3);
    context.fillRect(83, 50, 2, 3);
    context.fillStyle = plaster;
    for (const x of [96, 104, 112]) context.fillRect(x, 52, 2, 2);
}

/** Paint one complete background. The centre stays quiet around the float at (160, 108). */
function drawNordborgBackground(context, { sky, haze, cloud } = skies.clear) {
    context.fillStyle = sky;
    context.fillRect(0, 0, 320, 74);
    fillProfile(context, haze, 74, [[0, 55], [50, 53], [111, 58], [162, 49], [220, 50], [269, 42], [320, 46]]);
    fillProfile(context, cloud, 20, [
        [133, 20], [144, 18], [152, 18], [156, 16], [166, 16], [171, 12],
        [179, 12], [183, 15], [193, 15], [197, 18], [205, 18], [214, 20],
    ]);
    drawStrokes(context, haze, [[129, 21, 46], [182, 21, 34], [218, 22, 11], [18, 33, 23], [45, 32, 13]]);

    // A low gap between the wooded banks opens the view across the lake.
    fillProfile(context, hill, 74, [
        [0, 48], [37, 49], [67, 55], [94, 51], [128, 58], [148, 55], [168, 60],
        [197, 57], [218, 51], [240, 53], [267, 45], [295, 50], [320, 41],
    ]);
    fillProfile(context, meadow, 74, [
        [0, 69], [120, 66], [155, 63], [177, 66], [195, 65], [222, 58], [252, 56], [320, 64],
    ]);
    fillProfile(context, willow, 73, [
        [0, 36], [6, 33], [12, 34], [16, 31], [22, 31], [28, 36], [34, 37], [39, 44],
        [47, 41], [51, 42], [54, 38], [61, 37], [67, 43], [72, 42], [79, 49],
        [92, 50], [111, 57], [127, 54], [132, 51], [138, 53], [143, 52], [150, 61], [162, 69],
    ]);
    drawCastle(context);
    fillProfile(context, leaves, 74, [
        [0, 45], [5, 40], [12, 38], [18, 41], [23, 39], [29, 44], [34, 43], [40, 51],
        [45, 49], [51, 51], [57, 46], [62, 47], [68, 54], [73, 53], [79, 57], [82, 63],
        [89, 65], [93, 63], [103, 65], [116, 63], [121, 57], [125, 56], [130, 59],
        [134, 57], [139, 60], [145, 60], [152, 66], [159, 67], [165, 71], [172, 74],
    ]);
    fillProfile(context, willow, 74, [
        [217, 74], [230, 65], [242, 63], [248, 56], [253, 56], [259, 49], [265, 48],
        [271, 51], [277, 45], [282, 45], [287, 39], [293, 40], [300, 32], [306, 31], [313, 34], [320, 30],
    ]);
    fillProfile(context, leaves, 74, [
        [237, 74], [249, 66], [258, 65], [266, 57], [272, 58], [278, 52], [285, 53],
        [290, 47], [295, 48], [301, 40], [308, 43], [313, 38], [320, 39],
    ]);
    drawFoliage(context, willow, [
        [3, 44, 8], [10, 42, 7], [21, 48, 6], [39, 56, 7], [55, 50, 7],
        [65, 58, 5], [125, 61, 6], [268, 62, 7], [281, 55, 6], [299, 50, 10], [306, 46, 9],
    ]);
    drawFoliage(context, shade, [
        [4, 62, 11], [13, 59, 8], [32, 63, 10], [39, 66, 8], [60, 59, 7],
        [70, 65, 8], [117, 65, 7], [252, 69, 8], [280, 63, 10], [288, 60, 7], [310, 56, 10],
    ]);
    drawStrokes(context, reeds, [
        [0, 71, 24], [30, 71, 15], [51, 72, 28], [83, 71, 15], [101, 72, 30],
        [146, 72, 14], [178, 70, 18], [200, 69, 9], [230, 72, 13], [277, 71, 35],
    ]);

    context.fillStyle = water;
    context.fillRect(0, 74, 320, 106);
    fillProfile(context, shallows, 74, [[0, 96], [56, 91], [104, 87], [156, 82], [214, 81], [265, 87], [320, 93]]);
    fillProfile(context, reflectedTrees, 74, [
        [0, 92], [19, 88], [30, 90], [48, 84], [60, 86], [77, 81], [91, 79],
        [117, 78], [129, 81], [149, 78], [163, 74],
    ]);
    fillProfile(context, reflectedTrees, 74, [[237, 74], [254, 77], [270, 81], [289, 80], [305, 86], [320, 88]]);
    fillProfile(context, deep, 180, [
        [0, 145], [34, 145], [51, 146], [73, 146], [95, 149], [146, 149],
        [169, 152], [215, 152], [238, 149], [271, 149], [294, 147], [320, 147],
    ]);
    drawStrokes(context, glint, [
        [11, 82, 13], [37, 87, 21], [73, 79, 16], [91, 77, 10], [109, 80, 6],
        [147, 76, 20], [175, 79, 30], [213, 77, 12], [247, 83, 18], [294, 79, 12],
    ]);
    drawStrokes(context, shallows, [
        [0, 96, 17], [25, 99, 27], [55, 93, 12], [83, 104, 15], [107, 90, 19],
        [209, 98, 18], [242, 114, 23], [269, 103, 10], [293, 95, 27],
        [11, 126, 21], [40, 127, 8], [78, 138, 23], [197, 131, 12], [286, 139, 18],
    ]);
    drawStrokes(context, water, [[4, 156, 35], [61, 165, 18], [109, 154, 31], [183, 170, 23], [251, 157, 29], [300, 174, 14]]);
}

// ---------- Weather (S3.4) ----------
// The lane's weather from the server ({ isDay, windy, rain, storm }) changes the view. Every layer is drawn
// from fixed positions, so the same weather always looks the same, and the box around the float stays clear,
// so the nibble and bite are as easy to see as in clear weather.

const floatBox = { left: 144, right: 176, top: 86, bottom: 122 };
const nearFloat = (x, y, width = 1, height = 1) =>
    x < floatBox.right && x + width > floatBox.left && y < floatBox.bottom && y + height > floatBox.top;

// A small fixed pseudo-random sequence (no Math.random), so the rain doesn't jump each time the scene is drawn
function* positions(seed, count) {
    // Park-Miller: the products stay below 2^53, so they are exact in JavaScript numbers
    let value = seed;
    for (let i = 0; i < count; i++) {
        value = (value * 16807) % 2147483647;
        const x = value % 320;
        value = (value * 16807) % 2147483647;
        yield [x, value % 180];
    }
}

// White crests on the lake. A storm has more and longer ones.
function drawWhitecaps(context, storm) {
    const crests = [
        [14, 88, 6], [52, 96, 5], [96, 84, 7], [120, 100, 5], [196, 90, 6], [232, 98, 7], [274, 86, 5], [300, 104, 6],
        [24, 118, 7], [70, 128, 5], [112, 140, 6], [206, 122, 7], [248, 136, 5], [290, 124, 6],
        [40, 152, 6], [150, 160, 7], [230, 166, 6], [280, 150, 5],
    ];
    context.fillStyle = "#e9f2ea";
    for (const [x, y, width] of crests.slice(0, storm ? crests.length : 12)) {
        const length = storm ? width + 3 : width;
        if (nearFloat(x - 1, y, length + 2, 2)) continue;
        context.fillRect(x, y, length, 1);
        context.fillRect(x + 1, y - 1, Math.max(1, length - 3), 1);
    }
}

// Long thin clouds racing across the sky in strong wind
function drawWindClouds(context, color) {
    context.fillStyle = color;
    for (const [x, y, width] of [[8, 10, 38], [70, 6, 52], [150, 28, 30], [226, 9, 46], [270, 30, 34], [30, 40, 26]]) {
        context.fillRect(x, y, width, 1);
        context.fillRect(x + 6, y + 1, width - 12, 1);
    }
}

// Slanted streaks, blown to the left. Storm rain is denser and longer.
function drawRain(context, storm) {
    const length = storm ? 6 : 4;
    context.fillStyle = storm ? "#b9c7cf" : "#d2dde2";
    for (const [x, y] of positions(storm ? 77 : 31, storm ? 170 : 90)) {
        if (nearFloat(x - length, y, length + 1, length)) continue;
        for (let step = 0; step < length; step++) context.fillRect(x - step, y + step, 1, 1);
    }
    // Small rings where the drops hit the lake
    context.fillStyle = "#9cc0bb";
    for (const [x, y] of positions(storm ? 5 : 9, storm ? 30 : 18)) {
        const waterY = 80 + (y % 95);
        if (nearFloat(x - 2, waterY, 5, 1)) continue;
        context.fillRect(x - 2, waterY, 5, 1);
    }
}

// One forked bolt from the clouds down behind the trees on the right
function drawLightning(context) {
    const bolt = [[262, 0], [258, 10], [264, 14], [256, 28], [261, 31], [254, 46]];
    for (const [color, offset] of [["#c9b8ff", 1], ["#fff8d2", 0]]) {
        context.fillStyle = color;
        for (let i = 1; i < bolt.length; i++) {
            const [x1, y1] = bolt[i - 1];
            const [x2, y2] = bolt[i];
            const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
            for (let s = 0; s <= steps; s++) {
                context.fillRect(Math.round(x1 + (x2 - x1) * s / steps) + offset, Math.round(y1 + (y2 - y1) * s / steps), 1, 1);
            }
        }
    }
    context.fillStyle = "#fff8d2";
    context.fillRect(256, 28, 2, 1);
    context.fillRect(252, 36, 4, 1);
}

// Dark blue over everything. The moon and stars only show when the sky is clear.
function drawNight(context, clearSky) {
    context.fillStyle = "rgba(8, 16, 46, 0.58)";
    context.fillRect(0, 0, 320, 180);
    if (!clearSky) return;

    context.fillStyle = "#f3f0d2";
    for (const [x, y] of [[12, 8], [34, 22], [62, 12], [104, 6], [126, 30], [190, 10], [214, 26], [240, 6], [286, 16], [308, 34]]) {
        context.fillRect(x, y, 1, 1);
    }
    // A pixel moon with its reflection on the lake
    context.fillRect(46, 8, 6, 1);
    context.fillRect(44, 9, 10, 6);
    context.fillRect(46, 15, 6, 1);
    context.fillStyle = "#c9c6ad";
    context.fillRect(47, 11, 2, 2);
    context.fillStyle = "#8f9a93";
    for (const [x, y, width] of [[42, 80, 14], [44, 86, 10], [46, 93, 6], [47, 101, 4]]) context.fillRect(x, y, width, 1);
}

/**
 * Compose the view in paint order. The caller adds the current float signal on top.
 * weather is the lane's weather ({ isDay, windy, rain, storm }); without it the view is a clear day.
 */
export function drawNordborgScene(context, weather = null) {
    const { isDay = true, windy = false, rain = false, storm = false } = weather ?? {};
    const sky = storm ? skies.storm : rain ? skies.rain : skies.clear;

    drawNordborgBackground(context, sky);
    if (windy || storm) {
        drawWindClouds(context, storm ? "#3b444d" : sky.haze);
        drawWhitecaps(context, storm);
    }
    if (rain || storm) drawRain(context, storm);
    drawFishingRod(context);
    if (!isDay) drawNight(context, !rain && !storm);
    // Last, so the bolt lights up the night too. It is far from the rod, so it never covers it.
    if (storm) drawLightning(context);
}
