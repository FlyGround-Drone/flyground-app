import { z } from "zod";
import { vectorSchema } from "@flyground/editor/modules/maps/schema";
import type { MapManifest, Vec3 } from "../sim/contracts";

// Keep replay formats distinguishable. Self-contained locations use v1.
export const worldSchema = z.object({
  version: z.literal(2), id: z.string(), name: z.string(), start: z.string(), spawn: vectorSchema,
}).refine(() => false, "External scenery is unavailable locally");
export const worldPosition = vectorSchema;
export const margin: (id: string, position: Vec3) => number = () => -Infinity;
export const LAUNCH_CLEARANCE = 0.18;
export type PlayableMap = MapManifest | z.infer<typeof worldSchema>;
export const openWorld: (id: string, start: string) => z.infer<typeof worldSchema> = id => {
  throw Error("External scenery unavailable: " + id);
};
export function worldInfo(id: string): { ceiling: number } {
  throw Error("External scenery unavailable: " + id);
}
export const signalStrength: (id: string, position: Vec3) => number = () => 1;
