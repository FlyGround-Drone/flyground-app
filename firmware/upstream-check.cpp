// SPDX-License-Identifier: LicenseRef-FlyGround-Noncommercial-1.0
// Conformance checks call the pinned upstream libraries without the simulator bridge.
#include <cassert>
#include <cmath>
#include <rate_control/rate_control.hpp>
#include <AttitudeControl.hpp>
int main() {
    RateControl rate;
    rate.setPidGains({0.2f, 0.3f, 0.4f}, {}, {0.01f, 0.02f, 0.03f});
    rate.setFeedForwardGain({0.1f, 0.1f, 0.1f});
    const auto effort = rate.update({1.f, 1.f, 1.f}, {2.f, 2.f, 2.f}, {1.f, 1.f, 1.f}, 0.001f, true);
    assert(std::fabs(effort(0) - 0.39f) < 1e-6f);
    assert(std::fabs(effort(1) - 0.48f) < 1e-6f);
    assert(std::fabs(effort(2) - 0.57f) < 1e-6f);
    rate.setPidGains({}, {1.f, 1.f, 1.f}, {}); rate.setFeedForwardGain({});
    rate.setIntegratorLimit({0.05f, 0.05f, 0.05f}); rate.resetIntegral();
    for (int i = 0; i < 2000; ++i) rate.update({}, {1.f, 1.f, 1.f}, {}, 0.001f, false);
    rate_ctrl_status_s status; rate.getRateControlStatus(status);
    assert(std::fabs(status.rollspeed_integ - 0.05f) < 1e-6f);
    rate.resetIntegral(); rate.setSaturationStatus({true, true, true}, {false, false, false});
    for (int i = 0; i < 2000; ++i) rate.update({}, {1.f, 1.f, 1.f}, {}, 0.001f, false);
    rate.getRateControlStatus(status); assert(status.rollspeed_integ == 0.f);
    AttitudeControl attitude;
    attitude.setProportionalGain({6.5f, 6.5f, 3.f}, 0.4f); attitude.setRateLimit({2.f, 2.f, 2.f});
    attitude.setAttitudeSetpoint(matrix::Quatf{}, 0.f);
    assert(attitude.update(matrix::Quatf{}).norm() < 1e-6f);
    attitude.setAttitudeSetpoint(matrix::Quatf{matrix::Eulerf{0.1f, 0.f, 0.f}}, 0.f);
    const auto target = attitude.update(matrix::Quatf{});
    assert(target(0) > 0.6f && target(0) < 0.7f && std::fabs(target(1)) < 1e-6f);
}
