import { get, update } from "idb-keyval";
import { z } from "zod";
import { EXERCISES, type ExerciseId } from "./exercises";
import { assistanceSchema } from "../drones/schema";
const resultSchema = z.object({ exercise: z.enum(EXERCISES.map(e => e.id)), bestSeconds: z.number().finite().nonnegative().max(86400), completions: z.number().int().min(1).max(1000000), assistance: assistanceSchema, completedAt: z.string().max(40) });
export type Progress = z.infer<typeof resultSchema>;
const KEY = "flyground.training.v1";
export async function loadProgress() { return z.array(resultSchema).max(18).parse(await get(KEY) ?? []); }
export async function saveCompletion(exercise: ExerciseId, seconds: number, assistance: Progress["assistance"]) {
  await update<Progress[]>(KEY, rows => {
    const current = z.array(resultSchema).max(18).parse(rows ?? []);
    const prior = current.find(r => r.exercise === exercise && r.assistance === assistance);
    return [...current.filter(r => r !== prior), resultSchema.parse({ exercise, assistance, bestSeconds: Math.min(prior?.bestSeconds ?? Infinity, seconds), completions: (prior?.completions ?? 0) + 1, completedAt: new Date().toISOString() })];
  });
}
