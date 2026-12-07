// Adapt the relay's one-line WebSocket messages to the existing controller streams.
export function createWifiSerial(Socket = globalThis.WebSocket, location = globalThis.location) {
    return {
        async requestPort() {
            let socket, input, timer;
            const port = {
                async open() {
                    const url = new URL('/api/opla/browser/ws', location.href);
                    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
                    socket = new Socket(url.href);
                    let ready = false, ended = false;
                    const encoder = new TextEncoder(), decoder = new TextDecoder();
                    const end = () => {
                        if (ended) return;
                        ended = true;
                        try { input.close(); } catch { /* reader already cancelled */ }
                        socket.close();
                    };
                    this.readable = new ReadableStream({ start(c) { input = c; }, cancel() { } });
                    this.writable = new WritableStream({
                        write(bytes) {
                            if (ended || socket.readyState !== 1) throw new Error('WiFi disconnected');
                            socket.send(decoder.decode(bytes).replace(/\r?\n$/, ''));
                        },
                        abort: end,
                    });
                    await new Promise((resolve, reject) => {
                        const fail = () => { clearTimeout(timer); end(); reject(new Error('Oplà WiFi unavailable')); };
                        timer = setTimeout(fail, 15000);
                        socket.onmessage = ({ data }) => {
                            if (ended || typeof data !== 'string') return;
                            if (data === 'LINK:UP') {
                                if (!ready) { ready = true; clearTimeout(timer); resolve(); }
                            } else if (data === 'LINK:DOWN') {
                                if (ready) end();
                            } else if (ready) {
                                try { input.enqueue(encoder.encode(data + '\n')); } catch { /* reader cancelled */ }
                            }
                        };
                        socket.onerror = socket.onclose = () => ready ? end() : fail();
                    });
                },
                async close() { clearTimeout(timer); socket?.close(); },
            };
            return port;
        },
    };
}
