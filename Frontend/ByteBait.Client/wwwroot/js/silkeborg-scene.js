/**
 * Daylight on the Gudenå upstream of Resenbro. The near reed bank and the
 * submerged ribbons of flowering rush follow the reach in the field photos
 * linked from the frontend README. The float is painted separately.
 */
import { drawFishingRod } from "./fishing-rod.js";
import { drawStrokes, fillProfile } from "./pixel-landscape.js";

const horizon = 50;

function drawSkyAndTrees(context) {
    context.fillStyle = "#9fc7d9";
    context.fillRect(0, 0, 320, horizon);
    fillProfile(context, "#bbd8df", horizon, [[0, 27], [83, 30], [166, 25], [250, 28], [320, 24]]);
    fillProfile(context, "#e5e9d8", 17, [
        [76, 17], [84, 15], [90, 15], [94, 12], [102, 12], [106, 9], [114, 9],
        [119, 12], [125, 12], [130, 15], [138, 15], [142, 17],
    ]);
    drawStrokes(context, "#cfdee0", [[79, 18, 30], [104, 19, 26], [213, 24, 21], [247, 21, 12]]);
    fillProfile(context, "#869d78", horizon, [
        [0, 41], [63, 39], [102, 44], [129, 40], [155, 44], [172, 43],
        [193, 47], [222, 42], [244, 44], [273, 39], [299, 40], [320, 37],
    ]);
    // The trees mass on the left. A low willow marks the point where the banks meet.
    fillProfile(context, "#63845a", horizon, [
        [0, 23], [7, 26], [13, 23], [19, 24], [24, 19], [31, 17], [38, 19],
        [44, 26], [52, 23], [60, 25], [63, 29], [71, 29], [77, 33], [83, 32],
        [89, 39], [100, 38], [105, 34], [112, 33], [119, 37], [127, 38], [134, 45],
        [151, 46], [157, 41], [162, 41], [165, 37], [168, 37], [169, 34], [173, 33],
        [175, 31], [178, 32], [182, 36], [184, 36], [188, 43], [194, 50],
    ]);
    fillProfile(context, "#446b50", horizon, [
        [0, 31], [8, 29], [15, 32], [21, 26], [27, 24], [31, 26], [39, 25],
        [45, 33], [54, 29], [59, 32], [68, 34], [73, 39], [83, 38], [92, 45], [111, 50],
    ]);
    drawStrokes(context, "#88a267", [[2, 28, 4], [22, 23, 5], [30, 20, 6], [34, 22, 5],
        [48, 27, 5], [57, 26, 3], [68, 31, 4], [107, 35, 6], [168, 38, 4], [174, 35, 4]]);
    for (const [x, y, width] of [[0, 37, 7], [9, 33, 6], [20, 30, 9], [28, 28, 6],
        [36, 34, 8], [46, 37, 8], [53, 33, 6], [62, 39, 7], [76, 43, 6], [110, 39, 5],
        [160, 43, 4], [168, 40, 6], [176, 37, 5], [182, 43, 4]]) {
        context.fillStyle = "#547a52";
        context.fillRect(x, y, width, 2);
        context.fillRect(x + 2, y - 1, width - 3, 1);
    }
}

function drawBanks(context) {
    // The green left bank reaches into the foreground. Across the channel the
    // sunlit reeds stay low. Narrow dark shelves anchor both edges to the water.
    fillProfile(context, "#496648", horizon, [
        [0, 111], [15, 105], [27, 98], [41, 96], [56, 87], [79, 81], [99, 72],
        [120, 68], [140, 60], [160, 58], [178, 53], [194, 50],
    ]);
    fillProfile(context, "#829951", horizon, [
        [0, 106], [10, 104], [16, 100], [22, 100], [28, 94], [42, 91], [48, 90], [56, 84], [76, 79], [98, 70],
        [119, 66], [140, 59], [160, 56], [179, 52], [194, 50],
    ]);
    fillProfile(context, "#a9b866", 50, [[0, 64], [27, 62], [49, 64], [75, 58],
        [99, 58], [128, 52], [157, 53], [176, 50]]);
    fillProfile(context, "#647b53", horizon, [[195, 50], [216, 53], [239, 54], [264, 61], [293, 66], [320, 74]]);
    fillProfile(context, "#b2ad70", horizon, [[195, 50], [217, 52], [241, 53], [267, 59], [293, 63], [320, 71]]);
    fillProfile(context, "#c8bd81", horizon, [[218, 50], [242, 47], [263, 49], [289, 43], [305, 46], [320, 41]]);

    // Blades lean out from the bank in small clumps and shorten with distance.
    for (const [x, y, height] of [
        [1, 103, 15], [8, 101, 12], [17, 97, 13], [22, 97, 8], [31, 91, 11],
        [41, 90, 8], [49, 86, 9], [58, 83, 6], [71, 79, 6], [82, 75, 5],
        [92, 71, 5], [106, 68, 4], [117, 65, 3], [133, 60, 3],
        [246, 53, 3], [266, 57, 4], [281, 59, 4], [306, 65, 6], [317, 68, 7],
    ]) {
        for (let rise = 0; rise < height; rise++) {
            context.fillStyle = "#607e49";
            context.fillRect(x - Math.floor(rise / 3), y - rise, 1, 1);
            context.fillStyle = "#c5c473";
            context.fillRect(x + 2 + Math.floor(rise / 4), y - rise - 1, 1, 1);
        }
    }
    drawStrokes(context, "#97ab60", [[0, 80, 8], [7, 77, 11], [20, 79, 7], [4, 87, 5],
        [12, 88, 6], [19, 84, 11], [31, 79, 9], [36, 82, 5], [45, 72, 12], [51, 75, 4],
        [58, 69, 7], [74, 62, 9], [88, 64, 5], [102, 63, 7], [147, 54, 6]]);
    drawStrokes(context, "#bec278", [[3, 58, 16], [11, 60, 9], [31, 55, 11], [46, 58, 13],
        [64, 53, 16], [87, 55, 9], [111, 52, 8], [264, 52, 6], [280, 51, 9], [298, 54, 12], [308, 50, 5]]);
}

function drawWater(context) {
    context.fillStyle = "#87aeb2";
    context.fillRect(0, horizon, 320, 180 - horizon);
    fillProfile(context, "#648f96", 180, [[0, 86], [64, 82], [103, 72], [149, 70],
        [186, 58], [209, 62], [239, 60], [274, 65], [320, 64]]);
    fillProfile(context, "#416c76", 180, [[0, 115], [38, 102], [79, 99], [114, 83],
        [152, 86], [181, 74], [220, 81], [253, 76], [289, 89], [320, 83]]);
    fillProfile(context, "#365c65", 180, [[0, 142], [37, 131], [82, 134], [116, 121],
        [151, 126], [184, 120], [210, 125], [249, 114], [283, 118], [320, 108]]);
    drawStrokes(context, "#a5c2bc", [[153, 60, 12], [181, 56, 7], [199, 54, 9],
        [207, 59, 12], [227, 58, 6], [248, 64, 13], [269, 68, 6], [292, 72, 13]]);
    drawStrokes(context, "#71979a", [[52, 94, 13], [76, 85, 7], [100, 80, 14],
        [133, 75, 13], [158, 70, 6], [184, 66, 11], [221, 78, 16], [254, 87, 10], [289, 82, 13]]);
    drawStrokes(context, "#517b82", [[15, 110, 14], [34, 102, 7], [47, 99, 12],
        [85, 96, 17], [109, 88, 13], [125, 86, 10], [143, 84, 5], [188, 77, 13],
        [206, 80, 14], [245, 80, 8], [258, 81, 13], [280, 89, 11], [304, 85, 9]]);
    drawStrokes(context, "#41656a", [[0, 139, 16], [16, 137, 9], [41, 136, 14],
        [86, 132, 9], [115, 123, 14], [135, 125, 11], [168, 125, 6],
        [182, 122, 10], [200, 125, 7], [264, 118, 13], [281, 116, 10], [311, 110, 9]]);
}

// Each submerged leaf narrows toward its far end. Its curved spine and muted
// highlight give the plants a shared current direction beneath the surface.
function drawWaterweed(context, x, y, length, drift, width) {
    for (let row = 0; row < length; row++) {
        const t = row / length;
        const spine = Math.round(x + t * drift - Math.sin(t * Math.PI * 2) * width * 1.1);
        const spread = Math.max(1, Math.round(Math.sin(Math.PI * t) * width));
        context.fillStyle = "#4a7359";
        context.fillRect(spine - spread, y + row, 2 * spread, 1);
        context.fillStyle = "#6c8c51";
        context.fillRect(spine - spread, y + row, spread, 1);
        if (spread > 2) {
            context.fillStyle = "#799351";
            context.fillRect(spine - spread + 1, y + row, 1, 1);
        }
    }
}

/** Paint one complete 320 × 180 background, leaving quiet water at the float (160, 108). */
export function drawSilkeborgScene(context) {
    drawSkyAndTrees(context);
    drawWater(context);
    // The largest stand of flowering rush streams out of frame on the near left.
    for (const [x, y, length, drift, width] of [
        [120, 88, 21, -22, 2], [113, 93, 35, -45, 3], [105, 96, 46, -56, 4],
        [97, 104, 52, -64, 5], [112, 107, 53, -72, 6], [95, 119, 68, -79, 8],
        [81, 122, 64, -80, 6], [92, 123, 65, -69, 4], [90, 133, 49, -68, 4],
        [94, 131, 56, -67, 5], [102, 127, 61, -53, 7], [85, 153, 32, -40, 4],
        [105, 138, 51, -43, 4], [104, 151, 34, -22, 5], [119, 145, 44, -33, 6], [128, 152, 39, -28, 4],
        [269, 96, 24, 43, 2], [277, 101, 34, 49, 4], [273, 108, 24, 31, 3],
    ]) drawWaterweed(context, x, y, length, drift, width);
    drawStrokes(context, "#749396", [[13, 116, 12], [31, 112, 16], [62, 109, 12],
        [84, 104, 9], [99, 101, 7], [252, 103, 9], [276, 111, 14]]);
    drawBanks(context);
    drawFishingRod(context);
}
