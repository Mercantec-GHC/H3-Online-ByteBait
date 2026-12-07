// Drive the same float and visible-time clock as the game using keyboard-accessible controls.
import { createFloatRun } from "../../ByteBait.Client/wwwroot/js/float-run.js";
import { drawFloatScene } from "../../ByteBait.Client/wwwroot/js/float-scene.js";
import { drawNordborgScene } from "../../ByteBait.Client/wwwroot/js/nordborg-scene.js";
import { drawSilkeborgScene } from "../../ByteBait.Client/wwwroot/js/silkeborg-scene.js";

const canvas = document.getElementById("scene");
const scenePicker = document.getElementById("scene-picker");
const castButton = document.getElementById("cast");
const hookButton = document.getElementById("hook");
const status = document.getElementById("status");
const outcomes = { scared: "Fish scared away", hooked: "Fish hooked", escaped: "Fish escaped" };
const scenes = { nordborg: drawNordborgScene, silkeborg: drawSilkeborgScene };
let run = null;

// Drop the old cast's clock and visibility listener before painting the next place.
function showSelectedScene() {
    run?.dispose();
    run = null;
    hookButton.disabled = true;
    drawFloatScene(canvas, null, scenes[scenePicker.value]);
    canvas.setAttribute("aria-label", "Open water");
    status.textContent = "Ready to cast.";
}

scenePicker.addEventListener("change", showSelectedScene);
castButton.addEventListener("click", () => {
    if (document.hidden) return;
    run?.dispose();
    run = createFloatRun(canvas, outcome => {
        run = null;
        hookButton.disabled = true;
        status.textContent = outcomes[outcome];
    }, Infinity, scenes[scenePicker.value]);
    hookButton.disabled = false;
    status.textContent = "Cast in progress.";
    run.start();
});
hookButton.addEventListener("click", () => run?.hook(performance.now()));

showSelectedScene();
scenePicker.disabled = false;
castButton.disabled = false;
