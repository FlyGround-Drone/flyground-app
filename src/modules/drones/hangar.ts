import { z } from "zod";
import { storedBuildSchema } from "./schema";

export const alignmentSchema = z.strictObject({
  yaw: z.number().min(-180).max(180),
  pitch: z.number().min(-180).max(180),
  roll: z.number().min(-180).max(180),
  scale: z.number().min(0.5).max(1.5),
});
export type Alignment = z.infer<typeof alignmentSchema>;
export const neutral: Alignment = { yaw: 0, pitch: 0, roll: 0, scale: 1 };
export const appearanceSchema = alignmentSchema.extend({ importId: z.uuid(), custom: z.boolean() });
export type Appearance = z.infer<typeof appearanceSchema>;
export const personalId = z.string().regex(/^local-[a-z0-9-]{1,74}$/);
export const aircraftRecord = z.strictObject({
  build: storedBuildSchema.refine(
    (b) => b.profile.id === b.id && personalId.safeParse(b.id).success && b.revision === 1,
  ),
  appearance: appearanceSchema.optional(),
  tag: z.uuid(),
});
export type AircraftRecord = z.infer<typeof aircraftRecord>;
export const fleetSchema = z.object({ owner: z.string(), aircraft: z.array(aircraftRecord).max(20) });
export const writeAircraft = z.strictObject({
  owner: z.string().min(1).max(200),
  expected: z.uuid().nullable(),
  aircraft: aircraftRecord,
});
export const removeAircraft = writeAircraft.pick({ owner: true, expected: true });
