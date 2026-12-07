/**
 * Coordinates the casting meter, server receipt, float and fight for one cast.
 * The USB reader claims a scored throw synchronously before it notifies Blazor.
 */
import * as meter from "./timing-meter.js";
import { createFloatRun } from "./float-run.js";
import { createFightRun } from "./fight-run.js";
import { drawWater } from "./float-scene.js";
import { fishingScenes } from "./fishing-scenes.js";

// The Oplà accepts hook and fight gestures for 60 seconds after a throw.
const motionWindowMs = 60000;

// The meter, float and fight each restore this artwork before drawing a signal.
function createBackdrop(canvas, scene) {
    const paint = fishingScenes.get(scene);
    if (!paint) return null;
    const backdrop = document.createElement("canvas");
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const context = backdrop.getContext("2d");
    if (!context) throw new Error("Unable to draw the fishing scene.");
    paint(context);
    return backdrop;
}

export function createFishingGame(canvas, receiver, scene = "plain") {
    const backdrop = createBackdrop(canvas, scene);
    const drawBackground = backdrop ? context => context.drawImage(backdrop, 0, 0) : drawWater;
    meter.initialize(canvas, backdrop);
    let phase = "ready";
    let outcome = null;
    let attempt = null;
    let nextId = 0;
    let disposed = false;
    let rod = null;

    function report(nextPhase, nextOutcome = outcome, hookedCast = null, distance = null, instruction = null, pull = null) {
        phase = nextPhase;
        outcome = nextOutcome;
        void receiver.invokeMethodAsync("OnGameState", phase, outcome, hookedCast, distance, instruction, pull).catch(error => {
            if (!disposed) console.error("Unable to update the game status.", error);
        });
    }

    function rearm(result) {
        attempt?.run.dispose();
        attempt = null;
        canvas.setAttribute("aria-label", "Casting meter");
        meter.restart(canvas);
        report("running", result);
    }

    function reportFight(result, distance, instruction, pull) {
        if (result === "expired") {
            rod?.onColor("off");
            return rearm(result);
        }
        if (result !== null) rod?.onResult(result);
        report(result === null ? "fighting" : "finished", result, attempt.cast, distance, instruction, pull);
    }

    function resolve(result, receivedAtMs) {
        if (result !== "hooked") return rearm(result);
        // Practice has a float but no level fish. Every level cast here has a validated server receipt.
        if (attempt.cast === null) return report("hooked", result);

        // The float has stopped its loop. Its validated receipt stays on this attempt.
        attempt.run = createFightRun(canvas, receivedAtMs, attempt.deadlineMs, attempt.holding,
            reportFight, drawBackground,
            untilMs => rod?.onColor(untilMs === null ? "off" : "blue", untilMs), attempt.cast.fightStrength);
    }

    return {
        readMeterAt: targetMs => meter.readMeterAt(canvas, targetMs),
        // A port owns its subscription until disconnect; reconnect starts with the current meter color.
        subscribeRodFeedback(onColor, onResult) {
            rod = { onColor, onResult };
            const unsubscribe = meter.subscribeZone(canvas, onColor);
            return () => {
                unsubscribe();
                rod = null;
            };
        },
        hasCast: () => attempt !== null,
        beginCast(receivedAtMs) {
            meter.stop(canvas); // Replaces queued zone colors with OFF before starting the POST.
            const id = ++nextId;
            const deadlineMs = receivedAtMs + motionWindowMs;
            const run = createFloatRun(canvas, resolve, deadlineMs, drawBackground);
            attempt = { id, cast: null, run, deadlineMs, holding: false };
            report("saving", null);
            return id;
        },
        finishSave(id, startFloat, cast = null) {
            if (disposed || !canvas.isConnected || phase !== "saving" || attempt?.id !== id) return false;
            if (startFloat) {
                attempt.cast = cast;
                report("fishing");
                attempt.run.start();
            } else {
                rearm(null);
            }
            return true;
        },
        hook(receivedAtMs) {
            if (!disposed && phase === "fishing") attempt.run.hook(receivedAtMs);
            else if (!disposed && phase === "fighting") attempt.run.input({ type: "hook" }, receivedAtMs);
        },
        onFightInput(event, receivedAtMs) {
            if (disposed || !attempt) return;
            if (phase === "fighting") attempt.run.input(event, receivedAtMs);
            else if (event.type === "hold" && (phase === "saving" || phase === "fishing")) {
                attempt.holding = event.holding;
            }
        },
        disconnectCast() {
            // The rod can interrupt play up to the outcome. A finished fight stays on screen until Cast again.
            if (!disposed && canvas.isConnected && attempt && phase !== "finished") rearm("disconnected");
        },
        start() {
            if (disposed || (phase !== "ready" && phase !== "paused")) return;
            meter.start(canvas);
            report("running");
        },
        pause() {
            if (disposed || phase !== "running") return;
            meter.stop(canvas);
            report("paused");
        },
        castAgain() {
            if (!disposed && (phase === "hooked" || phase === "finished")) rearm(null);
        },
        dispose() {
            disposed = true;
            attempt?.run.dispose();
            attempt = null;
            meter.dispose(canvas);
        },
    };
}
