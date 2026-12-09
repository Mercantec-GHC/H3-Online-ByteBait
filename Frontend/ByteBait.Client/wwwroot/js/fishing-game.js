/**
 * Coordinates the casting meter, server receipt, float and level-one fight for one cast.
 * The USB reader claims a scored throw synchronously before it notifies Blazor.
 */
import * as meter from "./timing-meter.js";
import { createFloatRun } from "./float-run.js";
import { createFightRun } from "./fight-run.js";
import { drawNordborgScene } from "./nordborg-scene.js";

// The Oplà accepts hook and fight gestures for 60 seconds after a throw.
const motionWindowMs = 60000;

// The meter, float and fight each restore this artwork before drawing a signal.
// setWeather paints it again in place, so they all show the new weather from their next frame.
function createNordborgBackdrop(canvas) {
    const backdrop = document.createElement("canvas");
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const context = backdrop.getContext("2d");
    if (!context) throw new Error("Unable to draw the Nordborg scene.");
    drawNordborgScene(context);
    return backdrop;
}

// Clear weather, until Blazor sends the lane's weather (S3.4)
const clearWeather = {
    isDay: true, windy: false, rain: false, storm: false,
    greenZoneScale: 1, biteWaitScale: 1, biteWindowScale: 1,
};

export function createFishingGame(canvas, receiver, scene = "plain") {
    const backdrop = scene === "nordborg" ? createNordborgBackdrop(canvas) : null;
    const drawBackground = backdrop ? context => context.drawImage(backdrop, 0, 0) : undefined;
    meter.initialize(canvas, backdrop);
    let weather = clearWeather;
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
        if (attempt.cast?.levelId !== 1) return report("hooked", result, attempt.cast);

        // The float has stopped its loop. Its validated receipt stays on this attempt.
        attempt.run = createFightRun(canvas, receivedAtMs, attempt.deadlineMs, attempt.holding,
            reportFight, drawBackground ?? (context => drawNordborgScene(context, weather)),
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
            // The bite follows the weather at the throw, also if it changes while the float is out
            const run = createFloatRun(canvas, resolve, deadlineMs, drawBackground, weather);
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
        /**
         * The lane's weather from the server (S3.4): { isDay, windy, rain, storm, greenZoneScale,
         * biteWaitScale, biteWindowScale }. The scene and the green zone change at once. The bite timing
         * counts from the next throw. The fight already gets its strength from the cast.
         */
        setWeather(next) {
            if (disposed) return;
            weather = { ...clearWeather, ...next };
            if (backdrop) drawNordborgScene(backdrop.getContext("2d"), weather);
            // A still meter is repainted now. The float and fight repaint the new backdrop on their next change.
            meter.setGreenZoneScale(canvas, weather.greenZoneScale, phase === "ready" || phase === "paused");
            // After a catch, or a hook in practice, the open lake stays on screen until Cast again. Nothing else
            // draws it, so it is shown in the new weather here.
            if (backdrop && canvas.isConnected && (phase === "finished" || phase === "hooked")) {
                canvas.getContext("2d").drawImage(backdrop, 0, 0);
            }
        },
        dispose() {
            disposed = true;
            attempt?.run.dispose();
            attempt = null;
            meter.dispose(canvas);
        },
    };
}
