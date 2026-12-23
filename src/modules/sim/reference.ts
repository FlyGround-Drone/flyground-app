import { arenaIdentity } from "@/platform/reference";
import type { DroneProfile, MapManifest, ArenaBox } from "./contracts";
export const REFERENCE_DRONE: DroneProfile = {
  version: 1, id: "reference-5-v1", name: "Reference 5-inch", confidence: "estimated",
  massKg: 0.55, inertiaKgM2: { x: 0.0032, y: 0.0032, z: 0.005 }, centerOfMassFrd: { x: 0, y: 0, z: 0 },
  motors: [
    { positionFrd: { x: -0.082, y: 0.082, z: 0 }, reactionSign: -1 },
    { positionFrd: { x: 0.082, y: 0.082, z: 0 }, reactionSign: 1 },
    { positionFrd: { x: -0.082, y: -0.082, z: 0 }, reactionSign: 1 },
    { positionFrd: { x: 0.082, y: -0.082, z: 0 }, reactionSign: -1 },
  ],
  maxThrustN: 6, motorTimeConstantS: 0.022, thrustQuadratic: 0.6,
  reactionTorqueM: 0.015, dragCoefficient: 0.018, angularDrag: 0.0005,
  battery: { cells: 4, capacityMah: 1300, resistanceOhm: 0.025 },
  collisionHalfExtents: { x: 0.13, y: 0.13, z: 0.045 },
  firmware: { name: "PX4", version: "1.17.0" },
};
const box = (id: string, x: number, y: number, z: number, hx: number, hy: number, hz: number, color: string, collision = true): ArenaBox => ({ id, position: { x, y, z }, half: { x: hx, y: hy, z: hz }, color, collision });
export const ARENA: MapManifest = {
  version: 1, ...arenaIdentity, license: "CC0-1.0", units: "metres", frame: "ENU",
  spawn: { x: -12, y: 0, z: 0.09 },
  boxes: [
    box("floor", 0, 0, -0.2, 24, 16, 0.2, "#b6c0b9"),
    box("north-wall", 0, 16.2, 2, 24.4, 0.2, 2, "#d4d6c9"),
    box("south-wall", 0, -16.2, 2, 24.4, 0.2, 2, "#d4d6c9"),
    box("east-wall", 24.2, 0, 2, 0.2, 16, 2, "#ccd0c6"),
    box("west-wall", -24.2, 0, 2, 0.2, 16, 2, "#ccd0c6"),
    ...[0, 8, 16].flatMap((x, i) => [
      box(`gate-${i}-left`, x, 2, 1.8, 0.15, 0.15, 1.8, "#ef744b"),
      box(`gate-${i}-right`, x, -2, 1.8, 0.15, 0.15, 1.8, "#ef744b"),
      box(`gate-${i}-top`, x, 0, 3.55, 0.15, 2, 0.15, "#ef744b"),
    ]),
    box("block-a", -3, 8, 1, 2, 2, 1, "#526e67"),
    box("block-b", 9, -8, 1.75, 1.75, 2, 1.75, "#6c857b"),
    box("block-c", 16, 8, 0.6, 2.5, 1.5, 0.6, "#7c9185"),
    box("landing-pad", -12, 0, 0.012, 1.2, 1.2, 0.008, "#f1d68e", false),
    ...[-16, -8, 0, 8, 16].map((x, i) => box(`floor-mark-${i}`, x, 0, 0.007, 0.02, 15, 0.003, "#a2afa8", false)),
  ],
};
