import test from 'node:test';
import assert from 'node:assert/strict';
import { createWifiSerial } from '../ByteBait.Client/wwwroot/js/wifi-transport.js';
import { createUsbLineReader } from '../ByteBait.Client/wwwroot/js/usb-controller.js';
test('WiFi waits for LINK:UP, exchanges calibration lines and closes on LINK:DOWN', async () => {
    let socket;
    class FakeSocket {
        constructor(url) { this.url = url; this.readyState = 1; socket = this; }
        send(line) { this.sent = line; }
        close() { this.readyState = 3; }
        feed(data) { this.onmessage({data}); }
    }
    const port = await createWifiSerial(FakeSocket, {href:'https://example.test/game'}).requestPort();
    let opened = false;
    const opening = port.open().then(() => { opened = true; });
    socket.feed('LINK:DOWN');
    await Promise.resolve();
    assert.equal(opened, false);
    socket.feed('LINK:UP');
    await opening;
    assert.equal(socket.url, 'wss://example.test/api/opla/browser/ws');
    const reader = port.readable.getReader(), writer = port.writable.getWriter();
    const parse = createUsbLineReader();
    await writer.write(new TextEncoder().encode('CAL:REST\n'));
    assert.equal(socket.sent, 'CAL:REST');
    socket.feed('HELLO:WIFI:1');
    assert.deepEqual(parse((await reader.read()).value), [{type:'hello'}]);
    socket.feed('CALREST:0,0,1000');
    assert.deepEqual(parse((await reader.read()).value), [{type:'calRest',values:[0,0,1000]}]);
    socket.feed('LINK:DOWN');
    assert.equal((await reader.read()).done, true);
    reader.releaseLock(); writer.releaseLock(); await port.close();
});
