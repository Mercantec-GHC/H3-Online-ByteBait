// The game and local preview use the same painters for each illustrated fishing spot.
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
