// Line format and messages. Every line goes through link.* (USB or WiFi), see docs/protocol.md.
// The optional Sprint 1 WiFi throw probe (WIFI_THROW_PROBE=1) has its own HTTPS code.
#include "protocol.h"
#include "config.h"
#include "link.h"
#include "leds.h"
#include "motion.h"
#include "buzzer.h"

#if __has_include("arduino_secrets.h")
#include "arduino_secrets.h"
#endif
#ifndef WIFI_THROW_PROBE
#define WIFI_THROW_PROBE 0
#endif
#if WIFI_THROW_PROBE
#include "wifi_throw_probe.h"
#endif

static char    buf[MAX_LINE + 1];
static uint8_t len = 0;
static bool    tooLong = false;

static void sendErr(const char* code) {
  static unsigned long last = 0;
  if (millis() - last < 1000) return;          // max 1 ERR per second
  last = millis();
  char out[16];
  snprintf(out, sizeof(out), "ERR:%s", code);
  linkWriteLine(out);
}

static bool isNumber(const char* s) {
  for (; *s; s++) {
    if (*s < '0' || *s > '9') return false;
  }
  return true;
}

static void handlePing(const char* n) {
  if (!isNumber(n)) { sendErr("RANGE"); return; }   // n is a counter (docs/protocol.md)
  char out[MAX_LINE + 8];
  snprintf(out, sizeof(out), "PONG:%s", n);
  linkWriteLine(out);
}

static void handleLed(const char* color) {
  if (!ledsSetByName(color)) { sendErr("RANGE"); return; }
  // A new timing meter (red/yellow) means the next cast is coming: the fight is over.
  if (!strcmp(color, "RED") || !strcmp(color, "YELLOW")) motionMeterStarted();
}

static void handleBuzz(const char* sound) {
  if (strcmp(sound, "LOST")) { sendErr("RANGE"); return; }
  buzzerPlayLost();
  motionStopFight();                             // the fish is gone: back to cast mode
}

// ---------- Player calibration from the game (S3.17, docs/protocol.md section 11) ----------

// Exactly n whole numbers separated by commas, e.g. "20,-10,990". Each at most 5 digits, so the line stays short.
static bool parseInts(const char* s, int* out, int n) {
  for (int i = 0; i < n; i++) {
    bool negative = (*s == '-');
    if (negative) s++;
    int digits = 0;
    long value = 0;
    while (*s >= '0' && *s <= '9') {
      value = value * 10 + (*s - '0');
      s++;
      if (++digits > 5) return false;
    }
    if (digits == 0) return false;
    out[i] = (int)(negative ? -value : value);
    if (i < n - 1) {
      if (*s != ',') return false;
      s++;
    }
  }
  return *s == 0;                                // nothing after the last number
}

static void handleCal(const char* step) {
  if      (!strcmp(step, "REST")) motionCalRest();
  else if (!strcmp(step, "MOVE")) motionCalMove();
  else if (!strcmp(step, "END"))  motionCalEnd();
  else sendErr("RANGE");
}

static void handleRest(const char* arg) {
  int v[3];
  if (!parseInts(arg, v, 3)) { sendErr("ARGS"); return; }
  if (!motionSetPlayerRest(v)) sendErr("RANGE");
}

static void handleRight(const char* arg) {
  int v[3];
  if (!parseInts(arg, v, 3)) { sendErr("ARGS"); return; }
  if (!motionSetPlayerRight(v)) sendErr("RANGE");
}

// MOVE:H,<up>,<side>,<fwd> (H, Y, R or L). CFG:OK when the last of REST, RIGHT and the four motions has arrived.
static void handleMove(const char* arg) {
  int v[3];
  if (arg[0] == 0 || arg[1] != ',' || !parseInts(arg + 2, v, 3)) { sendErr("ARGS"); return; }
  int result = motionSetPlayerMove(arg[0], v);
  if (result == MOVE_INVALID) sendErr("RANGE");
  else if (result == MOVE_APPLIED) linkWriteLine("CFG:OK");   // the player's calibration is in use
}

// Handle one complete line from the game. Every command from the game has exactly one argument.
// Not strtok(): it skips empty and extra parts, so "LED::RED" and "LED:RED:EXTRA" would pass as LED:RED.
static void handleLine(char* line) {
  if (line[0] == 0) return;                      // an empty line is not a message

  char* arg = strchr(line, ':');
  if (arg) *arg++ = 0;                           // line is now the command, arg the rest

  bool known = !strcmp(line, "PING") || !strcmp(line, "LED") || !strcmp(line, "BUZZ")
            || !strcmp(line, "CAL") || !strcmp(line, "REST") || !strcmp(line, "RIGHT") || !strcmp(line, "MOVE");
  if (!known) { sendErr("UNKNOWN"); return; }
  if (!arg || !*arg || strchr(arg, ':')) { sendErr("ARGS"); return; }   // missing, empty or extra parts

  if      (!strcmp(line, "PING"))  handlePing(arg);
  else if (!strcmp(line, "LED"))   handleLed(arg);
  else if (!strcmp(line, "BUZZ"))  handleBuzz(arg);
  else if (!strcmp(line, "CAL"))   handleCal(arg);
  else if (!strcmp(line, "REST"))  handleRest(arg);
  else if (!strcmp(line, "RIGHT")) handleRight(arg);
  else                             handleMove(arg);
}

void protocolPoll() {
  if (WIFI_THROW_PROBE) return;  // In probe mode Serial is only a diagnostic output.
  while (linkAvailable()) {
    char c = (char)linkRead();
    if (c == '\r') continue;
    if (c == '\n') {
      if (tooLong) sendErr("TOOLONG");
      else { buf[len] = 0; handleLine(buf); }
      len = 0; tooLong = false;
      continue;
    }
    if (len < MAX_LINE) buf[len++] = c;
    else tooLong = true;
  }
}

void protocolBegin() {
#if WIFI_THROW_PROBE
  WifiThrowProbe::begin();
#else
  linkAnnounce();       // HELLO:<USB|WIFI>:1 is sent by link.cpp as soon as the connection can carry it
#endif
}

void protocolSendThrow(int strength) {
  strength = constrain(strength, 0, 100);
#if WIFI_THROW_PROBE
  WifiThrowProbe::send(strength);
#else
  char out[12];
  snprintf(out, sizeof(out), "THROW:%d", strength);
  linkWriteLine(out);
  motionStartFight();   // after a cast the motions (hook, tilt, hold, yank) take over
#endif
}

// ---------- Motion messages from the Oplà to the game (#17) ----------
// Not sent in the WiFi probe build: there Serial is only a log for the throw test.
void protocolSendHook() {
#if !WIFI_THROW_PROBE
  linkWriteLine("HOOK");
#endif
}

void protocolSendTilt(char dir) {
#if !WIFI_THROW_PROBE
  linkWriteLine(dir == 'L' ? "TILT:L" : "TILT:R");
#else
  (void)dir;
#endif
}

void protocolSendHold(bool still) {
#if !WIFI_THROW_PROBE
  linkWriteLine(still ? "HOLD:1" : "HOLD:0");
#else
  (void)still;
#endif
}

void protocolSendYank() {
#if !WIFI_THROW_PROBE
  linkWriteLine("YANK");
#endif
}

// ---------- Calibration replies (S3.17). Values in milli-g, so they are whole numbers and the line stays short. ----------
static int milli(float g) {
  return constrain((int)lroundf(g * 1000.0f), -9999, 9999);
}

void protocolSendCalRest(float x, float y, float z) {
#if !WIFI_THROW_PROBE
  char out[MAX_LINE + 1];
  snprintf(out, sizeof(out), "CALREST:%d,%d,%d", milli(x), milli(y), milli(z));
  linkWriteLine(out);
#endif
}

void protocolSendCalMove(float up, float hx, float hy, float hz) {
#if !WIFI_THROW_PROBE
  char out[MAX_LINE + 1];
  snprintf(out, sizeof(out), "CALMOVE:%d,%d,%d,%d", milli(up), milli(hx), milli(hy), milli(hz));
  linkWriteLine(out);
#endif
}

void protocolSendCalFail(const char* step) {
#if !WIFI_THROW_PROBE
  char out[16];
  snprintf(out, sizeof(out), "CALFAIL:%s", step);
  linkWriteLine(out);
#else
  (void)step;
#endif
}
