// Host-only declarations for compiling the production motion detector without the board SDK.
#pragma once
#include <algorithm>
#include <stdint.h>

using std::max;
inline float sq(float value) { return value * value; }

unsigned long millis();
struct PlotOutput {
  template<class T> void print(T) {}
  template<class T> void println(T) {}
};
extern PlotOutput Serial;
