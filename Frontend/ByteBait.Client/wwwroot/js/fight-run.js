/** Keeps the fight, canvas cues and player instructions on one visible-time clock. */
import { createFightAttempt } from "./fight-attempt.js";
import { drawFightSignal, fightAnimationStep, fightInstruction } from "./fight-scene.js";

// Show what the rod classified, including pulls that do not score in the current phase.
function detectedPull(event) {
    if (event?.type === "tilt") return event.direction === "right" ? "Right pull" : "Left pull";
    if (event?.type === "hook") return "Hook";
    if (event?.type === "yank") return "Yank";
    return null;
}

/**
 * Both frame updates and USB input use visible milliseconds since the successful hook.
 * The rod's deadline still counts wall time from the original throw. onChange receives
 * the local outcome, distance and instruction on meaningful changes. The rod follows
 * the same yank window as the canvas, including suspension while the tab is hidden.
 * The cast supplies the server's combined weather and line strength for this fish.
 */
export function createFightRun(canvas, hookedAtMs, deadlineMs, holding, onChange, drawBackground, onYankWindow, fightStrength, backgroundChanged) {
    const fight = createFightAttempt("left", fightStrength);
    if (holding) fight.applyInput({ type: "hold", holding: true }, 0);
    let originMs = hookedAtMs;
    let hiddenAtMs = null;
    let disposed = false;
    let frameId = null;
    const ctx = canvas.getContext("2d");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lastInstruction = null;
    let lastStep = -1;
    let yankLit = false;

    function present(previousDistance, pull = null) {
        const instruction = fightInstruction(fight);
        const step = fightAnimationStep(fight, motion.matches);
        const changedCue = instruction !== lastInstruction;
        const yankReady = !document.hidden && fight.yankEndsAtMs !== null;
        if (yankLit !== yankReady) {
            yankLit = yankReady;
            // The writer can become free after the deadline but before the next animation frame.
            onYankWindow?.(yankReady ? Math.min(deadlineMs, originMs + fight.yankEndsAtMs) : null);
        }
        if (changedCue || step !== lastStep || backgroundChanged?.()) redraw(step);
        if (changedCue || previousDistance !== fight.distance || pull !== null) {
            lastInstruction = instruction;
            onChange(null, fight.distance, instruction, pull);
        }
    }

    function redraw(step = fightAnimationStep(fight, motion.matches)) {
        drawBackground(ctx);
        drawFightSignal(ctx, fight, step);
        lastStep = step;
    }

    function dispose() {
        if (disposed) return;
        disposed = true;
        cancelAnimationFrame(frameId);
        document.removeEventListener("visibilitychange", syncVisibility);
        if (canvas.isConnected) {
            drawBackground(ctx);
            canvas.setAttribute("aria-label", "Open water");
        }
    }

    function advance(atMs, event) {
        if (disposed) return;
        if (!canvas.isConnected) return dispose();
        if (atMs >= deadlineMs) {
            dispose();
            // The rod stops sending gestures at its deadline, so an unfinished fight ends with the fish getting away
            onChange("lost", fight.distance, null);
            return;
        }
        // HOLD is edge-triggered. Remember changes during a pause at its frozen time.
        if (hiddenAtMs !== null && event?.type !== "hold") return;
        const elapsedMs = (hiddenAtMs ?? atMs) - originMs;
        if (elapsedMs < 0) return;
        const previousDistance = fight.distance;
        const pull = detectedPull(event);
        const result = event ? fight.applyInput(event, elapsedMs) : fight.update(elapsedMs);
        if (result !== null) {
            dispose();
            onChange(result, fight.distance, null, pull);
        } else {
            present(previousDistance, pull);
        }
    }

    function frame() {
        advance(performance.now());
        if (!disposed && hiddenAtMs === null) frameId = requestAnimationFrame(frame);
    }

    function syncVisibility() {
        const now = performance.now();
        if (document.hidden && hiddenAtMs === null) {
            advance(now);
            hiddenAtMs = now;
            cancelAnimationFrame(frameId);
        } else if (!document.hidden && hiddenAtMs !== null) {
            originMs += now - hiddenAtMs;
            hiddenAtMs = null;
            frame();
        }
    }

    document.addEventListener("visibilitychange", syncVisibility);
    canvas.setAttribute("aria-label", "Fishing line on the water");
    present(fight.distance);
    frameId = requestAnimationFrame(frame);
    return {
        redraw,
        input: (event, receivedAtMs) => advance(receivedAtMs, event),
        dispose,
    };
}
