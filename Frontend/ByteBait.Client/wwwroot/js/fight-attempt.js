/** Models one hooked fish using elapsed fight time and gestures decoded by the USB reader. */
const distanceRules = { min: 0, start: 50, max: 100, step: 10 };
// Allow time to read the cue and reset the physical rod between deliberate pulls.
const timing = { swimMs: 5000, warningMs: 2500, fleeMs: 4000, holdMs: 500, yankMs: 3500 };

function opposite(direction) {
    return direction === "left" ? "right" : "left";
}

function isSideDirection(direction) {
    return direction === "left" || direction === "right";
}

/**
 * Starts an independent fight with the fish swimming left or right.
 * The cast's fightStrength scales the distance the fish gains on a wrong pull or missed deadline.
 * A swim phase that ends without a correct pull also counts as a missed deadline: the fish pulls away.
 * It defaults to neutral strength and must be a finite positive number.
 * update(elapsedMs) and applyInput(event, elapsedMs) return the outcome once,
 * on the call that ends the fight. Both take milliseconds since fight start.
 * Omit the time to reuse the last update. Calls from an earlier instant are ignored.
 * Read the getters after each call to render the current phase and distance.
 */
export function createFightAttempt(fishDirection, fightStrength = 1) {
    if (!isSideDirection(fishDirection)) {
        throw new RangeError("Fish direction must be left or right.");
    }
    if (!Number.isFinite(fightStrength) || fightStrength <= 0) {
        throw new RangeError("Fight strength must be a finite, positive number.");
    }
    const fishPullDistance = distanceRules.step * fightStrength;
    let distance = distanceRules.start;
    let outcome = null;
    let phase = "swimming";
    let phaseStartedAtMs = 0;
    let nextWarning = "turnWarning";
    let phaseEndsAtMs = timing.swimMs;
    let lastElapsedMs = 0;
    let heldSinceMs = null;
    // A correct pull in the current swim phase. Without one, the fish pulls away when the phase ends.
    let reeledThisSwim = false;

    function enterPhase(name, startMs, durationMs) {
        phase = name;
        if (name === "swimming") reeledThisSwim = false;
        phaseStartedAtMs = startMs;
        phaseEndsAtMs = startMs + durationMs;
    }

    function changeDistance(delta) {
        distance = Math.max(distanceRules.min, Math.min(distanceRules.max, distance + delta));
        if (distance === distanceRules.min) outcome = "caught";
        if (distance === distanceRules.max) outcome = "lost";
        if (outcome !== null) phase = "finished";
        return outcome;
    }

    function finishFlee(atMs, delta) {
        enterPhase("swimming", atMs, timing.swimMs);
        return changeDistance(delta);
    }

    function endPhase(atMs) {
        switch (phase) {
            case "swimming": {
                const missed = !reeledThisSwim;
                enterPhase(nextWarning, atMs, timing.warningMs);
                if (missed) changeDistance(fishPullDistance);
                break;
            }
            case "turnWarning":
                fishDirection = opposite(fishDirection);
                nextWarning = "fleeWarning";
                enterPhase("swimming", atMs, timing.swimMs);
                break;
            case "fleeWarning":
                // A hold already reported by the rod starts earning time at flee onset.
                if (heldSinceMs !== null) heldSinceMs = atMs;
                nextWarning = "turnWarning";
                enterPhase("fleeing", atMs, timing.fleeMs);
                break;
            case "fleeing":
            case "yankReady":
                finishFlee(atMs, fishPullDistance);
                break;
        }
    }

    function update(elapsedMs = lastElapsedMs) {
        if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
            throw new RangeError("Elapsed time must be a finite, non-negative number of milliseconds.");
        }
        if (outcome !== null || elapsedMs < lastElapsedMs) return null;
        lastElapsedMs = elapsedMs;
        // Advance at the actual deadlines even when a single call spans several phases.
        while (outcome === null) {
            if (phase === "fleeing" && heldSinceMs !== null) {
                const readyAtMs = heldSinceMs + timing.holdMs;
                if (readyAtMs <= phaseEndsAtMs && readyAtMs <= elapsedMs) {
                    enterPhase("yankReady", readyAtMs, timing.yankMs);
                }
            }
            if (elapsedMs < phaseEndsAtMs) break;
            endPhase(phaseEndsAtMs);
        }
        return outcome;
    }

    function applyInput(event, elapsedMs = lastElapsedMs) {
        const timedOutcome = update(elapsedMs);
        if (outcome !== null || elapsedMs < lastElapsedMs) return timedOutcome;

        // HOLD is edge-triggered. Releasing the rod after the signal leaves the yank window open.
        if (event?.type === "hold") {
            if (event.holding === true) heldSinceMs ??= elapsedMs;
            if (event.holding === false) heldSinceMs = null;
            return null;
        }
        if (phase === "yankReady" && event?.type === "yank") {
            return finishFlee(elapsedMs, -distanceRules.step);
        }
        if (phase !== "swimming" || event?.type !== "tilt" || !isSideDirection(event.direction)) {
            return null;
        }
        if (event.direction === fishDirection) return changeDistance(fishPullDistance);
        reeledThisSwim = true;
        return changeDistance(-distanceRules.step);
    }

    return {
        get distance() { return distance; },
        get outcome() { return outcome; },
        get phase() { return phase; },
        get yankEndsAtMs() { return phase === "yankReady" ? phaseEndsAtMs : null; },
        get phaseElapsedMs() { return lastElapsedMs - phaseStartedAtMs; },
        get fishDirection() { return fishDirection; },
        get warningDirection() { return phase === "turnWarning" ? opposite(fishDirection) : null; },
        update,
        applyInput,
    };
}
