// This file only wires the modules together. The logic lives in the other files:
//   config.h         all tunable constants
//   hardware.*       the only place that touches the Carrier library (sensor, LEDs, buzzer)
//   protocol.*       line format, incoming and outgoing messages (docs/protocol.md)
//   leds.*           LED colors                              (#6)
//   throw_detect.*   throw detection                         (#5)
//   motion.*         hook, tilt L/R, hold still, yank        (#17)
//   calibration.*    rest-position calibration               (#18)
//   buzzer.*         "lost fish" sound                       (#19)
//   link.*           transport: USB or WiFi                  (#38)
//   link_wifi.*      Secure WebSocket communication (WSS)    (#38)

#include "config.h"
#include "hardware.h"
#include "protocol.h"
#include "throw_detect.h"
#include "motion.h"
#include "calibration.h"
#include "buzzer.h"
#include "link.h"

void setup() {
  hwBegin();
  linkBegin();                                // Serial.begin, wait for USB (and look at touch pad 0), prepare WiFi
  calibrationRun();                           // wait for rest, average the rest position (a few seconds)
  if (!PLOT_MODE) protocolBegin();
}

void loop() {
  if (!PLOT_MODE && !MOTION_PLOT_MODE) linkUpdate();   // choose USB or WiFi, keep the WiFi connection alive
  hwAccelPoll();    // read the sensor once; throw and motion share the sample
  protocolPoll();   // read messages from the game
  calibrationUpdate(); // touch pads: sensitivity and recalibrate  (#18)
  throwUpdate();    // detect throws and send THROW        (#5)
  motionUpdate();   // hook, tilt, hold still, yank        (#17)
  buzzerUpdate();   // play the "lost fish" sound          (#19)
}
