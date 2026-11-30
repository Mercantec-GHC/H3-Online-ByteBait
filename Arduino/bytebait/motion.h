#pragma once
#include <Arduino.h>

// S2.1 (#17): detect hook (upward jerk), tilt/pull left and right,
// hold still (give line) and yank (fast upward pull).
// Sends messages via protocol.h: HOOK, TILT:L, TILT:R, HOLD:1/0, YANK.
//
// The motions are only active during the fish fight (see FIGHT_TIMEOUT_MS in config.h),
// so a throw is never also read as a hook, and a hook is never also read as a throw.

void motionUpdate();        // call in loop() after hwAccelPoll()

void motionStartFight();    // a cast happened: motions on, throw detection off
void motionStopFight();     // back to casting: motions off, throw detection on
void motionMeterStarted();  // LED:RED/YELLOW: like motionStopFight(), unless THROW was sent less than FIGHT_GRACE_MS ago
bool motionFightActive();   // true during the fight (throw detection is paused)

// ---------- Player calibration from the game (S3.17, docs/protocol.md section 11) ----------
// The game measures the player's own motions and sends them back. Then a new movement is matched to the
// player's motion it looks most like, instead of the fixed limits in config.h.
void motionCalRest();       // CAL:REST: measure the rest position, answers CALREST or CALFAIL:REST
void motionCalMove();       // CAL:MOVE: measure the next movement, answers CALMOVE or CALFAIL:MOVE
void motionCalEnd();        // CAL:END: calibration done, back to casting
bool motionCalActive();     // true from CAL:REST/CAL:MOVE until CAL:END (throws and motions are paused)

bool motionSetPlayerRest(const int restMg[3]);    // REST:  rest position (milli-g)
bool motionSetPlayerRight(const int rightMilli[3]); // RIGHT: the player's "right" direction (unit vector x 1000)
// MOVE:<H|Y|R|L>,<up>,<side>,<fwd>: one of the player's motions (milli-g). The last of the six lines applies them all.
enum MoveResult { MOVE_INVALID, MOVE_STORED, MOVE_APPLIED };
int motionSetPlayerMove(char code, const int moveMg[3]);
