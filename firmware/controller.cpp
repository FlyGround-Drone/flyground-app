// SPDX-License-Identifier: LicenseRef-FlyGround-Noncommercial-1.0
// Platform/actuator adapter around the unmodified PX4 control libraries.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iterator>
#include <rate_control/rate_control.hpp>
#include <AttitudeControl.hpp>
#include <mathlib/math/filter/LowPassFilter2p.hpp>
#include "parameters.generated.hpp"

using matrix::Vector3f;
using matrix::Vector4f;
using matrix::Quatf;
using matrix::Eulerf;
constexpr float dt = 0.001f;
constexpr float acceleration_scale = 100.f;
static RateControl rate_control;
static AttitudeControl attitude_control;
static math::LowPassFilter2p<Vector3f> gyro_filter, derivative_filter;
static Vector3f previous_rate, inertia{0.0032f, 0.0032f, 0.005f};
static matrix::SquareMatrix<float, 4> effectiveness, allocation;
static float values[PARAMETER_COUNT], outputs[4], angles[3];
static float max_thrust = 6.f, thrust_quadratic = 0.6f;
static uint32_t clock_us, flags;
static bool armed, arm_ready, geometry_valid;
static int active_mode;
static unsigned curve;
static Vector3f center;
static bool airborne;
static float floor_command;
constexpr unsigned knots = 50;
static float lift[knots + 1];

static float fraction_at(float command) {
    if (!curve) return thrust_quadratic * command * command + (1.f - thrust_quadratic) * command;
    const float x = command * knots;
    const unsigned i = std::min(static_cast<unsigned>(x), knots - 1);
    return lift[i] + (lift[i + 1] - lift[i]) * (x - i);
}
static float command_at(float fraction) {
    if (!curve) {
        const float linear = 1.f - thrust_quadratic;
        return thrust_quadratic < 0.0001f ? fraction
            : (std::sqrt(linear * linear + 4.f * thrust_quadratic * fraction) - linear) / (2.f * thrust_quadratic);
    }
    const auto upper = std::lower_bound(lift + 1, lift + knots + 1, fraction);
    if (upper > lift + knots) return 1.f;
    const unsigned i = upper - lift - 1;
    return (i + (fraction - lift[i]) / std::max(1e-8f, lift[i+1] - lift[i])) / knots;
}

static bool input_finite(float v) { return std::isfinite(v); }
static float bound(float v, float lo, float hi) { return std::clamp(v, lo, hi); }
static void stop() {
    armed = false; airborne = false; floor_command = 0.f;
    arm_ready = false;
    rate_control.resetIntegral();
    std::fill_n(outputs, 4, 0.f);
}

extern "C" {
int fg_version() { return 4; }
int fg_rates(unsigned kind, float roll, float pitch, float yaw) {
    if (armed || kind > 2) return 0;
    for (float v : {roll, pitch, yaw}) if (!input_finite(v) || v < 0 || v > 1200) return 0;
    curve = kind; center = Vector3f{roll,pitch,yaw};
    return 1;
}
float fg_rate_setting(unsigned index) { return index == 0 ? curve : index <= 3 ? center(index-1) : NAN; }
int fg_lift(unsigned i, float value) {
    if (armed || i > knots || !input_finite(value) || value < 0.f || value > 1.f || (i && value < lift[i-1])) return 0;
    lift[i] = value;
    return 1;
}
void fg_flight(int flying, float idle) {
    airborne = flying && armed && curve;
    floor_command = airborne && input_finite(idle) ? bound(idle, 0.f, 0.2f) : 0.f;
}
unsigned fg_loop_us() { return 1000; }
unsigned fg_clock_us() { return clock_us; }
int fg_armed() { return armed; }
unsigned fg_flags() { return flags; }
unsigned fg_modes() { return active_mode == 1 ? 1 : 0; }
float fg_motor(unsigned index) { return index < 4 ? outputs[index] : 0.f; }
float fg_attitude(unsigned index) { return index < 3 ? angles[index] : 0.f; }
float fg_get_param(unsigned index) { return index < PARAMETER_COUNT ? values[index] : NAN; }
int fg_set_param(unsigned index, float value) {
    if (armed || index >= PARAMETER_COUNT || !input_finite(value) || value < parameters[index].min || value > parameters[index].max) return 0;
    values[index] = value;
    return 1;
}
int fg_apply_config() {
    if (armed) return 0;
    rate_control.setPidGains({values[P_ROLL], values[P_PITCH], values[P_YAW]},
        {values[I_ROLL], values[I_PITCH], values[I_YAW]}, {values[D_ROLL], values[D_PITCH], values[D_YAW]});
    rate_control.setFeedForwardGain({values[F_ROLL], values[F_PITCH], values[F_YAW]});
    rate_control.setIntegratorLimit({0.3f, 0.3f, 0.3f});
    rate_control.resetIntegral();
    attitude_control.setProportionalGain({values[ATTITUDE_GAIN], values[ATTITUDE_GAIN], values[ATTITUDE_GAIN]}, 0.4f);
    attitude_control.setRateLimit({math::radians(values[ROLL_RATE_MAX]), math::radians(values[PITCH_RATE_MAX]), math::radians(values[YAW_RATE_MAX])});
    gyro_filter.set_cutoff_frequency(1000.f, values[GYRO_CUTOFF_HZ]);
    derivative_filter.set_cutoff_frequency(1000.f, values[DTERM_CUTOFF_HZ]);
    gyro_filter.reset(Vector3f{}); derivative_filter.reset(Vector3f{}); previous_rate.zero();
    return 1;
}
int fg_set_model(float ix, float iy, float iz, float thrust, float quadratic) {
    if (armed || !input_finite(ix) || !input_finite(iy) || !input_finite(iz) || !input_finite(thrust) || !input_finite(quadratic)
        || ix <= 0.f || iy <= 0.f || iz <= 0.f || thrust <= 0.f || quadratic < 0.f || quadratic > 1.f) return 0;
    inertia = Vector3f{ix, iy, iz}; max_thrust = thrust; thrust_quadratic = quadratic;
    effectiveness.setZero(); geometry_valid = false;
    return 1;
}
int fg_set_motor(unsigned index, float x, float y, float reaction) {
    if (armed || index >= 4 || !input_finite(x) || !input_finite(y) || !input_finite(reaction)) return 0;
    // Body FRD: upward thrust has moment (-y, x, reaction) about the center of mass.
    effectiveness(0, index) = -y * max_thrust;
    effectiveness(1, index) = x * max_thrust;
    effectiveness(2, index) = reaction * max_thrust;
    effectiveness(3, index) = max_thrust;
    geometry_valid = false;
    return 1;
}
int fg_apply_model() {
    if (armed) return 0;
    geometry_valid = matrix::inv(effectiveness, allocation) && allocation.isAllFinite();
    return geometry_valid;
}
int fg_init() {
    rate_control = RateControl{}; attitude_control = AttitudeControl{};
    curve = 0; center.zero(); clock_us = 0; flags = 0; active_mode = 1; stop(); std::fill_n(angles, 3, 0.f);
    for (unsigned i = 0; i < PARAMETER_COUNT; ++i) values[i] = parameters[i].initial;
    fg_set_model(0.0032f, 0.0032f, 0.005f, 6.f, 0.6f);
    fg_set_motor(0, -0.082f, 0.082f, -0.015f); fg_set_motor(1, 0.082f, 0.082f, 0.015f);
    fg_set_motor(2, -0.082f, -0.082f, 0.015f); fg_set_motor(3, 0.082f, -0.082f, -0.015f);
    return fg_apply_config() && fg_apply_model();
}
void fg_step(float gx, float gy, float gz, float qw, float qx, float qy, float qz,
             float roll, float pitch, float yaw, float throttle, int arm, int mode, int receiver_valid) {
    clock_us += 1000;
    const float inputs[] = {gx, gy, gz, qw, qx, qy, qz, roll, pitch, yaw, throttle};
    const float qnorm = qw * qw + qx * qx + qy * qy + qz * qz;
    flags = !receiver_valid ? 1 : 0;
    if (!std::all_of(std::begin(inputs), std::end(inputs), input_finite) || std::fabs(qnorm - 1.f) > 0.02f
        || (mode != 0 && mode != 1) || !geometry_valid || std::fabs(roll) > 1.f || std::fabs(pitch) > 1.f
        || std::fabs(yaw) > 1.f || throttle < 0.f || throttle > 1.f) flags |= 4;
    if (flags) { stop(); return; }
    active_mode = mode;
    Quatf attitude{qw, qx, qy, qz}; attitude.normalize();
    const Eulerf euler{attitude};
    angles[0] = math::degrees(euler.phi());
    angles[1] = -math::degrees(euler.theta()); // Pilot pitch forward is nose-down.
    angles[2] = math::degrees(matrix::wrap_pi(euler.psi() - M_PI_F / 2.f));
    const Vector3f rate = gyro_filter.apply(Vector3f{gx, gy, gz});
    const Vector3f derivative = derivative_filter.apply((rate - previous_rate) / dt);
    previous_rate = rate;
    if (!arm) { stop(); arm_ready = true; return; }
    if (!armed) {
        const bool centered = std::max({std::fabs(roll), std::fabs(pitch), std::fabs(yaw)}) <= 0.12f;
        if (!arm_ready || throttle > 0.03f || !centered) { flags = 2; arm_ready = false; return; }
        armed = true; arm_ready = false; rate_control.resetIntegral();
    }
    const Vector3f sticks{roll, -pitch, yaw};
    Vector3f target;
    const unsigned rate_indices[] = {ROLL_RATE_MAX, PITCH_RATE_MAX, YAW_RATE_MAX};
    const unsigned expo_indices[] = {ROLL_EXPO, PITCH_EXPO, YAW_EXPO};
    const unsigned super_indices[] = {ROLL_SUPEREXPO, PITCH_SUPEREXPO, YAW_SUPEREXPO};
    for (unsigned axis = 0; axis < 3; ++axis) {
        const float x = sticks(axis), a = std::fabs(x), expo = values[expo_indices[axis]];
        const float peak = values[rate_indices[axis]], super = values[super_indices[axis]];
        float speed;
        if (curve == 2) {
            speed = center(axis)*x + (peak-center(axis))*a*x*(1.f-expo+expo*x*x*x*x);
        } else if (curve == 1) {
            speed = peak*(1.f-super)*x*(1.f-expo+expo*a*a*a)/(1.f-a*super);
        } else speed = peak * math::superexpo(x, expo, super);
        target(axis) = math::radians(speed);
    }
    if (mode == 1) {
        Vector3f tilt{roll, -pitch, 0.f};
        if (tilt.norm() > 1.f) tilt /= tilt.norm();
        const Quatf desired{Eulerf{tilt(0) * math::radians(values[ANGLE_LIMIT]),
            tilt(1) * math::radians(values[ANGLE_LIMIT]), euler.psi()}};
        attitude_control.setAttitudeSetpoint(desired, target(2));
        target = attitude_control.update(attitude);
    }
    // PX4 computes normalized control effort. The simulator's actuator adapter scales it
    // to angular acceleration, then SI torque using the stock airframe inertia. Payload inertia remains in the plant.
    const Vector3f effort = rate_control.update(rate, target, derivative, dt, !airborne && throttle < 0.01f);
    const Vector3f torque = effort.emult(inertia) * acceleration_scale;
    const float t = throttle * values[THROTTLE_LIMIT_PERCENT] / 100.f;
    const float collective = fraction_at(t);
    Vector4f demand{torque(0), torque(1), torque(2), collective * max_thrust * 4.f};
    const Vector4f requested = allocation * demand;
    Vector4f delivered;
    const float limit = values[MOTOR_OUTPUT_LIMIT] / 100.f;
    // Shift collective first. Scale differential only when its span exceeds
    // actuator authority. Never raise idle before takeoff or after landing.
    const float low = fraction_at(floor_command), high = fraction_at(limit);
    float scale = 1.f, offset = 0.f;
    if (airborne) {
        float lo = requested(0), hi = lo;
        for (unsigned i = 1; i < 4; ++i) { lo = std::min(lo, requested(i)); hi = std::max(hi, requested(i)); }
        scale = std::min(1.f, (high-low)/std::max(hi-lo, 1e-8f));
        offset = std::max(low - lo*scale, std::min(0.f, high - hi*scale));
    }
    for (unsigned i = 0; i < 4; ++i) {
        const float fraction = bound(requested(i)*scale + offset, low, high);
        outputs[i] = !airborne && throttle < 0.01f ? 0.f : bound(command_at(fraction), floor_command, limit);
        delivered(i) = fraction_at(outputs[i]);
    }
    // Feedback from the actually clipped actuator commands prevents integrator windup.
    const Vector4f residual = demand - effectiveness * delivered;
    matrix::Vector3<bool> positive, negative;
    for (unsigned axis = 0; axis < 3; ++axis) { positive(axis) = residual(axis) > 0.00001f; negative(axis) = residual(axis) < -0.00001f; }
    rate_control.setSaturationStatus(positive, negative);
    if (!std::all_of(std::begin(outputs), std::end(outputs), input_finite)) { flags = 4; stop(); }
}
}
