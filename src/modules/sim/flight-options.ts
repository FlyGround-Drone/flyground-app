import { hasRegions, seriesEntry, speedProfile, type Region } from "../drones/series";
import type { Controls, Snapshot, Vec3 } from "./contracts";
import { clamp } from "@flyground/editor/modules/sim/math";

export type LiveAction = "faster" | "tiltUp" | "tiltDown";
export type FlightOptions = { speedProfile?: number; region?: Region; tilt?: number };

/** Session state lives on the fixed clock. Changing framing never rebuilds a scene or resets a flight. */
export class FlightAdjustments {
  private readonly entry;
  private readonly profiles;
  readonly manualLimit;
  private target = 0;
  private tilt = 0;
  private index?: number;
  constructor(model?: string, options: FlightOptions = {}) {
    const s = (this.entry = seriesEntry(model));
    const region = options.region ?? "eu";
    this.profiles = s ? s.speeds.map((_, i) => speedProfile(s, i, region)) : [];
    this.manualLimit = region === "eu" ? (s?.euManual ?? s?.manual) : s?.manual;
    if (options.region && (!s || !hasRegions(s) || !["eu", "international"].includes(region)))
      throw new Error("Unsupported regional variant.");
    if (options.speedProfile !== undefined) {
      if (!Number.isInteger(options.speedProfile) || !s?.speeds[options.speedProfile])
        throw new Error("Unsupported flight profile.");
      this.index = options.speedProfile;
    }
    this.tilt = this.target = options.tilt ?? s?.tilt ?? 0;
    if (!Number.isFinite(this.tilt) || this.tilt < (s?.lens.min ?? 0) || this.tilt > (s?.lens.max ?? 45))
      throw new Error("Invalid camera angle.");
  }
  get speed() {
    return this.index === undefined ? undefined : this.profiles[this.index];
  }
  adjust(action: LiveAction) {
    const s = this.entry;
    if (!s) return;
    if (action === "faster" && this.index !== undefined) this.index = (this.index + 1) % s.speeds.length;
    if (s.lens.axes && (action === "tiltUp" || action === "tiltDown"))
      this.target = clamp(this.target + (action === "tiltUp" ? 10 : -10), s.lens.min, s.lens.max);
  }
  stop() {
    this.target = this.tilt;
  }
  advance(dt: number) {
    const step = (this.entry?.lens.slew ?? 0) * dt;
    this.tilt += clamp(this.target - this.tilt, -step, step);
  }
  capture(snapshot: Snapshot) {
    if (this.entry?.lens.axes) snapshot.gimbal = Number(this.tilt.toFixed(2));
    if (this.index !== undefined) snapshot.speedProfile = this.index;
    return snapshot;
  }
  // Soften the collective near the manual reference speed. This cannot
  // guarantee a hard cap in dives or wind and leaves the attitude sticks alone.
  manual(input: Controls, v: Vec3) {
    const max = this.manualLimit;
    if (input.mode !== "acro" || !max) return input;
    const gain = clamp((Math.hypot(v.x, v.y) / max - 0.92) / 0.12, 0, 1);
    return gain ? { ...input, throttle: input.throttle * (1 - 0.85 * gain) } : input;
  }
}
