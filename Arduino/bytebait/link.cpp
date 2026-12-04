
#include "link.h"
#include "config.h"
#include "hardware.h"
#include "link_wifi.h"
#include "motion.h"
#include "calibration.h"

static LinkType active = LINK_USB;
static bool forcedWifi = false;
static bool helloPending = false;
static bool wifiWasUp = false;

// Select the active transport.
static LinkType choose() {
  if (forcedWifi) return LINK_WIFI;
  if (Serial) return LINK_USB;
  return wifiConnected() ? LINK_WIFI : LINK_USB;
}

// Check whether the selected transport is available.
static bool canCarry(LinkType t) {
  return t == LINK_USB ? (bool)Serial : wifiConnected();
}

void linkBegin() {
  Serial.begin(SERIAL_BAUD);
  forcedWifi = false;

  unsigned long t = millis();

  while (millis() - t < LINK_USB_WAIT_MS) {
    hwButtonsUpdate();

    // Allow forced WiFi during startup.
    if (hwTouch(LINK_FORCE_WIFI_PAD)) {
      forcedWifi = true;
      break;
    }

    // Continue earlier when USB is ready.
    if (Serial && millis() - t >= LINK_USB_READY_MS) {
      break;
    }

    delay(50);
  }

  wifiBegin();
  active = choose();
}

void linkUpdate() {
  // Prefer USB unless WiFi was forced at startup.
  bool wantWifi = forcedWifi || !Serial;

  // Avoid starting blocking network operations
  // during a fight or calibration.
  bool mayBlock = !motionFightActive() &&
                  !calibrationBusy() &&
                  !motionCalActive();

  wifiUpdate(
    wantWifi,
    mayBlock,
    forcedWifi || active == LINK_WIFI
  );

  bool up = wifiConnected();

  // Announce again after a WiFi reconnection.
  if (up && !wifiWasUp && active == LINK_WIFI) {
    helloPending = true;
  }

  wifiWasUp = up;

  LinkType want = choose();

  // Handle transport changes.
  if (want != active) {
    active = want;
    helloPending = true;
  }

  // Discard old WiFi messages when USB is active.
  if (active != LINK_WIFI) {
    while (wifiAvailable()) {
      wifiRead();
    }
  }

  // Announce the selected transport.
  if (helloPending && canCarry(active)) {
    helloPending = false;

    linkWriteLine(
      active == LINK_WIFI
        ? "HELLO:WIFI:1"
        : "HELLO:USB:1"
    );
  }
}

LinkType linkActive() {
  return active;
}

void linkAnnounce() {
  helloPending = true;
}

bool linkAvailable() {
  return active == LINK_WIFI
    ? wifiAvailable()
    : Serial.available() > 0;
}

int linkRead() {
  return active == LINK_WIFI
    ? wifiRead()
    : Serial.read();
}

void linkWriteLine(const char* line) {
  if (!line) return;

  if (active == LINK_WIFI) {
    wifiWriteLine(line);
  } else {
    Serial.println(line);
  }
}
