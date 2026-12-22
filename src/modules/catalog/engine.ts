import { z } from "zod";
import type { Frame } from "../drones/parts";
import type { SeriesEntry } from "../drones/series";
import parameters from "../../../firmware/parameters.json";

export const fileSchema = z.strictObject({
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.int().positive().max(128_000_000),
  ext: z.enum(["json", "webp", "glb", "bin", "splat", "wav", "ktx2", "hdr", "png", "jpg", "mp3"]),
});
export type CatalogFile = z.infer<typeof fileSchema>;
type Motor = {
  name: string;
  kv: number;
  grams: number;
  width: number;
  cells: number;
  limit: number;
  idle: number;
  ref: { v: number; rpm: number; a: number; g: number; mm: number; pitch: number; blades: number };
  drive: number;
  loss: number;
};
type Pack = { cells: number; mah: number; g: number; ohms: number; v: number; size: number[] };
type Propeller = { label: string; diameter: number; pitch: number; blades: number; grams: number };
export interface Engine {
  version: 1;
  frames: Record<string, Frame>;
  motors: Record<string, Motor>;
  propellers: Record<string, Propeller>;
  packs: Record<string, Pack>;
  cameras: Record<string, { name: string; g: number; size: number[] }>;
  series: Record<string, SeriesEntry>;
  defaults: Record<string, Record<string, number>>;
  signs: Record<string, 1 | -1>;
}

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
    idle: 0.06, drive: 1, loss: 0.05, ref: { v: 15, rpm: 24500, a: 26, g: 980, mm: 127, pitch: 4, blades: 3 },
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
  defaults: { practice: { ...Object.fromEntries(parameters.map(p => [p.name, p.default])), rate_curve: 1, roll_center: 130, pitch_center: 130, yaw_center: 120 } },
};
export const visualSchema = z.strictObject({
  model: fileSchema.extend({ ext: z.literal("glb"), bytes: z.int().positive().max(8_000_000) }),
  cover: fileSchema.extend({ ext: z.literal("webp"), bytes: z.int().positive().max(2_000_000) }),
});
export type CatalogVisual = z.infer<typeof visualSchema>;
export const engineBytes: Uint8Array | undefined = undefined;
export function installEngine(bytes: Uint8Array) {
  throw Error("Unexpected external data (" + bytes.length + " bytes)");
}

export const assistedByDefault: (model?: string) => boolean = () => false;
