// Drives one fight at a time using the same gesture objects as the USB reader.
import assert from "node:assert/strict";
import test from "node:test";
import { createFightAttempt } from "../ByteBait.Client/wwwroot/js/fight-attempt.js";

const tiltLeft = { type: "tilt", direction: "left" };
const tiltRight = { type: "tilt", direction: "right" };
const hold = { type: "hold", holding: true };
const release = { type: "hold", holding: false };
const yank = { type: "yank" };
const strengthCases = [[0.8, 58], [1.0, 60], [1.2, 62], [1.5, 65]];

for (const [strength, afterFishPull] of strengthCases) {
    test(`a left-swimming fish with strength ${strength} reels in to 40 or pulls away to ${afterFishPull}`, () => {
        const correct = createFightAttempt("left", strength);
        const wrong = createFightAttempt("left", strength);
        assert.equal(correct.distance, 50);
        assert.equal(wrong.distance, 50);

        assert.equal(correct.applyInput(tiltRight), null);
        assert.equal(correct.distance, 40);
        assert.equal(wrong.applyInput(tiltLeft), null);
        assert.equal(wrong.distance, afterFishPull);
    });
}

test("an explicit fight strength must be a finite positive number", () => {
    for (const invalid of [0, -1, NaN, Infinity, -Infinity, null, "1.2"]) {
        assert.throws(() => createFightAttempt("left", invalid), RangeError);
    }
});

test("a fish swimming right comes closer on a left pull and gets farther away on a right pull", () => {
    const correct = createFightAttempt("right");
    const wrong = createFightAttempt("right");

    assert.equal(correct.applyInput(tiltLeft), null);
    assert.equal(correct.distance, 40);
    assert.equal(wrong.applyInput(tiltRight), null);
    assert.equal(wrong.distance, 60);
});

test("one correct pull followed by one wrong pull restores the starting distance", () => {
    const fight = createFightAttempt("right");
    fight.applyInput(tiltLeft);
    fight.applyInput(tiltRight);
    assert.equal(fight.distance, 50);
});

for (const [outcome, pull, boundary] of [["caught", tiltRight, 0], ["lost", tiltLeft, 100]]) {
    test(`the fifth pull reports ${outcome} once and locks the fight at ${boundary}`, () => {
        const fight = createFightAttempt("left");
        for (let count = 0; count < 4; count++) {
            assert.equal(fight.applyInput(pull), null);
            assert.equal(fight.outcome, null);
        }

        assert.equal(fight.applyInput(pull), outcome);
        assert.equal(fight.distance, boundary);
        for (const extraPull of [tiltLeft, tiltRight]) {
            assert.equal(fight.applyInput(extraPull), null);
            assert.equal(fight.outcome, outcome);
            assert.equal(fight.distance, boundary);
        }

        const nextFight = createFightAttempt("left");
        assert.equal(nextFight.outcome, null);
        assert.equal(nextFight.distance, 50);
        assert.equal(fight.outcome, outcome);
    });
}

test("holding, releasing and yanking leave the swimming fish at the same distance", () => {
    const fight = createFightAttempt("left");
    fight.applyInput(tiltRight);
    for (const event of [{ type: "hold", holding: true }, { type: "hold", holding: false }, { type: "yank" }]) {
        assert.equal(fight.applyInput(event), null);
        assert.equal(fight.distance, 40);
        assert.equal(fight.outcome, null);
    }
});

test("four wrong pulls at strength 1.5 stop at 100 and report the loss once", () => {
    const fight = createFightAttempt("left", 1.5);
    for (const distance of [65, 80, 95]) {
        assert.equal(fight.applyInput(tiltLeft), null);
        assert.equal(fight.distance, distance);
    }
    assert.equal(fight.applyInput(tiltLeft), "lost");
    assert.equal(fight.distance, 100);
    assert.equal(fight.applyInput(tiltRight), null);
    assert.equal(fight.update(30000), null);
    assert.equal(fight.distance, 100);
});

test("six correct pulls from 58 stop at zero and report the catch once", () => {
    const fight = createFightAttempt("left", 0.8);
    assert.equal(fight.applyInput(tiltLeft), null);
    assert.equal(fight.distance, 58);
    for (const distance of [48, 38, 28, 18, 8]) {
        assert.equal(fight.applyInput(tiltRight), null);
        assert.equal(fight.distance, distance);
    }
    assert.equal(fight.applyInput(tiltRight), "caught");
    assert.equal(fight.distance, 0);
    assert.equal(fight.applyInput(tiltLeft), null);
    assert.equal(fight.update(30000), null);
    assert.equal(fight.distance, 0);
});

test("only left and right can define a fish direction or move the fish on a tilt", () => {
    assert.throws(() => createFightAttempt("up"), RangeError);
    const fight = createFightAttempt("right");
    assert.equal(fight.applyInput({ type: "tilt", direction: "up" }), null);
    assert.equal(fight.distance, 50);
});

// Milliseconds since hooking at level one, as seen by the player.
// A swim phase without a correct pull lets the fish pull away when it ends, so a fight left alone
// has gained two pulls (+10 × strength each, at 5 and 12.5 seconds) by the time the first flee starts.
const firstTurn = 5000;
const secondSwim = 7500;
const fleeWarning = 12500;
const firstFlee = 15000;
const firstBlue = 15500;
const fleeDeadline = 19000;

test("the turn warning previews the new direction and pauses pulls until the fish turns", () => {
    const fight = createFightAttempt("left");
    fight.applyInput(tiltRight, firstTurn - 1);
    assert.equal(fight.phase, "swimming");
    assert.equal(fight.distance, 40);
    assert.equal(fight.warningDirection, null);

    fight.applyInput(tiltRight, firstTurn);
    assert.equal(fight.phase, "turnWarning");
    assert.equal(fight.fishDirection, "left");
    assert.equal(fight.warningDirection, "right");
    fight.update(secondSwim - 1);
    fight.applyInput(tiltLeft);
    assert.equal(fight.distance, 40);

    fight.applyInput(tiltLeft, secondSwim);
    assert.equal(fight.phase, "swimming");
    assert.equal(fight.fishDirection, "right");
    assert.equal(fight.warningDirection, null);
    assert.equal(fight.distance, 30);
});

test("a hold carried into the flee starts earning its 500 ms only when the warning ends", () => {
    const fight = createFightAttempt("right");
    fight.applyInput(hold, 1000);
    fight.update(fleeWarning - 1);
    assert.equal(fight.phase, "swimming");
    fight.applyInput(tiltRight, fleeWarning);
    assert.equal(fight.phase, "fleeWarning");
    assert.equal(fight.warningDirection, null);
    fight.update(firstFlee - 1);
    assert.equal(fight.phase, "fleeWarning");

    fight.applyInput(tiltRight, firstFlee);
    assert.equal(fight.phase, "fleeing");
    fight.applyInput(yank, firstBlue - 1);
    assert.equal(fight.phase, "fleeing");
    assert.equal(fight.distance, 70);
    fight.update(firstBlue);
    assert.equal(fight.phase, "yankReady");
});

test("releasing before the signal restarts hold timing; repeated HOLD:1 preserves it", () => {
    const fight = createFightAttempt("left");
    fight.applyInput(hold, firstFlee + 100);
    fight.applyInput(release, firstBlue + 99);
    fight.update(firstBlue + 400);
    assert.equal(fight.phase, "fleeing");
    fight.applyInput(hold, firstBlue + 500);
    fight.applyInput(hold, firstBlue + 800);
    fight.update(firstBlue + 999);
    assert.equal(fight.phase, "fleeing");
    fight.update(firstBlue + 1000);
    assert.equal(fight.phase, "yankReady");
    assert.equal(fight.distance, 70);
});

test("release followed by yank in one USB read reels in once, including at window opening", () => {
    for (const yankAtMs of [firstBlue, fleeDeadline - 1]) {
        const fight = createFightAttempt("left");
        fight.applyInput(hold, firstFlee - 400);
        fight.applyInput(release, yankAtMs);
        assert.equal(fight.phase, "yankReady");
        assert.equal(fight.applyInput(yank, yankAtMs), null);
        assert.equal(fight.phase, "swimming");
        assert.equal(fight.fishDirection, "right");
        assert.equal(fight.distance, 60);
        fight.applyInput(yank, yankAtMs);
        assert.equal(fight.distance, 60);

        fight.update(yankAtMs + firstTurn);
        assert.equal(fight.phase, "turnWarning");
        assert.equal(fight.warningDirection, "left");
    }
});

// The distance when the first flee starts, after two swims without a correct pull
const beforeFlee = strength => 50 + 2 * 10 * strength;

for (const [strength, afterFishPull] of strengthCases) {
    test(`a hold completed at the flee deadline earns a full yank window and reels in 10 at strength ${strength}`, () => {
        const fight = createFightAttempt("left", strength);
        fight.applyInput(hold, fleeDeadline - 500);
        fight.update(fleeDeadline);
        assert.equal(fight.phase, "yankReady");
        fight.applyInput(yank, fleeDeadline + 3499);
        assert.equal(fight.distance, beforeFlee(strength) - 10);
    });

    test(`missing either deadline at strength ${strength} lets the fish pull away to ${afterFishPull} once`, () => {
        for (const holdAtMs of [null, fleeDeadline - 499, firstFlee]) {
            const fight = createFightAttempt("left", strength);
            if (holdAtMs !== null) fight.applyInput(hold, holdAtMs);
            fight.update(fleeDeadline - 1);
            assert.equal(fight.phase, holdAtMs === firstFlee ? "yankReady" : "fleeing");
            assert.equal(fight.distance, beforeFlee(strength));

            // A hold at flee onset earns blue 500 ms later; both paths expire at 19 seconds.
            fight.applyInput(yank, fleeDeadline);
            assert.equal(fight.distance, beforeFlee(strength) + afterFishPull - 50);
            fight.update(fleeDeadline);
            assert.equal(fight.distance, beforeFlee(strength) + afterFishPull - 50);
            assert.equal(fight.phase, "swimming");
            assert.equal(fight.fishDirection, "right");
            // Reel in once, so this swim doesn't cost another pull (at strength 1.5 that would lose the fish)
            fight.applyInput(tiltLeft, fleeDeadline + 1);
            fight.update(fleeDeadline + firstTurn);
            assert.equal(fight.phase, "turnWarning");
            assert.equal(fight.warningDirection, "left");
        }
    });
}

test("a valid yank lands the fish at zero and reports the catch once", () => {
    const fight = createFightAttempt("left");
    for (let count = 0; count < 3; count++) fight.applyInput(tiltRight);
    // The fish turned right at 7.5 seconds: one left pull in that swim keeps it from pulling away
    fight.applyInput(tiltLeft, secondSwim + 500);
    assert.equal(fight.distance, 10);
    fight.applyInput(hold, firstFlee);
    assert.equal(fight.applyInput(yank, firstBlue), "caught");
    assert.equal(fight.update(25000), null);
    assert.equal(fight.applyInput(yank, 25000), null);
    assert.equal(fight.outcome, "caught");
    assert.equal(fight.phase, "finished");
    assert.equal(fight.distance, 0);
});

test("either a clock update or an input can discover a terminal timeout exactly once", () => {
    for (const expire of [fight => fight.update(fleeDeadline), fight => fight.applyInput(tiltLeft, fleeDeadline)]) {
        const fight = createFightAttempt("left");
        for (let count = 0; count < 4; count++) fight.applyInput(tiltLeft);
        assert.equal(expire(fight), "lost");
        assert.equal(fight.applyInput(tiltLeft, fleeDeadline), null);
        assert.equal(fight.update(25000), null);
        assert.equal(fight.outcome, "lost");
        assert.equal(fight.phase, "finished");
        assert.equal(fight.distance, 100);
    }
});

test("skipping frames replays the same warnings, hold and timeouts at their original times", () => {
    const dense = createFightAttempt("left");
    const sparse = createFightAttempt("left");
    dense.applyInput(hold, 0);
    sparse.applyInput(hold, 0);
    // Left alone: +10 at 5 s and 12.5 s, the missed yank +10 at 19 s and the next swim +10 at 24 s
    for (let ms = 0; ms < 26000; ms += 37) dense.update(ms);
    for (const fight of [dense, sparse]) {
        fight.update(26000);
        assert.equal(fight.distance, 90);
        assert.equal(fight.phase, "turnWarning");
        assert.equal(fight.fishDirection, "right");
        assert.equal(fight.warningDirection, "left");
        assert.equal(fight.update(100000), "lost");
        assert.equal(fight.update(100000), null);
    }
});

test("a late input cannot move the fish in a newer phase or rewind the hold timer", () => {
    const fight = createFightAttempt("left");
    fight.applyInput(hold, firstFlee);
    fight.update(firstFlee + 300);
    fight.applyInput(release, firstFlee + 100);
    fight.update(firstBlue);
    assert.equal(fight.phase, "yankReady");
    fight.applyInput(yank, firstFlee + 400);
    assert.equal(fight.distance, 70);
    fight.applyInput(yank);
    assert.equal(fight.distance, 60);
});

// ---------- A swim without a correct pull (found in the integration test, #28) ----------

for (const [strength, afterFishPull] of strengthCases) {
    test(`a swim that ends without a correct pull lets the fish pull away to ${afterFishPull} at strength ${strength}`, () => {
        const fight = createFightAttempt("left", strength);
        fight.update(firstTurn - 1);
        assert.equal(fight.distance, 50);
        fight.update(firstTurn);
        assert.equal(fight.phase, "turnWarning");
        assert.equal(fight.distance, afterFishPull);
    });
}

test("one correct pull in the swim keeps the fish from pulling away when it ends", () => {
    const fight = createFightAttempt("left");
    fight.applyInput(tiltRight, 4999);
    fight.update(firstTurn);
    assert.equal(fight.distance, 40);
});

test("a wrong pull alone costs twice: once at the pull and once when the swim ends", () => {
    const fight = createFightAttempt("left");
    fight.applyInput(tiltLeft, 1000);
    assert.equal(fight.distance, 60);
    fight.update(firstTurn);
    assert.equal(fight.distance, 70);
});

test("a pull during the turn warning doesn't count for the next swim", () => {
    const fight = createFightAttempt("left");
    fight.applyInput(tiltRight, 1000);
    fight.applyInput(tiltLeft, firstTurn + 100); // Ignored: the fish hasn't turned yet
    fight.update(fleeWarning);
    assert.equal(fight.phase, "fleeWarning");
    assert.equal(fight.distance, 50);
});

test("doing nothing loses the fish once it reaches 100", () => {
    const fight = createFightAttempt("left", 1.5);
    // +15 at 5 s and 12.5 s, the missed flee +15 at 19 s, the next swim +15 at 24 s and so on
    assert.equal(fight.update(100000), "lost");
    assert.equal(fight.distance, 100);
    assert.equal(fight.phase, "finished");
});
