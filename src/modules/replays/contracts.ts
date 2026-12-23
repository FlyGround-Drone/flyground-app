import {seriesEntry} from "../drones/series";
import { conditionsSchema } from "../sim/conditions";
import { z } from "zod";
import { buildSchema, legacyBuildSchema } from "../drones/schema";
import {worldSchema,worldPosition,margin} from "@/modules/maps/worlds";
import { point } from "@flyground/editor/modules/studio/project";
import { mapSchema, vectorSchema } from "@flyground/editor/modules/maps/schema";
import type { Controls, Snapshot } from "../sim/contracts";

export const MAX_REPLAY_FRAMES = 6000;
export interface ReplayFrame { snapshot: Snapshot; commands: Omit<Controls, "mode"> & { mode: Controls["mode"] | "horizon" }; applied: Omit<Controls, "mode"> & { mode: Controls["mode"] | "horizon" } }
const finite = z.number().finite();
export const controlsSchema = z.object({ roll: finite.min(-1).max(1), pitch: finite.min(-1).max(1), yaw: finite.min(-1).max(1), throttle: finite.min(0).max(1), arm: z.boolean(), mode: z.enum(["angle", "acro"]) });
const snapshotSchema = z.object({
  version: z.literal(1), time: finite.min(0).max(86400), position: vectorSchema, velocity: vectorSchema,
  rotation: z.object({ x: finite, y: finite, z: finite, w: finite }).refine(q => Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 0.01),
  gimbal:finite.min(-90).max(90).optional(),speedProfile:finite.int().min(0).max(2).optional(),
  signal: finite.min(0).max(1).optional(), immersion:finite.min(0).max(1).optional(),
  rpm: z.array(finite.min(0).max(200000)).length(4).optional(), currentA: finite.min(0).max(500).optional(),
  motors: z.array(finite.min(0).max(1)).length(4), armed: z.boolean(), armingFlags: finite.int(),
  attitude: z.array(finite.min(-360).max(360)).length(3), voltage: finite.min(0).max(40), batteryRemaining: finite.min(0).max(1), physicsMs: finite.nonnegative(), lagMs: finite.nonnegative(),
});
const replayBaseSchema = z.object({
  version: z.literal(1), id: z.string().regex(/^[a-z0-9-]{1,80}$/), name: z.string().trim().min(1).max(100), createdAt: z.string().max(40),
  firmware: z.literal("1.17.0"), abi: z.union([z.literal(3),z.literal(4)]), sampleHz: z.literal(20), build: buildSchema,
  conditions: conditionsSchema.optional(), map: mapSchema, frames: z.array(z.object({ snapshot: snapshotSchema.extend({ position: point }), commands: controlsSchema, applied: controlsSchema })).min(2).max(MAX_REPLAY_FRAMES),
});
const legacyControls = controlsSchema.extend({ mode: z.enum(["angle", "horizon", "acro"]) });
const legacyReplaySchema = replayBaseSchema.extend({ firmware: z.literal("2026.6.2"), abi: z.literal(2), build: legacyBuildSchema,
  frames: z.array(z.object({ snapshot: snapshotSchema, commands: legacyControls, applied: legacyControls })).min(2).max(MAX_REPLAY_FRAMES),
});
const worldReplaySchema = replayBaseSchema.extend({version:z.literal(2),map:worldSchema,
  frames:z.array(z.object({snapshot:snapshotSchema.extend({position:worldPosition}),commands:controlsSchema,applied:controlsSchema})).min(2).max(MAX_REPLAY_FRAMES)
}).refine(r=>r.frames.every(f=>margin(r.map.id,f.snapshot.position)>=-1),"Flight outside the world");
export const replaySchema = z.union([replayBaseSchema, legacyReplaySchema,worldReplaySchema]).superRefine((r, ctx) => {
  if (r.version === 1 && !r.map.studio && r.frames.some(f => !vectorSchema.safeParse(f.snapshot.position).success))
    ctx.addIssue({code:"custom",message:"Recording outside the original map bounds."});
  const entry=seriesEntry(r.build.profile.parts?.model);
  if(r.frames.some(({snapshot:s})=> (s.speedProfile!==undefined&&(!entry?.speeds[s.speedProfile]||r.build.assistance!=="position"))||
    (s.gimbal!==undefined && (!entry?.lens.axes||s.gimbal<entry.lens.min||s.gimbal>entry.lens.max))))
    ctx.addIssue({code:"custom",message:"Recording contains unsupported camera or flight settings."});
  if(r.build.version===3&&(r.abi!==4||r.frames.some(f=>!f.snapshot.rpm||f.snapshot.currentA===undefined)))ctx.addIssue({code:"custom",message:"Component recordings require motor RPM and current."});
  if (r.frames.some((f, i) => i > 0 && f.snapshot.time <= r.frames[i - 1].snapshot.time)) ctx.addIssue({ code: "custom", message: "Replay timestamps must increase strictly." });
  if (r.frames.length && r.frames.at(-1)!.snapshot.time - r.frames[0].snapshot.time > 300.1) ctx.addIssue({ code: "custom", message: "Replays are limited to five simulated minutes." });
});
export type Replay = z.infer<typeof replaySchema>;
export function readReplay(input: unknown): Replay {
  const result = replaySchema.safeParse(input);
  if (result.success) return result.data;
  const reason = result.error.issues.find(issue => issue.code === "custom")?.message;
  throw new Error(reason ?? "This recording is invalid or uses an unsupported flight model.");
}
/** Binary search supports scrubbing without walking thousands of samples. */
export function frameAt(frames: ReplayFrame[], seconds: number) {
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (frames[mid].snapshot.time <= seconds) lo = mid; else hi = mid - 1; }
  return lo;
}
