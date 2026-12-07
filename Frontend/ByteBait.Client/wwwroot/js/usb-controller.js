import { createWifiSerial } from "./wifi-transport.js";
/**
 * Exchanges Oplà v1 lines with the game page and sends meter and fight feedback to the rod.
 * A newline completes a message; read boundaries have no meaning in the protocol.
 */
const pingIntervalMs = 5000;
const replyTimeoutMs = 15000;
// Give a healthy port time to turn its lights off without holding navigation up on a stalled write.
const ledShutdownTimeoutMs = 250;
// The Oplà USB sketch collects peak strength for WINDOW_MS after the trigger before sending THROW.
const throwWindowMs = 250;
const encoder = new TextEncoder();
// Do not reuse an old port's echo token when reconnecting or revisiting the game.
let nextPingNumber = 1;

function parseLine(line) {
    const [command, value, thirdField] = line.split(":");
    if (command === "ERR" || !line) return null;
    if ((line === "HELLO:USB:1" || line === "HELLO:WIFI:1")) return { type: "hello" };
    if (command === "HELLO") return { type: "error", code: "ARGS" };
    if (command === "HOOK") {
        return value === undefined ? { type: "hook" } : { type: "error", code: "ARGS" };
    }

    if (command === "PONG" || command === "THROW") {
        if (thirdField !== undefined || !/^-?\d+$/.test(value)) {
            return { type: "error", code: "ARGS" };
        }
        if (value.startsWith("-")) return { type: "error", code: "RANGE" };
        // Keep the echoed counter exact, even for a long sequence of decimal digits.
        if (command === "PONG") return { type: "pong", counter: value };
        const strength = Number(value);
        return strength <= 100 ? { type: "throw", strength } : { type: "error", code: "RANGE" };
    }

    // Calibration replies (S3.17, docs/protocol.md section 11), whole numbers in milli-g
    if (command === "CALREST" || command === "CALMOVE") {
        const count = command === "CALREST" ? 3 : 4;
        if (thirdField !== undefined || !numberList(count).test(value ?? "")) return { type: "error", code: "ARGS" };
        return { type: command === "CALREST" ? "calRest" : "calMove", values: value.split(",").map(Number) };
    }
    if (command === "CALFAIL") {
        return thirdField === undefined && /^(REST|MOVE)$/.test(value ?? "")
            ? { type: "calFail", step: value } : { type: "error", code: "ARGS" };
    }
    if (line === "CFG:OK") return { type: "cfgOk" };

    if (line === "TILT:L") return { type: "tilt", direction: "left" };
    if (line === "TILT:R") return { type: "tilt", direction: "right" };
    if (line === "HOLD:1") return { type: "hold", holding: true };
    if (line === "HOLD:0") return { type: "hold", holding: false };
    if (line === "YANK") return { type: "yank" };
    return { type: "error", code: "UNKNOWN" };
}

function numberList(count) {
    return new RegExp(`^-?\\d{1,5}(,-?\\d{1,5}){${count - 1}}$`);
}

// How long the game waits for the Oplà to answer one calibration step. The Oplà gives up after 10 s itself.
const calibrationReplyMs = 12000;
const configReplyMs = 3000;

/** Creates one bounded line buffer per connection. A discarded suffix cannot become a new cast. */
export function createUsbLineReader() {
    let line = "";
    let tooLong = false;
    return function read(bytes) {
        const events = [];
        for (const byte of bytes) {
            if (byte === 13) continue;
            if (byte === 10) {
                const event = tooLong ? { type: "error", code: "TOOLONG" } : parseLine(line);
                if (event) events.push(event);
                line = "";
                tooLong = false;
            } else if (line.length < 32) {
                line += String.fromCharCode(byte);
            } else {
                tooLong = true;
            }
        }
        return events;
    };
}

/** Look up the frame visible at the estimated trigger before crossing the Blazor interop boundary. */
function assessThrow(session, strength, receivedAtMs) {
    const result = { strength, receivedAtMs, zone: null, castAt: null, reason: null };
    if (session.oneWayMs === null) return { ...result, reason: "missingLatency" };

    const castTimeMs = receivedAtMs - throwWindowMs - session.oneWayMs;
    const frame = session.game?.readMeterAt(castTimeMs);
    if (!frame) return { ...result, reason: "missingHistory" };

    // A single painted frame may cover several trigger times. Keep the trigger time for the cast.
    return { ...result, zone: frame.zone, castAt: new Date(performance.timeOrigin + castTimeMs).toISOString() };
}

/**
 * Owns one game page's port selection, read loop and .NET receiver. Each successful
 * open gets a fresh line buffer. Tests can supply a simulated Web Serial adapter.
 */
export function createUsbController(receiver, serial = navigator.serial) {
    let active = null;
    let disposed = false;

    async function notify(method, ...args) {
        if (!disposed) await receiver.invokeMethodAsync(method, ...args);
    }

    /** Stop accepting replies before cancelling I/O. The first reason is shown after cleanup. */
    function stopSession(session, reason, turnOff = false) {
        if (session.endState) return;
        session.endState = reason;
        session.unsubscribeFeedback?.();
        globalThis.document?.removeEventListener("visibilitychange", checkVisibleConnection);
        session.game?.disconnectCast();
        clearTimeout(session.timer);
        session.pendingPings.clear();
        session.waiter?.finish(null);
        const stopWriter = turnOff && session.unsubscribeFeedback
            ? finishLedOutput(session) : session.writer?.abort();
        session.ioStopped = Promise.allSettled([session.reader?.cancel(), stopWriter]);
    }

    /** On an intentional close, let the current write finish, then send OFF on that same writer. */
    async function finishLedOutput(session) {
        const writer = session.writer;
        let abort;
        const timer = setTimeout(() => { abort = writer.abort().catch(() => {}); }, ledShutdownTimeoutMs);
        try {
            await session.writes;
            if (!abort && session.lastColor !== "off") await writer.write(encoder.encode("LED:OFF\n"));
        } finally {
            clearTimeout(timer);
            await abort;
        }
    }

    // A suspended tab may run its read or write callbacks before its overdue timer.
    function isLiveAt(session, now) {
        if (now >= session.deadline) stopSession(session, "timedOut");
        return !session.endState;
    }

    // On returning from a suspended tab the heartbeat timer may still be queued.
    function checkVisibleConnection() {
        if (!document.hidden && active) isLiveAt(active, performance.now());
    }

    /** All commands use the port's single writer. Ignore queued work after teardown. */
    function enqueueWrite(session, write) {
        session.writes = session.writes.then(() => {
            const now = performance.now();
            if (isLiveAt(session, now)) return write(now);
        }).catch(() => stopSession(session, "writeFailed"));
        return session.writes;
    }

    function writeLine(session, line, beforeWrite) {
        return enqueueWrite(session, now => {
            beforeWrite?.(now);
            return session.writer.write(encoder.encode(line + "\n"));
        });
    }

    function writeColor(session, color) {
        session.lastColor = color;
        return session.writer.write(encoder.encode("LED:" + color.toUpperCase() + "\n"));
    }

    /** A pending meter or yank color may change until the writer accepts it. */
    function queueLed(session, color, untilMs) {
        if (session.pendingLed) {
            session.pendingLed.color = color;
            session.pendingLed.untilMs = untilMs;
            if (color === "off") session.pendingLed.startsSweep = false;
            return;
        }
        const pending = { color, untilMs, startsSweep: session.awaitingRecast && color === "red" };
        if (pending.startsSweep) session.awaitingRecast = false;
        session.pendingLed = pending;
        void enqueueWrite(session, async () => {
            if (session.pendingLed !== pending) return;
            // Red releases the firmware's fight mode. Send it before a later zone of that sweep.
            if (pending.startsSweep && pending.color !== "red") {
                await writeColor(session, "red");
                if (session.pendingLed !== pending || !isLiveAt(session, performance.now())) return;
            }
            session.pendingLed = null;
            const blueExpired = pending.color === "blue" && (document.hidden || performance.now() >= pending.untilMs);
            const current = blueExpired ? "off" : pending.color;
            if (current !== session.lastColor) return writeColor(session, current);
        });
    }

    /** Seal the result ahead of the next sweep. A pending blue or old zone is now obsolete. */
    function queueResult(session, result) {
        session.pendingLed = null;
        session.awaitingRecast = true;
        if (result === "caught") {
            void enqueueWrite(session, () => writeColor(session, "green"));
        } else if (result === "lost") {
            void enqueueWrite(session, () => {
                if (session.lastColor !== "off") return writeColor(session, "off");
            });
            void writeLine(session, "BUZZ:LOST");
        }
    }

    /** One timer wakes for either the next probe or the exact outstanding reply deadline. */
    function startProbes(session) {
        let nextPingAt = performance.now();
        session.deadline = nextPingAt + replyTimeoutMs;
        let pingQueued = false;

        function tick() {
            const now = performance.now();
            if (!isLiveAt(session, now)) return;
            if (now >= nextPingAt) {
                nextPingAt = now + pingIntervalMs;
                if (!pingQueued) {
                    pingQueued = true;
                    const counter = String(nextPingNumber++);
                    void writeLine(session, "PING:" + counter, sentAt => {
                        session.pendingPings.set(counter, sentAt);
                    }).then(() => { pingQueued = false; });
                }
            }
            session.timer = setTimeout(tick, Math.ceil(Math.min(nextPingAt, session.deadline) - now));
        }
        tick();
    }

    /** A newer accepted echo supersedes all earlier probes in send order. */
    function acceptPong(session, counter, receivedAtMs) {
        const sentAt = session.pendingPings.get(counter);
        if (sentAt === undefined || receivedAtMs < sentAt) return;
        for (const pending of session.pendingPings.keys()) {
            session.pendingPings.delete(pending);
            if (pending === counter) break;
        }
        session.deadline = receivedAtMs + replyTimeoutMs;
        const roundTripMs = receivedAtMs - sentAt;
        session.oneWayMs = roundTripMs / 2;
        return notify("OnUsbLatency", roundTripMs, session.oneWayMs);
    }

    async function receive(session) {
        const read = createUsbLineReader();
        let nextErrorAt = -Infinity;
        let errorQueued = false;
        while (!session.endState) {
            const { value, done } = await session.reader.read();
            if (done || session.endState) return;
            // Stamp the whole delivery before writes or UI callbacks can delay processing.
            const receivedAtMs = performance.now();
            if (!isLiveAt(session, receivedAtMs)) return;
            const notifications = [];
            for (const event of read(value)) {
                if (event.type === "throw") {
                    if (session.game?.hasCast()) {
                        notifications.push(notify("OnAdditionalThrow"));
                        continue;
                    }
                    const result = assessThrow(session, event.strength, receivedAtMs);
                    if (result.zone) {
                        result.attemptId = session.game.beginCast(receivedAtMs);
                    }
                    notifications.push(notify("OnUsbThrow", result));
                } else if (event.type === "hook") {
                    // Resolve the hook before a fight gesture later in this same delivery.
                    session.game?.hook?.(receivedAtMs);
                } else if (event.type === "tilt" || event.type === "hold" || event.type === "yank") {
                    // HOLD:0 and YANK can arrive in one read. Deliver them to the game in wire order.
                    session.game?.onFightInput?.(event, receivedAtMs);
                } else if (event.type === "pong") {
                    notifications.push(acceptPong(session, event.counter, receivedAtMs));
                } else if (session.waiter?.types.includes(event.type)) {
                    session.waiter.finish(event);
                } else if (event.type === "error" && !errorQueued && receivedAtMs >= nextErrorAt) {
                    errorQueued = true;
                    void writeLine(session, "ERR:" + event.code, sentAt => {
                        nextErrorAt = sentAt + 1000;
                    }).then(() => { errorQueued = false; });
                }
            }
            await Promise.all(notifications);
        }
    }

    async function run(session) {
        let endState = "disconnected";
        try {
            // Call requestPort in the original button gesture, before any other await.
            try {
                session.port = await session.transport.requestPort();
            } catch (error) {
                endState = error.name === "NotFoundError" ? "cancelled" : "selectionFailed";
                return;
            }
            if (session.endState) return;
            await session.port.open({ baudRate: 115200, dataBits: 8, parity: "none", stopBits: 1 });
            session.opened = true;
            if (session.endState) return;
            session.reader = session.port.readable.getReader();
            session.writer = session.port.writable.getWriter();
            startProbes(session);
            globalThis.document?.addEventListener("visibilitychange", checkVisibleConnection);
            session.unsubscribeFeedback = session.game?.subscribeRodFeedback(
                (color, untilMs) => queueLed(session, color, untilMs), result => queueResult(session, result));
            await Promise.all([notify("OnUsbStatus", "connected"), receive(session)]);
        } catch {
            endState = session.opened ? "readFailed" : "openFailed";
        } finally {
            stopSession(session, endState);
            await session.ioStopped;
            session.reader?.releaseLock();
            await session.writes;
            session.writer?.releaseLock();
            if (session.opened) {
                try {
                    await session.port.close();
                } catch {
                    // A detached device may already have closed its native port.
                }
            }
            active = null;
            await notify("OnUsbStatus", session.endState);
        }
    }

    function connect(game, mode = "usb") {
        const transport = mode === "wifi" ? createWifiSerial() : serial;
        if (disposed || active || !transport) return;
        const session = {
            game, transport, oneWayMs: null,
            pendingLed: null, lastColor: null, awaitingRecast: false, unsubscribeFeedback: null,
            port: null, opened: false, reader: null, writer: null, endState: null,
            writes: Promise.resolve(), pendingPings: new Map(), timer: null, waiter: null,
        };
        active = session;
        session.done = run(session).catch(error => {
            if (!disposed) console.error("Unable to report the USB connection status.", error);
        });
    }

    async function disconnect() {
        const session = active;
        if (!session) return;
        stopSession(session, "disconnected", true);
        // The native chooser can outlive this page. A late selection is discarded by run().
        if (session.port) await session.done;
    }

    function onDisconnect(event) {
        if (active?.port === event.target) stopSession(active, "disconnected");
    }

    // ---------- Calibration (S3.17) ----------
    // One reply at a time. The waiter is set before the command is written, so a fast reply isn't missed.
    function waitFor(session, types, timeoutMs) {
        return new Promise(resolve => {
            session.waiter?.finish(null);
            const waiter = {
                types,
                finish(event) {
                    clearTimeout(timer);
                    if (session.waiter === waiter) session.waiter = null;
                    resolve(event);
                },
            };
            const timer = setTimeout(() => waiter.finish(null), timeoutMs);
            session.waiter = waiter;
        });
    }

    function connectedSession() {
        return active && !active.endState && active.writer ? active : null;
    }

    /** Asks the Oplà to measure the rest position ("rest") or the next movement ("move"). */
    async function calibrationStep(step) {
        const session = connectedSession();
        if (!session) return { ok: false, values: [], reason: "notConnected" };
        const rest = step === "rest";
        const reply = waitFor(session, [rest ? "calRest" : "calMove", "calFail"], calibrationReplyMs);
        void writeLine(session, rest ? "CAL:REST" : "CAL:MOVE");
        const event = await reply;
        if (!event) return { ok: false, values: [], reason: session.endState ? "notConnected" : "timeout" };
        if (event.type === "calFail") return { ok: false, values: [], reason: "failed" };
        return { ok: true, values: event.values, reason: null };
    }

    /** Ends the calibration, so the Oplà looks for throws again. */
    async function endCalibration() {
        const session = connectedSession();
        if (session) await writeLine(session, "CAL:END");
    }

    /** Sends the player's calibration (REST, RIGHT, MOVES). True when the Oplà answered CFG:OK. */
    async function applyCalibration(lines) {
        const session = connectedSession();
        if (!session) return false;
        const reply = waitFor(session, ["cfgOk"], configReplyMs);
        for (const line of lines) void writeLine(session, line);
        return Boolean(await reply);
    }

    serial?.addEventListener("disconnect", onDisconnect);
    return {
        isSupported: () => Boolean(serial),
        connect,
        disconnect,
        calibrationStep,
        endCalibration,
        applyCalibration,
        async dispose() {
            disposed = true;
            serial?.removeEventListener("disconnect", onDisconnect);
            await disconnect();
        },
    };
}
