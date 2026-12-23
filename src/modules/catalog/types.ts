import { z } from "zod";
import type { Frame } from "../drones/parts";
import type { SeriesEntry } from "../drones/series";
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

export const visualSchema = z.strictObject({
  model: fileSchema.extend({ ext: z.literal("glb"), bytes: z.int().positive().max(8_000_000) }),
  cover: fileSchema.extend({ ext: z.literal("webp"), bytes: z.int().positive().max(2_000_000) }),
});
export type CatalogVisual = z.infer<typeof visualSchema>;
