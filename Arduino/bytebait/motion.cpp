// Converts live accelerometer samples into the gestures consumed by the fishing game.
#include <math.h>
#include "motion.h"
#include "config.h"
#include "hardware.h"
#include "protocol.h"
#include "calibration.h"

// ---------- Fight mode ----------
// Motions are only looked for during the fight. See FIGHT_TIMEOUT_MS in config.h.
static bool fight = MOTION_TEST_MODE;
static unsigned long fightStart = 0;

// ---------- Sample state ----------
static float gx = 0, gy = 0, gz = 1;   // slow estimate of gravity (the direction "up" while holding still)
static bool  gravityKnown = false;
static float px = 0, py = 0, pz = 0;   // previous sample, for the hold-still check
static bool  prevKnown = false;
static float deltaAvg = 0;             // smoothed change between samples

// ---------- Motion state (hook / tilt / yank) ----------
// M_SETTLING: right after THROW, waiting for the rest of the throw to stop (see FIGHT_SETTLE_MS in config.h)
enum MotionState { M_SETTLING, M_IDLE, M_MEASURING, M_LOCKOUT };
static MotionState mState = M_IDLE;
static unsigned long mStart = 0;
static unsigned long calmSince = 0;    // while settling: when the Oplà became calm (0 = not calm)
static float peakUp = 0;               // largest upward acceleration in the window
static float peakLatPos = 0;           // largest sideways acceleration, positive direction
static float peakLatNeg = 0;           // largest sideways acceleration, negative direction (stored as positive)
static int   latSign = 0;              // direction of the first confirmed sideways push (+1 / -1)
static int   pendingSide = 0;          // candidate direction of a gentler, sustained pull
static unsigned long sideSince = 0;

// ---------- Hold-still state ----------
static bool holding = false;           // last HOLD value sent (false = HOLD:0)
static bool stillTiming = false;
static unsigned long stillSince = 0;
static unsigned long lastHoldSent = 0;

// ---------- First sideways push ----------
// A pull to the right first accelerates to the right and then brakes to the left. The direction of the pull is
// the first push, not the largest one: a soft pull can brake harder than it started.
static float lobeX = 0, lobeY = 0, lobeZ = 0;   // sideways acceleration (g) at the top of the first push
static float lobeMax = 0;
static bool  lobeDone = false;

static void lobeReset() {
  lobeX = lobeY = lobeZ = 0;
  lobeMax = 0;
  lobeDone = false;
}

static void lobeTrack(float hx, float hy, float hz) {
  if (lobeDone) return;
  float m = sqrt(hx * hx + hy * hy + hz * hz);
  if (m > lobeMax) {
    lobeMax = m;
    lobeX = hx; lobeY = hy; lobeZ = hz;
  } else if (lobeMax >= LOBE_MIN_G && m < 0.5f * lobeMax) {
    lobeDone = true;                               // the first push is over, the brake doesn't count
  }
}

// ---------- Player calibration from the game (S3.17) ----------
enum CalStep { CAL_NONE, CAL_REST_WAIT, CAL_MOVE_QUIET, CAL_MOVE_WAIT, CAL_MOVE_MEASURING };
static bool    calMode = false;
static CalStep calStep = CAL_NONE;
static unsigned long calStepStart = 0;           // when the game asked (for the timeout)
static unsigned long calSince = 0;               // when the Oplà became still/quiet, or the movement started (0 = not yet)
static unsigned long calLastCommand = 0;
static float calSx = 0, calSy = 0, calSz = 0;    // sum of the samples while still (rest position)
static long  calN = 0;

// The player's calibration, sent by the game after CAL:END or when the Oplà is connected
static bool  playerConfigured = false;
static bool  pendingRest = false, pendingRight = false;
static uint8_t pendingMoves = 0;                     // one bit per motion received (MOVE:H/Y/R/L)
static float pendRx = 0, pendRy = 0, pendRz = 1;     // REST, waits for all four MOVE
static float pendDx = 1, pendDy = 0, pendDz = 0;     // RIGHT, waits for all four MOVE
static float rightX = 1, rightY = 0, rightZ = 0;     // the player's "right" (unit vector, sensor axes)

// The player's typical motions: up, side (+ right) and fwd in g, in the order hook, yank, right, left
enum PlayerMove { PM_HOOK, PM_YANK, PM_RIGHT, PM_LEFT, PM_COUNT };
static float pendMove[PM_COUNT][3];
static float playerMove[PM_COUNT][3];
static float playerTrigger = 0.5f;                   // half of the player's softest motion starts a measurement

static float curUx = 0, curUy = 0, curUz = 1;    // the latest "up" direction, used when a motion is classified

static void resetMotionState() {
  mState = M_IDLE;
  holding = false;
  stillTiming = false;
  prevKnown = false;
  deltaAvg = 0;
}

void motionStartFight() {
  fight = true;
  fightStart = millis();
  resetMotionState();
  mState = M_SETTLING;                 // the arm is often still moving after the throw
  mStart = fightStart;
  calmSince = 0;
}

void motionStopFight() {
  if (MOTION_TEST_MODE) return;        // in test mode the motions stay on
  // Release HOLD before resetting the fight state.
  if (holding) {
    protocolSendHold(false);
    lastHoldSent = millis();
  }
  fight = false;
  resetMotionState();
}

void motionMeterStarted() {
  // A zone color sent just before the game got THROW belongs to the old meter
  if (fight && millis() - fightStart < FIGHT_GRACE_MS) return;
  motionStopFight();
}

bool motionFightActive() {
  return fight;
}

// ---------- Calibration commands from the game ----------
static void calStart(CalStep step) {
  if (fight) motionStopFight();                  // a calibration never happens during a fight
  calMode = true;
  calStep = step;
  calStepStart = millis();
  calLastCommand = calStepStart;
  calSince = 0;
  calSx = calSy = calSz = 0;
  calN = 0;
}

void motionCalRest() { calStart(CAL_REST_WAIT); }
void motionCalMove() { calStart(CAL_MOVE_QUIET); }

void motionCalEnd() {
  calMode = false;
  calStep = CAL_NONE;
}

bool motionCalActive() {
  return calMode;
}

bool motionSetPlayerRest(const int restMg[3]) {
  for (int i = 0; i < 3; i++) if (abs(restMg[i]) > 2000) return false;
  pendRx = restMg[0] / 1000.0f; pendRy = restMg[1] / 1000.0f; pendRz = restMg[2] / 1000.0f;
  float len = sqrt(pendRx * pendRx + pendRy * pendRy + pendRz * pendRz);
  if (len < 0.5f || len > 1.5f) return false;    // gravity is 1 g, so this can't be a rest position
  pendingRest = true;
  return true;
}

bool motionSetPlayerRight(const int rightMilli[3]) {
  float x = rightMilli[0] / 1000.0f, y = rightMilli[1] / 1000.0f, z = rightMilli[2] / 1000.0f;
  float len = sqrt(x * x + y * y + z * z);
  if (len < 0.9f || len > 1.1f) return false;    // a direction has length 1
  pendDx = x / len; pendDy = y / len; pendDz = z / len;
  pendingRight = true;
  return true;
}

int motionSetPlayerMove(char code, const int moveMg[3]) {
  int i;
  switch (code) {
    case 'H': i = PM_HOOK; break;
    case 'Y': i = PM_YANK; break;
    case 'R': i = PM_RIGHT; break;
    case 'L': i = PM_LEFT; break;
    default: return MOVE_INVALID;
  }
  if (i == PM_RIGHT && moveMg[1] <= 0) return MOVE_INVALID;   // a pull right goes right
  if (i == PM_LEFT && moveMg[1] >= 0) return MOVE_INVALID;    // and a pull left goes left
  for (int a = 0; a < 3; a++) pendMove[i][a] = moveMg[a] / 1000.0f;
  pendingMoves |= (1 << i);

  // All six lines are here: use the player's calibration from now on
  if (!pendingRest || !pendingRight || pendingMoves != (1 << PM_COUNT) - 1) return MOVE_STORED;
  rightX = pendDx; rightY = pendDy; rightZ = pendDz;
  float softest = 1e6f;
  for (int m = 0; m < PM_COUNT; m++) {
    for (int a = 0; a < 3; a++) playerMove[m][a] = pendMove[m][a];
    float size = sqrt(sq(playerMove[m][0]) + sq(playerMove[m][1]) + sq(playerMove[m][2]));
    if (size < softest) softest = size;
  }
  playerTrigger = max(0.5f * softest, 0.15f);         // never so low that noise starts a measurement
  gx = pendRx; gy = pendRy; gz = pendRz;               // start from the player's own rest position
  gravityKnown = true;
  playerConfigured = true;
  pendingRest = pendingRight = false;
  pendingMoves = 0;
  return MOVE_APPLIED;
}

// One measurement for the game while it calibrates. Returns nothing: the answer is sent as CALREST/CALMOVE/CALFAIL.
static void calUpdate(unsigned long now, float x, float y, float z, float mag, float up,
                      float hx, float hy, float hz, float linMag) {
  if (now - calLastCommand >= GAME_CAL_IDLE_MS) { motionCalEnd(); return; }   // the game has gone away
  if (calStep == CAL_NONE) return;

  if (calStep != CAL_MOVE_MEASURING && now - calStepStart >= GAME_CAL_TIMEOUT_MS) {
    protocolSendCalFail(calStep == CAL_REST_WAIT ? "REST" : "MOVE");
    calStep = CAL_NONE;
    return;
  }

  switch (calStep) {
    case CAL_REST_WAIT: {
      bool still = deltaAvg < STILL_DELTA_G && fabs(mag - 1.0f) < QUIET_G;
      if (!still) { calSince = 0; calSx = calSy = calSz = 0; calN = 0; break; }
      if (calSince == 0) calSince = now;
      calSx += x; calSy += y; calSz += z; calN++;
      if (now - calSince >= GAME_CAL_REST_MS && calN > 0) {
        gx = calSx / calN; gy = calSy / calN; gz = calSz / calN;   // "up" for the movements that follow
        gravityKnown = true;
        protocolSendCalRest(gx, gy, gz);
        calStep = CAL_NONE;
      }
      break;
    }

    case CAL_MOVE_QUIET:                         // the last try must have stopped, or its brake would count
      if (linMag >= QUIET_G) { calSince = 0; break; }
      if (calSince == 0) calSince = now;
      if (now - calSince >= GAME_CAL_QUIET_MS) calStep = CAL_MOVE_WAIT;
      break;

    case CAL_MOVE_WAIT:
      if (linMag <= GAME_CAL_TRIGGER_G) break;
      calStep = CAL_MOVE_MEASURING;
      calSince = now;
      peakUp = up;
      lobeReset();
      lobeTrack(hx, hy, hz);
      break;

    case CAL_MOVE_MEASURING:                     // the same window and features as a real motion
      if (up > peakUp) peakUp = up;
      lobeTrack(hx, hy, hz);
      if (now - calSince >= MOTION_WINDOW_MS) {
        protocolSendCalMove(peakUp, lobeX, lobeY, lobeZ);
        calStep = CAL_NONE;
      }
      break;

    default:
      break;
  }
}

// With the player's calibration: pick the player's own motion that this movement is closest to, in three
// directions: up, side and fwd. A yank pulled back like a reverse cast is then a yank, and "pull to the side and
// lift" is a pull to the side, if that is how the player calibrated them.
static void classifyPlayer() {
  // The player's "right" with the part along "up" removed, so a rod held at a new angle still works
  float along = rightX * curUx + rightY * curUy + rightZ * curUz;
  float sx = rightX - along * curUx, sy = rightY - along * curUy, sz = rightZ - along * curUz;
  float sl = sqrt(sx * sx + sy * sy + sz * sz);
  if (sl >= 0.3f) { sx /= sl; sy /= sl; sz /= sl; }
  else { sx = rightX; sy = rightY; sz = rightZ; }   // "right" almost along "up": use it as it is

  // Fwd = up x right, the same as the game's CalibrationMath
  float fx = curUy * sz - curUz * sy, fy = curUz * sx - curUx * sz, fz = curUx * sy - curUy * sx;

  float point[3] = {
    peakUp,
    lobeX * sx + lobeY * sy + lobeZ * sz,           // + = right, - = left (the first push decides)
    lobeX * fx + lobeY * fy + lobeZ * fz,
  };

  // Too weak to be any of the player's motions
  if (sqrt(sq(point[0]) + sq(point[1]) + sq(point[2])) < playerTrigger) return;

  int best = PM_HOOK;
  float bestDist = 1e9f;
  for (int m = 0; m < PM_COUNT; m++) {
    float d = sq(point[0] - playerMove[m][0]) + sq(point[1] - playerMove[m][1]) + sq(point[2] - playerMove[m][2]);
    if (d < bestDist) { bestDist = d; best = m; }
  }

  switch (best) {
    case PM_RIGHT: protocolSendTilt('R'); break;
    case PM_LEFT:  protocolSendTilt('L'); break;
    case PM_YANK:  protocolSendYank(); break;
    default:       protocolSendHook(); break;
  }
}

// Level the acceleration into the calibrated horizontal plane. The shortest rotation from
// face-up to the measured gravity direction also rotates the player's right axis. Its dot
// product with the sample gives the full sideways acceleration even when the rod is on edge.
static float sidewaysAcceleration(const float lin[3], const float u[3], float up) {
  const uint8_t side = MOTION_LAT_AXIS;
  const uint8_t face = side == 2 ? 1 : 2;  // the standard grip uses sensor X for right and Z for face-up
  if (u[face] < -0.98f) {
    // Face-down has no unique shortest rotation. The side axis is nearly horizontal here.
    return (lin[side] - up * u[side]) / sqrtf(1.0f - u[side] * u[side]);
  }
  return lin[side] - u[side] * (lin[face] + up) / (1.0f + u[face]);
}

// Keep the first confirmed direction: slowing the hand at the end produces an opposite acceleration.
static void trackSide(float lat, float k, unsigned long now) {
  if (latSign != 0) return;
  const float strength = fabsf(lat);
  const int side = lat > 0 ? 1 : -1;
  if (strength >= TILT_G * k) {
    latSign = side;
  } else if (strength < PULL_G * k) {
    pendingSide = 0;
  } else if (pendingSide != side) {
    pendingSide = side;
    sideSince = now;
  } else if (now - sideSince >= PULL_CONFIRM_MS) {
    latSign = side;
  }
}

// Report whether a gesture was actually sent. Only accepted gestures need a rebound lockout.
static bool classifyDefault(float k) {
  float dirPeak = (latSign > 0) ? peakLatPos : peakLatNeg;
  if (latSign != 0 && (peakUp < HOOK_G * k || dirPeak >= peakUp * TILT_RATIO)) {
    // The sensor axis is positive = "right" when MOTION_LAT_SIGN = +1.
    bool right = (latSign * MOTION_LAT_SIGN) > 0;
    protocolSendTilt(right ? 'R' : 'L');
  } else if (peakUp >= YANK_G * k) {
    protocolSendYank();
  } else if (peakUp >= HOOK_G * k) {
    protocolSendHook();
  } else {
    return false;
  }
  return true;
}

void motionUpdate() {
  unsigned long now = millis();

  // The fight ends by itself if the game never says so.
  if (fight && !MOTION_TEST_MODE && now - fightStart >= FIGHT_TIMEOUT_MS) motionStopFight();

  if (!hwAccelAvailable()) return;

  float x, y, z;
  hwReadAccel(x, y, z);

  // --- Sensitivity from calibration: every limit is divided by it (higher sensitivity = lower limits).
  const float k = 1.0f / calibrationSensitivity();

  // --- A finished calibration (also a timeout, which gives the default position) gives a clean starting value for "up".
  static uint8_t seenVersion = 0;
  if (seenVersion != calibrationVersion()) {
    calibrationGetRest(gx, gy, gz);
    gravityKnown = true;
    seenVersion = calibrationVersion();
  }

  // --- Gravity: follow it slowly, but only while the total acceleration is close to 1 g (at rest).
  float mag = sqrt(x * x + y * y + z * z);
  if (!gravityKnown) {
    gx = x; gy = y; gz = z;
    gravityKnown = true;
  } else if (fabs(mag - 1.0f) < QUIET_G) {
    const float ALPHA = 0.02f;         // about 0.5 s time constant at ~100 samples per second
    gx += ALPHA * (x - gx);
    gy += ALPHA * (y - gy);
    gz += ALPHA * (z - gz);
  }

  // --- Linear acceleration = sample minus gravity. "Up" is along the gravity reading.
  float gl = sqrt(gx * gx + gy * gy + gz * gz);
  if (gl < 0.1f) return;               // should not happen, but never divide by ~0
  float ux = gx / gl, uy = gy / gl, uz = gz / gl;
  float lx = x - gx, ly = y - gy, lz = z - gz;
  float up = lx * ux + ly * uy + lz * uz;
  float linMag = sqrt(lx * lx + ly * ly + lz * lz);
  curUx = ux; curUy = uy; curUz = uz;

  // --- Sideways in any direction: the linear acceleration with the "up" part removed (S3.17)
  float hx = lx - up * ux, hy = ly - up * uy, hz = lz - up * uz;

  const float lin[3] = { lx, ly, lz };
  const float u[3]   = { ux, uy, uz };
  const float lat = sidewaysAcceleration(lin, u, up);

  // --- Change since the previous sample (also catches rotation, which a magnitude check would miss).
  float delta = 0;
  if (prevKnown) {
    float dx = x - px, dy = y - py, dz = z - pz;
    delta = sqrt(dx * dx + dy * dy + dz * dz);
  }
  px = x; py = y; pz = z;
  prevKnown = true;
  deltaAvg += 0.2f * (delta - deltaAvg);

  // --- While the game calibrates, the Oplà only measures for it: no motions, no HOLD
  if (calMode) {
    calUpdate(now, x, y, z, mag, up, hx, hy, hz, linMag);
    return;
  }

  if (MOTION_PLOT_MODE) {              // for Serial Plotter: tune HOOK_G, YANK_G, TILT_G, STILL/MOVE
    Serial.print("up:");      Serial.print(up);
    Serial.print(",lat:");    Serial.print(lat);
    Serial.print(",delta:");  Serial.print(deltaAvg);
    Serial.print(",hook:");   Serial.print(HOOK_G * k);
    Serial.print(",yank:");   Serial.print(YANK_G * k);
    Serial.print(",tilt:");   Serial.print(TILT_G * k);
    Serial.print(",still:");  Serial.print(STILL_DELTA_G);
    Serial.print(",move:");   Serial.println(MOVE_DELTA_G);
    return;
  }

  if (PLOT_MODE || !fight) return;     // PLOT_MODE (throw) sends no messages; motions only during the fight

  // =====================  Hook / tilt / yank  =====================
  // With the player's calibration, half of the player's softest motion starts a measurement
  const float trigger = playerConfigured ? playerTrigger : MOTION_TRIGGER_G * k;

  switch (mState) {
    case M_SETTLING: {
      // Close to 1 g and hardly changing. Not linMag: "up" is still from before the throw.
      bool calm = fabs(mag - 1.0f) < QUIET_G && deltaAvg < MOVE_DELTA_G;
      if (!calm) calmSince = 0;
      else if (calmSince == 0) calmSince = now;

      bool settled = calmSince != 0 && now - calmSince >= FIGHT_SETTLE_MS;
      if (settled || now - mStart >= FIGHT_SETTLE_MAX_MS) {
        if (calm) { gx = x; gy = y; gz = z; }   // the rod may be held at a new angle after the throw
        mState = M_IDLE;
      }
      break;
    }

    case M_IDLE:
      if (linMag > trigger || (!playerConfigured && fabsf(lat) >= PULL_G * k)) {
        mState = M_MEASURING;
        mStart = now;
        peakUp = 0; peakLatPos = 0; peakLatNeg = 0; latSign = 0; pendingSide = 0;
        lobeReset();
      } else {
        break;
      }
      // fall through: the trigger sample counts for the peaks as well

    case M_MEASURING:
      if (up > peakUp) peakUp = up;
      lobeTrack(hx, hy, hz);
      if (lat > peakLatPos) peakLatPos = lat;
      if (-lat > peakLatNeg) peakLatNeg = -lat;
      trackSide(lat, k, now);
      if (now - mStart >= MOTION_WINDOW_MS) {
        if (playerConfigured) {
          classifyPlayer();
          mState = M_LOCKOUT;
        } else {
          mState = classifyDefault(k) ? M_LOCKOUT : M_IDLE;
        }
        mStart = now;
      }
      break;

    case M_LOCKOUT: {
      unsigned long elapsed = now - mStart;
      bool quiet = linMag < QUIET_G;
      if ((elapsed >= MOTION_LOCKOUT_MS && quiet) || elapsed >= MOTION_MAX_LOCKOUT_MS) {
        mState = M_IDLE;
      }
      break;
    }
  }

  // =====================  Hold still (give line)  =====================
  // HOLD is only sent on a change: HOLD:1 after being still for STILL_MS, HOLD:0 when moving again.
  bool canSend = (now - lastHoldSent >= 100);          // protocol: not more often than every 100 ms
  if (!holding) {
    if (deltaAvg < STILL_DELTA_G) {
      if (!stillTiming) { stillTiming = true; stillSince = now; }
      else if (now - stillSince >= STILL_MS && canSend) {
        holding = true;
        lastHoldSent = now;
        protocolSendHold(true);
      }
    } else {
      stillTiming = false;
    }
  } else if (deltaAvg > MOVE_DELTA_G && canSend) {
    holding = false;
    stillTiming = false;
    lastHoldSent = now;
    protocolSendHold(false);
  }
}
