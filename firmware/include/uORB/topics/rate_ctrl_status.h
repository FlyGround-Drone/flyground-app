#pragma once
// Storage for the optional RateControl diagnostic accessor; no uORB runtime.
struct rate_ctrl_status_s {
    float rollspeed_integ{}, pitchspeed_integ{}, yawspeed_integ{};
};
