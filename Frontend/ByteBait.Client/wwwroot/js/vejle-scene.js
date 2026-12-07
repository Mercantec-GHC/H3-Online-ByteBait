/**
 * Looking out from the mouth of Vejle Fjord, with the low wooded profile of
 * Trelde Næs at the right. The meter and float are drawn over this still view.
 */
import { drawFishingRod } from "./fishing-rod.js";
import { drawStrokes, fillProfile } from "./pixel-landscape.js";

const horizon = 58;

function drawSky(context) {
    context.fillStyle = "#84aec6";
    context.fillRect(0, 0, 320, horizon);
    fillProfile(context, "#a2c2d0", horizon, [[0, 28], [72, 22], [148, 29], [204, 23], [272, 25], [320, 17]]);
    fillProfile(context, "#c2d4d7", horizon, [[0, 46], [75, 43], [132, 46], [199, 39], [258, 42], [320, 37]]);
    // A bank of cumulus breaks up the big sky; the cloud base flattens towards the horizon.
    fillProfile(context, "#dce1db", 31, [[0, 13], [7, 13], [10, 10], [19, 10], [23, 6], [30, 6],
        [32, 4], [40, 4], [46, 10], [52, 10], [57, 14], [66, 14], [70, 18], [80, 19], [85, 23],
        [95, 23], [100, 26], [116, 28], [122, 31]]);
    fillProfile(context, "#b7c9cd", 32, [[0, 21], [11, 20], [21, 22], [34, 20], [40, 17], [46, 17],
        [52, 19], [61, 19], [66, 22], [80, 23], [88, 27], [103, 27], [113, 30], [132, 32]]);
    drawStrokes(context, "#edf0e3", [[0, 14, 6], [22, 8, 8], [32, 5, 9], [46, 12, 6], [57, 15, 8], [71, 20, 6]]);
    drawStrokes(context, "#d4dfdc", [[6, 32, 41], [40, 34, 21], [88, 31, 24], [125, 34, 17],
        [177, 19, 17], [187, 17, 26], [198, 16, 23], [221, 15, 10], [253, 9, 18], [264, 8, 12]]);
    drawStrokes(context, "#e1e6de", [[10, 49, 48], [52, 48, 22], [112, 52, 17], [131, 53, 38], [219, 47, 29]]);
}

function drawSea(context) {
    context.fillStyle = "#829eaa";
    context.fillRect(0, horizon, 320, 180 - horizon);
    fillProfile(context, "#7398a9", 180, [[0, 63], [47, 62], [104, 64], [170, 61], [236, 63], [320, 61]]);
    fillProfile(context, "#59849a", 180, [[0, 71], [33, 72], [64, 69], [112, 72], [156, 70],
        [206, 73], [237, 69], [279, 70], [320, 67]]);
    fillProfile(context, "#426f88", 180, [[0, 90], [32, 86], [67, 87], [98, 83], [148, 86],
        [195, 83], [240, 86], [275, 82], [320, 83]]);
    fillProfile(context, "#315c75", 180, [[0, 115], [38, 111], [79, 115], [123, 108],
        [167, 112], [215, 106], [259, 105], [300, 108], [320, 106]]);
    fillProfile(context, "#284e66", 180, [[0, 154], [50, 145], [82, 149], [133, 139],
        [188, 143], [232, 136], [277, 139], [320, 133]]);
    drawStrokes(context, "#a2bbc2", [[4, 62, 16], [36, 64, 10], [73, 61, 21], [113, 63, 18], [157, 65, 20],
        [183, 62, 11], [210, 64, 19], [254, 61, 14], [280, 64, 6], [302, 62, 16]]);
    // Short, broken crests in the distance; the nearer swells are longer and shaded underneath.
    // Keep the float and its two rings against uninterrupted water at (160, 108).
    for (const [x, y, width] of [[5, 75, 14], [37, 68, 9], [54, 80, 18], [87, 73, 11], [120, 78, 13],
        [153, 69, 10], [183, 76, 17], [213, 70, 9], [237, 78, 21], [276, 73, 8], [298, 80, 13]]) {
        drawStrokes(context, "#7499a8", [[x - 3, y + 1, width + 9]]);
        drawStrokes(context, "#aec6c7", [[x, y, width], [x + width - 2, y - 1, 4]]);
    }
    for (const [x, y, width] of [[-8, 103, 27], [31, 93, 14], [67, 101, 28], [108, 89, 15],
        [200, 94, 19], [233, 89, 12], [267, 100, 31], [302, 90, 12], [19, 128, 30],
        [81, 122, 18], [192, 126, 19], [278, 118, 22], [-7, 159, 43], [55, 144, 32], [115, 163, 45],
        [174, 148, 23], [199, 170, 38], [291, 151, 36]]) {
        const shoulder = x + Math.floor(width / 3);
        drawStrokes(context, "#345c71", [[x - 2, y + 3, width], [shoulder, y + 2, width]]);
        drawStrokes(context, "#587d8d", [[x, y + 1, width], [shoulder, y, width]]);
        drawStrokes(context, "#74939d", [[shoulder + 3, y - 1, Math.floor(width / 2)]]);
    }
}

function drawTreldeNaes(context) {
    // The foreshortened tip tapers into the horizon. Small breaks in the trees expose the pale clay.
    fillProfile(context, "#708782", horizon + 1, [[244, 58], [255, 56], [262, 56], [268, 53], [276, 54],
        [281, 50], [290, 51], [297, 48], [305, 49], [312, 45], [320, 45]]);
    fillProfile(context, "#536f68", horizon + 1, [[260, 58], [271, 55], [279, 55], [284, 52], [290, 53],
        [296, 50], [303, 52], [310, 48], [316, 49], [320, 47]]);
    fillProfile(context, "#b8ab92", horizon + 1, [[274, 59], [282, 57], [288, 57], [292, 55],
        [297, 56], [302, 55], [309, 58], [314, 54], [320, 53]]);
    drawStrokes(context, "#d0c3a9", [[283, 58, 9], [292, 57, 6], [313, 57, 7]]);
    drawStrokes(context, "#708d92", [[246, 59, 20], [269, 60, 14], [293, 61, 12], [311, 60, 9]]);
}

export function drawVejleScene(context) {
    drawSky(context);
    drawSea(context);
    drawTreldeNaes(context);
    drawFishingRod(context);
}
