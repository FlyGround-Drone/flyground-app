import { engine } from "@/modules/catalog/engine";
import type { Model } from "../drones/parts";
import { z } from "zod";
import parameters from "../../../firmware/parameters.json";

export const FIRMWARE_VERSION = "1.17.0" as const;
export const CONTROLLER_ABI = 4 as const;
// Only parameter metadata needed by the editor is included in its client bundle.
export const PARAMETERS = parameters.map(({ name, label, group, min, max, default: initial, step }) => ({
  name,
  label,
  group,
  min,
  max,
  default: initial,
  step,
}));
const fields = Object.fromEntries(parameters.map((p) => [p.name, z.number().finite().min(p.min).max(p.max)]));
const center = z.number().min(0).max(1200);
export const tuningSchema: z.ZodType<Tuning> = z
  .union([
    z.strictObject(fields),
    z.strictObject({
      ...fields,
      rate_curve: z.union([z.literal(1), z.literal(2)]),
      roll_center: center,
      pitch_center: center,
      yaw_center: center,
    }),
  ])
  .refine(
    (t: Tuning) =>
      t.rate_curve !== 2 || ["roll", "pitch", "yaw"].every((a) => t[a + "_center"] <= t[a + "_rate_max"]),
    "Center sensitivity cannot exceed the maximum rate.",
  );
export type Tuning = Record<string, number>;
export const defaultTuning = (): Tuning => Object.fromEntries(parameters.map((p) => [p.name, p.default]));
const fileSchema = z.strictObject({
  format: z.literal("flyground-tuning"),
  version: z.literal(2),
  values: tuningSchema,
});
export interface TuningImport {
  tuning?: Tuning;
  error?: string;
}
export function importTuning(text: string): TuningImport {
  if (text.length > 64_000) return { error: "Settings files are limited to 64 KB." };
  try {
    const file = fileSchema.parse(JSON.parse(text));
    return { tuning: file.values };
  } catch {
    return {
      error:
        "This file is not a supported FlyGround settings export. Older flight-model settings cannot be applied. No settings were changed.",
    };
  }
}
export function exportTuning(tuning: Tuning) {
  return (
    JSON.stringify(fileSchema.parse({ format: "flyground-tuning", version: 2, values: tuning }), null, 2) +
    "\n"
  );
}

export function aircraftTuning(model?: Model): Tuning {
  return model ? tuningSchema.parse(engine.defaults[model]) : defaultTuning();
}
