#pragma once
// Standalone platform boundary. No scheduler, hardware drivers or network services.
#include <cmath>
#include <cstdint>
#include <cfloat>
#define PX4_ISFINITE(value) std::isfinite(value)
#define __EXPORT
#ifndef M_PI_F
#define M_PI_F 3.14159265358979323846f
#endif
#ifndef M_TWOPI_F
#define M_TWOPI_F (2.0f * M_PI_F)
#endif
