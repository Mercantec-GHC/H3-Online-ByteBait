/** Draws the level-one line and water signals over Nordborg's 320 × 180 backdrop. */
const rodTip = { x: 202, y: 71 };
const shadow = "#254354";
const line = "#fff1cb";
const foam = "#def2df";
const waterLight = "#94c9bf";

/** Describes the player's action or the fish's upcoming move during a warning. */
export function fightInstruction(fight) {
    switch (fight.phase) {
        case "swimming": return fight.fishDirection === "left" ? "Pull right and lift." : "Pull left and lift.";
        case "turnWarning": return fight.warningDirection === "right" ? "Get ready to pull left." : "Get ready to pull right.";
        case "fleeWarning": return "Fish about to flee. Get ready to hold still.";
        case "fleeing": return "Hold the rod still.";
        case "yankReady": return "Yank now!";
    }
}

// Six short animation steps settle into a readable pose for the rest of the phase.
const lastStep = 5;
export function fightAnimationStep(fight, reducedMotion) {
    if (reducedMotion || fight.phase === "swimming" || fight.phase === "yankReady") return lastStep;
    return Math.min(lastStep, Math.floor(fight.phaseElapsedMs / 110));
}

/** Plot connected native pixels, keeping the fishing line and foam crisp when scaled. */
function segment(ctx, x1, y1, x2, y2) {
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    for (let i = 0; i <= steps; i++) {
        const t = i / (steps || 1);
        ctx.fillRect(Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t), 1, 1);
    }
}

function drawLine(ctx, x, y, sag) {
    const midX = Math.round((rodTip.x + x) / 2);
    const midY = Math.round((rodTip.y + y) / 2) + sag;
    for (const [ink, offset] of [[shadow, 1], [line, 0]]) {
        ctx.fillStyle = ink;
        segment(ctx, rodTip.x, rodTip.y + offset, midX, midY + offset);
        segment(ctx, midX, midY + offset, x, y + offset);
    }
}

function drawSidePull(ctx, direction, turning, step) {
    const side = direction === "left" ? -1 : 1;
    // Keep both water targets above the hands, including the first frame of a right turn.
    const reach = turning ? 52 + step * 6 : 82;
    const x = 191 + side * reach;
    const y = turning ? 104 : 109;
    drawLine(ctx, x, y, turning ? 4 : 1);
    ctx.fillStyle = waterLight;
    ctx.fillRect(x - 10, y + 2, 20, 1);
    ctx.fillStyle = foam;
    segment(ctx, x, y, x - side * 9, y - 2);
    if (turning) {
        // Two short crests point towards the coming turn even on its first frame.
        for (const lead of [4, 10]) {
            const tip = x + side * lead;
            segment(ctx, tip - side * 4, y - 4, tip, y - 1);
            segment(ctx, tip, y - 1, tip - side * 4, y + 2);
        }
    }
}

function drawSplash(ctx, step) {
    const x = 159, y = 112;
    const radius = 8 + 2 * step;
    drawLine(ctx, x, y, 4);
    ctx.fillStyle = waterLight;
    ctx.fillRect(x - radius, y + 2, radius * 2 + 1, 2);
    for (const side of [-1, 1]) {
        ctx.fillStyle = foam;
        segment(ctx, x + side * 2, y, x + side * (radius - 3), y - 7);
        segment(ctx, x + side * 3, y, x + side * (radius - 3), y - 5);
        ctx.fillRect(x + side * radius - 1, y - 10 - Math.min(step, 2), 3, 3);
        ctx.fillRect(x + side * 5 - 1, y - 13 + step, 2, 3);
    }
    ctx.fillRect(x - 1, y - 4, 3, 4);
    ctx.fillStyle = line;
    ctx.fillRect(x - 4, y - 1, 9, 2);
}

function drawWake(ctx, y) {
    const x = 159;
    drawLine(ctx, x, y, 0);
    for (const side of [-1, 1]) {
        ctx.fillStyle = foam;
        segment(ctx, x + side, y, x + side * 12, y + 6);
        ctx.fillStyle = waterLight;
        segment(ctx, x + side * 6, y + 6, x + side * 18, y + 10);
    }
}

function drawYankArrow(ctx, x, y) {
    // Outline and highlight keep the upward silhouette readable against the lake.
    for (let row = 0; row < 8; row++) {
        ctx.fillStyle = shadow;
        ctx.fillRect(x - row - 1, y + row, 2 * row + 3, 2);
        ctx.fillStyle = row < 2 ? foam : "#68c9ff";
        ctx.fillRect(x - row, y + row, 2 * row + 1, 1);
    }
    ctx.fillStyle = shadow;
    ctx.fillRect(x - 3, y + 8, 7, 7);
    ctx.fillStyle = "#68c9ff";
    ctx.fillRect(x - 2, y + 7, 5, 7);
}

/** The caller restores the backdrop before each changed pose and when the fight ends. */
export function drawFightSignal(ctx, fight, step) {
    switch (fight.phase) {
        case "swimming": return drawSidePull(ctx, fight.fishDirection, false, step);
        case "turnWarning": return drawSidePull(ctx, fight.warningDirection, true, step);
        case "fleeWarning": return drawSplash(ctx, step);
        case "fleeing": return drawWake(ctx, 108 - 3 * step);
        case "yankReady":
            drawWake(ctx, 93);
            drawYankArrow(ctx, 159, 75);
            break;
    }
}
