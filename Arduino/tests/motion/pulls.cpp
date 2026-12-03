// Feed accelerometer samples through motionUpdate() and check its outgoing gesture events.
#include "motion.h"
#include "hardware.h"
#include "calibration.h"
#include "protocol.h"
#include <cmath>
#include <cstdio>
#include <string>

PlotOutput Serial;
static unsigned long nowMs = 100;
static uint8_t restVersion = 0;
static float restX, restZ, sampleX, sampleY, sampleZ;
static std::string events;

unsigned long millis() { return nowMs; }
bool hwAccelAvailable() { return true; }
void hwReadAccel(float &x, float &y, float &z) { x = sampleX; y = sampleY; z = sampleZ; }
uint8_t calibrationVersion() { return restVersion; }
float calibrationSensitivity() { return 1.0f; }
void calibrationGetRest(float &x, float &y, float &z) { x = restX; y = 0; z = restZ; }
void protocolSendTilt(char side) { events += side; }
void protocolSendHook() { events += 'H'; }
void protocolSendYank() { events += 'Y'; }
void protocolSendHold(bool) {} // Stillness is independent of the directional events under test.
void protocolSendCalRest(float, float, float) {}
void protocolSendCalMove(float, float, float, float) {}
void protocolSendCalFail(const char*) {}

// Rotate the same player's pull with the grip. A positive side value always points to player-right.
static void move(int durationMs, float side = 0, float forward = 0, float lift = 0) {
  sampleX = (1 + lift) * restX + side * restZ;
  sampleY = forward;
  sampleZ = (1 + lift) * restZ - side * restX;
  for (int elapsed = 0; elapsed < durationMs; elapsed += 10) {
    nowMs += 10;
    motionUpdate();
  }
}

static void startFight(float gripDegrees) {
  const float radians = gripDegrees * 0.017453293f;
  restX = std::sin(radians);
  restZ = std::cos(radians);
  ++restVersion;
  events.clear();
  motionStartFight();
  move(350);
}

static int failures = 0;
static void check(const char *name, const char *expected) {
  if (events == expected) return;
  std::fprintf(stderr, "%s: expected [%s], received [%s]\n", name, expected, events.c_str());
  ++failures;
}

int main() {
  for (float grip : {0.0f, 60.0f, 90.0f, -75.0f}) {
    for (int side : {-1, 1}) {
      startFight(grip);
      move(100, side * 0.34f, 0, 0.25f);
      move(90, -side * 0.45f); // braking the hand must not send a second pull
      move(800);
      check("ordinary side pull with lift", side < 0 ? "L" : "R");
    }
  }
  startFight(60);
  move(160, 0, 0.65f); // an unclassified forward motion immediately before pulling
  move(100, 0.40f);
  move(600);
  check("pull after rejected motion", "R");

  startFight(0);
  move(10, 0.32f);
  move(300);
  check("single weak sample", "");
  move(100, 0.10f, 0, 1.3f);
  move(750);
  move(100, -0.10f, 0, 2.3f);
  move(750);
  check("vertical hook and yank", "HY");

  // This player holds the board with sensor Y pointing right. Only the saved profile knows that grip.
  startFight(0);
  const int rest[] = {0, 0, 1000}, right[] = {0, 1000, 0};
  const int hook[] = {1200, 0, 0}, yank[] = {2000, 0, 0};
  const int pullRight[] = {250, 600, 0}, pullLeft[] = {250, -600, 0};
  motionSetPlayerRest(rest);
  motionSetPlayerRight(right);
  motionSetPlayerMove('H', hook);
  motionSetPlayerMove('Y', yank);
  motionSetPlayerMove('R', pullRight);
  if (motionSetPlayerMove('L', pullLeft) != MOVE_APPLIED) return 1;
  move(100, 0, 0.6f, 0.25f);
  move(800);
  move(100, 0, -0.6f, 0.25f);
  move(800);
  check("side pulls with the player's calibrated grip", "RL");
  return failures != 0;
}
