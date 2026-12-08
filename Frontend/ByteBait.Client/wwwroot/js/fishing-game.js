/**
 * Coordinates the casting meter, server receipt, float and fight for one cast.
 * The USB reader claims a scored throw synchronously before it notifies Blazor.
 */
import * as meter from "./timing-meter.js";
import { createFloatRun } from "./float-run.js";
import { createFightRun } from "./fight-run.js";
import { drawWater } from "./float-scene.js";
import { fishingScenes } from "./fishing-scenes.js";
import { createWeatherScene } from "./weather-scene.js";

// The Oplà accepts hook and fight gestures for 60 seconds after a throw.
const motionWindowMs = 60000;

export function createFishingGame(canvas, receiver, scene = "plain") {
    const paint = fishingScenes.get(scene);
    const scenery = paint ? createWeatherScene(canvas, paint) : null;
    const drawBackground = scenery?.draw ?? drawWater;
    meter.initialize(canvas, scenery?.draw);
    let phase = "ready";
    let nextGreenZoneScale = 1;
    let outcome = null;
    let attempt = null;
    let nextId = 0;
    let disposed = false;
    let rod = null;

    function redraw() {
        if (disposed || document.hidden || !canvas.isConnected) return;
        if (!attempt) meter.redraw(canvas);
        else if (phase === "finished" || phase === "hooked") drawBackground(canvas.getContext("2d"));
        else attempt.run.redraw();
    }
    if (scenery) document.addEventListener("visibilitychange", redraw);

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
        meter.setGreenZoneScale(canvas, nextGreenZoneScale);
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
            untilMs => rod?.onColor(untilMs === null ? "off" : "blue", untilMs), attempt.cast.fightStrength, scenery?.changed);
    }

    return {
        setWeather(isDay, rain, windy, storm, greenZoneScale = 1) {
            if (disposed) return;
            // Weather can repaint immediately. Once a sweep starts its scoring bands last until rearm.
            nextGreenZoneScale = greenZoneScale;
            if (phase === "ready") meter.setGreenZoneScale(canvas, greenZoneScale);
            scenery?.setWeather(isDay, rain, windy, storm);
            redraw();
        },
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
            const run = createFloatRun(canvas, resolve, deadlineMs, drawBackground, scenery?.changed);
            attempt = { id, cast: null, run, deadlineMs, holding: false };
            report("saving", null);
            return id;
        },
        finishSave(id, startFloat, cast = null, biteWaitScale = 1, biteWindowScale = 1) {
            if (disposed || !canvas.isConnected || phase !== "saving" || attempt?.id !== id) return false;
            if (startFloat) {
                attempt.cast = cast;
                report("fishing");
                attempt.run.start(biteWaitScale, biteWindowScale);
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
            if (scenery) document.removeEventListener("visibilitychange", redraw);
            attempt?.run.dispose();
            attempt = null;
            meter.dispose(canvas);
        },
    };
}
