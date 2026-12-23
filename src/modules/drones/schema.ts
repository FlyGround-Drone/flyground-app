import { assistedByDefault, visualSchema } from "@/modules/catalog/engine";
import { hasRegions, seriesEntry } from "./series";
import { direction, frames, partsSchema, incompatibility } from "./parts";
import { aircraft } from "./aircraft";
import { z } from "zod";
import legacyParameters from "./legacy-parameters.json";
import { aircraftTuning, tuningSchema, defaultTuning } from "../sim/tuning";
import type { DroneProfile } from "../sim/contracts";

const finite = (min: number, max: number) => z.number().finite().min(min).max(max);
const vector = (min: number, max: number) =>
  z.object({ x: finite(min, max), y: finite(min, max), z: finite(min, max) });
const physicalProfileSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]),
  parts: partsSchema.optional(),
  catalog: visualSchema.optional(),
  id: z.string().regex(/^[a-z0-9-]{1,80}$/),
  name: z.string().trim().min(1).max(80),
  confidence: z.enum(["estimated", "experimental"]),
  massKg: finite(0.015, 5),
  inertiaKgM2: vector(0.0000005, 0.5),
  centerOfMassFrd: vector(-0.5, 0.5),
  motors: z
    .array(z.object({ positionFrd: vector(-1, 1), reactionSign: z.union([z.literal(-1), z.literal(1)]) }))
    .length(4),
  maxThrustN: finite(0.03, 50),
  motorTimeConstantS: finite(0.002, 0.2),
  thrustQuadratic: finite(0, 1),
  reactionTorqueM: finite(0.001, 0.1),
  dragCoefficient: finite(0, 1),
  angularDrag: finite(0, 0.1),
  battery: z.object({
    cells: z.number().int().min(1).max(8),
    capacityMah: finite(50, 10000),
    resistanceOhm: finite(0, 1),
    maxCellVoltage: finite(4.1, 4.4).optional(),
    idleCurrentA: finite(0, 5).optional(),
    loadCurrentScale: finite(0.1, 20).optional(),
  }),
  collisionHalfExtents: vector(0.008, 1),
  visual: z.object({ propRadiusM: finite(0.01, 0.3) }).optional(),
});
function validatePhysics(p: z.infer<typeof physicalProfileSchema>, ctx: z.RefinementCtx) {
  if ((p.version === 2) !== Boolean(p.parts))
    ctx.addIssue({ code: "custom", message: "Component data must match the flight model version." });
  if (p.parts) {
    const error = incompatibility(p.parts);
    if (error) {
      ctx.addIssue({ code: "custom", message: error });
      return;
    }
    const derived = aircraft(p.parts);
    // Compare recursively with tolerance for platform differences in floating-point math.
    const same = (a: unknown, b: unknown): boolean => {
      if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-10;
      if (a && b && typeof a === "object" && typeof b === "object")
        return Object.keys({ ...a, ...b }).every((k) => same(Reflect.get(a, k), Reflect.get(b, k)));
      return a === b;
    };
    for (const key of Object.keys(derived) as (keyof DroneProfile)[]) {
      if (
        !["firmware", "confidence", "name", "id"].includes(key) &&
        !same(Reflect.get(p, key), derived[key])
      ) {
        ctx.addIssue({ code: "custom", message: "Aircraft properties must match the installed components." });
        break;
      }
    }
  }
  if (!p.parts && (p.battery.maxCellVoltage ?? 0) > 4.35)
    ctx.addIssue({ code: "custom", message: "Unsupported cell voltage." });
  const inertia = Object.values(p.inertiaKgM2);
  if (inertia.some((v, i) => v > inertia[(i + 1) % 3] + inertia[(i + 2) % 3]))
    ctx.addIssue({
      code: "custom",
      message: "Each principal inertia must not exceed the sum of the other two.",
    });
  if (
    (["x", "y", "z"] as const).some(
      (axis) => Math.abs(p.centerOfMassFrd[axis]) > p.collisionHalfExtents[axis],
    )
  )
    ctx.addIssue({ code: "custom", message: "The center of mass must stay inside the collision body." });
  const signs = [
    [-1, 1, -1],
    [1, 1, 1],
    [-1, -1, 1],
    [1, -1, -1],
  ];
  if (
    p.motors.length !== signs.length ||
    p.motors.some(
      (m, i) =>
        Math.sign(m.positionFrd.x) !== signs[i][0] ||
        Math.sign(m.positionFrd.y) !== signs[i][1] ||
        m.reactionSign !== signs[i][2] * direction(p.parts?.model),
    )
  )
    ctx.addIssue({
      code: "custom",
      message: "Use Quad X motor ordering and alternating propeller rotation.",
    });
}
export const profileSchema = physicalProfileSchema
  .extend({ firmware: z.object({ name: z.literal("PX4"), version: z.literal("1.17.0") }) })
  .superRefine(validatePhysics);
export const assistanceSchema = z.enum(["off", "altitude", "position"]);
export type AssistanceMode = z.infer<typeof assistanceSchema>;
export const buildSchema = z
  .object({
    needsReview: z.boolean().default(false),
    version: z.union([z.literal(2), z.literal(3)]),
    id: z.string().regex(/^[a-z0-9-]{1,80}$/),
    revision: z.number().int().min(1).max(1000),
    savedAt: z.string().max(40),
    profile: profileSchema,
    tuning: tuningSchema,
    assistance: assistanceSchema,
    mode: z.enum(["angle", "acro"]),
    camera: z.object({ fov: finite(25, 120), tilt: finite(-90, 90) }),
    speedProfile: z.number().int().min(0).max(2).optional(),
    region: z.enum(["eu", "international"]).optional(),
  })
  .superRefine((b, ctx) => {
    const s = seriesEntry(b.profile.parts?.model);
    if (
      b.speedProfile !== undefined &&
      (!s?.speeds[b.speedProfile] || b.mode !== "angle" || b.assistance !== "position")
    )
      ctx.addIssue({ code: "custom", message: "Select a supported speed profile with position hold." });
    if (b.region && (!s || !hasRegions(s)))
      ctx.addIssue({ code: "custom", message: "This aircraft has no regional variants." });
    if (
      b.camera.tilt < (s?.lens.min ?? 0) ||
      b.camera.tilt > (s?.lens.max ?? 45) ||
      (!s && b.camera.fov < 60)
    )
      ctx.addIssue({ code: "custom", message: "Camera setting outside this aircraft’s range." });
  })
  .refine((b) => b.assistance === "off" || b.mode === "angle", "Simulator assistance requires Angle mode.")
  .refine(
    (b) => b.version === b.profile.version + 1 && (b.version === 3) === Object.hasOwn(b.tuning, "rate_curve"),
    "Flight model, settings and aircraft versions must match.",
  );
export type DroneBuild = z.infer<typeof buildSchema>;
export function defaultBuild(profile: DroneProfile): DroneBuild {
  const model = profile.parts?.model,
    entry = seriesEntry(model),
    assisted = assistedByDefault(model) || !!entry?.speeds.length;
  return buildSchema.parse({
    version: model ? 3 : 2,
    id: profile.id,
    revision: 1,
    savedAt: "",
    profile,
    tuning: aircraftTuning(model),
    assistance: assisted ? "position" : "off",
    mode: !model || assisted ? "angle" : "acro",
    ...(entry?.speeds.length ? { speedProfile: 0 } : {}),
    ...(entry && hasRegions(entry) ? { region: "eu" } : {}),
    camera: { fov: entry?.lens.fov ?? 90, tilt: model ? frames[model].tilt : 10 },
  });
}

// Historical recordings remain readable. Legacy tuning is never passed to the new controller.
export const legacyBuildSchema = z
  .object({
    ...buildSchema.shape,
    version: z.literal(1),
    needsReview: z.boolean().optional(),
    profile: physicalProfileSchema
      .extend({
        version: z.literal(1),
        firmware: z.object({ name: z.literal("Betaflight"), version: z.literal("2026.6.2") }),
      })
      .superRefine(validatePhysics),
    tuning: z.strictObject(
      Object.fromEntries(legacyParameters.map((p) => [p.name, z.number().int().min(p.min).max(p.max)])),
    ),
    mode: z.enum(["angle", "horizon", "acro"]),
  })
  .refine((b) => b.assistance === "off" || b.mode === "angle", "Simulator assistance requires Angle mode.");
export const storedBuildSchema = z.union([buildSchema, legacyBuildSchema]);
export function readBuild(input: unknown): DroneBuild {
  const current = buildSchema.safeParse(input);
  if (current.success) return current.data;
  const legacy = legacyBuildSchema.safeParse(input);
  if (!legacy.success) throw new Error("This aircraft file is invalid or uses an unsupported flight model.");
  const previous = legacy.data;
  return buildSchema.parse({
    ...previous,
    version: 2,
    needsReview: true,
    profile: { ...previous.profile, firmware: { name: "PX4", version: "1.17.0" } },
    mode: previous.mode === "horizon" ? "angle" : previous.mode,
    tuning: defaultTuning(),
  });
}
