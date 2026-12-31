export * from "./types";
import type { Engine } from "./types";
import parameters from "../../../firmware/parameters.json";

// Synthetic reference values for a five-inch quad. No measured aircraft data.
export const engine: Engine = {
  version: 1,
  frames: { practice: {
    id: "practice-5", name: "Practice 5″", make: "FlyGround", url: "",
    dry: 370, motors: ["standard"], props: ["trainer","sport"], packs: ["light","long"],
    tilt: 10, front: [82,82], rear: [82,82], diskHeight: 16, guardRadius: 0,
    height: 44, base: [130,42,30], tray: 16, travel: 12, cameraX: 62,
    cameraBase: 12, drag: [0.018,0.023,0.037], angular: 0.0005, idleA: 0.5,
    clearance: 132, camera: "compact",
  }},
  motors: { standard: {
    name: "Practice 2207", kv: 2300, grams: 31, width: 27, cells: 4, limit: 34,
    idle: 600, drive: 1, loss: 0.05, ref: { v: 15, rpm: 24500, a: 26, g: 980, mm: 127, pitch: 4, blades: 3 },
  }},
  propellers: {
    trainer: { label:"5 × 4", diameter:127, pitch:4, blades:3, grams:4 },
    sport: { label:"5 × 4.5", diameter:127, pitch:4.5, blades:3, grams:4.5 },
  },
  packs: {
    light: { cells:4, mah:1300, g:180, ohms:0.025, v:4.2, size:[76,36,32] },
    long: { cells:4, mah:1550, g:210, ohms:0.022, v:4.2, size:[80,36,36] },
  },
  cameras: { compact: { name:"Compact", g:35, size:[24,36,30] } },
  series: {}, signs: {},
  defaults: { practice: {
    ...Object.fromEntries(parameters.map(p => [p.name, p.default])),
    // The practice drive oscillates at idle even at the smallest nonzero yaw D step.
    d_yaw: 0, rate_curve: 1, roll_center: 130, pitch_center: 130, yaw_center: 120,
  } },
};
export const engineBytes: Uint8Array | undefined = undefined;
export function installEngine(bytes: Uint8Array) {
  throw Error("Unexpected external data (" + bytes.length + " bytes)");
}

export const assistedByDefault: (model?: string) => boolean = () => false;
