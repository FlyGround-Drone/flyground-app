import type { Snapshot, Vec3 } from "../sim/contracts";

export function telemetry(s: Snapshot, origin: Vec3, cells: number, capacity: number, throttle: number) {
  const dx = origin.x - s.position.x,
    dy = origin.y - s.position.y;
  // Heading is clockwise from north. The simulated attitude reports yaw from east.
  const heading = (s.attitude[2] + 450) % 360;
  return {
    timer:
      Math.floor(s.time / 60)
        .toString()
        .padStart(2, "0") +
      ":" +
      Math.floor(s.time % 60)
        .toString()
        .padStart(2, "0"),
    voltage: s.voltage,
    cell: s.voltage / cells,
    battery: Math.round(s.batteryRemaining * 100),
    consumed: Math.round(capacity * (1 - s.batteryRemaining)),
    current: s.currentA,
    throttle: Math.round(throttle * 100),
    armed: s.armed,
    speed: Math.hypot(s.velocity.x, s.velocity.y),
    climb: s.velocity.z,
    height: s.position.z - origin.z,
    distance: Math.hypot(dx, dy),
    home: (Math.atan2(dx, dy) * 180) / Math.PI - heading,
    heading: Math.round(heading) % 360,
    roll: s.attitude[0],
    pitch: s.attitude[1],
    tilt: s.gimbal,
    signal: s.signal,
  };
}
export type Readings = ReturnType<typeof telemetry> & { recording: boolean; mode: string; warning: string };
export const sample: Readings = {
  voltage: 23.6,
  cell: 3.93,
  battery: 78,
  consumed: 308,
  current: 14.5,
  throttle: 42,
  armed: true,
  speed: 14.2,
  climb: 2.1,
  height: 18.5,
  distance: 126,
  home: -42,
  heading: 64,
  roll: 8,
  pitch: 6,
  tilt: 15,
  signal: 1,
  recording: true,
  timer: "01:42",
  mode: "ACRO",
  warning: "",
};
