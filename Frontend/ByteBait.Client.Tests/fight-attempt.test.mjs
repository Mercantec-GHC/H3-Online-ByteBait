// Drives one fight at a time using the same gesture objects as the USB reader.
import assert from "node:assert/strict";
import test from "node:test";
import { createFightAttempt } from "../ByteBait.Client/wwwroot/js/fight-attempt.js";

const tiltLeft = { type: "tilt", direction: "left" };
const tiltRight = { type: "tilt", direction: "right" };
const hold = { type: "hold", holding: true };
const release = { type: "hold", holding: false };
const yank = { type: "yank" };

test("a fish swimming left comes closer on a right pull and gets farther away on a left pull", () => {
    const correct = createFightAttempt("left");
    const wrong = createFightAttempt("left");
    assert.equal(correct.distance, 50);
    assert.equal(wrong.distance, 50);

    assert.equal(correct.applyInput(tiltRight), null);
    assert.equal(correct.distance, 40);
    assert.equal(wrong.applyInput(tiltLeft), null);
    assert.equal(wrong.distance, 60);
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

test("only left and right can define a fish direction or move the fish on a tilt", () => {
    assert.throws(() => createFightAttempt("up"), RangeError);
    const fight = createFightAttempt("right");
    assert.equal(fight.applyInput({ type: "tilt", direction: "up" }), null);
    assert.equal(fight.distance, 50);
});

// Milliseconds since hooking at level one, as seen by the player.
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
    assert.equal(fight.distance, 50);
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
    assert.equal(fight.distance, 50);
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
        assert.equal(fight.distance, 40);
        fight.applyInput(yank, yankAtMs);
        assert.equal(fight.distance, 40);

        fight.update(yankAtMs + firstTurn);
        assert.equal(fight.phase, "turnWarning");
        assert.equal(fight.warningDirection, "left");
    }
});

test("a hold completed by the flee deadline earns the full yank window", () => {
    const fight = createFightAttempt("left");
    fight.applyInput(hold, fleeDeadline - 500);
    fight.update(fleeDeadline);
    assert.equal(fight.phase, "yankReady");
    fight.applyInput(yank, fleeDeadline + 3499);
    assert.equal(fight.distance, 40);
});

test("missing either deadline costs one step and restarts the swim in the same direction", () => {
    for (const holdAtMs of [null, fleeDeadline - 499, firstFlee]) {
        const fight = createFightAttempt("left");
        if (holdAtMs !== null) fight.applyInput(hold, holdAtMs);
        fight.update(fleeDeadline - 1);
        assert.equal(fight.phase, holdAtMs === firstFlee ? "yankReady" : "fleeing");
        assert.equal(fight.distance, 50);

        // A hold at flee onset earns blue 500 ms later; both paths expire at 19 seconds.
        fight.applyInput(yank, fleeDeadline);
        fight.update(fleeDeadline);
        assert.equal(fight.phase, "swimming");
        assert.equal(fight.fishDirection, "right");
        assert.equal(fight.distance, 60);
        fight.update(fleeDeadline + firstTurn);
        assert.equal(fight.phase, "turnWarning");
        assert.equal(fight.warningDirection, "left");
    }
});

test("a valid yank lands the fish at zero and reports the catch once", () => {
    const fight = createFightAttempt("left");
    for (let count = 0; count < 4; count++) fight.applyInput(tiltRight);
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
    for (let ms = 0; ms < 43100; ms += 37) dense.update(ms);
    for (const fight of [dense, sparse]) {
        fight.update(43100);
        assert.equal(fight.distance, 70);
        assert.equal(fight.phase, "turnWarning");
        assert.equal(fight.fishDirection, "left");
        assert.equal(fight.warningDirection, "right");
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
    assert.equal(fight.distance, 50);
    fight.applyInput(yank);
    assert.equal(fight.distance, 40);
});
