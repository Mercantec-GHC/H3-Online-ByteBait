#pragma once
#include <Arduino.h>
// WebSocket transport over WiFiNINA and ArduinoHttpClient.
// Connection attempts are allowed only when mayBlock is true.
// Incoming text messages are exposed as newline-terminated protocol lines.

void wifiBegin();                                                // check the settings in arduino_secrets.h
void wifiUpdate(bool wantWifi, bool mayBlock, bool log);         // call in loop(): connect, reconnect, send, receive
bool wifiConnected();                                            // WebSocket opened and AUTH sent
bool wifiAvailable();                                            // a byte from the game is waiting
int  wifiRead();                                                 // one byte (each line from the game ends with \n), -1 if none
void wifiWriteLine(const char* line);                            // queue one line (no \n) for the server
