import { defaultBuild } from "../../src/modules/drones/schema";
import legacyParameters from "../../src/modules/drones/legacy-parameters.json";
import { idleControls } from "../../src/modules/sim/contracts";
import { ARENA, REFERENCE_DRONE } from "../../src/modules/sim/reference";

export function legacyBuild() {
  const current = defaultBuild(REFERENCE_DRONE);
  return {
    version: 1, id: "local-legacy", revision: 1, savedAt: "2026-10-10T00:00:00Z",
    profile: { ...current.profile, id: "local-legacy", name: "Previous aircraft", firmware: { name: "Betaflight", version: "2026.6.2" } },
    tuning: { ...Object.fromEntries(legacyParameters.map(p => [p.name, p.min])), p_roll: 57 },
    assistance: "off", mode: "horizon", camera: current.camera,
  };
}
export function legacyReplay() {
  return {
    version: 1, id: "replay-legacy", name: "Previous flight", createdAt: "2026-10-10T00:00:00Z",
    firmware: "2026.6.2", abi: 2, sampleHz: 20, build: legacyBuild(), map: ARENA,
    frames: [0, 0.05, 0.1].map(time => ({
      snapshot: { version: 1, time, position: ARENA.spawn, rotation: { x: 1, y: 0, z: 0, w: 0 }, velocity: { x: 0, y: 0, z: 0 },
        motors: [0, 0, 0, 0], armed: false, armingFlags: 0, attitude: [0, 0, 0], voltage: 16.8, batteryRemaining: 1, physicsMs: 0, lagMs: 0 },
      commands: { ...idleControls(), mode: "horizon" }, applied: { ...idleControls(), mode: "horizon" },
    })),
  };
}
