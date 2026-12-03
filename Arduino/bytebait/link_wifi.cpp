
#include "link_wifi.h"
#include "config.h"

#if __has_include("arduino_secrets.h")
#include "arduino_secrets.h"
#endif

#ifndef WIFI_THROW_PROBE
#define WIFI_THROW_PROBE 0
#endif

#if WIFI_THROW_PROBE

void wifiBegin() {}
void wifiUpdate(bool, bool, bool) {}
bool wifiConnected() { return false; }
bool wifiAvailable() { return false; }
int wifiRead() { return -1; }
void wifiWriteLine(const char*) {}

#else

#include <WiFiNINA.h>
#include <ArduinoHttpClient.h>

#ifndef SECRET_OPLA_TOKEN
#define SECRET_OPLA_TOKEN ""
#endif

#ifndef SECRET_SSID
#define SECRET_SSID ""
#endif

#ifndef SECRET_PASS
#define SECRET_PASS ""
#endif

#ifndef SECRET_HOST
#define SECRET_HOST ""
#endif

#ifndef SECRET_PORT
#define SECRET_PORT 443
#endif

namespace {

WiFiSSLClient tls;
WebSocketClient ws(tls, SECRET_HOST, SECRET_PORT);

bool configured = false;
bool up = false;
bool logOn = false;
bool tried = false;

unsigned long lastTry = 0;
unsigned long lastService = 0;
unsigned long lastSend = 0;

// Outgoing message queue.
char tx[WIFI_QUEUE_LINES][MAX_LINE + 1];
uint8_t first = 0;
uint8_t count = 0;

// Incoming message buffer.
char rx[128];
uint8_t head = 0;
uint8_t tail = 0;

// Only log when WiFi is selected and Serial is available.
void logMsg(const char* s) {
  if (logOn && Serial) {
    Serial.print("WIFI: ");
    Serial.println(s);
  }
}

// Close the connection and discard pending messages.
void resetLink() {
  up = false;
  tls.stop();

  first = 0;
  count = 0;
  head = 0;
  tail = 0;
}

// Validate protocol messages.
bool valid(const char* s, size_t n) {
  if (!n || n > MAX_LINE) return false;

  for (size_t i = 0; i < n; i++) {
    if (s[i] < 32 || s[i] > 126) return false;
  }

  return true;
}

// Add an incoming message to the receive buffer.
void push(const char* s, size_t n) {
  if (!valid(s, n)) {
    logMsg("Invalid incoming message");
    return;
  }

  if ((128 + tail - head - 1) % 128 < n + 1) {
    logMsg("Receive buffer full");
    return;
  }

  for (size_t i = 0; i < n; i++) {
    rx[head] = s[i];
    head = (head + 1) % 128;
  }

  rx[head] = '\n';
  head = (head + 1) % 128;
}

}

void wifiBegin() {
  configured = SECRET_SSID[0] &&
               SECRET_HOST[0] &&
               SECRET_OPLA_TOKEN[0];
}

void wifiUpdate(bool wantWifi, bool mayBlock, bool log) {
  logOn = log;

  static bool reported = false;

  if (logOn && Serial && !reported) {
    reported = true;

    if (!configured) {
      logMsg("Missing SSID, host or token");
    }
  }

  if (!configured) return;

  unsigned long now = millis();

  if (now - lastService < WIFI_SERVICE_MS) return;
  lastService = now;

  // Close the WebSocket when USB is selected.
  if (!wantWifi) {
    if (up) {
      resetLink();
    }

    return;
  }

  // Detect a lost network or WebSocket connection.
  if (up && (WiFi.status() != WL_CONNECTED ||
             !ws.connected())) {

    resetLink();
    logMsg("Connection lost");

    lastTry = now;
    tried = true;
  }

  // Establish or restore the connection.
  if (!up) {

    // Avoid blocking operations during gameplay
    // or calibration.
    if (!mayBlock) return;

    if (tried && now - lastTry < WIFI_RETRY_MS) return;

    tried = true;
    lastTry = now;

    if (WiFi.status() == WL_NO_MODULE) {
      logMsg("NINA module not found");
      return;
    }

    // Join the configured WiFi network.
    if (WiFi.status() != WL_CONNECTED) {
      logMsg("Connecting to WiFi");

      WiFi.setTimeout(WIFI_JOIN_TIMEOUT_MS);
      WiFi.begin(SECRET_SSID, SECRET_PASS);
    }

    if (WiFi.status() != WL_CONNECTED) {
      logMsg("WiFi connection failed");
      return;
    }

    // Open a secure WebSocket connection.
    int result = ws.begin("/api/opla/ws");

    if (result != 0 || !ws.connected()) {
      resetLink();
      logMsg("WebSocket connection failed");
      return;
    }

    // Authenticate with the backend.
    // Never print the authentication token.
    ws.beginMessage(TYPE_TEXT);
    ws.print("AUTH:");
    ws.print(SECRET_OPLA_TOKEN);
    ws.endMessage();

    up = ws.connected();
    lastSend = millis();

    if (!up) {
      resetLink();
      logMsg("Connection lost during authentication");
      return;
    }

    logMsg("WebSocket opened; AUTH sent");

    return;
  }

  // Receive messages from the backend.
  if (tls.available()) {
    int n = ws.parseMessage();

    if (n > 0) {

      if (n > 64) {
        logMsg("Incoming frame too large");
        resetLink();
        return;
      }

      char line[65];
      int got = 0;

      while (ws.available() && got < n) {
        int b = ws.read();

        if (b < 0) break;

        line[got++] = (char)b;
      }

      if (got != n) {
        logMsg("Incomplete incoming frame");
        resetLink();
        return;
      }

      line[got] = '\0';

      if (ws.messageType() == TYPE_TEXT) {
        push(line, got);
      }
    }
  }

  // Send queued messages with a minimum interval
  // of 25 ms (maximum 40 messages per second).
  if (count && millis() - lastSend >= 25) {

    ws.beginMessage(TYPE_TEXT);
    ws.print(tx[first]);
    ws.endMessage();

    first = (first + 1) % WIFI_QUEUE_LINES;
    count--;
    lastSend = millis();

    if (!ws.connected()) {
      logMsg("Connection lost while sending");
      resetLink();
    }
  }
}

bool wifiConnected() {
  return up;
}

bool wifiAvailable() {
  return head != tail;
}

int wifiRead() {
  if (head == tail) return -1;

  int c = (unsigned char)rx[tail];

  tail = (tail + 1) % 128;

  return c;
}

void wifiWriteLine(const char* line) {
  if (!up) return;

  if (!line || !valid(line, strlen(line))) {
    logMsg("Invalid outgoing message");
    return;
  }

  if (count >= WIFI_QUEUE_LINES) {
    logMsg("Send queue full");
    return;
  }

  strcpy(tx[(first + count) % WIFI_QUEUE_LINES], line);
  count++;
}

#endif
