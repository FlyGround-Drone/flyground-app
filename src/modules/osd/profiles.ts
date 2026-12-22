import { z } from "zod";

// Coordinates are grid cells, independent of the display resolution.
export const columns = 32,
  rows = 18;
export const footprints = {
  voltage: [5, 2],
  cell: [5, 2],
  battery: [5, 2],
  current: [5, 2],
  consumed: [6, 2],
  timer: [5, 2],
  throttle: [4, 2],
  mode: [5, 2],
  armed: [5, 2],
  recording: [4, 2],
  speed: [6, 2],
  climb: [6, 2],
  height: [5, 2],
  distance: [5, 2],
  home: [3, 2],
  heading: [4, 2],
  signal: [3, 2],
  tilt: [4, 2],
  reticle: [2, 2],
  horizon: [10, 4],
  warnings: [14, 2],
} as const;
export type Instrument = keyof typeof footprints;
export const instruments = Object.keys(footprints) as Instrument[];
const percent = z.number().int().min(0).max(100);
const cell = z.number().int().nonnegative();
const itemSchema = z.strictObject({
  kind: z.enum(instruments as [Instrument, ...Instrument[]]),
  x: cell.max(columns - 1),
  y: cell.max(rows - 1),
  size: z.number().int().min(70).max(135),
  opacity: percent.min(20),
});
export type Item = z.infer<typeof itemSchema>;
export function canPlace(items: Item[], candidate: Item) {
  const { kind, x, y } = candidate,
    [w, h] = footprints[kind];
  return (
    x >= 0 &&
    y >= 0 &&
    x + w <= columns &&
    y + h <= rows &&
    items.every((other) => {
      if (other.kind === kind) return true;
      const [ow, oh] = footprints[other.kind];
      return x + w <= other.x || other.x + ow <= x || y + h <= other.y || other.y + oh <= y;
    })
  );
}
export function place(kind: Instrument, x: number, y: number): Item {
  return { kind, x, y, size: 100, opacity: 100 };
}
// Also used to reflow around thumb controls, without mutating the saved layout.
export function nearest(items: Item[], item: Item, allowed: (i: Item) => boolean = () => true) {
  if (canPlace(items, item) && allowed(item)) return item;
  let best: Item | undefined,
    distance = Infinity;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < columns; x++) {
      const d = (item.x - x) ** 2 + (item.y - y) ** 2;
      if (d >= distance) continue;
      const candidate = { ...item, x, y };
      if (canPlace(items, candidate) && allowed(candidate)) {
        best = candidate;
        distance = d;
      }
    }
  return best;
}
const layoutSchema = z
  .array(itemSchema)
  .max(instruments.length)
  .refine(
    (items) =>
      new Set(items.map((item) => item.kind)).size === items.length && items.every((i) => canPlace(items, i)),
  );
export const profileSchema = z.strictObject({
  id: z.uuid(),
  name: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u),
  type: z.enum(["analog", "digital"]),
  quality: percent,
  brightness: percent,
  contrast: percent,
  saturation: percent,
  sharpness: percent,
  grain: percent,
  interference: percent,
  auto: z.boolean(),
  items: layoutSchema,
});
export type Profile = z.infer<typeof profileSchema>;
export const builtins = ["digital", "analog"] as const;
const neutral = {
  brightness: 50,
  contrast: 50,
  saturation: 50,
  sharpness: 50,
  grain: 0,
  interference: 0,
  name: "",
};
export const presets: Record<Profile["type"], Profile> = {
  digital: {
    ...neutral,
    id: "digital",
    type: "digital",
    quality: 95,
    auto: true,
    items: [
      place("mode", 0, 16),
      place("speed", 5, 16),
      place("height", 11, 16),
      place("distance", 16, 16),
      place("climb", 21, 16),
      place("battery", 27, 16),
      place("signal", 28, 14),
      place("tilt", 28, 8),
      place("home", 1, 8),
      place("reticle", 15, 8),
      place("warnings", 9, 12),
    ],
  },
  analog: {
    ...neutral,
    id: "analog",
    type: "analog",
    quality: 76,
    auto: false,
    grain: 22,
    interference: 25,
    saturation: 46,
    sharpness: 40,
    items: [
      place("voltage", 0, 16),
      place("timer", 27, 16),
      place("throttle", 0, 0),
      place("mode", 13, 16),
      place("warnings", 9, 11),
    ],
  },
};
export const profileLimit = 20;
export const settingsSchema = z
  .strictObject({
    version: z.literal(1),
    active: z.union([z.enum(builtins), z.uuid()]),
    start: z.boolean(),
    custom: z.array(profileSchema).max(profileLimit),
  })
  .refine(
    (value) =>
      new Set(value.custom.map((p) => p.id)).size === value.custom.length &&
      (builtins.some((k) => k === value.active) || value.custom.some((p) => p.id === value.active)),
  );
export type OsdSettings = z.infer<typeof settingsSchema>;
export const defaults: OsdSettings = { version: 1, active: "digital", start: false, custom: [] };
export function selected(settings: OsdSettings) {
  return (
    settings.custom.find((p) => p.id === settings.active) ??
    (settings.active === "analog" ? presets.analog : presets.digital)
  );
}
export const librarySchema = z.strictObject({
  owner: z.string().min(1).max(200),
  revision: cell,
  settings: settingsSchema,
});
export type Library = z.infer<typeof librarySchema>;
