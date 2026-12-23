import { engine } from "@/modules/catalog/engine";
import { z } from "zod";
export const { motors, packs, propellers, cameras, frames } = engine;
export type Model = string;
export type Frame = {
  id: string;
  name: string;
  make: string;
  url: string;
  dry: number;
  motors: (keyof typeof motors)[];
  props: (keyof typeof propellers)[];
  packs: (keyof typeof packs)[];
  camera?: keyof typeof cameras;
  tilt: number;
  // FRD geometry in mm. Positive top heights are converted to negative Z at the boundary.
  front: number[];
  rear: number[];
  diskHeight: number;
  guardRadius: number;
  height: number;
  base: number[];
  tray: number;
  travel: number;
  cameraX: number;
  cameraBase: number;
  drag: number[];
  angular: number;
  idleA: number;
  clearance: number;
};
const installed = (items: object) =>
  z
    .string()
    .max(80)
    .refine((key) => Object.hasOwn(items, key), "Unknown aircraft component.");
export const partsSchema = z.strictObject({
  model: installed(frames),
  motor: installed(motors),
  kv: z.number().min(500).max(40000),
  pack: installed(packs),
  packX: z.number().min(-20).max(20),
  camera: z.boolean(),
  cameraOffset: z.number().min(-6).max(6),
  diameter: z.number().min(20).max(300),
  pitch: z.number().min(0.5).max(6),
  blades: z.number().int().min(2).max(5),
});
export type Parts = z.infer<typeof partsSchema>;
export function propellerPreset(p: Parts) {
  return frames[p.model].props.find((key) => {
    const s = propellers[key];
    return s.diameter === p.diameter && s.pitch === p.pitch && s.blades === p.blades;
  });
}
export function stockParts(model: Model): Parts {
  const f = frames[model],
    m = f.motors[0],
    { diameter, pitch, blades } = propellers[f.props[0]];
  return {
    model,
    motor: m,
    kv: motors[m].kv,
    pack: f.packs[0],
    packX: 0,
    camera: false,
    cameraOffset: 0,
    diameter,
    pitch,
    blades,
  };
}
export function incompatibility(p: Parts) {
  const f = frames[p.model],
    m = motors[p.motor],
    b = packs[p.pack];
  if (!f || !m || !b || !f.motors.includes(p.motor) || !f.packs.includes(p.pack) || b.cells !== m.cells)
    return "Select a motor and battery with matching cell counts for this frame.";
  if (p.kv < 0.75 * m.kv || p.kv > 1.2 * m.kv)
    return "Motor KV must be within 75–120% of the selected winding.";
  if (p.diameter > f.clearance || p.diameter < f.clearance * 0.8)
    return "Propeller diameter is outside the frame clearance range.";
  if (p.pitch > Math.min(6, p.diameter / 10)) return "Pitch is too high for this propeller diameter.";
  if (Math.abs(p.packX) > f.travel || (!p.camera && p.cameraOffset !== 0))
    return "Component is outside its mounting range.";
  if (p.camera) {
    if (!f.camera) return "This frame has no action camera mount.";
    if (f.cameraX + p.cameraOffset - cameras[f.camera].size[0] / 2 < p.packX + b.size[0] / 2)
      return "Camera overlaps the battery. Slide the battery back or the camera forward.";
  }
}
export function payload(p: Parts) {
  const f = frames[p.model],
    b = packs[p.pack],
    cam = p.camera && f.camera ? cameras[f.camera] : null;
  return {
    pack: { ...b, x: p.packX, h: f.tray + (Math.sign(f.tray) * b.size[2]) / 2 },
    camera: cam && { ...cam, x: f.cameraX + p.cameraOffset, h: f.cameraBase + cam.size[2] / 2 },
  };
}

export function direction(model?: Model) {
  return model ? (engine.signs[model] ?? 1) : 1;
}
