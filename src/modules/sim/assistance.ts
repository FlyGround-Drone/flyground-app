import type { SpeedProfile } from "../drones/series";
import type { Controls, Vec3 } from "./contracts";
import type { AssistanceMode } from "../drones/schema";
import type { Physics } from "./physics";
import { GRAVITY } from "./physics";
import { clamp, rotate } from "@flyground/editor/modules/sim/math";

const deadband = (value: number) => (Math.abs(value) < 0.1 ? 0 : (value - Math.sign(value) * 0.1) / 0.9);
/** Simulator-only outer loop. Sends RC commands to the real firmware; never
 * changes rigid-body state. Perfect local position/velocity at 100 Hz, no GPS claim. */
export class FlightAssistance {
  private target: Vec3 | null = null;
  private integral = 0;
  private output: Controls | null = null;
  private command = { x: 0, y: 0, z: 0 };
  private yawScale = 1;
  reset() {
    this.command = { x: 0, y: 0, z: 0 };
    this.yawScale = 1;
    this.target = null;
    this.integral = 0;
    this.output = null;
  }
  apply(
    input: Controls,
    physics: Physics,
    mode: AssistanceMode,
    dt = 0.01,
    angleLimit = 60,
    profile?: SpeedProfile,
    yawMax = 180,
  ): Controls {
    if (mode === "off" || input.mode !== "angle" || !input.arm) {
      this.reset();
      return input;
    }
    const p = physics.body.translation(),
      v = physics.body.linvel(),
      q = physics.body.rotation();
    if (!this.target) {
      // Arming at zero throttle stays idle. Deliberate movement above centre
      // engages assistance; thereafter 50% holds height, lower values descend.
      if (input.throttle <= 0.55) return { ...input, throttle: 0 };
      this.target = { ...p };
    }
    const stick = deadband(input.throttle * 2 - 1);
    const dz = stick * (profile ? (stick > 0 ? profile.climb : profile.descend) : 1.5);
    this.command.z += clamp(dz - this.command.z, -4 * dt, 4 * dt);
    const climb = profile ? this.command.z : 0;
    this.target.z = clamp(this.target.z + (profile ? climb : dz) * dt, physics.limits.min, physics.limits.max);
    const error = clamp(this.target.z - p.z, -3, 3);
    this.integral = clamp(this.integral + error * dt, -1, 1);
    const verticalAcceleration = clamp(3 * error + 2.8 * (climb - v.z) + 0.8 * this.integral, -5, 5);
    const up = rotate({ x: 0, y: 0, z: -1 }, q);
    const fullVoltage = physics.profile.battery.cells * (physics.profile.battery.maxCellVoltage ?? 4.2);
    const available = 4 * physics.profile.maxThrustN * (physics.voltage / fullVoltage) ** 2;
    const fraction = clamp(
      (physics.profile.massKg * (GRAVITY + verticalAcceleration)) / (Math.max(0.4, up.z) * available),
      0,
      0.85,
    );
    const a = physics.profile.thrustQuadratic,
      b = 1 - a;
    const throttle = physics.drive
      ? physics.drive.commandFor((fraction * available) / 4, physics.voltage)
      : a < 0.001
        ? fraction
        : (-b + Math.sqrt(b * b + 4 * a * fraction)) / (2 * a);
    let roll = input.roll,
      pitch = input.pitch;
    if (mode === "position") {
      const forward = rotate({ x: 1, y: 0, z: 0 }, q),
        norm = Math.hypot(forward.x, forward.y) || 1;
      const f = { x: forward.x / norm, y: forward.y / norm },
        r = { x: f.y, y: -f.x };
      const angle = (Math.max(10, angleLimit) * Math.PI) / 180;
      const ux = f.x * input.pitch + r.x * input.roll,
        uy = f.y * input.pitch + r.y * input.roll;
      if (profile) {
        // Slew velocity demands in world coordinates, retaining the target when
        // releasing the sticks. Bound position error after an impact.
        const scale = profile.horizontal / Math.max(1, Math.hypot(ux, uy));
        const dx = ux * scale - this.command.x,
          dy = uy * scale - this.command.y;
        const step = Math.min(1, (profile.acceleration * dt) / (Math.hypot(dx, dy) || 1));
        this.command.x += dx * step;
        this.command.y += dy * step;
        this.yawScale += clamp(profile.yaw / yawMax - this.yawScale, -dt * 2, dt * 2);
        const demand = (axis: "x" | "y") => {
          const velocity = this.command[axis];
          this.target![axis] = p[axis] + clamp(this.target![axis] + velocity * dt - p[axis], -2.5, 2.5);
          return 1.6 * (this.target![axis] - p[axis]) + 2.4 * (velocity - v[axis]);
        };
        const ax = demand("x"),
          ay = demand("y");
        roll = clamp(Math.atan2(ax * r.x + ay * r.y, GRAVITY) / angle);
        pitch = clamp(Math.atan2(ax * f.x + ay * f.y, GRAVITY) / angle);
      } else {
        this.target.x += ux * 2 * dt;
        this.target.y += uy * 2 * dt;
        const ax = clamp(1.8 * (this.target.x - p.x) - 2.2 * v.x, -3, 3);
        const ay = clamp(1.8 * (this.target.y - p.y) - 2.2 * v.y, -3, 3);
        roll = clamp((ax * r.x + ay * r.y) / (GRAVITY * angle), -0.3, 0.3);
        pitch = clamp((ax * f.x + ay * f.y) / (GRAVITY * angle), -0.3, 0.3);
      }
    } else {
      this.target.x = p.x;
      this.target.y = p.y;
    }
    this.output = {
      ...input,
      yaw: input.yaw * clamp(this.yawScale, 0, 1),
      throttle: clamp(throttle, 0, 0.85),
      roll,
      pitch,
    };
    // Avoid accumulated demand while pressed into the ground or an obstacle.
    if (Math.abs(error) > 1.5) this.target.z = p.z + Math.sign(error) * 1.5;
    return this.output;
  }
}
