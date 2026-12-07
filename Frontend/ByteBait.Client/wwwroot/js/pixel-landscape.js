/** Shared shapes for painting static landscapes at the fishing canvas's native resolution. */
// Fill the space between a stepped outline and a horizontal baseline on the native pixel grid.
export function fillProfile(context, color, baseline, points) {
    context.fillStyle = color;
    for (let i = 1; i < points.length; i++) {
        const [left, fromY] = points[i - 1];
        const [right, toY] = points[i];
        for (let x = left; x < right; x++) {
            const y = fromY + Math.round((toY - fromY) * (x - left) / (right - left));
            context.fillRect(x, Math.min(y, baseline), 1, Math.abs(baseline - y));
        }
    }
}

// Short, single-pixel strokes break up large areas of flat sky, foliage or water.
export function drawStrokes(context, color, strokes) {
    context.fillStyle = color;
    for (const [x, y, width] of strokes) context.fillRect(x, y, width, 1);
}
