/**
 * View across Ringkøbing Havn towards the red fishing sheds at Fiskerstræde.
 * The jetty enters from the left so the float stays in the open basin.
 */
import { drawFishingRod } from "./fishing-rod.js";
import { drawStrokes, fillProfile } from "./pixel-landscape.js";

function drawHarbourWater(context) {
    context.fillStyle = "#98afb8";
    context.fillRect(0, 0, 320, 180);
    fillProfile(context, "#c2b9ae", 63, [[0, 16], [55, 22], [124, 17], [211, 24], [275, 16], [320, 12]]);
    fillProfile(context, "#efd1ac", 63, [[0, 31], [62, 33], [122, 29], [191, 35], [257, 29], [320, 22]]);
    fillProfile(context, "#e1c4aa", 22, [[123, 22], [144, 19], [152, 15], [170, 15], [175, 12],
        [186, 12], [195, 16], [211, 17], [219, 21], [247, 22]]);
    drawStrokes(context, "#f5debb", [[128, 24, 55], [163, 25, 30], [191, 22, 32], [267, 9, 25], [281, 7, 18]]);
    fillProfile(context, "#87958c", 64, [[0, 51], [42, 48], [85, 52], [114, 54], [147, 50],
        [160, 53], [185, 51], [221, 55], [250, 57], [282, 54], [309, 56], [320, 54]]);
    context.fillStyle = "#97adab";
    context.fillRect(0, 61, 320, 119);
    fillProfile(context, "#6e9391", 180, [[0, 79], [58, 76], [97, 81], [168, 70], [254, 67], [320, 68]]);
    fillProfile(context, "#537c7d", 180, [[0, 114], [58, 105], [119, 96], [186, 88], [257, 85], [320, 81]]);
    fillProfile(context, "#426c70", 180, [[0, 142], [61, 130], [125, 120], [195, 111], [251, 106], [320, 108]]);
    fillProfile(context, "#365d63", 180, [[0, 168], [64, 158], [133, 152], [209, 146], [271, 141], [320, 145]]);
    // Break the far quay's warm reflection into shorter ripples as it recedes.
    drawStrokes(context, "#bfaf99", [[4, 70, 31], [14, 72, 18], [54, 68, 19], [84, 70, 20], [102, 69, 15],
        [116, 67, 25], [150, 65, 16], [183, 63, 23], [239, 62, 21], [268, 64, 28], [308, 62, 10]]);
    drawStrokes(context, "#927f72", [[3, 73, 15], [40, 74, 14], [64, 70, 12], [80, 72, 18], [113, 70, 9]]);
    drawStrokes(context, "#80a3a0", [[70, 81, 15], [89, 84, 11], [110, 75, 25], [150, 74, 8], [172, 70, 19],
        [215, 83, 22], [238, 78, 13], [255, 75, 22], [277, 85, 26], [302, 72, 14]]);
    drawStrokes(context, "#608789", [[3, 143, 13], [23, 140, 27], [54, 120, 25], [87, 107, 12],
        [114, 115, 11], [197, 119, 19], [221, 103, 26], [279, 121, 19], [295, 101, 22]]);
    drawStrokes(context, "#4b7174", [[3, 164, 35], [26, 169, 16], [83, 149, 23], [112, 142, 12],
        [141, 156, 17], [177, 139, 23], [206, 164, 19], [277, 142, 27], [306, 147, 12]]);
}

// A gabled end and a long sunlit wall. Widths decrease along the far quay.
function drawShed(context, x, floor, width, height) {
    const eaves = floor - height;
    const peak = eaves - Math.ceil(height * 0.6);
    const gable = Math.round(width * 0.4);
    const ridge = x + Math.floor(gable / 2);
    context.fillStyle = "#a65340";
    context.fillRect(x, eaves, width, height);
    for (let board = x + 3; board < x + width; board += 4) {
        context.fillStyle = "#914635";
        context.fillRect(board, eaves, 1, height);
    }
    fillProfile(context, "#833e34", floor, [[x, eaves], [ridge, peak], [x + gable, eaves]]);
    fillProfile(context, "#424a55", eaves + 1, [[ridge, peak], [x + width - 5, peak + 1], [x + width + 1, eaves]]);
    for (let seam = ridge + 4; seam < x + width - 5; seam += 6) {
        for (let y = peak + 2; y < eaves; y++) {
            context.fillStyle = "#60636a";
            context.fillRect(seam + Math.floor((y - peak) * 0.65), y, 1, 1);
        }
    }
    context.fillStyle = "#543c35";
    context.fillRect(ridge - 2, eaves + 1, 5, height - 1);
    context.fillStyle = "#e3d3b4";
    context.fillRect(x + gable + 2, eaves + 2, 5, 6);
    context.fillStyle = "#4d6061";
    context.fillRect(x + gable + 3, eaves + 3, 3, 4);
    context.fillStyle = "#c5bca3";
    context.fillRect(x + gable + 4, eaves + 3, 1, 4);
}

function drawQuays(context) {
    drawShed(context, -9, 65, 40, 16);
    drawShed(context, 34, 64, 32, 14);
    drawShed(context, 69, 63, 27, 11);
    drawShed(context, 99, 62, 20, 9);
    drawShed(context, 122, 61, 17, 7);
    // The local fjord fishers stacked their pound-net poles together by the sheds.
    for (const [peakX, peakY] of [[148, 42], [157, 46]]) {
        context.fillStyle = "#79685a";
        for (let y = peakY; y < 61; y++) {
            const spread = Math.floor((y - peakY - 2) / 3);
            context.fillRect(peakX - spread, y, 1, 1);
            context.fillRect(peakX + spread, y, 1, 1);
        }
    }
    fillProfile(context, "#564e49", 59, [[0, 70], [74, 66], [143, 62], [196, 60]]);
    fillProfile(context, "#c2b397", 59, [[0, 66], [74, 63], [143, 60], [196, 59]]);
    for (const [x, y] of [[5, 65], [30, 64], [57, 63], [83, 62], [113, 61], [136, 60]]) {
        context.fillStyle = "#60574e";
        context.fillRect(x, y - 2, 2, 5);
    }
    // End-on jetty: the plank ends, weathered face and posts follow the same vanishing line.
    fillProfile(context, "#695a4c", 71, [[0, 125], [68, 80], [68, 72]]);
    fillProfile(context, "#b9a489", 71, [[0, 116], [68, 76], [68, 72]]);
    fillProfile(context, "#80a09d", 71, [[0, 89], [56, 71]]);
    for (const [x, y, width] of [[2, 102, 17], [13, 97, 15], [25, 91, 13], [38, 84, 11], [51, 78, 8]]) {
        drawStrokes(context, "#90836f", [[x, y, width]]);
    }
    for (const [x, top, height, width] of [[4, 101, 26, 5], [30, 89, 20, 4], [58, 73, 16, 3]]) {
        context.fillStyle = "#514a43";
        context.fillRect(x, top, width, height);
        context.fillStyle = "#a19279";
        context.fillRect(x, top, width - 1, 2);
    }
}

function drawMooredDinghy(context) {
    drawStrokes(context, "#496b6d", [[42, 98, 42], [49, 100, 25], [37, 102, 18]]);
    fillProfile(context, "#36535b", 88, [[36, 87], [42, 95], [50, 98], [75, 97], [91, 92], [97, 86]]);
    fillProfile(context, "#668585", 88, [[39, 88], [48, 94], [72, 94], [89, 91], [95, 87]]);
    fillProfile(context, "#e2d9be", 89, [[36, 85], [46, 85], [67, 83], [86, 83], [97, 85]]);
    fillProfile(context, "#585a51", 88, [[42, 87], [51, 85], [80, 84], [92, 85]]);
    drawStrokes(context, "#bf976a", [[52, 85, 4], [53, 86, 4], [54, 87, 4], [73, 84, 4], [74, 85, 4], [75, 86, 4]]);
    context.fillStyle = "#424d50";
    context.fillRect(34, 83, 5, 3);
    context.fillRect(35, 86, 2, 6);
    // A slack painter links the stern to the nearest post.
    drawStrokes(context, "#665d50", [[31, 90, 2], [33, 91, 4], [37, 90, 2], [39, 89, 2]]);
}

export function drawRingkobingScene(context) {
    drawHarbourWater(context);
    drawQuays(context);
    drawMooredDinghy(context);
    drawFishingRod(context);
}
