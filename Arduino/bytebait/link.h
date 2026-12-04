#pragma once
#include <Arduino.h>

// S3.9 (#38): common transport layer, so the protocol is the same over USB and WiFi.
// protocol.cpp uses link* and never Serial directly.
//
// Which connection is used (checked every loop):
//   1. Touch pad 0 held at start: WiFi, even if USB is open (Serial is then only a log).
//   2. The USB port is open (Serial Monitor or the game): USB.
//   3. Otherwise WiFi, once it is connected.
// HELLO:<USB|WIFI>:1 is sent every time the active connection changes or WiFi reconnects.

enum LinkType { LINK_USB, LINK_WIFI };

void     linkBegin();                       // call in setup() after hwBegin()
void     linkUpdate();                      // call in loop(): maintain/restore the connection
LinkType linkActive();                      // which connection is in use right now
bool     linkAvailable();                   // is there a byte to read
int      linkRead();                        // read one byte, -1 if none
void     linkWriteLine(const char* line);   // send via USB line or WebSocket text frame
void     linkAnnounce();                    // send HELLO on the active connection as soon as it can carry it
