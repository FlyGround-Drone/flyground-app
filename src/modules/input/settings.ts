import { z } from "zod";
import { FREE_FLIGHT, conditionsSchema } from "../sim/conditions";
import { get, set } from "idb-keyval";
import { DEFAULT_STICK_MODE, STICK_MODES } from "./sticks";
const axisSchema = z
  .object({
    index: z.number().int().min(0).max(31),
    invert: z.boolean(),
    min: z.number().min(-1).max(1),
    center: z.number().min(-1).max(1),
    max: z.number().min(-1).max(1),
    deadzone: z.number().min(0).max(0.4),
  })
  .refine((a) => a.min < a.center && a.center < a.max);
export const ACTIONS = [
  "throttleUp",
  "throttleDown",
  "yawLeft",
  "yawRight",
  "pitchForward",
  "pitchBack",
  "rollLeft",
  "rollRight",
  "arm",
  "pause",
  "reset",
  "faster",
  "tiltUp",
  "tiltDown",
] as const;
export type Action = (typeof ACTIONS)[number];
const keySchema = z.string().min(1).max(32);
// Button numbers are zero based. A negative value represents an auxiliary axis (-1 = axis 0).
const binding = z.number().int().min(-32).max(63).nullable();
const receiverSchema = z
  .object({
    index: z.number().int().min(0).max(15),
    key: z.string().max(1536),
    calibrated: z.boolean(),
    throttleCentered: z.boolean(),
    armButton: binding,
    pauseButton: binding,
    fasterButton: binding.default(null),
    tiltUpButton: binding.default(null),
    tiltDownButton: binding.default(null),
    axes: z.object({ roll: axisSchema, pitch: axisSchema, yaw: axisSchema, throttle: axisSchema }),
  })
  .refine((g) => new Set(Object.values(g.axes).map((a) => a.index)).size === 4, "Assign four distinct axes.")
  .refine((g) => {
    const assigned = [g.armButton, g.pauseButton, g.fasterButton, g.tiltUpButton, g.tiltDownButton].filter(
      (b) => b !== null,
    );
    return new Set(assigned).size === assigned.length;
  }, "Assign a different switch to each action.")
  .refine(
    (g) =>
      [g.armButton, g.pauseButton, g.fasterButton, g.tiltUpButton, g.tiltDownButton].every(
        (b) => b === null || b >= 0 || !Object.values(g.axes).some((a) => a.index === -1 - b),
      ),
    "Choose a spare axis for each switch.",
  );
export type Receiver = z.infer<typeof receiverSchema>;
const stickMode = z.literal(STICK_MODES).default(DEFAULT_STICK_MODE);
export const flightSettingsSchema = z
  .object({
    version: z.literal(2),
    source: z.enum(["keyboard", "gamepad", "touch"]),
    touchMode: stickMode,
    keyboardMode: stickMode,
    layout: z.enum(["qwerty", "azerty"]),
    keys: z.object(
      Object.fromEntries(ACTIONS.map((action) => [action, keySchema])) as Record<Action, typeof keySchema>,
    ),
    gamepad: receiverSchema,
    profiles: z.array(receiverSchema).max(16),
    muted: z.boolean(),
    volume: z.number().min(0).max(1),
    conditions: conditionsSchema,
    quality: z.enum(["auto", "low", "medium", "high"]),
    software: z.boolean(),
    view: z.enum(["fpv", "chase"]),
    fov: z.number().min(25).max(120),
    tilt: z.number().min(-90).max(90),
    rates: z.object({
      rate: z.number().int().min(10).max(200),
      expo: z.number().int().min(0).max(100),
      superRate: z.number().int().min(0).max(90),
    }),
  })
  .refine((value) => new Set(Object.values(value.keys)).size === ACTIONS.length, {
    message: "Each keyboard action needs a distinct key",
    path: ["keys"],
  });
// Standalone preferences retain the original fixed-camera bounds.
export const settingsSchema = flightSettingsSchema.refine(
  (s) => s.fov >= 60 && s.tilt >= 0 && s.tilt <= 45,
  "Unsupported default camera settings.",
);
export type Settings = z.infer<typeof settingsSchema>;
export type AxisCalibration = z.infer<typeof axisSchema>;
export const DEFAULT_KEYS: Record<Action, string> = {
  throttleUp: "KeyW",
  throttleDown: "KeyS",
  yawLeft: "KeyA",
  yawRight: "KeyD",
  pitchForward: "ArrowUp",
  pitchBack: "ArrowDown",
  rollLeft: "ArrowLeft",
  rollRight: "ArrowRight",
  arm: "Space",
  pause: "KeyP",
  reset: "KeyR",
  faster: "KeyF",
  tiltUp: "KeyI",
  tiltDown: "KeyK",
};
const axis = (index: number, invert = false): AxisCalibration => ({
  index,
  invert,
  min: -1,
  center: 0,
  max: 1,
  deadzone: 0.05,
});
export const defaultSettings = (): Settings => ({
  version: 2,
  profiles: [],
  muted: false,
  volume: 0.35,
  conditions: { ...FREE_FLIGHT },
  source: "keyboard",
  touchMode: DEFAULT_STICK_MODE,
  keyboardMode: DEFAULT_STICK_MODE,
  layout: "qwerty",
  keys: { ...DEFAULT_KEYS },
  gamepad: {
    key: "",
    calibrated: false,
    index: 0,
    throttleCentered: true,
    armButton: 0,
    pauseButton: 9,
    fasterButton: null,
    tiltUpButton: null,
    tiltDownButton: null,
    axes: { roll: axis(2), pitch: axis(3, true), yaw: axis(0), throttle: axis(1, true) },
  },
  quality: "auto",
  software: false,
  view: "fpv",
  fov: 90,
  tilt: 30,
  rates: { rate: 80, expo: 25, superRate: 50 },
});
export function readSettings(value: unknown): Settings {
  if (value === undefined) return defaultSettings();
  const old = z
    .object({ version: z.literal(1), gamepad: z.object({}).passthrough() })
    .passthrough()
    .safeParse(value);
  const candidate: unknown = old.success
    ? {
        ...defaultSettings(),
        ...old.data,
        version: 2,
        gamepad: { ...old.data.gamepad, key: "", calibrated: true },
      }
    : value;
  // Preserve custom keys on profiles saved before live camera controls.
  let migrated = candidate;
  if (
    candidate &&
    typeof candidate === "object" &&
    "keys" in candidate &&
    candidate.keys &&
    typeof candidate.keys === "object"
  ) {
    const keys = { ...candidate.keys } as Record<string, string>;
    for (const action of ["faster", "tiltUp", "tiltDown"] as const) {
      if (!Object.hasOwn(keys, action))
        keys[action] =
          [DEFAULT_KEYS[action], ...Array.from("FIKJLUMNBOGYTCEV", (k) => "Key" + k)].find(
            (k) => !Object.values(keys).includes(k),
          ) ?? "";
    }
    migrated = { ...candidate, keys };
  }
  const result = settingsSchema.safeParse(migrated);
  if (!result.success) throw new Error("Saved preferences were invalid. Save to replace them with defaults.");
  return result.data;
}
export async function loadSettings() {
  return readSettings((await get("flyground.preferences.v2")) ?? (await get("flyground.preferences.v1")));
}
export function remember(settings: Settings): Settings {
  const { gamepad: g, profiles } = settings;
  if (!g.key || !g.calibrated) return settings;
  return { ...settings, profiles: [g, ...profiles.filter((p) => p.key !== g.key)].slice(0, 16) };
}
export async function saveSettings(settings: Settings) {
  await set("flyground.preferences.v2", settingsSchema.parse(remember(settings)));
}
