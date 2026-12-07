// The home cards, game and local float preview share each spot's 320 × 180 landscape.
import { drawNordborgScene } from "./nordborg-scene.js";
import { drawRingkobingScene } from "./ringkobing-scene.js";
import { drawSilkeborgScene } from "./silkeborg-scene.js";
import { drawVejleScene } from "./vejle-scene.js";

export const fishingScenes = new Map([
    ["nordborg", drawNordborgScene],
    ["silkeborg", drawSilkeborgScene],
    ["ringkobing", drawRingkobingScene],
    ["vejle", drawVejleScene],
]);

/** Paint one still frame per home card once its canvas has been mounted. */
export function drawSpotPreviews(grid) {
    if (!grid?.isConnected) return;
    for (const canvas of grid.querySelectorAll("canvas[data-scene]")) {
        const paint = fishingScenes.get(canvas.dataset.scene);
        const context = canvas.getContext("2d");
        if (context && paint) paint(context);
    }
}
