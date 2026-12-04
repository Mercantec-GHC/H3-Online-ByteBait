/**
 * Defines the nibble and bite timing for a single cast. The float and the hook
 * input can use the same timeline without depending on the rendering frame rate.
 */
const nibbleMs = 800;
const pauseAfterNibbleMs = 900;
const firstWaitMs = 1500;
const biteMs = 1500;

/**
 * The phases in the lane's weather (S3.4). Rain makes the fish bite sooner: the server's biteWaitScale (0.5)
 * shortens the waits before and between the nibbles, and biteWindowScale (1.25) makes the bite last longer.
 * The nibbles themselves keep their length, so they are as easy to see as in clear weather.
 */
function phasesFor({ biteWaitScale = 1, biteWindowScale = 1 } = {}) {
    for (const scale of [biteWaitScale, biteWindowScale]) {
        if (!Number.isFinite(scale) || scale <= 0) throw new RangeError("A bite scale must be a positive number.");
    }
    const wait = ms => Math.round(ms * biteWaitScale);
    return [
        { state: "waiting", durationMs: wait(firstWaitMs) },
        { state: "nibble", durationMs: nibbleMs },
        { state: "waiting", durationMs: wait(pauseAfterNibbleMs) },
        { state: "nibble", durationMs: nibbleMs },
        { state: "waiting", durationMs: wait(pauseAfterNibbleMs) },
        { state: "bite", durationMs: Math.round(biteMs * biteWindowScale) },
    ];
}

const totalMs = phases => phases.reduce((total, phase) => total + phase.durationMs, 0);

// The length of a cast in clear weather
export const hookDurationMs = totalMs(phasesFor());

/**
 * Creates an independent attempt. Call update(elapsedMs) to read the phase or
 * hook(elapsedMs) to apply a pull. Both take milliseconds since this attempt
 * started and return its current state. Its first outcome lasts for the cast.
 * The optional weather effects ({ biteWaitScale, biteWindowScale }) change the timing.
 */
export function createHookAttempt(effects) {
    const phases = phasesFor(effects);
    let outcome = null;

    function update(elapsedMs) {
        if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
            throw new RangeError("Elapsed time must be a finite, non-negative number of milliseconds.");
        }
        if (outcome !== null) return outcome;

        let endMs = 0;
        for (const phase of phases) {
            endMs += phase.durationMs;
            if (elapsedMs < endMs) return phase.state;
        }

        outcome = "escaped";
        return outcome;
    }

    function hook(elapsedMs) {
        const state = update(elapsedMs);
        if (state === "nibble") {
            outcome = "scared";
        } else if (state === "bite") {
            outcome = "hooked";
        }
        return outcome ?? state;
    }

    return { update, hook, durationMs: totalMs(phases) };
}
